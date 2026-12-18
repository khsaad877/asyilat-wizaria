import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { getDb } from "./firebase";
import {
  DARE_CARDS,
  MEMORY_SYMBOLS,
  MIND_MELD_QUESTIONS,
  TRUTH_CARDS,
  WHO_IS_MORE_QUESTIONS,
  WOULD_YOU_RATHER_QUESTIONS,
  createShuffledOrder,
} from "./couplesData";
import type {
  GameMode,
  MemoryCard,
  MemoryMetaState,
  MindMeldGameState,
  PlayerDoc,
  PlayerId,
  RoomDoc,
  RoomGameState,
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

function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function normalizeRoomCode(raw: string): string {
  // Convert Arabic-Indic digits (٠-٩) to Western digits (0-9) and keep digits only
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  const converted = raw.replace(/[٠-٩]/g, (ch) =>
    String(arabicDigits.indexOf(ch))
  );
  return converted.replace(/\D/g, "").slice(0, 4);
}

export function createShuffledMemoryDeck(): MemoryCard[] {
  const doubled = [...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS];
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

function createInitialSecretVoteState(
  totalQuestions: number,
  roundNumber = 1
): SecretVoteGameState {
  return {
    questionIndex: 0,
    order: createShuffledOrder(totalQuestions),
    roundNumber,
    matchScoredForRound: 0,
  };
}

function createInitialTruthDareState(): TruthDareGameState {
  return {
    selectedType: null,
    cardId: null,
    cardText: null,
    usedTruthIds: [],
    usedDareIds: [],
    cardStatus: "picking",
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

function createInitialMindMeldState(roundNumber = 1): MindMeldGameState {
  return {
    questionIndex: 0,
    order: createShuffledOrder(MIND_MELD_QUESTIONS.length),
    roundNumber,
    awardedForRound: 0,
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
 * Create a new room as Host (p1) with a guaranteed unique 4-digit guestCode
 */
export async function createRoomAsHost(
  hostName: string
): Promise<{ roomCode: string; hostName: string }> {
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
    },
    updatedAt: serverTimestamp(),
  };

  const hostPayload = {
    name: cleanName,
    role: "host" as const,
    isReady: true,
    lastAnswer: null,
    joinedAt: serverTimestamp(),
  };

  batch.set(roomRef, roomPayload);
  batch.set(hostRef, hostPayload);
  await batch.commit();

  return { roomCode: chosenCode, hostName: cleanName };
}

/**
 * Join an existing room as Guest (p2), validating room existence, capacity, and saved session
 */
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

/**
 * Verify access when loading /room/[code] directly or refreshing the page
 */
export async function checkRoomAccess(
  rawCode: string,
  savedSession: StoredSession | null
): Promise<RoomAccessResult> {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== 4) {
    return {
      status: "not_found",
      message: "رقم الغرفة غير صحيح أو غير موجود",
    };
  }

  const roomSnap = await getDoc(getRoomRef(code));
  if (!roomSnap.exists()) {
    return {
      status: "not_found",
      message: "رقم الغرفة غير صحيح أو غير موجود",
    };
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
    return {
      status: "full",
      message: "الغرفة مكتملة بالفعل",
    };
  }

  return {
    status: "can_join_as_guest",
    hostName: room.hostName,
  };
}

/**
 * Realtime listener for the room document
 */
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

/**
 * Realtime listener for both players (p1 & p2)
 */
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

/**
 * Host selects and opens a game for both players simultaneously
 */
export async function hostSelectGame(
  roomCode: string,
  mode: Exclude<GameMode, "menu">,
  existingGameState?: RoomGameState
): Promise<void> {
  const db = getDb();
  const batch = writeBatch(db);
  const roomRef = getRoomRef(roomCode);

  const preservedSkips = existingGameState?.skipsLeft ?? { p1: 2, p2: 2 };
  const nextGameState: RoomGameState = {
    ...(existingGameState ?? { skipsLeft: preservedSkips }),
    skipsLeft: preservedSkips,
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
      const prevRound = existingGameState?.who_is_more?.roundNumber ?? 0;
      nextGameState.who_is_more = createInitialSecretVoteState(
        WHO_IS_MORE_QUESTIONS.length,
        prevRound + 1
      );
      break;
    }
    case "would_you_rather": {
      const prevRound = existingGameState?.would_you_rather?.roundNumber ?? 0;
      nextGameState.would_you_rather = createInitialSecretVoteState(
        WOULD_YOU_RATHER_QUESTIONS.length,
        prevRound + 1
      );
      break;
    }
    case "truth_dare": {
      nextGameState.truth_dare =
        existingGameState?.truth_dare ?? createInitialTruthDareState();
      nextTurn = "p1";
      break;
    }
    case "memory": {
      // Shuffled ONCE on the Host and saved inside gameState.cards
      nextGameState.cards = createShuffledMemoryDeck();
      nextGameState.memoryMeta = createInitialMemoryMeta();
      nextTurn = "p1";
      break;
    }
    case "mind_meld": {
      const prevRound = existingGameState?.mind_meld?.roundNumber ?? 0;
      nextGameState.mind_meld = createInitialMindMeldState(prevRound + 1);
      break;
    }
  }

  batch.update(roomRef, {
    mode,
    currentTurn: nextTurn,
    gameState: nextGameState,
    updatedAt: serverTimestamp(),
  });

  // Reset existing players' secret answers cleanly when switching games
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");
  const [p1Snap, p2Snap] = await Promise.all([getDoc(p1Ref), getDoc(p2Ref)]);
  if (p1Snap.exists()) batch.update(p1Ref, { lastAnswer: null });
  if (p2Snap.exists()) batch.update(p2Ref, { lastAnswer: null });

  await batch.commit();
}

/**
 * Host returns both players to the game menu
 */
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

/**
 * Host restarts the current round / game
 */
export async function hostResetCurrentGame(
  roomCode: string,
  mode: Exclude<GameMode, "menu">,
  existingGameState: RoomGameState
): Promise<void> {
  const db = getDb();
  const batch = writeBatch(db);
  const nextGameState: RoomGameState = {
    ...existingGameState,
    skipsLeft: existingGameState.skipsLeft ?? { p1: 2, p2: 2 },
  };
  let nextTurn: PlayerId = "p1";

  switch (mode) {
    case "xo": {
      const prevStarter = existingGameState.xo?.starter ?? "p1";
      const nextStarter: PlayerId = prevStarter === "p1" ? "p2" : "p1";
      nextGameState.xo = createInitialXOState(
        existingGameState.xo?.xoWins,
        nextStarter
      );
      nextTurn = nextStarter;
      break;
    }
    case "who_is_more": {
      const nextRound = (existingGameState.who_is_more?.roundNumber ?? 0) + 1;
      nextGameState.who_is_more = createInitialSecretVoteState(
        WHO_IS_MORE_QUESTIONS.length,
        nextRound
      );
      break;
    }
    case "would_you_rather": {
      const nextRound =
        (existingGameState.would_you_rather?.roundNumber ?? 0) + 1;
      nextGameState.would_you_rather = createInitialSecretVoteState(
        WOULD_YOU_RATHER_QUESTIONS.length,
        nextRound
      );
      break;
    }
    case "truth_dare": {
      nextGameState.truth_dare = createInitialTruthDareState();
      nextGameState.skipsLeft = { p1: 2, p2: 2 };
      nextTurn = "p1";
      break;
    }
    case "memory": {
      // Shuffled ONCE on the Host and saved inside gameState.cards
      nextGameState.cards = createShuffledMemoryDeck();
      nextGameState.memoryMeta = createInitialMemoryMeta();
      nextTurn = "p1";
      break;
    }
    case "mind_meld": {
      const nextRound = (existingGameState.mind_meld?.roundNumber ?? 0) + 1;
      nextGameState.mind_meld = createInitialMindMeldState(nextRound);
      break;
    }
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

// ============================================================
// GAME 1: XO (Tic-Tac-Toe Neon)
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
      // Already voted this round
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
  mode: "who_is_more" | "would_you_rather"
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);
  const p1Ref = getPlayerRef(roomCode, "p1");
  const p2Ref = getPlayerRef(roomCode, "p2");

  const totalCount =
    mode === "who_is_more"
      ? WHO_IS_MORE_QUESTIONS.length
      : WOULD_YOU_RATHER_QUESTIONS.length;

  await runTransaction(db, async (tx) => {
    const [roomSnap, p1Snap, p2Snap] = await Promise.all([
      tx.get(roomRef),
      tx.get(p1Ref),
      tx.get(p2Ref),
    ]);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;
    if (room.mode !== mode) return;

    const current =
      room.gameState[mode] ?? createInitialSecretVoteState(totalCount, 1);
    let nextIdx = current.questionIndex + 1;
    let nextOrder = current.order;

    if (nextIdx >= nextOrder.length) {
      nextIdx = 0;
      nextOrder = createShuffledOrder(totalCount);
    }

    tx.update(roomRef, {
      [`gameState.${mode}`]: {
        questionIndex: nextIdx,
        order: nextOrder,
        roundNumber: current.roundNumber + 1,
        matchScoredForRound: current.matchScoredForRound,
      },
      updatedAt: serverTimestamp(),
    });
    if (p1Snap.exists()) tx.update(p1Ref, { lastAnswer: null });
    if (p2Snap.exists()) tx.update(p2Ref, { lastAnswer: null });
  });
}

// ============================================================
// GAME 4: Truth or Dare (with persisted gameState.skipsLeft)
// ============================================================
function pickNextTruthDareCard(
  type: "truth" | "dare",
  usedIds: string[],
  excludeId?: string | null
): { id: string; text: string; nextUsedIds: string[] } {
  const pool = type === "truth" ? TRUTH_CARDS : DARE_CARDS;
  let available = pool.filter(
    (card) => !usedIds.includes(card.id) && card.id !== excludeId
  );

  let nextUsed = [...usedIds];
  if (available.length === 0) {
    // All cards seen, reset pool while avoiding immediate repeat
    available = pool.filter((card) => card.id !== excludeId);
    nextUsed = [];
  }

  const chosen = available[Math.floor(Math.random() * available.length)];
  nextUsed.push(chosen.id);
  return { id: chosen.id, text: chosen.text, nextUsedIds: nextUsed };
}

export async function drawTruthOrDareCard(
  roomCode: string,
  playerId: PlayerId,
  type: "truth" | "dare"
): Promise<void> {
  const db = getDb();
  const roomRef = getRoomRef(roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerId) return;

    const td = room.gameState.truth_dare ?? createInitialTruthDareState();
    const usedList = type === "truth" ? td.usedTruthIds : td.usedDareIds;
    const picked = pickNextTruthDareCard(type, usedList, td.cardId);

    const nextTd: TruthDareGameState = {
      ...td,
      selectedType: type,
      cardId: picked.id,
      cardText: picked.text,
      usedTruthIds: type === "truth" ? picked.nextUsedIds : td.usedTruthIds,
      usedDareIds: type === "dare" ? picked.nextUsedIds : td.usedDareIds,
      cardStatus: "revealed",
      lastActionNote: null,
    };

    tx.update(roomRef, {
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
        cardStatus: "picking",
        lastActionNote: "تم التنفيذ بنجاح! (+1 نقطة)",
      },
      updatedAt: serverTimestamp(),
    });
  });
}

