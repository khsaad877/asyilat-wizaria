import { COUPLES_DECK, type FullModeDeck, type IntensityDeck, type TextQuestionItem } from "./decks/couplesDeck";
import { GIRLS_DECK } from "./decks/girlsDeck";
import { GUYS_DECK } from "./decks/guysDeck";
import type { TruthDareCard, WouldYouRatherItem } from "./couplesData";
import type { RoomMode } from "./types";

export type { FullModeDeck, IntensityDeck, TextQuestionItem };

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

export const MODE_MEMORY_SYMBOLS: Record<RoomMode, ModeMemorySymbol[]> = {
  couples: COUPLES_MEMORY_SYMBOLS,
  guys: GUYS_MEMORY_SYMBOLS,
  girls: GIRLS_MEMORY_SYMBOLS,
};

export const MODE_DECKS: Record<RoomMode, FullModeDeck> = {
  couples: COUPLES_DECK,
  guys: GUYS_DECK,
  girls: GIRLS_DECK,
};

export function resolveRoomMode(mode?: RoomMode): RoomMode {
  if (mode === "guys" || mode === "girls" || mode === "couples") return mode;
  return "couples";
}

export function getIntensityDeck(
  roomMode?: RoomMode,
  embarrassingMode = false
): IntensityDeck {
  const mode = resolveRoomMode(roomMode);
  return embarrassingMode ? MODE_DECKS[mode].embarrassing : MODE_DECKS[mode].normal;
}

export function getModeMemorySymbols(roomMode?: RoomMode): ModeMemorySymbol[] {
  return MODE_MEMORY_SYMBOLS[resolveRoomMode(roomMode)];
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
