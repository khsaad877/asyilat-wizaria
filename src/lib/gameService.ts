import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { getDb } from "./firebase";
import { createShuffledOrder } from "./couplesData";
import { BUS_COMPLETE_LETTERS } from "./decks/partyGamesDeck";
import {
  findGeneralCultureById,
  findQuickTriviaById,
  findRiddleById,
  getGeneralCultureDeck,
  getIntensityDeck,
  getModeMemorySymbols,
  getQuickTriviaDeck,
  getRiddlesDeck,
  getTruthDareBasePool,
  resolveRoomMode,
} from "./modeData";
import { getMaxPlayersForMode } from "./themes";
import { getQuestionBucketKey } from "./usedQuestions";
import type {
  BusCompleteAnswers,
  BusCompleteGameState,
  CallPairSignalDoc,
  CallParticipantInfo,
  CallSdpPayload,
  CallType,
  ChatMessageDoc,
  CustomTruthDareItem,
  CustomWyrItem,
  GameMode,
  GroupCallSessionDoc,
  MemoryCard,
  MemoryMetaState,
  MindMeldGameState,
  PlayerDoc,
  PlayerId,
  PresenceStatus,
  QuestionCategory,
  QuickReactionDoc,
  QuizGameState,
  RiddlesGameState,
  RoomDoc,
  RoomGameState,
  RoomMode,
  RoomScores,
  RoundTimerState,
  SecretVoteGameState,
  StoredSession,
  TruthDareGameState,
  VideoFilterId,
  XOCell,
  XOGameState,
} from "./types";

const ROOMS_COLLECTION = "couples_rooms";

const XO_WIN_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export interface PlayerEntry {
  id: PlayerId;
  doc: PlayerDoc;
}

export interface PlayersSnapshot {
  map: Record<string, PlayerDoc>;
  list: PlayerEntry[];
}

function getRoomRef(roomCode: string) {
  return doc(getDb(), ROOMS_COLLECTION, roomCode);
}

function getPlayerRef(roomCode: string, playerId: PlayerId) {
  return doc(getDb(), ROOMS_COLLECTION, roomCode, "players", playerId);
}

function getPlayersColRef(roomCode: string) {
  return collection(getDb(), ROOMS_COLLECTION, roomCode, "players");
}

function getReactionsColRef(roomCode: string) {
  return collection(getDb(), ROOMS_COLLECTION, roomCode, "reactions");
}

function getMessagesColRef(roomCode: string) {
  return collection(getDb(), ROOMS_COLLECTION, roomCode, "messages");
}

function getGroupCallSessionRef(roomCode: string) {
  return doc(getDb(), ROOMS_COLLECTION, roomCode, "call_session", "active");
}

function getCallSignalsColRef(roomCode: string) {
  return collection(getDb(), ROOMS_COLLECTION, roomCode, "call_signals");
}

function getCallPairRef(roomCode: string, pairKey: string) {
  return doc(getDb(), ROOMS_COLLECTION, roomCode, "call_signals", pairKey);
}

function getCallPairCandidatesColRef(roomCode: string, pairKey: string) {
  return collection(
    getDb(),
    ROOMS_COLLECTION,
    roomCode,
    "call_signals",
    pairKey,
    "candidates"
  );
}

export function getCallPairKey(a: PlayerId, b: PlayerId): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function sortPlayerIds(ids: string[]): PlayerId[] {
  return Array.from(new Set(ids)).sort((a, b) => {
    const na = Number.parseInt(a.replace(/^p/i, ""), 10);
    const nb = Number.parseInt(b.replace(/^p/i, ""), 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
}

export function getRoomPlayerOrder(room: RoomDoc): PlayerId[] {
  if (Array.isArray(room.playerOrder) && room.playerOrder.length > 0) {
    return sortPlayerIds(room.playerOrder);
  }
  return ["p1", "p2"];
}

export function getNextTurnPlayer(room: RoomDoc, current: PlayerId): PlayerId {
  const order = getRoomPlayerOrder(room);
  if (order.length <= 1) return order[0] ?? "p1";
  const idx = order.indexOf(current);
  if (idx === -1) return order[0];
  return order[(idx + 1) % order.length];
}

function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function normalizeRoomCode(raw: string): string {
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  const converted = raw.replace(/[٠-٩]/g, (ch) =>
    String(arabicDigits.indexOf(ch))
  );
  return converted.replace(/\D/g, "").slice(0, 4);
}

export function createDefaultTimer(
  durationSec: 15 | 30 | 60 = 15,
  enabled = false
): RoundTimerState {
  return {
    enabled,
    durationSec,
    isRunning: false,
    startedAtMs: null,
    remainingSec: durationSec,
  };
}

function restartTimerIfEnabled(
  existing?: RoundTimerState
): RoundTimerState | undefined {
  if (!existing) return undefined;
  if (!existing.enabled) {
    return {
      ...existing,
      isRunning: false,
      startedAtMs: null,
      remainingSec: existing.durationSec,
    };
  }
  return {
    ...existing,
    isRunning: true,
    startedAtMs: Date.now(),
    remainingSec: existing.durationSec,
  };
}

function pauseTimerIfRunning(
  existing?: RoundTimerState
): RoundTimerState | undefined {
  if (!existing || !existing.enabled || !existing.isRunning) return undefined;
  const elapsed =
    existing.startedAtMs !== null
      ? Math.max(0, (Date.now() - existing.startedAtMs) / 1000)
      : 0;
  return {
    ...existing,
    isRunning: false,
    startedAtMs: null,
    remainingSec: Math.max(0, existing.remainingSec - elapsed),
  };
}

export function createShuffledMemoryDeck(
  roomMode: RoomMode = "couples"
): MemoryCard[] {
  const symbols = getModeMemorySymbols(roomMode);
  const doubled = [...symbols, ...symbols];
  const order = createShuffledOrder(doubled.length);
  return order.map((symIdx, position) => ({
    id: position,
    symbolId: doubled[symIdx].id,
    isFlipped: false,
    isMatched: false,
    matchedBy: null,
  }));
}

function createInitialXOState(
  prevWins?: { p1: number; p2: number; draws: number },
  starter: PlayerId = "p1"
): XOGameState {
  return {
    board: Array<XOCell>(9).fill(null),
    winner: null,
    winningLine: null,
    xoWins: prevWins ?? { p1: 0, p2: 0, draws: 0 },
    starter,
  };
}

function createInitialTruthDareState(): TruthDareGameState {
  return {
    selectedType: null,
    cardId: null,
    cardText: null,
    cardAuthorName: null,
    usedTruthIds: [],
    usedDareIds: [],
    cardStatus: "picking",
    exhaustedType: null,
    lastActionNote: null,
  };
}

function createInitialMemoryMeta(
  playerOrder: PlayerId[] = ["p1", "p2"]
): MemoryMetaState {
  const memoryScores: Record<string, number> = {};
  for (const pid of playerOrder) {
    memoryScores[pid] = 0;
  }
  return {
    flippedIndices: [],
    isLocked: false,
    lockedAt: null,
    memoryScores,
    winner: null,
    lastMatchBy: null,
  };
}

function checkXOWinner(board: XOCell[]): {
  winner: "X" | "O" | "draw" | null;
  winningLine: number[] | null;
} {
  for (const line of XO_WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], winningLine: line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: "draw", winningLine: null };
  }
  return { winner: null, winningLine: null };
}

function pickRandomUnseen<T extends { id: string }>(
  pool: T[],
  firestoreUsed: string[] = [],
  clientUsed: string[] = [],
  priorityIds?: Set<string>
): { item: T | null; nextFirestoreUsed: string[]; exhausted: boolean } {
  const combinedUsed = new Set<string>([...firestoreUsed, ...clientUsed]);
  const remaining = pool.filter((entry) => !combinedUsed.has(entry.id));

  if (remaining.length === 0) {
    return {
      item: null,
      nextFirestoreUsed: Array.from(new Set(firestoreUsed)),
      exhausted: true,
    };
  }

  let source = remaining;
  if (priorityIds && priorityIds.size > 0) {
    const unseenPriority = remaining.filter((entry) => priorityIds.has(entry.id));
    if (unseenPriority.length > 0 && Math.random() < 0.7) {
      source = unseenPriority;
    }
  }

  const chosen = source[Math.floor(Math.random() * source.length)];
  const nextFirestoreUsed = firestoreUsed.includes(chosen.id)
    ? [...firestoreUsed]
    : [...firestoreUsed, chosen.id];

  return { item: chosen, nextFirestoreUsed, exhausted: false };
}

function pickRandomUnseenLetter(
  firestoreUsed: string[] = [],
  clientUsed: string[] = []
): { letter: string | null; nextUsed: string[]; exhausted: boolean } {
  const pool = BUS_COMPLETE_LETTERS.map((letter) => ({ id: letter, letter }));
  const picked = pickRandomUnseen(pool, firestoreUsed, clientUsed);
  return {
    letter: picked.item?.letter ?? null,
    nextUsed: picked.nextFirestoreUsed,
    exhausted: picked.exhausted,
  };
}

function getWyrCombinedPool(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  customList: CustomWyrItem[] = []
) {
  const base = getIntensityDeck(roomMode, embarrassingMode).wouldYouRather;
  return [
    ...base.map((q) => ({ id: q.id, isCustom: false })),
    ...customList.map((c) => ({ id: c.id, isCustom: true })),
  ];
}

// ============================================================
// ROOM CREATION, MULTIPLAYER ACCESS, AND SUBSCRIPTIONS
// ============================================================
export async function createRoomAsHost(
  hostName: string,
  roomMode: RoomMode = "couples",
  embarrassingMode = false
): Promise<{ roomCode: string; hostName: string; roomMode: RoomMode }> {
  const cleanName = hostName.trim();
  if (!cleanName) {
    throw new Error("يرجى إدخال اسم المضيف أولاً");
  }

  const db = getDb();
  let chosenCode: string | null = null;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = generateFourDigitCode();
    const existing = await getDoc(doc(db, ROOMS_COLLECTION, candidate));
    if (!existing.exists()) {
      chosenCode = candidate;
      break;
    }
  }

  if (!chosenCode) {
    throw new Error("تعذر توليد رقم غرفة فريد حالياً، حاول مرة أخرى");
  }

  const safeEmbarrassing = roomMode === "kids" ? false : embarrassingMode;
  const maxPlayers = getMaxPlayersForMode(roomMode);

  const batch = writeBatch(db);
  const roomRef = getRoomRef(chosenCode);
  const hostRef = getPlayerRef(chosenCode, "p1");

  const roomPayload: Omit<RoomDoc, "updatedAt"> & {
    updatedAt: ReturnType<typeof serverTimestamp>;
  } = {
    roomMode,
    maxPlayers,
    playerOrder: ["p1"],
    embarrassingMode: safeEmbarrassing,
    hostName: cleanName,
    guestCode: chosenCode,
    status: "waiting",
    mode: "menu",
    currentTurn: "p1",
    scores: {
      p1: 0,
      p2: 0,
      matchCount: 0,
    },
    gameState: {
      skipsLeft: { p1: 2 },
      usedQuestionIds: {},
      resetVersions: {},
    },
    updatedAt: serverTimestamp(),
  };

  batch.set(roomRef, roomPayload);
  batch.set(hostRef, {
    name: cleanName,
    role: "host" as const,
    isReady: true,
    lastAnswer: null,
    busAnswers: null,
    presence: "online" as PresenceStatus,
    lastSeenAt: Date.now(),
    joinedAt: serverTimestamp(),
  });
  await batch.commit();

  return { roomCode: chosenCode, hostName: cleanName, roomMode };
}

