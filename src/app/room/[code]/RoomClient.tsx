"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  LayoutGrid,
  PauseCircle,
  Play,
  RotateCcw,
  Sparkles,
  UserRound,
} from "lucide-react";
import CyberLogo from "@/components/CyberLogo";
import FloatingMessageBubble from "@/components/FloatingMessageBubble";
import GameMenu from "@/components/GameMenu";
import GirlsBackdrop from "@/components/GirlsBackdrop";
import QuickReactions from "@/components/QuickReactions";
import RoomCallManager from "@/components/RoomCallManager";
import RoomChat from "@/components/RoomChat";
import RoomHeader from "@/components/RoomHeader";
import WaitingLobby from "@/components/WaitingLobby";
import BusCompleteGame from "@/components/games/BusCompleteGame";
import GeneralCultureGame from "@/components/games/GeneralCultureGame";
import MemoryGame from "@/components/games/MemoryGame";
import MindMeldGame from "@/components/games/MindMeldGame";
import QuickTriviaGame from "@/components/games/QuickTriviaGame";
import RiddlesGame from "@/components/games/RiddlesGame";
import TruthDareGame from "@/components/games/TruthDareGame";
import WhoIsMoreGame from "@/components/games/WhoIsMoreGame";
import WouldYouRatherGame from "@/components/games/WouldYouRatherGame";
import XOGame from "@/components/games/XOGame";
import { GAMES_CATALOG } from "@/lib/couplesData";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  checkRoomAccess,
  getRoomModePreview,
  hostResetCurrentGame,
  hostReturnToMenu,
  hostSelectGame,
  hostToggleEmbarrassingMode,
  joinRoomAsGuest,
  normalizeRoomCode,
  subscribeToPlayers,
  subscribeToRoom,
  toggleRoomPause,
  updatePlayerPresence,
  type PlayersSnapshot,
} from "@/lib/gameService";
import { resolveRoomMode } from "@/lib/modeData";
import { loadRoomSession, saveRoomSession } from "@/lib/session";
import {
  playNeonClick,
  playTurnChime,
  triggerHaptic,
} from "@/lib/soundEffects";
import { getMaxPlayersForMode, useModeTheme } from "@/lib/themes";
import {
  getLocalUsedIds,
  getQuestionBucketKey,
  syncLocalResetVersion,
} from "@/lib/usedQuestions";
import type {
  CallType,
  ChatMessageDoc,
  GameMode,
  PlayerId,
  PresenceStatus,
  QuestionCategory,
  RoomDoc,
  RoomMode,
} from "@/lib/types";

interface RoomClientProps {
  rawCode: string;
}

type AccessPhase =
  | { kind: "loading" }
  | { kind: "blocked"; title: string; message: string }
  | {
      kind: "quick_join";
      hostName: string;
      roomMode: RoomMode;
      currentCount: number;
      maxPlayers: number;
    }
  | { kind: "authorized"; role: PlayerId; name: string };

function mapGameModeToCategory(mode: GameMode): QuestionCategory | null {
  if (mode === "who_is_more") return "who_is_more";
  if (mode === "would_you_rather") return "would_you_rather";
  if (mode === "mind_meld") return "mind_meld";
  if (mode === "riddles") return "riddles";
  if (mode === "quick_trivia") return "quick_trivia";
  if (mode === "general_culture") return "general_culture";
  if (mode === "bus_complete") return "bus_complete";
  return null;
}

function isPartyCategory(cat: QuestionCategory): boolean {
  return (
    cat === "riddles" ||
    cat === "quick_trivia" ||
    cat === "general_culture" ||
    cat === "bus_complete"
  );
}

