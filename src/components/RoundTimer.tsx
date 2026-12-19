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
  isRoomPaused?: boolean;
  durationOptions?: Array<15 | 30 | 60>;
  defaultDuration?: 15 | 30 | 60;
}

function computeDisplaySeconds(
  timer: RoundTimerState,
  nowMs: number | null
): number {
  if (!timer.enabled) return timer.durationSec;
  if (!timer.isRunning || timer.startedAtMs === null || nowMs === null) {
    return Math.max(
      0,
      Math.min(timer.durationSec, Math.ceil(timer.remainingSec))
    );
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
  isRoomPaused = false,
  durationOptions = [15, 30],
  defaultDuration = 15,
}: RoundTimerProps) {
  const effectiveTimer = timer ?? createDefaultTimer(defaultDuration, false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [updating, setUpdating] = useState(false);

  const lastTickSecRef = useRef<number | null>(null);
  const expiredNotifiedRef = useRef<boolean>(false);

  useEffect(() => {
    if (
      !effectiveTimer.enabled ||
      !effectiveTimer.isRunning ||
      roundCompleted ||
      isRoomPaused
    ) {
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
    isRoomPaused,
  ]);

  const secondsLeft =
    roundCompleted || isRoomPaused
      ? computeDisplaySeconds({ ...effectiveTimer, isRunning: false }, nowMs)
      : computeDisplaySeconds(effectiveTimer, nowMs);

  useEffect(() => {
    if (
      !effectiveTimer.enabled ||
      !effectiveTimer.isRunning ||
      roundCompleted ||
      isRoomPaused
    ) {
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
    isRoomPaused,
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
    const raw = e.currentTarget.dataset.duration;
    const dur: 15 | 30 | 60 = raw === "60" ? 60 : raw === "30" ? 30 : 15;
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
      className="rounded-2xl p-3 border transition-colors"
      style={{
        background: isExpired || isUrgent ? "var(--p1-soft)" : "var(--surface-card)",
        borderColor: isExpired || isUrgent ? "var(--p1-border)" : "var(--p2-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="w-8 h-8 rounded-xl border flex items-center justify-center"
            style={
              !effectiveTimer.enabled
                ? {
                    background: "var(--surface-subtle)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-muted)",
                  }
                : isExpired || isUrgent
                  ? {
                      background: "var(--p1-soft)",
                      borderColor: "var(--p1-border)",
                      color: "var(--p1)",
                    }
                  : {
                      background: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--accent)",
                    }
            }
          >
            {effectiveTimer.enabled ? (
              <Timer className="w-4 h-4" />
            ) : (
              <TimerOff className="w-4 h-4" />
            )}
          </span>

          <div>
            <div
              className="text-[11px] font-bold"
              style={{ color: "var(--text-muted)" }}
            >
              مؤقت الجولة{" "}
              {effectiveTimer.enabled
                ? `(${effectiveTimer.durationSec} ث)`
                : "(إيقاف)"}
            </div>
            {effectiveTimer.enabled && (
              <div
                className={`text-sm font-black tabular-nums ${
                  isExpired ? "animate-pulse" : ""
                }`}
                style={{
                  color: roundCompleted
                    ? "var(--p2)"
                    : isExpired || isUrgent
                      ? "var(--p1)"
                      : "var(--accent)",
                }}
              >
                {roundCompleted
                  ? "اكتملت الإجابات ✓"
                  : isRoomPaused
                    ? `متوقف مؤقتاً (${secondsLeft}ث) ⏸`
                    : isExpired
                      ? "انتهى الوقت! ⏰"
                      : `${secondsLeft} ثانية`}
              </div>
            )}
          </div>
        </div>

        {/* Host Controls ONLY */}
        {isHost && (
          <div className="flex items-center gap-1.5">
            {effectiveTimer.enabled && (
              <>
                {durationOptions.map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    disabled={updating}
                    data-duration={dur}
                    onClick={handleDurationClick}
                    className="px-2 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer tabular-nums"
                    style={
                      effectiveTimer.durationSec === dur
                        ? {
                            background: "var(--accent)",
                            color: "var(--accent-on)",
                            borderColor: "var(--accent)",
                          }
                        : {
                            background: "var(--surface-input)",
                            color: "var(--text-muted)",
                            borderColor: "var(--border-subtle)",
                          }
                    }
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
                    className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer"
                    style={{
                      background: "var(--p2-soft)",
                      borderColor: "var(--p2-border)",
                      color: "var(--p2)",
                    }}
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
                  className="p-1.5 rounded-lg border active:scale-95 transition cursor-pointer"
                  style={{
                    background: "var(--surface-subtle)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              disabled={updating}
              onClick={handleToggleEnabled}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer"
              style={
                effectiveTimer.enabled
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
              {effectiveTimer.enabled ? "إيقاف المؤقت" : "تفعيل مؤقت"}
            </button>
          </div>
        )}
      </div>

      {/* Live Progress Bar */}
      {effectiveTimer.enabled && !roundCompleted && (
        <div
          className="mt-2.5 h-1.5 w-full rounded-full overflow-hidden border"
          style={{
            background: "var(--surface-input)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            style={{
              width: `${progressPercent}%`,
              background:
                isExpired || isUrgent
                  ? "var(--p1)"
                  : "linear-gradient(270deg, var(--accent), var(--p2))",
            }}
            className="h-full transition-all duration-200 rounded-full"
          />
        </div>
      )}
    </div>
  );
}