export async function getRoomModePreview(
  rawCode: string
): Promise<RoomMode | null> {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== 4) return null;
  try {
    const snap = await getDoc(getRoomRef(code));
    if (!snap.exists()) return null;
    const data = snap.data() as RoomDoc;
    return resolveRoomMode(data.roomMode);
  } catch {
    return null;
  }
}

export async function joinRoomAsGuest(
  rawCode: string,
  guestName: string,
  savedSession: StoredSession | null
): Promise<{ roomCode: string; role: PlayerId; name: string }> {
  const code = normalizeRoomCode(rawCode);
  const cleanName = guestName.trim();

  if (code.length !== 4) {
    throw new Error("رقم الغرفة غير صحيح أو غير موجود");
  }
  if (!cleanName) {
    throw new Error("يرجى إدخال اسمك قبل الدخول");
  }

  const db = getDb();
  const roomRef = getRoomRef(code);

  const result = await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) {
      throw new Error("رقم الغرفة غير صحيح أو غير موجود");
    }

    const roomData = roomSnap.data() as RoomDoc;
    const mode = resolveRoomMode(roomData.roomMode);
    const maxPlayers = roomData.maxPlayers ?? getMaxPlayersForMode(mode);
    const slotIds = Array.from({ length: maxPlayers }, (_, idx) => `p${idx + 1}`);

    const slotSnaps = await Promise.all(
      slotIds.map((id) => tx.get(getPlayerRef(code, id)))
    );

    const existingIds: PlayerId[] = [];
    const existingById: Record<string, PlayerDoc> = {};
    slotIds.forEach((id, idx) => {
      if (slotSnaps[idx].exists()) {
        existingIds.push(id);
        existingById[id] = slotSnaps[idx].data() as PlayerDoc;
      }
    });

    const isReturningDevice =
      savedSession !== null && savedSession.roomCode === code;

    if (isReturningDevice && existingById[savedSession.role]) {
      return {
        role: savedSession.role,
        name: existingById[savedSession.role].name || savedSession.name,
      };
    }

    // Strict cap for 2-player Couples rooms or full group rooms
    if (existingIds.length >= maxPlayers) {
      throw new Error("الغرفة مكتملة بالفعل");
    }
    if (maxPlayers <= 2 && roomData.status === "active" && existingIds.length >= 2) {
      throw new Error("الغرفة مكتملة بالفعل");
    }

    const freeSlot = slotIds.find((id) => id !== "p1" && !existingById[id]);
    if (!freeSlot) {
      throw new Error("الغرفة مكتملة بالفعل");
    }

    const nextOrder = sortPlayerIds([...existingIds, freeSlot]);
    const nextScores = {
      ...roomData.scores,
      [freeSlot]: roomData.scores?.[freeSlot] ?? 0,
    };
    const nextSkips = {
      ...(roomData.gameState?.skipsLeft ?? { p1: 2 }),
      [freeSlot]: roomData.gameState?.skipsLeft?.[freeSlot] ?? 2,
    };

    const roomUpdates: Record<string, unknown> = {
      status: "active",
      playerOrder: nextOrder,
      scores: nextScores,
      "gameState.skipsLeft": nextSkips,
      updatedAt: serverTimestamp(),
    };

    // If a 3rd player joins while room is in duo-only XO, safely return to menu
    if (roomData.mode === "xo" && nextOrder.length > 2) {
      roomUpdates.mode = "menu";
    }

    tx.set(getPlayerRef(code, freeSlot), {
      name: cleanName,
      role: "guest",
      isReady: true,
      lastAnswer: null,
      busAnswers: null,
      presence: "online" as PresenceStatus,
      lastSeenAt: Date.now(),
      joinedAt: serverTimestamp(),
    });

    tx.update(roomRef, roomUpdates);

    return { role: freeSlot, name: cleanName };
  });

  return { roomCode: code, role: result.role, name: result.name };
}

export type RoomAccessResult =
  | { status: "not_found"; message: string }
  | { status: "full"; message: string }
  | { status: "authorized"; role: PlayerId; name: string }
  | {
      status: "can_join_as_guest";
      hostName: string;
      currentCount: number;
      maxPlayers: number;
    };

export async function checkRoomAccess(
  rawCode: string,
  savedSession: StoredSession | null
): Promise<RoomAccessResult> {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== 4) {
    return { status: "not_found", message: "رقم الغرفة غير صحيح أو غير موجود" };
  }

  const roomSnap = await getDoc(getRoomRef(code));
  if (!roomSnap.exists()) {
    return { status: "not_found", message: "رقم الغرفة غير صحيح أو غير موجود" };
  }

  const room = roomSnap.data() as RoomDoc;
  const playersSnap = await getDocs(getPlayersColRef(code));

  if (savedSession && savedSession.roomCode === code) {
    const existingDoc = playersSnap.docs.find((d) => d.id === savedSession.role);
    if (existingDoc) {
      const player = existingDoc.data() as PlayerDoc;
      return {
        status: "authorized",
        role: savedSession.role,
        name: player.name || savedSession.name,
      };
    }
  }

  const mode = resolveRoomMode(room.roomMode);
  const maxPlayers = room.maxPlayers ?? getMaxPlayersForMode(mode);

  if (playersSnap.size >= maxPlayers) {
    return { status: "full", message: "الغرفة مكتملة بالفعل" };
  }
  if (maxPlayers <= 2 && room.status === "active" && playersSnap.size >= 2) {
    return { status: "full", message: "الغرفة مكتملة بالفعل" };
  }

  return {
    status: "can_join_as_guest",
    hostName: room.hostName,
    currentCount: playersSnap.size,
    maxPlayers,
  };
}

export function subscribeToRoom(
  roomCode: string,
  onData: (room: RoomDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getRoomRef(roomCode),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as RoomDoc);
    },
    (error) => onError(error)
  );
}

export function subscribeToPlayers(
  roomCode: string,
  onData: (players: PlayersSnapshot) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getPlayersColRef(roomCode),
    (snapshot) => {
      const map: Record<string, PlayerDoc> = {};
      snapshot.forEach((docSnap) => {
        map[docSnap.id] = docSnap.data() as PlayerDoc;
      });
      const orderedIds = sortPlayerIds(Object.keys(map));
      const list: PlayerEntry[] = orderedIds.map((id) => ({
        id,
        doc: map[id],
      }));
      onData({ map, list });
    },
    (error) => onError(error)
  );
}

