"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Sparkles, Trophy } from "lucide-react";
import {
  flipMemoryCard,
  hostResetCurrentGame,
  resolveMemoryMismatch,
} from "@/lib/gameService";
import {
  getModeContent,
  MODE_CONTENT,
  resolveRoomMode,
  type ModeMemorySymbol,
} from "@/lib/modeData";
import {
  playNeonClick,
  playTurnChime,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface MemoryGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

function getToneCssVars(tone: ModeMemorySymbol["tone"]): {
  color: string;
  glow: string;
} {
  if (tone === "p1") return { color: "var(--p1)", glow: "var(--p1-glow)" };
  if (tone === "p2") return { color: "var(--p2)", glow: "var(--p2-glow)" };
  return { color: "var(--accent)", glow: "var(--accent-glow)" };
}

export default function MemoryGame({
  roomCode,
  room,
  myRole,
  players,
}: MemoryGameProps) {
  const [submitting, setSubmitting] = useState(false);
  const mismatchTimerRef = useRef<number | null>(null);

  const roomMode = resolveRoomMode(room.roomMode);

  // Build symbol lookup prioritizing current roomMode with fallback to all modes
  const symbolMap = useMemo(() => {
    const map = new Map<string, ModeMemorySymbol>();
    Object.values(MODE_CONTENT).forEach((pack) => {
      pack.memorySymbols.forEach((sym) => {
        if (!map.has(sym.id)) map.set(sym.id, sym);
      });
    });
    getModeContent(roomMode).memorySymbols.forEach((sym) => {
      map.set(sym.id, sym);
    });
    return map;
  }, [roomMode]);

  const cards = room.gameState.cards ?? [];
  const meta = room.gameState.memoryMeta ?? {
    flippedIndices: [],
    isLocked: false,
    lockedAt: null,
    memoryScores: { p1: 0, p2: 0 },
    winner: null,
    lastMatchBy: null,
  };

  const prevWinnerRef = useRef<typeof meta.winner>(meta.winner);
  const prevTotalMatchesRef = useRef<number>(
    meta.memoryScores.p1 + meta.memoryScores.p2
  );

  useEffect(() => {
    const totalMatches = meta.memoryScores.p1 + meta.memoryScores.p2;
    if (prevWinnerRef.current === null && meta.winner !== null) {
      playWinFanfare();
      triggerHaptic("win");
    } else if (totalMatches > prevTotalMatchesRef.current) {
      playTurnChime();
      triggerHaptic("tap");
    }
    prevWinnerRef.current = meta.winner;
    prevTotalMatchesRef.current = totalMatches;
  }, [meta.winner, meta.memoryScores.p1, meta.memoryScores.p2]);

  const isHost = myRole === "p1";
  const isMyTurn =
    room.currentTurn === myRole && !meta.isLocked && meta.winner === null;
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isHost || !meta.isLocked || meta.flippedIndices.length !== 2) return;
    const [i1, i2] = meta.flippedIndices;
    const nextTurn: PlayerId = room.currentTurn === "p1" ? "p2" : "p1";

    const fallbackId = window.setTimeout(() => {
      void resolveMemoryMismatch(roomCode, [i1, i2], nextTurn);
    }, 1600);

    return () => window.clearTimeout(fallbackId);
  }, [isHost, meta.isLocked, meta.flippedIndices, room.currentTurn, roomCode]);

  const handleCardTap = async (cardIndex: number) => {
    if (!isMyTurn || submitting) return;
    const card = cards[cardIndex];
    if (!card || card.isFlipped || card.isMatched) return;

    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      const result = await flipMemoryCard(roomCode, myRole, cardIndex);
      if (result.outcome === "mismatch") {
        if (mismatchTimerRef.current !== null) {
          window.clearTimeout(mismatchTimerRef.current);
        }
        mismatchTimerRef.current = window.setTimeout(() => {
          void resolveMemoryMismatch(roomCode, result.indices, result.nextTurn);
        }, 1100);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestart = async () => {
    if (!isHost || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await hostResetCurrentGame(roomCode, "memory", room.gameState, roomMode);
    } finally {
      setSubmitting(false);
    }
  };

  const winnerText = (() => {
    if (meta.winner === "p1") return `فاز ${hostName} في الذاكرة! 🧠🎉`;
    if (meta.winner === "p2") return `فاز ${guestName} في الذاكرة! 🧠🎉`;
    if (meta.winner === "draw") return "تعادل في الذاكرة! ذكاء متكافئ 🤝";
    return null;
  })();

  return (
    <div className="space-y-4">
      {/* Round Pair Scores */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="cyber-card-pink rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div
            className="text-xs font-bold truncate"
            style={{ color: "var(--p1)" }}
          >
            تطابقات {hostName}
          </div>
          <span
            className="text-xl font-black text-glow-pink tabular-nums"
            style={{ color: "var(--p1)" }}
          >
            {meta.memoryScores.p1}
          </span>
        </div>

        <div className="cyber-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div
            className="text-xs font-bold truncate"
            style={{ color: "var(--p2)" }}
          >
            تطابقات {guestName}
          </div>
          <span
            className="text-xl font-black text-glow-cyan tabular-nums"
            style={{ color: "var(--p2)" }}
          >
            {meta.memoryScores.p2}
          </span>
        </div>
      </div>

      {/* Turn / Status Banner */}
      <div
        className={`rounded-2xl px-4 py-3 text-center border font-extrabold text-sm ${
          meta.winner ? "glow-yellow" : ""
        }`}
        style={
          meta.winner || meta.isLocked
            ? {
                background: "var(--accent-soft)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }
            : room.currentTurn === "p1"
              ? {
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }
              : {
                  background: "var(--p2-soft)",
                  borderColor: "var(--p2-border)",
                  color: "var(--p2)",
                }
        }
      >
        {winnerText ? (
          <span className="inline-flex items-center gap-2 text-base">
            <Trophy className="w-5 h-5" />
            {winnerText}
          </span>
        ) : meta.isLocked ? (
          <span>تذكروا أماكن البطاقتين... تُغلق الآن 👀</span>
        ) : isMyTurn ? (
          <span>
            {meta.lastMatchBy === myRole
              ? "🔥 تطابق رائع! +1 نقطة ودورك مستمر — افتح بطاقتين!"
              : "⚡ دورك الآن! افتح بطاقتين متطابقتين"}
          </span>
        ) : (
          <span>
            بانتظار {room.currentTurn === "p1" ? hostName : guestName} يكشف
            بطاقتين...
          </span>
        )}
      </div>

      {/* 4x4 Theme-Adaptive Memory Grid */}
      <div className="cyber-card rounded-3xl p-3.5">
        <div className="grid grid-cols-4 gap-2.5" dir="ltr">
          {cards.map((card, idx) => {
            const sym = symbolMap.get(card.symbolId);
            const revealed = card.isFlipped || card.isMatched;
            const clickable = isMyTurn && !revealed && !submitting;

            const cardStyle: React.CSSProperties = card.isMatched
              ? card.matchedBy === "p1"
                ? {
                    borderColor: "var(--p1)",
                    background: "var(--p1-soft)",
                    boxShadow: "0 0 14px var(--p1-glow)",
                  }
                : {
                    borderColor: "var(--p2)",
                    background: "var(--p2-soft)",
                    boxShadow: "0 0 14px var(--p2-glow)",
                  }
              : revealed
                ? {
                    borderColor: "var(--accent)",
                    background: "var(--surface-card)",
                    boxShadow: "0 0 14px var(--accent-glow)",
                  }
                : clickable
                  ? {
                      borderColor: "var(--p2-border)",
                      background: "var(--surface-input)",
                    }
                  : {
                      borderColor: "var(--border-subtle)",
                      background: "var(--surface-input)",
                    };

            const toneVars = sym ? getToneCssVars(sym.tone) : null;

            return (
              <button
                key={card.id}
                type="button"
                disabled={!clickable}
                onClick={() => handleCardTap(idx)}
                aria-label={
                  revealed && sym ? sym.label : `بطاقة مغلقة ${idx + 1}`
                }
                style={cardStyle}
                className={`aspect-square rounded-2xl border-2 flex flex-col items-center justify-center transition-all duration-200 select-none ${
                  clickable
                    ? "hover:scale-[1.03] active:scale-95 cursor-pointer"
                    : "cursor-default"
                }`}
              >
                {revealed && sym && toneVars ? (
                  <>
                    <span
                      className="text-3xl sm:text-4xl leading-none font-black"
                      style={{
                        color: toneVars.color,
                      }}
                    >
                      {sym.glyph}
                    </span>
                    <span
                      className="mt-1 text-[10px] font-bold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {sym.label}
                    </span>
                  </>
                ) : (
                  <Sparkles
                    className="w-5 h-5 opacity-50"
                    style={{ color: "var(--p2)" }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Host Rematch Button when completed */}
      {isHost && meta.winner !== null && (
        <button
          type="button"
          onClick={handleRestart}
          disabled={submitting}
          className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
          style={{
            background: "var(--p2)",
            color: "var(--p2-on)",
          }}
        >
          <RotateCcw className="w-5 h-5" />
          خلط بطاقات جديدة (جولة ثانية)
        </button>
      )}
    </div>
  );
}
