import { toast } from "./Toast";

export interface QuoteCardData {
  questTitleZh: string;
  questTitleEn?: string;
  stepTitleZh?: string;
  speakerEn: string;
  speakerZh?: string;
  en: string;
  zh?: string;
  lineId?: string;
}

const SERIF = '"Fraunces Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
const SANS = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const tokens = /[一-鿿]/.test(text) ? Array.from(text) : text.split(/(\s+)/);
  const lines: string[] = [];
  let line = "";
  for (const t of tokens) {
    const next = line + t;
    if (ctx.measureText(next).width > maxWidth && line.trim()) {
      lines.push(line.trim());
      line = t.trimStart();
    } else {
      line = next;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderQuoteCard(q: QuoteCardData): Promise<HTMLCanvasElement> {
  const W = 1080;
  const H = 1440;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  await Promise.all([
    document.fonts.load(`600 64px ${SERIF}`),
    document.fonts.load(`italic 400 54px ${SERIF}`),
  ]).catch(() => null);

  // Deep polar-night Snezhnaya background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#081426");
  bg.addColorStop(0.55, "#0B1B33");
  bg.addColorStop(1, "#050D1A");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Frost aurora glows
  const glow1 = ctx.createRadialGradient(W * 0.2, H * 0.14, 20, W * 0.2, H * 0.14, 520);
  glow1.addColorStop(0, "rgba(116, 212, 255, 0.22)");
  glow1.addColorStop(1, "rgba(116, 212, 255, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.85, H * 0.82, 20, W * 0.85, H * 0.82, 460);
  glow2.addColorStop(0, "rgba(229, 210, 164, 0.14)");
  glow2.addColorStop(1, "rgba(229, 210, 164, 0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle falling snow / starlight specks (deterministic positions)
  for (let i = 0; i < 42; i++) {
    const sx = ((i * 239 + 73) % (W - 80)) + 40;
    const sy = ((i * 389 + 117) % (H - 80)) + 40;
    const r = (i % 3) * 1.1 + 1.1;
    ctx.fillStyle = i % 5 === 0 ? "rgba(229, 210, 164, 0.38)" : "rgba(205, 238, 255, 0.34)";
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer gilded frost frame
  const pad = 68;
  roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 40);
  ctx.fillStyle = "rgba(12, 26, 48, 0.62)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(176, 224, 255, 0.26)";
  ctx.stroke();

  roundRect(ctx, pad + 14, pad + 14, W - (pad + 14) * 2, H - (pad + 14) * 2, 30);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(229, 210, 164, 0.2)";
  ctx.stroke();

  const innerX = pad + 64;
  const innerW = W - innerX * 2;

  // Top eyebrow & quest badge
  let y = pad + 92;
  ctx.fillStyle = "#9CE0FF";
  ctx.font = `600 24px ${SANS}`;
  ctx.fillText("SNOWBOUND WORDS · 剧情原声金句", innerX, y);

  y += 58;
  const questLabel = q.stepTitleZh ? `${q.questTitleZh} · ${q.stepTitleZh}` : q.questTitleZh;
  ctx.font = `500 28px ${SANS}`;
  const badgeText = questLabel.length > 26 ? `${questLabel.slice(0, 25)}…` : questLabel;
  const badgeW = Math.min(innerW, ctx.measureText(badgeText).width + 44);
  roundRect(ctx, innerX, y - 34, badgeW, 50, 25);
  ctx.fillStyle = "rgba(122, 212, 255, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 220, 255, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#D8EEFF";
  ctx.fillText(badgeText, innerX + 22, y);

  // Decorative opening quotation mark
  y += 126;
  ctx.fillStyle = "rgba(229, 210, 164, 0.34)";
  ctx.font = `600 132px ${SERIF}`;
  ctx.fillText("“", innerX - 10, y);

  // Adaptive English quote sizing based on length
  const enLen = q.en.length;
  const enSize = enLen > 210 ? 36 : enLen > 130 ? 42 : enLen > 70 ? 48 : 56;
  const enLineH = Math.round(enSize * 1.42);
  ctx.font = `500 ${enSize}px ${SERIF}`;
  ctx.fillStyle = "#F4F8FF";
  const enLines = wrapText(ctx, q.en, innerW).slice(0, 9);
  y += 28;
  for (const line of enLines) {
    ctx.fillText(line, innerX, y);
    y += enLineH;
  }

  // Gold divider between EN and ZH
  y += 26;
  const divGrad = ctx.createLinearGradient(innerX, y, innerX + 220, y);
  divGrad.addColorStop(0, "#E5D2A4");
  divGrad.addColorStop(1, "rgba(229, 210, 164, 0)");
  ctx.fillStyle = divGrad;
  ctx.fillRect(innerX, y, 220, 3);
  y += 58;

  // Chinese translation
  if (q.zh) {
    const zhSize = q.zh.length > 90 ? 30 : 34;
    const zhLineH = Math.round(zhSize * 1.58);
    ctx.font = `400 ${zhSize}px ${SANS}`;
    ctx.fillStyle = "rgba(218, 232, 248, 0.86)";
    const zhLines = wrapText(ctx, q.zh, innerW).slice(0, 6);
    for (const line of zhLines) {
      ctx.fillText(line, innerX, y);
      y += zhLineH;
    }
  }

  // Speaker attribution right above footer
  const speakerLine =
    q.speakerZh && q.speakerZh !== q.speakerEn ? `—— ${q.speakerEn}（${q.speakerZh}）` : `—— ${q.speakerEn}`;
  const speakerY = Math.min(H - pad - 172, Math.max(y + 52, H - pad - 230));
  ctx.font = `600 32px ${SERIF}`;
  ctx.fillStyle = "#E5D2A4";
  const spW = ctx.measureText(speakerLine).width;
  ctx.fillText(speakerLine, W - innerX - spW, speakerY);

  // Footer branding
  const footY = H - pad - 110;
  ctx.fillStyle = "rgba(180, 222, 255, 0.18)";
  ctx.fillRect(innerX, footY, innerW, 1.5);

  ctx.fillStyle = "#F3F8FF";
  ctx.font = `600 34px ${SERIF}`;
  ctx.fillText("雪笺 · Snowbound Words", innerX, footY + 58);

  ctx.fillStyle = "rgba(184, 210, 235, 0.72)";
  ctx.font = `400 24px ${SANS}`;
  const urlTag = "colivtte.github.io/snowbound-words";
  ctx.fillText(urlTag, W - innerX - ctx.measureText(urlTag).width, footY + 56);

  return c;
}

export async function shareQuoteCard(q: QuoteCardData) {
  try {
    const canvas = await renderQuoteCard(q);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("no blob");
    const slug = (q.lineId || q.speakerEn || "quote").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);
    const file = new File([blob], `snowbound-quote-${slug}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `${q.speakerZh || q.speakerEn} · 雪笺金句` }).catch(() => null);
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("台词金句卡已保存", "ok");
  } catch {
    toast("台词卡生成失败，请稍后再试", "warn");
  }
}
