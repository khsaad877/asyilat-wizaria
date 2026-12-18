"use client";

import React from "react";
import {
  Brain,
  Flame,
  Grid3X3,
  HelpCircle,
  Lock,
  Play,
  Scale,
  Sparkles,
} from "lucide-react";
import { GAMES_CATALOG, type GameMeta } from "@/lib/couplesData";
import type { GameMode } from "@/lib/types";

interface GameMenuProps {
  isHost: boolean;
  hostName: string;
  busyMode: GameMode | null;
  onSelectGame: (mode: Exclude<GameMode, "menu">) => void;
}

const GAME_ICONS: Record<Exclude<GameMode, "menu">, React.ReactNode> = {
  xo: <Grid3X3 className="w-6 h-6" />,
  who_is_more: <HelpCircle className="w-6 h-6" />,
  would_you_rather: <Scale className="w-6 h-6" />,
  truth_dare: <Flame className="w-6 h-6" />,
  memory: <Sparkles className="w-6 h-6" />,
  mind_meld: <Brain className="w-6 h-6" />,
};

function getAccentStyles(accent: GameMeta["accent"]) {
  if (accent === "pink") {
    return {
      border: "border-[#FF007F]/40 hover:border-[#FF007F]",
      iconBg: "bg-[#FF007F]/15 text-[#FF007F] border-[#FF007F]/40",
      badge: "bg-[#FF007F]/15 text-[#FF007F] border-[#FF007F]/35",
      glow: "hover:shadow-[0_0_24px_rgba(255,0,127,0.22)]",
    };
  }
  if (accent === "cyan") {
    return {
      border: "border-[#00F0FF]/40 hover:border-[#00F0FF]",
      iconBg: "bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/40",
      badge: "bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/35",
      glow: "hover:shadow-[0_0_24px_rgba(0,240,255,0.22)]",
    };
  }
  return {
    border: "border-[#FCEE0A]/40 hover:border-[#FCEE0A]",
    iconBg: "bg-[#FCEE0A]/15 text-[#FCEE0A] border-[#FCEE0A]/40",
    badge: "bg-[#FCEE0A]/15 text-[#FCEE0A] border-[#FCEE0A]/35",
    glow: "hover:shadow-[0_0_24px_rgba(252,238,10,0.2)]",
  };
}

export default function GameMenu({
  isHost,
  hostName,
  busyMode,
  onSelectGame,
}: GameMenuProps) {
  return (
    <div className="space-y-4">
      {/* Status Banner */}
      <div
        className={`rounded-2xl p-4 border flex items-center justify-between gap-3 ${
          isHost
            ? "bg-[#FF007F]/10 border-[#FF007F]/40"
            : "bg-[#00F0FF]/10 border-[#00F0FF]/40"
        }`}
      >
        <div className="space-y-0.5">
          <h2 className="text-base font-black text-white">
            {isHost
              ? "اختر اللعبة لفتحها للطرفين معاً ⚡"
              : `بانتظار ${hostName} يختار اللعبة...`}
          </h2>
          <p className="text-xs text-[#98A2C3]">
            {isHost
              ? "بصفتك المضيف، أي لعبة تختارها ستفتح فوراً على جوالكما."
              : "تظهر لك قائمة الألعاب للمعاينة، وبمجرد اختيار المضيف ستدخلون فوراً."}
          </p>
        </div>
        {!isHost && (
          <div className="shrink-0 w-9 h-9 rounded-xl bg-[#00F0FF]/15 border border-[#00F0FF]/40 flex items-center justify-center text-[#00F0FF]">
            <Lock className="w-4 h-4" />
          </div>
        )}
      </div>

      {/* 6 Games Grid */}
      <div className="grid grid-cols-1 gap-3">
        {GAMES_CATALOG.map((game) => {
          const styles = getAccentStyles(game.accent);
          const isLoading = busyMode === game.id;

          return (
            <button
              key={game.id}
              type="button"
              disabled={!isHost || busyMode !== null}
              onClick={() => isHost && onSelectGame(game.id)}
              className={`cyber-card w-full text-right rounded-2xl p-4 border transition-all duration-200 flex items-center gap-3.5 ${
                styles.border
              } ${
                isHost
                  ? `${styles.glow} active:scale-[0.98] cursor-pointer`
                  : "opacity-80 cursor-default"
              }`}
            >
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${styles.iconBg}`}
              >
                {GAME_ICONS[game.id]}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-base font-black text-white truncate">
                    {game.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${styles.badge}`}
                  >
                    {game.badge}
                  </span>
                </div>
                <p className="text-xs text-[#98A2C3] leading-relaxed">
                  {game.subtitle}
                </p>
              </div>

              {isHost && (
                <div className="shrink-0 w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-[#00F0FF]">
                  {isLoading ? (
                    <span className="w-4 h-4 rounded-full border-2 border-[#00F0FF] border-t-transparent animate-spin" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
