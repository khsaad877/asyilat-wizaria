"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Trophy } from "lucide-react";
import {
  hostResetCurrentGame,
  playXOMove,
  type PlayerEntry,
} from "@/lib/gameService";
import { resolveRoomMode } from "@/lib/modeData";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerId, RoomDoc } from "@/lib/types";

interface XOGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
}

export default function XOGame({
  roomCode,
  room,
  myRole,
  playerList,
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
  const hostName =
    playerList.find((p) => p.id === "p1")?.doc.name || room.hostName || "المضيف";
  const guestName =
    playerList.find((p) => p.id === "p2")?.doc.name || "الضيف";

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
      await hostResetCurrentGame(
        roomCode,
        "xo",
        room.gameState,
        resolveRoomMode(room.roomMode)
      );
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
          <div
            className="text-[11px] font-bold truncate"
            style={{ color: "var(--p1)" }}
          >
            X • {hostName}
          </div>
          <div
            className="text-2xl font-black text-glow-pink tabular-nums"
            style={{ color: "var(--p1)" }}
          >
            {xo.xoWins.p1}
          </div>
        </div>
        <div className="cyber-card-yellow rounded-2xl p-2.5 text-center">
          <div
            className="text-[11px] font-bold"
            style={{ color: "var(--accent)" }}
          >
            تعادل
          </div>
          <div
            className="text-2xl font-black text-glow-yellow tabular-nums"
            style={{ color: "var(--accent)" }}
          >
            {xo.xoWins.draws}
          </div>
        </div>
        <div className="cyber-card rounded-2xl p-2.5 text-center">
          <div
            className="text-[11px] font-bold truncate"
            style={{ color: "var(--p2)" }}
          >
            O • {guestName}
          </div>
          <div
            className="text-2xl font-black text-glow-cyan tabular-nums"
            style={{ color: "var(--p2)" }}
          >
            {xo.xoWins.p2}
          </div>
        </div>
      </div>

      {/* Turn / Winner Banner */}
      <div
        className={`rounded-2xl px-4 py-3 text-center border font-extrabold text-sm ${
          xo.winner ? "glow-yellow" : ""
        }`}
        style={
          xo.winner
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

      {/* 3x3 Theme-Adaptive Board */}
      <div className="cyber-card rounded-3xl p-4">
        <div className="grid grid-cols-3 gap-3 max-w-[320px] mx-auto" dir="ltr">
          {xo.board.map((cell, idx) => {
            const isWinCell = xo.winningLine?.includes(idx) ?? false;
            const canClick = isMyTurn && cell === null && !submitting;

            const cellStyle: React.CSSProperties = isWinCell
              ? cell === "X"
                ? {
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1)",
                    boxShadow: "0 0 18px var(--p1-glow)",
                  }
                : {
                    background: "var(--p2-soft)",
                    borderColor: "var(--p2)",
                    boxShadow: "0 0 18px var(--p2-glow)",
                  }
              : cell === "X"
                ? {
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1-border)",
                  }
                : cell === "O"
                  ? {
                      background: "var(--p2-soft)",
                      borderColor: "var(--p2-border)",
                    }
                  : {
                      background: "var(--surface-input)",
                      borderColor: "var(--border-subtle)",
                    };

            return (
              <button
                key={idx}
                type="button"
                disabled={!canClick}
                onClick={() => handleCellClick(idx)}
                style={cellStyle}
                className={`aspect-square rounded-2xl border-2 flex items-center justify-center text-5xl font-black transition-all duration-200 ${
                  isWinCell
                    ? "scale-[1.03]"
                    : canClick
                      ? "hover:scale-[1.02] active:scale-95 cursor-pointer"
                      : "cursor-default"
                }`}
              >
                {cell === "X" && (
                  <span
                    className="text-glow-pink select-none"
                    style={{ color: "var(--p1)" }}
                  >
                    X
                  </span>
                )}
                {cell === "O" && (
                  <span
                    className="text-glow-cyan select-none"
                    style={{ color: "var(--p2)" }}
                  >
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
          className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
          style={{
            background: "var(--p2)",
            color: "var(--p2-on)",
          }}
        >
          <RotateCcw className="w-5 h-5" />
          جولة XO سريعة جديدة
        </button>
      )}
    </div>
  );
}
