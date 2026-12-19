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
import { WHO_IS_MORE_QUESTIONS } from "@/lib/couplesData";
import { hostNextSecretVoteRound, submitSecretVote } from "@/lib/gameService";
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

  const state = room.gameState.who_is_more;
  const order = state?.order ?? WHO_IS_MORE_QUESTIONS.map((_, i) => i);
  const questionIdx = order[state?.questionIndex ?? 0] ?? 0;
  const questionText =
    WHO_IS_MORE_QUESTIONS[questionIdx] ?? WHO_IS_MORE_QUESTIONS[0];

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
      {/* Synced Optional Round Timer (15s / 30s) */}
      <RoundTimer
        roomCode={roomCode}
        isHost={isHost}
        timer={room.gameState.timer}
        roundCompleted={bothRevealed}
      />

      {/* Question Card */}
      <div className="cyber-card rounded-3xl p-6 text-center space-y-3 relative overflow-hidden">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00F0FF]/15 border border-[#00F0FF]/40 text-[#00F0FF] text-xs font-extrabold">
          <Sparkles className="w-3.5 h-3.5" />
          مين أكثر؟ • سؤال {(state?.questionIndex ?? 0) + 1} من{" "}
          {WHO_IS_MORE_QUESTIONS.length}
        </div>
        <h3 className="text-xl sm:text-2xl font-black text-white leading-relaxed">
          {questionText}
        </h3>
        {!bothRevealed && (
          <p className="inline-flex items-center gap-1.5 text-xs text-[#98A2C3]">
            <EyeOff className="w-3.5 h-3.5 text-[#FCEE0A]" />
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
                <div className="text-center text-xs font-extrabold text-[#FCEE0A] bg-[#FCEE0A]/10 border border-[#FCEE0A]/35 rounded-xl py-2 px-3 animate-pulse">
                  الطرف الآخر سجّل تصويته سراً 🔒 — حان دورك!
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVote("p1")}
                  className="cyber-card-pink rounded-2xl p-5 text-center space-y-2 hover:bg-[#FF007F]/15 active:scale-[0.97] transition cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#FF007F]">المضيف</div>
                  <div className="text-lg font-black text-white truncate">
                    {hostName}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVote("p2")}
                  className="cyber-card rounded-2xl p-5 text-center space-y-2 hover:bg-[#00F0FF]/15 active:scale-[0.97] transition cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#00F0FF]">الضيف</div>
                  <div className="text-lg font-black text-white truncate">
                    {guestName}
                  </div>
                </button>
              </div>
            </>
          ) : (
            <div className="cyber-card-yellow rounded-2xl p-5 text-center space-y-2">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-[#FCEE0A]/15 border border-[#FCEE0A]/50 flex items-center justify-center text-[#FCEE0A]">
                <Lock className="w-5 h-5" />
              </div>
              <div className="text-base font-black text-white">
                تم حفظ اختيارك سراً ({formatChoiceLabel(myAnswer)})
              </div>
              <p className="text-xs text-[#98A2C3]">
                بانتظار الطرف الآخر يختار عشان تنكشف النتيجة معاً...
              </p>
            </div>
          )}
        </div>
      )}

      {/* Reveal Result Area (ONLY when BOTH players have answered) */}
      {bothRevealed && (
        <div className="space-y-3">
          <div
            className={`rounded-2xl p-4 text-center border font-black ${
              isMatched
                ? "bg-[#FCEE0A]/15 border-[#FCEE0A]/65 text-[#FCEE0A] glow-yellow"
                : "bg-[#FF007F]/12 border-[#FF007F]/45 text-[#FF007F]"
            }`}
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
              <div className="text-[11px] font-bold text-[#FF007F]">
                اختيار {hostName}
              </div>
              <div className="inline-flex items-center gap-1.5 text-lg font-black text-white">
                <CheckCircle2 className="w-4 h-4 text-[#FF007F]" />
                {formatChoiceLabel(p1Answer)}
              </div>
            </div>

            <div className="cyber-card rounded-2xl p-4 text-center space-y-1.5">
              <div className="text-[11px] font-bold text-[#00F0FF]">
                اختيار {guestName}
              </div>
              <div className="inline-flex items-center gap-1.5 text-lg font-black text-white">
                <CheckCircle2 className="w-4 h-4 text-[#00F0FF]" />
                {formatChoiceLabel(p2Answer)}
              </div>
            </div>
          </div>

          {isHost ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handleNext}
              className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
            >
              السؤال التالي
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <div className="text-center text-xs text-[#98A2C3] py-1">
              بانتظار المضيف ينتقل للسؤال التالي...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
