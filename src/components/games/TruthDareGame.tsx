"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Flame,
  MessageSquareHeart,
  PlusCircle,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import EmbarrassingModeBar from "@/components/EmbarrassingModeBar";
import ExhaustedDeckCard from "@/components/ExhaustedDeckCard";
import {
  addCustomTruthOrDare,
  completeTruthOrDareCard,
  drawTruthOrDareCard,
  hostResetQuestionBucket,
  skipTruthOrDareCard,
} from "@/lib/gameService";
import { getTruthDareBasePool, resolveRoomMode } from "@/lib/modeData";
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

interface TruthDareGameProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
  togglingEmbarrassing: boolean;
  onToggleEmbarrassing: (next: boolean) => void;
}

export default function TruthDareGame({
  roomCode,
  room,
  myRole,
  players,
  togglingEmbarrassing,
  onToggleEmbarrassing,
}: TruthDareGameProps) {
  const [submitting, setSubmitting] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [customType, setCustomType] = useState<"truth" | "dare">("truth");
  const [customText, setCustomText] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customToast, setCustomToast] = useState<string | null>(null);

  const roomMode = resolveRoomMode(room.roomMode);
  const embarrassingMode = Boolean(room.embarrassingMode);
  const truthBucket = getQuestionBucketKey(roomMode, embarrassingMode, "truth");
  const dareBucket = getQuestionBucketKey(roomMode, embarrassingMode, "dare");

  const td = room.gameState.truth_dare ?? {
    selectedType: null,
    cardId: null,
    cardText: null,
    cardAuthorName: null,
    usedTruthIds: [],
    usedDareIds: [],
    cardStatus: "picking" as const,
    exhaustedType: null,
    lastActionNote: null,
  };

  // Mark drawn card ID in device localStorage so it won't repeat across rooms/days
  useEffect(() => {
    if (td.cardStatus === "revealed" && td.cardId && td.selectedType) {
      const targetBucket =
        td.selectedType === "truth" ? truthBucket : dareBucket;
      markLocalQuestionUsed(targetBucket, td.cardId);
    }
  }, [td.cardStatus, td.cardId, td.selectedType, truthBucket, dareBucket]);

  const customCards = room.gameState.customTruthDare ?? [];
  const totalTruths =
    getTruthDareBasePool(roomMode, embarrassingMode, "truth").length +
    customCards.filter((c) => c.type === "truth").length;
  const totalDares =
    getTruthDareBasePool(roomMode, embarrassingMode, "dare").length +
    customCards.filter((c) => c.type === "dare").length;

  const remainingTruths = Math.max(
    0,
    totalTruths - (room.gameState.usedQuestionIds?.[truthBucket] ?? []).length
  );
  const remainingDares = Math.max(
    0,
    totalDares - (room.gameState.usedQuestionIds?.[dareBucket] ?? []).length
  );

  const skipsLeft = room.gameState.skipsLeft ?? { p1: 2, p2: 2 };
  const mySkipsLeft = skipsLeft[myRole] ?? 0;

  const isHost = myRole === "p1";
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
      const bucket = type === "truth" ? truthBucket : dareBucket;
      const localUsed = getLocalUsedIds(bucket);
      await drawTruthOrDareCard(roomCode, myRole, type, localUsed);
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
      const bucket = td.selectedType === "dare" ? dareBucket : truthBucket;
      const localUsed = getLocalUsedIds(bucket);
      await skipTruthOrDareCard(roomCode, myRole, localUsed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetExhausted = async () => {
    if (!isHost || !td.exhaustedType || submitting) return;
    playNeonClick();
    triggerHaptic("tap");
    setSubmitting(true);
    try {
      const cat = td.exhaustedType;
      clearLocalUsedIds(cat === "truth" ? truthBucket : dareBucket);
      await hostResetQuestionBucket(roomCode, cat);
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
      <EmbarrassingModeBar
        enabled={embarrassingMode}
        isHost={isHost}
        busy={togglingEmbarrassing}
        onToggle={onToggleEmbarrassing}
      />

      {/* Persisted Skips Counter */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="cyber-card-pink rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div
            className="text-xs font-bold truncate"
            style={{ color: "var(--p1)" }}
          >
            تخطّيات {hostName}
          </div>
          <span
            className="px-2 py-0.5 rounded-lg border text-sm font-black tabular-nums"
            style={{
              background: "var(--p1-soft)",
              borderColor: "var(--p1-border)",
              color: "var(--accent)",
            }}
          >
            {skipsLeft.p1} / 2
          </span>
        </div>

        <div className="cyber-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
          <div
            className="text-xs font-bold truncate"
            style={{ color: "var(--p2)" }}
          >
            تخطّيات {guestName}
          </div>
          <span
            className="px-2 py-0.5 rounded-lg border text-sm font-black tabular-nums"
            style={{
              background: "var(--p2-soft)",
              borderColor: "var(--p2-border)",
              color: "var(--accent)",
            }}
          >
            {skipsLeft.p2} / 2
          </span>
        </div>
      </div>

      {/* Turn Indicator */}
      <div
        className="rounded-2xl px-4 py-3 text-center border text-sm font-extrabold"
        style={
          room.currentTurn === "p1"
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
        {isMyTurn
          ? "⚡ دورك الآن! اختر بطاقة صراحة أو تحدٍ"
          : `دور ${activePlayerName} الآن...`}
      </div>

      {td.lastActionNote && (
        <div
          className="text-center text-xs font-bold border rounded-xl py-1.5 px-3"
          style={{
            background: "var(--accent-soft)",
            borderColor: "var(--accent-border)",
            color: "var(--accent)",
          }}
        >
          {td.lastActionNote}
        </div>
      )}

      {/* Exhausted Deck Reset Card if truth or dare ran out */}
      {td.exhaustedType && (
        <ExhaustedDeckCard
          title={
            td.exhaustedType === "truth"
              ? embarrassingMode
                ? "بطاقات الصراحة المحرجة جداً"
                : "بطاقات الصراحة"
              : embarrassingMode
                ? "بطاقات التحدي المحرجة جداً"
                : "بطاقات التحدي"
          }
          isHost={isHost}
          busy={submitting}
          onReset={handleResetExhausted}
        />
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
                className="cyber-card rounded-3xl p-5 text-center space-y-2.5 hover:scale-[1.02] active:scale-[0.97] transition cursor-pointer"
              >
                <div
                  className="w-14 h-14 mx-auto rounded-2xl border flex items-center justify-center"
                  style={{
                    background: "var(--p2-soft)",
                    borderColor: "var(--p2-border)",
                    color: "var(--p2)",
                  }}
                >
                  <MessageSquareHeart className="w-7 h-7" />
                </div>
                <div
                  className="text-xl font-black text-glow-cyan"
                  style={{ color: "var(--p2)" }}
                >
                  صراحة {embarrassingMode ? "🔥" : ""}
                </div>
                <p
                  className="text-[11px] font-bold tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  متبقي {remainingTruths} بدون تكرار
                </p>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDraw("dare")}
                className="cyber-card-pink rounded-3xl p-5 text-center space-y-2.5 hover:scale-[1.02] active:scale-[0.97] transition cursor-pointer"
              >
                <div
                  className="w-14 h-14 mx-auto rounded-2xl border flex items-center justify-center"
                  style={{
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1-border)",
                    color: "var(--p1)",
                  }}
                >
                  <Flame className="w-7 h-7" />
                </div>
                <div
                  className="text-xl font-black text-glow-pink"
                  style={{ color: "var(--p1)" }}
                >
                  تحدّي {embarrassingMode ? "🔥" : ""}
                </div>
                <p
                  className="text-[11px] font-bold tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  متبقي {remainingDares} بدون تكرار
                </p>
              </button>
            </div>
          ) : (
            <div className="cyber-card rounded-3xl p-8 text-center space-y-2">
              <Sparkles
                className="w-8 h-8 mx-auto animate-pulse"
                style={{ color: "var(--accent)" }}
              />
              <div
                className="text-base font-black"
                style={{ color: "var(--text-primary)" }}
              >
                {activePlayerName} يختار بين الصراحة والتحدي...
              </div>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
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
                className="px-3.5 py-1 rounded-full text-xs font-extrabold border"
                style={
                  td.selectedType === "dare"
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
                {td.selectedType === "dare"
                  ? `🔥 بطاقة تحدٍ لـ ${activePlayerName}`
                  : `💬 بطاقة صراحة لـ ${activePlayerName}`}
              </span>

              {td.cardAuthorName && (
                <span
                  className="px-2.5 py-1 rounded-full text-[11px] font-extrabold border"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                >
                  ✨ خاصة من {td.cardAuthorName}
                </span>
              )}
            </div>

            <p
              className="text-xl sm:text-2xl font-black leading-relaxed"
              style={{ color: "var(--text-primary)" }}
            >
              {td.cardText}
            </p>

            {isMyTurn && (
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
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
                className="py-3.5 px-4 rounded-2xl font-black text-sm flex items-center justify-center gap-1.5 glow-cyan hover:brightness-110 active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p2)",
                  color: "var(--p2-on)",
                }}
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
                    ? "active:scale-95 cursor-pointer"
                    : "opacity-45 cursor-not-allowed"
                }`}
                style={
                  mySkipsLeft > 0
                    ? {
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1-border)",
                        color: "var(--p1)",
                      }
                    : {
                        background: "var(--surface-subtle)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-muted)",
                      }
                }
              >
                <SkipForward className="w-4 h-4" />
                {mySkipsLeft > 0
                  ? `تخطي (متبقي ${mySkipsLeft})`
                  : "انتهت التخطّيات (0)"}
              </button>
            </div>
          ) : (
            <div
              className="text-center text-xs font-bold py-1"
              style={{ color: "var(--text-muted)" }}
            >
              بانتظار {activePlayerName} ينفذ البطاقة أو يتخطاها...
            </div>
          )}
        </div>
      )}

      {/* Add Custom Truth or Dare Card */}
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
              borderColor: "var(--p1-border)",
              color: "var(--p1)",
            }}
          >
            <PlusCircle className="w-4 h-4" />
            أضف صراحة أو تحدٍ خاص للغرفة
            {customCards.length > 0 && (
              <span
                className="px-1.5 py-0.5 rounded-md text-[10px] tabular-nums"
                style={{ background: "var(--p1-soft)" }}
              >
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
              <span
                className="text-xs font-black"
                style={{ color: "var(--p1)" }}
              >
                ✨ أضف بطاقتك الخاصة (تندمج تلقائياً مع السحب)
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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  setCustomType("truth");
                }}
                className="py-2 rounded-xl text-xs font-black border transition cursor-pointer"
                style={
                  customType === "truth"
                    ? {
                        background: "var(--p2-soft)",
                        borderColor: "var(--p2)",
                        color: "var(--p2)",
                      }
                    : {
                        background: "var(--surface-input)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-muted)",
                      }
                }
              >
                💬 صراحة
              </button>

              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  setCustomType("dare");
                }}
                className="py-2 rounded-xl text-xs font-black border transition cursor-pointer"
                style={
                  customType === "dare"
                    ? {
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1)",
                        color: "var(--p1)",
                      }
                    : {
                        background: "var(--surface-input)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-muted)",
                      }
                }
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
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold resize-none focus:outline-none"
              style={{
                background: "var(--surface-input)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />

            <button
              type="submit"
              disabled={!customText.trim() || addingCustom}
              className="w-full py-2.5 px-4 rounded-xl font-black text-sm hover:brightness-110 disabled:opacity-45 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--p2)",
                color: "var(--p2-on)",
              }}
            >
              {addingCustom ? "جاري الحفظ..." : "حفظ البطاقة في الغرفة"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
