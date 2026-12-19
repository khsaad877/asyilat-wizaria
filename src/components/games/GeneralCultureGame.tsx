"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  Lock,
  XCircle,
} from "lucide-react";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import RoundTimer from "@/components/RoundTimer";
import {
  hostNextQuizRound,
  hostResetQuestionBucket,
  hostRevealQuiz,
  submitQuizChoice,
  type PlayerEntry,
} from "@/lib/gameService";
import {
  findGeneralCultureById,
  getGeneralCultureDeck,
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

interface GeneralCultureGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
}

export default function GeneralCultureGame({
  roomCode,
  room,
  myRole,
  playerList,
}: GeneralCultureGameProps) {
  const [submitting, setSubmitting] = useState(false);

  const roomMode = resolveRoomMode(room.roomMode);
  const bucketKey = getQuestionBucketKey(roomMode, false, "general_culture");
  const deck = getGeneralCultureDeck(roomMode);
  const state = room.gameState.general_culture;
  const isExhausted = Boolean(state?.exhausted);

  const question =
    findGeneralCultureById(roomMode, state?.currentQuestionId) ?? deck[0];

  useEffect(() => {
    if (!isExhausted && question?.id) {
      markLocalQuestionUsed(bucketKey, question.id);
    }
  }, [bucketKey, question?.id, isExhausted]);

  const usedCount = (room.gameState.usedQuestionIds?.[bucketKey] ?? []).length;
  const remainingCount = Math.max(0, deck.length - usedCount);

  const isHost = myRole === "p1";
  const myEntry = playerList.find((p) => p.id === myRole);
  const myAnswerStr = myEntry?.doc.lastAnswer ?? null;
  const myChoiceIdx =
    myAnswerStr !== null ? Number.parseInt(myAnswerStr, 10) : null;

  const revealed = Boolean(state?.revealed);
  const answeredCount = playerList.filter(
    (p) => p.doc.lastAnswer !== null && p.doc.lastAnswer !== undefined
  ).length;

  const winners = revealed
    ? playerList.filter(
        (p) => p.doc.lastAnswer === String(question.correctIndex)
      )
    : [];

  const prevRevealedRef = useRef<boolean>(revealed);
  useEffect(() => {
    if (!prevRevealedRef.current && revealed) {
      if (myChoiceIdx === question.correctIndex) {
        playWinFanfare();
        triggerHaptic("win");
      } else {
        playNeonClick();
        triggerHaptic("tap");
      }
    }
    prevRevealedRef.current = revealed;
  }, [revealed, myChoiceIdx, question.correctIndex]);

  const handleChoose = async (idx: number) => {
    if (revealed || myChoiceIdx !== null || submitting || isExhausted) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitQuizChoice(roomCode, "general_culture", myRole, idx);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevealNow = async () => {
    if (!isHost || revealed || submitting) return;
    playNeonClick();
    setSubmitting(true);
    try {
      await hostRevealQuiz(roomCode, "general_culture");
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
      await hostNextQuizRound(roomCode, "general_culture", localUsed);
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
      await hostResetQuestionBucket(roomCode, "general_culture");
    } finally {
      setSubmitting(false);
    }
  };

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
          title="أسئلة «ثقافة عامة»"
          isHost={isHost}
          busy={submitting}
          onReset={handleResetDeck}
        />
      ) : (
        <>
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
                <BookOpen className="w-3.5 h-3.5" />
                ثقافة عامة
                {question.category ? ` • ${question.category}` : ""}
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
              {question.question}
            </h3>

            {!revealed && (
              <div
                className="text-xs font-bold tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                أجاب {answeredCount} من {playerList.length} لاعبين 🔒
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {question.options.map((opt, idx) => {
              const isCorrectOption = idx === question.correctIndex;
              const isMyPick = myChoiceIdx === idx;
              const disabled = revealed || myChoiceIdx !== null || submitting;
              const voters = revealed
                ? playerList.filter((p) => p.doc.lastAnswer === String(idx))
                : [];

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
              } else if (revealed && isMyPick && !isCorrectOption) {
                style = {
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1)",
                  color: "var(--p1)",
                };
              } else if (!revealed && isMyPick) {
                style = {
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent)",
                  color: "var(--accent)",
                };
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleChoose(idx)}
                  style={style}
                  className={`rounded-2xl p-4 border-2 text-right space-y-2 transition-all ${
                    !disabled
                      ? "hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                      : "cursor-default"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-black text-base">
                    <span className="leading-snug">{opt}</span>
                    {!revealed && isMyPick && (
                      <Lock className="w-4 h-4 shrink-0" />
                    )}
                    {revealed && isCorrectOption && (
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                    )}
                    {revealed && isMyPick && !isCorrectOption && (
                      <XCircle className="w-5 h-5 shrink-0" />
                    )}
                  </div>

                  {revealed && voters.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {voters.map((v) => (
                        <span
                          key={v.id}
                          className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border"
                          style={{
                            background: "var(--surface-card)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {v.doc.name}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {!revealed && myChoiceIdx !== null && (
            <div
              className="cyber-card-yellow rounded-2xl p-3 text-center text-xs font-extrabold"
              style={{ color: "var(--accent)" }}
            >
              🔒 تم تسجيل إجابتك — بانتظار بقية اللاعبين ({answeredCount}/
              {playerList.length})...
            </div>
          )}

          {!revealed && isHost && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleRevealNow}
              className="w-full py-3 px-4 rounded-2xl border font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--surface-card)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }}
            >
              <Eye className="w-4 h-4" />
              كشف الإجابة الصحيحة الآن
            </button>
          )}

          {revealed && (
            <div className="space-y-3">
              <div
                className="rounded-2xl p-4 border text-center font-black text-sm"
                style={{
                  background:
                    winners.length > 0
                      ? "var(--accent-soft)"
                      : "var(--p1-soft)",
                  borderColor:
                    winners.length > 0
                      ? "var(--accent-border)"
                      : "var(--p1-border)",
                  color: winners.length > 0 ? "var(--accent)" : "var(--p1)",
                }}
              >
                {winners.length > 0
                  ? `🎓 مثقفون! إجابة صحيحة (+1 نقطة): ${winners.map((w) => w.doc.name).join("، ")}`
                  : "معلومة جديدة للجميع! 💡 جربوا السؤال القادم"}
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
                  السؤال الثقافي التالي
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
        </>
      )}
    </div>
  );
}