// ============================================================
// HOST NAVIGATION, GAME RESET, EMBARRASSING MODE & BUCKET RESET
// ============================================================
export async function hostSelectGame(
  roomCode: string,
  mode: Exclude<GameMode, "menu">,
  existingGameState?: RoomGameState,
  roomMode: RoomMode = "couples",
  embarrassingMode = false,
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const [roomSnap, playersSnap] = await Promise.all([
    getDoc(roomRef),
    getDocs(getPlayersColRef(roomCode)),
  ]);

  const playerIds = sortPlayerIds(playersSnap.docs.map((d) => d.id));
  const currentRoom = roomSnap.exists() ? (roomSnap.data() as RoomDoc) : null;
  const resolvedMode = resolveRoomMode(currentRoom?.roomMode ?? roomMode);
  const safeEmbarrassing =
    resolvedMode === "kids" ? false : Boolean(embarrassingMode);

  // Prevent starting duo-only XO when more than 2 players are in the room
  if (mode === "xo" && playerIds.length > 2) {
    return;
  }

  const preservedSkips: Record<string, number> = {
    ...(existingGameState?.skipsLeft ?? {}),
  };
  for (const pid of playerIds) {
    if (typeof preservedSkips[pid] !== "number") {
      preservedSkips[pid] = 2;
    }
  }

  const nextUsedMap: Record<string, string[]> = {
    ...(existingGameState?.usedQuestionIds ?? {}),
  };

  const nextGameState: RoomGameState = {
    ...(existingGameState ?? { skipsLeft: preservedSkips }),
    skipsLeft: preservedSkips,
    usedQuestionIds: nextUsedMap,
  };

  let nextTurn: PlayerId = playerIds[0] ?? "p1";

  switch (mode) {
    case "xo": {
      nextGameState.xo = createInitialXOState(
        existingGameState?.xo?.xoWins,
        "p1"
      );
      nextTurn = "p1";
      break;
    }
    case "who_is_more": {
      const bucketKey = getQuestionBucketKey(
        resolvedMode,
        safeEmbarrassing,
        "who_is_more"
      );
      const pool = getIntensityDeck(resolvedMode, safeEmbarrassing).whoIsMore;
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

      const prevRound = existingGameState?.who_is_more?.roundNumber ?? 0;
      nextGameState.who_is_more = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealedEarly: false,
        roundNumber: prevRound + 1,
        matchScoredForRound: 0,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
    case "would_you_rather": {
      const bucketKey = getQuestionBucketKey(
        resolvedMode,
        safeEmbarrassing,
        "would_you_rather"
      );
      const customList = existingGameState?.customWouldYouRather ?? [];
      const pool = getWyrCombinedPool(
        resolvedMode,
        safeEmbarrassing,
        customList
      );
      const customIds = new Set(customList.map((c) => c.id));
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds,
        customIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

      const prevRound = existingGameState?.would_you_rather?.roundNumber ?? 0;
      nextGameState.would_you_rather = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealedEarly: false,
        roundNumber: prevRound + 1,
        matchScoredForRound: 0,
      };
      break;
    }
    case "truth_dare": {
      nextGameState.truth_dare = {
        ...(existingGameState?.truth_dare ?? createInitialTruthDareState()),
        exhaustedType: null,
      };
      nextTurn = playerIds[0] ?? "p1";
      break;
    }
    case "memory": {
      nextGameState.cards = createShuffledMemoryDeck(resolvedMode);
      nextGameState.memoryMeta = createInitialMemoryMeta(
        playerIds.length > 0 ? playerIds : ["p1", "p2"]
      );
      nextTurn = playerIds[0] ?? "p1";
      break;
    }
    case "mind_meld": {
      const bucketKey = getQuestionBucketKey(
        resolvedMode,
        safeEmbarrassing,
        "mind_meld"
      );
      const pool = getIntensityDeck(resolvedMode, safeEmbarrassing).mindMeld;
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

      const prevRound = existingGameState?.mind_meld?.roundNumber ?? 0;
      nextGameState.mind_meld = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealedEarly: false,
        roundNumber: prevRound + 1,
        awardedForRound: 0,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
    case "riddles": {
      const bucketKey = getQuestionBucketKey(resolvedMode, false, "riddles");
      const pool = getRiddlesDeck(resolvedMode);
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

      const prevRound = existingGameState?.riddles?.roundNumber ?? 0;
      nextGameState.riddles = {
        currentRiddleId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealed: false,
        winnerId: null,
        winnerName: null,
        roundNumber: prevRound + 1,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
    case "quick_trivia": {
      const bucketKey = getQuestionBucketKey(
        resolvedMode,
        false,
        "quick_trivia"
      );
      const pool = getQuickTriviaDeck(resolvedMode);
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

      const prevRound = existingGameState?.quick_trivia?.roundNumber ?? 0;
      nextGameState.quick_trivia = {
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealed: false,
        scoredForRound: existingGameState?.quick_trivia?.scoredForRound ?? 0,
        roundNumber: prevRound + 1,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
    case "general_culture": {
      const bucketKey = getQuestionBucketKey(
        resolvedMode,
        false,
        "general_culture"
      );
      const pool = getGeneralCultureDeck(resolvedMode);
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

      const prevRound = existingGameState?.general_culture?.roundNumber ?? 0;
      nextGameState.general_culture = {
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealed: false,
        scoredForRound: existingGameState?.general_culture?.scoredForRound ?? 0,
        roundNumber: prevRound + 1,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
    case "bus_complete": {
      const bucketKey = getQuestionBucketKey(
        resolvedMode,
        false,
        "bus_complete"
      );
      const picked = pickRandomUnseenLetter(
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
      nextUsedMap[bucketKey] = picked.nextUsed;

      const prevRound = existingGameState?.bus_complete?.roundNumber ?? 0;
      nextGameState.bus_complete = {
        letter: picked.letter ?? "أ",
        usedLetters: picked.nextUsed,
        status: "playing",
        stoppedById: null,
        stoppedByName: null,
        roundPoints: {},
        roundNumber: prevRound + 1,
        exhausted: picked.exhausted,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
  }

  const batch = writeBatch(db);
  batch.update(roomRef, {
    mode,
    currentTurn: nextTurn,
    gameState: nextGameState,
    updatedAt: serverTimestamp(),
  });

  playersSnap.forEach((docSnap) => {
    batch.update(docSnap.ref, { lastAnswer: null, busAnswers: null });
  });

  await batch.commit();
}

export async function hostReturnToMenu(roomCode: string): Promise<void> {
  const db = getDb();
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const batch = writeBatch(db);

  batch.update(getRoomRef(roomCode), {
    mode: "menu",
    updatedAt: serverTimestamp(),
  });
  playersSnap.forEach((docSnap) => {
    batch.update(docSnap.ref, { lastAnswer: null, busAnswers: null });
  });
  await batch.commit();
}

export async function hostResetCurrentGame(
  roomCode: string,
  mode: Exclude<GameMode, "menu">,
  existingGameState: RoomGameState,
  roomMode: RoomMode = "couples",
  embarrassingMode = false,
  clientUsedIds: string[] = []
): Promise<void> {
  if (
    mode === "who_is_more" ||
    mode === "would_you_rather" ||
    mode === "mind_meld" ||
    mode === "riddles" ||
    mode === "quick_trivia" ||
    mode === "general_culture" ||
    mode === "bus_complete"
  ) {
    await hostSelectGame(
      roomCode,
      mode,
      existingGameState,
      roomMode,
      embarrassingMode,
      clientUsedIds
    );
    return;
  }

  const db = getDb();
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerIds = sortPlayerIds(playersSnap.docs.map((d) => d.id));
  const batch = writeBatch(db);

  const resetSkips: Record<string, number> = {};
  for (const pid of playerIds) {
    resetSkips[pid] = 2;
  }

  const nextGameState: RoomGameState = {
    ...existingGameState,
    skipsLeft: existingGameState.skipsLeft ?? resetSkips,
  };
  let nextTurn: PlayerId = playerIds[0] ?? "p1";

  if (mode === "xo") {
    const prevStarter = existingGameState.xo?.starter ?? "p1";
    const nextStarter: PlayerId = prevStarter === "p1" ? "p2" : "p1";
    nextGameState.xo = createInitialXOState(
      existingGameState.xo?.xoWins,
      nextStarter
    );
    nextTurn = nextStarter;
  } else if (mode === "truth_dare") {
    nextGameState.truth_dare = createInitialTruthDareState();
    nextGameState.skipsLeft = resetSkips;
    nextTurn = playerIds[0] ?? "p1";
  } else if (mode === "memory") {
    nextGameState.cards = createShuffledMemoryDeck(roomMode);
    nextGameState.memoryMeta = createInitialMemoryMeta(
      playerIds.length > 0 ? playerIds : ["p1", "p2"]
    );
    nextTurn = playerIds[0] ?? "p1";
  }

  batch.update(getRoomRef(roomCode), {
    currentTurn: nextTurn,
    gameState: nextGameState,
    updatedAt: serverTimestamp(),
  });
  playersSnap.forEach((docSnap) => {
    batch.update(docSnap.ref, { lastAnswer: null, busAnswers: null });
  });

  await batch.commit();
}

export async function hostToggleEmbarrassingMode(
  roomCode: string,
  nextEnabled: boolean,
  clientUsedIdsForActiveGame: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    const roomMode = resolveRoomMode(room.roomMode);

    // Hard safety guard: Kids mode strictly forbids embarrassing mode
    if (roomMode === "kids") {
      if (room.embarrassingMode) {
        tx.update(roomRef, {
          embarrassingMode: false,
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }

    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const updatePayload: Record<string, unknown> = {
      embarrassingMode: nextEnabled,
      updatedAt: serverTimestamp(),
    };

    let shouldClearAnswers = false;

    if (room.mode === "who_is_more") {
      const bucketKey = getQuestionBucketKey(
        roomMode,
        nextEnabled,
        "who_is_more"
      );
      const pool = getIntensityDeck(roomMode, nextEnabled).whoIsMore;
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIdsForActiveGame
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      const prevRound = room.gameState.who_is_more?.roundNumber ?? 0;

      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.who_is_more"] = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealedEarly: false,
        roundNumber: prevRound + 1,
        matchScoredForRound: 0,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      shouldClearAnswers = true;
    } else if (room.mode === "would_you_rather") {
      const bucketKey = getQuestionBucketKey(
        roomMode,
        nextEnabled,
        "would_you_rather"
      );
      const customList = room.gameState.customWouldYouRather ?? [];
      const pool = getWyrCombinedPool(roomMode, nextEnabled, customList);
      const customIds = new Set(customList.map((c) => c.id));
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIdsForActiveGame,
        customIds
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      const prevRound = room.gameState.would_you_rather?.roundNumber ?? 0;

      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.would_you_rather"] = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealedEarly: false,
        roundNumber: prevRound + 1,
        matchScoredForRound: 0,
      };
      shouldClearAnswers = true;
    } else if (room.mode === "mind_meld") {
      const bucketKey = getQuestionBucketKey(
        roomMode,
        nextEnabled,
        "mind_meld"
      );
      const pool = getIntensityDeck(roomMode, nextEnabled).mindMeld;
      const picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIdsForActiveGame
      );
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      const prevRound = room.gameState.mind_meld?.roundNumber ?? 0;

      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.mind_meld"] = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: picked.exhausted,
        revealedEarly: false,
        roundNumber: prevRound + 1,
        awardedForRound: 0,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      shouldClearAnswers = true;
    } else if (room.mode === "truth_dare") {
      const td = room.gameState.truth_dare ?? createInitialTruthDareState();
      updatePayload["gameState.truth_dare"] = {
        ...td,
        selectedType: null,
        cardId: null,
        cardText: null,
        cardAuthorName: null,
        cardStatus: "picking",
        exhaustedType: null,
        lastActionNote: nextEnabled
          ? "🔥 تم تفعيل وضع «محرجة جداً»! اسحب بطاقة جديدة الآن"
          : "✨ تم العودة للأسئلة العادية",
      };
    }

    tx.update(roomRef, updatePayload);
    if (shouldClearAnswers) {
      for (const ref of playerRefs) {
        tx.update(ref, { lastAnswer: null });
      }
    }
  });
}

export async function hostResetQuestionBucket(
  roomCode: string,
  category: QuestionCategory
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    const roomMode = resolveRoomMode(room.roomMode);
    const isPartyCategory =
      category === "riddles" ||
      category === "quick_trivia" ||
      category === "general_culture" ||
      category === "bus_complete";
    const embarrassingMode =
      roomMode === "kids" || isPartyCategory
        ? false
        : Boolean(room.embarrassingMode);
    const bucketKey = getQuestionBucketKey(roomMode, embarrassingMode, category);

    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
      [bucketKey]: [],
    };
    const nextResetVersions: Record<string, number> = {
      ...(room.gameState.resetVersions ?? {}),
      [bucketKey]: (room.gameState.resetVersions?.[bucketKey] ?? 0) + 1,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.usedQuestionIds": nextUsedMap,
      "gameState.resetVersions": nextResetVersions,
      updatedAt: serverTimestamp(),
    };

    let clearAnswers = false;

    if (category === "who_is_more" && room.mode === "who_is_more") {
      const pool = getIntensityDeck(roomMode, embarrassingMode).whoIsMore;
      const picked = pickRandomUnseen(pool, [], []);
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.who_is_more"] = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: false,
        revealedEarly: false,
        roundNumber: (room.gameState.who_is_more?.roundNumber ?? 0) + 1,
        matchScoredForRound: 0,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      clearAnswers = true;
    } else if (
      category === "would_you_rather" &&
      room.mode === "would_you_rather"
    ) {
      const customList = room.gameState.customWouldYouRather ?? [];
      const pool = getWyrCombinedPool(roomMode, embarrassingMode, customList);
      const picked = pickRandomUnseen(pool, [], []);
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.would_you_rather"] = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: false,
        revealedEarly: false,
        roundNumber: (room.gameState.would_you_rather?.roundNumber ?? 0) + 1,
        matchScoredForRound: 0,
      };
      clearAnswers = true;
    } else if (category === "mind_meld" && room.mode === "mind_meld") {
      const pool = getIntensityDeck(roomMode, embarrassingMode).mindMeld;
      const picked = pickRandomUnseen(pool, [], []);
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.mind_meld"] = {
        questionIndex: 0,
        order: [],
        currentQuestionId: picked.item?.id ?? null,
        exhausted: false,
        revealedEarly: false,
        roundNumber: (room.gameState.mind_meld?.roundNumber ?? 0) + 1,
        awardedForRound: 0,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      clearAnswers = true;
    } else if (category === "truth" || category === "dare") {
      const td = room.gameState.truth_dare ?? createInitialTruthDareState();
      updatePayload["gameState.truth_dare"] = {
        ...td,
        usedTruthIds: category === "truth" ? [] : td.usedTruthIds,
        usedDareIds: category === "dare" ? [] : td.usedDareIds,
        exhaustedType: null,
        cardStatus: "picking",
        cardId: null,
        cardText: null,
        cardAuthorName: null,
        lastActionNote:
          category === "truth"
            ? "✨ تم تجديد جميع بطاقات الصراحة بنجاح!"
            : "✨ تم تجديد جميع بطاقات التحدي بنجاح!",
      };
    } else if (category === "riddles" && room.mode === "riddles") {
      const pool = getRiddlesDeck(roomMode);
      const picked = pickRandomUnseen(pool, [], []);
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.riddles"] = {
        currentRiddleId: picked.item?.id ?? null,
        exhausted: false,
        revealed: false,
        winnerId: null,
        winnerName: null,
        roundNumber: (room.gameState.riddles?.roundNumber ?? 0) + 1,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      clearAnswers = true;
    } else if (
      (category === "quick_trivia" && room.mode === "quick_trivia") ||
      (category === "general_culture" && room.mode === "general_culture")
    ) {
      const pool =
        category === "quick_trivia"
          ? getQuickTriviaDeck(roomMode)
          : getGeneralCultureDeck(roomMode);
      const picked = pickRandomUnseen(pool, [], []);
      nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      const prev = room.gameState[category];
      updatePayload[`gameState.${category}`] = {
        currentQuestionId: picked.item?.id ?? null,
        exhausted: false,
        revealed: false,
        scoredForRound: prev?.scoredForRound ?? 0,
        roundNumber: (prev?.roundNumber ?? 0) + 1,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      clearAnswers = true;
    } else if (category === "bus_complete" && room.mode === "bus_complete") {
      const picked = pickRandomUnseenLetter([], []);
      nextUsedMap[bucketKey] = picked.nextUsed;
      updatePayload["gameState.usedQuestionIds"] = nextUsedMap;
      updatePayload["gameState.bus_complete"] = {
        letter: picked.letter ?? "أ",
        usedLetters: picked.nextUsed,
        status: "playing",
        stoppedById: null,
        stoppedByName: null,
        roundPoints: {},
        roundNumber: (room.gameState.bus_complete?.roundNumber ?? 0) + 1,
        exhausted: false,
      };
      if (room.gameState.timer) {
        updatePayload["gameState.timer"] = restartTimerIfEnabled(
          room.gameState.timer
        );
      }
      clearAnswers = true;
    }

    tx.update(roomRef, updatePayload);
    if (clearAnswers) {
      for (const ref of playerRefs) {
        tx.update(ref, { lastAnswer: null, busAnswers: null });
      }
    }
  });
}

// ============================================================
// GAME 1: XO (Tic-Tac-Toe — Duo Only)
// ============================================================
export async function playXOMove(
  roomCode: string,
  playerId: PlayerId,
  cellIndex: number
): Promise<void> {
  if (cellIndex < 0 || cellIndex > 8) return;
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "xo" || room.currentTurn !== playerId) return;

    const xo = room.gameState.xo ?? createInitialXOState();
    if (xo.winner !== null || xo.board[cellIndex] !== null) return;

    const mark: "X" | "O" = playerId === "p1" ? "X" : "O";
    const nextBoard = [...xo.board];
    nextBoard[cellIndex] = mark;

    const { winner, winningLine } = checkXOWinner(nextBoard);
    const nextWins = { ...xo.xoWins };
    const nextScores = { ...room.scores };

    if (winner === "X") {
      nextWins.p1 += 1;
      nextScores.p1 = (nextScores.p1 ?? 0) + 1;
    } else if (winner === "O") {
      nextWins.p2 += 1;
      nextScores.p2 = (nextScores.p2 ?? 0) + 1;
    } else if (winner === "draw") {
      nextWins.draws += 1;
    }

    const nextTurn: PlayerId = playerId === "p1" ? "p2" : "p1";

    tx.update(roomRef, {
      currentTurn: winner ? room.currentTurn : nextTurn,
      scores: nextScores,
      "gameState.xo": {
        ...xo,
        board: nextBoard,
        winner,
        winningLine,
        xoWins: nextWins,
      },
      updatedAt: serverTimestamp(),
    });
  });
}

// ============================================================
// GAME 2 & 3: Secret Voting ("who_is_more" & "would_you_rather")
// ============================================================
export async function submitSecretVote(
  roomCode: string,
  mode: "who_is_more" | "would_you_rather",
  playerId: PlayerId,
  answer: string
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== mode) return;

    const order = getRoomPlayerOrder(room);
    const playerSnaps = await Promise.all(
      order.map((pid) => tx.get(getPlayerRef(roomCode, pid)))
    );

    const myIndex = order.indexOf(playerId);
    if (myIndex === -1) return;
    const mySnap = playerSnaps[myIndex];
    const myData = mySnap.exists() ? (mySnap.data() as PlayerDoc) : null;
    if (myData?.lastAnswer !== null && myData?.lastAnswer !== undefined) {
      return;
    }

    const activeAnswers: string[] = [];
    let allAnswered = true;
    order.forEach((pid, idx) => {
      if (!playerSnaps[idx].exists()) return;
      const ans =
        pid === playerId
          ? answer
          : (playerSnaps[idx].data() as PlayerDoc).lastAnswer ?? null;
      if (ans === null) {
        allAnswered = false;
      } else {
        activeAnswers.push(ans);
      }
    });

    tx.update(getPlayerRef(roomCode, playerId), { lastAnswer: answer });

    const gameSlice = room.gameState[mode];
    if (
      gameSlice &&
      allAnswered &&
      activeAnswers.length >= 2 &&
      gameSlice.matchScoredForRound !== gameSlice.roundNumber
    ) {
      const counts = new Map<string, number>();
      for (const ans of activeAnswers) {
        counts.set(ans, (counts.get(ans) ?? 0) + 1);
      }
      const maxCount = Math.max(...counts.values());
      const isMatch =
        activeAnswers.length === 2
          ? maxCount === 2
          : maxCount > activeAnswers.length / 2;

      if (isMatch) {
        tx.update(roomRef, {
          "scores.matchCount": (room.scores.matchCount ?? 0) + 1,
          [`gameState.${mode}.matchScoredForRound`]: gameSlice.roundNumber,
          updatedAt: serverTimestamp(),
        });
        return;
      }
    }

    tx.update(roomRef, { updatedAt: serverTimestamp() });
  });
}

