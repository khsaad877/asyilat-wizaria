"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Timer, TimerOff } from "lucide-react";
import { createDefaultTimer, hostUpdateTimer } from "@/lib/gameService";
import {
  playNeonClick,
  playTimerEnd,
  playTimerTick,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { RoundTimerState } from "@/lib/types";

interface RoundTimerProps {
  roomCode: string;
  isHost: boolean;
  timer?: RoundTimerState;
  roundCompleted: boolean;
}

function computeDisplaySeconds(
  timer: RoundTimerState,
  nowMs: number | null
): number {
  if (!timer.enabled) return timer.durationSec;
  if (!timer.isRunning || timer.startedAtMs === null || nowMs === null) {
    return Math.max(0, Math.min(timer.durationSec, Math.ceil(timer.remainingSec)));
  }
  const elapsedSec = Math.max(0, (nowMs - timer.startedAtMs) / 1000);
  const left = timer.remainingSec - elapsedSec;
  return Math.max(0, Math.min(timer.durationSec, Math.ceil(left)));
}

export default function RoundTimer({
  roomCode,
  isHost,
  timer,
  roundCompleted,
}: RoundTimerProps) {
  const effectiveTimer = timer ?? createDefaultTimer(15, false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [updating, setUpdating] = useState(false);

  const lastTickSecRef = useRef<number | null>(null);
  const expiredNotifiedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!effectiveTimer.enabled || !effectiveTimer.isRunning || roundCompleted) {
      return;
    }
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 150);
    return () => window.clearInterval(id);
  }, [
    effectiveTimer.enabled,
    effectiveTimer.isRunning,
    effectiveTimer.startedAtMs,
    roundCompleted,
  ]);

  const secondsLeft = roundCompleted
    ? computeDisplaySeconds({ ...effectiveTimer, isRunning: false }, nowMs)
    : computeDisplaySeconds(effectiveTimer, nowMs);

  // Audio ticks for last 5 seconds & expiration buzz
  useEffect(() => {
    if (!effectiveTimer.enabled || !effectiveTimer.isRunning || roundCompleted) {
      lastTickSecRef.current = null;
      if (secondsLeft > 0) expiredNotifiedRef.current = false;
      return;
    }

    if (
      secondsLeft > 0 &&
      secondsLeft <= 5 &&
      lastTickSecRef.current !== secondsLeft
    ) {
      lastTickSecRef.current = secondsLeft;
      playTimerTick();
    } else if (secondsLeft === 0 && !expiredNotifiedRef.current) {
      expiredNotifiedRef.current = true;
      playTimerEnd();
      triggerHaptic("alert");
    }
  }, [
    effectiveTimer.enabled,
    effectiveTimer.isRunning,
    roundCompleted,
    secondsLeft,
  ]);

  const pushTimer = async (next: RoundTimerState) => {
    if (!isHost || updating) return;
    playNeonClick();
    setUpdating(true);
    try {
      await hostUpdateTimer(roomCode, next);
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleEnabled = () => {
    if (effectiveTimer.enabled) {
      void pushTimer({
        ...effectiveTimer,
        enabled: false,
        isRunning: false,
        startedAtMs: null,
        remainingSec: effectiveTimer.durationSec,
      });
    } else {
      expiredNotifiedRef.current = false;
      const now = Date.now();
      setNowMs(now);
      void pushTimer({
        enabled: true,
        durationSec: effectiveTimer.durationSec,
        isRunning: !roundCompleted,
        startedAtMs: !roundCompleted ? now : null,
        remainingSec: effectiveTimer.durationSec,
      });
    }
  };

  const handleDurationClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const dur: 15 | 30 = e.currentTarget.dataset.duration === "30" ? 30 : 15;
    expiredNotifiedRef.current = false;
    const now = Date.now();
    setNowMs(now);
    void pushTimer({
      enabled: true,
      durationSec: dur,
      isRunning: !roundCompleted,
      startedAtMs: !roundCompleted ? now : null,
      remainingSec: dur,
    });
  };

  const handleToggleRun = () => {
    if (!effectiveTimer.enabled) return;
    if (effectiveTimer.isRunning) {
      void pushTimer({
        ...effectiveTimer,
        isRunning: false,
        startedAtMs: null,
        remainingSec: secondsLeft,
      });
    } else {
      const startFrom =
        secondsLeft <= 0 ? effectiveTimer.durationSec : secondsLeft;
      expiredNotifiedRef.current = false;
      const now = Date.now();
      setNowMs(now);
      void pushTimer({
        ...effectiveTimer,
        isRunning: true,
        startedAtMs: now,
        remainingSec: startFrom,
      });
    }
  };

  const handleReset = () => {
    expiredNotifiedRef.current = false;
    const now = Date.now();
    setNowMs(now);
    void pushTimer({
      ...effectiveTimer,
      enabled: true,
      isRunning: !roundCompleted,
      startedAtMs: !roundCompleted ? now : null,
      remainingSec: effectiveTimer.durationSec,
    });
  };

  // If Guest and timer is disabled, hide cleanly to keep interface minimal
  if (!isHost && !effectiveTimer.enabled) {
    return null;
  }

  const progressPercent = Math.max(
    0,
    Math.min(100, (secondsLeft / effectiveTimer.durationSec) * 100)
  );
  const isUrgent =
    effectiveTimer.enabled &&
    !roundCompleted &&
    secondsLeft <= 5 &&
    secondsLeft > 0;
  const isExpired =
    effectiveTimer.enabled && !roundCompleted && secondsLeft === 0;

  return (
    <div
      className={`rounded-2xl p-3 border transition-colors ${
        isExpired
          ? "bg-[#FF007F]/15 border-[#FF007F]/65 shadow-[0_0_18px_rgba(255,0,127,0.28)]"
          : isUrgent
            ? "bg-[#FF007F]/10 border-[#FF007F]/50"
            : "bg-[#0E0E1F]/90 border-[#00F0FF]/25"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Timer Status & Countdown */}
        <div className="flex items-center gap-2">
          <span
            className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
              !effectiveTimer.enabled
                ? "bg-white/5 border-white/15 text-[#98A2C3]"
                : isExpired || isUrgent
                  ? "bg-[#FF007F]/20 border-[#FF007F]/60 text-[#FF007F]"
                  : "bg-[#FCEE0A]/15 border-[#FCEE0A]/50 text-[#FCEE0A]"
            }`}
          >
            {effectiveTimer.enabled ? (
              <Timer className="w-4 h-4" />
            ) : (
              <TimerOff className="w-4 h-4" />
            )}
          </span>

          <div>
            <div className="text-[11px] font-bold text-[#98A2C3]">
              مؤقت الجولة{" "}
              {effectiveTimer.enabled
                ? `(${effectiveTimer.durationSec} ث)`
                : "(إيقاف)"}
            </div>
            {effectiveTimer.enabled && (
              <div
                className={`text-sm font-black tabular-nums ${
                  roundCompleted
                    ? "text-[#00F0FF]"
                    : isExpired
                      ? "text-[#FF007F] animate-pulse"
                      : isUrgent
                        ? "text-[#FF007F]"
                        : "text-[#FCEE0A] text-glow-yellow"
                }`}
              >
                {roundCompleted
                  ? "اكتملت الإجابات ✓"
                  : isExpired
                    ? "انتهى الوقت! ⏰"
                    : `${secondsLeft} ثانية`}
              </div>
            )}
          </div>
        </div>

        {/* Right: Host Controls ONLY */}
        {isHost && (
          <div className="flex items-center gap-1.5">
            {effectiveTimer.enabled && (
              <>
                {([15, 30] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    disabled={updating}
                    data-duration={dur}
                    onClick={handleDurationClick}
                    className={`px-2 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer tabular-nums ${
                      effectiveTimer.durationSec === dur
                        ? "bg-[#FCEE0A] text-[#06060E] border-[#FCEE0A]"
                        : "bg-[#06060E]/80 text-[#98A2C3] border-white/15 hover:text-white"
                    }`}
                  >
                    {dur}ث
                  </button>
                ))}

                {!roundCompleted && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={handleToggleRun}
                    title={
                      effectiveTimer.isRunning ? "إيقاف مؤقت" : "تشغيل المؤقت"
                    }
                    className="p-1.5 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/25 active:scale-95 transition cursor-pointer"
                  >
                    {effectiveTimer.isRunning ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  disabled={updating}
                  onClick={handleReset}
                  title="إعادة المؤقت"
                  className="p-1.5 rounded-lg bg-white/5 border border-white/15 text-[#F5F7FF] hover:bg-white/10 active:scale-95 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              disabled={updating}
              onClick={handleToggleEnabled}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                effectiveTimer.enabled
                  ? "bg-[#FF007F]/15 border-[#FF007F]/50 text-[#FF007F] hover:bg-[#FF007F]/25"
                  : "bg-[#00F0FF]/15 border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/25"
              }`}
            >
              {effectiveTimer.enabled ? "إيقاف المؤقت" : "تفعيل مؤقت"}
            </button>
          </div>
        )}
      </div>

      {/* Live Neon Progress Bar */}
      {effectiveTimer.enabled && !roundCompleted && (
        <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#06060E] overflow-hidden border border-white/10">
          <div
            style={{ width: `${progressPercent}%` }}
            className={`h-full transition-all duration-200 rounded-full ${
              isExpired || isUrgent
                ? "bg-[#FF007F] shadow-[0_0_10px_#FF007F]"
                : "bg-gradient-to-l from-[#FCEE0A] to-[#00F0FF]"
            }`}
          />
        </div>
      )}
    </div>
  );
}
