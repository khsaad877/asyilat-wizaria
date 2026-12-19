"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Link2,
  Shield,
  Sparkles,
  UserRound,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import CyberLogo from "@/components/CyberLogo";
import GirlsBackdrop from "@/components/GirlsBackdrop";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  createRoomAsHost,
  getRoomModePreview,
  joinRoomAsGuest,
  normalizeRoomCode,
} from "@/lib/gameService";
import { loadRoomSession, saveRoomSession } from "@/lib/session";
import {
  playNeonClick,
  triggerHaptic,
  useSoundMute,
} from "@/lib/soundEffects";
import { getModeMeta, MODES_LIST, useModeTheme } from "@/lib/themes";
import type { RoomMode } from "@/lib/types";

type ActiveTab = "host" | "guest";

function RoomQueryReader({
  onRoomParam,
}: {
  onRoomParam: (code: string) => void;
}) {
  const searchParams = useSearchParams();

  useEffect(() => {
    const raw = searchParams.get("room");
    if (!raw) return;
    const clean = normalizeRoomCode(raw);
    if (clean.length === 4) {
      onRoomParam(clean);
    }
  }, [searchParams, onRoomParam]);

  return null;
}

export default function HomePage() {
  const router = useRouter();
  const [selectedMode, setSelectedMode] = useState<RoomMode>("couples");
  const [activeTab, setActiveTab] = useState<ActiveTab>("host");

  const [hostName, setHostName] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestCode, setGuestCode] = useState("");
  const [autoFilledFromLink, setAutoFilledFromLink] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [muted, toggleMute] = useSoundMute();
  const firebaseReady = isFirebaseConfigured();

  // Keep <html data-theme> synced with the selected mode's active theme
  useModeTheme(selectedMode);
  const activeModeMeta = getModeMeta(selectedMode);

  const handleRoomParam = useCallback((code: string) => {
    setGuestCode(code);
    setActiveTab("guest");
    setAutoFilledFromLink(true);
    setErrorMsg(null);
  }, []);

  // Automatically detect room's mode & theme when Guest has a 4-digit room code
  useEffect(() => {
    if (!firebaseReady || activeTab !== "guest" || guestCode.length !== 4) {
      return;
    }
    let cancelled = false;
    void getRoomModePreview(guestCode).then((detectedMode) => {
      if (!cancelled && detectedMode) {
        setSelectedMode(detectedMode);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [firebaseReady, activeTab, guestCode]);

  const handleSelectMode = (mode: RoomMode) => {
    playNeonClick();
    triggerHaptic("tap");
    setSelectedMode(mode);
    setErrorMsg(null);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    playNeonClick();
    triggerHaptic("tap");

    if (!firebaseReady) {
      setErrorMsg(
        "لم يتم ضبط إعدادات Firebase بعد. أضف مفاتيح مشروعك داخل ملف .env.local أولاً."
      );
      return;
    }

    const cleanName = hostName.trim();
    if (!cleanName) {
      setErrorMsg("يرجى إدخال اسمك كمضيف أولاً");
      return;
    }

    setLoading(true);
    try {
      const { roomCode } = await createRoomAsHost(cleanName, selectedMode);
      saveRoomSession(roomCode, "p1", cleanName);
      router.push(`/room/${roomCode}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "حدث خطأ غير متوقع أثناء إنشاء الغرفة"
      );
      setLoading(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    playNeonClick();
    triggerHaptic("tap");

    if (!firebaseReady) {
      setErrorMsg(
        "لم يتم ضبط إعدادات Firebase بعد. أضف مفاتيح مشروعك داخل ملف .env.local أولاً."
      );
      return;
    }

    const cleanCode = normalizeRoomCode(guestCode);
    const cleanName = guestName.trim();

    if (cleanCode.length !== 4) {
      setErrorMsg("رقم الغرفة غير صحيح أو غير موجود");
      return;
    }

    if (!cleanName) {
      setErrorMsg("يرجى إدخال اسمك قبل الانضمام");
      return;
    }

    setLoading(true);
    try {
      const savedSession = loadRoomSession(cleanCode);
      const joined = await joinRoomAsGuest(cleanCode, cleanName, savedSession);
      saveRoomSession(joined.roomCode, joined.role, joined.name);
      router.push(`/room/${joined.roomCode}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر الدخول إلى الغرفة حالياً"
      );
      setLoading(false);
    }
  };

  return (
    <>
      <GirlsBackdrop mode={selectedMode} />
      <main className="relative z-10 flex-1 w-full max-w-md mx-auto px-4 py-5 sm:py-8 flex flex-col justify-between gap-6">
      {/* Reads ?room=CODE safely inside Suspense for Next.js 16 */}
      <Suspense fallback={null}>
        <RoomQueryReader onRoomParam={handleRoomParam} />
      </Suspense>

      <div className="space-y-5">
        {/* Top Utility Strip: Theme Switcher + Mute */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleMute}
            title={muted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية"}
            className="p-2 rounded-xl border active:scale-95 transition cursor-pointer"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--border-subtle)",
              color: muted ? "var(--p1)" : "var(--text-primary)",
            }}
          >
            {muted ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          <ThemeSwitcher mode={selectedMode} />
        </div>

        {/* Hero Logo (adapts to selected Mode & Theme) */}
        <CyberLogo size="lg" showSubtitle mode={selectedMode} />

        {/* Firebase missing config reminder */}
        {!firebaseReady && (
          <div
            className="rounded-2xl p-3.5 border text-xs leading-relaxed flex items-start gap-2.5"
            style={{
              background: "var(--accent-soft)",
              borderColor: "var(--accent-border)",
              color: "var(--accent)",
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong className="font-extrabold">تنبيه الإعداد:</strong> متغيرات{" "}
              <code className="px-1 py-0.5 rounded bg-black/20 font-mono">
                .env.local
              </code>{" "}
              الخاصة بـ Firebase غير مضافة بعد.
            </div>
          </div>
        )}

        {/* 1. Mode Selector (4 Sections: Couples / Guys / Girls / Kids) */}
        <section aria-label="اختيار القسم" className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span
              className="text-xs font-extrabold"
              style={{ color: "var(--text-muted)" }}
            >
              اختر القسم أولاً
            </span>
            <span
              className="text-[11px] font-bold"
              style={{ color: "var(--p1)" }}
            >
              {activeModeMeta.emoji} {activeModeMeta.title} •{" "}
              {activeModeMeta.maxPlayers > 2
                ? `حتى ${activeModeMeta.maxPlayers} لاعبين`
                : "لاعبان"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {MODES_LIST.map((mode) => {
              const isSelected = selectedMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => handleSelectMode(mode.id)}
                  className={`relative rounded-2xl p-3 text-center transition-all duration-200 border cursor-pointer flex flex-col items-center gap-1 ${
                    isSelected
                      ? "scale-[1.02] glow-pink"
                      : "opacity-85 hover:opacity-100 active:scale-95"
                  }`}
                  style={{
                    background: isSelected
                      ? "var(--p1-soft)"
                      : "var(--surface-card)",
                    borderColor: isSelected
                      ? "var(--p1)"
                      : "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  {isSelected && (
                    <CheckCircle2
                      className="w-3.5 h-3.5 absolute top-2 left-2"
                      style={{ color: "var(--p1)" }}
                    />
                  )}
                  <span className="text-2xl leading-none">{mode.emoji}</span>
                  <span className="text-xs font-black leading-tight">
                    {mode.title}
                  </span>
                  <span
                    className="text-[10px] font-bold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {mode.maxPlayers > 2
                      ? `جماعي (2-${mode.maxPlayers})`
                      : "ثنائي (2)"}
                  </span>
                  <span
                    className="w-10 h-1 rounded-full mt-0.5"
                    style={{ background: mode.previewGradient }}
                  />
                </button>
              );
            })}
          </div>
        </section>

        {/* Role Selector Tabs (Host / Guest) */}
        <div className="cyber-card rounded-3xl p-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              playNeonClick();
              setActiveTab("host");
              setErrorMsg(null);
            }}
            className={`py-3 px-3 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === "host" ? "glow-pink" : ""
            }`}
            style={
              activeTab === "host"
                ? {
                    background: "var(--p1)",
                    color: "var(--p1-on)",
                  }
                : {
                    color: "var(--text-muted)",
                  }
            }
          >
            <Shield className="w-4 h-4" />
            دخول كمضيف
          </button>

          <button
            type="button"
            onClick={() => {
              playNeonClick();
              setActiveTab("guest");
              setErrorMsg(null);
            }}
            className={`py-3 px-3 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === "guest" ? "glow-cyan" : ""
            }`}
            style={
              activeTab === "guest"
                ? {
                    background: "var(--p2)",
                    color: "var(--p2-on)",
                  }
                : {
                    color: "var(--text-muted)",
                  }
            }
          >
            <Sparkles className="w-4 h-4" />
            دخول كضيف
          </button>
        </div>

        {/* Active Entry Card */}
        {activeTab === "host" ? (
          <form
            onSubmit={handleCreateRoom}
            className="cyber-card-pink rounded-3xl p-5 sm:p-6 space-y-5"
          >
            <div className="space-y-1">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-extrabold"
                style={{ color: "var(--p1)" }}
              >
                <Zap className="w-3.5 h-3.5" />
                إنشاء غرفة ({activeModeMeta.title} {activeModeMeta.emoji})
              </div>
              <h2
                className="text-xl font-black"
                style={{ color: "var(--text-primary)" }}
              >
                {activeModeMeta.maxPlayers > 2
                  ? `افتح غرفة جماعية وشارك الرقم مع أصحابك (حتى ${activeModeMeta.maxPlayers})`
                  : "افتح جلسة وشارك الرقم مع الطرف الثاني"}
              </h2>
              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                سيُحفظ القسم المختار تلقائياً مع الغرفة، وعند دخول الضيف يطبّق
                التطبيق نفس القسم والثيم والأسئلة فوراً.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="host-name-input"
                className="block text-xs font-bold"
                style={{ color: "var(--text-primary)" }}
              >
                اسم المضيف
              </label>
              <div className="relative">
                <UserRound
                  className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: "var(--p1)" }}
                />
                <input
                  id="host-name-input"
                  type="text"
                  maxLength={24}
                  autoComplete="name"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="اكتب اسمك هنا..."
                  className="w-full pr-10 pl-4 py-3.5 rounded-2xl border font-bold text-base focus:outline-none transition"
                  style={{
                    background: "var(--surface-input)",
                    borderColor: "var(--p1-border)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl p-3 border text-xs font-extrabold text-center"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }}
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 px-5 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-pink hover:brightness-110 disabled:opacity-60 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--p1)",
                color: "var(--p1-on)",
              }}
            >
              {loading ? (
                <>
                  <span className="w-5 h-5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  جاري إنشاء الغرفة...
                </>
              ) : (
                <>
                  إنشاء غرفة وتوليد رقم الضيف
                  <ArrowLeft className="w-5 h-5" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleJoinRoom}
            className="cyber-card rounded-3xl p-5 sm:p-6 space-y-5"
          >
            <div className="space-y-1">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-extrabold"
                style={{ color: "var(--p2)" }}
              >
                <KeyRound className="w-3.5 h-3.5" />
                انضمام فوري برقم الغرفة (ضيف)
              </div>
              <h2
                className="text-xl font-black"
                style={{ color: "var(--text-primary)" }}
              >
                عندك رقم غرفة من المضيف؟
              </h2>
              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                أدخل رقم الضيف المكوّن من 4 أرقام وسيتعرف التطبيق تلقائياً على
                قسم الغرفة وثيمها.
              </p>
            </div>

            {autoFilledFromLink && (
              <div
                className="rounded-xl px-3 py-2 border text-xs font-extrabold flex items-center justify-center gap-1.5"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--accent)",
                }}
              >
                <Link2 className="w-3.5 h-3.5" />
                تم تعبئة كود الغرفة تلقائياً من الرابط! اكتب اسمك وادخل ⚡
              </div>
            )}

            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="guest-code-input"
                  className="block text-xs font-bold"
                  style={{ color: "var(--accent)" }}
                >
                  رقم الضيف (4 أرقام)
                </label>
                <input
                  id="guest-code-input"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={4}
                  value={guestCode}
                  onChange={(e) => {
                    setGuestCode(normalizeRoomCode(e.target.value));
                    setAutoFilledFromLink(false);
                  }}
                  placeholder="0000"
                  className="w-full py-3.5 px-4 rounded-2xl border text-center text-3xl font-black tracking-[0.35em] tabular-nums focus:outline-none transition"
                  style={{
                    background: "var(--surface-input)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="guest-name-input"
                  className="block text-xs font-bold"
                  style={{ color: "var(--text-primary)" }}
                >
                  اسمك كضيف
                </label>
                <div className="relative">
                  <UserRound
                    className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: "var(--p2)" }}
                  />
                  <input
                    id="guest-name-input"
                    type="text"
                    maxLength={24}
                    autoComplete="name"
                    autoFocus={autoFilledFromLink}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="اكتب اسمك هنا"
                    className="w-full pr-10 pl-4 py-3.5 rounded-2xl border font-bold text-base focus:outline-none transition"
                    style={{
                      background: "var(--surface-input)",
                      borderColor: "var(--p2-border)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl p-3 border text-xs font-extrabold text-center"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }}
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 px-5 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 disabled:opacity-60 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--p2)",
                color: "var(--p2-on)",
              }}
            >
              {loading ? (
                <>
                  <span className="w-5 h-5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  جاري التحقق والدخول...
                </>
              ) : (
                <>
                  دخول الغرفة الآن
                  <ArrowLeft className="w-5 h-5" />
                </>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Bottom Mini Feature Strip */}
      <footer className="space-y-3 text-center">
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
          {[
            "ألغاز وذكاء",
            "خيارات سريعة",
            "إنسان حيوان جماد",
            "ثقافة عامة",
            "مين أكثر؟",
            "وش تختار؟",
            "صراحة أو تحدٍ",
            "ذاكرة سريعة",
          ].map((label) => (
            <span
              key={label}
              className="px-2.5 py-1 rounded-full border"
              style={{
                background: "var(--surface-card)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
              }}
            >
              {label}
            </span>
          ))}
        </div>
        <p
          className="text-[11px]"
          style={{ color: "var(--text-muted)" }}
        >
          4 أقسام (مع الأطفال) • لعب جماعي ومكالمة فيديو بفلاتر • 10 ألعاب لحظية
        </p>
      </footer>
    </main>
    </>
  );
}
