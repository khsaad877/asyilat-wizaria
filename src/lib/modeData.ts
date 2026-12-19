import { COUPLES_DECK, type FullModeDeck, type IntensityDeck, type TextQuestionItem } from "./decks/couplesDeck";
import { GIRLS_DECK } from "./decks/girlsDeck";
import { GUYS_DECK } from "./decks/guysDeck";
import { KIDS_DECK } from "./decks/kidsDeck";
import {
  GENERAL_CULTURE_KIDS,
  GENERAL_CULTURE_NORMAL,
  QUICK_TRIVIA_KIDS,
  QUICK_TRIVIA_NORMAL,
  RIDDLES_KIDS,
  RIDDLES_NORMAL,
  type QuizQuestionItem,
  type RiddleItem,
} from "./decks/partyGamesDeck";
import type { TruthDareCard, WouldYouRatherItem } from "./couplesData";
import type { RoomMode } from "./types";

export type {
  FullModeDeck,
  IntensityDeck,
  QuizQuestionItem,
  RiddleItem,
  TextQuestionItem,
};

export interface ModeMemorySymbol {
  id: string;
  label: string;
  glyph: string;
  tone: "p1" | "p2" | "accent";
}

const COUPLES_MEMORY_SYMBOLS: ModeMemorySymbol[] = [
  { id: "heart", label: "قلب", glyph: "♥", tone: "p1" },
  { id: "bolt", label: "برق", glyph: "⚡", tone: "accent" },
  { id: "diamond", label: "ألماس", glyph: "◆", tone: "p2" },
  { id: "star", label: "نجمة", glyph: "★", tone: "accent" },
  { id: "crown", label: "تاج", glyph: "♛", tone: "p1" },
  { id: "moon", label: "قمر", glyph: "☾", tone: "p2" },
  { id: "spark", label: "شرارة", glyph: "✦", tone: "p2" },
  { id: "infinity", label: "لانهاية", glyph: "∞", tone: "p1" },
];

const GUYS_MEMORY_SYMBOLS: ModeMemorySymbol[] = [
  { id: "bolt", label: "طاقة", glyph: "⚡", tone: "accent" },
  { id: "ball", label: "كورة", glyph: "⚽", tone: "p1" },
  { id: "trophy", label: "كأس", glyph: "🏆", tone: "accent" },
  { id: "controller", label: "لعب", glyph: "🎮", tone: "p2" },
  { id: "fire", label: "حماس", glyph: "🔥", tone: "p1" },
  { id: "shield", label: "درع", glyph: "🛡", tone: "p2" },
  { id: "target", label: "هدف", glyph: "🎯", tone: "p1" },
  { id: "crown", label: "أسطورة", glyph: "♛", tone: "accent" },
];

const GIRLS_MEMORY_SYMBOLS: ModeMemorySymbol[] = [
  { id: "blossom", label: "زهرة", glyph: "🌸", tone: "p1" },
  { id: "butterfly", label: "فراشة", glyph: "🦋", tone: "p2" },
  { id: "sparkle", label: "بريق", glyph: "✨", tone: "accent" },
  { id: "ribbon", label: "فيونكة", glyph: "🎀", tone: "p1" },
  { id: "cup", label: "قهوة", glyph: "🧋", tone: "accent" },
  { id: "crown", label: "تاج", glyph: "👑", tone: "p2" },
  { id: "heart", label: "قلب", glyph: "💖", tone: "p1" },
  { id: "moon", label: "قمر", glyph: "🌙", tone: "p2" },
];

const KIDS_MEMORY_SYMBOLS: ModeMemorySymbol[] = [
  { id: "rocket", label: "صاروخ", glyph: "🚀", tone: "p1" },
  { id: "lion", label: "أسد", glyph: "🦁", tone: "accent" },
  { id: "rainbow", label: "قوس قزح", glyph: "🌈", tone: "p2" },
  { id: "balloon", label: "بالون", glyph: "🎈", tone: "p1" },
  { id: "star", label: "نجمة", glyph: "⭐", tone: "accent" },
  { id: "dolphin", label: "دلفين", glyph: "🐬", tone: "p2" },
  { id: "berry", label: "فراولة", glyph: "🍓", tone: "p1" },
  { id: "palette", label: "ألوان", glyph: "🎨", tone: "p2" },
];

export const MODE_MEMORY_SYMBOLS: Record<RoomMode, ModeMemorySymbol[]> = {
  couples: COUPLES_MEMORY_SYMBOLS,
  guys: GUYS_MEMORY_SYMBOLS,
  girls: GIRLS_MEMORY_SYMBOLS,
  kids: KIDS_MEMORY_SYMBOLS,
};

export const MODE_DECKS: Record<RoomMode, FullModeDeck> = {
  couples: COUPLES_DECK,
  guys: GUYS_DECK,
  girls: GIRLS_DECK,
  kids: KIDS_DECK,
};

