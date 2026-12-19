"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Sparkles, Trophy } from "lucide-react";
import { MEMORY_SYMBOLS } from "@/lib/couplesData";
import {
  flipMemoryCard,
  hostResetCurrentGame,
  resolveMemoryMismatch,
} from "@/lib/gameService";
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

const SYMBOL_MAP = new Map(MEMORY_SYMBOLS.map((sym) => [sym.id, sym]));

export default function MemoryGame({
  roomCode,
  room,
  myRole,
  players,
}: MemoryGameProps) {
  const [submitting, setSubmitting] = useState(false);
  const mismatchTimerRef = useRef<number | null>(null);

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

  // Safety fallback on Host so mismatched cards never stay stuck if a player refreshes mid-delay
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
      await hostResetCurrentGame(roomCode, "memory", room.gameState);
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
          <div className="text-xs font-bold text-[#FF007F] truncate">
            تطابقات {hostName}
          </div>
          <span className="text-xl font-black text-[#FF007F] text-glow-pink tabular-nums">
            {meta.memoryScores.p1}
          </span>
        </div>

        <div className="cyber-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div className="text-xs font-bold text-[#00F0FF] truncate">
            تطابقات {guestName}
          </div>
          <span className="text-xl font-black text-[#00F0FF] text-glow-cyan tabular-nums">
            {meta.memoryScores.p2}
          </span>
        </div>
      </div>

      {/* Turn / Status Banner */}
      <div
        className={`rounded-2xl px-4 py-3 text-center border font-extrabold text-sm ${
          meta.winner
            ? "bg-[#FCEE0A]/15 border-[#FCEE0A]/60 text-[#FCEE0A] glow-yellow"
            : meta.isLocked
              ? "bg-[#FCEE0A]/10 border-[#FCEE0A]/40 text-[#FCEE0A]"
              : room.currentTurn === "p1"
                ? "bg-[#FF007F]/15 border-[#FF007F]/50 text-[#FF007F]"
                : "bg-[#00F0FF]/15 border-[#00F0FF]/50 text-[#00F0FF]"
        }`}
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

      {/* 4x4 Neon Memory Grid (Synced from gameState.cards) */}
      <div className="cyber-card rounded-3xl p-3.5">
        <div className="grid grid-cols-4 gap-2.5" dir="ltr">
          {cards.map((card, idx) => {
            const sym = SYMBOL_MAP.get(card.symbolId);
            const revealed = card.isFlipped || card.isMatched;
            const clickable = isMyTurn && !revealed && !submitting;

            const borderStyle = card.isMatched
              ? card.matchedBy === "p1"
                ? "border-[#FF007F] bg-[#FF007F]/20 shadow-[0_0_16px_rgba(255,0,127,0.3)]"
                : "border-[#00F0FF] bg-[#00F0FF]/20 shadow-[0_0_16px_rgba(0,240,255,0.3)]"
              : revealed
                ? "border-[#FCEE0A] bg-[#0E0E1F] shadow-[0_0_16px_rgba(252,238,10,0.3)]"
                : clickable
                  ? "border-[#00F0FF]/35 bg-[#06060E]/90 hover:border-[#00F0FF] hover:bg-[#00F0FF]/10 active:scale-95 cursor-pointer"
                  : "border-white/10 bg-[#06060E]/75 cursor-default";

            return (
              <button
                key={card.id}
                type="button"
                disabled={!clickable}
                onClick={() => handleCardTap(idx)}
                aria-label={
                  revealed && sym ? sym.label : `بطاقة مغلقة ${idx + 1}`
                }
                className={`aspect-square rounded-2xl border-2 flex flex-col items-center justify-center transition-all duration-200 select-none ${borderStyle}`}
              >
                {revealed && sym ? (
                  <>
                    <span
                      className="text-3xl sm:text-4xl leading-none font-black"
                      style={{
                        color: sym.color,
                        textShadow: `0 0 14px ${sym.glow}`,
                      }}
                    >
                      {sym.glyph}
                    </span>
                    <span className="mt-1 text-[10px] font-bold text-white/80">
                      {sym.label}
                    </span>
                  </>
                ) : (
                  <Sparkles className="w-5 h-5 text-[#00F0FF]/40" />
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
          className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
        >
          <RotateCcw className="w-5 h-5" />
          خلط بطاقات جديدة (جولة ثانية)
        </button>
      )}
    </div>
  );
}
