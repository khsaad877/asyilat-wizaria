"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Palette } from "lucide-react";
import { playNeonClick, triggerHaptic } from "@/lib/soundEffects";
import { getModeMeta, useModeTheme } from "@/lib/themes";
import type { RoomMode } from "@/lib/types";

interface ThemeSwitcherProps {
  mode: RoomMode;
  compact?: boolean;
}

export default function ThemeSwitcher({
  mode,
  compact = false,
}: ThemeSwitcherProps) {
  const { themeId, themeMeta, availableThemes, setTheme } = useModeTheme(mode);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const modeMeta = getModeMeta(mode);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          playNeonClick();
          setOpen((prev) => !prev);
        }}
        title="تبديل ثيم القسم"
        aria-label="تبديل الثيم"
        className={`inline-flex items-center gap-1.5 rounded-lg border transition active:scale-95 cursor-pointer ${
          compact ? "p-1.5" : "px-2.5 py-1.5 text-xs font-extrabold"
        }`}
        style={{
          background: "var(--surface-card)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
        <Palette className="w-4 h-4" style={{ color: "var(--p1)" }} />
        {!compact && (
          <>
            <span>{themeMeta.nameAr}</span>
            <span className="flex items-center -space-x-1 rtl:space-x-reverse">
              {themeMeta.swatches.slice(1).map((color, idx) => (
                <span
                  key={idx}
                  style={{ backgroundColor: color }}
                  className="w-2.5 h-2.5 rounded-full border border-white/40"
                />
              ))}
            </span>
          </>
        )}
      </button>

      {open && (
        <div
          className="absolute left-0 mt-2 w-56 rounded-2xl p-2 z-50 border backdrop-blur-xl shadow-2xl space-y-1.5"
          style={{
            background: "var(--surface-card)",
            borderColor: "var(--p2-border)",
          }}
        >
          <div
            className="px-2.5 py-1 text-[11px] font-extrabold flex items-center justify-between border-b"
            style={{
              color: "var(--text-muted)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <span>ثيمات {modeMeta.title}</span>
            <span>{modeMeta.emoji}</span>
          </div>

          {availableThemes.map((item) => {
            const active = item.id === themeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  playNeonClick();
                  triggerHaptic("tap");
                  setTheme(item.id);
                  setOpen(false);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-right transition cursor-pointer"
                style={{
                  background: active ? "var(--p1-soft)" : "transparent",
                  border: active
                    ? "1px solid var(--p1-border)"
                    : "1px solid transparent",
                  color: "var(--text-primary)",
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex items-center shrink-0">
                    {item.swatches.map((hex, idx) => (
                      <span
                        key={idx}
                        style={{ backgroundColor: hex }}
                        className="w-3.5 h-3.5 rounded-full border border-black/20 -ml-1 first:ml-0"
                      />
                    ))}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">
                      {item.nameAr}
                    </div>
                    <div
                      className="text-[10px] truncate"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {item.nameEn}
                    </div>
                  </div>
                </div>

                {active && (
                  <Check
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--p1)" }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
