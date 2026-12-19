"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { sendQuickReaction, subscribeToReactions } from "@/lib/gameService";
import {
  playNeonClick,
  playReactionPop,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { PlayerId } from "@/lib/types";

interface QuickReactionsProps {
  roomCode: string;
  myRole: PlayerId;
  myName: string;
  unreadChatCount: number;
  onOpenChat: () => void;
}

interface FloatingItem {
  key: string;
  emoji: string;
  senderRole: PlayerId;
  senderName: string;
  leftPercent: number;
}

const REACTION_EMOJIS = ["😂", "🔥", "😳", "🤍", "⚡"] as const;

export default function QuickReactions({
  roomCode,
  myRole,
  myName,
  unreadChatCount,
  onOpenChat,
}: QuickReactionsProps) {
  const [floating, setFloating] = useState<FloatingItem[]>([]);
  const [cooldown, setCooldown] = useState(false);

  const mountedAtRef = useRef<number>(0);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mountedAtRef.current = Date.now();
    seenIdsRef.current.clear();

    const unsub = subscribeToReactions(roomCode, (reaction) => {
      if (reaction.clientTs < mountedAtRef.current - 2500) return;
      if (seenIdsRef.current.has(reaction.id)) return;
      seenIdsRef.current.add(reaction.id);

      const leftPercent = 14 + Math.floor(Math.random() * 72);
      const item: FloatingItem = {
        key: reaction.id,
        emoji: reaction.emoji,
        senderRole: reaction.senderRole,
        senderName: reaction.senderName,
        leftPercent,
      };

      setFloating((prev) => [...prev.slice(-14), item]);
      playReactionPop();
      if (reaction.senderRole !== myRole) {
        triggerHaptic("tap");
      }

      window.setTimeout(() => {
        setFloating((prev) => prev.filter((x) => x.key !== item.key));
      }, 2450);
    });

    return () => unsub();
  }, [roomCode, myRole]);

  const handleSend = async (emoji: string) => {
    if (cooldown) return;
    setCooldown(true);
    triggerHaptic("tap");
    window.setTimeout(() => setCooldown(false), 260);

    try {
      await sendQuickReaction(roomCode, emoji, myRole, myName);
    } catch {
      // Ignore transient write errors
    }
  };

  return (
    <>
      {/* Full-viewport Floating Emoji Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
      >
        {floating.map((item) => {
          const isHostSender = item.senderRole === "p1";
          return (
            <div
              key={item.key}
              style={{ left: `${item.leftPercent}%` }}
              className="absolute bottom-24 -translate-x-1/2 flex flex-col items-center animate-reaction-float"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center text-3xl backdrop-blur-md border shadow-xl"
                style={{
                  background: isHostSender ? "var(--p1-soft)" : "var(--p2-soft)",
                  borderColor: isHostSender ? "var(--p1)" : "var(--p2)",
                }}
              >
                {item.emoji}
              </div>
              {item.senderName && (
                <span
                  className="mt-1 px-2 py-0.5 rounded-full text-[10px] font-black border backdrop-blur-md"
                  style={{
                    background: "var(--surface-card)",
                    borderColor: isHostSender
                      ? "var(--p1-border)"
                      : "var(--p2-border)",
                    color: isHostSender ? "var(--p1)" : "var(--p2)",
                  }}
                >
                  {item.senderName}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Fixed Compact Bottom Dock: 5 Quick Reactions + Live Chat Launcher */}
      <div className="fixed bottom-3 inset-x-0 z-40 px-3 pointer-events-none">
        <div className="max-w-md mx-auto pointer-events-auto cyber-card rounded-full px-2 py-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center justify-around flex-1 gap-0.5">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleSend(emoji)}
                aria-label={`إرسال تفاعل ${emoji}`}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-xl sm:text-2xl hover:scale-110 active:scale-125 transition-transform duration-150 cursor-pointer select-none"
              >
                {emoji}
              </button>
            ))}
          </div>

          <div
            className="w-px h-7 shrink-0"
            style={{ background: "var(--border-subtle)" }}
          />

          {/* Live Room Chat Button with Unread Indicator */}
          <button
            type="button"
            onClick={() => {
              playNeonClick();
              triggerHaptic("tap");
              onOpenChat();
            }}
            aria-label="فتح محادثة الغرفة"
            className="relative h-10 px-3.5 rounded-full font-black text-xs inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition cursor-pointer glow-cyan"
            style={{
              background: "var(--p2)",
              color: "var(--p2-on)",
            }}
          >
            <MessageCircle className="w-4 h-4" />
            <span>شات</span>
            {unreadChatCount > 0 && (
              <span
                className="absolute -top-1.5 -left-1 min-w-[20px] h-5 px-1 rounded-full text-[10px] font-black flex items-center justify-center animate-bounce shadow-md tabular-nums"
                style={{
                  background: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                {unreadChatCount > 9 ? "+9" : unreadChatCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
