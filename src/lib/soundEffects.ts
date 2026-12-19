"use client";

import { useSyncExternalStore } from "react";

const MUTE_STORAGE_KEY = "wizaria_sound_muted";
const MUTE_EVENT_NAME = "wizaria-mute-changed";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
    window.dispatchEvent(new CustomEvent(MUTE_EVENT_NAME, { detail: muted }));
  } catch {
    // Ignore storage errors
  }
}

function subscribeMuteStore(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === MUTE_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener(MUTE_EVENT_NAME, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(MUTE_EVENT_NAME, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function getServerMuteSnapshot(): boolean {
  return false;
}

export function useSoundMute(): [boolean, () => void] {
  const muted = useSyncExternalStore(
    subscribeMuteStore,
    isSoundMuted,
    getServerMuteSnapshot
  );

  const toggle = () => {
    const next = !isSoundMuted();
    setSoundMuted(next);
    if (!next) {
      playNeonClick();
    }
  };

  return [muted, toggle];
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    startOffset?: number;
    duration: number;
    peakGain: number;
  }
): void {
  const now = ctx.currentTime + (options.startOffset ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = options.type;
  osc.frequency.setValueAtTime(options.startFreq, now);
  if (options.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.endFreq),
      now + options.duration
    );
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(options.peakGain, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + options.duration + 0.02);
}

/**
 * Soft neon cyberpunk tap click
 */
export function playNeonClick(): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      type: "triangle",
      startFreq: 660,
      endFreq: 990,
      duration: 0.055,
      peakGain: 0.06,
    });
  } catch {
    // Ignore audio context failures
  }
}

/**
 * Light neon pop when sending/receiving quick emoji reactions
 */
export function playReactionPop(): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      type: "sine",
      startFreq: 520,
      endFreq: 1180,
      duration: 0.09,
      peakGain: 0.055,
    });
  } catch {
    // Ignore audio errors
  }
}

/**
 * Subtle 2-note chime when it becomes the player's turn
 */
export function playTurnChime(): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      type: "sine",
      startFreq: 523.25,
      duration: 0.09,
      peakGain: 0.05,
    });
    scheduleTone(ctx, {
      type: "triangle",
      startFreq: 659.25,
      startOffset: 0.08,
      duration: 0.12,
      peakGain: 0.055,
    });
  } catch {
    // Ignore audio errors
  }
}

/**
 * Celebratory cyberpunk synth fanfare on winning / matching a round
 */
export function playWinFanfare(): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    notes.forEach((freq, idx) => {
      scheduleTone(ctx, {
        type: idx === notes.length - 1 ? "triangle" : "sine",
        startFreq: freq,
        startOffset: idx * 0.075,
        duration: idx === notes.length - 1 ? 0.34 : 0.14,
        peakGain: idx === notes.length - 1 ? 0.085 : 0.065,
      });
    });
  } catch {
    // Ignore audio errors
  }
}

/**
 * Soft tick for final seconds of the round timer
 */
export function playTimerTick(): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      type: "sine",
      startFreq: 880,
      endFreq: 740,
      duration: 0.04,
      peakGain: 0.04,
    });
  } catch {
    // Ignore audio errors
  }
}

/**
 * Distinct cyber alert tone when the round timer expires
 */
export function playTimerEnd(): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    scheduleTone(ctx, {
      type: "sawtooth",
      startFreq: 420,
      endFreq: 220,
      duration: 0.22,
      peakGain: 0.05,
    });
    scheduleTone(ctx, {
      type: "triangle",
      startFreq: 310,
      endFreq: 180,
      startOffset: 0.14,
      duration: 0.24,
      peakGain: 0.055,
    });
  } catch {
    // Ignore audio errors
  }
}

/**
 * Safe navigator.vibrate haptic feedback (checks browser support)
 */
export function triggerHaptic(kind: "tap" | "turn" | "win" | "alert"): void {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  ) {
    return;
  }
  try {
    switch (kind) {
      case "tap":
        navigator.vibrate(12);
        break;
      case "turn":
        navigator.vibrate([24, 40, 24]);
        break;
      case "win":
        navigator.vibrate([40, 45, 45, 45, 95]);
        break;
      case "alert":
        navigator.vibrate([60, 40, 60]);
        break;
    }
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}
