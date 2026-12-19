import type { PlayerId, StoredSession } from "./types";

const SESSION_PREFIX = "wizaria_session_";

export function getSessionKey(roomCode: string): string {
  return `${SESSION_PREFIX}${roomCode.trim()}`;
}

export function saveRoomSession(
  roomCode: string,
  role: PlayerId,
  name: string
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: StoredSession = {
      role,
      name: name.trim(),
      roomCode: roomCode.trim(),
      savedAt: Date.now(),
    };
    window.localStorage.setItem(
      getSessionKey(roomCode),
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

export function loadRoomSession(roomCode: string): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getSessionKey(roomCode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.role === "string" &&
      /^p[1-8]$/.test(parsed.role) &&
      typeof parsed.name === "string" &&
      parsed.name.trim().length > 0
    ) {
      return {
        role: parsed.role,
        name: parsed.name.trim(),
        roomCode: roomCode.trim(),
        savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRoomSession(roomCode: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getSessionKey(roomCode));
  } catch {
    // Ignore storage errors
  }
}
