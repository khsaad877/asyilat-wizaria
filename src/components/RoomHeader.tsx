"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  Crown,
  HeartHandshake,
  Pause,
  Phone,
  Play,
  RotateCcw,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Users,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import AppLogoMark from "@/components/AppLogoMark";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { hostResetScores, type PlayerEntry } from "@/lib/gameService";
import { resolveRoomMode } from "@/lib/modeData";
import {
  playNeonClick,
  triggerHaptic,
  useSoundMute,
} from "@/lib/soundEffects";
import { getMaxPlayersForMode, getModeMeta } from "@/lib/themes";
import type { CallType, PlayerId, RoomDoc } from "@/lib/types";

interface RoomHeaderProps {
  roomCode: string;
  room: RoomDoc;
  myRole: PlayerId;
  playerList: PlayerEntry[];
  pauseBusy: boolean;
  callActive: boolean;
  onTogglePause: () => void;
  onStartCall: (type: CallType) => void;
}

export default function RoomHeader({
  roomCode,
  room,
  myRole,
  playerList,
  pauseBusy,
  callActive,
  onTogglePause,
  onStartCall,
}: RoomHeaderProps) {
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resettingScores, setResettingScores] = useState(false);
  const [muted, toggleMute] = useSoundMute();

  const roomMode = resolveRoomMode(room.roomMode);
  const modeMeta = getModeMeta(roomMode);
  const maxPlayers = room.maxPlayers ?? getMaxPlayersForMode(roomMode);
  const isHost = myRole === "p1";
  const displayCode = room.guestCode || roomCode;
  const isActiveRoom = room.status === "active";
  const isPaused = Boolean(room.isPaused);

  const p1 = playerList.find((p) => p.id === "p1")?.doc ?? null;
  const p2 = playerList.find((p) => p.id === "p2")?.doc ?? null;
  const hostName = p1?.name || room.hostName || "المضيف";
  const guestName = p2?.name || "بانتظار الضيف...";

  // Check ALL other players for Away status
  const awayOthers = useMemo(
    () =>
      isActiveRoom
        ? playerList.filter(
            (p) => p.id !== myRole && p.doc.presence === "away"
          )
        : [],
    [isActiveRoom, myRole, playerList]
  );

  // Ranked leaderboard when 3+ players are in the room
  const rankedPlayers = useMemo(() => {
    return [...playerList]
      .map((entry) => ({
        ...entry,
        score: room.scores?.[entry.id] ?? 0,
      }))
      .sort((a, b) => b.score - a.score);
  }, [playerList, room.scores]);

  const topScore = rankedPlayers[0]?.score ?? 0;

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => setFeedbackMsg(null), 2000);
  };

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

  const handleShareOrCopyLink = async () => {
    playNeonClick();
    triggerHaptic("tap");
    const shareUrl = getRoomShareUrl();
    const shareData = {
      title: `أسئلة وزارية — ${modeMeta.title} ${modeMeta.emoji}`,
      text: `تعال نلعب "أسئلة وزارية" (${modeMeta.title})! رقم الغرفة: ${displayCode}`,
      url: shareUrl,
    };

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share(shareData);
        showToast("✓ تمت مشاركة رابط الغرفة!");
        return;
      } catch (err) {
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
    <header
      className="sticky top-0 z-30 w-full backdrop-blur-xl border-b"
      style={{
        background: "var(--surface-header)",
        borderColor: "var(--p2-border)",
      }}
    >
      <div className="max-w-lg mx-auto px-3.5 py-2.5 space-y-2">
        {/* Top Row: Mini Logo + Role Badge + Room Code + Utility Actions */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <AppLogoMark className="w-8 h-8 shrink-0" />

            <span
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-extrabold border shrink-0"
              style={
                isHost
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
              {isHost ? (
                <Shield className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {isHost ? "مضيف" : "ضيف"}
            </span>

            {/* Room Code Pill + Copy */}
            <div
              className="flex items-center gap-1 px-2 py-1 rounded-lg border"
              style={{
                background: "var(--surface-card)",
                borderColor: "var(--accent-border)",
              }}
            >
              <span
                dir="ltr"
                className="text-xs sm:text-sm font-black tracking-[0.14em] text-glow-yellow tabular-nums"
                style={{ color: "var(--accent)" }}
              >
                {displayCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                title="نسخ رقم الغرفة"
                className="p-0.5 rounded-md hover:opacity-80 active:scale-90 transition cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Voice & Video Call Buttons + Pause Button */}
            {isActiveRoom && (
              <>
                <button
                  type="button"
                  disabled={callActive}
                  onClick={() => {
                    playNeonClick();
                    onStartCall("audio");
                  }}
                  title="مكالمة صوتية"
                  aria-label="مكالمة صوتية"
                  className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer disabled:opacity-45"
                  style={{
                    background: "var(--p2-soft)",
                    borderColor: "var(--p2-border)",
                    color: "var(--p2)",
                  }}
                >
                  <Phone className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={callActive}
                  onClick={() => {
                    playNeonClick();
                    onStartCall("video");
                  }}
                  title="مكالمة فيديو"
                  aria-label="مكالمة فيديو"
                  className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer disabled:opacity-45"
                  style={{
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1-border)",
                    color: "var(--p1)",
                  }}
                >
                  <Video className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={pauseBusy}
                  onClick={onTogglePause}
                  title={isPaused ? "استئناف اللعب" : "إيقاف اللعب مؤقتاً"}
                  aria-label={isPaused ? "استئناف اللعب" : "إيقاف اللعب مؤقتاً"}
                  className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer"
                  style={
                    isPaused
                      ? {
                          background: "var(--accent)",
                          borderColor: "var(--accent)",
                          color: "var(--accent-on)",
                        }
                      : {
                          background: "var(--accent-soft)",
                          borderColor: "var(--accent-border)",
                          color: "var(--accent)",
                        }
                  }
                >
                  {isPaused ? (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}

            {/* Share Link Button */}
            <button
              type="button"
              onClick={handleShareOrCopyLink}
              title="نسخ أو مشاركة رابط الغرفة المباشر"
              aria-label="مشاركة رابط الغرفة"
              className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer"
              style={{
                background: "var(--surface-card)",
                borderColor: "var(--p2-border)",
                color: "var(--p2)",
              }}
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>

            {/* Theme Switcher */}
            <ThemeSwitcher mode={roomMode} compact />

            {/* Mute Toggle */}
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية"}
              aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"}
              className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer"
              style={
                muted
                  ? {
                      background: "var(--p1-soft)",
                      borderColor: "var(--p1-border)",
                      color: "var(--p1)",
                    }
                  : {
                      background: "var(--surface-card)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }
              }
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Live Presence Away Indicator Banner (works for 2 to 8 players) */}
        {awayOthers.length > 0 && (
          <div
            role="status"
            className="rounded-xl px-3 py-1.5 border text-xs font-extrabold flex items-center justify-center gap-1.5 animate-pulse"
            style={{
              background: "var(--accent-soft)",
              borderColor: "var(--accent-border)",
              color: "var(--accent)",
            }}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {awayOthers.length === 1
                ? `${awayOthers[0].doc.name} خارج التطبيق الآن ⏳`
                : `خارج التطبيق الآن: ${awayOthers.map((p) => p.doc.name).join("، ")} ⏳`}
            </span>
          </div>
        )}

        {/* Feedback Toast Pill */}
        {feedbackMsg && (
          <div
            className="text-center text-[11px] font-extrabold border rounded-lg py-1 px-2 flex items-center justify-center gap-1"
            style={{
              background: "var(--accent-soft)",
              borderColor: "var(--accent-border)",
              color: "var(--accent)",
            }}
          >
            <Check className="w-3.5 h-3.5" />
            {feedbackMsg}
          </div>
        )}

        {/* Cumulative Scoreboard / Ranked Leaderboard Strip */}
        <div
          className="rounded-2xl border p-2 space-y-2"
          style={{
            background: "var(--surface-card)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center justify-between px-1 gap-2">
            <div
              className="inline-flex items-center gap-1.5 text-[10px] font-extrabold min-w-0"
              style={{ color: "var(--text-muted)" }}
            >
              <Trophy
                className="w-3 h-3 shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span>
                {playerList.length > 2 ? "ترتيب اللاعبين" : "لوحة النقاط"}
              </span>
              <span>•</span>
              <span className="truncate" style={{ color: "var(--text-primary)" }}>
                {modeMeta.emoji} {modeMeta.shortTitle}
              </span>
              {maxPlayers > 2 && (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border tabular-nums shrink-0"
                  style={{
                    background: "var(--p2-soft)",
                    borderColor: "var(--p2-border)",
                    color: "var(--p2)",
                  }}
                >
                  <Users className="w-2.5 h-2.5" />
                  {playerList.length}/{maxPlayers}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {playerList.length > 2 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold tabular-nums"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                >
                  <HeartHandshake className="w-3 h-3" />
                  توافق {room.scores?.matchCount ?? 0}
                </span>
              )}

              {isHost && (
                <button
                  type="button"
                  disabled={resettingScores}
                  onClick={handleResetScores}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition cursor-pointer ${
                    confirmReset ? "animate-pulse" : ""
                  }`}
                  style={
                    confirmReset
                      ? {
                          background: "var(--p1)",
                          borderColor: "var(--p1)",
                          color: "var(--p1-on)",
                        }
                      : {
                          background: "var(--surface-input)",
                          borderColor: "var(--p1-border)",
                          color: "var(--p1)",
                        }
                  }
                >
                  <RotateCcw className="w-3 h-3" />
                  {confirmReset ? "تأكيد" : "تصفير"}
                </button>
              )}
            </div>
          </div>

          {playerList.length <= 2 ? (
            <div className="grid grid-cols-3 gap-2">
              {/* Host Cumulative Score */}
              <div
                className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border"
                style={{
                  background: "var(--surface-input)",
                  borderColor: "var(--p1-border)",
                }}
              >
                <div className="min-w-0">
                  <div
                    className="flex items-center gap-1 text-[10px] font-bold truncate"
                    style={{ color: "var(--p1)" }}
                  >
                    <span
                      title={p1?.presence === "away" ? "خارج التطبيق" : "متصل"}
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        p1?.presence === "away"
                          ? "bg-amber-400"
                          : "bg-emerald-400"
                      }`}
                    />
                    P1 • المضيف
                  </div>
                  <div
                    className="text-xs font-extrabold truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {hostName}
                  </div>
                </div>
                <span
                  className="text-xl font-black text-glow-pink tabular-nums mr-1"
                  style={{ color: "var(--p1)" }}
                >
                  {room.scores?.p1 ?? 0}
                </span>
              </div>

              {/* Match / Compatibility Counter */}
              <div
                className="flex flex-col items-center justify-center px-2 py-1.5 rounded-xl border"
                style={{
                  background: "var(--surface-input)",
                  borderColor: "var(--accent-border)",
                }}
              >
                <div
                  className="flex items-center gap-1 text-[10px] font-bold"
                  style={{ color: "var(--accent)" }}
                >
                  <HeartHandshake className="w-3 h-3" />
                  التوافق
                </div>
                <span
                  className="text-xl font-black text-glow-yellow tabular-nums leading-tight"
                  style={{ color: "var(--accent)" }}
                >
                  {room.scores?.matchCount ?? 0}
                </span>
              </div>

              {/* Guest Cumulative Score */}
              <div
                className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border"
                style={{
                  background: "var(--surface-input)",
                  borderColor: "var(--p2-border)",
                }}
              >
                <div className="min-w-0">
                  <div
                    className="flex items-center gap-1 text-[10px] font-bold truncate"
                    style={{ color: "var(--p2)" }}
                  >
                    {p2 && (
                      <span
                        title={
                          p2.presence === "away" ? "خارج التطبيق" : "متصل"
                        }
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          p2.presence === "away"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                      />
                    )}
                    P2 • الضيف
                  </div>
                  <div
                    className={`text-xs font-extrabold truncate ${
                      p2 ? "" : "italic"
                    }`}
                    style={{
                      color: p2 ? "var(--text-primary)" : "var(--text-muted)",
                    }}
                  >
                    {guestName}
                  </div>
                </div>
                <span
                  className="text-xl font-black text-glow-cyan tabular-nums mr-1"
                  style={{ color: "var(--p2)" }}
                >
                  {room.scores?.p2 ?? 0}
                </span>
              </div>
            </div>
          ) : (
            /* Multiplayer Ranked Strip (3 to 8 Players) */
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              style={{ scrollbarWidth: "none" }}
            >
              {rankedPlayers.map((entry, idx) => {
                const isLeader = topScore > 0 && entry.score === topScore;
                const isMe = entry.id === myRole;
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border shrink-0"
                    style={{
                      background: isMe
                        ? "var(--p1-soft)"
                        : "var(--surface-input)",
                      borderColor: isLeader
                        ? "var(--accent)"
                        : isMe
                        ? "var(--p1-border)"
                        : "var(--border-subtle)",
                    }}
                  >
                    <div className="flex items-center gap-1">
                      {isLeader ? (
                        <Crown
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                      ) : (
                        <span
                          className="text-[10px] font-black tabular-nums"
                          style={{ color: "var(--text-muted)" }}
                        >
                          #{idx + 1}
                        </span>
                      )}
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          entry.doc.presence === "away"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                      />
                      <span
                        className="text-xs font-extrabold max-w-[76px] truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {entry.doc.name}
                      </span>
                    </div>
                    <span
                      className="text-sm font-black tabular-nums"
                      style={{
                        color:
                          entry.id === "p1" ? "var(--p1)" : "var(--p2)",
                      }}
                    >
                      {entry.score}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
