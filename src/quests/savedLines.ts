import { useSyncExternalStore } from "react";

export interface SavedQuestLine {
  lineId: string;
  questId: string;
  questTitleZh: string;
  questTitleEn: string;
  stepIndex: number;
  stepTitleZh: string;
  speakerEn: string;
  speakerZh: string;
  en: string;
  zh: string;
  audioUrl: string | null;
  savedAt: number;
}

const STORAGE_KEY = "word-atlas:saved-quest-lines:v1";
const MAX_SAVED_LINES = 500;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max = 600) => (typeof v === "string" ? v.slice(0, max) : "");

function sanitizeItem(v: unknown): SavedQuestLine | null {
  if (!isObj(v)) return null;
  const lineId = str(v.lineId, 160).trim();
  const questId = str(v.questId, 160).trim();
  const en = str(v.en, 1200).trim();
  if (!lineId || !questId || !en) return null;
  const stepIndex = typeof v.stepIndex === "number" && Number.isFinite(v.stepIndex) && v.stepIndex >= 1 ? Math.round(v.stepIndex) : 1;
  const savedAt = typeof v.savedAt === "number" && Number.isFinite(v.savedAt) && v.savedAt > 0 ? v.savedAt : Date.now();
  const audioUrl = typeof v.audioUrl === "string" && v.audioUrl.trim() ? v.audioUrl.trim().slice(0, 600) : null;
  return {
    lineId,
    questId,
    questTitleZh: str(v.questTitleZh, 200),
    questTitleEn: str(v.questTitleEn, 200),
    stepIndex,
    stepTitleZh: str(v.stepTitleZh, 200),
    speakerEn: str(v.speakerEn, 120),
    speakerZh: str(v.speakerZh, 120),
    en,
    zh: str(v.zh, 1200),
    audioUrl,
    savedAt,
  };
}

export function sanitizeSavedQuestLines(raw: unknown): SavedQuestLine[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SavedQuestLine[] = [];
  for (const item of raw) {
    const clean = sanitizeItem(item);
    if (!clean || seen.has(clean.lineId)) continue;
    seen.add(clean.lineId);
    out.push(clean);
    if (out.length >= MAX_SAVED_LINES) break;
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

function readFromStorage(): SavedQuestLine[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeSavedQuestLines(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeToStorage(items: SavedQuestLine[]) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage quota failures */
  }
}

let state: SavedQuestLine[] = readFromStorage();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = readFromStorage();
    emit();
  });
}

export function getSavedQuestLines(): SavedQuestLine[] {
  return state;
}

export function useSavedQuestLines(): SavedQuestLine[] {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function isQuestLineSaved(lineId: string): boolean {
  return state.some((x) => x.lineId === lineId);
}

export function toggleSavedQuestLine(item: Omit<SavedQuestLine, "savedAt">): boolean {
  const exists = state.some((x) => x.lineId === item.lineId);
  if (exists) {
    state = state.filter((x) => x.lineId !== item.lineId);
  } else {
    const next = sanitizeItem({ ...item, savedAt: Date.now() });
    if (!next) return false;
    state = [next, ...state].slice(0, MAX_SAVED_LINES);
  }
  writeToStorage(state);
  emit();
  return !exists;
}

export function removeSavedQuestLine(lineId: string) {
  if (!state.some((x) => x.lineId === lineId)) return;
  state = state.filter((x) => x.lineId !== lineId);
  writeToStorage(state);
  emit();
}

export function restoreSavedQuestLines(raw: unknown) {
  state = sanitizeSavedQuestLines(raw);
  writeToStorage(state);
  emit();
}

export function clearSavedQuestLines() {
  state = [];
  writeToStorage(state);
  emit();
}
