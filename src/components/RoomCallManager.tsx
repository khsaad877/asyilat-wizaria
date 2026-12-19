"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  GripHorizontal,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Sparkles,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import {
  addPairIceCandidate,
  declineGroupCallSession,
  getCallPairKey,
  joinGroupCallSession,
  leaveGroupCallSession,
  setPairAnswer,
  setPairOffer,
  startGroupCallSession,
  subscribeToGroupCallSession,
  subscribeToPairCandidates,
  subscribeToPairSignal,
  updateCallParticipantState,
} from "@/lib/gameService";
import {
  playNeonClick,
  playTurnChime,
  triggerHaptic,
} from "@/lib/soundEffects";
import type {
  CallType,
  GroupCallSessionDoc,
  PlayerId,
  VideoFilterId,
} from "@/lib/types";

interface RoomCallManagerProps {
  roomCode: string;
  myRole: PlayerId;
  myName: string;
  isDuoRoom: boolean;
  outgoingTrigger: { id: number; type: CallType } | null;
  onCallActiveChange?: (active: boolean) => void;
}

interface FilterOption {
  id: VideoFilterId;
  label: string;
  cssFilter: string;
  swatch: string;
}

export const VIDEO_FILTERS: FilterOption[] = [
  {
    id: "none",
    label: "طبيعي",
    cssFilter: "none",
    swatch: "linear-gradient(135deg, #94a3b8, #cbd5e1)",
  },
  {
    id: "warm",
    label: "دافئ",
    cssFilter: "sepia(0.24) saturate(1.3) brightness(1.06) contrast(1.02)",
    swatch: "linear-gradient(135deg, #fb923c, #fde047)",
  },
  {
    id: "bw",
    label: "أبيض وأسود",
    cssFilter: "grayscale(1) contrast(1.12)",
    swatch: "linear-gradient(135deg, #111827, #e5e7eb)",
  },
  {
    id: "neon",
    label: "نيون",
    cssFilter: "contrast(1.18) saturate(1.55) hue-rotate(-14deg) brightness(1.04)",
    swatch: "linear-gradient(135deg, #ec4899, #06b6d4)",
  },
  {
    id: "beauty",
    label: "تجميل",
    cssFilter: "brightness(1.09) contrast(0.95) saturate(1.12)",
    swatch: "linear-gradient(135deg, #f9a8d4, #fef3c7)",
  },
  {
    id: "vintage",
    label: "كلاسيكي",
    cssFilter: "sepia(0.48) contrast(1.05) brightness(0.98) saturate(0.88)",
    swatch: "linear-gradient(135deg, #92400e, #fcd34d)",
  },
];

function getCssFilter(filterId?: VideoFilterId): string {
  const hit = VIDEO_FILTERS.find((f) => f.id === filterId);
  return hit ? hit.cssFilter : "none";
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun2.l.google.com:19302",
      ],
    },
  ],
  iceCandidatePoolSize: 8,
};

interface PeerConnectionEntry {
  remoteId: PlayerId;
  pc: RTCPeerConnection;
  remoteStream: MediaStream;
  pendingIce: RTCIceCandidateInit[];
  unsubSignal: () => void;
  unsubCandidates: () => void;
  answeredOrOffered: boolean;
}

type WindowMode = "floating" | "expanded" | "minimized";

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getFriendlyMediaError(err: unknown, callType: CallType): string {
  if (err instanceof Error) {
    if (
      err.name === "NotAllowedError" ||
      err.name === "PermissionDeniedError"
    ) {
      return callType === "video"
        ? "تم رفض صلاحية الكاميرا أو المايكروفون. في الآيفون/Safari اضغط (aA) بشريط العنوان ← إعدادات الموقع ← اسمح بالكاميرا والمايكروفون ثم حاول مجدداً."
        : "تم رفض صلاحية المايكروفون. في الآيفون/Safari اضغط (aA) بشريط العنوان ← إعدادات الموقع ← اسمح بالمايكروفون ثم حاول مجدداً.";
    }
    if (err.name === "NotFoundError") {
      return callType === "video"
        ? "لم يتم العثور على كاميرا أو مايكروفون متصل بهذا الجهاز."
        : "لم يتم العثور على مايكروفون متصل بهذا الجهاز.";
    }
    if (err.name === "NotReadableError") {
      return "الكاميرا أو المايكروفون مستخدم حالياً من تطبيق آخر، أغلقه وحاول مرة أخرى.";
    }
  }
  return "تعذر بدء المكالمة. تأكد من فتح التطبيق عبر HTTPS ومنح صلاحية المايكروفون/الكاميرا.";
}

