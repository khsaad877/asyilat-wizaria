"use client";

import React, { useState } from "react";
import { Check, Copy, Link2, MessageCircle, Radio } from "lucide-react";

interface WaitingLobbyProps {
  roomCode: string;
  hostName: string;
}

export default function WaitingLobby({
  roomCode,
  hostName,
}: WaitingLobbyProps) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  const getShareUrl = () => {
    if (typeof window === "undefined") return `/room/${roomCode}`;
    return `${window.location.origin}/room/${roomCode}`;
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied("code");
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      setCopied("link");
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleWhatsApp = () => {
    const shareUrl = getShareUrl();
    const message = `⚡ أهلاً! فتحت لنا غرفة في لعبة "أسئلة وزارية"\n🔑 رقم الضيف: ${roomCode}\n🔗 ادخل مباشرة من هنا:\n${shareUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <div className="w-full max-w-lg mx-auto px-4 py-6">
      <div className="cyber-card-pink rounded-3xl p-6 text-center space-y-6 relative overflow-hidden">
        {/* Top live status */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FF007F]/15 border border-[#FF007F]/45 text-[#FF007F] text-xs font-extrabold">
          <Radio className="w-4 h-4 animate-pulse" />
          الغرفة جاهزة • بانتظار دخول الضيف
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-black text-white">
            حياك الله يا {hostName} 👋
          </h2>
          <p className="text-sm text-[#98A2C3] leading-relaxed">
            أرسل <span className="text-[#FCEE0A] font-bold">رقم الضيف</span> أو
            الرابط المباشر لشريكك في الواتساب، وبمجرد دخوله ستنفتح قائمة الألعاب
            فوراً!
          </p>
        </div>

        {/* Big Cyber Yellow Room Code Display */}
        <div className="py-5 px-4 rounded-2xl bg-[#06060E]/90 border-2 border-[#FCEE0A]/60 shadow-[0_0_30px_rgba(252,238,10,0.16)]">
          <div className="text-xs font-bold text-[#98A2C3] mb-1">
            رقم الضيف (كود الغرفة)
          </div>
          <div
            dir="ltr"
            className="text-5xl sm:text-6xl font-black tracking-[0.28em] text-[#FCEE0A] text-glow-yellow tabular-nums select-all"
          >
            {roomCode}
          </div>
        </div>

        {/* Share Action Buttons */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={handleWhatsApp}
            className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
          >
            <MessageCircle className="w-5 h-5" />
            إرسال الدعوة عبر واتساب
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyCode}
              className="py-3 px-3 rounded-xl bg-[#0E0E1F] border border-[#FCEE0A]/45 text-[#FCEE0A] font-bold text-sm flex items-center justify-center gap-1.5 hover:bg-[#FCEE0A]/10 active:scale-95 transition cursor-pointer"
            >
              {copied === "code" ? (
                <>
                  <Check className="w-4 h-4" />
                  تم نسخ الرقم
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  نسخ الرقم
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="py-3 px-3 rounded-xl bg-[#0E0E1F] border border-[#00F0FF]/45 text-[#00F0FF] font-bold text-sm flex items-center justify-center gap-1.5 hover:bg-[#00F0FF]/10 active:scale-95 transition cursor-pointer"
            >
              {copied === "link" ? (
                <>
                  <Check className="w-4 h-4" />
                  تم نسخ الرابط
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4" />
                  نسخ الرابط
                </>
              )}
            </button>
          </div>
        </div>

        {/* Animated waiting dots */}
        <div className="pt-2 flex items-center justify-center gap-2 text-xs text-[#98A2C3]">
          <span className="w-2 h-2 rounded-full bg-[#FF007F] animate-bounce [animation-delay:-0.3s]" />
          <span className="w-2 h-2 rounded-full bg-[#00F0FF] animate-bounce [animation-delay:-0.15s]" />
          <span className="w-2 h-2 rounded-full bg-[#FCEE0A] animate-bounce" />
          <span className="mr-1">الاتصال اللحظي مفعّل...</span>
        </div>
      </div>
    </div>
  );
}
