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
import {
  getIntensityDeck,
  getModeMemorySymbols,
  getTruthDareBasePool,
  resolveRoomMode,
} from "./modeData";
import { getQuestionBucketKey } from "./usedQuestions";
import type {
  CallDoc,
  CallSdpPayload,
  CallStatus,
  ChatMessageDoc,
  CustomTruthDareItem,
  CustomWyrItem,
  GameMode,
  MemoryCard,
  MemoryMetaState,
  MindMeldGameState,
  PlayerDoc,
  PlayerId,
  PresenceStatus,
  QuestionCategory,
  QuickReactionDoc,
  RoomDoc,
  RoomGameState,
  RoomMode,
  RoundTimerState,
  SecretVoteGameState,
  StoredSession,
  TruthDareGameState,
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

function getActiveCallRef(roomCode: string) {
  return doc(getDb(), ROOMS_COLLECTION, roomCode, "calls", "active");
}

function getCallCandidatesColRef(
  roomCode: string,
  bucket: "callerCandidates" | "calleeCandidates"
) {
  return collection(
    getDb(),
    ROOMS_COLLECTION,
    roomCode,
    "calls",
    "active",
    bucket
  );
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
  durationSec: 15 | 30 = 15,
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

function createInitialMemoryMeta(): MemoryMetaState {
  return {
    flippedIndices: [],
    isLocked: false,
    lockedAt: null,
    memoryScores: { p1: 0, p2: 0 },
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

/**
 * Picks a random unseen item strictly excluding both Firestore room history and client localStorage history.
 * Never repeats once exhausted — returns exhausted: true so UI offers the Refresh/Reset Deck button.
 */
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

  // Slightly prioritize newly added custom room questions so players enjoy their additions right away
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
// ROOM CREATION, ACCESS, AND SUBSCRIPTIONS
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

  const batch = writeBatch(db);
  const roomRef = getRoomRef(chosenCode);
  const hostRef = getPlayerRef(chosenCode, "p1");

  const roomPayload: Omit<RoomDoc, "updatedAt"> & {
    updatedAt: ReturnType<typeof serverTimestamp>;
  } = {
    roomMode,
    embarrassingMode,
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
      skipsLeft: { p1: 2, p2: 2 },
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
  const p2Ref = getPlayerRef(code, "p2");

  const result = await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) {
      throw new Error("رقم الغرفة غير صحيح أو غير موجود");
    }

    const roomData = roomSnap.data() as RoomDoc;
    const isReturningDevice =
      savedSession !== null && savedSession.roomCode === code;

    if (isReturningDevice && savedSession.role === "p1") {
      return { role: "p1" as PlayerId, name: savedSession.name };
    }

    if (isReturningDevice && savedSession.role === "p2") {
      const p2Snap = await tx.get(p2Ref);
      if (p2Snap.exists()) {
        return {
          role: "p2" as PlayerId,
          name: (p2Snap.data() as PlayerDoc).name || savedSession.name,
        };
      }
    }

    if (roomData.status === "active") {
      throw new Error("الغرفة مكتملة بالفعل");
    }

    const p2Snap = await tx.get(p2Ref);
    if (p2Snap.exists()) {
      throw new Error("الغرفة مكتملة بالفعل");
    }

    tx.set(p2Ref, {
      name: cleanName,
      role: "guest",
      isReady: true,
      lastAnswer: null,
      joinedAt: serverTimestamp(),
    });

    tx.update(roomRef, {
      status: "active",
      updatedAt: serverTimestamp(),
    });

    return { role: "p2" as PlayerId, name: cleanName };
  });

  return { roomCode: code, role: result.role, name: result.name };
}

export type RoomAccessResult =
  | { status: "not_found"; message: string }
  | { status: "full"; message: string }
  | { status: "authorized"; role: PlayerId; name: string }
  | { status: "can_join_as_guest"; hostName: string };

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

  if (savedSession && savedSession.roomCode === code) {
    const playerSnap = await getDoc(getPlayerRef(code, savedSession.role));
    if (playerSnap.exists()) {
      const player = playerSnap.data() as PlayerDoc;
      return {
        status: "authorized",
        role: savedSession.role,
        name: player.name || savedSession.name,
      };
    }
  }

  if (room.status === "active") {
    return { status: "full", message: "الغرفة مكتملة بالفعل" };
  }

  return { status: "can_join_as_guest", hostName: room.hostName };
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
  onData: (players: { p1: PlayerDoc | null; p2: PlayerDoc | null }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getPlayersColRef(roomCode),
    (snapshot) => {
      let p1: PlayerDoc | null = null;
      let p2: PlayerDoc | null = null;
      snapshot.forEach((docSnap) => {
        if (docSnap.id === "p1") p1 = docSnap.data() as PlayerDoc;
        if (docSnap.id === "p2") p2 = docSnap.data() as PlayerDoc;
      });
      onData({ p1, p2 });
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
  const batch = writeBatch(db);
  const roomRef = getRoomRef(roomCode);

  const preservedSkips = existingGameState?.skipsLeft ?? { p1: 2, p2: 2 };
  const nextUsedMap: Record<string, string[]> = {
    ...(existingGameState?.usedQuestionIds ?? {}),
  };

  const nextGameState: RoomGameState = {
    ...(existingGameState ?? { skipsLeft: preservedSkips }),
    skipsLeft: preservedSkips,
    usedQuestionIds: nextUsedMap,
  };

  let nextTurn: PlayerId = "p1";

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
        roomMode,
        embarrassingMode,
        "who_is_more"
      );
      const pool = getIntensityDeck(roomMode, embarrassingMode).whoIsMore;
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
        roundNumber: prevRound + 1,
        matchScoredForRound: 0,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
    case "would_you_rather": {
      const bucketKey = getQuestionBucketKey(
        roomMode,
        embarrassingMode,
        "would_you_rather"
      );
      const customList = existingGameState?.customWouldYouRather ?? [];
      const pool = getWyrCombinedPool(roomMode, embarrassingMode, customList);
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
      nextTurn = "p1";
      break;
    }
    case "memory": {
      nextGameState.cards = createShuffledMemoryDeck(roomMode);
      nextGameState.memoryMeta = createInitialMemoryMeta();
      nextTurn = "p1";
      break;
    }
    case "mind_meld": {
      const bucketKey = getQuestionBucketKey(
        roomMode,
        embarrassingMode,
        "mind_meld"
      );
      const pool = getIntensityDeck(roomMode, embarrassingMode).mindMeld;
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
        roundNumber: prevRound + 1,
        awardedForRound: 0,
      };
      const restartedTimer = restartTimerIfEnabled(existingGameState?.timer);
      if (restartedTimer) nextGameState.timer = restartedTimer;
      break;
    }
  }

  batch.update(roomRef, {
    mode,
    currentTurn: nextTurn,
    gameState: nextGameState,
    updatedAt: serverTimestamp(),
  });

  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");
  const [p1Snap, p2Snap] = await Promise.all([getDoc(p1Ref), getDoc(p2Ref)]);
  if (p1Snap.exists()) batch.update(p1Ref, { lastAnswer: null });
  if (p2Snap.exists()) batch.update(p2Ref, { lastAnswer: null });

  await batch.commit();
}

