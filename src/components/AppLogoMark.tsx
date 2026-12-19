"use client";

import React, { useId } from "react";

interface AppLogoMarkProps {
  className?: string;
}

/**
 * Modern geometric twin-card + stylized question-spark emblem.
 * Automatically adapts to every active theme via semantic CSS variables.
 */
export default function AppLogoMark({
  className = "w-16 h-16",
}: AppLogoMarkProps) {
  const uid = useId().replace(/:/g, "");
  const backGradId = `logoBack_${uid}`;
  const frontStrokeId = `logoStroke_${uid}`;

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={backGradId}
          x1="20"
          y1="24"
          x2="82"
          y2="98"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--p1)" />
          <stop offset="100%" stopColor="var(--p2)" />
        </linearGradient>
        <linearGradient
          id={frontStrokeId}
          x1="40"
          y1="24"
          x2="100"
          y2="100"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--p2)" />
          <stop offset="55%" stopColor="var(--p1)" />
          <stop offset="100%" stopColor="var(--accent)" />
        </linearGradient>
      </defs>

      {/* Outer Soft Rounded Tile */}
      <rect
        x="4"
        y="4"
        width="112"
        height="112"
        rx="28"
        fill="var(--surface-card)"
        stroke="var(--border-subtle)"
        strokeWidth="2.5"
      />

      {/* Back Tilted Card */}
      <g transform="rotate(-11 50 62)">
        <rect
          x="22"
          y="25"
          width="52"
          height="68"
          rx="12"
          fill="var(--p1-soft)"
          stroke={`url(#${backGradId})`}
          strokeWidth="3.5"
        />
        <line
          x1="32"
          y1="40"
          x2="49"
          y2="40"
          stroke="var(--p1)"
          strokeOpacity="0.65"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <line
          x1="32"
          y1="48"
          x2="43"
          y2="48"
          stroke="var(--p1)"
          strokeOpacity="0.4"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      {/* Front Overlapping Card */}
      <g transform="rotate(7 70 62)">
        <rect
          x="42"
          y="25"
          width="54"
          height="70"
          rx="13"
          fill="var(--surface-input)"
          stroke={`url(#${frontStrokeId})`}
          strokeWidth="3.8"
        />

        {/* Stylized Question Mark */}
        <path
          d="M59 48 C59 41.5 64 38 69.8 38 C76 38 80.5 42 80.5 47.8 C80.5 52.8 77 55.4 73 57.8 C70 59.6 69 61.5 69 65"
          stroke="var(--text-primary)"
          strokeWidth="6.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 4-Point Geometric Spark as Question Dot */}
        <path
          d="M69 71.5 C69.6 76 71.2 77.6 75.8 78.2 C71.2 78.8 69.6 80.4 69 85 C68.4 80.4 66.8 78.8 62.2 78.2 C66.8 77.6 68.4 76 69 71.5 Z"
          fill="var(--accent)"
        />
      </g>

      {/* Top-Right Accent Spark */}
      <path
        d="M97 18 C97.6 21.5 99 22.9 102.5 23.5 C99 24.1 97.6 25.5 97 29 C96.4 25.5 95 24.1 91.5 23.5 C95 22.9 96.4 21.5 97 18 Z"
        fill="var(--p2)"
      />
    </svg>
  );
}
