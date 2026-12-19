"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  HeartHandshake,
  RotateCcw,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { hostResetScores } from "@/lib/gameService";
import {
  playNeonClick,
  triggerHaptic,
  useSoundMute,
} from "@/lib/soundEffects";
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
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resettingScores, setResettingScores] = useState(false);
  const [muted, toggleMute] = useSoundMute();

  const isHost = myRole === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "بانتظار الضيف...";
  const displayCode = room.guestCode || roomCode;

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => setFeedbackMsg(null), 2000);
  };

  // Direct link with ?room=CODE that auto-fills the Guest room code on Home
  const getRoomShareUrl = () => {
    if (typeof window === "undefined") return `/?room=${displayCode}`;
    return `${window.location.origin}/?room=${displayCode}`;
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const input = document.createElement("textarea");
        input.value = text;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.focus();
        input.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(input);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const handleCopyCode = async () => {
    playNeonClick();
    triggerHaptic("tap");
    const ok = await copyTextSafely(displayCode);
    if (ok) showToast("✓ تم نسخ رقم الغرفة!");
  };

  // Feature 5: One-tap Share Link using navigator.share with clipboard fallback
  const handleShareOrCopyLink = async () => {
    playNeonClick();
    triggerHaptic("tap");
    const shareUrl = getRoomShareUrl();
    const shareData = {
      title: "أسئلة وزارية ⚡",
      text: `تعال نلعب "أسئلة وزارية"! رقم الغرفة: ${displayCode}`,
      url: shareUrl,
    };

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        showToast("✓ تمت مشاركة رابط الغرفة!");
        return;
      } catch (err) {
        // If user cancelled native share sheet, don't overwrite clipboard silently
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
      }
    }

    const ok = await copyTextSafely(shareUrl);
    if (ok) showToast("✓ تم نسخ رابط الدعوة المباشر!");
  };

  const handleResetScores = async () => {
    if (!isHost || resettingScores) return;
    if (!confirmReset) {
      playNeonClick();
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }

    playNeonClick();
    triggerHaptic("tap");
    setResettingScores(true);
    try {
      await hostResetScores(roomCode);
      setConfirmReset(false);
      showToast("✓ تم تصفير النقاط بنجاح");
    } finally {
      setResettingScores(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 w-full backdrop-blur-xl bg-[#06060E]/90 border-b border-[#00F0FF]/25">
      <div className="max-w-lg mx-auto px-3.5 py-2.5 space-y-2.5">
        {/* Top Row: Role Badge + 4-Digit Room Code + Share/Copy + Sound Mute */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-extrabold border shrink-0 ${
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
              {isHost ? "مضيف" : "ضيف"}
            </span>

            {/* Room Code Pill + Quick Copy/Share right next to it */}
            <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0E0E1F] border border-[#FCEE0A]/45">
              <span className="text-[10px] font-bold text-[#98A2C3] hidden sm:inline">
                الغرفة
              </span>
              <span
                dir="ltr"
                className="text-sm font-black tracking-[0.18em] text-[#FCEE0A] text-glow-yellow tabular-nums"
              >
                {displayCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                title="نسخ رقم الغرفة"
                className="p-1 rounded-md text-[#FCEE0A]/80 hover:text-[#FCEE0A] hover:bg-[#FCEE0A]/15 active:scale-90 transition cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* One-tap Share / Copy Link (?room=CODE) */}
            <button
              type="button"
              onClick={handleShareOrCopyLink}
              title="نسخ أو مشاركة رابط الغرفة المباشر"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/55 text-[#00F0FF] hover:bg-[#00F0FF]/25 active:scale-95 transition text-xs font-extrabold cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>مشاركة</span>
            </button>

            {/* Mute / Unmute Sound Toggle */}
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية"}
              aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"}
              className={`p-1.5 rounded-lg border active:scale-95 transition cursor-pointer ${
                muted
                  ? "bg-[#FF007F]/15 border-[#FF007F]/50 text-[#FF007F]"
                  : "bg-[#0E0E1F] border-white/15 text-[#F5F7FF] hover:border-[#00F0FF]/50 hover:text-[#00F0FF]"
              }`}
            >
              {muted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Feedback Toast Pill */}
        {feedbackMsg && (
          <div className="text-center text-[11px] font-extrabold text-[#FCEE0A] bg-[#FCEE0A]/10 border border-[#FCEE0A]/35 rounded-lg py-1 px-2 flex items-center justify-center gap-1">
            <Check className="w-3.5 h-3.5" />
            {feedbackMsg}
          </div>
        )}

        {/* Cumulative Scoreboard Strip */}
        <div className="rounded-2xl bg-[#0E0E1F]/90 border border-white/10 p-2 space-y-2">
          <div className="flex items-center justify-between px-1">
            <div className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#98A2C3]">
              <Trophy className="w-3 h-3 text-[#FCEE0A]" />
              لوحة النقاط التراكمية
            </div>

            {/* Host-Only Reset Scores Button */}
            {isHost && (
              <button
                type="button"
                disabled={resettingScores}
                onClick={handleResetScores}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition cursor-pointer ${
                  confirmReset
                    ? "bg-[#FF007F] border-[#FF007F] text-white animate-pulse"
                    : "bg-[#06060E]/80 border-[#FF007F]/35 text-[#FF007F] hover:bg-[#FF007F]/15"
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                {confirmReset ? "اضغط للتأكيد" : "تصفير النقاط"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {/* Host Cumulative Score */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#06060E]/85 border border-[#FF007F]/40">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-[#FF007F]/90 truncate">
                  P1 • المضيف
                </div>
                <div className="text-xs font-extrabold text-white truncate">
                  {hostName}
                </div>
              </div>
              <span className="text-xl font-black text-[#FF007F] text-glow-pink tabular-nums mr-1">
                {room.scores?.p1 ?? 0}
              </span>
            </div>

            {/* Match / Compatibility Counter */}
            <div className="flex flex-col items-center justify-center px-2 py-1.5 rounded-xl bg-[#06060E]/85 border border-[#FCEE0A]/45">
              <div className="flex items-center gap-1 text-[10px] font-bold text-[#FCEE0A]">
                <HeartHandshake className="w-3 h-3" />
                التوافق
              </div>
              <span className="text-xl font-black text-[#FCEE0A] text-glow-yellow tabular-nums leading-tight">
                {room.scores?.matchCount ?? 0}
              </span>
            </div>

            {/* Guest Cumulative Score */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#06060E]/85 border border-[#00F0FF]/40">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-[#00F0FF]/90 truncate">
                  P2 • الضيف
                </div>
                <div
                  className={`text-xs font-extrabold truncate ${
                    players.p2 ? "text-white" : "text-[#98A2C3] italic"
                  }`}
                >
                  {guestName}
                </div>
              </div>
              <span className="text-xl font-black text-[#00F0FF] text-glow-cyan tabular-nums mr-1">
                {room.scores?.p2 ?? 0}
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
