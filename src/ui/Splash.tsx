import { useEffect, useRef, useState } from "react";
import { duck, playFile, preloadFiles } from "../lib/sound";
import { dayKey, store } from "../store/store";

const SEEN_KEY = "word-atlas:splash";

/** Frost-white, glacial cyan, pale royal gold, aurora teal & soft crimson accents. */
const PALETTE: [string, number][] = [
  ["238,247,255", 0.56],
  ["142,218,255", 0.18],
  ["235,212,154", 0.14],
  ["110,222,208", 0.08],
  ["234,122,144", 0.04],
];

export function shouldShowSplash() {
  if (!store.get().settings.splash) return false;
  const h = location.hash.replace(/^#\/?/, "");
  if (h && !h.startsWith("?")) return false; // deep links go straight to content
  try {
    return localStorage.getItem(SEEN_KEY) !== dayKey();
  } catch {
    return true;
  }
}

interface P {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  c: string;
  r: number;
  d: number;
  a: number;
  tw: number;
  sparkle: boolean;
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

function drawEmblem(g: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
  g.save();
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineCap = "round";
  g.lineJoin = "round";

  // Double outer stamp ring
  g.lineWidth = Math.max(1.8, R * 0.055);
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.stroke();

  g.lineWidth = Math.max(1.1, R * 0.028);
  g.beginPath();
  g.arc(cx, cy, R * 0.88, 0, Math.PI * 2);
  g.stroke();

  // 8-blade camera aperture iris ring
  g.lineWidth = Math.max(1.2, R * 0.032);
  const rOut = R * 0.8;
  const rIn = R * 0.54;
  for (let i = 0; i < 8; i++) {
    const a1 = (i * Math.PI) / 4;
    const a2 = a1 + Math.PI / 4;
    g.beginPath();
    g.moveTo(cx + Math.cos(a1) * rOut, cy + Math.sin(a1) * rOut);
    g.lineTo(cx + Math.cos(a2) * rIn, cy + Math.sin(a2) * rIn);
    g.stroke();
  }

  // Compass vertical diamond pointer
  g.beginPath();
  g.moveTo(cx, cy - R * 0.92);
  g.lineTo(cx + R * 0.16, cy - R * 0.45);
  g.lineTo(cx, cy - R * 0.56);
  g.lineTo(cx - R * 0.16, cy - R * 0.45);
  g.closePath();
  g.fill();

  g.beginPath();
  g.moveTo(cx, cy + R * 0.92);
  g.lineTo(cx + R * 0.15, cy + R * 0.45);
  g.lineTo(cx, cy + R * 0.56);
  g.lineTo(cx - R * 0.15, cy + R * 0.45);
  g.closePath();
  g.fill();

  // Central HZ monogram ring & clean strokes
  g.lineWidth = Math.max(1.3, R * 0.036);
  g.beginPath();
  g.arc(cx, cy, R * 0.46, 0, Math.PI * 2);
  g.stroke();

  g.lineWidth = Math.max(2, R * 0.068);
  // H
  const hx1 = cx - R * 0.27;
  const hx2 = cx - R * 0.05;
  const hy1 = cy - R * 0.2;
  const hy2 = cy + R * 0.22;
  g.beginPath();
  g.moveTo(hx1, hy1);
  g.lineTo(hx1, hy2);
  g.moveTo(hx2, hy1);
  g.lineTo(hx2, hy2);
  g.moveTo(hx1, cy + R * 0.05);
  g.bezierCurveTo(cx - R * 0.19, cy - R * 0.04, cx - R * 0.12, cy + R * 0.02, hx2, cy - R * 0.12);
  g.stroke();

  // Z
  const zx1 = cx + R * 0.05;
  const zx2 = cx + R * 0.3;
  const zy1 = cy - R * 0.08;
  const zy2 = cy + R * 0.22;
  g.beginPath();
  g.moveTo(zx1, zy1);
  g.lineTo(zx2, zy1);
  g.lineTo(zx1, zy2);
  g.lineTo(zx2, zy2);
  g.stroke();

  // 4-point star above Z
  const sx = cx + R * 0.22;
  const sy = cy - R * 0.24;
  const sr = R * 0.12;
  g.beginPath();
  g.moveTo(sx, sy - sr);
  g.lineTo(sx + sr * 0.28, sy - sr * 0.28);
  g.lineTo(sx + sr, sy);
  g.lineTo(sx + sr * 0.28, sy + sr * 0.28);
  g.lineTo(sx, sy + sr);
  g.lineTo(sx - sr * 0.28, sy + sr * 0.28);
  g.lineTo(sx - sr, sy);
  g.lineTo(sx - sr * 0.28, sy - sr * 0.28);
  g.closePath();
  g.fill();

  g.restore();
}

function sampleLayer(
  w: number,
  h: number,
  drawFn: (g: CanvasRenderingContext2D) => void,
  quota: number,
  step = 1,
): [number, number][] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  drawFn(g);
  const data = g.getImageData(0, 0, w, h).data;
  const lit: [number, number][] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (data[(y * w + x) * 4 + 3] > 110) lit.push([x, y]);
    }
  }
  if (!lit.length) return [];
  // Shuffle via stride-free random pick without clumping
  const pts: [number, number][] = [];
  if (lit.length <= quota) {
    for (let i = 0; i < quota; i++) {
      const [x, y] = lit[i % lit.length];
      pts.push([x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7]);
    }
  } else {
    // Fisher-Yates partial shuffle for uniform, non-clumpy stroke coverage
    for (let i = 0; i < quota; i++) {
      const j = i + Math.floor(Math.random() * (lit.length - i));
      const tmp = lit[i];
      lit[i] = lit[j];
      lit[j] = tmp;
      pts.push([lit[i][0] + (Math.random() - 0.5) * 0.5, lit[i][1] + (Math.random() - 0.5) * 0.5]);
    }
  }
  return pts;
}

