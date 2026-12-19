"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Hand,
  Minus,
  Plus,
  Sparkles,
  Trophy,
} from "lucide-react";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import RoundTimer from "@/components/RoundTimer";
import {
  BUS_COMPLETE_LETTERS,
  doesWordMatchLetter,
  normalizeBusAnswerValue,
} from "@/lib/decks/partyGamesDeck";
import {
  hostNextBusRound,
  hostResetQuestionBucket,
  hostScoreBusRound,
  savePlayerBusAnswers,
  triggerBusStop,
  type PlayerEntry,
} from "@/lib/gameService";
import { resolveRoomMode } from "@/lib/modeData";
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
import type { BusCompleteAnswers, PlayerId, RoomDoc } from "@/lib/types";

interface BusCompleteGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
}

const FIELDS: Array<{
  key: keyof BusCompleteAnswers;
  label: string;
  emoji: string;
  placeholder: string;
}> = [
  { key: "person", label: "إنسان", emoji: "🧑", placeholder: "اسم إنسان..." },
  { key: "animal", label: "حيوان", emoji: "🦁", placeholder: "اسم حيوان..." },
  { key: "plant", label: "نبات", emoji: "🌿", placeholder: "نبات أو فاكهة..." },
  { key: "object", label: "جماد", emoji: "📦", placeholder: "اسم جماد..." },
  { key: "country", label: "بلاد", emoji: "🌍", placeholder: "دولة أو مدينة..." },
];

const EMPTY_ANSWERS: BusCompleteAnswers = {
  person: "",
  animal: "",
  plant: "",
  object: "",
  country: "",
};

function computeAutoPoints(
  playerList: PlayerEntry[],
  letter: string
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const p of playerList) {
    result[p.id] = 0;
  }

  for (const field of FIELDS) {
    const normalizedCounts = new Map<string, number>();
    const perPlayerNorm: Record<string, string> = {};

    for (const p of playerList) {
      const val = p.doc.busAnswers?.[field.key] ?? "";
      if (doesWordMatchLetter(val, letter)) {
        const norm = normalizeBusAnswerValue(val);
        perPlayerNorm[p.id] = norm;
        normalizedCounts.set(norm, (normalizedCounts.get(norm) ?? 0) + 1);
      }
    }

    for (const p of playerList) {
      const norm = perPlayerNorm[p.id];
      if (!norm) continue;
      const count = normalizedCounts.get(norm) ?? 1;
      // +2 for a unique valid word, +1 if shared with another player
      result[p.id] += count === 1 ? 2 : 1;
    }
  }

  return result;
}

