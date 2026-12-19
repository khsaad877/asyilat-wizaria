"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  LayoutGrid,
  RotateCcw,
  Sparkles,
  UserRound,
} from "lucide-react";
import CyberLogo from "@/components/CyberLogo";
import GameMenu from "@/components/GameMenu";
import QuickReactions from "@/components/QuickReactions";
import RoomHeader from "@/components/RoomHeader";
import WaitingLobby from "@/components/WaitingLobby";
import MemoryGame from "@/components/games/MemoryGame";
import MindMeldGame from "@/components/games/MindMeldGame";
import TruthDareGame from "@/components/games/TruthDareGame";
import WhoIsMoreGame from "@/components/games/WhoIsMoreGame";
import WouldYouRatherGame from "@/components/games/WouldYouRatherGame";
import XOGame from "@/components/games/XOGame";
import { GAMES_CATALOG } from "@/lib/couplesData";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  checkRoomAccess,
  hostResetCurrentGame,
  hostReturnToMenu,
  hostSelectGame,
  joinRoomAsGuest,
  normalizeRoomCode,
  subscribeToPlayers,
  subscribeToRoom,
} from "@/lib/gameService";
import { loadRoomSession, saveRoomSession } from "@/lib/session";
import {
  playNeonClick,
  playTurnChime,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { GameMode, PlayerDoc, PlayerId, RoomDoc } from "@/lib/types";

interface RoomClientProps {
  rawCode: string;
}

type AccessPhase =
  | { kind: "loading" }
  | { kind: "blocked"; title: string; message: string }
  | { kind: "quick_join"; hostName: string }
  | { kind: "authorized"; role: PlayerId; name: string };

export default function RoomClient({ rawCode }: RoomClientProps) {
  const roomCode = normalizeRoomCode(rawCode);

  const [phase, setPhase] = useState<AccessPhase>({ kind: "loading" });
  const [room, setRoom] = useState<RoomDoc | null>(null);
  const [players, setPlayers] = useState<{
    p1: PlayerDoc | null;
    p2: PlayerDoc | null;
  }>({ p1: null, p2: null });

  const [quickGuestName, setQuickGuestName] = useState("");
  const [quickJoinError, setQuickJoinError] = useState<string | null>(null);
  const [quickJoining, setQuickJoining] = useState(false);

  const [busyMode, setBusyMode] = useState<GameMode | null>(null);
  const [hostActionBusy, setHostActionBusy] = useState(false);

  const prevTurnKeyRef = useRef<string | null>(null);

  // Step 1: Verify room access & restore saved localStorage session on mount / refresh
  useEffect(() => {
    let cancelled = false;

    async function verifyAccess() {
      if (!isFirebaseConfigured()) {
        if (!cancelled) {
          setPhase({
            kind: "blocked",
            title: "إعدادات Firebase غير مكتملة",
            message:
              "يرجى إضافة مفاتيح Firebase داخل ملف .env.local ثم إعادة تشغيل التطبيق.",
          });
        }
        return;
      }

      if (roomCode.length !== 4) {
        if (!cancelled) {
          setPhase({
            kind: "blocked",
            title: "تعذر فتح الغرفة",
            message: "رقم الغرفة غير صحيح أو غير موجود",
          });
        }
        return;
      }

      try {
        const saved = loadRoomSession(roomCode);
        const access = await checkRoomAccess(roomCode, saved);
        if (cancelled) return;

        if (access.status === "not_found") {
          setPhase({
            kind: "blocked",
            title: "الغرفة غير موجودة",
            message: access.message,
          });
        } else if (access.status === "full") {
          setPhase({
            kind: "blocked",
            title: "الغرفة ممتلئة",
            message: access.message,
          });
        } else if (access.status === "can_join_as_guest") {
          setPhase({
            kind: "quick_join",
            hostName: access.hostName,
          });
        } else {
          saveRoomSession(roomCode, access.role, access.name);
          setPhase({
            kind: "authorized",
            role: access.role,
            name: access.name,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setPhase({
            kind: "blocked",
            title: "خطأ في الاتصال",
            message:
              err instanceof Error
                ? err.message
                : "تعذر الاتصال بقاعدة البيانات حالياً",
          });
        }
      }
    }

    void verifyAccess();
    return () => {
      cancelled = true;
    };
  }, [roomCode]);

  // Step 2: Subscribe in real time once authorized
  useEffect(() => {
    if (phase.kind !== "authorized") return;

    const unsubRoom = subscribeToRoom(
      roomCode,
      (roomData) => {
        if (!roomData) {
          setPhase({
            kind: "blocked",
            title: "الغرفة غير موجودة",
            message: "رقم الغرفة غير صحيح أو غير موجود",
          });
          return;
        }
        setRoom(roomData);
      },
      (err) => {
        setPhase({
          kind: "blocked",
          title: "انقطع الاتصال اللحظي",
          message: err.message,
        });
      }
    );

    const unsubPlayers = subscribeToPlayers(
      roomCode,
      (playerMap) => {
        setPlayers(playerMap);
      },
      () => {
        // Handled alongside room listener
      }
    );

    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }, [phase.kind, roomCode]);

  // Feature 2: Haptic + Turn chime when it becomes this player's turn in turn-based games
  useEffect(() => {
    if (phase.kind !== "authorized" || !room || room.status !== "active") return;
    const isTurnBased =
      room.mode === "xo" ||
      room.mode === "truth_dare" ||
      room.mode === "memory";
    if (!isTurnBased) {
      prevTurnKeyRef.current = null;
      return;
    }

    const turnKey = `${room.mode}:${room.currentTurn}`;
    if (
      prevTurnKeyRef.current !== null &&
      prevTurnKeyRef.current !== turnKey &&
      room.currentTurn === phase.role
    ) {
      playTurnChime();
      triggerHaptic("turn");
    }
    prevTurnKeyRef.current = turnKey;
  }, [phase, room]);

  const handleQuickGuestJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickJoinError(null);
    playNeonClick();
    triggerHaptic("tap");
    const clean = quickGuestName.trim();
    if (!clean) {
      setQuickJoinError("يرجى إدخال اسمك أولاً");
      return;
    }

    setQuickJoining(true);
    try {
      const saved = loadRoomSession(roomCode);
      const joined = await joinRoomAsGuest(roomCode, clean, saved);
      saveRoomSession(joined.roomCode, joined.role, joined.name);
      setPhase({
        kind: "authorized",
        role: joined.role,
        name: joined.name,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "تعذر الانضمام إلى الغرفة";
      if (
        msg === "الغرفة مكتملة بالفعل" ||
        msg === "رقم الغرفة غير صحيح أو غير موجود"
      ) {
        setPhase({
          kind: "blocked",
          title: "تعذر الدخول",
          message: msg,
        });
      } else {
        setQuickJoinError(msg);
      }
    } finally {
      setQuickJoining(false);
    }
  };

  const handleSelectGame = async (mode: Exclude<GameMode, "menu">) => {
    if (phase.kind !== "authorized" || phase.role !== "p1" || !room) return;
    playNeonClick();
    triggerHaptic("tap");
    setBusyMode(mode);
    try {
      await hostSelectGame(roomCode, mode, room.gameState);
    } finally {
      setBusyMode(null);
    }
  };

  const handleReturnToMenu = async () => {
    if (phase.kind !== "authorized" || phase.role !== "p1" || hostActionBusy) {
      return;
    }
    playNeonClick();
    triggerHaptic("tap");
    setHostActionBusy(true);
    try {
      await hostReturnToMenu(roomCode);
    } finally {
      setHostActionBusy(false);
    }
  };

  const handleResetGame = async () => {
    if (
      phase.kind !== "authorized" ||
      phase.role !== "p1" ||
      !room ||
      room.mode === "menu" ||
      hostActionBusy
    ) {
      return;
    }
    playNeonClick();
    triggerHaptic("tap");
    setHostActionBusy(true);
    try {
      await hostResetCurrentGame(roomCode, room.mode, room.gameState);
    } finally {
      setHostActionBusy(false);
    }
  };

  // --- LOADING STATE ---
  if (phase.kind === "loading" || (phase.kind === "authorized" && !room)) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl border-2 border-[#00F0FF]/50 border-t-[#FF007F] animate-spin shadow-[0_0_24px_rgba(0,240,255,0.28)]" />
        <p className="text-sm font-bold text-[#98A2C3]">
          جاري الاتصال بالغرفة {roomCode || "..."} لحظياً...
        </p>
      </main>
    );
  }

  // --- BLOCKED / ERROR STATE ---
  if (phase.kind === "blocked") {
    return (
      <main className="flex-1 max-w-md mx-auto w-full px-4 py-12 flex flex-col items-center justify-center">
        <div className="cyber-card-pink rounded-3xl p-6 w-full text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FF007F]/15 border border-[#FF007F]/50 flex items-center justify-center text-[#FF007F]">
            <AlertOctagon className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-black text-white">{phase.title}</h1>
            <p className="text-sm font-bold text-[#FF007F] leading-relaxed">
              {phase.message}
            </p>
          </div>
          <Link
            href="/"
            className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-sm inline-flex items-center justify-center gap-2 glow-cyan hover:brightness-110 transition"
          >
            <ArrowRight className="w-4 h-4" />
            العودة للصفحة الرئيسية
          </Link>
        </div>
      </main>
    );
  }

  // --- QUICK JOIN VIA DIRECT INVITE LINK ---
  if (phase.kind === "quick_join") {
    return (
      <main className="flex-1 max-w-md mx-auto w-full px-4 py-10 flex flex-col justify-center space-y-6">
        <CyberLogo size="md" showSubtitle={false} />

        <form
          onSubmit={handleQuickGuestJoin}
          className="cyber-card rounded-3xl p-6 space-y-5"
        >
          <div className="text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCEE0A]/15 border border-[#FCEE0A]/45 text-[#FCEE0A] text-xs font-extrabold tabular-nums">
              غرفة رقم {roomCode}
            </div>
            <h2 className="text-xl font-black text-white">
              {phase.hostName} ينتظرك بالداخل! ⚡
            </h2>
            <p className="text-xs text-[#98A2C3]">
              اكتب اسمك للانضمام فوراً كضيف (P2)
            </p>
          </div>

          <div className="relative">
            <UserRound className="w-4 h-4 text-[#00F0FF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              maxLength={24}
              autoFocus
              value={quickGuestName}
              onChange={(e) => setQuickGuestName(e.target.value)}
              placeholder="اكتب اسمك هنا..."
              className="w-full pr-10 pl-4 py-3.5 rounded-2xl bg-[#06060E]/90 border border-[#00F0FF]/45 text-white placeholder-[#98A2C3]/60 font-bold text-base focus:outline-none focus:border-[#00F0FF] transition"
            />
          </div>

          {quickJoinError && (
            <div className="rounded-xl p-3 bg-[#FF007F]/15 border border-[#FF007F]/60 text-[#FF007F] text-xs font-extrabold text-center">
              {quickJoinError}
            </div>
          )}

          <button
            type="submit"
            disabled={quickJoining}
            className="w-full py-3.5 px-4 rounded-2xl bg-[#00F0FF] text-[#06060E] font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 disabled:opacity-60 active:scale-[0.98] transition cursor-pointer"
          >
            <Sparkles className="w-5 h-5" />
            {quickJoining ? "جاري الدخول..." : "انضمام كضيف الآن"}
          </button>

          <Link
            href="/"
            className="block text-center text-xs font-bold text-[#98A2C3] hover:text-white transition"
          >
            العودة للصفحة الرئيسية
          </Link>
        </form>
      </main>
    );
  }

  // --- AUTHORIZED LIVE ROOM ---
  const activeRoom = room!;
  const myRole = phase.role;
  const myName =
    (myRole === "p1" ? players.p1?.name : players.p2?.name) || phase.name;
  const isHost = myRole === "p1";
  const currentGameMeta = GAMES_CATALOG.find((g) => g.id === activeRoom.mode);

  return (
    <div className="flex-1 flex flex-col min-h-dvh">
      <RoomHeader
        roomCode={roomCode}
        room={activeRoom}
        myRole={myRole}
        players={players}
      />

      {activeRoom.status === "waiting" ? (
        <main className="flex-1 flex items-center justify-center">
          <WaitingLobby
            roomCode={activeRoom.guestCode || roomCode}
            hostName={players.p1?.name || activeRoom.hostName}
          />
        </main>
      ) : (
        <main className="flex-1 w-full max-w-lg mx-auto px-3.5 py-5 pb-24 space-y-4">
          {/* Active Game Header + HOST-ONLY Controls */}
          {activeRoom.mode !== "menu" && (
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-[#98A2C3]">
                  اللعبة الجارية
                </span>
                <h1 className="text-lg font-black text-white truncate">
                  {currentGameMeta?.title ?? "تحدي وزاري"}
                </h1>
              </div>

              {/* Strictly visible ONLY to Host (p1) */}
              {isHost && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={hostActionBusy}
                    onClick={handleResetGame}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0E0E1F] border border-[#FCEE0A]/45 text-[#FCEE0A] text-xs font-extrabold hover:bg-[#FCEE0A]/15 active:scale-95 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    إعادة الجولة
                  </button>

                  <button
                    type="button"
                    disabled={hostActionBusy}
                    onClick={handleReturnToMenu}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FF007F]/15 border border-[#FF007F]/55 text-[#FF007F] text-xs font-extrabold hover:bg-[#FF007F]/25 active:scale-95 transition cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    القائمة
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Render Menu or Selected Realtime Game */}
          {activeRoom.mode === "menu" && (
            <GameMenu
              isHost={isHost}
              hostName={players.p1?.name || activeRoom.hostName}
              busyMode={busyMode}
              onSelectGame={handleSelectGame}
            />
          )}

          {activeRoom.mode === "xo" && (
            <XOGame
              roomCode={roomCode}
              room={activeRoom}
              myRole={myRole}
              players={players}
            />
          )}

          {activeRoom.mode === "who_is_more" && (
            <WhoIsMoreGame
              roomCode={roomCode}
              room={activeRoom}
              myRole={myRole}
              players={players}
            />
          )}

          {activeRoom.mode === "would_you_rather" && (
            <WouldYouRatherGame
              roomCode={roomCode}
              room={activeRoom}
              myRole={myRole}
              players={players}
            />
          )}

          {activeRoom.mode === "truth_dare" && (
            <TruthDareGame
              roomCode={roomCode}
              room={activeRoom}
              myRole={myRole}
              players={players}
            />
          )}

          {activeRoom.mode === "memory" && (
            <MemoryGame
              roomCode={roomCode}
              room={activeRoom}
              myRole={myRole}
              players={players}
            />
          )}

          {activeRoom.mode === "mind_meld" && (
            <MindMeldGame
              roomCode={roomCode}
              room={activeRoom}
              myRole={myRole}
              players={players}
            />
          )}
        </main>
      )}

      {/* Realtime Floating Quick Reactions Bar */}
      <QuickReactions roomCode={roomCode} myRole={myRole} myName={myName} />
    </div>
  );
}
