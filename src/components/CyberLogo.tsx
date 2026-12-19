"use client";

import React from "react";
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
        ? "w-14 h-14"
        : "w-20 h-20 sm:w-24 sm:h-24";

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
          className="absolute -inset-2 rounded-3xl blur-xl opacity-55"
          style={{
            background:
              "linear-gradient(135deg, var(--p1-glow), var(--p2-glow), var(--accent-glow))",
          }}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icon.svg"
          alt="شعار أسئلة وزارية"
          className="relative w-full h-full object-contain rounded-2xl border shadow-lg"
          style={{
            borderColor: "var(--p2-border)",
          }}
        />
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