export async function hostRevealRoundEarly(
  roomCode: string,
  mode: "who_is_more" | "would_you_rather" | "mind_meld"
): Promise<void> {
  await updateDoc(getRoomRef(roomCode), {
    [`gameState.${mode}.revealedEarly`]: true,
    updatedAt: serverTimestamp(),
  });
}

export async function hostNextSecretVoteRound(
  roomCode: string,
  mode: "who_is_more" | "would_you_rather",
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== mode) return;

    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode =
      roomMode === "kids" ? false : Boolean(room.embarrassingMode);
    const bucketKey = getQuestionBucketKey(roomMode, embarrassingMode, mode);
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const current = room.gameState[mode];
    let picked: {
      item: { id: string } | null;
      nextFirestoreUsed: string[];
      exhausted: boolean;
    };

    if (mode === "who_is_more") {
      const pool = getIntensityDeck(roomMode, embarrassingMode).whoIsMore;
      picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds
      );
    } else {
      const customList = room.gameState.customWouldYouRather ?? [];
      const pool = getWyrCombinedPool(roomMode, embarrassingMode, customList);
      const customIds = new Set(customList.map((c) => c.id));
      picked = pickRandomUnseen(
        pool,
        nextUsedMap[bucketKey] ?? [],
        clientUsedIds,
        customIds
      );
    }

    nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

    const nextState: SecretVoteGameState = {
      questionIndex: 0,
      order: [],
      currentQuestionId: picked.item?.id ?? null,
      exhausted: picked.exhausted,
      revealedEarly: false,
      roundNumber: (current?.roundNumber ?? 0) + 1,
      matchScoredForRound: current?.matchScoredForRound ?? 0,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.usedQuestionIds": nextUsedMap,
      [`gameState.${mode}`]: nextState,
      updatedAt: serverTimestamp(),
    };

    if (mode === "who_is_more" && room.gameState.timer) {
      updatePayload["gameState.timer"] = restartTimerIfEnabled(
        room.gameState.timer
      );
    }

    tx.update(roomRef, updatePayload);
    for (const ref of playerRefs) {
      tx.update(ref, { lastAnswer: null });
    }
  });
}

// ============================================================
// GAME 4: Truth or Dare (Multiplayer Turn Cycling + Custom)
// ============================================================
function pickUnseenTruthDare(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  type: "truth" | "dare",
  firestoreUsed: string[],
  clientUsed: string[],
  customItems: CustomTruthDareItem[] = []
): {
  item: { id: string; text: string; authorName: string | null } | null;
  nextFirestoreUsed: string[];
  exhausted: boolean;
} {
  const safeEmbarrassing = roomMode === "kids" ? false : embarrassingMode;
  const basePool = getTruthDareBasePool(roomMode, safeEmbarrassing, type).map(
    (card) => ({
      id: card.id,
      text: card.text,
      authorName: null as string | null,
    })
  );

  const customPool = customItems
    .filter((item) => item.type === type)
    .map((item) => ({
      id: item.id,
      text: item.text,
      authorName: item.addedByName,
    }));

  const combined = [...basePool, ...customPool];
  const customIds = new Set(customPool.map((c) => c.id));

  return pickRandomUnseen(combined, firestoreUsed, clientUsed, customIds);
}

