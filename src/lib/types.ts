import type { Timestamp } from "firebase/firestore";

export type PlayerId = "p1" | "p2";
export type PlayerRole = "host" | "guest";
export type RoomStatus = "waiting" | "active";
export type RoomMode = "couples" | "guys" | "girls";

export type ThemeId =
  | "cyberpunk"
  | "midnight_rose"
  | "neon_violet"
  | "tactical_carbon"
  | "desert_gold"
  | "arctic_slate"
  | "pastel_dream"
  | "peachy_glow"
  | "mint_blossom";

export type GameMode =
  | "menu"
  | "xo"
  | "who_is_more"
  | "would_you_rather"
  | "truth_dare"
  | "memory"
  | "mind_meld";

export interface RoomScores {
  p1: number;
  p2: number;
  matchCount: number;
}

export interface PlayerDoc {
  name: string;
  role: PlayerRole;
  isReady: boolean;
  lastAnswer: string | null;
  joinedAt: Timestamp | null;
}

export type XOCell = "X" | "O" | null;

export interface XOGameState {
  board: XOCell[];
  winner: "X" | "O" | "draw" | null;
  winningLine: number[] | null;
  xoWins: {
    p1: number;
    p2: number;
    draws: number;
  };
  starter: PlayerId;
}

export interface SecretVoteGameState {
  questionIndex: number;
  order: number[];
  roundNumber: number;
  matchScoredForRound: number;
}

export interface TruthDareGameState {
  selectedType: "truth" | "dare" | null;
  cardId: string | null;
  cardText: string | null;
  cardAuthorName?: string | null;
  usedTruthIds: string[];
  usedDareIds: string[];
  cardStatus: "picking" | "revealed";
  lastActionNote: string | null;
}

export interface CustomTruthDareItem {
  id: string;
  type: "truth" | "dare";
  text: string;
  addedBy: PlayerId;
  addedByName: string;
}

export interface CustomWyrItem {
  id: string;
  optionA: string;
  optionB: string;
  addedBy: PlayerId;
  addedByName: string;
}

export interface RoundTimerState {
  enabled: boolean;
  durationSec: 15 | 30;
  isRunning: boolean;
  startedAtMs: number | null;
  remainingSec: number;
}

export interface QuickReactionDoc {
  id: string;
  emoji: string;
  senderRole: PlayerId;
  senderName: string;
  clientTs: number;
}

export interface MemoryCard {
  id: number;
  symbolId: string;
  isFlipped: boolean;
  isMatched: boolean;
  matchedBy: PlayerId | null;
}

export interface MemoryMetaState {
  flippedIndices: number[];
  isLocked: boolean;
  lockedAt: number | null;
  memoryScores: {
    p1: number;
    p2: number;
  };
  winner: PlayerId | "draw" | null;
  lastMatchBy: PlayerId | null;
}

export interface MindMeldGameState {
  questionIndex: number;
  order: number[];
  roundNumber: number;
  awardedForRound: number;
}

export interface RoomGameState {
  // Stored directly at gameState.skipsLeft so Truth or Dare skips survive refreshes
  skipsLeft: {
    p1: number;
    p2: number;
  };
  // Optional synced round timer for Who Is More & Mind Meld
  timer?: RoundTimerState;
  // Room-scoped custom Truth/Dare cards & Would You Rather questions
  customTruthDare?: CustomTruthDareItem[];
  customWouldYouRather?: CustomWyrItem[];
  // Stored directly at gameState.cards (shuffled once on the Host) for Memory Match
  cards?: MemoryCard[];
  memoryMeta?: MemoryMetaState;
  xo?: XOGameState;
  who_is_more?: SecretVoteGameState;
  would_you_rather?: SecretVoteGameState;
  truth_dare?: TruthDareGameState;
  mind_meld?: MindMeldGameState;
}

export interface RoomDoc {
  roomMode?: RoomMode;
  hostName: string;
  guestCode: string;
  status: RoomStatus;
  mode: GameMode;
  currentTurn: PlayerId;
  scores: RoomScores;
  gameState: RoomGameState;
  updatedAt: Timestamp | null;
}

export interface StoredSession {
  role: PlayerId;
  name: string;
  roomCode: string;
  savedAt: number;
}
