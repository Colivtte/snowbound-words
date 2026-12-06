import {
  decodeOggToAudioBuffer,
  isOggUrl,
  startAudioBufferPlayback,
  SUPPORTS_NATIVE_OGG,
  type BufferPlaybackHandle,
} from "./oggAudio";
import { duck, getAudioContext } from "./sound";

let current: HTMLAudioElement | null = null;
let currentBuf: BufferPlaybackHandle | null = null;
let token = 0;

export function stopAudio() {
  token++;
  if (current) {
    current.onended = null;
    current.onpause = null;
    current.onerror = null;
    current.pause();
    current = null;
  }
  if (currentBuf) {
    currentBuf.stop();
    currentBuf = null;
  }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

/** Play a recording, falling back to the device voice. Resolves when playback ends. */
export async function play(url: string | null | undefined, text: string, accent: "uk" | "us" = "uk", rate = 1) {
  duck(true);
  try {
    return await speak(url, text, accent, rate);
  } finally {
    duck(false);
  }
}

async function playOggViaWebAudio(url: string, rate: number, mine: number): Promise<boolean> {
  const buf = await decodeOggToAudioBuffer(url);
  if (mine !== token) return true;
  await new Promise<void>((resolve) => {
    currentBuf = startAudioBufferPlayback(buf, rate, () => {
      currentBuf = null;
      resolve();
    });
  });
  return true;
}

async function speak(url: string | null | undefined, text: string, accent: "uk" | "us", rate: number) {
  stopAudio();
  const mine = ++token;
  // Unlock shared Web Audio synchronously inside user gesture for iOS Safari
  getAudioContext();

  if (url) {
    if (!SUPPORTS_NATIVE_OGG && isOggUrl(url)) {
      try {
        await playOggViaWebAudio(url, rate, mine);
        return mine === token ? ("recorded" as const) : ("stopped" as const);
      } catch {
        if (mine !== token) return "stopped" as const;
      }
    } else {
      const a = new Audio(url);
      a.playbackRate = rate;
      current = a;
      try {
        await a.play();
        await new Promise<void>((r) => {
          a.onended = () => r();
          a.onpause = () => r();
          a.onerror = () => r();
        });
        if (a.error && isOggUrl(url) && mine === token) {
          await playOggViaWebAudio(url, rate, mine);
        }
        return "recorded" as const;
      } catch {
        if (mine !== token) return "stopped" as const;
        current = null;
        if (isOggUrl(url)) {
          try {
            await playOggViaWebAudio(url, rate, mine);
            return "recorded" as const;
          } catch {
            if (mine !== token) return "stopped" as const;
          }
        }
      }
    }
  }
  if (!("speechSynthesis" in window)) return "unsupported" as const;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = accent === "uk" ? "en-GB" : "en-US";
  u.rate = rate * 0.95;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-") === u.lang);
  const best = voices.find((v) => /premium|enhanced|natural|google/i.test(v.name)) || voices[0];
  if (best) u.voice = best;
  await new Promise<void>((r) => {
    u.onend = () => r();
    u.onerror = () => r();
    speechSynthesis.speak(u);
  });
  return "device" as const;
}
