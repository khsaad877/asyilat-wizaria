"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  EyeOff,
  Flame,
  Lock,
  PlusCircle,
  Scale,
  Sparkles,
  X,
} from "lucide-react";
import {
  addCustomWouldYouRather,
  hostNextSecretVoteRound,
  submitSecretVote,
} from "@/lib/gameService";
import { getModeContent, resolveRoomMode } from "@/lib/modeData";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface WouldYouRatherGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

export default function WouldYouRatherGame({
  roomCode,
  room,
  myRole,
  players,
}: WouldYouRatherGameProps) {
  const [submitting, setSubmitting] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [customA, setCustomA] = useState("");
  const [customB, setCustomB] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customToast, setCustomToast] = useState<string | null>(null);

  const baseQuestions = getModeContent(
    resolveRoomMode(room.roomMode)
  ).wouldYouRather;
  const customList = room.gameState.customWouldYouRather ?? [];
  const combinedDeck = [
    ...baseQuestions.map((q) => ({
      ...q,
      addedByName: null as string | null,
    })),
    ...customList.map((c) => ({
      id: c.id,
      optionA: c.optionA,
      optionB: c.optionB,
      addedByName: c.addedByName,
    })),
  ];

  const state = room.gameState.would_you_rather;
  const order = state?.order ?? combinedDeck.map((_, i) => i);
  const questionIdx = order[state?.questionIndex ?? 0] ?? 0;
  const item = combinedDeck[questionIdx] ?? combinedDeck[0];

  const isHost = myRole === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";
  const myName = myRole === "p1" ? hostName : guestName;

  const p1Answer = players.p1?.lastAnswer ?? null;
  const p2Answer = players.p2?.lastAnswer ?? null;
  const myAnswer = myRole === "p1" ? p1Answer : p2Answer;
  const otherAnswered = myRole === "p1" ? p2Answer !== null : p1Answer !== null;

  // STRICT HIDING RULE: never reveal other player's choice until both voted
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

  const handleChoose = async (option: "A" | "B") => {
    if (myAnswer !== null || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await submitSecretVote(roomCode, "would_you_rather", myRole, option);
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
      await hostNextSecretVoteRound(roomCode, "would_you_rather");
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
      setCustomToast("✓ تمت إضافة سؤالك الخاص وسيدخل في الدور القادم!");
      window.setTimeout(() => setCustomToast(null), 2800);
    } finally {
      setAddingCustom(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Badge */}
      <div className="text-center space-y-1.5">
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold"
          style={{
            background: "var(--accent-soft)",
            borderColor: "var(--accent-border)",
            color: "var(--accent)",
          }}
        >
          <Scale className="w-3.5 h-3.5" />
          وش تختار؟ • جولة {(state?.questionIndex ?? 0) + 1} من{" "}
          {combinedDeck.length}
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
        {!bothRevealed && (
          <p
            className="flex items-center justify-center gap-1.5 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            <EyeOff className="w-3.5 h-3.5" style={{ color: "var(--p2)" }} />
            اختيارك سري ولن يظهر للطرف الآخر إلا بعد اختياركما معاً
          </p>
        )}
      </div>

      {/* Partner voted prompt */}
      {!bothRevealed && myAnswer === null && otherAnswered && (
        <div
          className="text-center text-xs font-extrabold border rounded-xl py-2 px-3 animate-pulse"
          style={{
            background: "var(--accent-soft)",
            borderColor: "var(--accent-border)",
            color: "var(--accent)",
          }}
        >
          الطرف الآخر اختار سراً 🔒 — اختر بطاقتك الآن!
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
          const p1PickedThis = bothRevealed && p1Answer === opt.key;
          const p2PickedThis = bothRevealed && p2Answer === opt.key;
          const clickable = myAnswer === null && !submitting;

          return (
            <button
              key={opt.key}
              type="button"
              disabled={!clickable}
              onClick={() => handleChoose(opt.key)}
              style={
                isMySelected && !bothRevealed
                  ? { boxShadow: "0 0 0 2px var(--accent), 0 0 20px var(--accent-glow)" }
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

                {isMySelected && !bothRevealed && (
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

              {/* Revealed voter tags */}
              {bothRevealed && (p1PickedThis || p2PickedThis) && (
                <div
                  className="mt-3 pt-3 border-t flex flex-wrap gap-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {p1PickedThis && (
                    <span
                      className="px-3 py-1 rounded-full text-xs font-extrabold border"
                      style={{
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1-border)",
                        color: "var(--p1)",
                      }}
                    >
                      ✓ {hostName}
                    </span>
                  )}
                  {p2PickedThis && (
                    <span
                      className="px-3 py-1 rounded-full text-xs font-extrabold border"
                      style={{
                        background: "var(--p2-soft)",
                        borderColor: "var(--p2-border)",
                        color: "var(--p2)",
                      }}
                    >
                      ✓ {guestName}
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Waiting indicator after voting */}
      {myAnswer !== null && !bothRevealed && (
        <div
          className="cyber-card-yellow rounded-2xl p-3.5 text-center text-xs font-bold"
          style={{ color: "var(--accent)" }}
        >
          🔒 تم تسجيل اختيارك سراً — بانتظار اختيار الطرف الآخر...
        </div>
      )}

      {/* Match Banner & Host Next Button */}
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
                    background: "var(--surface-card)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }
            }
          >
            {isMatched ? (
              <span className="inline-flex items-center gap-2 text-base">
                <Flame className="w-5 h-5" />
                نفس الاختيار! توافق رهيب (+1 توافق) ⚡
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
