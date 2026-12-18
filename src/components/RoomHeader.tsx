"use client";

import React, { useState } from "react";
import { Check, Copy, HeartHandshake, Link2, MessageCircle, Shield, Sparkles } from "lucide-react";
import type { PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface RoomHeaderProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}

export default function RoomHeader({
  roomCode,
  room,
  myRole,
  players,
}: RoomHeaderProps) {
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);

  const isHost = myRole === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "بانتظار الضيف...";

  const getRoomShareUrl = () => {
    if (typeof window === "undefined") return `/room/${roomCode}`;
    return `${window.location.origin}/room/${roomCode}`;
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedType("code");
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getRoomShareUrl());
      setCopiedType("link");
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleWhatsAppShare = () => {
    const shareUrl = getRoomShareUrl();
    const text = `⚡ تعال نلعب "أسئلة وزارية" مع بعض!\n🔑 رقم الضيف (كود الغرفة): ${roomCode}\n🔗 رابط الدخول المباشر:\n${shareUrl}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <header className="sticky top-0 z-30 w-full backdrop-blur-xl bg-[#06060E]/85 border-b border-[#00F0FF]/20">
      <div className="max-w-lg mx-auto px-3.5 py-3 space-y-2.5">
        {/* Top Row: Role Badge + Room Code + Share Buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold border shrink-0 ${
                isHost
                  ? "bg-[#FF007F]/15 border-[#FF007F]/60 text-[#FF007F] shadow-[0_0_12px_rgba(255,0,127,0.28)]"
                  : "bg-[#00F0FF]/15 border-[#00F0FF]/60 text-[#00F0FF] shadow-[0_0_12px_rgba(0,240,255,0.28)]"
              }`}
            >
              {isHost ? (
                <Shield className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {isHost ? "مضيف (P1)" : "ضيف (P2)"}
            </span>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E0E1F] border border-[#FCEE0A]/40">
              <span className="text-[10px] font-bold text-[#98A2C3]">
                كود الغرفة
              </span>
              <span
                dir="ltr"
                className="text-sm font-black tracking-[0.2em] text-[#FCEE0A] text-glow-yellow tabular-nums"
              >
                {room.guestCode || roomCode}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyCode}
              title="نسخ رقم الغرفة"
              className="p-2 rounded-lg bg-[#0E0E1F] border border-[#FCEE0A]/30 text-[#FCEE0A] hover:bg-[#FCEE0A]/15 active:scale-95 transition"
            >
              {copiedType === "code" ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              title="نسخ رابط الغرفة"
              className="p-2 rounded-lg bg-[#0E0E1F] border border-[#00F0FF]/35 text-[#00F0FF] hover:bg-[#00F0FF]/15 active:scale-95 transition"
            >
              {copiedType === "link" ? (
                <Check className="w-4 h-4" />
              ) : (
                <Link2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              title="مشاركة عبر واتساب"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/25 active:scale-95 transition text-xs font-bold"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="hidden xs:inline">واتساب</span>
            </button>
          </div>
        </div>

        {/* Copied feedback pill */}
        {copiedType && (
          <div className="text-center text-[11px] font-bold text-[#FCEE0A] animate-pulse">
            {copiedType === "code"
              ? "✓ تم نسخ رقم الغرفة!"
              : "✓ تم نسخ رابط الدعوة المباشر!"}
          </div>
        )}

        {/* Scoreboard Row */}
        <div className="grid grid-cols-3 gap-2">
          {/* Host Score */}
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#0E0E1F]/90 border border-[#FF007F]/35">
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-[#FF007F]/90 truncate">
                المضيف
              </div>
              <div className="text-xs font-extrabold text-white truncate">
                {hostName}
              </div>
            </div>
            <span className="text-lg font-black text-[#FF007F] text-glow-pink tabular-nums mr-1">
              {room.scores?.p1 ?? 0}
            </span>
          </div>

          {/* Match / Compatibility Counter */}
          <div className="flex flex-col items-center justify-center px-2 py-1.5 rounded-xl bg-[#0E0E1F]/90 border border-[#FCEE0A]/40">
            <div className="flex items-center gap-1 text-[10px] font-bold text-[#FCEE0A]">
              <HeartHandshake className="w-3 h-3" />
              التوافق
            </div>
            <span className="text-lg font-black text-[#FCEE0A] text-glow-yellow tabular-nums leading-tight">
              {room.scores?.matchCount ?? 0}
            </span>
          </div>

          {/* Guest Score */}
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#0E0E1F]/90 border border-[#00F0FF]/35">
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-[#00F0FF]/90 truncate">
                الضيف
              </div>
              <div
                className={`text-xs font-extrabold truncate ${
                  players.p2 ? "text-white" : "text-[#98A2C3] italic"
                }`}
              >
                {guestName}
              </div>
            </div>
            <span className="text-lg font-black text-[#00F0FF] text-glow-cyan tabular-nums mr-1">
              {room.scores?.p2 ?? 0}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