export async function drawTruthOrDareCard(
  roomCode: string,
  playerId: PlayerId,
  type: "truth" | "dare",
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerId) return;

    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode =
      roomMode === "kids" ? false : Boolean(room.embarrassingMode);
    const bucketKey = getQuestionBucketKey(roomMode, embarrassingMode, type);
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const td = room.gameState.truth_dare ?? createInitialTruthDareState();
    const picked = pickUnseenTruthDare(
      roomMode,
      embarrassingMode,
      type,
      nextUsedMap[bucketKey] ?? [],
      clientUsedIds,
      room.gameState.customTruthDare ?? []
    );

    if (picked.exhausted || !picked.item) {
      tx.update(roomRef, {
        "gameState.truth_dare": {
          ...td,
          selectedType: type,
          exhaustedType: type,
          cardStatus: "picking",
          cardId: null,
          cardText: null,
          cardAuthorName: null,
          lastActionNote: null,
        },
        updatedAt: serverTimestamp(),
      });
      return;
    }

    nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

    const nextTd: TruthDareGameState = {
      ...td,
      selectedType: type,
      cardId: picked.item.id,
      cardText: picked.item.text,
      cardAuthorName: picked.item.authorName,
      usedTruthIds:
        type === "truth" ? picked.nextFirestoreUsed : td.usedTruthIds,
      usedDareIds: type === "dare" ? picked.nextFirestoreUsed : td.usedDareIds,
      cardStatus: "revealed",
      exhaustedType: null,
      lastActionNote: null,
    };

    tx.update(roomRef, {
      "gameState.usedQuestionIds": nextUsedMap,
      "gameState.truth_dare": nextTd,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function completeTruthOrDareCard(
  roomCode: string,
  playerId: PlayerId
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerId) return;

    const td = room.gameState.truth_dare;
    if (!td || td.cardStatus !== "revealed") return;

    const nextTurn = getNextTurnPlayer(room, playerId);
    const nextScores = {
      ...room.scores,
      [playerId]: (room.scores[playerId] ?? 0) + 1,
    };

    tx.update(roomRef, {
      currentTurn: nextTurn,
      scores: nextScores,
      "gameState.truth_dare": {
        ...td,
        selectedType: null,
        cardId: null,
        cardText: null,
        cardAuthorName: null,
        cardStatus: "picking",
        exhaustedType: null,
        lastActionNote: "تم التنفيذ بنجاح! (+1 نقطة)",
      },
      updatedAt: serverTimestamp(),
    });
  });
}

export async function skipTruthOrDareCard(
  roomCode: string,
  playerId: PlayerId,
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerId) return;

    const td = room.gameState.truth_dare;
    const skipsLeft = room.gameState.skipsLeft ?? {};
    const remainingSkips = skipsLeft[playerId] ?? 2;
    if (!td || td.cardStatus !== "revealed" || !td.selectedType) return;
    if (remainingSkips <= 0) return;

    const type = td.selectedType;
    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode =
      roomMode === "kids" ? false : Boolean(room.embarrassingMode);
    const bucketKey = getQuestionBucketKey(roomMode, embarrassingMode, type);
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const picked = pickUnseenTruthDare(
      roomMode,
      embarrassingMode,
      type,
      nextUsedMap[bucketKey] ?? [],
      clientUsedIds,
      room.gameState.customTruthDare ?? []
    );

    if (picked.exhausted || !picked.item) {
      tx.update(roomRef, {
        "gameState.truth_dare": {
          ...td,
          exhaustedType: type,
          cardStatus: "picking",
          cardId: null,
          cardText: null,
          cardAuthorName: null,
          lastActionNote: null,
        },
        updatedAt: serverTimestamp(),
      });
      return;
    }

    nextUsedMap[bucketKey] = picked.nextFirestoreUsed;
    const nextSkips = {
      ...skipsLeft,
      [playerId]: remainingSkips - 1,
    };

    const nextTd: TruthDareGameState = {
      ...td,
      cardId: picked.item.id,
      cardText: picked.item.text,
      cardAuthorName: picked.item.authorName,
      usedTruthIds:
        type === "truth" ? picked.nextFirestoreUsed : td.usedTruthIds,
      usedDareIds: type === "dare" ? picked.nextFirestoreUsed : td.usedDareIds,
      cardStatus: "revealed",
      exhaustedType: null,
      lastActionNote: "تم التخطي وسحب بطاقة بديلة!",
    };

    tx.update(roomRef, {
      "gameState.usedQuestionIds": nextUsedMap,
      "gameState.skipsLeft": nextSkips,
      "gameState.truth_dare": nextTd,
      updatedAt: serverTimestamp(),
    });
  });
}

// ============================================================
// GAME 5: Memory Match 4x4 (Multiplayer Turn Rotation)
// ============================================================
export async function flipMemoryCard(
  roomCode: string,
  playerId: PlayerId,
  cardIndex: number
): Promise<
  | { outcome: "ignored" }
  | { outcome: "first_card" }
  | { outcome: "matched" }
  | { outcome: "mismatch"; indices: [number, number]; nextTurn: PlayerId }
> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return { outcome: "ignored" as const };
    const room = snap.data() as RoomDoc;

    if (room.mode !== "memory" || room.currentTurn !== playerId) {
      return { outcome: "ignored" as const };
    }

    const order = getRoomPlayerOrder(room);
    const cards = room.gameState.cards ?? [];
    const meta = room.gameState.memoryMeta ?? createInitialMemoryMeta(order);

    if (
      meta.isLocked ||
      meta.winner !== null ||
      cardIndex < 0 ||
      cardIndex >= cards.length
    ) {
      return { outcome: "ignored" as const };
    }

    const targetCard = cards[cardIndex];
    if (
      !targetCard ||
      targetCard.isFlipped ||
      targetCard.isMatched ||
      meta.flippedIndices.includes(cardIndex)
    ) {
      return { outcome: "ignored" as const };
    }

    const nextCards = cards.map((card, idx) =>
      idx === cardIndex ? { ...card, isFlipped: true } : card
    );

    if (meta.flippedIndices.length === 0) {
      tx.update(roomRef, {
        "gameState.cards": nextCards,
        "gameState.memoryMeta": {
          ...meta,
          flippedIndices: [cardIndex],
          lastMatchBy: null,
        },
        updatedAt: serverTimestamp(),
      });
      return { outcome: "first_card" as const };
    }

    const firstIndex = meta.flippedIndices[0];
    const firstCard = nextCards[firstIndex];
    const secondCard = nextCards[cardIndex];

    if (firstCard.symbolId === secondCard.symbolId) {
      const matchedCards = nextCards.map((card, idx) =>
        idx === firstIndex || idx === cardIndex
          ? { ...card, isFlipped: true, isMatched: true, matchedBy: playerId }
          : card
      );

      const nextMemScores: Record<string, number> = {
        ...meta.memoryScores,
        [playerId]: (meta.memoryScores?.[playerId] ?? 0) + 1,
      };
      const nextRoomScores = {
        ...room.scores,
        [playerId]: (room.scores[playerId] ?? 0) + 1,
      };

      const allMatched = matchedCards.every((c) => c.isMatched);
      let winner: PlayerId | "draw" | null = null;
      if (allMatched) {
        const entries = order.map((pid) => ({
          pid,
          score: nextMemScores[pid] ?? 0,
        }));
        const maxScore = Math.max(...entries.map((e) => e.score));
        const leaders = entries.filter((e) => e.score === maxScore);
        winner = leaders.length === 1 ? leaders[0].pid : "draw";
      }

      tx.update(roomRef, {
        scores: nextRoomScores,
        "gameState.cards": matchedCards,
        "gameState.memoryMeta": {
          ...meta,
          flippedIndices: [],
          isLocked: false,
          lockedAt: null,
          memoryScores: nextMemScores,
          winner,
          lastMatchBy: playerId,
        },
        updatedAt: serverTimestamp(),
      });
      return { outcome: "matched" as const };
    }

    const nextTurn = getNextTurnPlayer(room, playerId);
    tx.update(roomRef, {
      "gameState.cards": nextCards,
      "gameState.memoryMeta": {
        ...meta,
        flippedIndices: [firstIndex, cardIndex],
        isLocked: true,
        lockedAt: Date.now(),
        lastMatchBy: null,
      },
      updatedAt: serverTimestamp(),
    });

    return {
      outcome: "mismatch" as const,
      indices: [firstIndex, cardIndex] as [number, number],
      nextTurn,
    };
  });
}

export async function resolveMemoryMismatch(
  roomCode: string,
  indices: [number, number],
  nextTurn: PlayerId
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "memory") return;

    const cards = room.gameState.cards ?? [];
    const meta = room.gameState.memoryMeta;
    if (!meta || !meta.isLocked || meta.flippedIndices.length !== 2) return;

    const [i1, i2] = indices;
    if (meta.flippedIndices[0] !== i1 || meta.flippedIndices[1] !== i2) {
      return;
    }

    const nextCards = cards.map((card, idx) =>
      idx === i1 || idx === i2 ? { ...card, isFlipped: false } : card
    );

    tx.update(roomRef, {
      currentTurn: nextTurn,
      "gameState.cards": nextCards,
      "gameState.memoryMeta": {
        ...meta,
        flippedIndices: [],
        isLocked: false,
        lockedAt: null,
      },
      updatedAt: serverTimestamp(),
    });
  });
}

// ============================================================
// GAME 6: Mind Meld (Multiplayer Open Answer)
// ============================================================
export async function submitMindMeldAnswer(
  roomCode: string,
  playerId: PlayerId,
  answerText: string
): Promise<void> {
  const clean = answerText.trim();
  if (!clean) return;
  const db = getDb();
  const batch = writeBatch(db);
  batch.update(getPlayerRef(roomCode, playerId), { lastAnswer: clean });
  batch.update(getRoomRef(roomCode), { updatedAt: serverTimestamp() });
  await batch.commit();
}

