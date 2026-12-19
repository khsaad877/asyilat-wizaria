"use client";

import React from "react";
import { MessageCircle, Mic, X } from "lucide-react";
import type { ChatMessageDoc } from "@/lib/types";

interface FloatingMessageBubbleProps {
  message: ChatMessageDoc | null;
  onOpenChat: () => void;
  onDismiss: () => void;
}

/**
 * Floating clickable notification bubble shown when a new chat/voice message arrives while Chat is closed.
 * Matches the active section theme automatically via semantic CSS variables.
 */
export default function FloatingMessageBubble({
  message,
  onOpenChat,
  onDismiss,
}: FloatingMessageBubbleProps) {
  if (!message) return null;

  const isHostSender = message.senderRole === "p1";
  const isAudio = message.type === "audio";
  const preview = isAudio
    ? "رسالة صوتية 🎤"
    : (message.text ?? "").slice(0, 72) +
      ((message.text?.length ?? 0) > 72 ? "..." : "");

  return (
    <div className="fixed bottom-[76px] inset-x-0 z-[48] px-3.5 pointer-events-none">
      <div
        className="max-w-md mx-auto pointer-events-auto rounded-2xl border p-3 backdrop-blur-xl shadow-2xl flex items-center gap-3 transition-all animate-bounce [animation-iteration-count:1] [animation-duration:0.45s]"
        style={{
          background: "var(--surface-card)",
          borderColor: isHostSender ? "var(--p1)" : "var(--p2)",
          boxShadow: isHostSender
            ? "0 10px 28px var(--card-shadow), 0 0 18px var(--p1-glow)"
            : "0 10px 28px var(--card-shadow), 0 0 18px var(--p2-glow)",
        }}
      >
        <button
          type="button"
          onClick={onOpenChat}
          className="flex-1 flex items-center gap-2.5 text-right min-w-0 cursor-pointer"
        >
          <div
            className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              background: isHostSender ? "var(--p1-soft)" : "var(--p2-soft)",
              borderColor: isHostSender
                ? "var(--p1-border)"
                : "var(--p2-border)",
              color: isHostSender ? "var(--p1)" : "var(--p2)",
            }}
          >
            {isAudio ? (
              <Mic className="w-5 h-5" />
            ) : (
              <MessageCircle className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className="text-xs font-black truncate"
                style={{ color: isHostSender ? "var(--p1)" : "var(--p2)" }}
              >
                {message.senderName || (isHostSender ? "المضيف" : "الضيف")}
              </span>
              <span
                className="text-[10px] font-bold"
                style={{ color: "var(--text-muted)" }}
              >
                • اضغط للرد
              </span>
            </div>
            <p
              className="text-xs font-extrabold truncate mt-0.5"
              style={{ color: "var(--text-primary)" }}
            >
              {preview}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="إغلاق الإشعار"
          className="p-1.5 rounded-lg shrink-0 active:scale-90 transition cursor-pointer"
          style={{
            background: "var(--surface-subtle)",
            color: "var(--text-muted)",
          }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
