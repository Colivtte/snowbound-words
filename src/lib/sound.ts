import { setAmbienceMediaSession } from "./mediaSession";

/**
 * Sound design: short UI cues and looping ambience, played through Web Audio so
 * loops are gapless and the ambience can duck under pronunciations.
 */
const BASE = `${import.meta.env?.BASE_URL ?? "/"}sfx/`;

export type Cue = "correct" | "wrong" | "flip" | "page" | "complete" | "streak" | "start" | "tap" | "key" | "twinkle" | "fly" | "ignite";
export const AMBIENCE = [
  { id: "snow", label: "至冬雪夜" },
  { id: "stars", label: "星空音乐" },
  { id: "rain", label: "雨天图书馆" },
  { id: "sea", label: "清晨海岸" },
  { id: "forest", label: "林间早晨" },
  { id: "fire", label: "夜晚壁炉" },
  { id: "voyage", label: "远航船舱" },
  { id: "cafe", label: "安静咖啡馆" },
] as const;
export type AmbienceId = (typeof AMBIENCE)[number]["id"];
/** Long music medleys stream via <audio> instead of decoding the full PCM buffer into RAM. */
const STREAMED_AMBIENCE = new Set<AmbienceId>(["snow"]);

const CUE_GAIN: Record<Cue, number> = {
  correct: 0.55,
  wrong: 0.5,
  flip: 0.45,
  page: 0.4,
  complete: 0.6,
  streak: 0.5,
  start: 0.5,
  tap: 0.3,
  key: 0.18,
  twinkle: 0.22,
  fly: 0.4,
  ignite: 0.45,
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

/** Shared Web Audio context; sets iOS 16.4+ playback audioSession so voiceovers play even in silent mode. */
export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== "playback") {
      nav.audioSession.type = "playback";
    }
  } catch {
    /* ignore browsers without audioSession */
  }
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  // On iOS Safari, state can be "suspended" OR "interrupted" (after lock screen / app switch).
  // Re-resume and play a 1-sample silent unlock buffer whenever not already running.
  if (ctx.state !== "running") {
    void ctx.resume().catch(() => {});
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
    } catch {
      /* ignore unlock errors before gesture */
    }
  }
  return ctx;
}

function audio() {
  return getAudioContext();
}

function load(file: string) {
  let p = buffers.get(file);
  if (!p) {
    const c = audio();
    p = c
      ? fetch(BASE + file)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
          .then((b) => c.decodeAudioData(b))
          .catch(() => null)
      : Promise.resolve(null);
    buffers.set(file, p);
  }
  return p;
}

/** Warm the cue buffers after the first user gesture so the first answer isn't silent. */
export function primeCues() {
  (Object.keys(CUE_GAIN) as Cue[]).forEach((c) => void load(`${c}.mp3`));
}

/** Fetch and decode files ahead of time (decoding works before the first user gesture). */
export function preloadFiles(files: string[]) {
  files.forEach((f) => void load(f));
}

/** Play any file from the sound folder; call from a user gesture so audio is allowed. */
export async function playFile(file: string, gain = 0.6, delay = 0) {
  const c = audio();
  if (!c || !master) return;
  const buf = await load(file);
  if (!buf) return;
  const src = c.createBufferSource();
  const g = c.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(g).connect(master);
  src.start(c.currentTime + delay);
}

export async function cue(name: Cue) {
  const c = audio();
  if (!c || !master) return;
  const buf = await load(`${name}.mp3`);
  if (!buf) return;
  const src = c.createBufferSource();
  const g = c.createGain();
  g.gain.value = CUE_GAIN[name];
  src.buffer = buf;
  src.connect(g).connect(master);
  src.start();
}

/* ---------- ambience ---------- */

type ActiveAmbience = { id: AmbienceId; gain: GainNode; stop: (delaySeconds: number) => void };
type StreamTrack = { el: HTMLAudioElement; gain: GainNode; stopTimer?: number };

let amb: ActiveAmbience | null = null;
let ambSeq = 0;
let ambVolume = 0.5;
let ducked = false;
const streamTracks = new Map<AmbienceId, StreamTrack>();
const level = () => ambVolume * (ducked ? 0.35 : 1) * 0.9;

function fadeTo(g: GainNode, v: number, seconds: number) {
  const c = ctx!;
  g.gain.cancelScheduledValues(c.currentTime);
  g.gain.setValueAtTime(g.gain.value, c.currentTime);
  g.gain.linearRampToValueAtTime(v, c.currentTime + seconds);
}

function getStreamTrack(id: AmbienceId, c: AudioContext, dest: GainNode): StreamTrack {
  let track = streamTracks.get(id);
  if (!track) {
    const el = new Audio(`${BASE}amb-${id}.mp3`);
    el.loop = true;
    el.preload = "auto";
    const gain = c.createGain();
    gain.gain.value = 0;
    c.createMediaElementSource(el).connect(gain).connect(dest);
    track = { el, gain };
    streamTracks.set(id, track);
  }
  return track;
}

export async function setAmbience(id: AmbienceId | null, volume = ambVolume) {
  ambVolume = volume;
  if (amb && amb.id === id) {
    fadeTo(amb.gain, level(), 0.4);
    return;
  }
  const seq = ++ambSeq;
  const old = amb;
  amb = null;
  if (old) {
    fadeTo(old.gain, 0, 1.2);
    old.stop(1.3);
  }
  if (!id) {
    setAmbienceMediaSession(null);
    return;
  }
  const c = audio();
  if (!c || !master) return;
  const label = AMBIENCE.find((a) => a.id === id)?.label ?? id;
  if (STREAMED_AMBIENCE.has(id)) {
    const track = getStreamTrack(id, c, master);
    if (track.stopTimer !== undefined) {
      window.clearTimeout(track.stopTimer);
      track.stopTimer = undefined;
    }
    if (track.el.paused) track.gain.gain.setValueAtTime(0, c.currentTime);
    void track.el.play().catch(() => {});
    amb = {
      id,
      gain: track.gain,
      stop: (delaySeconds) => {
        if (track.stopTimer !== undefined) window.clearTimeout(track.stopTimer);
        track.stopTimer = window.setTimeout(() => {
          track.el.pause();
          track.stopTimer = undefined;
        }, delaySeconds * 1000);
      },
    };
    setAmbienceMediaSession(label);
    fadeTo(track.gain, level(), 2);
    return;
  }
  const buf = await load(`amb-${id}.mp3`);
  if (!buf || seq !== ambSeq) return;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  // Skip the decoder's padding at both ends so the loop is seamless.
  src.loopStart = 0.06;
  src.loopEnd = buf.duration - 0.06;
  const gain = c.createGain();
  gain.gain.value = 0;
  src.connect(gain).connect(master);
  src.start(0, 0.06);
  amb = { id, gain, stop: (delaySeconds) => src.stop(c.currentTime + delaySeconds) };
  setAmbienceMediaSession(label);
  fadeTo(gain, level(), 2);
}

/** Lower the ambience while a word or sentence is being spoken. */
export function duck(on: boolean) {
  ducked = on;
  if (amb) fadeTo(amb.gain, level(), on ? 0.15 : 0.6);
}

export const ambienceId = () => amb?.id ?? null;
