"use client";

import React, { useState } from "react";
import { Check, Copy, MessageCircle, Radio, Share2 } from "lucide-react";
import { playNeonClick, triggerHaptic } from "@/lib/soundEffects";
import { getModeMeta } from "@/lib/themes";
import type { RoomMode } from "@/lib/types";

interface WaitingLobbyProps {
  roomCode: string;
  hostName: string;
  roomMode: RoomMode;
}

export default function WaitingLobby({
  roomCode,
  hostName,
  roomMode,
}: WaitingLobbyProps) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const modeMeta = getModeMeta(roomMode);

  const getShareUrl = () => {
    if (typeof window === "undefined") return `/?room=${roomCode}`;
    return `${window.location.origin}/?room=${roomCode}`;
  };

  const copySafely = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyCode = async () => {
    playNeonClick();
    triggerHaptic("tap");
    if (await copySafely(roomCode)) {
      setCopied("code");
      window.setTimeout(() => setCopied(null), 2000);
    }
  };

  const handleShareLink = async () => {
    playNeonClick();
    triggerHaptic("tap");
    const shareUrl = getShareUrl();

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title: `أسئلة وزارية — ${modeMeta.title} ${modeMeta.emoji}`,
          text: `فتحت لنا غرفة في "أسئلة وزارية" (${modeMeta.title})! رقم الغرفة: ${roomCode}`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
      }
    }

    if (await copySafely(shareUrl)) {
      setCopied("link");
      window.setTimeout(() => setCopied(null), 2000);
    }
  };

  const handleWhatsApp = () => {
    playNeonClick();
    const shareUrl = getShareUrl();
    const message = `${modeMeta.emoji} أهلاً! فتحت لنا غرفة في "أسئلة وزارية" (${modeMeta.title})\n🔑 رقم الضيف: ${roomCode}\n🔗 ادخل مباشرة (يتعبأ الرقم تلقائياً):\n${shareUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <div className="w-full max-w-lg mx-auto px-4 py-6 pb-24">
      <div className="cyber-card-pink rounded-3xl p-6 text-center space-y-6 relative overflow-hidden">
        {/* Top live status */}
        <div
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-extrabold"
          style={{
            background: "var(--p1-soft)",
            borderColor: "var(--p1-border)",
            color: "var(--p1)",
          }}
        >
          <Radio className="w-4 h-4 animate-pulse" />
          {modeMeta.emoji} {modeMeta.title} •{" "}
          {modeMeta.maxPlayers > 2
            ? `غرفة جماعية (حتى ${modeMeta.maxPlayers} لاعبين)`
            : "بانتظار دخول الضيف"}
        </div>

        <div className="space-y-2">
          <h2
            className="text-2xl font-black"
            style={{ color: "var(--text-primary)" }}
          >
            حياك الله يا {hostName} 👋
          </h2>
          <p
            className="text-sm leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            شارك الرابط المباشر أو{" "}
            <span className="font-bold" style={{ color: "var(--accent)" }}>
              رقم الغرفة
            </span>{" "}
            {modeMeta.maxPlayers > 2
              ? `مع أصحابك (يدعم حتى ${modeMeta.maxPlayers} لاعبين)، وتبدأ الغرفة تلقائياً فور انضمام أول ضيف!`
              : "مع الطرف الثاني، وسيتعبأ كود الغرفة وثيم القسم تلقائياً عند فتح الرابط!"}
          </p>
        </div>

        {/* Big Room Code Display */}
        <div
          className="py-5 px-4 rounded-2xl border-2 glow-yellow"
          style={{
            background: "var(--surface-input)",
            borderColor: "var(--accent-border)",
          }}
        >
          <div
            className="text-xs font-bold mb-1"
            style={{ color: "var(--text-muted)" }}
          >
            رقم الضيف (كود الغرفة)
          </div>
          <div
            dir="ltr"
            className="text-5xl sm:text-6xl font-black tracking-[0.28em] text-glow-yellow tabular-nums select-all"
            style={{ color: "var(--accent)" }}
          >
            {roomCode}
          </div>
        </div>

        {/* Share Action Buttons */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={handleShareLink}
            className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
            style={{
              background: "var(--p2)",
              color: "var(--p2-on)",
            }}
          >
            {copied === "link" ? (
              <>
                <Check className="w-5 h-5" />
                تم نسخ رابط الدعوة!
              </>
            ) : (
              <>
                <Share2 className="w-5 h-5" />
                مشاركة / نسخ رابط الغرفة
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleWhatsApp}
              className="py-3 px-3 rounded-xl border font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
              style={{
                background: "var(--surface-input)",
                borderColor: "var(--p2-border)",
                color: "var(--p2)",
              }}
            >
              <MessageCircle className="w-4 h-4" />
              إرسال واتساب
            </button>

            <button
              type="button"
              onClick={handleCopyCode}
              className="py-3 px-3 rounded-xl border font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
              style={{
                background: "var(--surface-input)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }}
            >
              {copied === "code" ? (
                <>
                  <Check className="w-4 h-4" />
                  تم نسخ الرقم
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  نسخ الرقم فقط
                </>
              )}
            </button>
          </div>
        </div>

        {/* Animated waiting dots */}
        <div
          className="pt-2 flex items-center justify-center gap-2 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          <span
            className="w-2 h-2 rounded-full animate-bounce [animation-delay:-0.3s]"
            style={{ background: "var(--p1)" }}
          />
          <span
            className="w-2 h-2 rounded-full animate-bounce [animation-delay:-0.15s]"
            style={{ background: "var(--p2)" }}
          />
          <span
            className="w-2 h-2 rounded-full animate-bounce"
            style={{ background: "var(--accent)" }}
          />
          <span className="mr-1">الاتصال اللحظي مفعّل...</span>
        </div>
      </div>
    </div>
  );
}
