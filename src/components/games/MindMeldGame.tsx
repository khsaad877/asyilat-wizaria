"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  EyeOff,
  HeartHandshake,
  Lock,
  Send,
} from "lucide-react";
import RoundTimer from "@/components/RoundTimer";
import { MIND_MELD_QUESTIONS } from "@/lib/couplesData";
import {
  hostAwardMindMeldMatch,
  hostNextMindMeldRound,
  submitMindMeldAnswer,
} from "@/lib/gameService";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface MindMeldGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

export default function MindMeldGame({
  roomCode,
  room,
  myRole,
  players,
}: MindMeldGameProps) {
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const state = room.gameState.mind_meld;
  const order = state?.order ?? MIND_MELD_QUESTIONS.map((_, i) => i);
  const questionIdx = order[state?.questionIndex ?? 0] ?? 0;
  const questionText =
    MIND_MELD_QUESTIONS[questionIdx] ?? MIND_MELD_QUESTIONS[0];

  const isHost = myRole === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";

  const p1Answer = players.p1?.lastAnswer ?? null;
  const p2Answer = players.p2?.lastAnswer ?? null;
  const myAnswer = myRole === "p1" ? p1Answer : p2Answer;
  const otherAnswered = myRole === "p1" ? p2Answer !== null : p1Answer !== null;

  // STRICT HIDING RULE: never reveal other player's text until BOTH submitted
  const bothRevealed = p1Answer !== null && p2Answer !== null;
  const alreadyAwarded =
    state !== undefined && state.awardedForRound === state.roundNumber;

  const prevAwardedRef = useRef<boolean>(alreadyAwarded);
  useEffect(() => {
    if (!prevAwardedRef.current && alreadyAwarded) {
      playWinFanfare();
      triggerHaptic("win");
    }
    prevAwardedRef.current = alreadyAwarded;
  }, [alreadyAwarded]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || myAnswer !== null || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitMindMeldAnswer(roomCode, myRole, trimmed);
      setDraft("");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAwardMatch = async () => {
    if (!isHost || !bothRevealed || alreadyAwarded || submitting) return;
    playNeonClick();
    setSubmitting(true);
    try {
      await hostAwardMindMeldMatch(roomCode);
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
      await hostNextMindMeldRound(roomCode);
      setDraft("");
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

      {/* Open Question Card */}
      <div className="cyber-card-yellow rounded-3xl p-6 text-center space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCEE0A]/15 border border-[#FCEE0A]/45 text-[#FCEE0A] text-xs font-extrabold">
          <Brain className="w-3.5 h-3.5" />
          تخمين الإجابة • سؤال {(state?.questionIndex ?? 0) + 1} من{" "}
          {MIND_MELD_QUESTIONS.length}
        </div>
        <h3 className="text-xl sm:text-2xl font-black text-white leading-relaxed">
          {questionText}
        </h3>
        {!bothRevealed && (
          <p className="inline-flex items-center gap-1.5 text-xs text-[#98A2C3]">
            <EyeOff className="w-3.5 h-3.5 text-[#FF007F]" />
            اكتب إجابتك سراً — ستنكشف الإجابتان معاً بعد إرسالكما
          </p>
        )}
      </div>

      {/* Secret Input Form */}
      {!bothRevealed && (
        <div className="space-y-3">
          {myAnswer === null ? (
            <form onSubmit={handleSubmit} className="space-y-3">
              {otherAnswered && (
                <div className="text-center text-xs font-extrabold text-[#FCEE0A] bg-[#FCEE0A]/10 border border-[#FCEE0A]/35 rounded-xl py-2 px-3 animate-pulse">
                  الطرف الآخر أرسل إجابته سراً 🔒 — اكتب إجابتك الآن!
                </div>
              )}

              <div className="cyber-card rounded-2xl p-3">
                <textarea
                  rows={3}
                  maxLength={140}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="اكتب أول إجابة تخطر ببالك..."
                  className="w-full bg-transparent text-white placeholder-[#98A2C3]/60 text-base font-bold resize-none focus:outline-none"
                />
                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <span className="text-[11px] text-[#98A2C3] tabular-nums">
                    {draft.length} / 140
                  </span>
                  <button
                    type="submit"
                    disabled={!draft.trim() || submitting}
                    className="px-5 py-2.5 rounded-xl bg-[#00F0FF] text-[#06060E] font-black text-sm inline-flex items-center gap-1.5 glow-cyan hover:brightness-110 disabled:opacity-45 active:scale-95 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    إرسال سراً
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="cyber-card-yellow rounded-2xl p-5 text-center space-y-2">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-[#FCEE0A]/15 border border-[#FCEE0A]/50 flex items-center justify-center text-[#FCEE0A]">
                <Lock className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-[#98A2C3]">
                إجابتك المسجّلة سراً:
              </div>
              <div className="text-lg font-black text-white">«{myAnswer}»</div>
              <p className="text-xs text-[#98A2C3] pt-1">
                بانتظار الطرف الآخر يرسل إجابته لتنكشف معاً...
              </p>
            </div>
          )}
        </div>
      )}

      {/* Side-by-side Reveal (ONLY when BOTH players submitted) */}
      {bothRevealed && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="cyber-card-pink rounded-2xl p-4 space-y-2">
              <div className="text-xs font-extrabold text-[#FF007F]">
                إجابة {hostName} (المضيف)
              </div>
              <p className="text-lg font-black text-white leading-relaxed break-words">
                «{p1Answer}»
              </p>
            </div>

            <div className="cyber-card rounded-2xl p-4 space-y-2">
              <div className="text-xs font-extrabold text-[#00F0FF]">
                إجابة {guestName} (الضيف)
              </div>
              <p className="text-lg font-black text-white leading-relaxed break-words">
                «{p2Answer}»
              </p>
            </div>
          </div>

          {alreadyAwarded && (
            <div className="rounded-2xl py-3 px-4 text-center bg-[#FCEE0A]/15 border border-[#FCEE0A]/60 text-[#FCEE0A] font-black text-sm flex items-center justify-center gap-2 glow-yellow">
              <CheckCircle2 className="w-5 h-5" />
              تم احتساب نقطة التوافق وإضافة +1 للطرفين في اللوحة! 🔥
            </div>
          )}

          {isHost ? (
            <div className="space-y-2.5">
              {!alreadyAwarded && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleAwardMatch}
                  className="w-full py-3.5 px-4 rounded-2xl bg-[#FCEE0A] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-yellow hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
                >
                  <HeartHandshake className="w-5 h-5" />
                  احتساب نقطة توافق (+1 للطرفين)
                </button>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleNext}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
              >
                السؤال التالي
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-[#98A2C3] py-1">
              {alreadyAwarded
                ? "بانتظار المضيف ينتقل للسؤال التالي..."
                : "بانتظار المضيف يقيّم التوافق وينتقل للسؤال التالي..."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
