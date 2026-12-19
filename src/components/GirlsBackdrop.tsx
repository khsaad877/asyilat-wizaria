"use client";

import React from "react";
import type { RoomMode } from "@/lib/types";

interface GirlsBackdropProps {
  mode: RoomMode;
}

function MinimalTeddySvg({
  className,
  color,
}: {
  className?: string;
  color: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Cute round ears */}
      <circle cx="17" cy="18" r="9" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.5" />
      <circle cx="17" cy="18" r="4" fill={color} fillOpacity="0.32" />
      <circle cx="47" cy="18" r="9" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.5" />
      <circle cx="47" cy="18" r="4" fill={color} fillOpacity="0.32" />
      {/* Bear head */}
      <circle cx="32" cy="35" r="20" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2.5" />
      {/* Eyes */}
      <circle cx="25" cy="31" r="2.2" fill={color} />
      <circle cx="39" cy="31" r="2.2" fill={color} />
      {/* Soft muzzle */}
      <ellipse cx="32" cy="40" rx="7.5" ry="5.5" fill={color} fillOpacity="0.22" />
      <ellipse cx="32" cy="38.2" rx="2.6" ry="1.8" fill={color} />
      {/* Tiny sweet smile */}
      <path
        d="M28.5 41.5 C30 43.2 31.2 43.2 32 41.6 C32.8 43.2 34 43.2 35.5 41.5"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MinimalHeartSvg({
  className,
  color,
}: {
  className?: string;
  color: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M24 41 C24 41 7 30.6 7 18.2 C7 12.6 11.4 8.5 16.6 8.5 C19.8 8.5 22.5 10.1 24 12.6 C25.5 10.1 28.2 8.5 31.4 8.5 C36.6 8.5 41 12.6 41 18.2 C41 30.6 24 41 24 41 Z"
        fill={color}
        fillOpacity="0.22"
        stroke={color}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Soft, non-intrusive floating minimalist hearts & teddy bears backdrop for Girls mode.
 * Always pointer-events-none and z-0 so touches and text contrast are completely unaffected.
 */
export default function GirlsBackdrop({ mode }: GirlsBackdropProps) {
  if (mode !== "girls") return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Top-right teddy */}
      <div className="absolute top-14 right-3 opacity-[0.17] animate-girls-float-a">
        <MinimalTeddySvg className="w-16 h-16" color="var(--p1)" />
      </div>

      {/* Top-left heart */}
      <div className="absolute top-24 left-4 opacity-[0.18] animate-girls-float-b">
        <MinimalHeartSvg className="w-11 h-11 -rotate-12" color="var(--p2)" />
      </div>

      {/* Upper-mid right heart */}
      <div className="absolute top-[33%] right-6 opacity-[0.15] animate-girls-float-b">
        <MinimalHeartSvg className="w-9 h-9 rotate-12" color="var(--p1)" />
      </div>

      {/* Mid-left teddy */}
      <div className="absolute top-[46%] left-2 opacity-[0.16] animate-girls-float-a">
        <MinimalTeddySvg className="w-14 h-14 -rotate-6" color="var(--p2)" />
      </div>

      {/* Mid-right small heart */}
      <div className="absolute top-[60%] right-4 opacity-[0.16] animate-girls-float-a">
        <MinimalHeartSvg className="w-12 h-12 -rotate-6" color="var(--p2)" />
      </div>

      {/* Lower-left heart */}
      <div className="absolute bottom-32 left-6 opacity-[0.17] animate-girls-float-b">
        <MinimalHeartSvg className="w-10 h-10 rotate-12" color="var(--p1)" />
      </div>

      {/* Bottom-right teddy */}
      <div className="absolute bottom-24 right-5 opacity-[0.16] animate-girls-float-b">
        <MinimalTeddySvg className="w-16 h-16 rotate-6" color="var(--p1)" />
      </div>

      {/* Soft top-center tiny heart */}
      <div className="absolute top-8 left-[44%] opacity-[0.13] animate-girls-float-a">
        <MinimalHeartSvg className="w-7 h-7" color="var(--p1)" />
      </div>

      {/* Soft bottom-center tiny teddy */}
      <div className="absolute bottom-14 left-[36%] opacity-[0.12] animate-girls-float-a">
        <MinimalTeddySvg className="w-11 h-11" color="var(--p2)" />
      </div>
    </div>
  );
}
