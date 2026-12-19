"use client";

import React, { useRef, useState } from "react";
import {
  Check,
  Flame,
  MessageSquareHeart,
  PlusCircle,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import {
  addCustomTruthOrDare,
  completeTruthOrDareCard,
  drawTruthOrDareCard,
  skipTruthOrDareCard,
} from "@/lib/gameService";
import {
  playNeonClick,
  playWinFanfare,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface TruthDareGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

export default function TruthDareGame({
  roomCode,
  room,
  myRole,
  players,
}: TruthDareGameProps) {
  const [submitting, setSubmitting] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const touchStartX = useRef<number | null>(null);

  // Feature 6: Custom Truth/Dare creator state
  const [showAddForm, setShowAddForm] = useState(false);
  const [customType, setCustomType] = useState<"truth" | "dare">("truth");
  const [customText, setCustomText] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customToast, setCustomToast] = useState<string | null>(null);

  const td = room.gameState.truth_dare ?? {
    selectedType: null,
    cardId: null,
    cardText: null,
    cardAuthorName: null,
    usedTruthIds: [],
    usedDareIds: [],
    cardStatus: "picking" as const,
    lastActionNote: null,
  };

  const customCards = room.gameState.customTruthDare ?? [];

  // Persisted inside Firestore at gameState.skipsLeft so refresh NEVER resets it
  const skipsLeft = room.gameState.skipsLeft ?? { p1: 2, p2: 2 };
  const mySkipsLeft = skipsLeft[myRole] ?? 0;

  const isMyTurn = room.currentTurn === myRole;
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";
  const myName = myRole === "p1" ? hostName : guestName;
  const activePlayerName = room.currentTurn === "p1" ? hostName : guestName;

  const handleDraw = async (type: "truth" | "dare") => {
    if (!isMyTurn || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await drawTruthOrDareCard(roomCode, myRole, type);
    } finally {
      setSubmitting(false);
    }
  };

  const handleComplete = async () => {
    if (!isMyTurn || td.cardStatus !== "revealed" || submitting) return;
    playWinFanfare();
    triggerHaptic("win");
    setSubmitting(true);
    try {
      await completeTruthOrDareCard(roomCode, myRole);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    if (
      !isMyTurn ||
      td.cardStatus !== "revealed" ||
      mySkipsLeft <= 0 ||
      submitting
    ) {
      return;
    }
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      await skipTruthOrDareCard(roomCode, myRole);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customText.trim() || addingCustom) return;
    playNeonClick();
    triggerHaptic("tap");
    setAddingCustom(true);
    try {
      await addCustomTruthOrDare(
        roomCode,
        myRole,
        myName,
        customType,
        customText
      );
      setCustomText("");
      setShowAddForm(false);
      setCustomToast(
        customType === "truth"
          ? "✓ تمت إضافة سؤال الصراحة الخاص للغرفة!"
          : "✓ تمت إضافة التحدي الخاص للغرفة!"
      );
      window.setTimeout(() => setCustomToast(null), 2800);
    } finally {
      setAddingCustom(false);
    }
  };

  // Touch swipe support on the active card: swipe right -> complete, swipe left -> skip
  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isMyTurn || td.cardStatus !== "revealed") return;
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = e.touches[0].clientX - touchStartX.current;
    setDragOffsetX(Math.max(-95, Math.min(95, delta)));
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null) return;
    const finalDelta = dragOffsetX;
    touchStartX.current = null;
    setDragOffsetX(0);

    if (finalDelta > 70) {
      void handleComplete();
    } else if (finalDelta < -70 && mySkipsLeft > 0) {
      void handleSkip();
    }
  };

  return (
    <div className="space-y-4">
      {/* Persisted Skips Counter for Both Players */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="cyber-card-pink rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div className="text-xs font-bold text-[#FF007F] truncate">
            تخطّيات {hostName}
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-[#FF007F]/15 border border-[#FF007F]/45 text-sm font-black text-[#FCEE0A] tabular-nums">
            {skipsLeft.p1} / 2
          </span>
        </div>

        <div className="cyber-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div className="text-xs font-bold text-[#00F0FF] truncate">
            تخطّيات {guestName}
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/45 text-sm font-black text-[#FCEE0A] tabular-nums">
            {skipsLeft.p2} / 2
          </span>
        </div>
      </div>

      {/* Turn Indicator */}
      <div
        className={`rounded-2xl px-4 py-3 text-center border text-sm font-extrabold ${
          room.currentTurn === "p1"
            ? "bg-[#FF007F]/15 border-[#FF007F]/50 text-[#FF007F]"
            : "bg-[#00F0FF]/15 border-[#00F0FF]/50 text-[#00F0FF]"
        }`}
      >
        {isMyTurn
          ? "⚡ دورك الآن! اختر بطاقة صراحة أو تحدٍ خفيف"
          : `دور ${activePlayerName} الآن...`}
      </div>

      {td.lastActionNote && (
        <div className="text-center text-xs font-bold text-[#FCEE0A] bg-[#FCEE0A]/10 border border-[#FCEE0A]/30 rounded-xl py-1.5 px-3">
          {td.lastActionNote}
        </div>
      )}

      {/* Stage 1: Picking Truth or Dare */}
      {td.cardStatus === "picking" && (
        <div className="space-y-3">
          {isMyTurn ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDraw("truth")}
                className="cyber-card rounded-3xl p-6 text-center space-y-3 hover:bg-[#00F0FF]/15 active:scale-[0.97] transition cursor-pointer"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#00F0FF]/15 border border-[#00F0FF]/50 flex items-center justify-center text-[#00F0FF]">
                  <MessageSquareHeart className="w-7 h-7" />
                </div>
                <div className="text-xl font-black text-[#00F0FF] text-glow-cyan">
                  صراحة
                </div>
                <p className="text-xs text-[#98A2C3]">
                  سؤال لطيف وعميق من القلب
                </p>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDraw("dare")}
                className="cyber-card-pink rounded-3xl p-6 text-center space-y-3 hover:bg-[#FF007F]/15 active:scale-[0.97] transition cursor-pointer"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FF007F]/15 border border-[#FF007F]/50 flex items-center justify-center text-[#FF007F]">
                  <Flame className="w-7 h-7" />
                </div>
                <div className="text-xl font-black text-[#FF007F] text-glow-pink">
                  تحدّي
                </div>
                <p className="text-xs text-[#98A2C3]">
                  مهمة خفيفة ومضحكة فوراً
                </p>
              </button>
            </div>
          ) : (
            <div className="cyber-card rounded-3xl p-8 text-center space-y-2">
              <Sparkles className="w-8 h-8 mx-auto text-[#FCEE0A] animate-pulse" />
              <div className="text-base font-black text-white">
                {activePlayerName} يختار بين الصراحة والتحدي...
              </div>
              <p className="text-xs text-[#98A2C3]">
                ستظهر البطاقة على شاشتكما معاً بمجرد السحب
              </p>
            </div>
          )}
        </div>
      )}

      {/* Stage 2: Revealed Swipeable Card */}
      {td.cardStatus === "revealed" && td.cardText && (
        <div className="space-y-4">
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            style={{
              transform: `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.04}deg)`,
            }}
            className={`rounded-3xl p-6 min-h-[210px] flex flex-col items-center justify-center text-center space-y-4 transition-transform duration-150 select-none ${
              td.selectedType === "dare" ? "cyber-card-pink" : "cyber-card"
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className={`px-3.5 py-1 rounded-full text-xs font-extrabold border ${
                  td.selectedType === "dare"
                    ? "bg-[#FF007F]/20 border-[#FF007F]/60 text-[#FF007F]"
                    : "bg-[#00F0FF]/20 border-[#00F0FF]/60 text-[#00F0FF]"
                }`}
              >
                {td.selectedType === "dare"
                  ? `🔥 بطاقة تحدٍ لـ ${activePlayerName}`
                  : `💬 بطاقة صراحة لـ ${activePlayerName}`}
              </span>

              {td.cardAuthorName && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#FCEE0A]/15 border border-[#FCEE0A]/50 text-[#FCEE0A]">
                  ✨ خاصة من {td.cardAuthorName}
                </span>
              )}
            </div>

            <p className="text-xl sm:text-2xl font-black text-white leading-relaxed">
              {td.cardText}
            </p>

            {isMyTurn && (
              <p className="text-[11px] text-[#98A2C3]">
                اسحب البطاقة يميناً للتنفيذ أو يساراً للتخطي — أو استخدم الأزرار
                بالأسفل
              </p>
            )}
          </div>

          {isMyTurn ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={handleComplete}
                className="py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-sm flex items-center justify-center gap-1.5 glow-cyan hover:brightness-110 active:scale-95 transition cursor-pointer"
              >
                <Check className="w-5 h-5" />
                تم التنفيذ (+1)
              </button>

              <button
                type="button"
                disabled={submitting || mySkipsLeft <= 0}
                onClick={handleSkip}
                className={`py-3.5 px-4 rounded-2xl font-black text-sm flex items-center justify-center gap-1.5 border transition ${
                  mySkipsLeft > 0
                    ? "bg-[#FF007F]/15 border-[#FF007F]/60 text-[#FF007F] hover:bg-[#FF007F]/25 active:scale-95 cursor-pointer"
                    : "bg-white/5 border-white/10 text-[#98A2C3]/50 cursor-not-allowed"
                }`}
              >
                <SkipForward className="w-4 h-4" />
                {mySkipsLeft > 0
                  ? `تخطي (متبقي ${mySkipsLeft})`
                  : "انتهت التخطّيات (0)"}
              </button>
            </div>
          ) : (
            <div className="text-center text-xs font-bold text-[#98A2C3] py-1">
              بانتظار {activePlayerName} ينفذ البطاقة أو يتخطاها...
            </div>
          )}
        </div>
      )}

      {/* Feature 6: Add Custom Truth or Dare Card */}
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
            className="w-full py-2.5 px-4 rounded-2xl bg-[#0E0E1F]/80 border border-dashed border-[#FF007F]/45 text-[#FF007F] text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-[#FF007F]/10 active:scale-[0.98] transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            أضف صراحة أو تحدٍ خاص للغرفة
            {customCards.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#FF007F]/20 text-[10px] tabular-nums">
                +{customCards.length}
              </span>
            )}
          </button>
        ) : (
          <form
            onSubmit={handleAddCustom}
            className="cyber-card-pink rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-[#FF007F]">
                ✨ أضف بطاقتك الخاصة (تندمج تلقائياً مع السحب)
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1 rounded-lg text-[#98A2C3] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  setCustomType("truth");
                }}
                className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                  customType === "truth"
                    ? "bg-[#00F0FF]/20 border-[#00F0FF] text-[#00F0FF]"
                    : "bg-[#06060E]/80 border-white/15 text-[#98A2C3]"
                }`}
              >
                💬 صراحة
              </button>

              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  setCustomType("dare");
                }}
                className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                  customType === "dare"
                    ? "bg-[#FF007F]/20 border-[#FF007F] text-[#FF007F]"
                    : "bg-[#06060E]/80 border-white/15 text-[#98A2C3]"
                }`}
              >
                🔥 تحدّي
              </button>
            </div>

            <textarea
              rows={2}
              maxLength={140}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder={
                customType === "truth"
                  ? "اكتب سؤال الصراحة الخاص..."
                  : "اكتب التحدي الخفيف الخاص..."
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#06060E]/90 border border-white/20 text-white placeholder-[#98A2C3]/60 text-sm font-bold resize-none focus:outline-none focus:border-[#00F0FF]"
            />

            <button
              type="submit"
              disabled={!customText.trim() || addingCustom}
              className="w-full py-2.5 px-4 rounded-xl bg-[#00F0FF] text-[#06060E] font-black text-sm hover:brightness-110 disabled:opacity-45 active:scale-[0.98] transition cursor-pointer"
            >
              {addingCustom ? "جاري الحفظ..." : "حفظ البطاقة في الغرفة"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
