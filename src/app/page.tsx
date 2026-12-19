"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  KeyRound,
  Link2,
  Shield,
  Sparkles,
  UserRound,
  Zap,
} from "lucide-react";
import CyberLogo from "@/components/CyberLogo";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  createRoomAsHost,
  joinRoomAsGuest,
  normalizeRoomCode,
} from "@/lib/gameService";
import { loadRoomSession, saveRoomSession } from "@/lib/session";
import { playNeonClick, triggerHaptic } from "@/lib/soundEffects";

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
  const [activeTab, setActiveTab] = useState<ActiveTab>("host");

  const [hostName, setHostName] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestCode, setGuestCode] = useState("");
  const [autoFilledFromLink, setAutoFilledFromLink] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const firebaseReady = isFirebaseConfigured();

  const handleRoomParam = React.useCallback((code: string) => {
    setGuestCode(code);
    setActiveTab("guest");
    setAutoFilledFromLink(true);
    setErrorMsg(null);
  }, []);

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
      const { roomCode } = await createRoomAsHost(cleanName);
      saveRoomSession(roomCode, "p1", cleanName);
      router.push(`/room/${roomCode}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء إنشاء الغرفة"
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
    <main className="flex-1 w-full max-w-md mx-auto px-4 py-8 sm:py-12 flex flex-col justify-between gap-8">
      {/* Reads ?room=CODE safely inside Suspense for Next.js 16 */}
      <Suspense fallback={null}>
        <RoomQueryReader onRoomParam={handleRoomParam} />
      </Suspense>

      <div className="space-y-7">
        {/* Cyberpunk Hero Logo */}
        <CyberLogo size="lg" showSubtitle />

        {/* Firebase missing config reminder */}
        {!firebaseReady && (
          <div className="rounded-2xl p-3.5 bg-[#FCEE0A]/10 border border-[#FCEE0A]/45 text-[#FCEE0A] text-xs leading-relaxed flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong className="font-extrabold">تنبيه الإعداد:</strong> متغيرات{" "}
              <code className="px-1 py-0.5 rounded bg-black/40 font-mono">
                .env.local
              </code>{" "}
              الخاصة بـ Firebase غير مضافة بعد. انسخ{" "}
              <code className="px-1 py-0.5 rounded bg-black/40 font-mono">
                .env.example
              </code>{" "}
              إلى{" "}
              <code className="px-1 py-0.5 rounded bg-black/40 font-mono">
                .env.local
              </code>{" "}
              لتفعيل اللعب اللحظي.
            </div>
          </div>
        )}

        {/* Role Selector Tabs */}
        <div className="cyber-card rounded-3xl p-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              playNeonClick();
              setActiveTab("host");
              setErrorMsg(null);
            }}
            className={`py-3 px-3 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === "host"
                ? "bg-[#FF007F] text-white glow-pink"
                : "text-[#98A2C3] hover:text-white hover:bg-white/5"
            }`}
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
              activeTab === "guest"
                ? "bg-[#00F0FF] text-[#06060E] glow-cyan"
                : "text-[#98A2C3] hover:text-white hover:bg-white/5"
            }`}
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
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FF007F]">
                <Zap className="w-3.5 h-3.5" />
                إنشاء غرفة جديدة (المضيف • P1)
              </div>
              <h2 className="text-xl font-black text-white">
                افتح جلسة وشارك الرقم مع شريكك
              </h2>
              <p className="text-xs text-[#98A2C3] leading-relaxed">
                سيُولّد النظام لك رقم ضيف فريد من 4 أرقام، وتتحكم أنت باختيار
                الألعاب وإعادة الجولات للطرفين.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="host-name-input"
                className="block text-xs font-bold text-[#F5F7FF]"
              >
                اسم المضيف
              </label>
              <div className="relative">
                <UserRound className="w-4 h-4 text-[#FF007F] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="host-name-input"
                  type="text"
                  maxLength={24}
                  autoComplete="name"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="مثال: سارة أو أحمد"
                  className="w-full pr-10 pl-4 py-3.5 rounded-2xl bg-[#06060E]/90 border border-[#FF007F]/40 text-white placeholder-[#98A2C3]/60 font-bold text-base focus:outline-none focus:border-[#FF007F] focus:shadow-[0_0_16px_rgba(255,0,127,0.3)] transition"
                />
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl p-3 bg-[#FF007F]/15 border border-[#FF007F]/60 text-[#FF007F] text-xs font-extrabold text-center"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 px-5 rounded-2xl bg-[#FF007F] text-white font-black text-base flex items-center justify-center gap-2 glow-pink hover:brightness-110 disabled:opacity-60 active:scale-[0.98] transition cursor-pointer"
            >
              {loading ? (
                <>
                  <span className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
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
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00F0FF]">
                <KeyRound className="w-3.5 h-3.5" />
                انضمام فوري برقم الغرفة (الضيف • P2)
              </div>
              <h2 className="text-xl font-black text-white">
                عندك رقم غرفة من شريكك؟
              </h2>
              <p className="text-xs text-[#98A2C3] leading-relaxed">
                أدخل رقم الضيف المكوّن من 4 أرقام واسمك للدخول المباشر للجلسة
                المشتركة.
              </p>
            </div>

            {autoFilledFromLink && (
              <div className="rounded-xl px-3 py-2 bg-[#FCEE0A]/12 border border-[#FCEE0A]/45 text-[#FCEE0A] text-xs font-extrabold flex items-center justify-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                تم تعبئة كود الغرفة تلقائياً من الرابط! اكتب اسمك وادخل ⚡
              </div>
            )}

            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="guest-code-input"
                  className="block text-xs font-bold text-[#FCEE0A]"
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
                  className="w-full py-3.5 px-4 rounded-2xl bg-[#06060E]/90 border border-[#FCEE0A]/45 text-center text-3xl font-black tracking-[0.35em] text-[#FCEE0A] placeholder-[#98A2C3]/30 tabular-nums focus:outline-none focus:border-[#FCEE0A] focus:shadow-[0_0_16px_rgba(252,238,10,0.3)] transition"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="guest-name-input"
                  className="block text-xs font-bold text-[#F5F7FF]"
                >
                  اسمك كضيف
                </label>
                <div className="relative">
                  <UserRound className="w-4 h-4 text-[#00F0FF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="guest-name-input"
                    type="text"
                    maxLength={24}
                    autoComplete="name"
                    autoFocus={autoFilledFromLink}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="اكتب اسمك هنا"
                    className="w-full pr-10 pl-4 py-3.5 rounded-2xl bg-[#06060E]/90 border border-[#00F0FF]/40 text-white placeholder-[#98A2C3]/60 font-bold text-base focus:outline-none focus:border-[#00F0FF] focus:shadow-[0_0_16px_rgba(0,240,255,0.3)] transition"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl p-3 bg-[#FF007F]/15 border border-[#FF007F]/60 text-[#FF007F] text-xs font-extrabold text-center"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 px-5 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 disabled:opacity-60 active:scale-[0.98] transition cursor-pointer"
            >
              {loading ? (
                <>
                  <span className="w-5 h-5 rounded-full border-2 border-[#06060E] border-t-transparent animate-spin" />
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
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold text-[#98A2C3]">
          <span className="px-2.5 py-1 rounded-full bg-[#0E0E1F] border border-white/10">
            XO نيون
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#0E0E1F] border border-white/10">
            مين أكثر؟
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#0E0E1F] border border-white/10">
            وش تختار؟
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#0E0E1F] border border-white/10">
            صراحة أو تحدٍ
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#0E0E1F] border border-white/10">
            ذاكرة سريعة
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#0E0E1F] border border-white/10">
            تخمين الإجابة
          </span>
        </div>
        <p className="text-[11px] text-[#98A2C3]/70">
          يُفتح مباشرة من جوالاتكما بدون تحميل • مزامنة لحظية
        </p>
      </footer>
    </main>
  );
}
