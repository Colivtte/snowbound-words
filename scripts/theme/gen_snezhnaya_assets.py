#!/usr/bin/env python3
"""Procedurally generate photorealistic high-DPI Snezhnaya frost crystal,
fine ice dust, and organic snowdrift cap textures for the Word Atlas UI.
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "themes" / "snezhnaya"
SCRATCH = Path(r"C:\Users\32552\.gemini\antigravity\brain\7bcc88fd-0f2a-4d5d-be6f-d39b4534bc07\scratch")


def smooth_noise_2d(h: int, w: int, scale: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    gh = max(2, h // scale + 2)
    gw = max(2, w // scale + 2)
    grid = rng.random((gh, gw), dtype=np.float32)
    img = Image.fromarray((grid * 255).astype(np.uint8), mode="L")
    img = img.resize((w, h), resample=Image.Resampling.BICUBIC)
    return np.asarray(img, dtype=np.float32) / 255.0


def fbm_2d(h: int, w: int, seed: int) -> np.ndarray:
    n = (
        0.52 * smooth_noise_2d(h, w, 96, seed)
        + 0.28 * smooth_noise_2d(h, w, 40, seed + 1)
        + 0.14 * smooth_noise_2d(h, w, 16, seed + 2)
        + 0.06 * smooth_noise_2d(h, w, 6, seed + 3)
    )
    n = (n - n.min()) / max(1e-6, (n.max() - n.min()))
    return n


def draw_dendrite(
    draw: ImageDraw.ImageDraw,
    rng: random.Random,
    x: float,
    y: float,
    angle: float,
    length: float,
    width: float,
    alpha: float,
    depth: int,
    curve: float = 0.0,
):
    if length < 3.5 or alpha < 6 or depth < 0:
        return

    steps = max(3, int(length / 7))
    seg_len = length / steps
    cx, cy = x, y
    cur_angle = angle

    for s in range(steps):
        t = s / max(1, steps)
        nx = cx + math.cos(cur_angle) * seg_len
        ny = cy + math.sin(cur_angle) * seg_len

        seg_alpha = int(max(4, min(255, alpha * (1.0 - 0.58 * t))))
        seg_w = max(1, int(round(width * (1.0 - 0.55 * t))))
        # Slight cool ice tint
        draw.line([(cx, cy), (nx, ny)], fill=(230, 245, 255, seg_alpha), width=seg_w)

        # Spawn 60-degree crystalline frost needles along the stem
        if depth > 0 and s >= 1:
            # Bilateral feathery needles characteristic of hexagonal ice crystals
            for side in (-1, 1):
                if rng.random() < (0.82 if depth >= 2 else 0.65):
                    branch_angle = cur_angle + side * math.radians(rng.uniform(48, 66))
                    taper = (1.0 - 0.62 * t) * rng.uniform(0.32, 0.54)
                    draw_dendrite(
                        draw,
                        rng,
                        nx,
                        ny,
                        branch_angle,
                        length * taper,
                        max(1.0, width * 0.62),
                        alpha * (0.78 - 0.35 * t),
                        depth - 1,
                        curve=side * rng.uniform(-0.02, 0.04),
                    )
        cx, cy = nx, ny
        cur_angle += curve + rng.uniform(-0.035, 0.035)


def make_frost_right(out_w: int = 760, out_h: int = 380) -> Image.Image:
    # Supersample 2x for ultra-fine hair-thin anti-aliased frost needles
    w, h = out_w * 2, out_h * 2
    rng = random.Random(7031)

    # 1. Soft frosted glass haze hugging the right & top-right edge
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / (w - 1)  # 0 left -> 1 right
    v = yy / (h - 1)  # 0 top  -> 1 bottom

    # Smooth edge falloff: strong on right edge and top-right, zero near left & bottom-left
    right_mask = np.clip((u - 0.28) / 0.72, 0.0, 1.0) ** 2.1
    top_right_mask = np.clip((u - 0.15) / 0.85, 0.0, 1.0) ** 1.6 * np.clip((0.55 - v) / 0.55, 0.0, 1.0) ** 1.8
    # Feather bottom edge slightly so it never creates a hard cut on tall cards
    bottom_feather = np.clip((1.0 - v) / 0.18, 0.0, 1.0) ** 0.7
    edge_mask = np.clip(np.maximum(right_mask * 0.92, top_right_mask * 0.85), 0.0, 1.0) * (0.35 + 0.65 * bottom_feather)

    noise = fbm_2d(h, w, seed=42)
    haze_alpha = np.clip(edge_mask * (0.45 + 0.9 * noise) * 62.0, 0, 96).astype(np.uint8)
    haze_rgba = np.zeros((h, w, 4), dtype=np.uint8)
    haze_rgba[..., 0] = 216
    haze_rgba[..., 1] = 236
    haze_rgba[..., 2] = 255
    haze_rgba[..., 3] = haze_alpha
    base = Image.fromarray(haze_rgba, mode="RGBA").filter(ImageFilter.GaussianBlur(radius=3.5))

    # 2. Dendritic ice crystal feathers growing inward from right & top-right edges
    crystals = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(crystals)

    # Top-right corner primary frost fans
    for _ in range(24):
        sx = rng.uniform(w * 0.48, w * 0.99)
        sy = rng.uniform(-6, 12)
        ang = math.radians(rng.uniform(75, 148))
        length = rng.uniform(85, 250) * (0.55 + 0.7 * (sx / w))
        draw_dendrite(
            cdraw, rng, sx, sy, ang, length,
            width=rng.uniform(1.8, 3.0),
            alpha=rng.uniform(135, 225),
            depth=2,
            curve=rng.uniform(-0.04, 0.04),
        )

    # Right border frost ferns creeping leftward
    for _ in range(34):
        sx = rng.uniform(w - 10, w + 4)
        sy = rng.uniform(h * 0.02, h * 0.94)
        ang = math.radians(rng.uniform(135, 225))
        factor = 1.0 - 0.3 * (sy / h)
        length = rng.uniform(90, 290) * factor
        draw_dendrite(
            cdraw, rng, sx, sy, ang, length,
            width=rng.uniform(1.6, 2.9),
            alpha=rng.uniform(125, 220),
            depth=2,
            curve=rng.uniform(-0.045, 0.045),
        )

    # Subtle frosty glow beneath crisp needles
    glow = crystals.filter(ImageFilter.GaussianBlur(radius=3.2))
    glow_arr = np.asarray(glow, dtype=np.float32)
    glow_arr[..., 3] = np.clip(glow_arr[..., 3] * 0.52, 0, 255)
    glow = Image.fromarray(glow_arr.astype(np.uint8), mode="RGBA")

    # 3. Thousands of fine microscopic ice dust particles
    dust = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ddraw = ImageDraw.Draw(dust)
    for _ in range(5200):
        # Concentrate heavily toward right edge with organic scatter inward
        rx = 1.0 - (rng.random() ** 2.2) * 0.78
        ry = rng.random()
        if rng.random() < 0.32:
            rx = 1.0 - (rng.random() ** 2.6) * 0.58
            ry = (rng.random() ** 1.8) * 0.58

        px = rx * w
        py = ry * h
        edge_strength = max(0.0, min(1.0, (rx - 0.20) / 0.80)) ** 1.25
        r = rng.choices([0.75, 1.15, 1.65, 2.3], weights=[48, 32, 14, 6])[0]
        a = int(rng.uniform(45, 235) * edge_strength)
        if a < 12:
            continue
        ddraw.ellipse((px - r, py - r, px + r, py + r), fill=(242, 250, 255, a))

    # Composite layers
    out = Image.alpha_composite(base, glow)
    out = Image.alpha_composite(out, crystals)
    out = Image.alpha_composite(out, dust)

    # Apply generous smoothstep fade on BOTH left and bottom edges so frost melts seamlessly into any card height
    arr = np.asarray(out, dtype=np.float32)
    left_t = np.clip((u - 0.08) / 0.34, 0.0, 1.0)
    left_fade = left_t * left_t * (3.0 - 2.0 * left_t)
    bottom_t = np.clip((0.96 - v) / 0.44, 0.0, 1.0)
    bottom_fade = bottom_t * bottom_t * (3.0 - 2.0 * bottom_t)
    arr[..., 3] *= left_fade * bottom_fade
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")

    return out.resize((out_w, out_h), resample=Image.Resampling.LANCZOS)


def make_frost_bottom_left(out_w: int = 460, out_h: int = 260) -> Image.Image:
    w, h = out_w * 2, out_h * 2
    rng = random.Random(9012)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / (w - 1)
    v = yy / (h - 1)

    corner_mask = np.clip((0.78 - u) / 0.78, 0.0, 1.0) ** 2.1 * np.clip((v - 0.18) / 0.82, 0.0, 1.0) ** 1.9
    noise = fbm_2d(h, w, seed=99)
    haze_alpha = np.clip(corner_mask * (0.45 + 0.9 * noise) * 58.0, 0, 88).astype(np.uint8)
    haze_rgba = np.zeros((h, w, 4), dtype=np.uint8)
    haze_rgba[..., 0] = 216
    haze_rgba[..., 1] = 236
    haze_rgba[..., 2] = 255
    haze_rgba[..., 3] = haze_alpha
    base = Image.fromarray(haze_rgba, mode="RGBA").filter(ImageFilter.GaussianBlur(radius=3.5))

    crystals = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(crystals)

    # Left-bottom edge frost fans
    for _ in range(20):
        sx = rng.uniform(-6, 10)
        sy = rng.uniform(h * 0.3, h + 4)
        ang = math.radians(rng.uniform(-62, 18))
        length = rng.uniform(75, 220) * (0.45 + 0.65 * (sy / h))
        draw_dendrite(
            cdraw, rng, sx, sy, ang, length,
            width=rng.uniform(1.6, 2.7),
            alpha=rng.uniform(115, 205),
            depth=2,
            curve=rng.uniform(-0.04, 0.04),
        )

    for _ in range(18):
        sx = rng.uniform(0, w * 0.58)
        sy = rng.uniform(h - 8, h + 6)
        ang = math.radians(rng.uniform(-118, -32))
        length = rng.uniform(65, 185) * (1.0 - 0.45 * (sx / w))
        draw_dendrite(
            cdraw, rng, sx, sy, ang, length,
            width=rng.uniform(1.5, 2.5),
            alpha=rng.uniform(110, 195),
            depth=2,
            curve=rng.uniform(-0.04, 0.04),
        )

    glow = crystals.filter(ImageFilter.GaussianBlur(radius=3.0))
    glow_arr = np.asarray(glow, dtype=np.float32)
    glow_arr[..., 3] = np.clip(glow_arr[..., 3] * 0.5, 0, 255)
    glow = Image.fromarray(glow_arr.astype(np.uint8), mode="RGBA")

    dust = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ddraw = ImageDraw.Draw(dust)
    for _ in range(2400):
        rx = (rng.random() ** 2.2) * 0.80
        ry = 1.0 - (rng.random() ** 2.0) * 0.82
        px, py = rx * w, ry * h
        strength = max(0.0, min(1.0, (0.84 - rx) / 0.84)) * max(0.0, min(1.0, (ry - 0.14) / 0.86))
        r = rng.choices([0.75, 1.15, 1.65, 2.2], weights=[50, 32, 13, 5])[0]
        a = int(rng.uniform(42, 215) * (strength ** 1.05))
        if a < 12:
            continue
        ddraw.ellipse((px - r, py - r, px + r, py + r), fill=(242, 250, 255, a))

    out = Image.alpha_composite(base, glow)
    out = Image.alpha_composite(out, crystals)
    out = Image.alpha_composite(out, dust)

    arr = np.asarray(out, dtype=np.float32)
    right_t = np.clip((0.92 - u) / 0.38, 0.0, 1.0)
    right_fade = right_t * right_t * (3.0 - 2.0 * right_t)
    top_t = np.clip((v - 0.08) / 0.42, 0.0, 1.0)
    top_fade = top_t * top_t * (3.0 - 2.0 * top_t)
    arr[..., 3] *= right_fade * top_fade
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    return out.resize((out_w, out_h), resample=Image.Resampling.LANCZOS)


def make_snow_cap(out_w: int = 1200, out_h: int = 36) -> Image.Image:
    """Create a smooth, organic 3D-shaded snowdrift cap that tapers gently to 0 at both ends."""
    w, h = out_w * 2, out_h * 2
    x = np.linspace(0.0, 1.0, w, dtype=np.float32)

    # Smooth S-curve taper at left and right ends so tips hug the rounded rim seamlessly
    left_taper = np.clip(x / 0.055, 0.0, 1.0)
    left_taper = left_taper * left_taper * (3.0 - 2.0 * left_taper)
    right_taper = np.clip((1.0 - x) / 0.055, 0.0, 1.0)
    right_taper = right_taper * right_taper * (3.0 - 2.0 * right_taper)
    envelope = left_taper * right_taper

    # Organic uneven snow ridge (natural gentle mounds + subtle dips, matching reference screenshot)
    ridge = (
        0.58
        + 0.14 * np.sin(x * math.pi * 5.0 + 0.4)
        + 0.10 * np.sin(x * math.pi * 13.0 + 1.7)
        + 0.07 * np.sin(x * math.pi * 23.0 + 0.9)
        + 0.045 * np.sin(x * math.pi * 39.0 + 2.3)
        + 0.025 * np.sin(x * math.pi * 67.0 + 0.2)
    )
    ridge = np.clip(ridge, 0.25, 0.94) * envelope

    # Snow height from bottom (y=h is the flat contact edge sitting flush on top border)
    snow_top_y = h - ridge * (h - 4.0)

    yy = np.arange(h, dtype=np.float32)[:, None]
    dist_below_crest = yy - snow_top_y[None, :]

    # Anti-aliased top edge
    alpha = np.clip((dist_below_crest + 1.2) / 2.4, 0.0, 1.0)
    # Softly fade bottom 2px just at extreme left/right corners
    height_frac = np.clip(dist_below_crest / np.maximum(6.0, (h - snow_top_y[None, :])), 0.0, 1.0)

    # Fine snow micro-sparkle grain
    rng = np.random.default_rng(1234)
    grain = rng.normal(0.0, 3.5, size=(h, w)).astype(np.float32)

    # Crisp pure-white crest -> pale frost-blue base shadow (realistic snow subsurface scattering)
    r = np.clip(255.0 - 34.0 * (height_frac ** 1.45) + grain, 0, 255)
    g = np.clip(255.0 - 20.0 * (height_frac ** 1.45) + grain, 0, 255)
    b = np.clip(255.0 - 4.0 * (height_frac ** 1.45) + grain * 0.5, 0, 255)
    a = np.clip(alpha * 255.0, 0, 255)

    rgba = np.stack([r, g, b, a], axis=-1).astype(np.uint8)
    img = Image.fromarray(rgba, mode="RGBA")
    return img.resize((out_w, out_h), resample=Image.Resampling.LANCZOS)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    frost_r = make_frost_right()
    frost_bl = make_frost_bottom_left()
    snow_cap = make_snow_cap()

    frost_r.save(OUT_DIR / "frost-right.webp", "WEBP", quality=92, method=5)
    frost_bl.save(OUT_DIR / "frost-bl.webp", "WEBP", quality=92, method=5)
    snow_cap.save(OUT_DIR / "snow-cap.webp", "WEBP", quality=94, method=5)

    # Save a dark-card preview image in scratch so we can visually inspect the result!
    pw, ph = 840, 260
    preview = Image.new("RGBA", (pw, ph), (6, 15, 29, 255))
    # Draw rounded dark glass box
    card_x, card_y, card_w, card_h = 40, 44, 760, 176
    box = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    bd = ImageDraw.Draw(box)
    bd.rounded_rectangle(
        [card_x, card_y, card_x + card_w, card_y + card_h],
        radius=24,
        fill=(14, 24, 42, 235),
        outline=(180, 224, 255, 70),
        width=2,
    )
    preview = Image.alpha_composite(preview, box)

    # Clip frost overlays inside rounded box
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle([card_x, card_y, card_x + card_w, card_y + card_h], radius=24, fill=255)
    frost_layer = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    fr_resized = frost_r.resize((460, 176), Image.Resampling.LANCZOS)
    fbl_resized = frost_bl.resize((300, 150), Image.Resampling.LANCZOS)
    frost_layer.paste(fr_resized, (card_x + card_w - 460, card_y), fr_resized)
    frost_layer.paste(fbl_resized, (card_x, card_y + card_h - 150), fbl_resized)
    frost_clipped = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    frost_clipped.paste(frost_layer, (0, 0), mask)
    preview = Image.alpha_composite(preview, frost_clipped)

    # Paste snow cap flush on top flat edge (inset by border-radius 24px!)
    cap_w = card_w - 48
    cap_h = 18
    cap_resized = snow_cap.resize((cap_w, cap_h), Image.Resampling.LANCZOS)
    preview.paste(cap_resized, (card_x + 24, card_y - cap_h + 1), cap_resized)

    preview_path = SCRATCH / "snezhnaya_frost_preview.png"
    preview.save(preview_path)
    print("Generated textures in:", OUT_DIR)
    for p in sorted(OUT_DIR.glob("*.webp")):
        print(f"  {p.name}: {p.stat().st_size / 1024:.1f} KB")
    print("Preview saved to:", preview_path)


if __name__ == "__main__":
    main()