export async function hostAwardMindMeldMatch(
  roomCode: string,
  awardedPlayerIds?: PlayerId[]
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const mm = room.gameState.mind_meld;
    if (!mm || mm.awardedForRound === mm.roundNumber) return;

    const order = getRoomPlayerOrder(room);
    const playerSnaps = await Promise.all(
      order.map((pid) => tx.get(getPlayerRef(roomCode, pid)))
    );

    const answeredIds = order.filter((pid, idx) => {
      if (!playerSnaps[idx].exists()) return false;
      const ans = (playerSnaps[idx].data() as PlayerDoc).lastAnswer;
      return ans !== null && ans !== undefined && ans.trim().length > 0;
    });

    const targets =
      awardedPlayerIds && awardedPlayerIds.length > 0
        ? awardedPlayerIds
        : answeredIds;
    if (targets.length === 0) return;

    const nextScores: RoomScores = {
      ...room.scores,
      matchCount: (room.scores.matchCount ?? 0) + 1,
    };
    for (const pid of targets) {
      nextScores[pid] = (nextScores[pid] ?? 0) + 1;
    }

    tx.update(roomRef, {
      scores: nextScores,
      "gameState.mind_meld.awardedForRound": mm.roundNumber,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function hostNextMindMeldRound(
  roomCode: string,
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode =
      roomMode === "kids" ? false : Boolean(room.embarrassingMode);
    const bucketKey = getQuestionBucketKey(
      roomMode,
      embarrassingMode,
      "mind_meld"
    );
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const pool = getIntensityDeck(roomMode, embarrassingMode).mindMeld;
    const picked = pickRandomUnseen(
      pool,
      nextUsedMap[bucketKey] ?? [],
      clientUsedIds
    );
    nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

    const current = room.gameState.mind_meld;
    const nextMindState: MindMeldGameState = {
      questionIndex: 0,
      order: [],
      currentQuestionId: picked.item?.id ?? null,
      exhausted: picked.exhausted,
      revealedEarly: false,
      roundNumber: (current?.roundNumber ?? 0) + 1,
      awardedForRound: current?.awardedForRound ?? 0,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.usedQuestionIds": nextUsedMap,
      "gameState.mind_meld": nextMindState,
      updatedAt: serverTimestamp(),
    };

    if (room.gameState.timer) {
      updatePayload["gameState.timer"] = restartTimerIfEnabled(
        room.gameState.timer
      );
    }

    tx.update(roomRef, updatePayload);
    for (const ref of playerRefs) {
      tx.update(ref, { lastAnswer: null });
    }
  });
}

// ============================================================
// GAME 7: Riddles & Brain Teasers (ألغاز وذكاء)
// ============================================================
export async function submitRiddleChoice(
  roomCode: string,
  playerId: PlayerId,
  playerName: string,
  choiceIndex: number
): Promise<{ isCorrect: boolean; wonRound: boolean }> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  return runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return { isCorrect: false, wonRound: false };
    const room = roomSnap.data() as RoomDoc;
    const riddles = room.gameState.riddles;
    if (room.mode !== "riddles" || !riddles || riddles.revealed) {
      return { isCorrect: false, wonRound: false };
    }

    const order = getRoomPlayerOrder(room);
    const playerSnaps = await Promise.all(
      order.map((pid) => tx.get(getPlayerRef(roomCode, pid)))
    );

    const myIndex = order.indexOf(playerId);
    if (myIndex === -1) return { isCorrect: false, wonRound: false };
    const myData = playerSnaps[myIndex].exists()
      ? (playerSnaps[myIndex].data() as PlayerDoc)
      : null;
    if (myData?.lastAnswer !== null && myData?.lastAnswer !== undefined) {
      return { isCorrect: false, wonRound: false };
    }

    const roomMode = resolveRoomMode(room.roomMode);
    const riddle = findRiddleById(roomMode, riddles.currentRiddleId);
    const isCorrect = riddle !== null && choiceIndex === riddle.correctIndex;

    tx.update(getPlayerRef(roomCode, playerId), {
      lastAnswer: String(choiceIndex),
    });

    if (isCorrect) {
      const nextScores = {
        ...room.scores,
        [playerId]: (room.scores[playerId] ?? 0) + 1,
      };
      const updatePayload: Record<string, unknown> = {
        scores: nextScores,
        "gameState.riddles": {
          ...riddles,
          revealed: true,
          winnerId: playerId,
          winnerName: playerName,
        } satisfies RiddlesGameState,
        updatedAt: serverTimestamp(),
      };
      const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
      if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;

      tx.update(roomRef, updatePayload);
      return { isCorrect: true, wonRound: true };
    }

    // Check if everyone answered (and missed) -> auto-reveal answer
    const allAnswered = order.every((pid, idx) => {
      if (!playerSnaps[idx].exists()) return true;
      if (pid === playerId) return true;
      const ans = (playerSnaps[idx].data() as PlayerDoc).lastAnswer;
      return ans !== null && ans !== undefined;
    });

    if (allAnswered) {
      const updatePayload: Record<string, unknown> = {
        "gameState.riddles.revealed": true,
        updatedAt: serverTimestamp(),
      };
      const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
      if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;
      tx.update(roomRef, updatePayload);
    } else {
      tx.update(roomRef, { updatedAt: serverTimestamp() });
    }

    return { isCorrect: false, wonRound: false };
  });
}

export async function hostRevealRiddle(roomCode: string): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "riddles" || !room.gameState.riddles) return;

    const updatePayload: Record<string, unknown> = {
      "gameState.riddles.revealed": true,
      updatedAt: serverTimestamp(),
    };
    const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
    if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;
    tx.update(roomRef, updatePayload);
  });
}

export async function hostAwardRiddlePoint(
  roomCode: string,
  winnerId: PlayerId,
  winnerName: string
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const riddles = room.gameState.riddles;
    if (room.mode !== "riddles" || !riddles || riddles.winnerId !== null) {
      return;
    }

    const nextScores = {
      ...room.scores,
      [winnerId]: (room.scores[winnerId] ?? 0) + 1,
    };

    const updatePayload: Record<string, unknown> = {
      scores: nextScores,
      "gameState.riddles": {
        ...riddles,
        revealed: true,
        winnerId,
        winnerName,
      } satisfies RiddlesGameState,
      updatedAt: serverTimestamp(),
    };
    const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
    if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;
    tx.update(roomRef, updatePayload);
  });
}

export async function hostNextRiddle(
  roomCode: string,
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "riddles") return;

    const roomMode = resolveRoomMode(room.roomMode);
    const bucketKey = getQuestionBucketKey(roomMode, false, "riddles");
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };
    const pool = getRiddlesDeck(roomMode);
    const picked = pickRandomUnseen(
      pool,
      nextUsedMap[bucketKey] ?? [],
      clientUsedIds
    );
    nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

    const nextState: RiddlesGameState = {
      currentRiddleId: picked.item?.id ?? null,
      exhausted: picked.exhausted,
      revealed: false,
      winnerId: null,
      winnerName: null,
      roundNumber: (room.gameState.riddles?.roundNumber ?? 0) + 1,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.usedQuestionIds": nextUsedMap,
      "gameState.riddles": nextState,
      updatedAt: serverTimestamp(),
    };
    if (room.gameState.timer) {
      updatePayload["gameState.timer"] = restartTimerIfEnabled(
        room.gameState.timer
      );
    }

    tx.update(roomRef, updatePayload);
    for (const ref of playerRefs) {
      tx.update(ref, { lastAnswer: null });
    }
  });
}

// ============================================================
// GAME 8 & 10: Quick Trivia & General Culture (Simultaneous MCQ)
// ============================================================
export async function submitQuizChoice(
  roomCode: string,
  mode: "quick_trivia" | "general_culture",
  playerId: PlayerId,
  choiceIndex: number
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    const quiz = room.gameState[mode];
    if (room.mode !== mode || !quiz || quiz.revealed) return;

    const order = getRoomPlayerOrder(room);
    const playerSnaps = await Promise.all(
      order.map((pid) => tx.get(getPlayerRef(roomCode, pid)))
    );

    const myIndex = order.indexOf(playerId);
    if (myIndex === -1) return;
    const myData = playerSnaps[myIndex].exists()
      ? (playerSnaps[myIndex].data() as PlayerDoc)
      : null;
    if (myData?.lastAnswer !== null && myData?.lastAnswer !== undefined) return;

    const answerMap: Record<string, string | null> = {};
    order.forEach((pid, idx) => {
      if (!playerSnaps[idx].exists()) return;
      answerMap[pid] =
        pid === playerId
          ? String(choiceIndex)
          : (playerSnaps[idx].data() as PlayerDoc).lastAnswer ?? null;
    });

    tx.update(getPlayerRef(roomCode, playerId), {
      lastAnswer: String(choiceIndex),
    });

    const activeIds = Object.keys(answerMap);
    const allAnswered =
      activeIds.length > 0 && activeIds.every((pid) => answerMap[pid] !== null);

    if (allAnswered && quiz.scoredForRound !== quiz.roundNumber) {
      const roomMode = resolveRoomMode(room.roomMode);
      const question =
        mode === "quick_trivia"
          ? findQuickTriviaById(roomMode, quiz.currentQuestionId)
          : findGeneralCultureById(roomMode, quiz.currentQuestionId);

      const nextScores = { ...room.scores };
      if (question) {
        const correctStr = String(question.correctIndex);
        for (const pid of activeIds) {
          if (answerMap[pid] === correctStr) {
            nextScores[pid] = (nextScores[pid] ?? 0) + 1;
          }
        }
      }

      const updatePayload: Record<string, unknown> = {
        scores: nextScores,
        [`gameState.${mode}`]: {
          ...quiz,
          revealed: true,
          scoredForRound: quiz.roundNumber,
        } satisfies QuizGameState,
        updatedAt: serverTimestamp(),
      };
      const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
      if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;

      tx.update(roomRef, updatePayload);
      return;
    }

    tx.update(roomRef, { updatedAt: serverTimestamp() });
  });
}

export async function hostRevealQuiz(
  roomCode: string,
  mode: "quick_trivia" | "general_culture"
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    const quiz = room.gameState[mode];
    if (room.mode !== mode || !quiz || quiz.revealed) return;

    const order = getRoomPlayerOrder(room);
    const playerSnaps = await Promise.all(
      order.map((pid) => tx.get(getPlayerRef(roomCode, pid)))
    );

    const roomMode = resolveRoomMode(room.roomMode);
    const question =
      mode === "quick_trivia"
        ? findQuickTriviaById(roomMode, quiz.currentQuestionId)
        : findGeneralCultureById(roomMode, quiz.currentQuestionId);

    const nextScores = { ...room.scores };
    if (question && quiz.scoredForRound !== quiz.roundNumber) {
      const correctStr = String(question.correctIndex);
      order.forEach((pid, idx) => {
        if (!playerSnaps[idx].exists()) return;
        const ans = (playerSnaps[idx].data() as PlayerDoc).lastAnswer;
        if (ans === correctStr) {
          nextScores[pid] = (nextScores[pid] ?? 0) + 1;
        }
      });
    }

    const updatePayload: Record<string, unknown> = {
      scores: nextScores,
      [`gameState.${mode}`]: {
        ...quiz,
        revealed: true,
        scoredForRound: quiz.roundNumber,
      } satisfies QuizGameState,
      updatedAt: serverTimestamp(),
    };
    const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
    if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;

    tx.update(roomRef, updatePayload);
  });
}