export async function hostReturnToMenu(roomCode: string): Promise<void> {
  const db = getDb();
  const batch = writeBatch(db);
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");
  const [p1Snap, p2Snap] = await Promise.all([getDoc(p1Ref), getDoc(p2Ref)]);

  batch.update(getRoomRef(roomCode), {
    mode: "menu",
    updatedAt: serverTimestamp(),
  });
  if (p1Snap.exists()) batch.update(p1Ref, { lastAnswer: null });
  if (p2Snap.exists()) batch.update(p2Ref, { lastAnswer: null });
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
  if (mode === "who_is_more" || mode === "would_you_rather" || mode === "mind_meld") {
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
  const batch = writeBatch(db);
  const nextGameState: RoomGameState = {
    ...existingGameState,
    skipsLeft: existingGameState.skipsLeft ?? { p1: 2, p2: 2 },
  };
  let nextTurn: PlayerId = "p1";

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
    nextGameState.skipsLeft = { p1: 2, p2: 2 };
    nextTurn = "p1";
  } else if (mode === "memory") {
    nextGameState.cards = createShuffledMemoryDeck(roomMode);
    nextGameState.memoryMeta = createInitialMemoryMeta();
    nextTurn = "p1";
  }

  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");
  const [p1Snap, p2Snap] = await Promise.all([getDoc(p1Ref), getDoc(p2Ref)]);

  batch.update(getRoomRef(roomCode), {
    currentTurn: nextTurn,
    gameState: nextGameState,
    updatedAt: serverTimestamp(),
  });
  if (p1Snap.exists()) batch.update(p1Ref, { lastAnswer: null });
  if (p2Snap.exists()) batch.update(p2Ref, { lastAnswer: null });

  await batch.commit();
}

