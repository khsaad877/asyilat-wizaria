"use client";

import React, { useEffect, useRef, useState } from "react";
import { sendQuickReaction, subscribeToReactions } from "@/lib/gameService";
import { playReactionPop, triggerHaptic } from "@/lib/soundEffects";
import type { PlayerId } from "@/lib/types";

interface QuickReactionsProps {
  roomCode: string;
  myRole: PlayerId;
  myName: string;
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
}: QuickReactionsProps) {
  const [floating, setFloating] = useState<FloatingItem[]>([]);
  const [cooldown, setCooldown] = useState(false);

  const mountedAtRef = useRef<number>(0);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mountedAtRef.current = Date.now();
    seenIdsRef.current.clear();

    const unsub = subscribeToReactions(roomCode, (reaction) => {
      // Ignore historical reactions created before joining/refreshing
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
        {floating.map((item) => (
          <div
            key={item.key}
            style={{ left: `${item.leftPercent}%` }}
            className="absolute bottom-24 -translate-x-1/2 flex flex-col items-center animate-reaction-float"
          >
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center text-3xl backdrop-blur-md border ${
                item.senderRole === "p1"
                  ? "bg-[#FF007F]/20 border-[#FF007F]/70 shadow-[0_0_24px_rgba(255,0,127,0.5)]"
                  : "bg-[#00F0FF]/20 border-[#00F0FF]/70 shadow-[0_0_24px_rgba(0,240,255,0.5)]"
              }`}
            >
              {item.emoji}
            </div>
            {item.senderName && (
              <span
                className={`mt-1 px-2 py-0.5 rounded-full text-[10px] font-black border backdrop-blur-md ${
                  item.senderRole === "p1"
                    ? "bg-[#06060E]/85 border-[#FF007F]/50 text-[#FF007F]"
                    : "bg-[#06060E]/85 border-[#00F0FF]/50 text-[#00F0FF]"
                }`}
              >
                {item.senderName}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Fixed Compact Bottom Reaction Dock */}
      <div className="fixed bottom-3 inset-x-0 z-40 px-3 pointer-events-none">
        <div className="max-w-sm mx-auto pointer-events-auto cyber-card rounded-full px-2.5 py-1.5 flex items-center justify-around gap-1 border-[#00F0FF]/35 shadow-[0_8px_28px_rgba(0,0,0,0.65),0_0_18px_rgba(0,240,255,0.14)]">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleSend(emoji)}
              aria-label={`إرسال تفاعل ${emoji}`}
              className="w-11 h-11 rounded-full flex items-center justify-center text-2xl hover:bg-white/10 active:scale-125 transition-transform duration-150 cursor-pointer select-none"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