export async function hostNextQuizRound(
  roomCode: string,
  mode: "quick_trivia" | "general_culture",
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== mode) return;

    const roomMode = resolveRoomMode(room.roomMode);
    const bucketKey = getQuestionBucketKey(roomMode, false, mode);
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };
    const pool =
      mode === "quick_trivia"
        ? getQuickTriviaDeck(roomMode)
        : getGeneralCultureDeck(roomMode);
    const picked = pickRandomUnseen(
      pool,
      nextUsedMap[bucketKey] ?? [],
      clientUsedIds
    );
    nextUsedMap[bucketKey] = picked.nextFirestoreUsed;

    const prev = room.gameState[mode];
    const nextState: QuizGameState = {
      currentQuestionId: picked.item?.id ?? null,
      exhausted: picked.exhausted,
      revealed: false,
      scoredForRound: prev?.scoredForRound ?? 0,
      roundNumber: (prev?.roundNumber ?? 0) + 1,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.usedQuestionIds": nextUsedMap,
      [`gameState.${mode}`]: nextState,
      updatedAt: serverTimestamp(),
    };
    if (room.gameState.timer) {
      updatePayload["gameState.timer"] = restartTimerIfEnabled(
        room.gameState.timer
      );
    }

    tx.update(roomRef, updatePayload);
    for (const ref of playerRefs) {
      tx.update(ref, { lastAnswer: null });
    }
  });
}

// ============================================================
// GAME 9: Bus Complete (إنسان حيوان نبات جماد بلاد)
// ============================================================
function sanitizeBusAnswers(raw: BusCompleteAnswers): BusCompleteAnswers {
  return {
    person: raw.person.trim().slice(0, 40),
    animal: raw.animal.trim().slice(0, 40),
    plant: raw.plant.trim().slice(0, 40),
    object: raw.object.trim().slice(0, 40),
    country: raw.country.trim().slice(0, 40),
  };
}

export async function savePlayerBusAnswers(
  roomCode: string,
  playerId: PlayerId,
  answers: BusCompleteAnswers
): Promise<void> {
  const clean = sanitizeBusAnswers(answers);
  await updateDoc(getPlayerRef(roomCode, playerId), {
    busAnswers: clean,
  });
}

export async function triggerBusStop(
  roomCode: string,
  playerId: PlayerId,
  playerName: string,
  myAnswers: BusCompleteAnswers
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const myRef = getPlayerRef(roomCode, playerId);
  const clean = sanitizeBusAnswers(myAnswers);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const bus = room.gameState.bus_complete;
    if (room.mode !== "bus_complete" || !bus || bus.status !== "playing") {
      return;
    }

    tx.update(myRef, { busAnswers: clean });

    const updatePayload: Record<string, unknown> = {
      "gameState.bus_complete": {
        ...bus,
        status: "stopped",
        stoppedById: playerId,
        stoppedByName: playerName,
      } satisfies BusCompleteGameState,
      updatedAt: serverTimestamp(),
    };
    const pausedTimer = pauseTimerIfRunning(room.gameState.timer);
    if (pausedTimer) updatePayload["gameState.timer"] = pausedTimer;

    tx.update(roomRef, updatePayload);
  });
}

export async function hostScoreBusRound(
  roomCode: string,
  pointsByPlayer: Record<string, number>
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const bus = room.gameState.bus_complete;
    if (room.mode !== "bus_complete" || !bus || bus.status === "scored") return;

    const nextScores = { ...room.scores };
    const cleanPoints: Record<string, number> = {};
    for (const [pid, pts] of Object.entries(pointsByPlayer)) {
      const safePts = Math.max(0, Math.min(50, Math.round(pts)));
      cleanPoints[pid] = safePts;
      nextScores[pid] = (nextScores[pid] ?? 0) + safePts;
    }

    tx.update(roomRef, {
      scores: nextScores,
      "gameState.bus_complete": {
        ...bus,
        status: "scored",
        roundPoints: cleanPoints,
      } satisfies BusCompleteGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function hostNextBusRound(
  roomCode: string,
  clientUsedLetters: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const playersSnap = await getDocs(getPlayersColRef(roomCode));
  const playerRefs = playersSnap.docs.map((d) => d.ref);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "bus_complete") return;

    const roomMode = resolveRoomMode(room.roomMode);
    const bucketKey = getQuestionBucketKey(roomMode, false, "bus_complete");
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const picked = pickRandomUnseenLetter(
      nextUsedMap[bucketKey] ?? [],
      clientUsedLetters
    );
    nextUsedMap[bucketKey] = picked.nextUsed;

    const nextBus: BusCompleteGameState = {
      letter: picked.letter ?? "أ",
      usedLetters: picked.nextUsed,
      status: "playing",
      stoppedById: null,
      stoppedByName: null,
      roundPoints: {},
      roundNumber: (room.gameState.bus_complete?.roundNumber ?? 0) + 1,
      exhausted: picked.exhausted,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.usedQuestionIds": nextUsedMap,
      "gameState.bus_complete": nextBus,
      updatedAt: serverTimestamp(),
    };
    if (room.gameState.timer) {
      updatePayload["gameState.timer"] = restartTimerIfEnabled(
        room.gameState.timer
      );
    }

    tx.update(roomRef, updatePayload);
    for (const ref of playerRefs) {
      tx.update(ref, { busAnswers: null, lastAnswer: null });
    }
  });
}

// ============================================================
// SCOREBOARD RESET, TIMER, QUICK REACTIONS
// ============================================================
export async function hostResetScores(roomCode: string): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;

    const resetScores: Record<string, number> = {
      p1: 0,
      p2: 0,
      matchCount: 0,
    };
    for (const pid of getRoomPlayerOrder(room)) {
      resetScores[pid] = 0;
    }

    const updatePayload: Record<string, unknown> = {
      scores: resetScores,
      updatedAt: serverTimestamp(),
    };

    if (room.gameState.xo) {
      updatePayload["gameState.xo.xoWins"] = { p1: 0, p2: 0, draws: 0 };
    }

    tx.update(roomRef, updatePayload);
  });
}

export async function hostUpdateTimer(
  roomCode: string,
  timer: RoundTimerState
): Promise<void> {
  await updateDoc(getRoomRef(roomCode), {
    "gameState.timer": timer,
    updatedAt: serverTimestamp(),
  });
}

export async function sendQuickReaction(
  roomCode: string,
  emoji: string,
  senderRole: PlayerId,
  senderName: string
): Promise<void> {
  await addDoc(getReactionsColRef(roomCode), {
    emoji,
    senderRole,
    senderName,
    clientTs: Date.now(),
    createdAt: serverTimestamp(),
  });
}

export function subscribeToReactions(
  roomCode: string,
  onNewReaction: (reaction: QuickReactionDoc) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    getReactionsColRef(roomCode),
    orderBy("clientTs", "desc"),
    limit(20)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          const data = change.doc.data() as Partial<QuickReactionDoc>;
          if (
            data.emoji &&
            typeof data.senderRole === "string" &&
            data.senderRole.length > 0
          ) {
            onNewReaction({
              id: change.doc.id,
              emoji: data.emoji,
              senderRole: data.senderRole,
              senderName: data.senderName ?? "",
              clientTs:
                typeof data.clientTs === "number" ? data.clientTs : Date.now(),
            });
          }
        }
      });
    },
    (err) => onError?.(err)
  );
}

// ============================================================
// REALTIME GROUP ROOM CHAT (TEXT + SAFARI-FRIENDLY VOICE NOTES)
// ============================================================
export async function sendChatTextMessage(
  roomCode: string,
  senderRole: PlayerId,
  senderName: string,
  text: string
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  await addDoc(getMessagesColRef(roomCode), {
    type: "text",
    text: clean.slice(0, 500),
    senderRole,
    senderName,
    clientTs: Date.now(),
    createdAt: serverTimestamp(),
  });
}

export async function sendChatAudioMessage(
  roomCode: string,
  senderRole: PlayerId,
  senderName: string,
  audioDataUrl: string,
  audioDurationSec: number,
  audioMimeType = "audio/mp4"
): Promise<void> {
  if (!audioDataUrl.startsWith("data:")) {
    throw new Error("تعذر قراءة بيانات المقطع الصوتي");
  }
  if (audioDataUrl.length > 740_000) {
    throw new Error(
      "حجم الرسالة الصوتية كبير جداً، سجّل رسالة أقصر (حتى 15 ثانية)"
    );
  }
  await addDoc(getMessagesColRef(roomCode), {
    type: "audio",
    audioDataUrl,
    audioMimeType,
    audioDurationSec: Math.max(1, Math.min(15, Math.round(audioDurationSec))),
    senderRole,
    senderName,
    clientTs: Date.now(),
    createdAt: serverTimestamp(),
  });
}

export function subscribeToChatMessages(
  roomCode: string,
  onMessages: (messages: ChatMessageDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    getMessagesColRef(roomCode),
    orderBy("clientTs", "desc"),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ChatMessageDoc[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<ChatMessageDoc>;
        if (
          (d.type === "text" || d.type === "audio") &&
          typeof d.senderRole === "string" &&
          d.senderRole.length > 0
        ) {
          items.push({
            id: docSnap.id,
            type: d.type,
            text: d.text,
            audioDataUrl: d.audioDataUrl,
            audioMimeType: d.audioMimeType,
            audioDurationSec: d.audioDurationSec,
            senderRole: d.senderRole,
            senderName: d.senderName ?? "",
            clientTs: typeof d.clientTs === "number" ? d.clientTs : Date.now(),
          });
        }
      });
      items.sort((a, b) => a.clientTs - b.clientTs);
      onMessages(items);
    },
    (err) => onError?.(err)
  );
}

