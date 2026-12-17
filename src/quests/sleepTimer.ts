import { useSyncExternalStore } from "react";

export type SleepTimerMode = "off" | "step" | "minutes";
export type SleepTimerPreset = "off" | "step" | 15 | 30 | 45 | 60;

export interface SleepTimerSnapshot {
  mode: SleepTimerMode;
  minutes: number;
  endsAt: number | null;
  stopAmbience: boolean;
  remainingMs: number;
}

const STOP_AMBIENCE_KEY = "word-atlas:sleep-timer-stop-ambience";

function readStopAmbience(): boolean {
  if (typeof localStorage === "undefined") return true;
  try {
    return localStorage.getItem(STOP_AMBIENCE_KEY) !== "0";
  } catch {
    return true;
  }
}

let state: SleepTimerSnapshot = {
  mode: "off",
  minutes: 0,
  endsAt: null,
  stopAmbience: readStopAmbience(),
  remainingMs: 0,
};

let ticker: number | null = null;
const listeners = new Set<() => void>();
const expireHandlers = new Set<(opts: { stopAmbience: boolean; reason: "countdown" | "step" }) => void>();

function emit() {
  listeners.forEach((l) => l());
}

function stopTicker() {
  if (ticker !== null && typeof window !== "undefined") {
    window.clearInterval(ticker);
  }
  ticker = null;
}

function triggerExpire(reason: "countdown" | "step") {
  const stopAmbience = state.stopAmbience;
  stopTicker();
  state = { ...state, mode: "off", minutes: 0, endsAt: null, remainingMs: 0 };
  emit();
  expireHandlers.forEach((fn) => fn({ stopAmbience, reason }));
}

function syncRemaining(now = Date.now()) {
  if (state.mode !== "minutes" || state.endsAt === null) return;
  const rem = state.endsAt - now;
  if (rem <= 0) {
    triggerExpire("countdown");
    return;
  }
  state = { ...state, remainingMs: rem };
  emit();
}

function startTicker() {
  if (typeof window === "undefined" || ticker !== null) return;
  ticker = window.setInterval(() => syncRemaining(), 1000);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncRemaining();
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getSleepTimer(): SleepTimerSnapshot {
  return state;
}

export function useSleepTimer(): SleepTimerSnapshot {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function registerSleepTimerExpire(
  handler: (opts: { stopAmbience: boolean; reason: "countdown" | "step" }) => void,
) {
  expireHandlers.add(handler);
  return () => {
    expireHandlers.delete(handler);
  };
}

export function setSleepTimerPreset(preset: SleepTimerPreset, now = Date.now()) {
  stopTicker();
  if (preset === "off") {
    state = { ...state, mode: "off", minutes: 0, endsAt: null, remainingMs: 0 };
    emit();
    return;
  }
  if (preset === "step") {
    state = { ...state, mode: "step", minutes: 0, endsAt: null, remainingMs: 0 };
    emit();
    return;
  }
  const ms = preset * 60_000;
  state = { ...state, mode: "minutes", minutes: preset, endsAt: now + ms, remainingMs: ms };
  emit();
  startTicker();
}

export function setSleepTimerStopAmbience(enabled: boolean) {
  state = { ...state, stopAmbience: enabled };
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(STOP_AMBIENCE_KEY, enabled ? "1" : "0");
    } catch {
      /* ignore storage errors */
    }
  }
  emit();
}

/**
 * Called by Quests reader when the final line of a step finishes playing.
 * Returns true if the timer was set to "播完本节停" and has now triggered stop.
 */
export function consumeSleepTimerStepEnd(): boolean {
  if (state.mode !== "step") return false;
  triggerExpire("step");
  return true;
}

/** Advance countdown check manually (primarily for deterministic unit tests). */
export function checkSleepTimerAt(now: number) {
  syncRemaining(now);
}

export function formatSleepRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
