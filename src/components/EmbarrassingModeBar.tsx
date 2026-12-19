"use client";

import React from "react";
import { Flame } from "lucide-react";
import type { RoomMode } from "@/lib/types";

interface EmbarrassingModeBarProps {
  roomMode?: RoomMode;
  enabled: boolean;
  isHost: boolean;
  busy?: boolean;
  onToggle: (next: boolean) => void;
}

/**
 * Synced "محرجة جداً 🔥" toggle bar for Host (and live status indicator for Guests).
 * Automatically hidden and disabled inside Kids Mode.
 */
export default function EmbarrassingModeBar({
  roomMode,
  enabled,
  isHost,
  busy = false,
  onToggle,
}: EmbarrassingModeBarProps) {
  if (roomMode === "kids") {
    return null;
  }
  return (
    <div
      className={`rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2.5 transition-all ${
        enabled ? "glow-pink" : ""
      }`}
      style={{
        background: enabled ? "var(--p1-soft)" : "var(--surface-card)",
        borderColor: enabled ? "var(--p1)" : "var(--border-subtle)",
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
          style={{
            background: enabled ? "var(--p1)" : "var(--surface-subtle)",
            borderColor: enabled ? "var(--p1)" : "var(--border-subtle)",
            color: enabled ? "var(--p1-on)" : "var(--p1)",
          }}
        >
          <Flame className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <div
            className="text-xs font-black truncate"
            style={{ color: enabled ? "var(--p1)" : "var(--text-primary)" }}
          >
            وضع «محرجة جداً 🔥»
          </div>
          <div
            className="text-[10px] font-bold truncate"
            style={{ color: "var(--text-muted)" }}
          >
            {enabled
              ? "مفعّل الآن — أسئلة جريئة ومحرجة مخصصة لهذا القسم!"
              : "فعّله لسحب أسئلة وتحديات جريئة ومحرجة جداً"}
          </div>
        </div>
      </div>

      {isHost ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggle(!enabled)}
          className="px-3 py-1.5 rounded-xl text-xs font-black border shrink-0 active:scale-95 transition cursor-pointer disabled:opacity-50"
          style={
            enabled
              ? {
                  background: "var(--p1)",
                  borderColor: "var(--p1)",
                  color: "var(--p1-on)",
                }
              : {
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }
          }
        >
          {busy ? "..." : enabled ? "إيقاف 🔥" : "تفعيل 🔥"}
        </button>
      ) : (
        <span
          className="px-2.5 py-1 rounded-full text-[10px] font-black border shrink-0"
          style={
            enabled
              ? {
                  background: "var(--p1)",
                  borderColor: "var(--p1)",
                  color: "var(--p1-on)",
                }
              : {
                  background: "var(--surface-subtle)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }
          }
        >
          {enabled ? "مفعّل 🔥" : "عادي"}
        </span>
      )}
    </div>
  );
}