// ============================================================
// CUSTOM ROOM QUESTIONS & CHALLENGES
// ============================================================
export async function addCustomTruthOrDare(
  roomCode: string,
  playerId: PlayerId,
  playerName: string,
  type: "truth" | "dare",
  text: string
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;

  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;

    const existing = room.gameState.customTruthDare ?? [];
    const newItem: CustomTruthDareItem = {
      id: `custom_${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type,
      text: clean,
      addedBy: playerId,
      addedByName: playerName,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.customTruthDare": [...existing, newItem],
      updatedAt: serverTimestamp(),
    };

    if (room.gameState.truth_dare?.exhaustedType === type) {
      updatePayload["gameState.truth_dare.exhaustedType"] = null;
    }

    tx.update(roomRef, updatePayload);
  });
}

export async function addCustomWouldYouRather(
  roomCode: string,
  playerId: PlayerId,
  playerName: string,
  optionA: string,
  optionB: string
): Promise<void> {
  const cleanA = optionA.trim();
  const cleanB = optionB.trim();
  if (!cleanA || !cleanB) return;

  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;

    const existing = room.gameState.customWouldYouRather ?? [];
    const newItem: CustomWyrItem = {
      id: `custom_wyr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      optionA: cleanA,
      optionB: cleanB,
      addedBy: playerId,
      addedByName: playerName,
    };

    const updatePayload: Record<string, unknown> = {
      "gameState.customWouldYouRather": [...existing, newItem],
      updatedAt: serverTimestamp(),
    };

    if (
      room.mode === "would_you_rather" &&
      room.gameState.would_you_rather?.exhausted
    ) {
      const roomMode = resolveRoomMode(room.roomMode);
      const embarrassingMode =
        roomMode === "kids" ? false : Boolean(room.embarrassingMode);
      const bucketKey = getQuestionBucketKey(
        roomMode,
        embarrassingMode,
        "would_you_rather"
      );
      const nextUsed = [
        ...(room.gameState.usedQuestionIds?.[bucketKey] ?? []),
        newItem.id,
      ];
      updatePayload[`gameState.usedQuestionIds.${bucketKey}`] = nextUsed;
      updatePayload["gameState.would_you_rather.currentQuestionId"] = newItem.id;
      updatePayload["gameState.would_you_rather.exhausted"] = false;
    }

    tx.update(roomRef, updatePayload);
  });
}

export async function updatePlayerReady(
  roomCode: string,
  playerId: PlayerId,
  isReady: boolean
): Promise<void> {
  await updateDoc(getPlayerRef(roomCode, playerId), { isReady });
}

// ============================================================
// PAUSE / RESUME GAME (SYNCED WITH ROUND TIMER)
// ============================================================
export async function toggleRoomPause(
  roomCode: string,
  paused: boolean,
  actorName?: string,
  actorRole?: PlayerId
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;

    const updatePayload: Record<string, unknown> = {
      isPaused: paused,
      pausedBy: paused ? actorName ?? null : null,
      pausedByRole: paused ? actorRole ?? null : null,
      updatedAt: serverTimestamp(),
    };

    const timer = room.gameState.timer;
    if (timer && timer.enabled) {
      if (paused && timer.isRunning && timer.startedAtMs !== null) {
        const elapsed = Math.max(0, (Date.now() - timer.startedAtMs) / 1000);
        const remaining = Math.max(0, timer.remainingSec - elapsed);
        updatePayload["gameState.timer"] = {
          ...timer,
          isRunning: false,
          startedAtMs: null,
          remainingSec: remaining,
        };
      } else if (!paused && !timer.isRunning && timer.remainingSec > 0) {
        updatePayload["gameState.timer"] = {
          ...timer,
          isRunning: true,
          startedAtMs: Date.now(),
        };
      }
    }

    tx.update(roomRef, updatePayload);
  });
}

// ============================================================
// PRESENCE & AWAY TRACKING (online | away)
// ============================================================
export async function updatePlayerPresence(
  roomCode: string,
  playerId: PlayerId,
  presence: PresenceStatus
): Promise<void> {
  try {
    await setDoc(
      getPlayerRef(roomCode, playerId),
      {
        presence,
        lastSeenAt: Date.now(),
      },
      { merge: true }
    );
  } catch {
    // Ignore transient network errors when tab is backgrounding/closing
  }
}

// ============================================================
// MESH WEBRTC GROUP VOICE & VIDEO CALL SIGNALING
// (`call_session/active` + `call_signals/{pairKey}` + `candidates`)
// ============================================================
async function clearStaleCallSignals(roomCode: string): Promise<void> {
  try {
    const db = getDb();
    const signalsSnap = await getDocs(getCallSignalsColRef(roomCode));
    if (signalsSnap.empty) return;
    const batch = writeBatch(db);
    for (const sigDoc of signalsSnap.docs) {
      const candSnap = await getDocs(
        getCallPairCandidatesColRef(roomCode, sigDoc.id)
      );
      candSnap.forEach((c) => batch.delete(c.ref));
      batch.delete(sigDoc.ref);
    }
    await batch.commit();
  } catch {
    // Non-fatal cleanup
  }
}

export async function startGroupCallSession(
  roomCode: string,
  callId: string,
  type: CallType,
  initiatorId: PlayerId,
  initiatorName: string,
  filter: VideoFilterId = "none"
): Promise<void> {
  await clearStaleCallSignals(roomCode);
  const payload: GroupCallSessionDoc = {
    callId,
    type,
    status: "active",
    initiatorId,
    initiatorName,
    participants: {
      [initiatorId]: {
        name: initiatorName,
        joinedAt: Date.now(),
        filter,
        micMuted: false,
        camOff: type === "audio",
      },
    },
    declinedBy: {},
    createdAtMs: Date.now(),
  };
  await setDoc(getGroupCallSessionRef(roomCode), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function joinGroupCallSession(
  roomCode: string,
  callId: string,
  playerId: PlayerId,
  playerName: string,
  type: CallType,
  filter: VideoFilterId = "none"
): Promise<void> {
  const db = getDb();
  const ref = getGroupCallSessionRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = snap.data() as GroupCallSessionDoc;
    if (current.callId !== callId || current.status !== "active") return;

    const nextParticipants: Record<string, CallParticipantInfo> = {
      ...(current.participants ?? {}),
      [playerId]: {
        name: playerName,
        joinedAt: Date.now(),
        filter,
        micMuted: false,
        camOff: type === "audio",
      },
    };
    const nextDeclined = { ...(current.declinedBy ?? {}) };
    delete nextDeclined[playerId];

    tx.update(ref, {
      participants: nextParticipants,
      declinedBy: nextDeclined,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function updateCallParticipantState(
  roomCode: string,
  callId: string,
  playerId: PlayerId,
  patch: Partial<Pick<CallParticipantInfo, "filter" | "micMuted" | "camOff">>
): Promise<void> {
  const db = getDb();
  const ref = getGroupCallSessionRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = snap.data() as GroupCallSessionDoc;
    if (current.callId !== callId || current.status !== "active") return;
    const existing = current.participants?.[playerId];
    if (!existing) return;

    tx.update(ref, {
      [`participants.${playerId}`]: {
        ...existing,
        ...patch,
      },
      updatedAt: serverTimestamp(),
    });
  });
}

export async function leaveGroupCallSession(
  roomCode: string,
  callId: string,
  playerId: PlayerId
): Promise<void> {
  const db = getDb();
  const ref = getGroupCallSessionRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = snap.data() as GroupCallSessionDoc;
    if (current.callId !== callId) return;

    const nextParticipants = { ...(current.participants ?? {}) };
    delete nextParticipants[playerId];
    const remainingCount = Object.keys(nextParticipants).length;

    tx.update(ref, {
      participants: nextParticipants,
      status: remainingCount === 0 ? "ended" : current.status,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function declineGroupCallSession(
  roomCode: string,
  callId: string,
  playerId: PlayerId,
  isDuoRoom: boolean
): Promise<void> {
  const db = getDb();
  const ref = getGroupCallSessionRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = snap.data() as GroupCallSessionDoc;
    if (current.callId !== callId || current.status !== "active") return;

    const nextDeclined = {
      ...(current.declinedBy ?? {}),
      [playerId]: true,
    };

    tx.update(ref, {
      declinedBy: nextDeclined,
      status: isDuoRoom ? "ended" : current.status,
      updatedAt: serverTimestamp(),
    });
  });
}

export function subscribeToGroupCallSession(
  roomCode: string,
  onSession: (session: GroupCallSessionDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getGroupCallSessionRef(roomCode),
    (snap) => {
      if (!snap.exists()) {
        onSession(null);
        return;
      }
      onSession(snap.data() as GroupCallSessionDoc);
    },
    (err) => onError?.(err)
  );
}

export async function setPairOffer(
  roomCode: string,
  pairKey: string,
  callId: string,
  from: PlayerId,
  to: PlayerId,
  offer: CallSdpPayload
): Promise<void> {
  await setDoc(getCallPairRef(roomCode, pairKey), {
    callId,
    from,
    to,
    offer,
    updatedAt: serverTimestamp(),
  });
}

export async function setPairAnswer(
  roomCode: string,
  pairKey: string,
  callId: string,
  answer: CallSdpPayload
): Promise<void> {
  const db = getDb();
  const ref = getCallPairRef(roomCode, pairKey);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const data = snap.data() as CallPairSignalDoc;
    if (data.callId !== callId) return;
    tx.update(ref, {
      answer,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function addPairIceCandidate(
  roomCode: string,
  pairKey: string,
  callId: string,
  from: PlayerId,
  candidate: RTCIceCandidateInit
): Promise<void> {
  await addDoc(getCallPairCandidatesColRef(roomCode, pairKey), {
    callId,
    from,
    candidate,
    createdAt: serverTimestamp(),
  });
}

export function subscribeToPairSignal(
  roomCode: string,
  pairKey: string,
  callId: string,
  onSignal: (signal: CallPairSignalDoc) => void
): Unsubscribe {
  return onSnapshot(getCallPairRef(roomCode, pairKey), (snap) => {
    if (!snap.exists()) return;
    const data = snap.data() as CallPairSignalDoc;
    if (data.callId === callId) {
      onSignal(data);
    }
  });
}

export function subscribeToPairCandidates(
  roomCode: string,
  pairKey: string,
  callId: string,
  remoteId: PlayerId,
  onCandidate: (candidate: RTCIceCandidateInit) => void
): Unsubscribe {
  return onSnapshot(
    getCallPairCandidatesColRef(roomCode, pairKey),
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type === "added") {
          const d = change.doc.data() as {
            callId?: string;
            from?: PlayerId;
            candidate?: RTCIceCandidateInit;
          };
          if (d.callId === callId && d.from === remoteId && d.candidate) {
            onCandidate(d.candidate);
          }
        }
      });
    }
  );
}
