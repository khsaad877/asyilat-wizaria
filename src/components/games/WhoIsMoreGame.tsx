"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  EyeOff,
  Flame,
  Lock,
  Sparkles,
} from "lucide-react";
import RoundTimer from "@/components/RoundTimer";
import { hostNextSecretVoteRound, submitSecretVote } from "@/lib/gameService";
import { getModeContent, resolveRoomMode } from "@/lib/modeData";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface WhoIsMoreGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

export default function WhoIsMoreGame({
  roomCode,
  room,
  myRole,
  players,
}: WhoIsMoreGameProps) {
  const [submitting, setSubmitting] = useState(false);

  const questions = getModeContent(resolveRoomMode(room.roomMode)).whoIsMore;
  const state = room.gameState.who_is_more;
  const order = state?.order ?? questions.map((_, i) => i);
  const questionIdx = order[state?.questionIndex ?? 0] ?? 0;
  const questionText = questions[questionIdx] ?? questions[0];

  const isHost = myRole === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";

  const p1Answer = players.p1?.lastAnswer ?? null;
  const p2Answer = players.p2?.lastAnswer ?? null;
  const myAnswer = myRole === "p1" ? p1Answer : p2Answer;
  const otherAnswered = myRole === "p1" ? p2Answer !== null : p1Answer !== null;

  // STRICT HIDING RULE: only reveal answers when BOTH p1.lastAnswer !== null AND p2.lastAnswer !== null
  const bothRevealed = p1Answer !== null && p2Answer !== null;
  const isMatched = bothRevealed && p1Answer === p2Answer;

  const prevRevealedRef = useRef<boolean>(bothRevealed);
  useEffect(() => {
    if (!prevRevealedRef.current && bothRevealed) {
      if (isMatched) {
        playWinFanfare();
        triggerHaptic("win");
      } else {
        playNeonClick();
        triggerHaptic("tap");
      }
    }
    prevRevealedRef.current = bothRevealed;
  }, [bothRevealed, isMatched]);

  const formatChoiceLabel = (choice: string) =>
    choice === "p1" ? hostName : guestName;

  const handleVote = async (choice: PlayerId) => {
    if (myAnswer !== null || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitSecretVote(roomCode, "who_is_more", myRole, choice);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = async () => {
    if (!isHost || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await hostNextSecretVoteRound(roomCode, "who_is_more");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <RoundTimer
        roomCode={roomCode}
        isHost={isHost}
        timer={room.gameState.timer}
        roundCompleted={bothRevealed}
      />

      {/* Question Card */}
      <div className="cyber-card rounded-3xl p-6 text-center space-y-3 relative overflow-hidden">
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold"
          style={{
            background: "var(--p2-soft)",
            borderColor: "var(--p2-border)",
            color: "var(--p2)",
          }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          مين أكثر؟ • سؤال {(state?.questionIndex ?? 0) + 1} من{" "}
          {questions.length}
        </div>
        <h3
          className="text-xl sm:text-2xl font-black leading-relaxed"
          style={{ color: "var(--text-primary)" }}
        >
          {questionText}
        </h3>
        {!bothRevealed && (
          <p
            className="inline-flex items-center gap-1.5 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            <EyeOff
              className="w-3.5 h-3.5"
              style={{ color: "var(--accent)" }}
            />
            التصويت سري — لا تظهر الإجابات إلا بعد اختياركما معاً
          </p>
        )}
      </div>

      {/* Voting Area (Before Reveal) */}
      {!bothRevealed && (
        <div className="space-y-3">
          {myAnswer === null ? (
            <>
              {otherAnswered && (
                <div
                  className="text-center text-xs font-extrabold border rounded-xl py-2 px-3 animate-pulse"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                >
                  الطرف الآخر سجّل تصويته سراً 🔒 — حان دورك!
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVote("p1")}
                  className="cyber-card-pink rounded-2xl p-5 text-center space-y-2 hover:scale-[1.02] active:scale-[0.97] transition cursor-pointer"
                >
                  <div
                    className="text-xs font-bold"
                    style={{ color: "var(--p1)" }}
                  >
                    المضيف
                  </div>
                  <div
                    className="text-lg font-black truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {hostName}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVote("p2")}
                  className="cyber-card rounded-2xl p-5 text-center space-y-2 hover:scale-[1.02] active:scale-[0.97] transition cursor-pointer"
                >
                  <div
                    className="text-xs font-bold"
                    style={{ color: "var(--p2)" }}
                  >
                    الضيف
                  </div>
                  <div
                    className="text-lg font-black truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {guestName}
                  </div>
                </button>
              </div>
            </>
          ) : (
            <div className="cyber-card-yellow rounded-2xl p-5 text-center space-y-2">
              <div
                className="w-11 h-11 mx-auto rounded-2xl border flex items-center justify-center"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--accent)",
                }}
              >
                <Lock className="w-5 h-5" />
              </div>
              <div
                className="text-base font-black"
                style={{ color: "var(--text-primary)" }}
              >
                تم حفظ اختيارك سراً ({formatChoiceLabel(myAnswer)})
              </div>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                بانتظار الطرف الآخر يختار عشان تنكشف النتيجة معاً...
              </p>
            </div>
          )}
        </div>
      )}

      {/* Reveal Result Area */}
      {bothRevealed && (
        <div className="space-y-3">
          <div
            className={`rounded-2xl p-4 text-center border font-black ${
              isMatched ? "glow-yellow" : ""
            }`}
            style={
              isMatched
                ? {
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }
                : {
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1-border)",
                    color: "var(--p1)",
                  }
            }
          >
            {isMatched ? (
              <div className="flex items-center justify-center gap-2 text-lg">
                <Flame className="w-5 h-5" />
                توافق وزاري! اتفقتما (+1 توافق) 🔥
              </div>
            ) : (
              <div className="text-base">
                اختلف الرأي هالمرة! 😅 شوفوا كل واحد مين اختار:
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="cyber-card-pink rounded-2xl p-4 text-center space-y-1.5">
              <div
                className="text-[11px] font-bold"
                style={{ color: "var(--p1)" }}
              >
                اختيار {hostName}
              </div>
              <div
                className="inline-flex items-center gap-1.5 text-lg font-black"
                style={{ color: "var(--text-primary)" }}
              >
                <CheckCircle2
                  className="w-4 h-4"
                  style={{ color: "var(--p1)" }}
                />
                {formatChoiceLabel(p1Answer)}
              </div>
            </div>

            <div className="cyber-card rounded-2xl p-4 text-center space-y-1.5">
              <div
                className="text-[11px] font-bold"
                style={{ color: "var(--p2)" }}
              >
                اختيار {guestName}
              </div>
              <div
                className="inline-flex items-center gap-1.5 text-lg font-black"
                style={{ color: "var(--text-primary)" }}
              >
                <CheckCircle2
                  className="w-4 h-4"
                  style={{ color: "var(--p2)" }}
                />
                {formatChoiceLabel(p2Answer)}
              </div>
            </div>
          </div>

          {isHost ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handleNext}
              className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--p2)",
                color: "var(--p2-on)",
              }}
            >
              السؤال التالي
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <div
              className="text-center text-xs py-1"
              style={{ color: "var(--text-muted)" }}
            >
              بانتظار المضيف ينتقل للسؤال التالي...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
