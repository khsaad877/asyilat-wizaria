"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Lock,
  Sparkles,
} from "lucide-react";
import EmbarrassingModeBar from "@/components/EmbarrassingModeBar";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import RoundTimer from "@/components/RoundTimer";
import {
  hostNextSecretVoteRound,
  hostResetQuestionBucket,
  hostRevealRoundEarly,
  submitSecretVote,
  type PlayerEntry,
} from "@/lib/gameService";
import {
  findWhoIsMoreById,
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

interface WhoIsMoreGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
  togglingEmbarrassing: boolean;
  onToggleEmbarrassing: (next: boolean) => void;
}

export default function WhoIsMoreGame({
  roomCode,
  room,
  myRole,
  playerList,
  togglingEmbarrassing,
  onToggleEmbarrassing,
}: WhoIsMoreGameProps) {
  const [submitting, setSubmitting] = useState(false);

  const roomMode = resolveRoomMode(room.roomMode);
  const embarrassingMode =
    roomMode === "kids" ? false : Boolean(room.embarrassingMode);
  const bucketKey = getQuestionBucketKey(
    roomMode,
    embarrassingMode,
    "who_is_more"
  );

  const deck = getIntensityDeck(roomMode, embarrassingMode).whoIsMore;
  const state = room.gameState.who_is_more;
  const isExhausted = Boolean(state?.exhausted);

  const currentItem =
    findWhoIsMoreById(roomMode, embarrassingMode, state?.currentQuestionId) ??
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
  const myEntry = playerList.find((p) => p.id === myRole);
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
    const counts = new Map<string, number>();
    for (const p of answeredPlayers) {
      const a = p.doc.lastAnswer!;
      counts.set(a, (counts.get(a) ?? 0) + 1);
    }
    const maxCount = Math.max(...counts.values());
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

  const getPlayerName = (pid: string | null) => {
    if (!pid) return "لم يصوّت";
    const found = playerList.find((p) => p.id === pid);
    return found?.doc.name || (pid === "p1" ? room.hostName : "لاعب");
  };

  const handleVote = async (choice: PlayerId) => {
    if (myAnswer !== null || submitting || isExhausted) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitSecretVote(roomCode, "who_is_more", myRole, choice);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevealEarly = async () => {
    if (!isHost || allRevealed || submitting) return;
    playNeonClick();
    setSubmitting(true);
    try {
      await hostRevealRoundEarly(roomCode, "who_is_more");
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
      await hostNextSecretVoteRound(roomCode, "who_is_more", localUsed);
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
      await hostResetQuestionBucket(roomCode, "who_is_more");
    } finally {
      setSubmitting(false);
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

      {!isExhausted && (
        <RoundTimer
          roomCode={roomCode}
          isHost={isHost}
          timer={room.gameState.timer}
          roundCompleted={allRevealed}
          isRoomPaused={Boolean(room.isPaused)}
        />
      )}

      {isExhausted ? (
        <ExhaustedDeckCard
          title={
            embarrassingMode
              ? "أسئلة «مين أكثر؟» المحرجة جداً"
              : "أسئلة «مين أكثر؟»"
          }
          isHost={isHost}
          busy={submitting}
          onReset={handleResetDeck}
        />
      ) : (
        <>
          {/* Question Card */}
          <div className="cyber-card rounded-3xl p-6 text-center space-y-3 relative overflow-hidden">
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
                        background: "var(--p2-soft)",
                        borderColor: "var(--p2-border)",
                        color: "var(--p2)",
                      }
                }
              >
                {embarrassingMode ? (
                  <Flame className="w-3.5 h-3.5" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {embarrassingMode ? "مين أكثر؟ • محرجة جداً 🔥" : "مين أكثر؟"}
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

            {!allRevealed && (
              <p
                className="inline-flex items-center gap-1.5 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <EyeOff
                  className="w-3.5 h-3.5"
                  style={{ color: "var(--accent)" }}
                />
                التصويت سري — صوّت {answeredCount} من {playerList.length} لاعبين
              </p>
            )}
          </div>

          {/* Voting Area (Before Reveal) */}
          {!allRevealed && (
            <div className="space-y-3">
              {myAnswer === null ? (
                <>
                  {othersAnsweredCount > 0 && (
                    <div
                      className="text-center text-xs font-extrabold border rounded-xl py-2 px-3 animate-pulse"
                      style={{
                        background: "var(--accent-soft)",
                        borderColor: "var(--accent-border)",
                        color: "var(--accent)",
                      }}
                    >
                      {playerList.length === 2
                        ? "الطرف الآخر سجّل تصويته سراً 🔒 — حان دورك!"
                        : `سجّل ${othersAnsweredCount} لاعبين تصويتهم سراً 🔒 — حان دورك!`}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    {playerList.map(({ id, doc }) => {
                      const isP1 = id === "p1";
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={submitting}
                          onClick={() => handleVote(id)}
                          className={`${
                            isP1 ? "cyber-card-pink" : "cyber-card"
                          } rounded-2xl p-4 sm:p-5 text-center space-y-1.5 hover:scale-[1.02] active:scale-[0.97] transition cursor-pointer`}
                        >
                          <div
                            className="text-[11px] font-bold"
                            style={{ color: isP1 ? "var(--p1)" : "var(--p2)" }}
                          >
                            {isP1 ? "المضيف" : "لاعب"}
                          </div>
                          <div
                            className="text-base sm:text-lg font-black truncate"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {doc.name}
                          </div>
                        </button>
                      );
                    })}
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
                    تم حفظ اختيارك سراً ({getPlayerName(myAnswer)})
                  </div>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    بانتظار بقية اللاعبين ({answeredCount}/{playerList.length})
                    لتنكشف النتيجة معاً...
                  </p>
                </div>
              )}

              {isHost && answeredCount > 0 && playerList.length > 2 && (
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
                  كشف التصويت الآن بدون انتظار البقية
                </button>
              )}
            </div>
          )}

          {/* Reveal Result Area */}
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
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1-border)",
                        color: "var(--p1)",
                      }
                }
              >
                {isMatched ? (
                  <div className="flex items-center justify-center gap-2 text-base sm:text-lg">
                    <Flame className="w-5 h-5" />
                    توافق وزاري! اتفقت الأغلبية (+1 توافق) 🔥
                  </div>
                ) : (
                  <div className="text-sm sm:text-base">
                    انقسمت الآراء هالمرة! 😅 شوفوا كل واحد مين اختار:
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {playerList.map(({ id, doc }) => {
                  const isP1 = id === "p1";
                  return (
                    <div
                      key={id}
                      className={`${
                        isP1 ? "cyber-card-pink" : "cyber-card"
                      } rounded-2xl p-3.5 text-center space-y-1`}
                    >
                      <div
                        className="text-[11px] font-bold truncate"
                        style={{ color: isP1 ? "var(--p1)" : "var(--p2)" }}
                      >
                        اختيار {doc.name}
                      </div>
                      <div
                        className="inline-flex items-center justify-center gap-1 text-base font-black max-w-full truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        <CheckCircle2
                          className="w-4 h-4 shrink-0"
                          style={{ color: isP1 ? "var(--p1)" : "var(--p2)" }}
                        />
                        <span className="truncate">
                          {getPlayerName(doc.lastAnswer)}
                        </span>
                      </div>
                    </div>
                  );
                })}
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
        </>
      )}
    </div>
  );
}
