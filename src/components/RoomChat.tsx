"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  MessageCircle,
  Mic,
  Pause,
  Phone,
  Play,
  Send,
  Square,
  Trash2,
  Video,
  X,
} from "lucide-react";
import {
  sendChatAudioMessage,
  sendChatTextMessage,
  subscribeToChatMessages,
} from "@/lib/gameService";
import {
  playNeonClick,
  playReactionPop,
  triggerHaptic,
} from "@/lib/soundEffects";
import type { CallType, ChatMessageDoc, PlayerId } from "@/lib/types";

interface RoomChatProps {
  roomCode: string;
  myRole: PlayerId;
  myName: string;
  partnerName: string;
  isOpen: boolean;
  onClose: () => void;
  onUnreadChange: (count: number) => void;
  onIncomingMessageWhenClosed: (msg: ChatMessageDoc) => void;
  onStartCall?: (type: CallType) => void;
}

const MAX_VOICE_SECONDS = 15;
const TARGET_AUDIO_BPS = 24000; // <= 32kbps keeps 15s Base64 clips tiny (~60KB)

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString("ar-SA", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function isSafariOrIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /^((?!chrome|android|crios|fxios).)*safari/i.test(ua);
  return isIOS || isSafari;
}

/**
 * Strictly inspects MediaRecorder.isTypeSupported:
 * - Prefers audio/mp4 on Safari / iOS
 * - Prefers audio/webm;codecs=opus on Chrome / Firefox / Android
 * - Falls back automatically to browser default if none match
 */
function pickBestAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const canCheck = typeof MediaRecorder.isTypeSupported === "function";
  if (!canCheck) return undefined;

  const candidates = isSafariOrIOS()
    ? [
        "audio/mp4",
        "audio/mp4;codecs=mp4a.40.2",
        "audio/aac",
        "audio/webm;codecs=opus",
        "audio/webm",
      ]
    : [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];

  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Try next candidate
    }
  }
  return undefined;
}

function createSafeMediaRecorder(
  stream: MediaStream,
  preferredMime?: string
): MediaRecorder {
  const attempts: Array<MediaRecorderOptions | undefined> = [];
  if (preferredMime) {
    attempts.push({
      mimeType: preferredMime,
      audioBitsPerSecond: TARGET_AUDIO_BPS,
    });
    attempts.push({ mimeType: preferredMime });
  }
  attempts.push({ audioBitsPerSecond: TARGET_AUDIO_BPS });
  attempts.push(undefined);

  for (const opts of attempts) {
    try {
      return opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
    } catch {
      // Try next fallback configuration
    }
  }
  return new MediaRecorder(stream);
}

function normalizeAudioMime(rawMime?: string): string {
  const clean = (rawMime || "").trim();
  if (!clean || clean === "application/octet-stream") {
    return isSafariOrIOS() ? "audio/mp4" : "audio/webm";
  }
  // Safari sometimes tags audio-only mp4 recordings as video/mp4
  if (clean.startsWith("video/mp4")) {
    return clean.replace(/^video\/mp4/, "audio/mp4");
  }
  return clean;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("تعذر قراءة بيانات الملف الصوتي"));
      }
    };
    reader.onerror = () => reject(new Error("تعذر تحويل التسجيل الصوتي"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Converts a stored Base64 Data URL into a native Blob Object URL for 100% reliable iOS Safari <audio> playback.
 */
function dataUrlToBlobUrl(dataUrl: string, fallbackMime?: string): string {
  if (typeof window === "undefined") return dataUrl;
  try {
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx === -1) return dataUrl;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+);base64/i);
    const mime = normalizeAudioMime(mimeMatch?.[1] || fallbackMime);

    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return dataUrl;
  }
}

