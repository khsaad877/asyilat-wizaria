"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  EyeOff,
  Flame,
  HeartHandshake,
  Lock,
  Send,
} from "lucide-react";
import EmbarrassingModeBar from "@/components/EmbarrassingModeBar";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import RoundTimer from "@/components/RoundTimer";
import {
  hostAwardMindMeldMatch,
  hostNextMindMeldRound,
  hostResetQuestionBucket,
  submitMindMeldAnswer,
} from "@/lib/gameService";
import {
  findMindMeldById,
  getIntensityDeck,
  resolveRoomMode,
} from "@/lib/modeData";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import {
  clearLocalUsedIds,
  getLocalUsedIds,
  getQuestionBucketKey,
  markLocalQuestionUsed,
} from "@/lib/usedQuestions";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface MindMeldGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
  togglingEmbarrassing: boolean;
  onToggleEmbarrassing: (next: boolean) => void;
}

export default function MindMeldGame({
  roomCode,
  room,
  myRole,
  players,
  togglingEmbarrassing,
  onToggleEmbarrassing,
}: MindMeldGameProps) {
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const roomMode = resolveRoomMode(room.roomMode);
  const embarrassingMode = Boolean(room.embarrassingMode);
  const bucketKey = getQuestionBucketKey(
    roomMode,
    embarrassingMode,
    "mind_meld"
  );

  const deck = getIntensityDeck(roomMode, embarrassingMode).mindMeld;
  const state = room.gameState.mind_meld;
  const isExhausted = Boolean(state?.exhausted);

  const currentItem =
    findMindMeldById(roomMode, embarrassingMode, state?.currentQuestionId) ??
    deck[state?.order?.[state?.questionIndex ?? 0] ?? 0] ??
    deck[0];

  useEffect(() => {
    if (!isExhausted && currentItem?.id) {
      markLocalQuestionUsed(bucketKey, currentItem.id);
    }
  }, [bucketKey, currentItem?.id, isExhausted]);

  const usedInRoomCount = (room.gameState.usedQuestionIds?.[bucketKey] ?? [])
    .length;
  const remainingCount = Math.max(0, deck.length - usedInRoomCount);

  const isHost = myRole === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";

  const p1Answer = players.p1?.lastAnswer ?? null;
  const p2Answer = players.p2?.lastAnswer ?? null;
  const myAnswer = myRole === "p1" ? p1Answer : p2Answer;
  const otherAnswered = myRole === "p1" ? p2Answer !== null : p1Answer !== null;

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
    if (!trimmed || myAnswer !== null || submitting || isExhausted) return;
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
      const localUsed = getLocalUsedIds(bucketKey);
      await hostNextMindMeldRound(roomCode, localUsed);
      setDraft("");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetDeck = async () => {
    if (!isHost || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      clearLocalUsedIds(bucketKey);
      await hostResetQuestionBucket(roomCode, "mind_meld");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <EmbarrassingModeBar
        enabled={embarrassingMode}
        isHost={isHost}
        busy={togglingEmbarrassing}
        onToggle={onToggleEmbarrassing}
      />

      {!isExhausted && (
        <RoundTimer
          roomCode={roomCode}
          isHost={isHost}
          timer={room.gameState.timer}
          roundCompleted={bothRevealed}
          isRoomPaused={Boolean(room.isPaused)}
        />
      )}

      {isExhausted ? (
        <ExhaustedDeckCard
          title={
            embarrassingMode
              ? "أسئلة «تخمين الإجابة» المحرجة جداً"
              : "أسئلة «تخمين الإجابة»"
          }
          isHost={isHost}
          busy={submitting}
          onReset={handleResetDeck}
        />
      ) : (
        <>
          {/* Open Question Card */}
          <div className="cyber-card-yellow rounded-3xl p-6 text-center space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold"
                style={
                  embarrassingMode
                    ? {
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1-border)",
                        color: "var(--p1)",
                      }
                    : {
                        background: "var(--accent-soft)",
                        borderColor: "var(--accent-border)",
                        color: "var(--accent)",
                      }
                }
              >
                {embarrassingMode ? (
                  <Flame className="w-3.5 h-3.5" />
                ) : (
                  <Brain className="w-3.5 h-3.5" />
                )}
                {embarrassingMode
                  ? "تخمين الإجابة • محرجة جداً 🔥"
                  : "تخمين الإجابة"}
              </span>

              <span
                className="px-2.5 py-1 rounded-full border text-[11px] font-bold tabular-nums"
                style={{
                  background: "var(--surface-subtle)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                متبقي {remainingCount} بدون تكرار
              </span>
            </div>

            <h3
              className="text-xl sm:text-2xl font-black leading-relaxed"
              style={{ color: "var(--text-primary)" }}
            >
              {currentItem.text}
            </h3>

            {!bothRevealed && (
              <p
                className="inline-flex items-center gap-1.5 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <EyeOff
                  className="w-3.5 h-3.5"
                  style={{ color: "var(--p1)" }}
                />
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
                    <div
                      className="text-center text-xs font-extrabold border rounded-xl py-2 px-3 animate-pulse"
                      style={{
                        background: "var(--accent-soft)",
                        borderColor: "var(--accent-border)",
                        color: "var(--accent)",
                      }}
                    >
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
                      className="w-full bg-transparent text-base font-bold resize-none focus:outline-none"
                      style={{ color: "var(--text-primary)" }}
                    />
                    <div
                      className="flex items-center justify-between pt-2 border-t"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <span
                        className="text-[11px] tabular-nums"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {draft.length} / 140
                      </span>
                      <button
                        type="submit"
                        disabled={!draft.trim() || submitting}
                        className="px-5 py-2.5 rounded-xl font-black text-sm inline-flex items-center gap-1.5 glow-cyan hover:brightness-110 disabled:opacity-45 active:scale-95 transition cursor-pointer"
                        style={{
                          background: "var(--p2)",
                          color: "var(--p2-on)",
                        }}
                      >
                        <Send className="w-4 h-4" />
                        إرسال سراً
                      </button>
                    </div>
                  </div>
                </form>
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
                    className="text-sm font-bold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    إجابتك المسجّلة سراً:
                  </div>
                  <div
                    className="text-lg font-black"
                    style={{ color: "var(--text-primary)" }}
                  >
                    «{myAnswer}»
                  </div>
                  <p
                    className="text-xs pt-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    بانتظار الطرف الآخر يرسل إجابته لتنكشف معاً...
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Side-by-side Reveal */}
          {bothRevealed && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="cyber-card-pink rounded-2xl p-4 space-y-2">
                  <div
                    className="text-xs font-extrabold"
                    style={{ color: "var(--p1)" }}
                  >
                    إجابة {hostName} (المضيف)
                  </div>
                  <p
                    className="text-lg font-black leading-relaxed break-words"
                    style={{ color: "var(--text-primary)" }}
                  >
                    «{p1Answer}»
                  </p>
                </div>

                <div className="cyber-card rounded-2xl p-4 space-y-2">
                  <div
                    className="text-xs font-extrabold"
                    style={{ color: "var(--p2)" }}
                  >
                    إجابة {guestName} (الضيف)
                  </div>
                  <p
                    className="text-lg font-black leading-relaxed break-words"
                    style={{ color: "var(--text-primary)" }}
                  >
                    «{p2Answer}»
                  </p>
                </div>
              </div>

              {alreadyAwarded && (
                <div
                  className="rounded-2xl py-3 px-4 text-center border font-black text-sm flex items-center justify-center gap-2 glow-yellow"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                >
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
                      className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-yellow hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
                      style={{
                        background: "var(--accent)",
                        color: "var(--accent-on)",
                      }}
                    >
                      <HeartHandshake className="w-5 h-5" />
                      احتساب نقطة توافق (+1 للطرفين)
                    </button>
                  )}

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
                </div>
              ) : (
                <div
                  className="text-center text-xs py-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {alreadyAwarded
                    ? "بانتظار المضيف ينتقل للسؤال التالي..."
                    : "بانتظار المضيف يقيّم التوافق وينتقل للسؤال التالي..."}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