/**
 * Toggle "محرجة جداً 🔥" mode in real time for both Host & Guest.
 * Immediately switches active text game to draw from the newly selected intensity deck!
 */
export async function hostToggleEmbarrassingMode(
  roomCode: string,
  nextEnabled: boolean,
  clientUsedIdsForActiveGame: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");

  await runTransaction(db, async (tx) => {
    const [roomSnap, p1Snap, p2Snap] = await Promise.all([
      tx.get(roomRef),
      tx.get(p1Ref),
      tx.get(p2Ref),
    ]);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    const roomMode = resolveRoomMode(room.roomMode);
    const nextUsedMap: Record<string, string[]> = {
      ...(room.gameState.usedQuestionIds ?? {}),
    };

    const updatePayload: Record<string, unknown> = {
      embarrassingMode: nextEnabled,
      updatedAt: serverTimestamp(),
    };

    let shouldClearAnswers = false;

    if (room.mode === "who_is_more") {
      const bucketKey = getQuestionBucketKey(roomMode, nextEnabled, "who_is_more");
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
        roundNumber: prevRound + 1,
        matchScoredForRound: 0,
      };
      shouldClearAnswers = true;
    } else if (room.mode === "mind_meld") {
      const bucketKey = getQuestionBucketKey(roomMode, nextEnabled, "mind_meld");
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
      if (p1Snap.exists()) tx.update(p1Ref, { lastAnswer: null });
      if (p2Snap.exists()) tx.update(p2Ref, { lastAnswer: null });
    }
  });
}

/**
 * Resets a specific exhausted question bucket in BOTH Firestore & triggers localStorage reset on both devices!
 */
export async function hostResetQuestionBucket(
  roomCode: string,
  category: QuestionCategory
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");

  await runTransaction(db, async (tx) => {
    const [roomSnap, p1Snap, p2Snap] = await Promise.all([
      tx.get(roomRef),
      tx.get(p1Ref),
      tx.get(p2Ref),
    ]);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode = Boolean(room.embarrassingMode);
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
    }

    tx.update(roomRef, updatePayload);
    if (clearAnswers) {
      if (p1Snap.exists()) tx.update(p1Ref, { lastAnswer: null });
      if (p2Snap.exists()) tx.update(p2Ref, { lastAnswer: null });
    }
  });
}

// ============================================================
// GAME 1: XO (Tic-Tac-Toe)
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
      nextScores.p1 += 1;
    } else if (winner === "O") {
      nextWins.p2 += 1;
      nextScores.p2 += 1;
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
  const myRef = getPlayerRef(roomCode, playerId);
  const otherId: PlayerId = playerId === "p1" ? "p2" : "p1";
  const otherRef = getPlayerRef(roomCode, otherId);

  await runTransaction(db, async (tx) => {
    const [roomSnap, mySnap, otherSnap] = await Promise.all([
      tx.get(roomRef),
      tx.get(myRef),
      tx.get(otherRef),
    ]);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== mode) return;

    const myData = mySnap.exists() ? (mySnap.data() as PlayerDoc) : null;
    if (myData?.lastAnswer !== null && myData?.lastAnswer !== undefined) {
      return;
    }

    const otherData = otherSnap.exists()
      ? (otherSnap.data() as PlayerDoc)
      : null;
    const otherAnswer = otherData?.lastAnswer ?? null;

    tx.update(myRef, { lastAnswer: answer });

    const gameSlice = room.gameState[mode];
    if (
      gameSlice &&
      otherAnswer !== null &&
      otherAnswer === answer &&
      gameSlice.matchScoredForRound !== gameSlice.roundNumber
    ) {
      tx.update(roomRef, {
        "scores.matchCount": (room.scores.matchCount ?? 0) + 1,
        [`gameState.${mode}.matchScoredForRound`]: gameSlice.roundNumber,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(roomRef, { updatedAt: serverTimestamp() });
    }
  });
}

export async function hostNextSecretVoteRound(
  roomCode: string,
  mode: "who_is_more" | "would_you_rather",
  clientUsedIds: string[] = []
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");

  await runTransaction(db, async (tx) => {
    const [roomSnap, p1Snap, p2Snap] = await Promise.all([
      tx.get(roomRef),
      tx.get(p1Ref),
      tx.get(p2Ref),
    ]);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== mode) return;

    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode = Boolean(room.embarrassingMode);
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
      picked = pickRandomUnseen(pool, nextUsedMap[bucketKey] ?? [], clientUsedIds);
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
    if (p1Snap.exists()) tx.update(p1Ref, { lastAnswer: null });
    if (p2Snap.exists()) tx.update(p2Ref, { lastAnswer: null });
  });
}