export function resolveRoomMode(mode?: RoomMode): RoomMode {
  if (
    mode === "guys" ||
    mode === "girls" ||
    mode === "couples" ||
    mode === "kids"
  ) {
    return mode;
  }
  return "couples";
}

export function getIntensityDeck(
  roomMode?: RoomMode,
  embarrassingMode = false
): IntensityDeck {
  const mode = resolveRoomMode(roomMode);
  const safeEmbarrassing = mode === "kids" ? false : embarrassingMode;
  return safeEmbarrassing ? MODE_DECKS[mode].embarrassing : MODE_DECKS[mode].normal;
}

export function getModeMemorySymbols(roomMode?: RoomMode): ModeMemorySymbol[] {
  return MODE_MEMORY_SYMBOLS[resolveRoomMode(roomMode)];
}

export function getRiddlesDeck(roomMode?: RoomMode): RiddleItem[] {
  return resolveRoomMode(roomMode) === "kids" ? RIDDLES_KIDS : RIDDLES_NORMAL;
}

export function findRiddleById(
  roomMode: RoomMode,
  id?: string | null
): RiddleItem | null {
  if (!id) return null;
  const primary = getRiddlesDeck(roomMode);
  return (
    primary.find((item) => item.id === id) ??
    RIDDLES_NORMAL.find((item) => item.id === id) ??
    RIDDLES_KIDS.find((item) => item.id === id) ??
    null
  );
}

export function getQuickTriviaDeck(roomMode?: RoomMode): QuizQuestionItem[] {
  return resolveRoomMode(roomMode) === "kids"
    ? QUICK_TRIVIA_KIDS
    : QUICK_TRIVIA_NORMAL;
}

export function findQuickTriviaById(
  roomMode: RoomMode,
  id?: string | null
): QuizQuestionItem | null {
  if (!id) return null;
  const primary = getQuickTriviaDeck(roomMode);
  return (
    primary.find((item) => item.id === id) ??
    QUICK_TRIVIA_NORMAL.find((item) => item.id === id) ??
    QUICK_TRIVIA_KIDS.find((item) => item.id === id) ??
    null
  );
}

export function getGeneralCultureDeck(roomMode?: RoomMode): QuizQuestionItem[] {
  return resolveRoomMode(roomMode) === "kids"
    ? GENERAL_CULTURE_KIDS
    : GENERAL_CULTURE_NORMAL;
}

export function findGeneralCultureById(
  roomMode: RoomMode,
  id?: string | null
): QuizQuestionItem | null {
  if (!id) return null;
  const primary = getGeneralCultureDeck(roomMode);
  return (
    primary.find((item) => item.id === id) ??
    GENERAL_CULTURE_NORMAL.find((item) => item.id === id) ??
    GENERAL_CULTURE_KIDS.find((item) => item.id === id) ??
    null
  );
}

export function findWhoIsMoreById(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  id?: string | null
): TextQuestionItem | null {
  if (!id) return null;
  const active = getIntensityDeck(roomMode, embarrassingMode).whoIsMore;
  const hit = active.find((q) => q.id === id);
  if (hit) return hit;
  // Fallback across the other intensity of the same mode in case of race
  const other = getIntensityDeck(roomMode, !embarrassingMode).whoIsMore;
  return other.find((q) => q.id === id) ?? null;
}

export function findMindMeldById(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  id?: string | null
): TextQuestionItem | null {
  if (!id) return null;
  const active = getIntensityDeck(roomMode, embarrassingMode).mindMeld;
  const hit = active.find((q) => q.id === id);
  if (hit) return hit;
  const other = getIntensityDeck(roomMode, !embarrassingMode).mindMeld;
  return other.find((q) => q.id === id) ?? null;
}

export function findWyrById(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  id?: string | null,
  customList: Array<{
    id: string;
    optionA: string;
    optionB: string;
    addedByName: string;
  }> = []
): (WouldYouRatherItem & { addedByName: string | null }) | null {
  if (!id) return null;
  const customHit = customList.find((c) => c.id === id);
  if (customHit) {
    return {
      id: customHit.id,
      optionA: customHit.optionA,
      optionB: customHit.optionB,
      addedByName: customHit.addedByName,
    };
  }
  const active = getIntensityDeck(roomMode, embarrassingMode).wouldYouRather;
  const hit = active.find((q) => q.id === id);
  if (hit) return { ...hit, addedByName: null };
  const other = getIntensityDeck(roomMode, !embarrassingMode).wouldYouRather;
  const otherHit = other.find((q) => q.id === id);
  return otherHit ? { ...otherHit, addedByName: null } : null;
}

export function getTruthDareBasePool(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  type: "truth" | "dare"
): TruthDareCard[] {
  const deck = getIntensityDeck(roomMode, embarrassingMode);
  return type === "truth" ? deck.truths : deck.dares;
}