export default function BusCompleteGame({
  roomCode,
  room,
  myRole,
  playerList,
}: BusCompleteGameProps) {
  const bus = room.gameState.bus_complete ?? {
    letter: "أ",
    usedLetters: ["أ"],
    status: "playing" as const,
    stoppedById: null,
    stoppedByName: null,
    roundPoints: {},
    roundNumber: 1,
    exhausted: false,
  };

  // Keep local drafts keyed by roundNumber so new rounds start clean with zero useEffect setState
  const [draftsByRound, setDraftsByRound] = useState<
    Record<number, BusCompleteAnswers>
  >({});
  const [pointOverrides, setPointOverrides] = useState<
    Record<number, Record<string, number>>
  >({});
  const [submitting, setSubmitting] = useState(false);

  const myDraft = draftsByRound[bus.roundNumber] ?? EMPTY_ANSWERS;
  const myDraftRef = useRef<BusCompleteAnswers>(myDraft);
  useEffect(() => {
    myDraftRef.current = myDraft;
  }, [myDraft]);

  const roomMode = resolveRoomMode(room.roomMode);
  const bucketKey = getQuestionBucketKey(roomMode, false, "bus_complete");
  const isExhausted = Boolean(bus.exhausted);
  const isHost = myRole === "p1";
  const myName =
    playerList.find((p) => p.id === myRole)?.doc.name ||
    (isHost ? room.hostName : "لاعب");

  useEffect(() => {
    if (!isExhausted && bus.letter) {
      markLocalQuestionUsed(bucketKey, bus.letter);
    }
  }, [bucketKey, bus.letter, isExhausted]);

  const usedCount = (room.gameState.usedQuestionIds?.[bucketKey] ?? []).length;
  const remainingCount = Math.max(0, BUS_COMPLETE_LETTERS.length - usedCount);

  // Auto-flush typed answers to Firestore the moment ANY player hits "Stop!"
  const flushedRoundRef = useRef<number>(0);
  useEffect(() => {
    if (
      bus.status === "stopped" &&
      bus.stoppedById !== myRole &&
      flushedRoundRef.current !== bus.roundNumber
    ) {
      flushedRoundRef.current = bus.roundNumber;
      void savePlayerBusAnswers(roomCode, myRole, myDraftRef.current).catch(
        () => {}
      );
    }
  }, [bus.status, bus.stoppedById, bus.roundNumber, myRole, roomCode]);

  // Play celebration chime when round gets stopped or scored
  const prevStatusRef = useRef<typeof bus.status>(bus.status);
  useEffect(() => {
    if (prevStatusRef.current === "playing" && bus.status === "stopped") {
      playNeonClick();
      triggerHaptic("alert");
    } else if (prevStatusRef.current !== "scored" && bus.status === "scored") {
      playWinFanfare();
      triggerHaptic("win");
    }
    prevStatusRef.current = bus.status;
  }, [bus.status]);

  const filledFieldsCount = FIELDS.filter(
    (f) => myDraft[f.key].trim().length >= 2
  ).length;

  const autoSuggestedPoints = useMemo(
    () => computeAutoPoints(playerList, bus.letter),
    [playerList, bus.letter]
  );

  const effectivePoints = useMemo(() => {
    const manual = pointOverrides[bus.roundNumber] ?? {};
    const merged: Record<string, number> = {};
    for (const p of playerList) {
      merged[p.id] =
        typeof manual[p.id] === "number"
          ? manual[p.id]
          : autoSuggestedPoints[p.id] ?? 0;
    }
    return merged;
  }, [autoSuggestedPoints, bus.roundNumber, playerList, pointOverrides]);

  const updateField = (key: keyof BusCompleteAnswers, val: string) => {
    setDraftsByRound((prev) => ({
      ...prev,
      [bus.roundNumber]: {
        ...(prev[bus.roundNumber] ?? EMPTY_ANSWERS),
        [key]: val,
      },
    }));
  };

  const adjustPlayerPoints = (pid: PlayerId, delta: number) => {
    playNeonClick();
    const cur = effectivePoints[pid] ?? 0;
    const next = Math.max(0, Math.min(20, cur + delta));
    setPointOverrides((prev) => ({
      ...prev,
      [bus.roundNumber]: {
        ...(prev[bus.roundNumber] ?? {}),
        [pid]: next,
      },
    }));
  };

  const handleStopRound = async () => {
    if (bus.status !== "playing" || submitting) return;
    playNeonClick();
    triggerHaptic("win");
    setSubmitting(true);
    try {
      flushedRoundRef.current = bus.roundNumber;
      await triggerBusStop(roomCode, myRole, myName, myDraft);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmScores = async () => {
    if (!isHost || bus.status !== "stopped" || submitting) return;
    playWinFanfare();
    triggerHaptic("win");
    setSubmitting(true);
    try {
      await hostScoreBusRound(roomCode, effectivePoints);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextLetter = async () => {
    if (!isHost || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      const localUsed = getLocalUsedIds(bucketKey);
      await hostNextBusRound(roomCode, localUsed);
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
      await hostResetQuestionBucket(roomCode, "bus_complete");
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
          roundCompleted={bus.status !== "playing"}
          isRoomPaused={Boolean(room.isPaused)}
          durationOptions={[30, 60]}
          defaultDuration={60}
        />
      )}

      {isExhausted ? (
        <ExhaustedDeckCard
          title="حروف «إنسان حيوان جماد»"
          isHost={isHost}
          busy={submitting}
          onReset={handleResetDeck}
        />
      ) : (
        <>
          {/* Letter Hero Banner */}
          <div className="cyber-card-pink rounded-3xl p-5 text-center space-y-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                إنسان • حيوان • نبات • جماد • بلاد
              </span>
              <span
                className="px-2.5 py-1 rounded-full border text-[11px] font-bold tabular-nums"
                style={{
                  background: "var(--surface-subtle)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                متبقي {remainingCount} حرف
              </span>
            </div>

            <div className="flex items-center justify-center gap-3 pt-1">
              <span
                className="text-sm font-black"
                style={{ color: "var(--text-muted)" }}
              >
                حرف الجولة:
              </span>
              <div
                className="w-16 h-16 rounded-2xl border-2 flex items-center justify-center text-4xl font-black glow-yellow"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent)",
                  color: "var(--accent)",
                }}
              >
                {bus.letter}
              </div>
            </div>
          </div>

          {/* STAGE 1: PLAYING — 5 Input Fields + STOP Button */}
          {bus.status === "playing" && (
            <div className="space-y-3">
              <div className="cyber-card rounded-3xl p-4 space-y-3">
                {FIELDS.map((field) => {
                  const val = myDraft[field.key];
                  const valid = doesWordMatchLetter(val, bus.letter);
                  return (
                    <div key={field.key} className="space-y-1">
                      <label className="flex items-center justify-between text-xs font-extrabold px-1">
                        <span style={{ color: "var(--text-primary)" }}>
                          {field.emoji} {field.label} (بحرف {bus.letter})
                        </span>
                        {val.trim().length > 0 && (
                          <span
                            className="text-[10px] font-black"
                            style={{
                              color: valid ? "var(--p2)" : "var(--p1)",
                            }}
                          >
                            {valid ? "✓ يبدأ بالحرف" : `يجب أن يبدأ بـ ${bus.letter}`}
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        maxLength={35}
                        value={val}
                        onChange={(e) => updateField(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold focus:outline-none transition"
                        style={{
                          background: "var(--surface-input)",
                          borderColor: valid
                            ? "var(--p2)"
                            : "var(--border-subtle)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={submitting || (!isHost && filledFieldsCount < 3)}
                onClick={handleStopRound}
                className="w-full py-4 px-5 rounded-2xl font-black text-lg flex items-center justify-center gap-2 glow-pink hover:brightness-110 disabled:opacity-45 active:scale-[0.98] transition cursor-pointer"
                style={{
                  background: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                <Hand className="w-5 h-5" />
                {filledFieldsCount >= 5
                  ? "أوقف! (ستوب ✋) — خلّصت الكل!"
                  : filledFieldsCount >= 3
                  ? `أوقف! (ستوب ✋) (${filledFieldsCount}/5)`
                  : isHost
                  ? `إيقاف الجولة مبكراً (${filledFieldsCount}/5)`
                  : `عبّئ 3 خانات على الأقل لتفعيل «ستوب» (${filledFieldsCount}/5)`}
              </button>
            </div>
          )}

          {/* STAGE 2 & 3: STOPPED (REVIEW) OR SCORED */}
          {bus.status !== "playing" && (
            <div className="space-y-3">
              <div
                className="rounded-2xl p-3.5 border text-center font-black text-sm"
                style={{
                  background:
                    bus.status === "scored"
                      ? "var(--accent-soft)"
                      : "var(--p1-soft)",
                  borderColor:
                    bus.status === "scored"
                      ? "var(--accent-border)"
                      : "var(--p1-border)",
                  color:
                    bus.status === "scored" ? "var(--accent)" : "var(--p1)",
                }}
              >
                {bus.status === "scored" ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="w-4 h-4" />
                    تم اعتماد النقاط وإضافتها للوحة الصدارة! 🎉
                  </span>
                ) : (
                  <span>
                    ✋ أوقف الجولة: {bus.stoppedByName || "أحد اللاعبين"}! راجعوا
                    الإجابات واحتسبوا النقاط
                  </span>
                )}
              </div>

              {/* All Players Answers Cards */}
              <div className="space-y-2.5">
                {playerList.map(({ id, doc }) => {
                  const ans = doc.busAnswers ?? EMPTY_ANSWERS;
                  const pts =
                    bus.status === "scored"
                      ? bus.roundPoints[id] ?? 0
                      : effectivePoints[id] ?? 0;

                  return (
                    <div
                      key={id}
                      className="cyber-card rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-sm font-black truncate"
                          style={{
                            color: id === "p1" ? "var(--p1)" : "var(--p2)",
                          }}
                        >
                          {doc.name} {id === myRole ? "(أنت)" : ""}
                        </span>

                        {bus.status === "stopped" && isHost ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => adjustPlayerPoints(id, -1)}
                              className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
                              style={{
                                background: "var(--surface-subtle)",
                                borderColor: "var(--border-subtle)",
                                color: "var(--text-primary)",
                              }}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className="min-w-[52px] text-center px-2 py-1 rounded-lg border text-xs font-black tabular-nums"
                              style={{
                                background: "var(--accent-soft)",
                                borderColor: "var(--accent-border)",
                                color: "var(--accent)",
                              }}
                            >
                              +{pts} نقطة
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustPlayerPoints(id, 1)}
                              className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
                              style={{
                                background: "var(--surface-subtle)",
                                borderColor: "var(--border-subtle)",
                                color: "var(--text-primary)",
                              }}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span
                            className="px-2.5 py-1 rounded-lg border text-xs font-black tabular-nums"
                            style={{
                              background: "var(--accent-soft)",
                              borderColor: "var(--accent-border)",
                              color: "var(--accent)",
                            }}
                          >
                            +{pts} نقطة
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-5 gap-1.5 text-center">
                        {FIELDS.map((field) => {
                          const value = ans[field.key]?.trim() || "";
                          const valid = doesWordMatchLetter(value, bus.letter);
                          return (
                            <div
                              key={field.key}
                              className="rounded-xl p-1.5 border"
                              style={{
                                background: valid
                                  ? "var(--p2-soft)"
                                  : "var(--surface-subtle)",
                                borderColor: valid
                                  ? "var(--p2-border)"
                                  : "var(--border-subtle)",
                              }}
                            >
                              <div
                                className="text-[9px] font-bold"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {field.label}
                              </div>
                              <div
                                className="text-[11px] font-black truncate mt-0.5"
                                style={{
                                  color: valid
                                    ? "var(--text-primary)"
                                    : "var(--text-muted)",
                                }}
                              >
                                {value || "—"}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {bus.status === "stopped" && (
                <p
                  className="text-[11px] font-bold text-center"
                  style={{ color: "var(--text-muted)" }}
                >
                  التقييم التلقائي: +2 للكلمة الفريدة الصحيحة بحرف «{bus.letter}»
                  • +1 للمكررة (ويمكن للمضيف تعديل النقاط قبل الاعتماد)
                </p>
              )}

              {isHost ? (
                bus.status === "stopped" ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmScores}
                    className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-yellow hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
                    style={{
                      background: "var(--accent)",
                      color: "var(--accent-on)",
                    }}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    اعتماد وإضافة النقاط للجميع
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleNextLetter}
                    className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
                    style={{
                      background: "var(--p2)",
                      color: "var(--p2-on)",
                    }}
                  >
                    حرف جديد وجولة تالية
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )
              ) : (
                <div
                  className="text-center text-xs py-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {bus.status === "stopped"
                    ? "بانتظار المضيف يعتمد نقاط الجولة..."
                    : "بانتظار المضيف يبدأ الحرف التالي..."}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
