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
import { WOULD_YOU_RATHER_QUESTIONS } from "@/lib/couplesData";
import {
  addCustomWouldYouRather,
  hostNextSecretVoteRound,
  submitSecretVote,
} from "@/lib/gameService";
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

  // Custom question form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [customA, setCustomA] = useState("");
  const [customB, setCustomB] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customToast, setCustomToast] = useState<string | null>(null);

  const customList = room.gameState.customWouldYouRather ?? [];
  const combinedDeck = [
    ...WOULD_YOU_RATHER_QUESTIONS.map((q) => ({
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
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCEE0A]/15 border border-[#FCEE0A]/45 text-[#FCEE0A] text-xs font-extrabold">
          <Scale className="w-3.5 h-3.5" />
          وش تختار؟ • جولة {(state?.questionIndex ?? 0) + 1} من{" "}
          {combinedDeck.length}
        </div>
        {item.addedByName && (
          <div className="flex justify-center">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF007F]/15 border border-[#FF007F]/50 text-[#FF007F] text-[11px] font-extrabold">
              <Sparkles className="w-3 h-3" />
              سؤال خاص من {item.addedByName}
            </span>
          </div>
        )}
        {!bothRevealed && (
          <p className="flex items-center justify-center gap-1.5 text-xs text-[#98A2C3]">
            <EyeOff className="w-3.5 h-3.5 text-[#00F0FF]" />
            اختيارك سري ولن يظهر للطرف الآخر إلا بعد اختياركما معاً
          </p>
        )}
      </div>

      {/* Partner voted prompt */}
      {!bothRevealed && myAnswer === null && otherAnswered && (
        <div className="text-center text-xs font-extrabold text-[#FCEE0A] bg-[#FCEE0A]/10 border border-[#FCEE0A]/35 rounded-xl py-2 px-3 animate-pulse">
          الطرف الآخر اختار سراً 🔒 — اختر بطاقتك الآن!
        </div>
      )}

      {/* Option A & Option B Neon Cards */}
      <div className="space-y-3">
        {(
          [
            {
              key: "A" as const,
              label: "الخيار الأول",
              text: item.optionA,
              cardStyle: "cyber-card-pink",
              badgeCls: "bg-[#FF007F]/15 text-[#FF007F] border-[#FF007F]/45",
            },
            {
              key: "B" as const,
              label: "الخيار الثاني",
              text: item.optionB,
              cardStyle: "cyber-card",
              badgeCls: "bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/45",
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
              className={`w-full text-right rounded-3xl p-5 transition-all duration-200 relative ${
                opt.cardStyle
              } ${
                clickable
                  ? "hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                  : "cursor-default"
              } ${
                isMySelected && !bothRevealed
                  ? "ring-2 ring-[#FCEE0A] shadow-[0_0_24px_rgba(252,238,10,0.22)]"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${opt.badgeCls}`}
                >
                  {opt.label}
                </span>

                {isMySelected && !bothRevealed && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#FCEE0A]">
                    <Lock className="w-3.5 h-3.5" />
                    اختيارك السري
                  </span>
                )}
              </div>

              <p className="text-lg font-black text-white leading-relaxed">
                {opt.text}
              </p>

              {/* Revealed voter tags — STRICTLY only shown when bothRevealed is true */}
              {bothRevealed && (p1PickedThis || p2PickedThis) && (
                <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap gap-2">
                  {p1PickedThis && (
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-[#FF007F]/20 border border-[#FF007F]/60 text-[#FF007F]">
                      ✓ {hostName}
                    </span>
                  )}
                  {p2PickedThis && (
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-[#00F0FF]/20 border border-[#00F0FF]/60 text-[#00F0FF]">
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
        <div className="cyber-card-yellow rounded-2xl p-3.5 text-center text-xs font-bold text-[#FCEE0A]">
          🔒 تم تسجيل اختيارك سراً — بانتظار اختيار الطرف الآخر...
        </div>
      )}

      {/* Match Banner & Host Next Button */}
      {bothRevealed && (
        <div className="space-y-3">
          <div
            className={`rounded-2xl p-4 text-center border font-black ${
              isMatched
                ? "bg-[#FCEE0A]/15 border-[#FCEE0A]/65 text-[#FCEE0A] glow-yellow"
                : "bg-[#0E0E1F]/90 border-white/20 text-[#F5F7FF]"
            }`}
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
              className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
            >
              الخيار التالي
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <div className="text-center text-xs text-[#98A2C3] py-1">
              بانتظار المضيف ينتقل للسؤال التالي...
            </div>
          )}
        </div>
      )}

      {/* Feature 6: Add Custom Would You Rather Question */}
      <div className="pt-1 space-y-2.5">
        {customToast && (
          <div className="rounded-xl py-2 px-3 bg-[#00F0FF]/15 border border-[#00F0FF]/50 text-[#00F0FF] text-xs font-extrabold text-center flex items-center justify-center gap-1.5">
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
            className="w-full py-2.5 px-4 rounded-2xl bg-[#0E0E1F]/80 border border-dashed border-[#FCEE0A]/45 text-[#FCEE0A] text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-[#FCEE0A]/10 active:scale-[0.98] transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            أضف سؤال «وش تختار؟» خاص للغرفة
            {customList.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#FCEE0A]/20 text-[10px] tabular-nums">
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
              <span className="text-xs font-black text-[#FCEE0A]">
                ✨ أضف خيارين خاصين (تُحفظ في الغرفة)
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1 rounded-lg text-[#98A2C3] hover:text-white cursor-pointer"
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
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#06060E]/90 border border-[#FF007F]/45 text-white placeholder-[#98A2C3]/60 text-sm font-bold focus:outline-none focus:border-[#FF007F]"
            />

            <input
              type="text"
              maxLength={100}
              value={customB}
              onChange={(e) => setCustomB(e.target.value)}
              placeholder="الخيار الثاني..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#06060E]/90 border border-[#00F0FF]/45 text-white placeholder-[#98A2C3]/60 text-sm font-bold focus:outline-none focus:border-[#00F0FF]"
            />

            <button
              type="submit"
              disabled={!customA.trim() || !customB.trim() || addingCustom}
              className="w-full py-2.5 px-4 rounded-xl bg-[#FCEE0A] text-[#06060E] font-black text-sm hover:brightness-110 disabled:opacity-45 active:scale-[0.98] transition cursor-pointer"
            >
              {addingCustom ? "جاري الإضافة..." : "حفظ وإدخال السؤال في الدور"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