export default function RoomClient({ rawCode }: RoomClientProps) {
  const roomCode = normalizeRoomCode(rawCode);

  const [phase, setPhase] = useState<AccessPhase>({ kind: "loading" });
  const [room, setRoom] = useState<RoomDoc | null>(null);
  const [playersSnap, setPlayersSnap] = useState<PlayersSnapshot>({
    map: {},
    list: [],
  });

  const [quickGuestName, setQuickGuestName] = useState("");
  const [quickJoinError, setQuickJoinError] = useState<string | null>(null);
  const [quickJoining, setQuickJoining] = useState(false);

  const [busyMode, setBusyMode] = useState<GameMode | null>(null);
  const [hostActionBusy, setHostActionBusy] = useState(false);
  const [togglingEmbarrassing, setTogglingEmbarrassing] = useState(false);
  const [pauseBusy, setPauseBusy] = useState(false);

  // Realtime Room Chat Drawer & Floating Message Bubble state
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [floatingBubbleMsg, setFloatingBubbleMsg] =
    useState<ChatMessageDoc | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  // Mesh WebRTC Voice & Video Call trigger state
  const [callTrigger, setCallTrigger] = useState<{
    id: number;
    type: CallType;
  } | null>(null);
  const [callActive, setCallActive] = useState(false);

  const prevTurnKeyRef = useRef<string | null>(null);
  const lastPresenceRef = useRef<PresenceStatus | null>(null);

  const activeRoomMode: RoomMode = room
    ? resolveRoomMode(room.roomMode)
    : phase.kind === "quick_join"
      ? phase.roomMode
      : "couples";

  const embarrassingMode =
    activeRoomMode === "kids" ? false : Boolean(room?.embarrassingMode);
  const isPaused = Boolean(room?.isPaused);

  useModeTheme(activeRoomMode);

  // Sync localStorage reset versions whenever Host refreshes an exhausted category
  useEffect(() => {
    const versions = room?.gameState.resetVersions;
    if (!versions) return;
    Object.entries(versions).forEach(([bucketKey, ver]) => {
      syncLocalResetVersion(bucketKey, ver);
    });
  }, [room?.gameState.resetVersions]);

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
          const previewMode = (await getRoomModePreview(roomCode)) ?? "couples";
          if (!cancelled) {
            setPhase({
              kind: "quick_join",
              hostName: access.hostName,
              roomMode: previewMode,
              currentCount: access.currentCount,
              maxPlayers: access.maxPlayers,
            });
          }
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
      (snapshot) => {
        setPlayersSnap(snapshot);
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

  // Real-time Presence & Away Tracker
  useEffect(() => {
    if (phase.kind !== "authorized") return;
    const myRole = phase.role;

    const pushPresence = (status: PresenceStatus) => {
      if (lastPresenceRef.current === status) return;
      lastPresenceRef.current = status;
      void updatePlayerPresence(roomCode, myRole, status);
    };

    const handleVisibility = () => {
      pushPresence(document.hidden ? "away" : "online");
    };
    const handleFocus = () => pushPresence("online");
    const handleBlur = () => pushPresence("away");
    const handleLeave = () => pushPresence("away");

    pushPresence(document.hidden ? "away" : "online");

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("pagehide", handleLeave);
    window.addEventListener("beforeunload", handleLeave);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("pagehide", handleLeave);
      window.removeEventListener("beforeunload", handleLeave);
      lastPresenceRef.current = null;
      void updatePlayerPresence(roomCode, myRole, "away");
    };
  }, [phase, roomCode]);

  // Turn chime & haptic when it becomes this player's turn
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

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
      }
    };
  }, []);

  const handleUnreadChange = useCallback((count: number) => {
    setUnreadChatCount(count);
  }, []);

  const handleIncomingWhenClosed = useCallback((msg: ChatMessageDoc) => {
    setFloatingBubbleMsg(msg);
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    bubbleTimerRef.current = window.setTimeout(() => {
      setFloatingBubbleMsg(null);
    }, 4500);
  }, []);

  const handleOpenChat = useCallback(() => {
    setFloatingBubbleMsg(null);
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    setChatOpen(true);
  }, []);

  const handleStartCall = useCallback((type: CallType) => {
    setCallTrigger({ id: Date.now(), type });
  }, []);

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

  const handleTogglePause = async () => {
    if (phase.kind !== "authorized" || !room || pauseBusy) return;
    playNeonClick();
    triggerHaptic("tap");
    setPauseBusy(true);
    try {
      const actorName = playersSnap.map[phase.role]?.name || phase.name;
      await toggleRoomPause(roomCode, !isPaused, actorName, phase.role);
    } finally {
      setPauseBusy(false);
    }
  };

  const handleSelectGame = async (mode: Exclude<GameMode, "menu">) => {
    if (phase.kind !== "authorized" || phase.role !== "p1" || !room) return;
    playNeonClick();
    triggerHaptic("tap");
    setBusyMode(mode);
    try {
      const cat = mapGameModeToCategory(mode);
      const useEmbarrassing =
        cat && !isPartyCategory(cat) ? embarrassingMode : false;
      const clientUsed = cat
        ? getLocalUsedIds(
            getQuestionBucketKey(activeRoomMode, useEmbarrassing, cat)
          )
        : [];
      await hostSelectGame(
        roomCode,
        mode,
        room.gameState,
        activeRoomMode,
        embarrassingMode,
        clientUsed
      );
    } finally {
      setBusyMode(null);
    }
  };

  const handleToggleEmbarrassing = async (nextEnabled: boolean) => {
    if (
      phase.kind !== "authorized" ||
      phase.role !== "p1" ||
      !room ||
      activeRoomMode === "kids" ||
      togglingEmbarrassing
    ) {
      return;
    }
    playNeonClick();
    triggerHaptic("tap");
    setTogglingEmbarrassing(true);
    try {
      const cat = mapGameModeToCategory(room.mode);
      const clientUsed =
        cat && !isPartyCategory(cat)
          ? getLocalUsedIds(
              getQuestionBucketKey(activeRoomMode, nextEnabled, cat)
            )
          : [];
      await hostToggleEmbarrassingMode(roomCode, nextEnabled, clientUsed);
    } finally {
      setTogglingEmbarrassing(false);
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
      const cat = mapGameModeToCategory(room.mode);
      const useEmbarrassing =
        cat && !isPartyCategory(cat) ? embarrassingMode : false;
      const clientUsed = cat
        ? getLocalUsedIds(
            getQuestionBucketKey(activeRoomMode, useEmbarrassing, cat)
          )
        : [];
      await hostResetCurrentGame(
        roomCode,
        room.mode,
        room.gameState,
        activeRoomMode,
        embarrassingMode,
        clientUsed
      );
    } finally {
      setHostActionBusy(false);
    }
  };

  // --- LOADING STATE ---
  if (phase.kind === "loading" || (phase.kind === "authorized" && !room)) {
    return (
      <>
        <GirlsBackdrop mode={activeRoomMode} />
        <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-16 text-center space-y-4">
          <div
            className="w-14 h-14 rounded-2xl border-2 animate-spin"
            style={{
              borderColor: "var(--p2-border)",
              borderTopColor: "var(--p1)",
            }}
          />
          <p
            className="text-sm font-bold"
            style={{ color: "var(--text-muted)" }}
          >
            جاري الاتصال بالغرفة {roomCode || "..."} لحظياً...
          </p>
        </main>
      </>
    );
  }

  // --- BLOCKED / ERROR STATE ---
  if (phase.kind === "blocked") {
    return (
      <main className="relative z-10 flex-1 max-w-md mx-auto w-full px-4 py-12 flex flex-col items-center justify-center">
        <div className="cyber-card-pink rounded-3xl p-6 w-full text-center space-y-5">
          <div
            className="w-16 h-16 mx-auto rounded-2xl border flex items-center justify-center"
            style={{
              background: "var(--p1-soft)",
              borderColor: "var(--p1-border)",
              color: "var(--p1)",
            }}
          >
            <AlertOctagon className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h1
              className="text-xl font-black"
              style={{ color: "var(--text-primary)" }}
            >
              {phase.title}
            </h1>
            <p
              className="text-sm font-bold leading-relaxed"
              style={{ color: "var(--p1)" }}
            >
              {phase.message}
            </p>
          </div>
          <Link
            href="/"
            className="w-full py-3.5 px-4 rounded-2xl font-black text-sm inline-flex items-center justify-center gap-2 glow-cyan hover:brightness-110 transition"
            style={{
              background: "var(--p2)",
              color: "var(--p2-on)",
            }}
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
      <>
        <GirlsBackdrop mode={phase.roomMode} />
        <main className="relative z-10 flex-1 max-w-md mx-auto w-full px-4 py-10 flex flex-col justify-center space-y-6">
          <CyberLogo size="md" showSubtitle={false} mode={phase.roomMode} />

          <form
            onSubmit={handleQuickGuestJoin}
            className="cyber-card rounded-3xl p-6 space-y-5"
          >
            <div className="text-center space-y-1.5">
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold tabular-nums"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--accent)",
                }}
              >
                غرفة رقم {roomCode} • {phase.currentCount}/{phase.maxPlayers}{" "}
                لاعبين
              </div>
              <h2
                className="text-xl font-black"
                style={{ color: "var(--text-primary)" }}
              >
                {phase.hostName} ينتظرك بالداخل! ⚡
              </h2>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                اكتب اسمك للانضمام فوراً للغرفة
              </p>
            </div>

            <div className="relative">
              <UserRound
                className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--p2)" }}
              />
              <input
                type="text"
                maxLength={24}
                autoFocus
                value={quickGuestName}
                onChange={(e) => setQuickGuestName(e.target.value)}
                placeholder="اكتب اسمك هنا..."
                className="w-full pr-10 pl-4 py-3.5 rounded-2xl border font-bold text-base focus:outline-none transition"
                style={{
                  background: "var(--surface-input)",
                  borderColor: "var(--p2-border)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            {quickJoinError && (
              <div
                className="rounded-xl p-3 border text-xs font-extrabold text-center"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }}
              >
                {quickJoinError}
              </div>
            )}

            <button
              type="submit"
              disabled={quickJoining}
              className="w-full py-3.5 px-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 glow-cyan hover:brightness-110 disabled:opacity-60 active:scale-[0.98] transition cursor-pointer"
              style={{
                background: "var(--p2)",
                color: "var(--p2-on)",
              }}
            >
              <Sparkles className="w-5 h-5" />
              {quickJoining ? "جاري الدخول..." : "انضمام الآن"}
            </button>

            <Link
              href="/"
              className="block text-center text-xs font-bold transition"
              style={{ color: "var(--text-muted)" }}
            >
              العودة للصفحة الرئيسية
            </Link>
          </form>
        </main>
      </>
    );
  }

  // --- AUTHORIZED LIVE ROOM ---
  const activeRoom = room!;
  const myRole = phase.role;
  const playerList = playersSnap.list;
  const myName = playersSnap.map[myRole]?.name || phase.name;
  const hostName = playersSnap.map.p1?.name || activeRoom.hostName || "المضيف";
  const maxPlayers =
    activeRoom.maxPlayers ?? getMaxPlayersForMode(activeRoomMode);
  const isDuoRoom = maxPlayers <= 2;

  const chatPartnerLabel =
    playerList.length > 2
      ? `جماعي (${playerList.length} لاعبين)`
      : myRole === "p1"
        ? playersSnap.map.p2?.name || "الضيف"
        : hostName;

  const isHost = myRole === "p1";
  const currentGameMeta = GAMES_CATALOG.find((g) => g.id === activeRoom.mode);

  return (
    <>
      <GirlsBackdrop mode={activeRoomMode} />

      <div className="relative z-10 flex-1 flex flex-col min-h-dvh">
        <RoomHeader
          roomCode={roomCode}
          room={activeRoom}
          myRole={myRole}
          playerList={playerList}
          pauseBusy={pauseBusy}
          callActive={callActive}
          onTogglePause={handleTogglePause}
          onStartCall={handleStartCall}
        />

        {activeRoom.status === "waiting" ? (
          <main className="flex-1 flex items-center justify-center">
            <WaitingLobby
              roomCode={activeRoom.guestCode || roomCode}
              hostName={hostName}
              roomMode={activeRoomMode}
            />
          </main>
        ) : (
          <main className="flex-1 w-full max-w-lg mx-auto px-3.5 py-5 pb-24 space-y-4">
            {/* Active Game Header + HOST-ONLY Controls */}
            {activeRoom.mode !== "menu" && (
              <div className="flex items-center justify-between gap-2 pb-1">
                <div className="min-w-0">
                  <span
                    className="text-[11px] font-bold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    اللعبة الجارية
                  </span>
                  <h1
                    className="text-lg font-black truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {currentGameMeta?.title ?? "تحدي وزاري"}
                  </h1>
                </div>

                {isHost && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={hostActionBusy}
                      onClick={handleResetGame}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold active:scale-95 transition cursor-pointer"
                      style={{
                        background: "var(--surface-card)",
                        borderColor: "var(--accent-border)",
                        color: "var(--accent)",
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      إعادة الجولة
                    </button>

                    <button
                      type="button"
                      disabled={hostActionBusy}
                      onClick={handleReturnToMenu}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold active:scale-95 transition cursor-pointer"
                      style={{
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1-border)",
                        color: "var(--p1)",
                      }}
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
                roomMode={activeRoomMode}
                playerCount={playerList.length}
                isHost={isHost}
                hostName={hostName}
                busyMode={busyMode}
                embarrassingMode={embarrassingMode}
                togglingEmbarrassing={togglingEmbarrassing}
                onToggleEmbarrassing={handleToggleEmbarrassing}
                onSelectGame={handleSelectGame}
              />
            )}

            {activeRoom.mode === "xo" && (
              <XOGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
              />
            )}

            {activeRoom.mode === "riddles" && (
              <RiddlesGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
              />
            )}

            {activeRoom.mode === "quick_trivia" && (
              <QuickTriviaGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
              />
            )}

            {activeRoom.mode === "bus_complete" && (
              <BusCompleteGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
              />
            )}

            {activeRoom.mode === "general_culture" && (
              <GeneralCultureGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
              />
            )}

            {activeRoom.mode === "who_is_more" && (
              <WhoIsMoreGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
                togglingEmbarrassing={togglingEmbarrassing}
                onToggleEmbarrassing={handleToggleEmbarrassing}
              />
            )}

            {activeRoom.mode === "would_you_rather" && (
              <WouldYouRatherGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
                togglingEmbarrassing={togglingEmbarrassing}
                onToggleEmbarrassing={handleToggleEmbarrassing}
              />
            )}

            {activeRoom.mode === "truth_dare" && (
              <TruthDareGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
                togglingEmbarrassing={togglingEmbarrassing}
                onToggleEmbarrassing={handleToggleEmbarrassing}
              />
            )}

            {activeRoom.mode === "memory" && (
              <MemoryGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
              />
            )}

            {activeRoom.mode === "mind_meld" && (
              <MindMeldGame
                roomCode={roomCode}
                room={activeRoom}
                myRole={myRole}
                playerList={playerList}
                togglingEmbarrassing={togglingEmbarrassing}
                onToggleEmbarrassing={handleToggleEmbarrassing}
              />
            )}
          </main>
        )}

        {/* Synced Pause Game Overlay */}
        {isPaused && activeRoom.status === "active" && (
          <div className="fixed inset-0 z-[45] flex items-center justify-center bg-black/55 backdrop-blur-md px-4">
            <div className="cyber-card-yellow rounded-3xl p-6 w-full max-w-sm text-center space-y-5 shadow-2xl">
              <div
                className="w-16 h-16 mx-auto rounded-2xl border flex items-center justify-center"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--accent)",
                }}
              >
                <PauseCircle className="w-9 h-9" />
              </div>

              <div className="space-y-1.5">
                <h2
                  className="text-xl font-black"
                  style={{ color: "var(--text-primary)" }}
                >
                  اللعب متوقف مؤقتاً ⏸
                </h2>
                <p
                  className="text-sm font-bold leading-relaxed"
                  style={{ color: "var(--text-muted)" }}
                >
                  تم إيقاف اللعب مؤقتاً بواسطة{" "}
                  <span style={{ color: "var(--accent)" }}>
                    {activeRoom.pausedBy || "أحد اللاعبين"}
                  </span>
                </p>
              </div>

              <button
                type="button"
                disabled={pauseBusy}
                onClick={handleTogglePause}
                className="w-full py-3.5 px-5 rounded-2xl font-black text-base inline-flex items-center justify-center gap-2 glow-cyan hover:brightness-110 active:scale-[0.98] transition cursor-pointer disabled:opacity-55"
                style={{
                  background: "var(--p2)",
                  color: "var(--p2-on)",
                }}
              >
                <Play className="w-5 h-5 fill-current" />
                {pauseBusy ? "جاري الاستئناف..." : "استئناف اللعب"}
              </button>
            </div>
          </div>
        )}

        {/* Floating Message Notification Bubble */}
        <FloatingMessageBubble
          message={floatingBubbleMsg}
          onOpenChat={handleOpenChat}
          onDismiss={() => setFloatingBubbleMsg(null)}
        />

        {/* Bottom Dock: Quick Reactions + Live Chat Button */}
        <QuickReactions
          roomCode={roomCode}
          myRole={myRole}
          myName={myName}
          unreadChatCount={unreadChatCount}
          onOpenChat={handleOpenChat}
        />

        {/* Realtime Group Text + Safari-Fixed Voice Note Chat Drawer */}
        <RoomChat
          roomCode={roomCode}
          myRole={myRole}
          myName={myName}
          partnerName={chatPartnerLabel}
          isOpen={chatOpen}
          onClose={() => setChatOpen(false)}
          onUnreadChange={handleUnreadChange}
          onIncomingMessageWhenClosed={handleIncomingWhenClosed}
          onStartCall={
            activeRoom.status === "active" ? handleStartCall : undefined
          }
        />

        {/* Draggable Mesh WebRTC Group Voice & Video Call Manager + 6 Live Filters */}
        {activeRoom.status === "active" && (
          <RoomCallManager
            roomCode={roomCode}
            myRole={myRole}
            myName={myName}
            isDuoRoom={isDuoRoom}
            outgoingTrigger={callTrigger}
            onCallActiveChange={setCallActive}
          />
        )}
      </div>
    </>
  );
}