interface Layout {
  cx: number;
  cy: number;
  R: number;
  zh: number;
  zhY: number;
  en: number;
  enY: number;
  enSpacing: number;
}

function computeLayout(w: number, h: number): Layout {
  const s = Math.min(w, h);
  const cx = w / 2;
  const R = Math.max(36, Math.min(62, s * 0.088));
  const zh = Math.min(w * 0.27, s * 0.21, 168);
  const en = Math.max(13, Math.min(24, zh * 0.165));
  const enSpacing = en * 0.26;
  const totalH = R * 2 + zh * 0.95 + en * 2.2;
  const top = Math.max(56, h * 0.45 - totalH * 0.5);
  const cy = top + R;
  const zhY = cy + R + zh * 0.72;
  const enY = zhY + zh * 0.74;
  return { cx, cy, R, zh, zhY, en, enY, enSpacing };
}

/** Build stratified crisp targets separately for emblem, Chinese calligraphy, and English wordmark. */
function buildTargets(w: number, h: number, total: number, layout: Layout) {
  const { cx, cy, R, zh, zhY, en, enY, enSpacing } = layout;
  const step = w < 700 ? 1 : 2;

  const emblemQuota = Math.round(total * 0.24);
  const zhQuota = Math.round(total * 0.52);
  const enQuota = Math.max(400, total - emblemQuota - zhQuota);

  const emblemPts = sampleLayer(w, h, (g) => drawEmblem(g, cx, cy, R), emblemQuota, step);
  const zhPts = sampleLayer(
    w,
    h,
    (g) => {
      g.fillStyle = "#fff";
      g.font = `700 ${zh}px "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("雪笺", cx, zhY);
    },
    zhQuota,
    step,
  );
  const enPts = sampleLayer(
    w,
    h,
    (g) => {
      g.fillStyle = "#fff";
      g.font = `600 ${en}px "Fraunces Variable", Georgia, serif`;
      g.letterSpacing = `${enSpacing}px`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("SNOWBOUND WORDS", cx, enY);
    },
    enQuota,
    1,
  );

  return [
    ...emblemPts.map((pt) => ({ pt, kind: "emblem" as const })),
    ...zhPts.map((pt) => ({ pt, kind: "zh" as const })),
    ...enPts.map((pt) => ({ pt, kind: "en" as const })),
  ];
}

export function Splash({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"gather" | "ready" | "open">("gather");
  const opening = useRef(false);
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    preloadFiles(["splash-door.mp3", "splash-burst.mp3"]);
    const t = window.setTimeout(() => setPhase((p) => (p === "gather" ? "ready" : p)), reduce ? 300 : 2000);
    return () => window.clearTimeout(t);
  }, [reduce]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || reduce) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    cv.width = w * dpr;
    cv.height = h * dpr;
    const g = cv.getContext("2d")!;
    g.scale(dpr, dpr);

    const layout = computeLayout(w, h);
    const N = w < 700 ? 4400 : 7600;
    const targets = buildTargets(w, h, N, layout);

    // Pre-render an offscreen silk-glow crisp layer (emblem + 雪笺 + SNOWBOUND WORDS)
    // that gently materializes behind the particles once they settle so strokes look museum-grade crisp.
    const silk = document.createElement("canvas");
    silk.width = w * dpr;
    silk.height = h * dpr;
    const sg = silk.getContext("2d")!;
    sg.scale(dpr, dpr);
    drawEmblem(sg, layout.cx, layout.cy, layout.R);
    sg.fillStyle = "#eaf5ff";
    sg.font = `700 ${layout.zh}px "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif`;
    sg.textAlign = "center";
    sg.textBaseline = "middle";
    sg.fillText("雪笺", layout.cx, layout.zhY);
    sg.fillStyle = "#cfe4ff";
    sg.font = `600 ${layout.en}px "Fraunces Variable", Georgia, serif`;
    sg.letterSpacing = `${layout.enSpacing}px`;
    sg.fillText("SNOWBOUND WORDS", layout.cx, layout.enY);

    const pick = (): string => {
      let r = Math.random();
      for (const [c, p] of PALETTE) if ((r -= p) <= 0) return c;
      return PALETTE[0][0];
    };

    const ps: P[] = [];
    const cx = w / 2;
    const cy = h / 2;
    for (let i = 0; i < targets.length; i++) {
      const { pt, kind } = targets[i];
      const [tx, ty] = pt;
      const sx = -0.1 * w + Math.random() * 1.2 * w;
      const sy = -0.1 * h + Math.random() * 1.2 * h;
      const isSparkle = kind !== "en" && Math.random() < 0.018;
      const r =
        kind === "en"
          ? 0.55 + Math.random() * 0.55
          : isSparkle
            ? 1.5 + Math.random() * 0.9
            : 0.65 + Math.random() * 0.75;
      ps.push({
        x: sx,
        y: sy,
        sx,
        sy,
        tx,
        ty,
        vx: 0,
        vy: 0,
        c: pick(),
        r,
        d: Math.random() * 0.5,
        a: kind === "en" ? 0.68 + Math.random() * 0.32 : 0.55 + Math.random() * 0.45,
        tw: Math.random() * Math.PI * 2,
        sparkle: isSparkle,
      });
    }

    const stars = Array.from({ length: Math.round((w * h) / 8500) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.0 + 0.3,
      tw: Math.random() * 6,
    }));

    let raf = 0;
    const t0 = performance.now();
    let openAt = 0;

    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      g.clearRect(0, 0, w, h);

      // Background ambient winter starlight
      for (const s of stars) {
        const a = 0.14 + 0.24 * (0.5 + 0.5 * Math.sin(t * 1.2 + s.tw));
        g.fillStyle = `rgba(225,242,255,${a})`;
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        g.fill();
      }

      if (opening.current && !openAt) {
        openAt = t;
        for (const p of ps) {
          const dx = p.x - cx;
          const dy = p.y - cy * 0.95;
          const len = Math.hypot(dx, dy) || 1;
          const sp = 4.5 + Math.random() * 9.5;
          p.vx = (dx / len) * sp + (Math.random() - 0.5) * 3;
          p.vy = (dy / len) * sp + (Math.random() - 0.5) * 3 - 1;
        }
      }

      const fade = openAt ? Math.max(0, 1 - (t - openAt) / 1.05) : 1;

      // Subtle luminous silk core fades in cleanly once particles settle (t = 1.45s -> 2.15s)
      const silkIn = openAt
        ? Math.max(0, 1 - (t - openAt) / 0.35)
        : Math.max(0, Math.min(1, (t - 1.45) / 0.7));
      if (silkIn > 0.005) {
        g.save();
        g.globalAlpha = silkIn * 0.34;
        g.shadowColor = "rgba(130, 215, 255, 0.45)";
        g.shadowBlur = 14;
        g.drawImage(silk, 0, 0, w, h);
        g.restore();
      }

      g.globalCompositeOperation = "lighter";
      for (const p of ps) {
        if (openAt) {
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.985;
          p.vy = p.vy * 0.985 + 0.04;
        } else {
          const k = ease((t - 0.12 - p.d) / 1.65);
          const sw = (1 - k) * (82 + p.tw * 11);
          const ang = (1 - k) * 3.0 + p.tw;
          p.x = p.sx + (p.tx - p.sx) * k + Math.cos(ang) * sw;
          p.y = p.sy + (p.ty - p.sy) * k + Math.sin(ang) * sw;
          if (k >= 1) {
            p.x += Math.sin(t * 2 + p.tw) * 0.22;
            p.y += Math.cos(t * 1.7 + p.tw) * 0.22;
          }
        }
        const twinkle = 0.78 + 0.22 * Math.sin(t * 3 + p.tw * 3);
        const alpha = p.a * twinkle * fade;
        if (p.sparkle) {
          // Soft subtle 4-point glint instead of blurry giant blob
          g.fillStyle = `rgba(${p.c},${alpha * 0.18})`;
          g.beginPath();
          g.arc(p.x, p.y, p.r * 2.1, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = `rgba(${p.c},${alpha})`;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalCompositeOperation = "source-over";
      if (!openAt || t - openAt < 1.35) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reduce]);

  const open = (sound = true) => {
    if (opening.current) return;
    opening.current = true;
    try {
      localStorage.setItem(SEEN_KEY, dayKey());
    } catch {
      /* optional */
    }
    if (sound && store.get().settings.sfx) {
      void playFile("splash-burst.mp3", 0.55);
      void playFile("splash-door.mp3", 0.6, 0.12);
      duck(true);
      window.setTimeout(() => duck(false), 1800);
    }
    setPhase("open");
    window.setTimeout(onDone, reduce ? 300 : 1900);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab") return;
      e.preventDefault();
      if (e.key === "Escape") open(false);
      else open();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`splash is-${phase} ${reduce ? "is-reduced" : ""}`} onClick={() => open()} role="dialog" aria-label="欢迎打开雪笺，点击进入">
      <div className="door door-l" />
      <div className="door door-r" />
      <div className="splash-light" />
      <canvas ref={canvas} className="splash-canvas" aria-hidden="true" />
      {reduce && (
        <div className="splash-static">
          <b>雪笺</b>
          <small>SNOWBOUND WORDS</small>
        </div>
      )}
      <div className="splash-copy">
        <p className="splash-tag">踏雪寻词 · 让每个单词都有来处</p>
        <p className="splash-hint">
          <span className="splash-key" />
          点击开启 · 按任意键
        </p>
      </div>
      <button
        className="splash-skip"
        onClick={(e) => {
          e.stopPropagation();
          open(false);
        }}
      >
        跳过
      </button>
    </div>
  );
}