function PeerVideoTile({
  stream,
  name,
  isLocal,
  filterId,
  micMuted,
  camOff,
  compact,
}: {
  stream: MediaStream | null;
  name: string;
  isLocal: boolean;
  filterId: VideoFilterId;
  micMuted: boolean;
  camOff: boolean;
  compact: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      void el.play().catch(() => {});
    }
  }, [stream, camOff]);

  const cssFilter = getCssFilter(filterId);

  return (
    <div
      className={`relative rounded-xl overflow-hidden bg-black/90 border flex items-center justify-center ${
        compact ? "aspect-[4/3]" : "aspect-[4/3]"
      }`}
      style={{
        borderColor: isLocal ? "var(--p1-border)" : "var(--p2-border)",
      }}
    >
      {stream && !camOff ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className="w-full h-full object-cover"
          style={{
            filter: cssFilter,
            transform: isLocal
              ? "scaleX(-1) translateZ(0)"
              : "translateZ(0)",
            willChange: "filter",
          }}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-1 p-2 text-center">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center font-black text-sm border"
            style={{
              background: isLocal ? "var(--p1-soft)" : "var(--p2-soft)",
              borderColor: isLocal ? "var(--p1-border)" : "var(--p2-border)",
              color: isLocal ? "var(--p1)" : "var(--p2)",
            }}
          >
            {name.trim().charAt(0) || "👤"}
          </div>
          {camOff && (
            <span className="text-[10px] font-bold text-white/65">
              الكاميرا متوقفة
            </span>
          )}
        </div>
      )}

      {/* Name + Mute + Filter pill */}
      <div className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-between gap-1 pointer-events-none">
        <span className="px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-[10px] font-extrabold text-white truncate max-w-[75%]">
          {name} {isLocal ? "(أنت)" : ""}
        </span>
        {micMuted && (
          <span className="p-1 rounded-md bg-red-500/85 text-white shrink-0">
            <MicOff className="w-2.5 h-2.5" />
          </span>
        )}
      </div>
    </div>
  );
}

