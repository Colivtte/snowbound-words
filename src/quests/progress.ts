import { useSyncExternalStore } from "react";

export interface QuestListeningEntry {
  questId: string;
  questTitleZh: string;
  step: number;
  totalSteps: number;
  stepTitleZh: string;
  lineId?: string;
  speakerZh?: string;
  lineEn?: string;
  updatedAt: number;
}

export interface QuestProgressState {
  last: QuestListeningEntry | null;
  byQuest: Record<string, QuestListeningEntry>;
}

const STORAGE_KEY = "word-atlas:quest-progress:v1";

const emptyState = (): QuestProgressState => ({ last: null, byQuest: {} });

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function validEntry(v: unknown): v is QuestListeningEntry {
  return (
    isObj(v) &&
    typeof v.questId === "string" &&
    v.questId.length > 0 &&
    typeof v.questTitleZh === "string" &&
    typeof v.step === "number" &&
    Number.isFinite(v.step) &&
    v.step >= 1 &&
    typeof v.totalSteps === "number" &&
    Number.isFinite(v.totalSteps) &&
    v.totalSteps >= 1 &&
    typeof v.stepTitleZh === "string" &&
    typeof v.updatedAt === "number" &&
    Number.isFinite(v.updatedAt)
  );
}

export function sanitizeQuestProgress(raw: unknown): QuestProgressState {
  if (!isObj(raw)) return emptyState();
  const byQuest: Record<string, QuestListeningEntry> = {};
  if (isObj(raw.byQuest)) {
    for (const [k, v] of Object.entries(raw.byQuest)) {
      if (validEntry(v)) byQuest[k] = v;
    }
  }
  const last = validEntry(raw.last) ? raw.last : null;
  if (last && !byQuest[last.questId]) byQuest[last.questId] = last;
  return { last, byQuest };
}

function loadFromStorage(): QuestProgressState {
  if (typeof localStorage === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeQuestProgress(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

let state: QuestProgressState = loadFromStorage();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

function persist() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota failures */
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = loadFromStorage();
    emit();
  });
}

export function getQuestProgress(): QuestProgressState {
  return state;
}

export function saveQuestProgress(
  patch: Omit<QuestListeningEntry, "updatedAt">,
  opts?: { preserveLineIfSameStep?: boolean },
) {
  const prev = state.byQuest[patch.questId];
  const keepLine =
    opts?.preserveLineIfSameStep &&
    prev &&
    prev.step === patch.step &&
    !patch.lineId &&
    !!prev.lineId;

  const entry: QuestListeningEntry = {
    questId: patch.questId,
    questTitleZh: patch.questTitleZh,
    step: patch.step,
    totalSteps: patch.totalSteps,
    stepTitleZh: patch.stepTitleZh,
    lineId: keepLine ? prev.lineId : patch.lineId,
    speakerZh: keepLine ? prev.speakerZh : patch.speakerZh,
    lineEn: keepLine ? prev.lineEn : patch.lineEn,
    updatedAt: Date.now(),
  };

  state = {
    last: entry,
    byQuest: { ...state.byQuest, [entry.questId]: entry },
  };
  persist();
  emit();
}

export function restoreQuestProgress(raw: unknown) {
  const next = sanitizeQuestProgress(raw);
  if (!next.last && !Object.keys(next.byQuest).length) return;
  state = next;
  persist();
  emit();
}

export function clearQuestProgress() {
  state = emptyState();
  persist();
  emit();
}

export function useQuestProgress(): QuestProgressState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function formatRelativeTime(ts: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return "刚刚";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "昨天";
  if (diffDay < 30) return `${diffDay} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
