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
import EmbarrassingModeBar from "@/components/EmbarrassingModeBar";
import { GAMES_CATALOG, type GameMeta } from "@/lib/couplesData";
import type { GameMode } from "@/lib/types";

interface GameMenuProps {
  isHost: boolean;
  hostName: string;
  busyMode: GameMode | null;
  embarrassingMode: boolean;
  togglingEmbarrassing: boolean;
  onToggleEmbarrassing: (next: boolean) => void;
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

function getAccentVars(accent: GameMeta["accent"]) {
  if (accent === "pink") {
    return {
      color: "var(--p1)",
      soft: "var(--p1-soft)",
      border: "var(--p1-border)",
      cardClass: "cyber-card-pink",
    };
  }
  if (accent === "cyan") {
    return {
      color: "var(--p2)",
      soft: "var(--p2-soft)",
      border: "var(--p2-border)",
      cardClass: "cyber-card",
    };
  }
  return {
    color: "var(--accent)",
    soft: "var(--accent-soft)",
    border: "var(--accent-border)",
    cardClass: "cyber-card-yellow",
  };
}

export default function GameMenu({
  isHost,
  hostName,
  busyMode,
  embarrassingMode,
  togglingEmbarrassing,
  onToggleEmbarrassing,
  onSelectGame,
}: GameMenuProps) {
  return (
    <div className="space-y-4">
      {/* Synced "محرجة جداً 🔥" Mode Toggle */}
      <EmbarrassingModeBar
        enabled={embarrassingMode}
        isHost={isHost}
        busy={togglingEmbarrassing}
        onToggle={onToggleEmbarrassing}
      />

      {/* Status Banner */}
      <div
        className="rounded-2xl p-4 border flex items-center justify-between gap-3"
        style={
          isHost
            ? {
                background: "var(--p1-soft)",
                borderColor: "var(--p1-border)",
              }
            : {
                background: "var(--p2-soft)",
                borderColor: "var(--p2-border)",
              }
        }
      >
        <div className="space-y-0.5">
          <h2
            className="text-base font-black"
            style={{ color: "var(--text-primary)" }}
          >
            {isHost
              ? "اختر اللعبة لفتحها للطرفين معاً ⚡"
              : `بانتظار ${hostName} يختار اللعبة...`}
          </h2>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {isHost
              ? "بصفتك المضيف، أي لعبة تختارها ستفتح فوراً على جوالكما."
              : "تظهر لك قائمة الألعاب للمعاينة، وبمجرد اختيار المضيف ستدخلون فوراً."}
          </p>
        </div>
        {!isHost && (
          <div
            className="shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center"
            style={{
              background: "var(--p2-soft)",
              borderColor: "var(--p2-border)",
              color: "var(--p2)",
            }}
          >
            <Lock className="w-4 h-4" />
          </div>
        )}
      </div>

      {/* 6 Games Grid */}
      <div className="grid grid-cols-1 gap-3">
        {GAMES_CATALOG.map((game) => {
          const v = getAccentVars(game.accent);
          const isLoading = busyMode === game.id;

          return (
            <button
              key={game.id}
              type="button"
              disabled={!isHost || busyMode !== null}
              onClick={() => isHost && onSelectGame(game.id)}
              className={`${v.cardClass} w-full text-right rounded-2xl p-4 transition-all duration-200 flex items-center gap-3.5 ${
                isHost
                  ? "hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                  : "opacity-85 cursor-default"
              }`}
            >
              <div
                className="w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0"
                style={{
                  background: v.soft,
                  borderColor: v.border,
                  color: v.color,
                }}
              >
                {GAME_ICONS[game.id]}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <span
                    className="text-base font-black truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {game.title}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0"
                    style={{
                      background: v.soft,
                      borderColor: v.border,
                      color: v.color,
                    }}
                  >
                    {game.badge}
                  </span>
                </div>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "var(--text-muted)" }}
                >
                  {game.subtitle}
                </p>
              </div>

              {isHost && (
                <div
                  className="shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center"
                  style={{
                    background: "var(--surface-subtle)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--p2)",
                  }}
                >
                  {isLoading ? (
                    <span
                      className="w-4 h-4 rounded-full border-2 border-t-transparent animate-spin"
                      style={{ borderColor: "var(--p2)" }}
                    />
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
