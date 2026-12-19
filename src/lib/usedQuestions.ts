import type {
  QuestionCategory,
  QuestionIntensity,
  RoomMode,
} from "./types";

const USED_STORAGE_KEY = "wizaria_used_questions_v1";
const RESET_VERSIONS_KEY = "wizaria_used_reset_ver_v1";

type UsedStoreMap = Record<string, string[]>;
type ResetVerMap = Record<string, number>;

export function getQuestionBucketKey(
  roomMode: RoomMode,
  embarrassingMode: boolean,
  category: QuestionCategory
): string {
  const intensity: QuestionIntensity = embarrassingMode
    ? "embarrassing"
    : "normal";
  return `${roomMode}_${intensity}_${category}`;
}

function readMap<T>(key: string): Record<string, T> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function writeMap<T>(key: string, data: Record<string, T>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode issues
  }
}

export function getLocalUsedIds(bucketKey: string): string[] {
  const map: UsedStoreMap = readMap<string[]>(USED_STORAGE_KEY);
  const list = map[bucketKey];
  return Array.isArray(list) ? list : [];
}

export function markLocalQuestionUsed(
  bucketKey: string,
  questionId: string | null | undefined
): void {
  if (!questionId) return;
  const map: UsedStoreMap = readMap<string[]>(USED_STORAGE_KEY);
  const current = Array.isArray(map[bucketKey]) ? map[bucketKey] : [];
  if (current.includes(questionId)) return;
  map[bucketKey] = [...current, questionId];
  writeMap(USED_STORAGE_KEY, map);
}

export function clearLocalUsedIds(bucketKey: string): void {
  const map: UsedStoreMap = readMap<string[]>(USED_STORAGE_KEY);
  if (bucketKey in map) {
    delete map[bucketKey];
    writeMap(USED_STORAGE_KEY, map);
  }
}

/**
 * Syncs local device cache whenever Host triggers a category reset on Firestore.
 */
export function syncLocalResetVersion(
  bucketKey: string,
  remoteVersion: number | undefined
): void {
  if (!remoteVersion || remoteVersion <= 0) return;
  const verMap: ResetVerMap = readMap<number>(RESET_VERSIONS_KEY);
  const localVer = verMap[bucketKey] ?? 0;
  if (remoteVersion > localVer) {
    clearLocalUsedIds(bucketKey);
    verMap[bucketKey] = remoteVersion;
    writeMap(RESET_VERSIONS_KEY, verMap);
  }
}
