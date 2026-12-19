"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Flame,
  Lock,
  PlusCircle,
  Scale,
  Sparkles,
  X,
} from "lucide-react";
import EmbarrassingModeBar from "@/components/EmbarrassingModeBar";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import {
  addCustomWouldYouRather,
  hostNextSecretVoteRound,
  hostResetQuestionBucket,
  hostRevealRoundEarly,
  submitSecretVote,
  type PlayerEntry,
} from "@/lib/gameService";
import {
  findWyrById,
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
import type { PlayerId, RoomDoc } from "@/lib/types";

interface WouldYouRatherGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
  togglingEmbarrassing: boolean;
  onToggleEmbarrassing: (next: boolean) => void;
}

export default function WouldYouRatherGame({
  roomCode,
  room,
  myRole,
  playerList,
  togglingEmbarrassing,
  onToggleEmbarrassing,
}: WouldYouRatherGameProps) {
  const [submitting, setSubmitting] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [customA, setCustomA] = useState("");
  const [customB, setCustomB] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customToast, setCustomToast] = useState<string | null>(null);

  const roomMode = resolveRoomMode(room.roomMode);
  const embarrassingMode =
    roomMode === "kids" ? false : Boolean(room.embarrassingMode);
  const bucketKey = getQuestionBucketKey(
    roomMode,
    embarrassingMode,
    "would_you_rather"
  );

  const baseQuestions = getIntensityDeck(
    roomMode,
    embarrassingMode
  ).wouldYouRather;
  const customList = room.gameState.customWouldYouRather ?? [];
  const totalDeckSize = baseQuestions.length + customList.length;

  const state = room.gameState.would_you_rather;
  const isExhausted = Boolean(state?.exhausted);

  const item =
    findWyrById(
      roomMode,
      embarrassingMode,
      state?.currentQuestionId,
      customList
    ) ?? {
      ...baseQuestions[0],
      addedByName: null,
    };

  useEffect(() => {
    if (!isExhausted && item?.id) {
      markLocalQuestionUsed(bucketKey, item.id);
    }
  }, [bucketKey, item?.id, isExhausted]);

  const usedInRoomCount = (room.gameState.usedQuestionIds?.[bucketKey] ?? [])
    .length;
  const remainingCount = Math.max(0, totalDeckSize - usedInRoomCount);

  const isHost = myRole === "p1";
  const myEntry = playerList.find((p) => p.id === myRole);
  const myName = myEntry?.doc.name || (isHost ? room.hostName : "لاعب");
  const myAnswer = myEntry?.doc.lastAnswer ?? null;

  const answeredPlayers = playerList.filter(
    (p) => p.doc.lastAnswer !== null && p.doc.lastAnswer !== undefined
  );
  const answeredCount = answeredPlayers.length;
  const othersAnsweredCount = answeredPlayers.filter(
    (p) => p.id !== myRole
  ).length;

  const allRevealed =
    Boolean(state?.revealedEarly) ||
    (playerList.length >= 2 && answeredCount >= playerList.length);

  const isMatched = (() => {
    if (!allRevealed || answeredPlayers.length < 2) return false;
    const countA = answeredPlayers.filter(
      (p) => p.doc.lastAnswer === "A"
    ).length;
    const countB = answeredPlayers.filter(
      (p) => p.doc.lastAnswer === "B"
    ).length;
    const maxCount = Math.max(countA, countB);
    return answeredPlayers.length === 2
      ? maxCount === 2
      : maxCount > answeredPlayers.length / 2;
  })();

  const prevRevealedRef = useRef<boolean>(allRevealed);
  useEffect(() => {
    if (!prevRevealedRef.current && allRevealed) {
      if (isMatched) {
        playWinFanfare();
        triggerHaptic("win");
      } else {
        playNeonClick();
        triggerHaptic("tap");
      }
    }
    prevRevealedRef.current = allRevealed;
  }, [allRevealed, isMatched]);

  const handleChoose = async (option: "A" | "B") => {
    if (myAnswer !== null || submitting || isExhausted) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitSecretVote(roomCode, "would_you_rather", myRole, option);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevealEarly = async () => {
    if (!isHost || allRevealed || submitting) return;
    playNeonClick();
    setSubmitting(true);
    try {
      await hostRevealRoundEarly(roomCode, "would_you_rather");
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
      await hostNextSecretVoteRound(roomCode, "would_you_rather", localUsed);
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
      await hostResetQuestionBucket(roomCode, "would_you_rather");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customA.trim() || !customB.trim() || addingCustom) return;
    playNeonClick();
    triggerHaptic("tap");
    setAddingCustom(true);
    try {
      await addCustomWouldYouRather(
        roomCode,
        myRole,
        myName,
        customA,
        customB
      );
      setCustomA("");
      setCustomB("");
      setShowAddForm(false);
      setCustomToast("✓ تمت إضافة سؤالك الخاص وسيدخل تلقائياً في الدور!");
      window.setTimeout(() => setCustomToast(null), 2800);
    } finally {
      setAddingCustom(false);
    }
  };

  return (
    <div className="space-y-4">
      <EmbarrassingModeBar
        roomMode={roomMode}
        enabled={embarrassingMode}
        isHost={isHost}
        busy={togglingEmbarrassing}
        onToggle={onToggleEmbarrassing}
      />

      {isExhausted ? (
        <ExhaustedDeckCard
          title={
            embarrassingMode
              ? "خيارات «وش تختار؟» المحرجة جداً"
              : "خيارات «وش تختار؟»"
          }
          isHost={isHost}
          busy={submitting}
          onReset={handleResetDeck}
        />
      ) : (
        <>
          {/* Header Badge */}
          <div className="text-center space-y-1.5">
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
                  <Scale className="w-3.5 h-3.5" />
                )}
                {embarrassingMode ? "وش تختار؟ • محرجة جداً 🔥" : "وش تختار؟"}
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

            {item.addedByName && (
              <div className="flex justify-center">
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold"
                  style={{
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1-border)",
                    color: "var(--p1)",
                  }}
                >
                  <Sparkles className="w-3 h-3" />
                  سؤال خاص من {item.addedByName}
                </span>
              </div>
            )}

            {!allRevealed && (
              <p
                className="flex items-center justify-center gap-1.5 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <EyeOff
                  className="w-3.5 h-3.5"
                  style={{ color: "var(--p2)" }}
                />
                التصويت سري — اختار {answeredCount} من {playerList.length} لاعبين
              </p>
            )}
          </div>

          {!allRevealed && myAnswer === null && othersAnsweredCount > 0 && (
            <div
              className="text-center text-xs font-extrabold border rounded-xl py-2 px-3 animate-pulse"
              style={{
                background: "var(--accent-soft)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }}
            >
              {playerList.length === 2
                ? "الطرف الآخر اختار سراً 🔒 — اختر بطاقتك الآن!"
                : `${othersAnsweredCount} لاعبين اختاروا سراً 🔒 — اختر بطاقتك الآن!`}
            </div>
          )}

          {/* Option A & Option B Cards */}
          <div className="space-y-3">
            {(
              [
                {
                  key: "A" as const,
                  label: "الخيار الأول",
                  text: item.optionA,
                  cardStyle: "cyber-card-pink",
                  toneColor: "var(--p1)",
                  toneSoft: "var(--p1-soft)",
                  toneBorder: "var(--p1-border)",
                },
                {
                  key: "B" as const,
                  label: "الخيار الثاني",
                  text: item.optionB,
                  cardStyle: "cyber-card",
                  toneColor: "var(--p2)",
                  toneSoft: "var(--p2-soft)",
                  toneBorder: "var(--p2-border)",
                },
              ] as const
            ).map((opt) => {
              const isMySelected = myAnswer === opt.key;
              const voters = allRevealed
                ? playerList.filter((p) => p.doc.lastAnswer === opt.key)
                : [];
              const clickable = myAnswer === null && !submitting;

              return (
                <button
                  key={opt.key}
                  type="button"
                  disabled={!clickable}
                  onClick={() => handleChoose(opt.key)}
                  style={
                    isMySelected && !allRevealed
                      ? {
                          boxShadow:
                            "0 0 0 2px var(--accent), 0 0 20px var(--accent-glow)",
                        }
                      : undefined
                  }
                  className={`w-full text-right rounded-3xl p-5 transition-all duration-200 relative ${
                    opt.cardStyle
                  } ${
                    clickable
                      ? "hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                      : "cursor-default"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border"
                      style={{
                        background: opt.toneSoft,
                        borderColor: opt.toneBorder,
                        color: opt.toneColor,
                      }}
                    >
                      {opt.label}
                    </span>

                    {isMySelected && !allRevealed && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold"
                        style={{ color: "var(--accent)" }}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        اختيارك السري
                      </span>
                    )}
                  </div>

                  <p
                    className="text-lg font-black leading-relaxed"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {opt.text}
                  </p>

                  {allRevealed && voters.length > 0 && (
                    <div
                      className="mt-3 pt-3 border-t flex flex-wrap gap-2"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      {voters.map((v) => {
                        const isP1 = v.id === "p1";
                        return (
                          <span
                            key={v.id}
                            className="px-3 py-1 rounded-full text-xs font-extrabold border"
                            style={{
                              background: isP1
                                ? "var(--p1-soft)"
                                : "var(--p2-soft)",
                              borderColor: isP1
                                ? "var(--p1-border)"
                                : "var(--p2-border)",
                              color: isP1 ? "var(--p1)" : "var(--p2)",
                            }}
                          >
                            ✓ {v.doc.name}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {myAnswer !== null && !allRevealed && (
            <div
              className="cyber-card-yellow rounded-2xl p-3.5 text-center text-xs font-bold"
              style={{ color: "var(--accent)" }}
            >
              🔒 تم تسجيل اختيارك سراً — بانتظار بقية اللاعبين ({answeredCount}/
              {playerList.length})...
            </div>
          )}

          {!allRevealed && isHost && answeredCount > 0 && playerList.length > 2 && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleRevealEarly}
              className="w-full py-2.5 px-4 rounded-2xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                background: "var(--surface-card)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }}
            >
              <Eye className="w-4 h-4" />
              كشف الاختيارات الآن
            </button>
          )}

          {allRevealed && (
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
                        background: "var(--surface-card)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }
                }
              >
                {isMatched ? (
                  <span className="inline-flex items-center gap-2 text-base">
                    <Flame className="w-5 h-5" />
                    توافق رهيب! اتفقت الأغلبية (+1 توافق) ⚡
                  </span>
                ) : (
                  <span className="text-sm">كل واحد له ذوق مختلف هالمرة! 😉</span>
                )}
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
                  الخيار التالي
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

      {/* Add Custom Would You Rather Question */}
      <div className="pt-1 space-y-2.5">
        {customToast && (
          <div
            className="rounded-xl py-2 px-3 border text-xs font-extrabold text-center flex items-center justify-center gap-1.5"
            style={{
              background: "var(--p2-soft)",
              borderColor: "var(--p2-border)",
              color: "var(--p2)",
            }}
          >
            <Check className="w-4 h-4" />
            {customToast}
          </div>
        )}

        {!showAddForm ? (
          <button
            type="button"
            onClick={() => {
              playNeonClick();
              setShowAddForm(true);
            }}
            className="w-full py-2.5 px-4 rounded-2xl border border-dashed text-xs font-extrabold flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--accent-border)",
              color: "var(--accent)",
            }}
          >
            <PlusCircle className="w-4 h-4" />
            أضف سؤال «وش تختار؟» خاص للغرفة
            {customList.length > 0 && (
              <span
                className="px-1.5 py-0.5 rounded-md text-[10px] tabular-nums"
                style={{ background: "var(--accent-soft)" }}
              >
                +{customList.length}
              </span>
            )}
          </button>
        ) : (
          <form
            onSubmit={handleAddCustom}
            className="cyber-card-yellow rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-black"
                style={{ color: "var(--accent)" }}
              >
                ✨ أضف خيارين خاصين (تُحفظ في الغرفة)
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ color: "var(--text-muted)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              maxLength={100}
              value={customA}
              onChange={(e) => setCustomA(e.target.value)}
              placeholder="الخيار الأول..."
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold focus:outline-none"
              style={{
                background: "var(--surface-input)",
                borderColor: "var(--p1-border)",
                color: "var(--text-primary)",
              }}
            />

            <input
              type="text"
              maxLength={100}
              value={customB}
              onChange={(e) => setCustomB(e.target.value)}
              placeholder="الخيار الثاني..."
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold focus:outline-none"
              style={{
                background: "var(--surface-input)",
                borderColor: "var(--p2-border)",
                color: "var(--text-primary)",
              }}
            />

            <button
              type="submit"
              disabled={!customA.trim() || !customB.trim() || addingCustom}
              className="w-full py-2.5 px-4 rounded-xl font-black text-sm hover:brightness-110 disabled:opacity-45 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--accent)",
                color: "var(--accent-on)",
              }}
            >
              {addingCustom ? "جاري الإضافة..." : "حفظ وإدخال السؤال في الدور"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
