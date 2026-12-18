"use client";

import React from "react";

interface CyberLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
}

export default function CyberLogo({
  size = "lg",
  showSubtitle = true,
}: CyberLogoProps) {
  const iconDim =
    size === "sm"
      ? "w-10 h-10"
      : size === "md"
        ? "w-14 h-14"
        : "w-24 h-24";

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
          className="absolute -inset-2 rounded-3xl bg-gradient-to-tr from-[#FF007F]/35 via-[#00F0FF]/25 to-[#FCEE0A]/25 blur-xl opacity-80"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icon.svg"
          alt="شعار أسئلة وزارية"
          className="relative w-full h-full object-contain rounded-2xl border border-[#00F0FF]/40 shadow-[0_0_24px_rgba(0,240,255,0.28)]"
        />
      </div>

      <div className="inline-flex items-center gap-2 px-3 py-0.5 mb-2 rounded-full border border-[#FCEE0A]/40 bg-[#FCEE0A]/10 text-[#FCEE0A] text-[11px] font-bold tracking-wider">
        <span className="w-1.5 h-1.5 rounded-full bg-[#FCEE0A] animate-pulse" />
        ملف ثنائي سري • مباشر
      </div>

      <h1
        className={`${titleClass} tracking-tight bg-gradient-to-l from-[#FF007F] via-[#F5F7FF] to-[#00F0FF] bg-clip-text text-transparent drop-shadow-[0_0_16px_rgba(255,0,127,0.35)]`}
      >
        أسئلة وزارية
      </h1>

      {showSubtitle && (
        <p className="mt-1.5 text-sm text-[#98A2C3] max-w-xs leading-relaxed">
          تحديات وأسئلة ثنائية أونلاين لحظياً بين جوالك وجوال شريكك
        </p>
      )}
    </div>
  );
}
