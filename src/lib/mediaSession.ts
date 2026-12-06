/**
 * Media Session integration for iOS Dynamic Island, Lock Screen, and desktop media controls.
 * Displays the Snowbound Words H.z emblem artwork and active quest/ambience metadata,
 * and wires system Play / Pause / Next / Previous buttons into the player.
 */

let activeOwner: "quest" | "ambience" | null = null;
let lastAmbienceLabel: string | null = null;

function artworkList(): MediaImage[] {
  if (typeof window === "undefined") return [];
  const base = new URL(import.meta.env?.BASE_URL ?? "/", window.location.href).href;
  return [
    { src: `${base}apple-touch-icon.png?v=3`, sizes: "180x180", type: "image/png" },
    { src: `${base}icon-512.png?v=3`, sizes: "512x512", type: "image/png" },
  ];
}

function setHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    /* ignore unsupported action types */
  }
}

export function setQuestMediaSession(opts: {
  title: string;
  artist: string;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  activeOwner = "quest";
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: opts.title,
      artist: opts.artist,
      album: "雪笺 · Snowbound Words",
      artwork: artworkList(),
    });
    navigator.mediaSession.playbackState = opts.playing ? "playing" : "paused";
  } catch {
    /* ignore browsers without MediaMetadata constructor */
  }
  setHandler("play", opts.onPlay);
  setHandler("pause", opts.onPause);
  setHandler("previoustrack", opts.onPrev);
  setHandler("nexttrack", opts.onNext);
}

export function clearQuestMediaSession() {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  if (activeOwner !== "quest") return;
  activeOwner = null;
  setHandler("previoustrack", null);
  setHandler("nexttrack", null);
  if (lastAmbienceLabel) {
    applyAmbienceMetadata(lastAmbienceLabel);
  } else {
    navigator.mediaSession.playbackState = "none";
  }
}

function applyAmbienceMetadata(label: string) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  activeOwner = "ambience";
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: label,
      artist: "雪笺 · 专注环境声",
      album: "雪笺 · Snowbound Words",
      artwork: artworkList(),
    });
    navigator.mediaSession.playbackState = "playing";
  } catch {
    /* ignore */
  }
}

export function setAmbienceMediaSession(label: string | null) {
  lastAmbienceLabel = label;
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  if (activeOwner === "quest") return;
  if (label) {
    applyAmbienceMetadata(label);
  } else if (activeOwner === "ambience") {
    activeOwner = null;
    navigator.mediaSession.playbackState = "none";
  }
}