function PeerAudioPlayer({ stream }: { stream: MediaStream }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    void el.play().catch(() => {});
  }, [stream]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export default function RoomCallManager({
  roomCode,
  myRole,
  myName,
  isDuoRoom,
  outgoingTrigger,
  onCallActiveChange,
}: RoomCallManagerProps) {
  const [session, setSession] = useState<GroupCallSessionDoc | null>(null);
  const [isInCall, setIsInCall] = useState(false);
  const [callType, setCallType] = useState<CallType>("audio");
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [myFilter, setMyFilter] = useState<VideoFilterId>("none");
  const [showFilters, setShowFilters] = useState(false);
  const [windowMode, setWindowMode] = useState<WindowMode>("floating");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(
    null
  );
  const [remoteStreams, setRemoteStreams] = useState<
    Record<string, MediaStream>
  >({});

  // Draggable window position (top-left coordinates in px, clamped to viewport)
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 12, y: 76 });
  const dragBoxRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, PeerConnectionEntry>>(new Map());
  const activeCallIdRef = useRef<string | null>(null);
  const isInCallRef = useRef<boolean>(false);
  const sessionRef = useRef<GroupCallSessionDoc | null>(null);
  const mountedAtRef = useRef<number>(0);
  const lastTriggerIdRef = useRef<number>(0);
  const lastRungCallIdRef = useRef<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setCallNotice(msg);
    window.setTimeout(() => {
      setCallNotice((cur) => (cur === msg ? null : cur));
    }, 5500);
  }, []);

  const clampPosition = useCallback((x: number, y: number) => {
    if (typeof window === "undefined") return { x, y };
    const margin = 8;
    const rect = dragBoxRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 280;
    const h = rect?.height ?? 220;
    const maxX = Math.max(margin, window.innerWidth - w - margin);
    const maxY = Math.max(margin, window.innerHeight - h - margin);
    return {
      x: Math.min(Math.max(margin, x), maxX),
      y: Math.min(Math.max(margin, y), maxY),
    };
  }, []);

  // Re-clamp floating window whenever viewport resizes or windowMode changes
  useEffect(() => {
    if (!isInCall || windowMode === "expanded") return;
    const handleResize = () => {
      setPos((prev) => clampPosition(prev.x, prev.y));
    };
    window.addEventListener("resize", handleResize);
    const raf = window.requestAnimationFrame(handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.cancelAnimationFrame(raf);
    };
  }, [isInCall, windowMode, clampPosition, showFilters]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (windowMode === "expanded") return;
    // Do not hijack taps on buttons inside the drag header
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const nextX = drag.origX + (e.clientX - drag.startX);
    const nextY = drag.origY + (e.clientY - drag.startY);
    setPos(clampPosition(nextX, nextY));
  };

  const handleDragPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
  };

  const closeSinglePeer = useCallback((remoteId: string) => {
    const entry = peersRef.current.get(remoteId);
    if (!entry) return;
    try {
      entry.unsubSignal();
      entry.unsubCandidates();
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
    } catch {
      // Ignore cleanup errors
    }
    peersRef.current.delete(remoteId);
    setRemoteStreams((prev) => {
      if (!(remoteId in prev)) return prev;
      const next = { ...prev };
      delete next[remoteId];
      return next;
    });
  }, []);

  const cleanupAllCallState = useCallback(() => {
    for (const remoteId of Array.from(peersRef.current.keys())) {
      closeSinglePeer(remoteId);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStreamState(null);
    setRemoteStreams({});
    activeCallIdRef.current = null;
    isInCallRef.current = false;
    setIsInCall(false);
    setMicMuted(false);
    setCamOff(false);
    setShowFilters(false);
    setWindowMode("floating");
    setElapsedSec(0);
    onCallActiveChange?.(false);
  }, [closeSinglePeer, onCallActiveChange]);

  const flushPeerIce = useCallback(async (entry: PeerConnectionEntry) => {
    if (!entry.pc.remoteDescription) return;
    const queued = [...entry.pendingIce];
    entry.pendingIce = [];
    for (const cand of queued) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidates
      }
    }
  }, []);

  const ensurePeerConnection = useCallback(
    (callId: string, remoteId: PlayerId) => {
      if (peersRef.current.has(remoteId)) return;
      const localStream = localStreamRef.current;
      if (!localStream) return;

      const pairKey = getCallPairKey(myRole, remoteId);
      const isOfferer = myRole < remoteId;
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      const entry: PeerConnectionEntry = {
        remoteId,
        pc,
        remoteStream,
        pendingIce: [],
        unsubSignal: () => {},
        unsubCandidates: () => {},
        answeredOrOffered: false,
      };
      peersRef.current.set(remoteId, entry);

      pc.ontrack = (event) => {
        const stream =
          event.streams && event.streams[0] ? event.streams[0] : remoteStream;
        if (!event.streams || !event.streams[0]) {
          remoteStream.addTrack(event.track);
        }
        entry.remoteStream = stream;
        setRemoteStreams((prev) => ({
          ...prev,
          [remoteId]: stream,
        }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void addPairIceCandidate(
            roomCode,
            pairKey,
            callId,
            myRole,
            event.candidate.toJSON()
          ).catch(() => {});
        }
      };

      // Subscribe to remote peer's ICE candidates
      entry.unsubCandidates = subscribeToPairCandidates(
        roomCode,
        pairKey,
        callId,
        remoteId,
        (candidate) => {
          const current = peersRef.current.get(remoteId);
          if (!current) return;
          if (current.pc.remoteDescription) {
            void current.pc
              .addIceCandidate(new RTCIceCandidate(candidate))
              .catch(() => {});
          } else {
            current.pendingIce.push(candidate);
          }
        }
      );

      if (isOfferer) {
        // Offerer creates SDP offer and waits for Answer
        entry.unsubSignal = subscribeToPairSignal(
          roomCode,
          pairKey,
          callId,
          (signal) => {
            const current = peersRef.current.get(remoteId);
            if (!current || !signal.answer) return;
            if (current.pc.currentRemoteDescription) return;
            void current.pc
              .setRemoteDescription(new RTCSessionDescription(signal.answer))
              .then(() => flushPeerIce(current))
              .catch(() => {});
          }
        );

        void (async () => {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await setPairOffer(roomCode, pairKey, callId, myRole, remoteId, {
              type: offer.type,
              sdp: offer.sdp ?? "",
            });
          } catch {
            // Peer may have disconnected before offer completed
          }
        })();
      } else {
        // Answerer listens for Offer, sets remote description, and replies with Answer
        entry.unsubSignal = subscribeToPairSignal(
          roomCode,
          pairKey,
          callId,
          (signal) => {
            const current = peersRef.current.get(remoteId);
            if (!current || !signal.offer || current.answeredOrOffered) return;
            current.answeredOrOffered = true;
            void (async () => {
              try {
                await current.pc.setRemoteDescription(
                  new RTCSessionDescription(signal.offer!)
                );
                await flushPeerIce(current);
                const answer = await current.pc.createAnswer();
                await current.pc.setLocalDescription(answer);
                await setPairAnswer(roomCode, pairKey, callId, {
                  type: answer.type,
                  sdp: answer.sdp ?? "",
                });
              } catch {
                // Ignore if closed mid-handshake
              }
            })();
          }
        );
      }
    },
    [flushPeerIce, myRole, roomCode]
  );

  // Sync Mesh peer connections whenever active call participants change
  const syncMeshPeers = useCallback(
    (activeSession: GroupCallSessionDoc) => {
      if (!isInCallRef.current || activeCallIdRef.current !== activeSession.callId) {
        return;
      }
      const remoteIds = Object.keys(activeSession.participants ?? {}).filter(
        (pid) => pid !== myRole
      );
      const remoteSet = new Set(remoteIds);

      // Remove peers who left the call
      for (const existingId of Array.from(peersRef.current.keys())) {
        if (!remoteSet.has(existingId)) {
          closeSinglePeer(existingId);
        }
      }

      // Establish Mesh connections with any new remote participants
      for (const remoteId of remoteIds) {
        ensurePeerConnection(activeSession.callId, remoteId);
      }
    },
    [closeSinglePeer, ensurePeerConnection, myRole]
  );

  const acquireLocalMedia = useCallback(async (type: CallType) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === "undefined"
    ) {
      throw new Error("UNSUPPORTED");
    }
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video:
        type === "video"
          ? {
              facingMode: "user",
              width: { ideal: 640 },
              height: { ideal: 480 },
            }
          : false,
    });
  }, []);

  // Start a new call OR join an already active room call
  const handleStartOrJoinCall = useCallback(
    async (requestedType: CallType, joinExisting?: GroupCallSessionDoc) => {
      if (isInCallRef.current) return;

      const activeExisting =
        joinExisting ??
        (sessionRef.current?.status === "active" &&
        Object.keys(sessionRef.current.participants ?? {}).length > 0
          ? sessionRef.current
          : null);

      const effectiveType = activeExisting ? activeExisting.type : requestedType;
      setCallNotice(null);

      try {
        const localStream = await acquireLocalMedia(effectiveType);
        localStreamRef.current = localStream;
        setLocalStreamState(localStream);
        setCallType(effectiveType);
        setMicMuted(false);
        setCamOff(effectiveType === "audio");
        setWindowMode("floating");

        if (activeExisting) {
          activeCallIdRef.current = activeExisting.callId;
          isInCallRef.current = true;
          setIsInCall(true);
          onCallActiveChange?.(true);
          await joinGroupCallSession(
            roomCode,
            activeExisting.callId,
            myRole,
            myName,
            effectiveType,
            myFilter
          );
          syncMeshPeers(activeExisting);
        } else {
          const newCallId = `call_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
          activeCallIdRef.current = newCallId;
          isInCallRef.current = true;
          setIsInCall(true);
          onCallActiveChange?.(true);
          await startGroupCallSession(
            roomCode,
            newCallId,
            effectiveType,
            myRole,
            myName,
            myFilter
          );
        }
      } catch (err) {
        cleanupAllCallState();
        if (err instanceof Error && err.message === "UNSUPPORTED") {
          showNotice(
            "المكالمات المباشرة غير مدعومة في هذا المتصفح أو تتطلب اتصالاً آمناً (HTTPS)."
          );
        } else {
          showNotice(getFriendlyMediaError(err, effectiveType));
        }
      }
    },
    [
      acquireLocalMedia,
      cleanupAllCallState,
      myFilter,
      myName,
      myRole,
      onCallActiveChange,
      roomCode,
      showNotice,
      syncMeshPeers,
    ]
  );

  // Trigger from Header / Chat buttons
  useEffect(() => {
    if (!outgoingTrigger) return;
    if (outgoingTrigger.id === lastTriggerIdRef.current) return;
    lastTriggerIdRef.current = outgoingTrigger.id;
    void handleStartOrJoinCall(outgoingTrigger.type);
  }, [outgoingTrigger, handleStartOrJoinCall]);

  // Subscribe to Firestore group call session
  useEffect(() => {
    mountedAtRef.current = Date.now();

    const unsub = subscribeToGroupCallSession(roomCode, (nextSession) => {
      sessionRef.current = nextSession;
      setSession(nextSession);

      if (!nextSession) return;

      // If our active call ended remotely (e.g., partner rejected in 2-player room)
      if (
        isInCallRef.current &&
        activeCallIdRef.current === nextSession.callId &&
        nextSession.status === "ended"
      ) {
        cleanupAllCallState();
        showNotice("انتهت المكالمة.");
        return;
      }

      // Keep Mesh peers synced if we are inside this call
      if (
        isInCallRef.current &&
        activeCallIdRef.current === nextSession.callId &&
        nextSession.status === "active"
      ) {
        syncMeshPeers(nextSession);
        return;
      }

      // Incoming call chime for fresh active session
      const isFresh = nextSession.createdAtMs >= mountedAtRef.current - 90_000;
      const participantsCount = Object.keys(
        nextSession.participants ?? {}
      ).length;
      if (
        !isInCallRef.current &&
        nextSession.status === "active" &&
        participantsCount > 0 &&
        !nextSession.participants?.[myRole] &&
        !nextSession.declinedBy?.[myRole] &&
        isFresh &&
        lastRungCallIdRef.current !== nextSession.callId
      ) {
        lastRungCallIdRef.current = nextSession.callId;
        playTurnChime();
        triggerHaptic("turn");
      }
    });

    return () => {
      unsub();
      const cid = activeCallIdRef.current;
      if (isInCallRef.current && cid) {
        void leaveGroupCallSession(roomCode, cid, myRole).catch(() => {});
      }
      cleanupAllCallState();
    };
  }, [cleanupAllCallState, myRole, roomCode, showNotice, syncMeshPeers]);

  // Call elapsed timer
  useEffect(() => {
    if (!isInCall) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isInCall]);

  const handleHangUp = async () => {
    playNeonClick();
    triggerHaptic("tap");
    const cid = activeCallIdRef.current;
    cleanupAllCallState();
    if (cid) {
      await leaveGroupCallSession(roomCode, cid, myRole).catch(() => {});
    }
  };

  const handleDeclineIncoming = async () => {
    if (!session) return;
    playNeonClick();
    triggerHaptic("tap");
    await declineGroupCallSession(
      roomCode,
      session.callId,
      myRole,
      isDuoRoom
    ).catch(() => {});
  };

  const handleToggleMic = () => {
    playNeonClick();
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMicMuted(nextMuted);
    if (activeCallIdRef.current) {
      void updateCallParticipantState(
        roomCode,
        activeCallIdRef.current,
        myRole,
        { micMuted: nextMuted }
      ).catch(() => {});
    }
  };

  const handleToggleCamera = () => {
    playNeonClick();
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !camOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
    setCamOff(nextOff);
    if (activeCallIdRef.current) {
      void updateCallParticipantState(
        roomCode,
        activeCallIdRef.current,
        myRole,
        { camOff: nextOff }
      ).catch(() => {});
    }
  };

  const handleSelectFilter = (filterId: VideoFilterId) => {
    playNeonClick();
    setMyFilter(filterId);
    if (activeCallIdRef.current) {
      void updateCallParticipantState(
        roomCode,
        activeCallIdRef.current,
        myRole,
        { filter: filterId }
      ).catch(() => {});
    }
  };

  const activeParticipants = useMemo(() => {
    if (!session || session.status !== "active") return [];
    return Object.entries(session.participants ?? {}).map(([id, info]) => ({
      id,
      info,
    }));
  }, [session]);

  const showIncomingBanner =
    !isInCall &&
    session !== null &&
    session.status === "active" &&
    activeParticipants.length > 0 &&
    !session.participants?.[myRole] &&
    !session.declinedBy?.[myRole];

  const remoteParticipants = activeParticipants.filter((p) => p.id !== myRole);
  const totalInCall = Math.max(1, activeParticipants.length);

  // Responsive grid columns for video tiles
  const videoGridCols =
    totalInCall <= 1
      ? "grid-cols-1"
      : totalInCall === 2
      ? windowMode === "expanded"
        ? "grid-cols-2"
        : "grid-cols-2"
      : totalInCall <= 4
      ? "grid-cols-2"
      : "grid-cols-3";

  return (
    <>
      {/* Hidden audio output elements for remote peers in audio-only calls */}
      {isInCall &&
        callType === "audio" &&
        Object.entries(remoteStreams).map(([remoteId, stream]) => (
          <PeerAudioPlayer key={remoteId} stream={stream} />
        ))}

      {/* Call Permission / Status Toast */}
      {callNotice && (
        <div className="fixed top-24 inset-x-0 z-[80] px-4 pointer-events-none">
          <div
            className="max-w-md mx-auto pointer-events-auto rounded-2xl p-3.5 border backdrop-blur-xl shadow-2xl flex items-start gap-2.5 text-xs font-bold"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--p1)",
              color: "var(--p1)",
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{callNotice}</span>
            <button
              type="button"
              onClick={() => setCallNotice(null)}
              className="p-0.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* INCOMING / ACTIVE GROUP CALL BANNER */}
      {showIncomingBanner && session && (
        <div className="fixed top-20 inset-x-0 z-[72] px-3 pointer-events-none">
          <div
            className="max-w-md mx-auto pointer-events-auto rounded-2xl p-3.5 border-2 backdrop-blur-xl shadow-2xl flex items-center justify-between gap-3"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--p1)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-11 h-11 rounded-full flex items-center justify-center animate-pulse shrink-0 border"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1)",
                  color: "var(--p1)",
                }}
              >
                {session.type === "video" ? (
                  <Video className="w-5 h-5" />
                ) : (
                  <PhoneIncoming className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div
                  className="text-[11px] font-extrabold"
                  style={{ color: "var(--p2)" }}
                >
                  {session.type === "video"
                    ? activeParticipants.length > 1
                      ? `📹 مكالمة فيديو جماعية (${activeParticipants.length})`
                      : "📹 مكالمة فيديو واردة..."
                    : activeParticipants.length > 1
                    ? `📞 مكالمة صوتية جماعية (${activeParticipants.length})`
                    : "📞 مكالمة صوتية واردة..."}
                </div>
                <div
                  className="text-sm font-black truncate"
                  style={{ color: "var(--text-primary)" }}
                >
                  {session.initiatorName}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  triggerHaptic("tap");
                  void handleStartOrJoinCall(session.type, session);
                }}
                className="px-3.5 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 glow-cyan active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p2)",
                  color: "var(--p2-on)",
                }}
              >
                <Phone className="w-3.5 h-3.5" />
                انضمام
              </button>
              <button
                type="button"
                onClick={handleDeclineIncoming}
                aria-label="رفض المكالمة"
                className="p-2 rounded-xl border active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p1)",
                  borderColor: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DRAGGABLE FLOATING / MINIMIZED CALL WINDOW */}
      {isInCall && windowMode !== "expanded" && (
        <div
          ref={dragBoxRef}
          style={{
            left: `${pos.x}px`,
            top: `${pos.y}px`,
            width:
              windowMode === "minimized"
                ? "auto"
                : callType === "video"
                ? totalInCall > 2
                  ? "min(330px, calc(100vw - 16px))"
                  : "min(292px, calc(100vw - 16px))"
                : "min(276px, calc(100vw - 16px))",
            background: "var(--surface-card)",
            borderColor: "var(--p2)",
            color: "var(--text-primary)",
          }}
          className="fixed z-[70] rounded-2xl border-2 backdrop-blur-xl shadow-2xl overflow-hidden select-none"
        >
          {/* DRAG HANDLE HEADER (Pointer Events + touch-action: none) */}
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={handleDragPointerUp}
            onPointerCancel={handleDragPointerUp}
            style={{
              touchAction: "none",
              background: "var(--surface-header)",
              borderColor: "var(--border-subtle)",
            }}
            className="px-2.5 py-2 border-b flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <GripHorizontal
                className="w-4 h-4 shrink-0"
                style={{ color: "var(--text-muted)" }}
              />
              <span
                className="w-2 h-2 rounded-full animate-pulse shrink-0"
                style={{
                  background:
                    remoteParticipants.length > 0
                      ? "var(--p2)"
                      : "var(--accent)",
                }}
              />
              <span className="text-[11px] font-black truncate">
                {callType === "video" ? "فيديو" : "صوتي"} ({totalInCall})
              </span>
              <span
                className="text-[11px] font-black tabular-nums"
                style={{ color: "var(--accent)" }}
              >
                {formatDuration(elapsedSec)}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {windowMode === "minimized" ? (
                <>
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    aria-label={micMuted ? "إلغاء كتم المايك" : "كتم المايك"}
                    className="p-1.5 rounded-lg border cursor-pointer"
                    style={
                      micMuted
                        ? {
                            background: "var(--p1-soft)",
                            borderColor: "var(--p1-border)",
                            color: "var(--p1)",
                          }
                        : {
                            background: "var(--surface-subtle)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--text-primary)",
                          }
                    }
                  >
                    {micMuted ? (
                      <MicOff className="w-3.5 h-3.5" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playNeonClick();
                      setWindowMode("floating");
                    }}
                    aria-label="إظهار نافذة المكالمة"
                    className="p-1.5 rounded-lg border cursor-pointer"
                    style={{
                      background: "var(--p2-soft)",
                      borderColor: "var(--p2-border)",
                      color: "var(--p2)",
                    }}
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleHangUp}
                    aria-label="إنهاء المكالمة"
                    className="p-1.5 rounded-lg cursor-pointer"
                    style={{
                      background: "var(--p1)",
                      color: "var(--p1-on)",
                    }}
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      playNeonClick();
                      setWindowMode("expanded");
                    }}
                    aria-label="تكبير نافذة المكالمة"
                    title="تكبير"
                    className="p-1.5 rounded-lg border cursor-pointer"
                    style={{
                      background: "var(--surface-subtle)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playNeonClick();
                      setWindowMode("minimized");
                    }}
                    aria-label="تصغير المكالمة"
                    title="تصغير لشريط"
                    className="p-1.5 rounded-lg border cursor-pointer"
                    style={{
                      background: "var(--surface-subtle)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* FLOATING BODY */}
          {windowMode === "floating" && (
            <div className="p-2 space-y-2">
              {callType === "video" ? (
                <div className={`grid gap-1.5 ${videoGridCols}`}>
                  {/* Local video tile */}
                  <PeerVideoTile
                    stream={localStreamState}
                    name={myName}
                    isLocal
                    filterId={myFilter}
                    micMuted={micMuted}
                    camOff={camOff}
                    compact
                  />
                  {/* Remote peer tiles */}
                  {remoteParticipants.map(({ id, info }) => (
                    <PeerVideoTile
                      key={id}
                      stream={remoteStreams[id] ?? null}
                      name={info.name}
                      isLocal={false}
                      filterId={info.filter ?? "none"}
                      micMuted={Boolean(info.micMuted)}
                      camOff={Boolean(info.camOff)}
                      compact
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2 py-2 px-1">
                  {activeParticipants.map(({ id, info }) => {
                    const isMe = id === myRole;
                    return (
                      <div
                        key={id}
                        className="flex flex-col items-center gap-1 px-2.5 py-1.5 rounded-xl border"
                        style={{
                          background: isMe
                            ? "var(--p1-soft)"
                            : "var(--p2-soft)",
                          borderColor: isMe
                            ? "var(--p1-border)"
                            : "var(--p2-border)",
                        }}
                      >
                        <div className="flex items-center gap-1 text-[11px] font-black">
                          <span>{info.name}</span>
                          {info.micMuted && (
                            <MicOff
                              className="w-3 h-3"
                              style={{ color: "var(--p1)" }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {remoteParticipants.length === 0 && (
                    <span
                      className="text-[11px] font-bold"
                      style={{ color: "var(--text-muted)" }}
                    >
                      بانتظار انضمام اللاعبين...
                    </span>
                  )}
                </div>
              )}

              {/* Live Video Filters Strip (Collapsible in Floating Mode) */}
              {callType === "video" && showFilters && (
                <div
                  className="flex items-center gap-1 overflow-x-auto pb-1 pt-0.5"
                  style={{ scrollbarWidth: "none" }}
                >
                  {VIDEO_FILTERS.map((flt) => {
                    const active = myFilter === flt.id;
                    return (
                      <button
                        key={flt.id}
                        type="button"
                        onClick={() => handleSelectFilter(flt.id)}
                        className="px-2 py-1 rounded-lg border text-[10px] font-extrabold whitespace-nowrap flex items-center gap-1 shrink-0 transition cursor-pointer"
                        style={
                          active
                            ? {
                                background: "var(--p2)",
                                borderColor: "var(--p2)",
                                color: "var(--p2-on)",
                              }
                            : {
                                background: "var(--surface-subtle)",
                                borderColor: "var(--border-subtle)",
                                color: "var(--text-primary)",
                              }
                        }
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block border border-white/40"
                          style={{ background: flt.swatch }}
                        />
                        {flt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Compact Control Bar */}
              <div className="flex items-center justify-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-label={micMuted ? "إلغاء كتم المايك" : "كتم المايك"}
                  className="p-2 rounded-xl border active:scale-90 transition cursor-pointer"
                  style={
                    micMuted
                      ? {
                          background: "var(--p1-soft)",
                          borderColor: "var(--p1-border)",
                          color: "var(--p1)",
                        }
                      : {
                          background: "var(--surface-subtle)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                        }
                  }
                >
                  {micMuted ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                {callType === "video" && (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleCamera}
                      aria-label={camOff ? "تشغيل الكاميرا" : "إيقاف الكاميرا"}
                      className="p-2 rounded-xl border active:scale-90 transition cursor-pointer"
                      style={
                        camOff
                          ? {
                              background: "var(--p1-soft)",
                              borderColor: "var(--p1-border)",
                              color: "var(--p1)",
                            }
                          : {
                              background: "var(--surface-subtle)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--text-primary)",
                            }
                      }
                    >
                      {camOff ? (
                        <VideoOff className="w-4 h-4" />
                      ) : (
                        <Video className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playNeonClick();
                        setShowFilters((v) => !v);
                      }}
                      aria-label="فلاتر الفيديو المباشرة"
                      title="فلاتر الفيديو"
                      className="p-2 rounded-xl border active:scale-90 transition cursor-pointer"
                      style={
                        showFilters || myFilter !== "none"
                          ? {
                              background: "var(--accent-soft)",
                              borderColor: "var(--accent-border)",
                              color: "var(--accent)",
                            }
                          : {
                              background: "var(--surface-subtle)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--text-primary)",
                            }
                      }
                    >
                      <Sparkles className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={handleHangUp}
                  aria-label="إنهاء المكالمة"
                  className="px-3.5 py-2 rounded-xl font-black text-xs flex items-center gap-1 active:scale-90 transition cursor-pointer"
                  style={{
                    background: "var(--p1)",
                    color: "var(--p1-on)",
                  }}
                >
                  <PhoneOff className="w-4 h-4" />
                  إنهاء
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* EXPANDED GROUP VIDEO / VOICE MODAL */}
      {isInCall && windowMode === "expanded" && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div
            className="w-full max-w-lg max-h-[90dvh] rounded-3xl border-2 overflow-hidden shadow-2xl flex flex-col"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--p2-border)",
              color: "var(--text-primary)",
            }}
          >
            {/* Header */}
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2"
              style={{
                background: "var(--surface-header)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4" style={{ color: "var(--p2)" }} />
                <div>
                  <div className="text-sm font-black">
                    {callType === "video"
                      ? "مكالمة فيديو مباشرة"
                      : "مكالمة صوتية مباشرة"}
                  </div>
                  <div
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {totalInCall} مشارك • {formatDuration(elapsedSec)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  setWindowMode("floating");
                }}
                className="px-3 py-1.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: "var(--p2-soft)",
                  borderColor: "var(--p2-border)",
                  color: "var(--p2)",
                }}
              >
                <Minimize2 className="w-3.5 h-3.5" />
                نافذة عائمة
              </button>
            </div>

            {/* Responsive Grid Stage */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {callType === "video" ? (
                <div className={`grid gap-2.5 ${videoGridCols}`}>
                  <PeerVideoTile
                    stream={localStreamState}
                    name={myName}
                    isLocal
                    filterId={myFilter}
                    micMuted={micMuted}
                    camOff={camOff}
                    compact={false}
                  />
                  {remoteParticipants.map(({ id, info }) => (
                    <PeerVideoTile
                      key={id}
                      stream={remoteStreams[id] ?? null}
                      name={info.name}
                      isLocal={false}
                      filterId={info.filter ?? "none"}
                      micMuted={Boolean(info.micMuted)}
                      camOff={Boolean(info.camOff)}
                      compact={false}
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 py-6">
                  {activeParticipants.map(({ id, info }) => {
                    const isMe = id === myRole;
                    return (
                      <div
                        key={id}
                        className="rounded-2xl p-4 border flex flex-col items-center gap-2 text-center"
                        style={{
                          background: isMe
                            ? "var(--p1-soft)"
                            : "var(--p2-soft)",
                          borderColor: isMe
                            ? "var(--p1-border)"
                            : "var(--p2-border)",
                        }}
                      >
                        <div
                          className="w-14 h-14 rounded-full border-2 flex items-center justify-center text-xl font-black"
                          style={{
                            borderColor: isMe ? "var(--p1)" : "var(--p2)",
                            color: isMe ? "var(--p1)" : "var(--p2)",
                          }}
                        >
                          {info.name.trim().charAt(0) || "👤"}
                        </div>
                        <div className="text-sm font-black truncate max-w-full">
                          {info.name} {isMe ? "(أنت)" : ""}
                        </div>
                        <div
                          className="text-[11px] font-bold"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {info.micMuted ? "🔇 مكتوم" : "🎙️ متصل"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Video Filters Bar (Always visible in expanded video call) */}
              {callType === "video" && (
                <div className="space-y-1.5">
                  <div
                    className="text-[11px] font-extrabold flex items-center gap-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <Sparkles
                      className="w-3.5 h-3.5"
                      style={{ color: "var(--accent)" }}
                    />
                    فلاتر الكاميرا المباشرة (متزامنة مع الجميع)
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {VIDEO_FILTERS.map((flt) => {
                      const active = myFilter === flt.id;
                      return (
                        <button
                          key={flt.id}
                          type="button"
                          onClick={() => handleSelectFilter(flt.id)}
                          className="py-1.5 px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
                          style={
                            active
                              ? {
                                  background: "var(--p2)",
                                  borderColor: "var(--p2)",
                                  color: "var(--p2-on)",
                                }
                              : {
                                  background: "var(--surface-subtle)",
                                  borderColor: "var(--border-subtle)",
                                  color: "var(--text-primary)",
                                }
                          }
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                            style={{ background: flt.swatch }}
                          />
                          {flt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Controls */}
            <div
              className="px-4 py-3.5 border-t flex items-center justify-center gap-3"
              style={{
                background: "var(--surface-header)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                onClick={handleToggleMic}
                className="w-12 h-12 rounded-2xl border flex items-center justify-center active:scale-90 transition cursor-pointer"
                style={
                  micMuted
                    ? {
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1-border)",
                        color: "var(--p1)",
                      }
                    : {
                        background: "var(--surface-subtle)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }
                }
              >
                {micMuted ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>

              {callType === "video" && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  className="w-12 h-12 rounded-2xl border flex items-center justify-center active:scale-90 transition cursor-pointer"
                  style={
                    camOff
                      ? {
                          background: "var(--p1-soft)",
                          borderColor: "var(--p1-border)",
                          color: "var(--p1)",
                        }
                      : {
                          background: "var(--surface-subtle)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                        }
                  }
                >
                  {camOff ? (
                    <VideoOff className="w-5 h-5" />
                  ) : (
                    <Video className="w-5 h-5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleHangUp}
                className="px-6 h-12 rounded-2xl font-black text-sm flex items-center gap-2 active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                <PhoneOff className="w-5 h-5" />
                إنهاء
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
