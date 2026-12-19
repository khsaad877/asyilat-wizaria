"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { RoomMode, ThemeId } from "./types";

export interface ModeMeta {
  id: RoomMode;
  title: string;
  shortTitle: string;
  emoji: string;
  description: string;
  defaultTheme: ThemeId;
  maxPlayers: number;
  allowEmbarrassing: boolean;
  previewGradient: string;
  previewAccent: string;
}

export interface ThemeMeta {
  id: ThemeId;
  mode: RoomMode;
  nameAr: string;
  nameEn: string;
  isLight: boolean;
  swatches: [string, string, string];
  themeColor: string;
}

export const MODES_LIST: ModeMeta[] = [
  {
    id: "couples",
    title: "قسم الكابلز",
    shortTitle: "الكابلز",
    emoji: "💘",
    description: "أسئلة رومانسية ومواقف ثنائية خاصة (لاعبان فقط)",
    defaultTheme: "neon_violet",
    maxPlayers: 2,
    allowEmbarrassing: true,
    previewGradient: "linear-gradient(135deg, #E879F9 0%, #38BDF8 100%)",
    previewAccent: "#E879F9",
  },
  {
    id: "guys",
    title: "قسم الشباب",
    shortTitle: "الشباب",
    emoji: "⚡",
    description: "تحديات حماسية، سوالف شباب وألعاب جماعية (حتى 8 لاعبين)",
    defaultTheme: "arctic_slate",
    maxPlayers: 8,
    allowEmbarrassing: true,
    previewGradient: "linear-gradient(135deg, #38BDF8 0%, #818CF8 100%)",
    previewAccent: "#38BDF8",
  },
  {
    id: "girls",
    title: "قسم البنات",
    shortTitle: "البنات",
    emoji: "🌸",
    description: "صداقة، موضة، سفر وألعاب جماعية لطيفة (حتى 8 لاعبات)",
    defaultTheme: "mint_blossom",
    maxPlayers: 8,
    allowEmbarrassing: true,
    previewGradient: "linear-gradient(135deg, #0D9488 0%, #DB2777 100%)",
    previewAccent: "#0D9488",
  },
  {
    id: "kids",
    title: "قسم الأطفال",
    shortTitle: "الأطفال",
    emoji: "🧸",
    description: "أسئلة مرحة وآمنة، ألغاز وتحديات ذكية (حتى 8 لاعبين)",
    defaultTheme: "sunny_playground",
    maxPlayers: 8,
    allowEmbarrassing: false,
    previewGradient: "linear-gradient(135deg, #0284C7 0%, #F97316 100%)",
    previewAccent: "#0284C7",
  },
];

export const THEMES_BY_MODE: Record<RoomMode, ThemeMeta[]> = {
  couples: [
    {
      id: "neon_violet",
      mode: "couples",
      nameAr: "بنفسجي متوهج",
      nameEn: "Neon Violet",
      isLight: false,
      swatches: ["#070616", "#E879F9", "#38BDF8"],
      themeColor: "#070616",
    },
    {
      id: "cyberpunk",
      mode: "couples",
      nameAr: "سايبر بنك",
      nameEn: "Cyberpunk",
      isLight: false,
      swatches: ["#06060E", "#FF007F", "#00F0FF"],
      themeColor: "#06060E",
    },
    {
      id: "midnight_rose",
      mode: "couples",
      nameAr: "ليلي مخملي",
      nameEn: "Midnight Rose",
      isLight: false,
      swatches: ["#0B0711", "#F43F5E", "#F5B7A5"],
      themeColor: "#0B0711",
    },
  ],
  guys: [
    {
      id: "arctic_slate",
      mode: "guys",
      nameAr: "رمادي قطبي",
      nameEn: "Arctic Slate",
      isLight: false,
      swatches: ["#0B111A", "#38BDF8", "#818CF8"],
      themeColor: "#0B111A",
    },
    {
      id: "tactical_carbon",
      mode: "guys",
      nameAr: "كاربون تكتيكي",
      nameEn: "Tactical Carbon",
      isLight: false,
      swatches: ["#070B0E", "#10B981", "#38BDF8"],
      themeColor: "#070B0E",
    },
    {
      id: "desert_gold",
      mode: "guys",
      nameAr: "ذهب الصحراء",
      nameEn: "Desert Gold",
      isLight: false,
      swatches: ["#0E0A06", "#F59E0B", "#FB923C"],
      themeColor: "#0E0A06",
    },
  ],
  girls: [
    {
      id: "mint_blossom",
      mode: "girls",
      nameAr: "زهر النعناع",
      nameEn: "Mint Blossom",
      isLight: true,
      swatches: ["#F2FBF8", "#DB2777", "#0D9488"],
      themeColor: "#F2FBF8",
    },
    {
      id: "pastel_dream",
      mode: "girls",
      nameAr: "حلم باستيل",
      nameEn: "Pastel Dream",
      isLight: true,
      swatches: ["#FAF5FF", "#DB2777", "#7C3AED"],
      themeColor: "#FAF5FF",
    },
    {
      id: "peachy_glow",
      mode: "girls",
      nameAr: "وهج الخوخ",
      nameEn: "Peachy Glow",
      isLight: true,
      swatches: ["#FFF8F3", "#E11D48", "#EA580C"],
      themeColor: "#FFF8F3",
    },
  ],
  kids: [
    {
      id: "sunny_playground",
      mode: "kids",
      nameAr: "سماء مشمسة",
      nameEn: "Sunny Sky",
      isLight: true,
      swatches: ["#F0F9FF", "#0284C7", "#F97316"],
      themeColor: "#F0F9FF",
    },
    {
      id: "candy_clouds",
      mode: "kids",
      nameAr: "غيمات مرحة",
      nameEn: "Candy Clouds",
      isLight: true,
      swatches: ["#FFFDF2", "#E11D48", "#0EA5E9"],
      themeColor: "#FFFDF2",
    },
    {
      id: "rainbow_sprout",
      mode: "kids",
      nameAr: "حديقة الألوان",
      nameEn: "Rainbow Sprout",
      isLight: true,
      swatches: ["#F4FDF4", "#16A34A", "#EA580C"],
      themeColor: "#F4FDF4",
    },
  ],
};

