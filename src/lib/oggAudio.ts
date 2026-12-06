/**
 * Cross-platform Ogg Vorbis decoding & playback for browsers without native OGG support
 * (iPhone Safari, iOS Chrome/WKWebView, iPadOS, macOS Safari).
 *
 * Uses @wasm-audio-decoders/ogg-vorbis (lazy-loaded only when needed) to decode
 * CORS-enabled .ogg voiceovers directly into Web Audio AudioBuffers and play them
 * through the shared unlocked AudioContext — avoiding iOS CoreMedia blob/autoplay traps
 * while keeping desktop/Android Chrome on zero-overhead synchronous HTMLAudioElement.
 */
import { getAudioContext } from "./sound";

const probeAudio = typeof Audio !== "undefined" ? new Audio() : null;

/** True when the browser natively decodes Ogg Vorbis in <audio>. False on iOS & Safari. */
export const SUPPORTS_NATIVE_OGG = !!(
  probeAudio && probeAudio.canPlayType('audio/ogg; codecs="vorbis"') !== ""
);

export function isOggUrl(url: string): boolean {
  return /\.ogg(?:[/?#]|$)/i.test(url);
}

/** Encode planar Float32 PCM channels into a standard 16-bit PCM RIFF/WAVE Blob. */
export function encodeWavBlob(channelData: Float32Array[], sampleRate: number): Blob {
  const numChannels = Math.max(1, channelData.length);
  const numFrames = channelData[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = channelData[ch][i] ?? 0;
      const clamped = s < -1 ? -1 : s > 1 ? 1 : s;
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: "audio/wav" });
}

type DecodedPCM = { channelData: Float32Array[]; sampleRate: number };
type DecoderInstance = {
  ready: Promise<void>;
  decodeFile: (data: Uint8Array) => Promise<{ channelData: Float32Array[]; sampleRate: number; samplesDecoded: number }>;
  reset: () => Promise<void>;
};

let decoderPromise: Promise<DecoderInstance> | null = null;
let decodeChain: Promise<unknown> = Promise.resolve();

function getDecoder(): Promise<DecoderInstance> {
  if (!decoderPromise) {
    decoderPromise = import("@wasm-audio-decoders/ogg-vorbis").then(async ({ OggVorbisDecoder }) => {
      const dec = new OggVorbisDecoder();
      await dec.ready;
      return dec as DecoderInstance;
    });
  }
  return decoderPromise;
}

const MAX_CACHE = 24;
const pcmCache = new Map<string, Promise<DecodedPCM>>();

function evictOldest() {
  while (pcmCache.size > MAX_CACHE) {
    const oldest = pcmCache.keys().next().value;
    if (!oldest) break;
    pcmCache.delete(oldest);
  }
}

async function fetchAndDecodeOgg(url: string): Promise<DecodedPCM> {
  const res = await fetch(url, { mode: "cors", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error(`Audio fetch failed: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());

  return new Promise<DecodedPCM>((resolve, reject) => {
    decodeChain = decodeChain
      .catch(() => undefined)
      .then(async () => {
        const dec = await getDecoder();
        try {
          const out = await dec.decodeFile(bytes);
          await dec.reset();
          if (!out.samplesDecoded || !out.channelData.length) {
            throw new Error("Empty Ogg Vorbis decode");
          }
          // Copy out Float32Arrays so decoder reset/reuse never aliases sample memory
          const channels = out.channelData.map((ch) => new Float32Array(ch));
          resolve({ channelData: channels, sampleRate: out.sampleRate });
        } catch (err) {
          try {
            await dec.reset();
          } catch {
            decoderPromise = null;
          }
          reject(err);
        }
      });
  });
}

export function decodeOggToAudioBuffer(url: string): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  if (!ctx) return Promise.reject(new Error("AudioContext unavailable"));
  let p = pcmCache.get(url);
  if (p) {
    pcmCache.delete(url);
    pcmCache.set(url, p);
  } else {
    p = fetchAndDecodeOgg(url).catch((err) => {
      pcmCache.delete(url);
      throw err;
    });
    pcmCache.set(url, p);
    evictOldest();
  }
  return p.then(({ channelData, sampleRate }) => {
    const length = channelData[0]?.length ?? 0;
    const buf = ctx.createBuffer(channelData.length, length, sampleRate);
    for (let ch = 0; ch < channelData.length; ch++) {
      buf.getChannelData(ch).set(channelData[ch]);
    }
    return buf;
  });
}

/** Background-prefetch and decode the next Ogg line on Safari/iOS so transitions are gapless. */
export function prefetchOggUrl(url: string | null | undefined): void {
  if (!url || SUPPORTS_NATIVE_OGG || !isOggUrl(url)) return;
  if (pcmCache.has(url)) return;
  const p = fetchAndDecodeOgg(url).catch((err) => {
    pcmCache.delete(url);
    throw err;
  });
  pcmCache.set(url, p);
  evictOldest();
  void p.catch(() => {});
}

export interface BufferPlaybackHandle {
  pause: () => void;
  resume: (rate: number) => void;
  setRate: (rate: number) => void;
  stop: () => void;
  isPaused: () => boolean;
}

/**
 * Plays a decoded AudioBuffer directly through the shared unlocked AudioContext
 * with full pause, resume, and live playbackRate support.
 */
export function startAudioBufferPlayback(
  buffer: AudioBuffer,
  initialRate: number,
  onEnded: () => void,
): BufferPlaybackHandle {
  const ctx = getAudioContext()!;
  let rate = initialRate;
  let offset = 0;
  let startedAt = 0;
  let paused = false;
  let stopped = false;
  let source: AudioBufferSourceNode | null = null;
  let gain: GainNode | null = null;

  const launch = () => {
    if (stopped) return;
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = 1;
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(g).connect(ctx.destination);
    startedAt = ctx.currentTime;
    paused = false;
    source = src;
    gain = g;
    src.onended = () => {
      if (stopped || paused || source !== src) return;
      source = null;
      stopped = true;
      onEnded();
    };
    src.start(0, Math.min(offset, Math.max(0, buffer.duration - 0.02)));
  };

  launch();

  return {
    pause() {
      if (stopped || paused || !source) return;
      const elapsed = Math.max(0, (ctx.currentTime - startedAt) * rate);
      offset = Math.min(buffer.duration, offset + elapsed);
      paused = true;
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
      gain?.disconnect();
      source = null;
    },
    resume(newRate: number) {
      if (stopped || !paused) return;
      rate = newRate;
      if (offset >= buffer.duration - 0.03) {
        stopped = true;
        onEnded();
        return;
      }
      launch();
    },
    setRate(newRate: number) {
      if (stopped || newRate === rate) return;
      if (!paused && source) {
        const elapsed = Math.max(0, (ctx.currentTime - startedAt) * rate);
        offset = Math.min(buffer.duration, offset + elapsed);
        startedAt = ctx.currentTime;
        source.playbackRate.value = newRate;
      }
      rate = newRate;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      paused = false;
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
    },
    isPaused: () => paused && !stopped,
  };
}
