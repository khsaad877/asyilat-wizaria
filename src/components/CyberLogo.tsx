"use client";

import React from "react";
import AppLogoMark from "@/components/AppLogoMark";
import { getModeMeta } from "@/lib/themes";
import type { RoomMode } from "@/lib/types";

interface CyberLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
  mode?: RoomMode;
}

export default function CyberLogo({
  size = "lg",
  showSubtitle = true,
  mode = "couples",
}: CyberLogoProps) {
  const modeMeta = getModeMeta(mode);

  const iconDim =
    size === "sm"
      ? "w-10 h-10"
      : size === "md"
        ? "w-16 h-16"
        : "w-22 h-22 sm:w-24 sm:h-24";

  const titleClass =
    size === "sm"
      ? "text-lg font-black"
      : size === "md"
        ? "text-2xl font-black"
        : "text-4xl sm:text-5xl font-black";

  return (
    <div className="flex flex-col items-center text-center select-none">
      <div className={`relative ${iconDim} mb-3 animate-float-soft`}>
        <div
          aria-hidden="true"
          className="absolute -inset-2 rounded-3xl blur-xl opacity-50"
          style={{
            background:
              "linear-gradient(135deg, var(--p1-glow), var(--p2-glow), var(--accent-glow))",
          }}
        />
        <AppLogoMark className="relative w-full h-full drop-shadow-lg" />
      </div>

      <div
        className="inline-flex items-center gap-1.5 px-3 py-0.5 mb-2 rounded-full border text-[11px] font-extrabold tracking-wide"
        style={{
          background: "var(--accent-soft)",
          borderColor: "var(--accent-border)",
          color: "var(--accent)",
        }}
      >
        <span>{modeMeta.emoji}</span>
        <span>{modeMeta.title} • مباشر</span>
      </div>

      <h1
        className={`${titleClass} tracking-tight bg-clip-text text-transparent`}
        style={{
          backgroundImage:
            "linear-gradient(270deg, var(--p1) 0%, var(--text-primary) 50%, var(--p2) 100%)",
        }}
      >
        أسئلة وزارية
      </h1>

      {showSubtitle && (
        <p
          className="mt-1.5 text-sm max-w-xs leading-relaxed font-medium"
          style={{ color: "var(--text-muted)" }}
        >
          {modeMeta.description}
        </p>
      )}
    </div>
  );
}
