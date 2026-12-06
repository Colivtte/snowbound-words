/**
 * Universal Ogg Vorbis playback support for browsers without native OGG decoding
 * (iPhone Safari, iOS WKWebView/Chrome, macOS Safari).
 *
 * On Chrome/Edge/Firefox, returns the original URL with zero overhead.
 * On Safari/iOS, fetches the CORS-enabled .ogg file, decodes it in pure WASM
 * via @wasm-audio-decoders/ogg-vorbis, wraps the PCM into a standard WAV Blob URL,
 * and caches recent clips in a bounded LRU so playback works natively through
 * HTMLAudioElement (including silent-switch bypass and iOS background/Dynamic Island audio).
 */

const probeAudio = typeof Audio !== "undefined" ? new Audio() : null;

/** True when the browser natively decodes Ogg Vorbis in <audio>. False on iOS & Safari. */
export const SUPPORTS_NATIVE_OGG = !!(
  probeAudio && probeAudio.canPlayType('audio/ogg; codecs="vorbis"') !== ""
);

/** Tiny 50ms silent 8kHz mono 16-bit PCM WAV data URI used to unlock an <audio> element synchronously on iOS tap. */
export const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

const unlockedElements = new WeakSet<HTMLAudioElement>();

/**
 * Synchronously unlocks an HTMLAudioElement inside a user gesture handler on iOS Safari
 * so subsequent async audio.play() calls (after fetch / WASM decode / step change) succeed.
 */
export function unlockAudioElement(el: HTMLAudioElement): void {
  if (unlockedElements.has(el)) return;
  unlockedElements.add(el);
  try {
    const prevSrc = el.src;
    if (!prevSrc) {
      el.src = SILENT_WAV_DATA_URI;
      const p = el.play();
      if (p) {
        p.then(() => {
          if (el.src === SILENT_WAV_DATA_URI) el.pause();
        }).catch(() => {
          unlockedElements.delete(el);
        });
      }
    }
  } catch {
    unlockedElements.delete(el);
  }
}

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
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // IEEE PCM = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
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
const decodedCache = new Map<string, Promise<string>>();
const resolvedBlobs = new Map<string, string>();

function evictOldestIfNeeded() {
  while (decodedCache.size > MAX_CACHE) {
    const oldestKey = decodedCache.keys().next().value;
    if (!oldestKey) break;
    decodedCache.delete(oldestKey);
    const blobUrl = resolvedBlobs.get(oldestKey);
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      resolvedBlobs.delete(oldestKey);
    }
  }
}

async function decodeOggUrlToWavBlobUrl(url: string): Promise<string> {
  const res = await fetch(url, { mode: "cors", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error(`Audio fetch failed: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());

  // Serialize access to the stateful WASM OggVorbisDecoder instance
  const decoded = await new Promise<{ channelData: Float32Array[]; sampleRate: number }>((resolve, reject) => {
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
          resolve({ channelData: out.channelData, sampleRate: out.sampleRate });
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

  const wavBlob = encodeWavBlob(decoded.channelData, decoded.sampleRate);
  const blobUrl = URL.createObjectURL(wavBlob);
  resolvedBlobs.set(url, blobUrl);
  return blobUrl;
}

/**
 * Returns a browser-playable URL for the given audio URL.
 * Decodes .ogg to an in-memory WAV Blob URL on Safari / iOS; returns original URL elsewhere.
 */
export function resolvePlayableAudioUrl(url: string): Promise<string> {
  if (SUPPORTS_NATIVE_OGG || !isOggUrl(url)) {
    return Promise.resolve(url);
  }
  const hit = decodedCache.get(url);
  if (hit) {
    // Refresh LRU order
    decodedCache.delete(url);
    decodedCache.set(url, hit);
    return hit;
  }
  const p = decodeOggUrlToWavBlobUrl(url).catch((err) => {
    decodedCache.delete(url);
    throw err;
  });
  decodedCache.set(url, p);
  evictOldestIfNeeded();
  return p;
}

/** Background-prefetch and decode the next Ogg line on Safari/iOS so transitions are gapless. */
export function prefetchAudioUrl(url: string | null | undefined): void {
  if (!url || SUPPORTS_NATIVE_OGG || !isOggUrl(url)) return;
  if (decodedCache.has(url)) return;
  void resolvePlayableAudioUrl(url).catch(() => {});
}