function VoiceNotePlayer({
  src,
  mimeType,
  durationSec,
  isMine,
}: {
  src: string;
  mimeType?: string;
  durationSec: number;
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrl = useMemo(
    () => dataUrlToBlobUrl(src, mimeType),
    [src, mimeType]
  );
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDur, setTotalDur] = useState(durationSec);
  const [playError, setPlayError] = useState(false);

  useEffect(() => {
    return () => {
      if (objectUrl.startsWith("blob:")) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  // Synchronous user-gesture play() call — critical for 1-tap playback on iPhone Safari
  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    setPlayError(false);

    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }

    if (el.ended) {
      el.currentTime = 0;
    }

    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setPlaying(true);
        })
        .catch(() => {
          setPlaying(false);
          setPlayError(true);
        });
    } else {
      setPlaying(true);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2.5 min-w-[195px] py-0.5">
        <audio
          ref={audioRef}
          src={objectUrl}
          preload="metadata"
          playsInline
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setTotalDur(Math.round(d));
          }}
          onTimeUpdate={(e) => {
            const cur = e.currentTarget.currentTime;
            const dur =
              Number.isFinite(e.currentTarget.duration) &&
              e.currentTarget.duration > 0
                ? e.currentTarget.duration
                : totalDur || 1;
            setCurrentTime(cur);
            setProgress(Math.min(100, (cur / dur) * 100));
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
            setCurrentTime(0);
          }}
          onError={() => {
            setPlaying(false);
            setPlayError(true);
          }}
        />

        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={playing ? "إيقاف الصوت" : "تشغيل الرسالة الصوتية"}
          className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
          style={
            isMine
              ? { background: "rgba(0,0,0,0.22)", color: "currentColor" }
              : { background: "var(--p2)", color: "var(--p2-on)" }
          }
        >
          {playing ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current" />
          )}
        </button>

        <div className="flex-1 space-y-1">
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{
              background: isMine
                ? "rgba(255,255,255,0.28)"
                : "var(--border-subtle)",
            }}
          >
            <div
              style={{
                width: `${progress}%`,
                background: isMine ? "currentColor" : "var(--p2)",
              }}
              className="h-full rounded-full transition-all duration-150"
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-bold opacity-90 tabular-nums">
            <span>🎤 رسالة صوتية</span>
            <span>
              {playing ? formatSeconds(currentTime) : formatSeconds(totalDur)}
            </span>
          </div>
        </div>
      </div>

      {playError && (
        <div className="text-[10px] font-bold opacity-90">
          تعذر تشغيل الصوت على هذا المتصفح (جرب رفع مستوى الصوت أو تحديث الصفحة)
        </div>
      )}
    </div>
  );
}

