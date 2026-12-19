"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Eye,
  HelpCircle,
  Lightbulb,
  Trophy,
  XCircle,
} from "lucide-react";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import RoundTimer from "@/components/RoundTimer";
import {
  hostAwardRiddlePoint,
  hostNextRiddle,
  hostResetQuestionBucket,
  hostRevealRiddle,
  submitRiddleChoice,
  type PlayerEntry,
} from "@/lib/gameService";
import {
  findRiddleById,
  getRiddlesDeck,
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
import type { PlayerId, RoomDoc } from "@/lib/types";

interface RiddlesGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
}

export default function RiddlesGame({
  roomCode,
  room,
  myRole,
  playerList,
}: RiddlesGameProps) {
  const [submitting, setSubmitting] = useState(false);
  const [hintRoundShown, setHintRoundShown] = useState<number | null>(null);

  const roomMode = resolveRoomMode(room.roomMode);
  const bucketKey = getQuestionBucketKey(roomMode, false, "riddles");
  const deck = getRiddlesDeck(roomMode);
  const state = room.gameState.riddles;
  const isExhausted = Boolean(state?.exhausted);
  const roundNumber = state?.roundNumber ?? 1;
  const showHint = hintRoundShown === roundNumber;

  const riddle =
    findRiddleById(roomMode, state?.currentRiddleId) ?? deck[0];

  useEffect(() => {
    if (!isExhausted && riddle?.id) {
      markLocalQuestionUsed(bucketKey, riddle.id);
    }
  }, [bucketKey, riddle?.id, isExhausted]);

  const usedCount = (room.gameState.usedQuestionIds?.[bucketKey] ?? []).length;
  const remainingCount = Math.max(0, deck.length - usedCount);

  const isHost = myRole === "p1";
  const myEntry = playerList.find((p) => p.id === myRole);
  const myName = myEntry?.doc.name || (isHost ? room.hostName : "لاعب");
  const myAnswerStr = myEntry?.doc.lastAnswer ?? null;
  const myChoiceIdx =
    myAnswerStr !== null ? Number.parseInt(myAnswerStr, 10) : null;

  const revealed = Boolean(state?.revealed);

  const prevRevealedRef = useRef<boolean>(revealed);
  useEffect(() => {
    if (!prevRevealedRef.current && revealed) {
      if (state?.winnerId) {
        playWinFanfare();
        triggerHaptic("win");
      } else {
        playNeonClick();
        triggerHaptic("tap");
      }
    }
    prevRevealedRef.current = revealed;
  }, [revealed, state?.winnerId]);

  const handleChoose = async (idx: number) => {
    if (revealed || myChoiceIdx !== null || submitting || isExhausted) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitRiddleChoice(roomCode, myRole, myName, idx);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReveal = async () => {
    if (!isHost || revealed || submitting) return;
    playNeonClick();
    setSubmitting(true);
    try {
      await hostRevealRiddle(roomCode);
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualAward = async (winnerId: PlayerId, winnerName: string) => {
    if (!isHost || state?.winnerId !== null || submitting) return;
    playWinFanfare();
    triggerHaptic("win");
    setSubmitting(true);
    try {
      await hostAwardRiddlePoint(roomCode, winnerId, winnerName);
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
      await hostNextRiddle(roomCode, localUsed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetDeck = async () => {
    if (!isHost || submitting) return;
    playNeonClick();
    setSubmitting(true);
    try {
      clearLocalUsedIds(bucketKey);
      await hostResetQuestionBucket(roomCode, "riddles");
    } finally {
      setSubmitting(false);
    }
  };

  const answeredCount = playerList.filter(
    (p) => p.doc.lastAnswer !== null && p.doc.lastAnswer !== undefined
  ).length;

  return (
    <div className="space-y-4">
      {!isExhausted && (
        <RoundTimer
          roomCode={roomCode}
          isHost={isHost}
          timer={room.gameState.timer}
          roundCompleted={revealed}
          isRoomPaused={Boolean(room.isPaused)}
        />
      )}

      {isExhausted ? (
        <ExhaustedDeckCard
          title="ألغاز الذكاء"
          isHost={isHost}
          busy={submitting}
          onReset={handleResetDeck}
        />
      ) : (
        <>
          {/* Riddle Card */}
          <div className="cyber-card-yellow rounded-3xl p-6 text-center space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--accent)",
                }}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                ألغاز وذكاء • الأسرع يربح ⚡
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
              {riddle.question}
            </h3>

            {!revealed && (
              <div className="pt-1 flex items-center justify-center gap-2">
                {!showHint ? (
                  <button
                    type="button"
                    onClick={() => {
                      playNeonClick();
                      setHintRoundShown(roundNumber);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-[11px] font-extrabold cursor-pointer transition hover:brightness-110"
                    style={{
                      background: "var(--surface-subtle)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--accent)",
                    }}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    تلميح ذكي 💡
                  </button>
                ) : (
                  <div
                    className="px-3.5 py-1.5 rounded-xl border text-xs font-bold"
                    style={{
                      background: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    💡 {riddle.hint}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4 Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {riddle.options.map((opt, idx) => {
              const isCorrectOption = idx === riddle.correctIndex;
              const isMyPick = myChoiceIdx === idx;
              const disabled = revealed || myChoiceIdx !== null || submitting;

              let style: React.CSSProperties = {
                background: "var(--surface-card)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              };

              if (revealed && isCorrectOption) {
                style = {
                  background: "var(--p2-soft)",
                  borderColor: "var(--p2)",
                  color: "var(--p2)",
                  boxShadow: "0 0 18px var(--p2-glow)",
                };
              } else if (isMyPick && !isCorrectOption) {
                style = {
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1)",
                  color: "var(--p1)",
                };
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleChoose(idx)}
                  style={style}
                  className={`rounded-2xl p-4 border-2 text-right font-black text-base flex items-center justify-between gap-2 transition-all ${
                    !disabled
                      ? "hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                      : "cursor-default"
                  }`}
                >
                  <span className="leading-snug">{opt}</span>
                  {revealed && isCorrectOption && (
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                  )}
                  {isMyPick && !isCorrectOption && (
                    <XCircle className="w-5 h-5 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Live Status when I missed and round still open */}
          {!revealed && myChoiceIdx !== null && (
            <div
              className="rounded-2xl p-3 border text-center text-xs font-extrabold"
              style={{
                background: "var(--p1-soft)",
                borderColor: "var(--p1-border)",
                color: "var(--p1)",
              }}
            >
              إجابتك لم تكن صحيحة 😅 — بانتظار بقية اللاعبين ({answeredCount}/
              {playerList.length})...
            </div>
          )}

          {/* Host Reveal Button before reveal */}
          {!revealed && isHost && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleReveal}
              className="w-full py-3 px-4 rounded-2xl border font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--surface-card)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }}
            >
              <Eye className="w-4 h-4" />
              إظهار الإجابة الصحيحة الآن
            </button>
          )}

          {/* Reveal Banner & Winner / Manual Award */}
          {revealed && (
            <div className="space-y-3">
              <div
                className="rounded-2xl p-4 border text-center space-y-1.5 glow-yellow"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                }}
              >
                {state?.winnerName ? (
                  <div
                    className="flex items-center justify-center gap-2 text-base font-black"
                    style={{ color: "var(--accent)" }}
                  >
                    <Trophy className="w-5 h-5" />
                    كفو! {state.winnerName} حلّ اللغز أولاً (+1 نقطة) 🎉
                  </div>
                ) : (
                  <div
                    className="text-base font-black"
                    style={{ color: "var(--text-primary)" }}
                  >
                    الإجابة الصحيحة: «{riddle.answerText}»
                  </div>
                )}
              </div>

              {/* Manual point award by Host (great when playing over Voice/Video call) */}
              {isHost && !state?.winnerId && (
                <div className="cyber-card rounded-2xl p-3.5 space-y-2">
                  <div
                    className="text-xs font-extrabold flex items-center gap-1.5"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <Award
                      className="w-4 h-4"
                      style={{ color: "var(--accent)" }}
                    />
                    أحد جاوبها صوتياً؟ اختر الفائز لمنحه +1 نقطة:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {playerList.map(({ id, doc }) => (
                      <button
                        key={id}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleManualAward(id, doc.name)}
                        className="px-3 py-1.5 rounded-xl border text-xs font-black active:scale-95 transition cursor-pointer"
                        style={{
                          background: "var(--p2-soft)",
                          borderColor: "var(--p2-border)",
                          color: "var(--p2)",
                        }}
                      >
                        +1 لـ {doc.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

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
                  اللغز التالي
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : (
                <div
                  className="text-center text-xs py-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  بانتظار المضيف ينتقل للغز التالي...
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
