import type { Timestamp } from "firebase/firestore";

export type PlayerId = string; // "p1" for Host, "p2".."p8" for Guests
export type PlayerRole = "host" | "guest";
export type RoomStatus = "waiting" | "active";
export type RoomMode = "couples" | "guys" | "girls" | "kids";
export type QuestionIntensity = "normal" | "embarrassing";
export type PresenceStatus = "online" | "away";

export type QuestionCategory =
  | "who_is_more"
  | "would_you_rather"
  | "truth"
  | "dare"
  | "mind_meld"
  | "riddles"
  | "quick_trivia"
  | "general_culture"
  | "bus_complete";

export type ThemeId =
  | "cyberpunk"
  | "midnight_rose"
  | "neon_violet"
  | "tactical_carbon"
  | "desert_gold"
  | "arctic_slate"
  | "pastel_dream"
  | "peachy_glow"
  | "mint_blossom"
  | "sunny_playground"
  | "candy_clouds"
  | "rainbow_sprout";

export type GameMode =
  | "menu"
  | "xo"
  | "who_is_more"
  | "would_you_rather"
  | "truth_dare"
  | "memory"
  | "mind_meld"
  | "riddles"
  | "quick_trivia"
  | "bus_complete"
  | "general_culture";

export type VideoFilterId =
  | "none"
  | "warm"
  | "bw"
  | "neon"
  | "beauty"
  | "vintage";

export interface RoomScores {
  p1: number;
  p2: number;
  matchCount: number;
  [playerId: string]: number;
}

export interface BusCompleteAnswers {
  person: string;
  animal: string;
  plant: string;
  object: string;
  country: string;
}

export interface PlayerDoc {
  name: string;
  role: PlayerRole;
  isReady: boolean;
  lastAnswer: string | null;
  busAnswers?: BusCompleteAnswers | null;
  joinedAt: Timestamp | null;
  presence?: PresenceStatus;
  lastSeenAt?: number;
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
  currentQuestionId?: string | null;
  exhausted?: boolean;
  revealedEarly?: boolean;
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
  exhaustedType?: "truth" | "dare" | null;
  lastActionNote: string | null;
}

export interface RiddlesGameState {
  currentRiddleId: string | null;
  exhausted: boolean;
  revealed: boolean;
  winnerId: PlayerId | null;
  winnerName: string | null;
  roundNumber: number;
}

export interface QuizGameState {
  currentQuestionId: string | null;
  exhausted: boolean;
  revealed: boolean;
  scoredForRound: number;
  roundNumber: number;
}

export interface BusCompleteGameState {
  letter: string;
  usedLetters: string[];
  status: "playing" | "stopped" | "scored";
  stoppedById: PlayerId | null;
  stoppedByName: string | null;
  roundPoints: Record<string, number>;
  roundNumber: number;
  exhausted?: boolean;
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
  durationSec: 15 | 30 | 60;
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

export interface ChatMessageDoc {
  id: string;
  type: "text" | "audio";
  text?: string;
  audioDataUrl?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
  senderRole: PlayerId;
  senderName: string;
  clientTs: number;
}

export type CallType = "audio" | "video";

export interface CallSdpPayload {
  type: RTCSdpType;
  sdp: string;
}

export interface CallParticipantInfo {
  name: string;
  joinedAt: number;
  filter: VideoFilterId;
  micMuted: boolean;
  camOff: boolean;
}

export interface GroupCallSessionDoc {
  callId: string;
  type: CallType;
  status: "active" | "ended";
  initiatorId: PlayerId;
  initiatorName: string;
  participants: Record<string, CallParticipantInfo>;
  declinedBy?: Record<string, boolean>;
  createdAtMs: number;
}

export interface CallPairSignalDoc {
  callId: string;
  from: PlayerId;
  to: PlayerId;
  offer?: CallSdpPayload;
  answer?: CallSdpPayload;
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
  memoryScores: Record<string, number>;
  winner: PlayerId | "draw" | null;
  lastMatchBy: PlayerId | null;
}

export interface MindMeldGameState {
  questionIndex: number;
  order: number[];
  currentQuestionId?: string | null;
  exhausted?: boolean;
  revealedEarly?: boolean;
  roundNumber: number;
  awardedForRound: number;
}

export interface RoomGameState {
  skipsLeft: Record<string, number>;
  usedQuestionIds?: Record<string, string[]>;
  resetVersions?: Record<string, number>;
  timer?: RoundTimerState;
  customTruthDare?: CustomTruthDareItem[];
  customWouldYouRather?: CustomWyrItem[];
  cards?: MemoryCard[];
  memoryMeta?: MemoryMetaState;
  xo?: XOGameState;
  who_is_more?: SecretVoteGameState;
  would_you_rather?: SecretVoteGameState;
  truth_dare?: TruthDareGameState;
  mind_meld?: MindMeldGameState;
  riddles?: RiddlesGameState;
  quick_trivia?: QuizGameState;
  bus_complete?: BusCompleteGameState;
  general_culture?: QuizGameState;
}

export interface RoomDoc {
  roomMode?: RoomMode;
  maxPlayers?: number;
  playerOrder?: PlayerId[];
  embarrassingMode?: boolean;
  isPaused?: boolean;
  pausedBy?: string | null;
  pausedByRole?: PlayerId | null;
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
