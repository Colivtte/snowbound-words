/**
 * Real waveform peak extraction and precision A-B slice playback
 * backed by the shared Web Audio AudioContext & Ogg Vorbis WASM decoder.
 */
import { decodeOggToAudioBuffer, isOggUrl } from "./oggAudio";
import { duck, getAudioContext } from "./sound";

const genericBufCache = new Map<string, Promise<AudioBuffer>>();

/** Extract N normalized bar heights [0.12..1] from raw PCM channel data. */
export function extractWaveformPeaks(channelData: Float32Array, barCount = 56): number[] {
  if (!channelData.length || barCount <= 0) return [];
  const step = Math.max(1, Math.floor(channelData.length / barCount));
  const raw: number[] = [];
  let maxVal = 0.0001;

  for (let i = 0; i < barCount; i++) {
    const start = Math.min(channelData.length - 1, Math.floor((i * channelData.length) / barCount));
    const end = Math.min(channelData.length, start + step);
    let sumSq = 0;
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    let count = 0;
    for (let j = start; j < end; j += stride) {
      const v = Math.abs(channelData[j]);
      sumSq += v * v;
      if (v > peak) peak = v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const blended = rms * 0.65 + peak * 0.35;
    if (blended > maxVal) maxVal = blended;
    raw.push(blended);
  }

  return raw.map((v) => {
    const norm = Math.min(1, v / maxVal);
    return Number((0.12 + Math.pow(norm, 0.72) * 0.88).toFixed(3));
  });
}

/** Deterministic organic placeholder waveform shown while real PCM decodes. */
export function generateFallbackPeaks(seedText: string, barCount = 56): number[] {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < barCount; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const rnd = ((h >>> 0) % 1000) / 1000;
    // Taper gently at the start and end like natural speech
    const pos = i / Math.max(1, barCount - 1);
    const env = Math.sin(pos * Math.PI);
    const val = 0.16 + (0.28 + rnd * 0.72) * (0.35 + env * 0.65) * 0.84;
    out.push(Number(Math.min(1, val).toFixed(3)));
  }
  return out;
}

/** Decode any quest OGG or MP3 URL into a Web Audio AudioBuffer for waveform + slice playback. */
export function decodeAudioForWaveform(url: string): Promise<AudioBuffer> {
  if (isOggUrl(url)) {
    return decodeOggToAudioBuffer(url);
  }
  const cached = genericBufCache.get(url);
  if (cached) return cached;
  const ctx = getAudioContext();
  if (!ctx) return Promise.reject(new Error("AudioContext unavailable"));
  const p = fetch(url, { mode: "cors", referrerPolicy: "no-referrer" })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((arr) => ctx.decodeAudioData(arr))
    .catch((err) => {
      genericBufCache.delete(url);
      throw err;
    });
  genericBufCache.set(url, p);
  return p;
}

export interface SlicePlaybackHandle {
  stop: () => void;
}

/**
 * Plays a slice [startRatio..endRatio] of a decoded AudioBuffer at `rate`,
 * reporting live playhead progress [0..1] via requestAnimationFrame.
 */
export function playBufferSlice(
  buffer: AudioBuffer,
  opts: {
    startRatio?: number;
    endRatio?: number;
    rate?: number;
    loop?: boolean;
    onProgress?: (ratio: number) => void;
    onEnded?: () => void;
  },
): SlicePlaybackHandle {
  const ctx = getAudioContext();
  if (!ctx) {
    opts.onEnded?.();
    return { stop: () => {} };
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});

  const startRatio = Math.max(0, Math.min(0.98, opts.startRatio ?? 0));
  const endRatio = Math.max(startRatio + 0.02, Math.min(1, opts.endRatio ?? 1));
  const rate = Math.max(0.5, Math.min(2, opts.rate ?? 1));
  const startSec = startRatio * buffer.duration;
  const sliceDur = Math.max(0.08, (endRatio - startRatio) * buffer.duration);

  let stopped = false;
  let rafId: number | null = null;
  let source: AudioBufferSourceNode | null = null;
  let gain: GainNode | null = null;
  let startedAt = 0;

  duck(true);

  const launchOnce = () => {
    if (stopped) return;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = 1;
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(g).connect(ctx.destination);
    source = src;
    gain = g;
    startedAt = ctx.currentTime;

    src.onended = () => {
      if (stopped || source !== src) return;
      source = null;
      if (opts.loop) {
        launchOnce();
        return;
      }
      stopped = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      duck(false);
      opts.onProgress?.(endRatio);
      opts.onEnded?.();
    };

    src.start(0, startSec, sliceDur);
  };

  const tick = () => {
    if (stopped) return;
    const elapsedAudio = Math.max(0, (ctx.currentTime - startedAt) * rate);
    const curRatio = Math.min(endRatio, startRatio + elapsedAudio / Math.max(0.01, buffer.duration));
    opts.onProgress?.(curRatio);
    rafId = requestAnimationFrame(tick);
  };

  launchOnce();
  rafId = requestAnimationFrame(tick);

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      if (source) {
        source.onended = null;
        try {
          source.stop();
        } catch {
          /* ignore */
        }
        source.disconnect();
        source = null;
      }
      gain?.disconnect();
      gain = null;
      duck(false);
    },
  };
}
