"use client";

import React from "react";
import { RefreshCw, Sparkles } from "lucide-react";

interface ExhaustedDeckCardProps {
  title: string;
  isHost: boolean;
  busy?: boolean;
  onReset: () => void;
}

/**
 * Shown when every question in the current category/intensity has been played (zero repeats!)
 */
export default function ExhaustedDeckCard({
  title,
  isHost,
  busy = false,
  onReset,
}: ExhaustedDeckCardProps) {
  return (
    <div className="cyber-card-yellow rounded-3xl p-6 text-center space-y-4">
      <div
        className="w-14 h-14 mx-auto rounded-2xl border flex items-center justify-center"
        style={{
          background: "var(--accent-soft)",
          borderColor: "var(--accent-border)",
          color: "var(--accent)",
        }}
      >
        <Sparkles className="w-7 h-7" />
      </div>

      <div className="space-y-1.5">
        <h3
          className="text-xl font-black"
          style={{ color: "var(--text-primary)" }}
        >
          ما شاء الله! خلّصتم كل {title} 🎉
        </h3>
        <p
          className="text-xs leading-relaxed max-w-xs mx-auto"
          style={{ color: "var(--text-muted)" }}
        >
          لأننا نمنع تكرار الأسئلة اللي لعبتموها سابقاً، وصلتم لآخر سؤال متاح في
          هذا التصنيف. يمكنكم تجديد السجل والبدء من جديد بضغطة زر!
        </p>
      </div>

      {isHost ? (
        <button
          type="button"
          disabled={busy}
          onClick={onReset}
          className="w-full py-3.5 px-4 rounded-2xl font-black text-sm inline-flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer disabled:opacity-55"
          style={{
            background: "var(--p2)",
            color: "var(--p2-on)",
          }}
        >
          <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`} />
          {busy ? "جاري التجديد..." : "تجديد / إعادة ضبط الأسئلة"}
        </button>
      ) : (
        <p
          className="text-xs font-extrabold"
          style={{ color: "var(--accent)" }}
        >
          بانتظار المضيف يضغط «تجديد الأسئلة» للبدء من جديد...
        </p>
      )}
    </div>
  );
}