export const ALL_THEMES: Record<ThemeId, ThemeMeta> = Object.values(
  THEMES_BY_MODE
)
  .flat()
  .reduce(
    (acc, theme) => {
      acc[theme.id] = theme;
      return acc;
    },
    {} as Record<ThemeId, ThemeMeta>
  );

export function getModeMeta(mode: RoomMode): ModeMeta {
  return MODES_LIST.find((m) => m.id === mode) ?? MODES_LIST[0];
}

export function getMaxPlayersForMode(mode: RoomMode): number {
  return getModeMeta(mode).maxPlayers;
}

export function getDefaultThemeForMode(mode: RoomMode): ThemeId {
  return getModeMeta(mode).defaultTheme;
}

const THEME_STORAGE_PREFIX = "wizaria_theme_v2_";
const THEME_EVENT_NAME = "wizaria-theme-changed";

export function getStoredThemeForMode(mode: RoomMode): ThemeId {
  const fallback = getDefaultThemeForMode(mode);
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`${THEME_STORAGE_PREFIX}${mode}`);
    if (!raw) return fallback;
    const validForMode = THEMES_BY_MODE[mode].some((t) => t.id === raw);
    return validForMode ? (raw as ThemeId) : fallback;
  } catch {
    return fallback;
  }
}

export function saveThemeForMode(mode: RoomMode, themeId: ThemeId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${THEME_STORAGE_PREFIX}${mode}`, themeId);
    applyThemeToDocument(themeId);
    window.dispatchEvent(
      new CustomEvent(THEME_EVENT_NAME, { detail: { mode, themeId } })
    );
  } catch {
    // Ignore storage errors
  }
}

export function applyThemeToDocument(themeId: ThemeId): void {
  if (typeof document === "undefined") return;
  const meta = ALL_THEMES[themeId] ?? ALL_THEMES.neon_violet;
  const html = document.documentElement;
  html.dataset.theme = meta.id;
  html.dataset.scheme = meta.isLight ? "light" : "dark";
  html.classList.toggle("dark", !meta.isLight);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", meta.themeColor);
  }
}

function subscribeThemeStore(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key?.startsWith(THEME_STORAGE_PREFIX)) onChange();
  };
  window.addEventListener(THEME_EVENT_NAME, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(THEME_EVENT_NAME, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useModeTheme(mode: RoomMode): {
  themeId: ThemeId;
  themeMeta: ThemeMeta;
  availableThemes: ThemeMeta[];
  setTheme: (next: ThemeId) => void;
} {
  const themeId = useSyncExternalStore(
    subscribeThemeStore,
    () => getStoredThemeForMode(mode),
    () => getDefaultThemeForMode(mode)
  );

  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  const setTheme = (next: ThemeId) => {
    saveThemeForMode(mode, next);
  };

  return {
    themeId,
    themeMeta: ALL_THEMES[themeId] ?? ALL_THEMES.neon_violet,
    availableThemes: THEMES_BY_MODE[mode],
    setTheme,
  };
}
