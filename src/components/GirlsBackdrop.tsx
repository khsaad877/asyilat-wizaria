"use client";

import React from "react";
import type { RoomMode } from "@/lib/types";

interface ModeBackdropProps {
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
      <circle cx="17" cy="18" r="9" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.5" />
      <circle cx="17" cy="18" r="4" fill={color} fillOpacity="0.32" />
      <circle cx="47" cy="18" r="9" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.5" />
      <circle cx="47" cy="18" r="4" fill={color} fillOpacity="0.32" />
      <circle cx="32" cy="35" r="20" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2.5" />
      <circle cx="25" cy="31" r="2.2" fill={color} />
      <circle cx="39" cy="31" r="2.2" fill={color} />
      <ellipse cx="32" cy="40" rx="7.5" ry="5.5" fill={color} fillOpacity="0.22" />
      <ellipse cx="32" cy="38.2" rx="2.6" ry="1.8" fill={color} />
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

function MinimalCloudSvg({
  className,
  color,
}: {
  className?: string;
  color: string;
}) {
  return (
    <svg
      viewBox="0 0 72 46"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M18 38 H54 C61 38 66 33 66 26.5 C66 20.5 61.5 15.8 55.6 15.3 C53.4 8.2 46.8 3.5 39 3.5 C30.5 3.5 23.4 9.5 21.8 17.5 C14.5 18 9 23.5 9 30.2 C9 34.6 13 38 18 38 Z"
        fill={color}
        fillOpacity="0.2"
        stroke={color}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MinimalStarSvg({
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
        d="M24 5 L29.4 16.8 L42.4 18.4 L32.8 27.2 L35.4 40 L24 33.7 L12.6 40 L15.2 27.2 L5.6 18.4 L18.6 16.8 Z"
        fill={color}
        fillOpacity="0.24"
        stroke={color}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Playful non-intrusive floating SVG backdrop:
 * - Girls mode: minimalist hearts & teddy bears
 * - Kids mode: cheerful clouds & stars
 * Always pointer-events-none and z-0 so touches and text readability are never affected.
 */
export default function ModeBackdrop({ mode }: ModeBackdropProps) {
  if (mode === "girls") {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      >
        <div className="absolute top-14 right-3 opacity-[0.17] animate-girls-float-a">
          <MinimalTeddySvg className="w-16 h-16" color="var(--p1)" />
        </div>
        <div className="absolute top-24 left-4 opacity-[0.18] animate-girls-float-b">
          <MinimalHeartSvg className="w-11 h-11 -rotate-12" color="var(--p2)" />
        </div>
        <div className="absolute top-[33%] right-6 opacity-[0.15] animate-girls-float-b">
          <MinimalHeartSvg className="w-9 h-9 rotate-12" color="var(--p1)" />
        </div>
        <div className="absolute top-[46%] left-2 opacity-[0.16] animate-girls-float-a">
          <MinimalTeddySvg className="w-14 h-14 -rotate-6" color="var(--p2)" />
        </div>
        <div className="absolute top-[60%] right-4 opacity-[0.16] animate-girls-float-a">
          <MinimalHeartSvg className="w-12 h-12 -rotate-6" color="var(--p2)" />
        </div>
        <div className="absolute bottom-32 left-6 opacity-[0.17] animate-girls-float-b">
          <MinimalHeartSvg className="w-10 h-10 rotate-12" color="var(--p1)" />
        </div>
        <div className="absolute bottom-24 right-5 opacity-[0.16] animate-girls-float-b">
          <MinimalTeddySvg className="w-16 h-16 rotate-6" color="var(--p1)" />
        </div>
        <div className="absolute top-8 left-[44%] opacity-[0.13] animate-girls-float-a">
          <MinimalHeartSvg className="w-7 h-7" color="var(--p1)" />
        </div>
        <div className="absolute bottom-14 left-[36%] opacity-[0.12] animate-girls-float-a">
          <MinimalTeddySvg className="w-11 h-11" color="var(--p2)" />
        </div>
      </div>
    );
  }

  if (mode === "kids") {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      >
        <div className="absolute top-12 right-3 opacity-[0.22] animate-girls-float-a">
          <MinimalCloudSvg className="w-20 h-12" color="var(--p1)" />
        </div>
        <div className="absolute top-24 left-4 opacity-[0.24] animate-girls-float-b">
          <MinimalStarSvg className="w-11 h-11 -rotate-12" color="var(--p2)" />
        </div>
        <div className="absolute top-[35%] right-5 opacity-[0.20] animate-girls-float-b">
          <MinimalStarSvg className="w-9 h-9 rotate-12" color="var(--accent)" />
        </div>
        <div className="absolute top-[48%] left-2 opacity-[0.19] animate-girls-float-a">
          <MinimalCloudSvg className="w-18 h-11" color="var(--p1)" />
        </div>
        <div className="absolute top-[64%] right-4 opacity-[0.22] animate-girls-float-a">
          <MinimalStarSvg className="w-12 h-12 rotate-6" color="var(--p2)" />
        </div>
        <div className="absolute bottom-32 left-5 opacity-[0.22] animate-girls-float-b">
          <MinimalStarSvg className="w-10 h-10 -rotate-12" color="var(--accent)" />
        </div>
        <div className="absolute bottom-24 right-4 opacity-[0.20] animate-girls-float-b">
          <MinimalCloudSvg className="w-20 h-12" color="var(--p1)" />
        </div>
        <div className="absolute top-8 left-[42%] opacity-[0.18] animate-girls-float-a">
          <MinimalStarSvg className="w-8 h-8" color="var(--accent)" />
        </div>
      </div>
    );
  }

  return null;
}