export default function RoomChat({
  roomCode,
  myRole,
  myName,
  partnerName,
  isOpen,
  onClose,
  onUnreadChange,
  onIncomingMessageWhenClosed,
  onStartCall,
}: RoomChatProps) {
  const [messages, setMessages] = useState<ChatMessageDoc[]>([]);
  const [draft, setDraft] = useState("");
  const [sendingText, setSendingText] = useState(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sendingAudio, setSendingAudio] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const isOpenRef = useRef(isOpen);
  const initializedRef = useRef(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const unreadRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const onIncomingRef = useRef(onIncomingMessageWhenClosed);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const cancelRecordingRef = useRef<boolean>(false);

  useEffect(() => {
    onIncomingRef.current = onIncomingMessageWhenClosed;
  }, [onIncomingMessageWhenClosed]);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      unreadRef.current = 0;
      onUnreadChange(0);
      window.setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    }
  }, [isOpen, onUnreadChange]);

  // Subscribe to realtime chat messages in Firestore
  useEffect(() => {
    initializedRef.current = false;
    seenMsgIdsRef.current.clear();

    const unsub = subscribeToChatMessages(
      roomCode,
      (list) => {
        if (!initializedRef.current) {
          list.forEach((m) => seenMsgIdsRef.current.add(m.id));
          initializedRef.current = true;
          setMessages(list);
          return;
        }

        let newlyArrivedFromOther = 0;
        let latestFromOther: ChatMessageDoc | null = null;

        list.forEach((m) => {
          if (!seenMsgIdsRef.current.has(m.id)) {
            seenMsgIdsRef.current.add(m.id);
            if (m.senderRole !== myRole) {
              newlyArrivedFromOther += 1;
              latestFromOther = m;
            }
          }
        });

        setMessages(list);

        if (newlyArrivedFromOther > 0) {
          playReactionPop();
          triggerHaptic("tap");
          if (!isOpenRef.current) {
            unreadRef.current += newlyArrivedFromOther;
            onUnreadChange(unreadRef.current);
            if (latestFromOther) {
              onIncomingRef.current(latestFromOther);
            }
          }
        }

        if (isOpenRef.current) {
          window.setTimeout(() => {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }, 60);
        }
      },
      (err) => {
        setChatError(`خطأ في تحديث المحادثة: ${err.message}`);
      }
    );

    return () => unsub();
  }, [roomCode, myRole, onUnreadChange]);

  const cleanupMedia = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      cancelRecordingRef.current = true;
      cleanupMedia();
    };
  }, []);

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || sendingText) return;
    setChatError(null);
    playNeonClick();
    setSendingText(true);
    setDraft("");
    try {
      await sendChatTextMessage(roomCode, myRole, myName, clean);
    } catch (err) {
      setDraft(clean);
      setChatError(
        err instanceof Error ? err.message : "فشل إرسال الرسالة، حاول مجدداً"
      );
    } finally {
      setSendingText(false);
    }
  };

  const stopAndFinalizeRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsRecording(false);
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  const handleCancelRecording = () => {
    playNeonClick();
    cancelRecordingRef.current = true;
    stopAndFinalizeRecording();
    cleanupMedia();
    setRecordSeconds(0);
  };

  const handleStartRecording = async () => {
    setChatError(null);
    playNeonClick();

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setChatError(
        "التسجيل الصوتي غير مدعوم في هذا المتصفح أو يتطلب فتح الموقع عبر HTTPS."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelRecordingRef.current = false;

      const preferredMime = pickBestAudioMimeType();
      const recorder = createSafeMediaRecorder(stream, preferredMime);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        cleanupMedia();
        setIsRecording(false);
        setChatError("حدث خطأ أثناء تسجيل الصوت، يرجى المحاولة مجدداً.");
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingRef.current;
        const duration = Math.max(
          1,
          Math.min(
            MAX_VOICE_SECONDS,
            Math.round((Date.now() - recordStartRef.current) / 1000)
          )
        );
        const recordedChunks = [...chunksRef.current];
        // Use actual recorder.mimeType first (critical for iOS Safari)
        const actualMime = normalizeAudioMime(
          recorder.mimeType || preferredMime || recordedChunks[0]?.type
        );

        cleanupMedia();
        setRecordSeconds(0);

        if (wasCancelled) return;
        if (recordedChunks.length === 0) {
          setChatError("لم يتم التقاط صوت، حاول الضغط لفترة أطول قليلاً.");
          return;
        }

        setSendingAudio(true);
        try {
          const blob = new Blob(recordedChunks, { type: actualMime });
          if (blob.size < 100) {
            throw new Error("المقطع الصوتي قصير جداً، حاول التسجيل مجدداً");
          }
          const dataUrl = await blobToDataUrl(blob);
          await sendChatAudioMessage(
            roomCode,
            myRole,
            myName,
            dataUrl,
            duration,
            actualMime
          );
          triggerHaptic("tap");
        } catch (err) {
          setChatError(
            err instanceof Error
              ? err.message
              : "تعذر حفظ الرسالة الصوتية في قاعدة البيانات، حاول مرة أخرى"
          );
        } finally {
          setSendingAudio(false);
        }
      };

      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);
      triggerHaptic("tap");

      // Use 250ms timeslice so Safari & Chrome flush chunks reliably even for short clips
      try {
        recorder.start(250);
      } catch {
        recorder.start();
      }

      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor(
          (Date.now() - recordStartRef.current) / 1000
        );
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_VOICE_SECONDS) {
          stopAndFinalizeRecording();
        }
      }, 250);
    } catch (err) {
      cleanupMedia();
      setIsRecording(false);
      if (err instanceof Error) {
        if (
          err.name === "NotAllowedError" ||
          err.name === "PermissionDeniedError"
        ) {
          setChatError(
            "تم رفض صلاحية المايكروفون. في الآيفون/Safari اضغط على (aA) بشريط العنوان ← إعدادات الموقع ← اسمح بالمايكروفون ثم أعد المحاولة."
          );
          return;
        }
        if (err.name === "NotFoundError") {
          setChatError("لم يتم العثور على مايكروفون متصل بهذا الجهاز.");
          return;
        }
      }
      setChatError(
        "تعذر تشغيل المايكروفون. تأكد من منح الصلاحية للمتصفح والمحاولة مرة أخرى."
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/60 backdrop-blur-sm">
      <button
        type="button"
        aria-label="إغلاق الشات"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />

      <section
        role="dialog"
        aria-label="محادثة الغرفة"
        className="relative w-full max-w-lg h-[80dvh] max-h-[660px] rounded-t-3xl border-t border-x flex flex-col overflow-hidden shadow-2xl"
        style={{
          background: "var(--surface-card)",
          borderColor: "var(--p2-border)",
          color: "var(--text-primary)",
        }}
      >
        {/* Drawer Header + Quick Voice/Video Call Buttons */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{
            background: "var(--surface-header)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                background: "var(--p2-soft)",
                borderColor: "var(--p2-border)",
                color: "var(--p2)",
              }}
            >
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black truncate">
                شات الغرفة المباشر
              </h2>
              <p
                className="text-[11px] font-bold truncate"
                style={{ color: "var(--text-muted)" }}
              >
                مع {partnerName} • صوت حتى {MAX_VOICE_SECONDS}ث
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onStartCall && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    playNeonClick();
                    onClose();
                    onStartCall("audio");
                  }}
                  title="مكالمة صوتية"
                  aria-label="بدء مكالمة صوتية"
                  className="p-2 rounded-xl border active:scale-95 transition cursor-pointer"
                  style={{
                    background: "var(--p2-soft)",
                    borderColor: "var(--p2-border)",
                    color: "var(--p2)",
                  }}
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playNeonClick();
                    onClose();
                    onStartCall("video");
                  }}
                  title="مكالمة فيديو"
                  aria-label="بدء مكالمة فيديو"
                  className="p-2 rounded-xl border active:scale-95 transition cursor-pointer"
                  style={{
                    background: "var(--p1-soft)",
                    borderColor: "var(--p1-border)",
                    color: "var(--p1)",
                  }}
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                playNeonClick();
                onClose();
              }}
              aria-label="إغلاق المحادثة"
              className="p-2 rounded-xl border active:scale-95 transition cursor-pointer"
              style={{
                background: "var(--surface-subtle)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
              <div
                className="w-12 h-12 rounded-2xl border flex items-center justify-center"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }}
              >
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="text-sm font-black">لا توجد رسائل بعد</p>
              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                أرسل رسالة نصية أو اضغط زر المايك لإرسال رسالة صوتية (حتى{" "}
                {MAX_VOICE_SECONDS} ثانية)!
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderRole === myRole;
              const isHostMsg = msg.senderRole === "p1";

              const bubbleStyle: React.CSSProperties = isMine
                ? {
                    background: isHostMsg ? "var(--p1)" : "var(--p2)",
                    color: isHostMsg ? "var(--p1-on)" : "var(--p2-on)",
                  }
                : {
                    background: "var(--surface-input)",
                    color: "var(--text-primary)",
                    borderColor: isHostMsg
                      ? "var(--p1-border)"
                      : "var(--p2-border)",
                  };

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isMine ? "items-start" : "items-end"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                      isMine ? "rounded-tr-sm" : "rounded-tl-sm border"
                    }`}
                    style={bubbleStyle}
                  >
                    {!isMine && msg.senderName && (
                      <div
                        className="text-[10px] font-black mb-1"
                        style={{
                          color: isHostMsg ? "var(--p1)" : "var(--p2)",
                        }}
                      >
                        {msg.senderName}
                      </div>
                    )}

                    {msg.type === "audio" && msg.audioDataUrl ? (
                      <VoiceNotePlayer
                        src={msg.audioDataUrl}
                        mimeType={msg.audioMimeType}
                        durationSec={msg.audioDurationSec ?? 1}
                        isMine={isMine}
                      />
                    ) : (
                      <p className="text-sm font-bold leading-relaxed break-words whitespace-pre-wrap">
                        {msg.text}
                      </p>
                    )}

                    <div className="mt-1 text-[9px] font-bold opacity-70 text-left tabular-nums">
                      {formatMessageTime(msg.clientTs)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Error Alert (Mic permission or Firestore save failure) */}
        {chatError && (
          <div
            className="mx-3.5 mb-2 rounded-xl px-3 py-2 border text-[11px] font-bold flex items-start gap-2"
            style={{
              background: "var(--p1-soft)",
              borderColor: "var(--p1-border)",
              color: "var(--p1)",
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{chatError}</span>
            <button
              type="button"
              onClick={() => setChatError(null)}
              className="p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer Footer */}
        <div
          className="p-3 border-t shrink-0"
          style={{
            background: "var(--surface-header)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {isRecording ? (
            <div
              className="rounded-2xl px-3 py-2.5 border flex items-center justify-between gap-2"
              style={{
                background: "var(--p1-soft)",
                borderColor: "var(--p1-border)",
              }}
            >
              <button
                type="button"
                onClick={handleCancelRecording}
                title="إلغاء التسجيل"
                className="p-2 rounded-xl border active:scale-90 transition cursor-pointer"
                style={{
                  background: "var(--surface-card)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 font-black text-sm tabular-nums">
                <span
                  className="w-2.5 h-2.5 rounded-full animate-ping"
                  style={{ background: "var(--p1)" }}
                />
                <span style={{ color: "var(--p1)" }}>
                  جاري التسجيل {formatSeconds(recordSeconds)} /{" "}
                  {formatSeconds(MAX_VOICE_SECONDS)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  playNeonClick();
                  stopAndFinalizeRecording();
                }}
                className="px-3.5 py-2 rounded-xl font-black text-xs inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
                style={{
                  background: "var(--p1)",
                  color: "var(--p1-on)",
                }}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                إرسال
              </button>
            </div>
          ) : (
            <form onSubmit={handleSendText} className="flex items-center gap-2">
              <button
                type="button"
                disabled={sendingAudio}
                onClick={handleStartRecording}
                title="تسجيل رسالة صوتية (حتى 15 ثانية)"
                aria-label="تسجيل رسالة صوتية"
                className="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 active:scale-95 transition cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--p1-soft)",
                  borderColor: "var(--p1-border)",
                  color: "var(--p1)",
                }}
              >
                {sendingAudio ? (
                  <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>

              <input
                type="text"
                maxLength={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="اكتب رسالة سريعة..."
                className="flex-1 px-3.5 py-2.5 rounded-2xl border text-sm font-bold focus:outline-none"
                style={{
                  background: "var(--surface-input)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                }}
              />

              <button
                type="submit"
                disabled={!draft.trim() || sendingText}
                aria-label="إرسال الرسالة"
                className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 active:scale-95 transition cursor-pointer disabled:opacity-45"
                style={{
                  background: "var(--p2)",
                  color: "var(--p2-on)",
                }}
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
