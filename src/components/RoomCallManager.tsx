"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import {
  addCallIceCandidate,
  answerCallSignal,
  startCallSignal,
  subscribeToActiveCall,
  subscribeToCallCandidates,
  updateCallStatusSignal,
} from "@/lib/gameService";
import {
  playNeonClick,
  playTurnChime,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { CallDoc, CallType, PlayerId } from "@/lib/types";

interface RoomCallManagerProps {
  roomCode: string;
  myRole: PlayerId;
  myName: string;
  partnerName: string;
  outgoingTrigger: { id: number; type: CallType } | null;
  onCallActiveChange?: (active: boolean) => void;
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

type LocalCallPhase = "idle" | "calling" | "incoming" | "connected";

export default function RoomCallManager({
  roomCode,
  myRole,
  myName,
  partnerName,
  outgoingTrigger,
  onCallActiveChange,
}: RoomCallManagerProps) {
  const [phase, setPhase] = useState<LocalCallPhase>("idle");
  const [callType, setCallType] = useState<CallType>("audio");
  const [incomingCall, setIncomingCall] = useState<CallDoc | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [callNotice, setCallNotice] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const activeCallIdRef = useRef<string | null>(null);
  const phaseRef = useRef<LocalCallPhase>("idle");
  const unsubCandidatesRef = useRef<(() => void) | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const mountedAtRef = useRef<number>(0);
  const lastTriggerIdRef = useRef<number>(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setCallNotice(msg);
    window.setTimeout(() => {
      setCallNotice((cur) => (cur === msg ? null : cur));
    }, 5500);
  }, []);

  const attachMediaElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      void localVideoRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }
      void remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      if (remoteAudioRef.current.srcObject !== remoteStreamRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
      }
      void remoteAudioRef.current.play().catch(() => {});
    }
  }, []);

  const cleanupPeerAndMedia = useCallback(() => {
    if (unsubCandidatesRef.current) {
      unsubCandidatesRef.current();
      unsubCandidatesRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore close errors
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    activeCallIdRef.current = null;

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    phaseRef.current = "idle";
    setPhase("idle");
    setIncomingCall(null);
    setMicMuted(false);
    setCamOff(false);
    setMinimized(false);
    setElapsedSec(0);
    onCallActiveChange?.(false);
  }, [onCallActiveChange]);

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidates
      }
    }
  }, []);

  const setupPeerConnection = useCallback(
    (
      callId: string,
      localStream: MediaStream,
      localIceBucket: "callerCandidates" | "calleeCandidates"
    ): RTCPeerConnection => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          remoteStreamRef.current = event.streams[0];
        } else {
          remoteStream.addTrack(event.track);
        }
        attachMediaElements();
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void addCallIceCandidate(
            roomCode,
            localIceBucket,
            callId,
            event.candidate.toJSON()
          ).catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          const cid = activeCallIdRef.current;
          if (cid) {
            void updateCallStatusSignal(roomCode, cid, "ended").catch(() => {});
          }
          cleanupPeerAndMedia();
          showNotice("انتهت المكالمة بسبب انقطاع الاتصال.");
        }
      };

      attachMediaElements();
      return pc;
    },
    [attachMediaElements, cleanupPeerAndMedia, roomCode, showNotice]
  );

  // Start an outgoing Audio or Video Call
  const handleStartOutgoingCall = useCallback(
    async (type: CallType) => {
      if (phaseRef.current !== "idle") return;
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === "undefined"
      ) {
        showNotice(
          "المكالمات المباشرة غير مدعومة في هذا المتصفح أو تتطلب اتصالاً آمناً (HTTPS)."
        );
        return;
      }

      setCallNotice(null);
      setCallType(type);
      phaseRef.current = "calling";
      setPhase("calling");
      onCallActiveChange?.(true);

      try {
        const localStream = await navigator.mediaDevices.getUserMedia({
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
        localStreamRef.current = localStream;

        const callId = `call_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        activeCallIdRef.current = callId;

        const pc = setupPeerConnection(callId, localStream, "callerCandidates");

        // Listen for remote callee ICE candidates
        unsubCandidatesRef.current = subscribeToCallCandidates(
          roomCode,
          "calleeCandidates",
          callId,
          (candidate) => {
            const currentPc = pcRef.current;
            if (!currentPc) return;
            if (currentPc.remoteDescription) {
              void currentPc
                .addIceCandidate(new RTCIceCandidate(candidate))
                .catch(() => {});
            } else {
              pendingIceRef.current.push(candidate);
            }
          }
        );

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const calleeRole: PlayerId = myRole === "p1" ? "p2" : "p1";
        await startCallSignal(roomCode, {
          callId,
          type,
          status: "ringing",
          callerRole: myRole,
          callerName: myName,
          calleeRole,
          offer: {
            type: offer.type,
            sdp: offer.sdp ?? "",
          },
          createdAtMs: Date.now(),
        });

        attachMediaElements();
      } catch (err) {
        cleanupPeerAndMedia();
        showNotice(getFriendlyMediaError(err, type));
      }
    },
    [
      attachMediaElements,
      cleanupPeerAndMedia,
      myName,
      myRole,
      onCallActiveChange,
      roomCode,
      setupPeerConnection,
      showNotice,
    ]
  );

  // Trigger outgoing call when parent updates outgoingTrigger
  useEffect(() => {
    if (!outgoingTrigger) return;
    if (outgoingTrigger.id === lastTriggerIdRef.current) return;
    lastTriggerIdRef.current = outgoingTrigger.id;
    void handleStartOutgoingCall(outgoingTrigger.type);
  }, [outgoingTrigger, handleStartOutgoingCall]);

  // Accept incoming call (Callee)
  const handleAcceptIncoming = async () => {
    const call = incomingCall;
    if (!call || !call.offer) return;
    playNeonClick();
    triggerHaptic("tap");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === "undefined"
    ) {
      showNotice("المكالمات المباشرة غير مدعومة في هذا المتصفح.");
      await updateCallStatusSignal(roomCode, call.callId, "rejected").catch(
        () => {}
      );
      cleanupPeerAndMedia();
      return;
    }

    try {
      const localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video:
          call.type === "video"
            ? {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 480 },
              }
            : false,
      });

      localStreamRef.current = localStream;
      activeCallIdRef.current = call.callId;
      setCallType(call.type);

      const pc = setupPeerConnection(
        call.callId,
        localStream,
        "calleeCandidates"
      );

      unsubCandidatesRef.current = subscribeToCallCandidates(
        roomCode,
        "callerCandidates",
        call.callId,
        (candidate) => {
          const currentPc = pcRef.current;
          if (!currentPc) return;
          if (currentPc.remoteDescription) {
            void currentPc
              .addIceCandidate(new RTCIceCandidate(candidate))
              .catch(() => {});
          } else {
            pendingIceRef.current.push(candidate);
          }
        }
      );

      await pc.setRemoteDescription(new RTCSessionDescription(call.offer));
      await flushPendingIce(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await answerCallSignal(roomCode, call.callId, {
        type: answer.type,
        sdp: answer.sdp ?? "",
      });

      phaseRef.current = "connected";
      setPhase("connected");
      setIncomingCall(null);
      onCallActiveChange?.(true);
      attachMediaElements();
    } catch (err) {
      await updateCallStatusSignal(roomCode, call.callId, "rejected").catch(
        () => {}
      );
      cleanupPeerAndMedia();
      showNotice(getFriendlyMediaError(err, call.type));
    }
  };

  // Reject incoming call
  const handleRejectIncoming = async () => {
    const call = incomingCall;
    playNeonClick();
    triggerHaptic("tap");
    if (call) {
      await updateCallStatusSignal(roomCode, call.callId, "rejected").catch(
        () => {}
      );
    }
    cleanupPeerAndMedia();
  };

  // Hang up active or ringing call
  const handleHangUp = async () => {
    playNeonClick();
    triggerHaptic("tap");
    const cid = activeCallIdRef.current || incomingCall?.callId;
    cleanupPeerAndMedia();
    if (cid) {
      await updateCallStatusSignal(roomCode, cid, "ended").catch(() => {});
    }
  };

  // Toggle Microphone Mute
  const handleToggleMic = () => {
    playNeonClick();
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMicMuted(nextMuted);
  };

  // Toggle Video Camera
  const handleToggleCamera = () => {
    playNeonClick();
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !camOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
    setCamOff(nextOff);
  };

  // Subscribe to Firestore active call signaling document
  useEffect(() => {
    mountedAtRef.current = Date.now();

    const unsub = subscribeToActiveCall(roomCode, (call) => {
      if (!call) return;

      // Ignore stale old calls created before joining (> 90s old)
      const isFresh = call.createdAtMs >= mountedAtRef.current - 90_000;
      if (!isFresh && activeCallIdRef.current !== call.callId) return;

      // 1. Incoming ringing call for me
      if (
        call.status === "ringing" &&
        call.calleeRole === myRole &&
        phaseRef.current === "idle"
      ) {
        phaseRef.current = "incoming";
        setPhase("incoming");
        setCallType(call.type);
        setIncomingCall(call);
        activeCallIdRef.current = call.callId;
        playTurnChime();
        triggerHaptic("turn");
        return;
      }

      // 2. Caller receives callee's SDP Answer
      if (
        call.callId === activeCallIdRef.current &&
        call.callerRole === myRole &&
        call.status === "connected" &&
        call.answer &&
        pcRef.current &&
        !pcRef.current.currentRemoteDescription
      ) {
        const pc = pcRef.current;
        void pc
          .setRemoteDescription(new RTCSessionDescription(call.answer))
          .then(() => flushPendingIce(pc))
          .then(() => {
            phaseRef.current = "connected";
            setPhase("connected");
            attachMediaElements();
          })
          .catch(() => {});
        return;
      }

      // 3. Call ended or rejected by the other side
      if (
        call.callId === activeCallIdRef.current &&
        (call.status === "ended" || call.status === "rejected") &&
        phaseRef.current !== "idle"
      ) {
        const wasRejected = call.status === "rejected";
        cleanupPeerAndMedia();
        if (wasRejected && call.callerRole === myRole) {
          showNotice(`لم يتم الرد أو تم رفض المكالمة من ${partnerName}.`);
        }
      }
    });

    return () => {
      unsub();
      cleanupPeerAndMedia();
    };
  }, [
    attachMediaElements,
    cleanupPeerAndMedia,
    flushPendingIce,
    myRole,
    partnerName,
    roomCode,
    showNotice,
  ]);

  // Re-attach media elements whenever expanding/minimizing or phase updates
  useEffect(() => {
    if (phase === "calling" || phase === "connected") {
      attachMediaElements();
    }
  }, [phase, minimized, attachMediaElements]);

  // Call duration timer while connected
  useEffect(() => {
    if (phase !== "connected") return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  return (
    <>
      {/* Hidden audio output element for audio-only calls (playsInline + autoPlay for Safari/iOS) */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        className="hidden"
      />

      {/* Call Permission / Status Toast */}
      {callNotice && (
        <div className="fixed top-24 inset-x-0 z-[70] px-4 pointer-events-none">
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

      {/* INCOMING CALL MODAL (Callee) */}
      {phase === "incoming" && incomingCall && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 backdrop-blur-md px-4">
          <div className="cyber-card-pink rounded-3xl p-6 w-full max-w-sm text-center space-y-6">
            <div
              className="w-20 h-20 mx-auto rounded-full border-2 flex items-center justify-center animate-pulse glow-pink"
              style={{
                background: "var(--p1-soft)",
                borderColor: "var(--p1)",
                color: "var(--p1)",
              }}
            >
              {incomingCall.type === "video" ? (
                <Video className="w-9 h-9" />
              ) : (
                <PhoneIncoming className="w-9 h-9" />
              )}
            </div>

            <div className="space-y-1.5">
              <div
                className="text-xs font-extrabold"
                style={{ color: "var(--p2)" }}
              >
                {incomingCall.type === "video"
                  ? "📹 مكالمة فيديو واردة..."
                  : "📞 مكالمة صوتية واردة..."}
              </div>
              <h3
                className="text-2xl font-black"
                style={{ color: "var(--text-primary)" }}
              >
                {incomingCall.callerName || partnerName}
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleAcceptIncoming}
                className="py-3.5 px-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 glow-cyan active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p2)",
                  color: "var(--p2-on)",
                }}
              >
                <Phone className="w-4 h-4" />
                قبول
              </button>

              <button
                type="button"
                onClick={handleRejectIncoming}
                className="py-3.5 px-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 border active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p1)",
                  borderColor: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                <PhoneOff className="w-4 h-4" />
                رفض
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINIMIZED FLOATING CALL PILL (Allows playing games while talking!) */}
      {(phase === "calling" || phase === "connected") && minimized && (
        <div className="fixed top-3 inset-x-0 z-[65] px-3 pointer-events-none">
          <div
            className="max-w-md mx-auto pointer-events-auto rounded-2xl px-3.5 py-2.5 border backdrop-blur-xl shadow-2xl flex items-center justify-between gap-2"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--p2)",
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                style={{ background: "var(--p2)" }}
              />
              <span
                className="text-xs font-black truncate"
                style={{ color: "var(--text-primary)" }}
              >
                {callType === "video" ? "📹 فيديو" : "📞 صوتي"} مع{" "}
                {partnerName}
              </span>
              <span
                className="text-xs font-black tabular-nums"
                style={{ color: "var(--accent)" }}
              >
                {phase === "connected" ? formatDuration(elapsedSec) : "رنين..."}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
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

              <button
                type="button"
                onClick={() => setMinimized(false)}
                aria-label="تكبير نافذة المكالمة"
                className="p-2 rounded-xl border active:scale-90 transition cursor-pointer"
                style={{
                  background: "var(--p2-soft)",
                  borderColor: "var(--p2-border)",
                  color: "var(--p2)",
                }}
              >
                <Maximize2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleHangUp}
                aria-label="إنهاء المكالمة"
                className="p-2 rounded-xl active:scale-90 transition cursor-pointer"
                style={{
                  background: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE CALL MODAL (Voice or Video) */}
      {(phase === "calling" || phase === "connected") && !minimized && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div
            className="w-full max-w-md rounded-3xl border overflow-hidden shadow-2xl flex flex-col"
            style={{
              background: "var(--surface-card)",
              borderColor: "var(--p2-border)",
              color: "var(--text-primary)",
            }}
          >
            {/* Top Bar */}
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2"
              style={{
                background: "var(--surface-header)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                  style={{
                    background:
                      phase === "connected" ? "var(--p2)" : "var(--accent)",
                  }}
                />
                <div className="min-w-0">
                  <div className="text-sm font-black truncate">
                    {partnerName}
                  </div>
                  <div
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {phase === "calling"
                      ? "جاري الاتصال..."
                      : `${callType === "video" ? "مكالمة فيديو" : "مكالمة صوتية"} • ${formatDuration(elapsedSec)}`}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMinimized(true)}
                title="تصغير والعودة للعب أثناء المكالمة"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-extrabold active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--surface-subtle)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                }}
              >
                <Minimize2 className="w-3.5 h-3.5" />
                تصغير
              </button>
            </div>

            {/* Call Body */}
            {callType === "video" ? (
              <div className="relative w-full aspect-[3/4] max-h-[60dvh] bg-black overflow-hidden">
                {/* Remote Video Stream */}
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />

                {phase === "calling" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 text-white space-y-2">
                    <Video className="w-10 h-10 animate-pulse" />
                    <p className="text-sm font-black">
                      جاري الاتصال بـ {partnerName}...
                    </p>
                  </div>
                )}

                {/* Local Picture-in-Picture Camera Preview (muted!) */}
                <div
                  className="absolute bottom-3 left-3 w-28 aspect-[3/4] rounded-2xl overflow-hidden border-2 shadow-xl bg-black"
                  style={{ borderColor: "var(--p2)" }}
                >
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover scale-x-[-1] ${
                      camOff ? "opacity-0" : "opacity-100"
                    }`}
                  />
                  {camOff && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/85 text-white/70">
                      <VideoOff className="w-6 h-6" />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-4">
                <div
                  className="w-24 h-24 rounded-full border-2 flex items-center justify-center glow-cyan"
                  style={{
                    background: "var(--p2-soft)",
                    borderColor: "var(--p2)",
                    color: "var(--p2)",
                  }}
                >
                  <Phone className="w-10 h-10" />
                </div>
                <div className="space-y-1">
                  <div className="text-xl font-black">{partnerName}</div>
                  <div
                    className="text-sm font-extrabold tabular-nums"
                    style={{ color: "var(--accent)" }}
                  >
                    {phase === "calling"
                      ? "جاري الرنين..."
                      : formatDuration(elapsedSec)}
                  </div>
                </div>
                <p
                  className="text-xs max-w-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  يمكنك الضغط على «تصغير» لإكمال اللعب مع بقاء المكالمة شغالة!
                </p>
              </div>
            )}

            {/* Bottom Call Control Buttons */}
            <div
              className="p-4 border-t flex items-center justify-center gap-4"
              style={{
                background: "var(--surface-header)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {/* Mute / Unmute Mic */}
              <button
                type="button"
                onClick={handleToggleMic}
                aria-label={micMuted ? "تشغيل المايك" : "كتم المايك"}
                className="w-13 h-13 rounded-2xl border flex flex-col items-center justify-center gap-0.5 active:scale-95 transition cursor-pointer"
                style={
                  micMuted
                    ? {
                        background: "var(--p1-soft)",
                        borderColor: "var(--p1)",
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

              {/* Toggle Camera (Video Call only) */}
              {callType === "video" && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  aria-label={camOff ? "تشغيل الكاميرا" : "إيقاف الكاميرا"}
                  className="w-13 h-13 rounded-2xl border flex flex-col items-center justify-center gap-0.5 active:scale-95 transition cursor-pointer"
                  style={
                    camOff
                      ? {
                          background: "var(--p1-soft)",
                          borderColor: "var(--p1)",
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

              {/* Hang Up */}
              <button
                type="button"
                onClick={handleHangUp}
                aria-label="إنهاء المكالمة"
                className="px-6 h-13 rounded-2xl font-black text-sm inline-flex items-center justify-center gap-2 glow-pink active:scale-95 transition cursor-pointer"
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
