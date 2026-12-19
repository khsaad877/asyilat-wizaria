"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Trophy } from "lucide-react";
import { hostResetCurrentGame, playXOMove } from "@/lib/gameService";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface XOGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

export default function XOGame({
  roomCode,
  room,
  myRole,
  players,
}: XOGameProps) {
  const [submitting, setSubmitting] = useState(false);

  const xo = room.gameState.xo ?? {
    board: Array(9).fill(null),
    winner: null,
    winningLine: null,
    xoWins: { p1: 0, p2: 0, draws: 0 },
    starter: "p1" as PlayerId,
  };

  const prevWinnerRef = useRef<typeof xo.winner>(xo.winner);
  useEffect(() => {
    if (prevWinnerRef.current === null && xo.winner !== null) {
      playWinFanfare();
      triggerHaptic("win");
    }
    prevWinnerRef.current = xo.winner;
  }, [xo.winner]);

  const isHost = myRole === "p1";
  const isMyTurn = room.currentTurn === myRole && xo.winner === null;
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";

  const handleCellClick = async (idx: number) => {
    if (!isMyTurn || xo.board[idx] !== null || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await playXOMove(roomCode, myRole, idx);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickReset = async () => {
    if (!isHost || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await hostResetCurrentGame(roomCode, "xo", room.gameState);
    } finally {
      setSubmitting(false);
    }
  };

  const winnerMessage = (() => {
    if (xo.winner === "X") return `فاز ${hostName} (X) 🎉`;
    if (xo.winner === "O") return `فاز ${guestName} (O) 🎉`;
    if (xo.winner === "draw") return "تعادل مثير! 🤝";
    return null;
  })();

  return (
    <div className="space-y-4">
      {/* Mini Win Counter */}
      <div className="grid grid-cols-3 gap-2">
        <div className="cyber-card-pink rounded-2xl p-2.5 text-center">
          <div className="text-[11px] font-bold text-[#FF007F]">
            X • {hostName}
          </div>
          <div className="text-2xl font-black text-[#FF007F] text-glow-pink tabular-nums">
            {xo.xoWins.p1}
          </div>
        </div>
        <div className="cyber-card-yellow rounded-2xl p-2.5 text-center">
          <div className="text-[11px] font-bold text-[#FCEE0A]">تعادل</div>
          <div className="text-2xl font-black text-[#FCEE0A] text-glow-yellow tabular-nums">
            {xo.xoWins.draws}
          </div>
        </div>
        <div className="cyber-card rounded-2xl p-2.5 text-center">
          <div className="text-[11px] font-bold text-[#00F0FF]">
            O • {guestName}
          </div>
          <div className="text-2xl font-black text-[#00F0FF] text-glow-cyan tabular-nums">
            {xo.xoWins.p2}
          </div>
        </div>
      </div>

      {/* Turn / Winner Banner */}
      <div
        className={`rounded-2xl px-4 py-3 text-center border font-extrabold text-sm ${
          xo.winner
            ? "bg-[#FCEE0A]/15 border-[#FCEE0A]/60 text-[#FCEE0A] glow-yellow"
            : room.currentTurn === "p1"
              ? "bg-[#FF007F]/15 border-[#FF007F]/50 text-[#FF007F]"
              : "bg-[#00F0FF]/15 border-[#00F0FF]/50 text-[#00F0FF]"
        }`}
      >
        {winnerMessage ? (
          <span className="inline-flex items-center gap-2 text-base">
            <Trophy className="w-5 h-5" />
            {winnerMessage}
          </span>
        ) : isMyTurn ? (
          <span>⚡ دورك الآن! ضع علامة ({myRole === "p1" ? "X" : "O"})</span>
        ) : (
          <span>
            بانتظار حركة{" "}
            {room.currentTurn === "p1" ? `${hostName} (X)` : `${guestName} (O)`}
            ...
          </span>
        )}
      </div>

      {/* 3x3 Neon Board */}
      <div className="cyber-card rounded-3xl p-4">
        <div className="grid grid-cols-3 gap-3 max-w-[320px] mx-auto" dir="ltr">
          {xo.board.map((cell, idx) => {
            const isWinCell = xo.winningLine?.includes(idx) ?? false;
            const canClick = isMyTurn && cell === null && !submitting;

            return (
              <button
                key={idx}
                type="button"
                disabled={!canClick}
                onClick={() => handleCellClick(idx)}
                className={`aspect-square rounded-2xl border-2 flex items-center justify-center text-5xl font-black transition-all duration-200 ${
                  isWinCell
                    ? cell === "X"
                      ? "bg-[#FF007F]/25 border-[#FF007F] glow-pink scale-[1.03]"
                      : "bg-[#00F0FF]/25 border-[#00F0FF] glow-cyan scale-[1.03]"
                    : cell === "X"
                      ? "bg-[#FF007F]/10 border-[#FF007F]/50"
                      : cell === "O"
                        ? "bg-[#00F0FF]/10 border-[#00F0FF]/50"
                        : canClick
                          ? "bg-[#06060E]/85 border-white/15 hover:border-[#00F0FF]/70 hover:bg-[#00F0FF]/10 active:scale-95 cursor-pointer"
                          : "bg-[#06060E]/70 border-white/10 cursor-default"
                }`}
              >
                {cell === "X" && (
                  <span className="text-[#FF007F] text-glow-pink select-none">
                    X
                  </span>
                )}
                {cell === "O" && (
                  <span className="text-[#00F0FF] text-glow-cyan select-none">
                    O
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Host Quick Rematch Button */}
      {isHost && xo.winner !== null && (
        <button
          type="button"
          onClick={handleQuickReset}
          disabled={submitting}
          className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
        >
          <RotateCcw className="w-5 h-5" />
          جولة XO سريعة جديدة
        </button>
      )}
    </div>
  );
}
