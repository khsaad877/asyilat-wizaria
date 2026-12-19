"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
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
import type { ChatMessageDoc, PlayerId } from "@/lib/types";

interface RoomChatProps {
  roomCode: string;
  myRole: PlayerId;
  myName: string;
  partnerName: string;
  isOpen: boolean;
  onClose: () => void;
  onUnreadChange: (count: number) => void;
}

const MAX_VOICE_SECONDS = 18;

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

function pickSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/mp4",
    "audio/webm",
    "audio/aac",
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Continue checking
    }
  }
  return undefined;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("تعذر قراءة الملف الصوتي"));
      }
    };
    reader.onerror = () => reject(new Error("تعذر تحويل التسجيل الصوتي"));
    reader.readAsDataURL(blob);
  });
}

function VoiceNotePlayer({
  src,
  durationSec,
  isMine,
}: {
  src: string;
  durationSec: number;
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDur, setTotalDur] = useState(durationSec);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[185px] py-0.5">
      <audio
        ref={audioRef}
        src={src}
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
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
      />

      <button
        type="button"
        onClick={handleTogglePlay}
        aria-label={playing ? "إيقاف الصوت" : "تشغيل الرسالة الصوتية"}
        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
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
              ? "rgba(255,255,255,0.25)"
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
        <div className="flex items-center justify-between text-[10px] font-bold opacity-85 tabular-nums">
          <span>🎙 رسالة صوتية</span>
          <span>
            {playing ? formatSeconds(currentTime) : formatSeconds(totalDur)}
          </span>
        </div>
      </div>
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
}: RoomChatProps) {
  const [messages, setMessages] = useState<ChatMessageDoc[]>([]);
  const [draft, setDraft] = useState("");
  const [sendingText, setSendingText] = useState(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sendingAudio, setSendingAudio] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const isOpenRef = useRef(isOpen);
  const initializedRef = useRef(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const unreadRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const cancelRecordingRef = useRef<boolean>(false);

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

    const unsub = subscribeToChatMessages(roomCode, (list) => {
      if (!initializedRef.current) {
        list.forEach((m) => seenMsgIdsRef.current.add(m.id));
        initializedRef.current = true;
        setMessages(list);
        return;
      }

      let newlyArrivedFromOther = 0;
      list.forEach((m) => {
        if (!seenMsgIdsRef.current.has(m.id)) {
          seenMsgIdsRef.current.add(m.id);
          if (m.senderRole !== myRole) {
            newlyArrivedFromOther += 1;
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
        }
      }

      if (isOpenRef.current) {
        window.setTimeout(() => {
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 60);
      }
    });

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
    playNeonClick();
    setSendingText(true);
    setDraft("");
    try {
      await sendChatTextMessage(roomCode, myRole, myName, clean);
    } finally {
      setSendingText(false);
    }
  };

  const stopAndFinalizeRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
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
    setMicError(null);
    playNeonClick();

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError(
        "التسجيل الصوتي غير مدعوم في هذا المتصفح أو يتطلب اتصالاً آمناً (HTTPS)."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelRecordingRef.current = false;

      const mimeType = pickSupportedAudioMime();
      const options: MediaRecorderOptions = {
        audioBitsPerSecond: 24000,
        ...(mimeType ? { mimeType } : {}),
      };

      const recorder = new MediaRecorder(stream, options);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingRef.current;
        const duration = Math.max(
          1,
          Math.round((Date.now() - recordStartRef.current) / 1000)
        );
        const recordedChunks = [...chunksRef.current];
        const finalType =
          recorder.mimeType || mimeType || recordedChunks[0]?.type || "audio/mp4";

        cleanupMedia();
        setRecordSeconds(0);

        if (wasCancelled || recordedChunks.length === 0) return;

        setSendingAudio(true);
        try {
          const blob = new Blob(recordedChunks, { type: finalType });
          const dataUrl = await blobToDataUrl(blob);
          await sendChatAudioMessage(
            roomCode,
            myRole,
            myName,
            dataUrl,
            duration
          );
          triggerHaptic("tap");
        } catch (err) {
          setMicError(
            err instanceof Error
              ? err.message
              : "تعذر إرسال الرسالة الصوتية حالياً"
          );
        } finally {
          setSendingAudio(false);
        }
      };

      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);
      triggerHaptic("tap");
      recorder.start();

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
          setMicError(
            "تم رفض صلاحية المايكروفون. في الآيفون/Safari اضغط على (aA) بشريط العنوان → إعدادات الموقع → اسمح بالمايكروفون ثم أعد المحاولة."
          );
          return;
        }
        if (err.name === "NotFoundError") {
          setMicError("لم يتم العثور على مايكروفون متصل بهذا الجهاز.");
          return;
        }
      }
      setMicError("تعذر الوصول للمايكروفون. تأكد من تفعيل الصلاحية والمحاولة مرة أخرى.");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm">
      {/* Backdrop click to dismiss */}
      <button
        type="button"
        aria-label="إغلاق الشات"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />

      {/* Mobile-First Bottom Sheet Drawer */}
      <section
        role="dialog"
        aria-label="محادثة الغرفة"
        className="relative w-full max-w-lg h-[78dvh] max-h-[640px] rounded-t-3xl border-t border-x flex flex-col overflow-hidden shadow-2xl"
        style={{
          background: "var(--surface-card)",
          borderColor: "var(--p2-border)",
          color: "var(--text-primary)",
        }}
      >
        {/* Drawer Header */}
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
                مع {partnerName} • نص وصوت (حتى {MAX_VOICE_SECONDS}ث)
              </p>
            </div>
          </div>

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
                أرسل رسالة نصية أو اضغط على زر المايك لإرسال رسالة صوتية سريعة!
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
                    className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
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

        {/* Mic Error Alert */}
        {micError && (
          <div
            className="mx-3.5 mb-2 rounded-xl px-3 py-2 border text-[11px] font-bold flex items-start gap-2"
            style={{
              background: "var(--p1-soft)",
              borderColor: "var(--p1-border)",
              color: "var(--p1)",
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{micError}</span>
            <button
              type="button"
              onClick={() => setMicError(null)}
              className="p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer Footer (Text or Live Voice Recorder) */}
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
                title="تسجيل رسالة صوتية"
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