// ============================================================
// GAME 4: Truth or Dare (Non-repeating Firestore + localStorage + Custom)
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
  const basePool = getTruthDareBasePool(roomMode, embarrassingMode, type).map(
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
    const embarrassingMode = Boolean(room.embarrassingMode);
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

    const nextTurn: PlayerId = playerId === "p1" ? "p2" : "p1";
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
    const skipsLeft = room.gameState.skipsLeft ?? { p1: 2, p2: 2 };
    if (!td || td.cardStatus !== "revealed" || !td.selectedType) return;
    if ((skipsLeft[playerId] ?? 0) <= 0) return;

    const type = td.selectedType;
    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode = Boolean(room.embarrassingMode);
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
      [playerId]: skipsLeft[playerId] - 1,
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
// GAME 5: Memory Match 4x4 (deck stored in gameState.cards)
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

    const cards = room.gameState.cards ?? [];
    const meta = room.gameState.memoryMeta ?? createInitialMemoryMeta();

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

      const nextMemScores = {
        ...meta.memoryScores,
        [playerId]: (meta.memoryScores[playerId] ?? 0) + 1,
      };
      const nextRoomScores = {
        ...room.scores,
        [playerId]: (room.scores[playerId] ?? 0) + 1,
      };

      const allMatched = matchedCards.every((c) => c.isMatched);
      let winner: PlayerId | "draw" | null = null;
      if (allMatched) {
        if (nextMemScores.p1 > nextMemScores.p2) winner = "p1";
        else if (nextMemScores.p2 > nextMemScores.p1) winner = "p2";
        else winner = "draw";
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

    const nextTurn: PlayerId = playerId === "p1" ? "p2" : "p1";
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
// GAME 6: Mind Meld (Open Answer Guessing)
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

export async function hostAwardMindMeldMatch(roomCode: string): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");

  await runTransaction(db, async (tx) => {
    const [roomSnap, p1Snap, p2Snap] = await Promise.all([
      tx.get(roomRef),
      tx.get(p1Ref),
      tx.get(p2Ref),
    ]);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const p1Ans = p1Snap.exists() ? (p1Snap.data() as PlayerDoc).lastAnswer : null;
    const p2Ans = p2Snap.exists() ? (p2Snap.data() as PlayerDoc).lastAnswer : null;
    if (p1Ans === null || p2Ans === null) return;

    const mm = room.gameState.mind_meld;
    if (!mm || mm.awardedForRound === mm.roundNumber) return;

    tx.update(roomRef, {
      scores: {
        p1: (room.scores.p1 ?? 0) + 1,
        p2: (room.scores.p2 ?? 0) + 1,
        matchCount: (room.scores.matchCount ?? 0) + 1,
      },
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
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");

  await runTransaction(db, async (tx) => {
    const [snap, p1Snap, p2Snap] = await Promise.all([
      tx.get(roomRef),
      tx.get(p1Ref),
      tx.get(p2Ref),
    ]);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const roomMode = resolveRoomMode(room.roomMode);
    const embarrassingMode = Boolean(room.embarrassingMode);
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
    if (p1Snap.exists()) tx.update(p1Ref, { lastAnswer: null });
    if (p2Snap.exists()) tx.update(p2Ref, { lastAnswer: null });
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

    const updatePayload: Record<string, unknown> = {
      scores: { p1: 0, p2: 0, matchCount: 0 },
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
    limit(15)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          const data = change.doc.data() as Partial<QuickReactionDoc>;
          if (
            data.emoji &&
            (data.senderRole === "p1" || data.senderRole === "p2")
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
// REALTIME ROOM CHAT (TEXT + COMPRESSED BASE64 VOICE NOTES)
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
  // Keep well under Firestore's 1MB document limit (~720KB max Base64 payload)
  if (audioDataUrl.length > 740_000) {
    throw new Error("حجم الرسالة الصوتية كبير جداً، سجّل رسالة أقصر (حتى 15 ثانية)");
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
    limit(60)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ChatMessageDoc[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<ChatMessageDoc>;
        if (
          (d.type === "text" || d.type === "audio") &&
          (d.senderRole === "p1" || d.senderRole === "p2")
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

    // If this Truth/Dare type was exhausted, clear the exhausted flag so the new custom card can be drawn!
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

    // If WYR was exhausted, immediately show the newly added custom dilemma!
    if (room.mode === "would_you_rather" && room.gameState.would_you_rather?.exhausted) {
      const roomMode = resolveRoomMode(room.roomMode);
      const embarrassingMode = Boolean(room.embarrassingMode);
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
// WEBRTC VOICE & VIDEO CALL SIGNALING (Firestore `calls/active`)
// ============================================================
async function clearStaleCallCandidates(roomCode: string): Promise<void> {
  try {
    const db = getDb();
    const [callerSnap, calleeSnap] = await Promise.all([
      getDocs(getCallCandidatesColRef(roomCode, "callerCandidates")),
      getDocs(getCallCandidatesColRef(roomCode, "calleeCandidates")),
    ]);
    const batch = writeBatch(db);
    callerSnap.forEach((d) => batch.delete(d.ref));
    calleeSnap.forEach((d) => batch.delete(d.ref));
    if (!callerSnap.empty || !calleeSnap.empty) {
      await batch.commit();
    }
  } catch {
    // Non-fatal cleanup
  }
}

export async function startCallSignal(
  roomCode: string,
  call: CallDoc
): Promise<void> {
  await clearStaleCallCandidates(roomCode);
  await setDoc(getActiveCallRef(roomCode), {
    ...call,
    updatedAt: serverTimestamp(),
  });
}

export async function answerCallSignal(
  roomCode: string,
  callId: string,
  answer: CallSdpPayload
): Promise<void> {
  const db = getDb();
  const ref = getActiveCallRef(roomCode);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = snap.data() as CallDoc;
    if (current.callId !== callId) return;
    tx.update(ref, {
      status: "connected" as CallStatus,
      answer,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function updateCallStatusSignal(
  roomCode: string,
  callId: string,
  status: "ended" | "rejected"
): Promise<void> {
  const db = getDb();
  const ref = getActiveCallRef(roomCode);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = snap.data() as CallDoc;
    if (current.callId !== callId) return;
    tx.update(ref, {
      status,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function addCallIceCandidate(
  roomCode: string,
  bucket: "callerCandidates" | "calleeCandidates",
  callId: string,
  candidate: RTCIceCandidateInit
): Promise<void> {
  await addDoc(getCallCandidatesColRef(roomCode, bucket), {
    callId,
    candidate,
    createdAt: serverTimestamp(),
  });
}

export function subscribeToActiveCall(
  roomCode: string,
  onCall: (call: CallDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getActiveCallRef(roomCode),
    (snap) => {
      if (!snap.exists()) {
        onCall(null);
        return;
      }
      onCall(snap.data() as CallDoc);
    },
    (err) => onError?.(err)
  );
}

export function subscribeToCallCandidates(
  roomCode: string,
  bucket: "callerCandidates" | "calleeCandidates",
  callId: string,
  onCandidate: (candidate: RTCIceCandidateInit) => void
): Unsubscribe {
  return onSnapshot(getCallCandidatesColRef(roomCode, bucket), (snap) => {
    snap.docChanges().forEach((change) => {
      if (change.type === "added") {
        const d = change.doc.data() as {
          callId?: string;
          candidate?: RTCIceCandidateInit;
        };
        if (d.callId === callId && d.candidate) {
          onCandidate(d.candidate);
        }
      }
    });
  });
}