export async function skipTruthOrDareCard(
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
    const skipsLeft = room.gameState.skipsLeft ?? { p1: 2, p2: 2 };
    if (!td || td.cardStatus !== "revealed" || !td.selectedType) return;
    if ((skipsLeft[playerId] ?? 0) <= 0) return;

    const type = td.selectedType;
    const usedList = type === "truth" ? td.usedTruthIds : td.usedDareIds;
    const picked = pickNextTruthDareCard(type, usedList, td.cardId);

    const nextSkips = {
      ...skipsLeft,
      [playerId]: skipsLeft[playerId] - 1,
    };

    const nextTd: TruthDareGameState = {
      ...td,
      cardId: picked.id,
      cardText: picked.text,
      usedTruthIds: type === "truth" ? picked.nextUsedIds : td.usedTruthIds,
      usedDareIds: type === "dare" ? picked.nextUsedIds : td.usedDareIds,
      cardStatus: "revealed",
      lastActionNote: "تم التخطي وسحب بطاقة بديلة!",
    };

    tx.update(roomRef, {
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

    // First card of the turn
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

    // Second card of the turn
    const firstIndex = meta.flippedIndices[0];
    const firstCard = nextCards[firstIndex];
    const secondCard = nextCards[cardIndex];

    if (firstCard.symbolId === secondCard.symbolId) {
      // Match!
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

    // Mismatch: keep both visible for ~1 second before flipping back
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
    if (
      meta.flippedIndices[0] !== i1 ||
      meta.flippedIndices[1] !== i2
    ) {
      return;
    }

    const nextCards = cards.map((card, idx) =>
      idx === i1 || idx === i2
        ? { ...card, isFlipped: false }
        : card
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
      "scores.matchCount": (room.scores.matchCount ?? 0) + 1,
      "gameState.mind_meld.awardedForRound": mm.roundNumber,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function hostNextMindMeldRound(roomCode: string): Promise<void> {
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

    const current =
      room.gameState.mind_meld ?? createInitialMindMeldState(1);
    let nextIdx = current.questionIndex + 1;
    let nextOrder = current.order;

    if (nextIdx >= nextOrder.length) {
      nextIdx = 0;
      nextOrder = createShuffledOrder(MIND_MELD_QUESTIONS.length);
    }

    tx.update(roomRef, {
      "gameState.mind_meld": {
        questionIndex: nextIdx,
        order: nextOrder,
        roundNumber: current.roundNumber + 1,
        awardedForRound: current.awardedForRound,
      },
      updatedAt: serverTimestamp(),
    });
    if (p1Snap.exists()) tx.update(p1Ref, { lastAnswer: null });
    if (p2Snap.exists()) tx.update(p2Ref, { lastAnswer: null });
  });
}

/**
 * Helper to touch room status if needed
 */
export async function updatePlayerReady(
  roomCode: string,
  playerId: PlayerId,
  isReady: boolean
): Promise<void> {
  await updateDoc(getPlayerRef(roomCode, playerId), { isReady });
}
