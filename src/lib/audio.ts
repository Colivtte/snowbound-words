import { resolvePlayableAudioUrl, unlockAudioElement } from "./oggAudio";
import { duck } from "./sound";

let current: HTMLAudioElement | null = null;
let token = 0;

function getSharedWordAudio(): HTMLAudioElement {
  if (!current) {
    current = new Audio();
    current.preload = "auto";
  }
  return current;
}

export function stopAudio() {
  token++;
  if (current) {
    current.onended = null;
    current.onpause = null;
    current.onerror = null;
    current.pause();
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

async function speak(url: string | null | undefined, text: string, accent: "uk" | "us", rate: number) {
  stopAudio();
  const mine = ++token;
  if (url) {
    const a = getSharedWordAudio();
    unlockAudioElement(a);
    try {
      const playableUrl = await resolvePlayableAudioUrl(url);
      if (mine !== token) return "stopped" as const;
      a.src = playableUrl;
      a.playbackRate = rate;
      await a.play();
      await new Promise<void>((r) => {
        a.onended = () => r();
        a.onpause = () => r();
        a.onerror = () => r();
      });
      return "recorded" as const;
    } catch {
      if (mine !== token) return "stopped" as const;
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
