#!/usr/bin/env python3
"""
ASH SOLDIER (سرباز خاکستر) — Deterministic HD Asset & Alpha-Cutout Pipeline

Processes raw AI-generated sprite sheets and environment layers into tightly
cropped, halo-free RGBA WebP assets, synthesizes cohesive Chapter 2-4 parallax
variants from the real painted HD textures, validates transparency/spill metrics,
generates an audit contact sheet, and emits src/data/assetManifest.ts.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw_assets"
OUT = ROOT / "public" / "assets"
MANIFEST_PATH = ROOT / "src" / "data" / "assetManifest.ts"


def ensure_dirs() -> None:
    for sub in ["ui", "chars", "weapons", "bosses", "props", "env"]:
        (OUT / sub).mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)


def sample_bg_color(arr: np.ndarray) -> np.ndarray:
    """Median RGB across the four image corners (expects #FF00FF chroma)."""
    h, w, _ = arr.shape
    p = max(4, min(16, h // 40, w // 40))
    samples = np.concatenate([
        arr[:p, :p].reshape(-1, 3),
        arr[:p, w - p:].reshape(-1, 3),
        arr[h - p:, :p].reshape(-1, 3),
        arr[h - p:, w - p:].reshape(-1, 3),
    ], axis=0)
    return np.median(samples, axis=0).astype(np.float32)


def chroma_key_rgba(
    img: Image.Image,
    remove_interior_magenta: bool = True,
    soft_lo: float = 48.0,
    soft_hi: float = 122.0,
    magenta_override: Optional[np.ndarray] = None,
    protect_low_magenta: bool = True,
) -> Image.Image:
    """Edge-aware magenta chroma removal with anti-aliased spill suppression."""
    rgb = np.array(img.convert("RGB"), dtype=np.float32)
    h, w, _ = rgb.shape
    bg = magenta_override if magenta_override is not None else sample_bg_color(rgb)
    # Guard if a crop corner accidentally touches a sprite
    if min(bg[0], bg[2]) - bg[1] < 80:
        bg = np.array([255.0, 0.0, 255.0], dtype=np.float32)

    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    # Distance to chroma key color
    dist = np.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2)
    # Magenta excess: high R and B relative to G (muted crimson has low B, steel has low excess)
    m_excess = np.minimum(r, b) - g

    # Base alpha from color distance & magenta excess
    if remove_interior_magenta:
        alpha_dist = np.clip((dist - soft_lo) / (soft_hi - soft_lo), 0.0, 1.0)
        # Strong pure magenta pockets inside grilles/spokes/barbed wire
        alpha_m = np.where(
            (m_excess > 62.0) & (r > g + 45.0) & (b > g + 45.0) & (b > 95.0),
            np.clip((108.0 - m_excess) / 46.0, 0.0, 1.0),
            1.0,
        )
        alpha = np.minimum(alpha_dist, alpha_m)
    else:
        alpha = np.clip((dist - soft_lo) / (soft_hi - soft_lo), 0.0, 1.0)

    # Protect non-magenta warm/crimson/dark colors
    if protect_low_magenta:
        safe = (m_excess < 18.0) & (dist > 70.0)
        alpha = np.where(safe, 1.0, alpha)

    # Clean stray 1px soft halo outside silhouette
    alpha = np.where(alpha < 0.06, 0.0, alpha)
    alpha = np.where(alpha > 0.96, 1.0, alpha)

    # Flood-clean remaining near-magenta pixels adjacent to transparent border
    # Spill suppression (despill) along any pixel with magenta tint
    out_r = r.copy()
    out_g = g.copy()
    out_b = b.copy()
    # For semi-transparent or edge pixels where min(r, b) > g
    spill_mask = (m_excess > 8.0) & (alpha < 0.999)
    # Also suppress mild pink bleed on crisp opaque borders near transparency
    trans = alpha < 0.5
    dilated = np.zeros_like(trans)
    for dy in (-3, -2, -1, 0, 1, 2, 3):
        for dx in (-3, -2, -1, 0, 1, 2, 3):
            shifted = np.roll(np.roll(trans, dy, axis=0), dx, axis=1)
            dilated |= shifted
    edge_band = dilated & (alpha > 0.0)
    despill = spill_mask | (edge_band & (m_excess > 7.0)) | (m_excess > 26.0)

    # Clamp R and B toward neutral average capped by green channel so pink vanishes
    target_rb = np.maximum(g, (r + g + b) * 0.30)
    strength = np.clip((m_excess - 4.0) / 48.0, 0.0, 1.0)
    # Stronger pull where alpha is lower
    edge_boost = np.clip(1.45 - alpha, 0.65, 1.0)
    k = np.where(despill, np.clip(strength * edge_boost, 0.0, 1.0), 0.0)
    out_r = out_r * (1.0 - k) + np.minimum(out_r, target_rb * 1.06 + 8.0) * k
    out_b = out_b * (1.0 - k) + np.minimum(out_b, target_rb * 0.96 + 6.0) * k
    # Darken very pale magenta rim pixels to match dark ink outlines
    rim = edge_band & (alpha < 0.88) & (m_excess > 16.0)
    out_r = np.where(rim, out_r * 0.45, out_r)
    out_g = np.where(rim, out_g * 0.56, out_g)
    out_b = np.where(rim, out_b * 0.44, out_b)

    # Zero out RGB for fully transparent pixels for clean WebP compression
    zero = alpha <= 0.01
    out_r = np.where(zero, 0.0, out_r)
    out_g = np.where(zero, 0.0, out_g)
    out_b = np.where(zero, 0.0, out_b)

    rgba = np.stack([
        np.clip(out_r, 0, 255).astype(np.uint8),
        np.clip(out_g, 0, 255).astype(np.uint8),
        np.clip(out_b, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ], axis=-1)
    return Image.fromarray(rgba, mode="RGBA")


def remove_small_specks(rgba: Image.Image, min_pixels: int = 36) -> Image.Image:
    """Keep connected components >= min_pixels so stray dots don't distort crop."""
    arr = np.array(rgba)
    mask = arr[:, :, 3] > 24
    h, w = mask.shape
    visited = np.zeros_like(mask, dtype=bool)
    keep = np.zeros_like(mask, dtype=bool)
    # Use coarse BFS only on foreground pixels
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return rgba
    # Fast scanline/stack flood fill on non-huge sprites
    for sy, sx in zip(ys, xs):
        if visited[sy, sx]:
            continue
        stack = [(int(sy), int(sx))]
        visited[sy, sx] = True
        comp = []
        while stack:
            cy, cx = stack.pop()
            comp.append((cy, cx))
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    stack.append((ny, nx))
        if len(comp) >= min_pixels:
            for cy, cx in comp:
                keep[cy, cx] = True
    out = arr.copy()
    out[~keep, 3] = 0
    return Image.fromarray(out, mode="RGBA")


def crop_grid_region(
    sheet: Image.Image,
    box: Tuple[float, float, float, float],
    max_dim: int,
    bg_color: np.ndarray,
    pad_px: int = 3,
    min_speck: int = 45,
) -> Image.Image:
    """Crop a normalized (x0, y0, x1, y1) box from a sheet, key, despill, trim, resize."""
    w, h = sheet.size
    px0 = max(0, int(round(box[0] * w)))
    py0 = max(0, int(round(box[1] * h)))
    px1 = min(w, int(round(box[2] * w)))
    py1 = min(h, int(round(box[3] * h)))
    sub = sheet.crop((px0, py0, px1, py1))
    keyed = chroma_key_rgba(sub, magenta_override=bg_color)
    keyed = remove_small_specks(keyed, min_pixels=min_speck)

    arr = np.array(keyed)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 18)
    if len(ys) == 0:
        raise RuntimeError(f"Empty sprite cut for box {box}!")
    x0 = max(0, int(xs.min()) - pad_px)
    y0 = max(0, int(ys.min()) - pad_px)
    x1 = min(keyed.width, int(xs.max()) + 1 + pad_px)
    y1 = min(keyed.height, int(ys.max()) + 1 + pad_px)
    trimmed = keyed.crop((x0, y0, x1, y1))

    # Resize down if larger than max_dim while keeping crisp HD aspect
    tw, th = trimmed.size
    scale = min(1.0, max_dim / max(tw, th))
    if scale < 1.0:
        nw = max(1, int(round(tw * scale)))
        nh = max(1, int(round(th * scale)))
        trimmed = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)
    return trimmed


def verify_cutout(img: Image.Image, name: str) -> Dict[str, object]:
    arr = np.array(img)
    h, w, _ = arr.shape
    a = arr[:, :, 3]
    corners = [int(a[0, 0]), int(a[0, w - 1]), int(a[h - 1, 0]), int(a[h - 1, w - 1])]
    opaque_pct = float((a > 200).mean() * 100.0)
    trans_pct = float((a < 16).mean() * 100.0)
    # Check remaining magenta spill on visible pixels
    vis = a > 128
    if vis.any():
        r = arr[:, :, 0][vis].astype(np.int16)
        g = arr[:, :, 1][vis].astype(np.int16)
        b = arr[:, :, 2][vis].astype(np.int16)
        spill = float(((np.minimum(r, b) - g) > 45).mean() * 100.0)
    else:
        spill = 0.0
    ok = (min(corners) == 0) and (opaque_pct > 5.0) and (spill < 2.0)
    return {
        "name": name,
        "w": w,
        "h": h,
        "corners": corners,
        "opaque_pct": round(opaque_pct, 1),
        "trans_pct": round(trans_pct, 1),
        "spill_pct": round(spill, 2),
        "ok": ok,
    }


def detect_weapon_anchors(img: Image.Image) -> Tuple[float, float, float, float]:
    """Automatically estimate muzzle tip (x, y) & ejection port (x, y) for right-facing weapon."""
    arr = np.array(img)
    a = arr[:, :, 3] > 128
    h, w = a.shape
    # Find rightmost 6 columns to locate barrel centerline
    xs = np.where(a.any(axis=0))[0]
    right_x = int(xs.max()) if len(xs) else w - 2
    col_slice = a[:, max(0, right_x - 8):right_x + 1]
    ys_tip = np.where(col_slice)[0]
    muzzle_y = float(np.median(ys_tip)) / h if len(ys_tip) else 0.42
    muzzle_x = min(1.0, (right_x + 2) / w)
    # Ejection port lies ~45% from left along barrel centerline
    eject_x = 0.44
    eject_y = max(0.18, muzzle_y - 0.04)
    return (round(muzzle_x, 3), round(muzzle_y, 3), round(eject_x, 3), round(eject_y, 3))


def save_webp(img: Image.Image, path: Path, quality: int = 90) -> int:
    img.save(path, format="WEBP", quality=quality, alpha_quality=100, method=6)
    return path.stat().st_size


def find_grid_splits(sheet: Image.Image, bg: np.ndarray, n_cols: int, n_rows: int) -> Tuple[List[float], List[float]]:
    """Find cleanest empty magenta valleys separating grid columns and rows."""
    rgb = np.array(sheet.convert("RGB"), dtype=np.float32)
    h, w, _ = rgb.shape
    dist = np.sqrt(((rgb - bg[None, None, :]) ** 2).sum(axis=2))
    fg = (dist > 60.0).astype(np.float32)
    col_density = fg.mean(axis=0)
    row_density = fg.mean(axis=1)

    def split_axis(dens: np.ndarray, parts: int) -> List[float]:
        n = len(dens)
        cuts = [0.0]
        for i in range(1, parts):
            est = int(round(n * i / parts))
            win = max(12, n // (parts * 4))
            lo = max(10, est - win)
            hi = min(n - 10, est + win)
            best = lo + int(np.argmin(dens[lo:hi]))
            cuts.append(best / n)
        cuts.append(1.0)
        return cuts

    return split_axis(col_density, n_cols), split_axis(row_density, n_rows)


def make_seamless_horizontal(img: Image.Image, blend_frac: float = 0.14) -> Image.Image:
    """True seamless horizontal tile using cosine overlap crossfade between right tail and left head."""
    arr = np.array(img).astype(np.float32)
    h, w = arr.shape[:2]
    b = max(24, min(w // 3, int(w * blend_frac)))
    # Core spans [b : w], seam replaces first b pixels with right-tail -> left-head fade
    # Better: concatenate so x=0 matches x=w seamlessly
    left_head = arr[:, :b]
    right_tail = arr[:, w - b:]
    body = arr[:, b:w - b]
    t = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, b, dtype=np.float32))
    t = t[None, :, None] if arr.ndim == 3 else t[None, :]
    # Fade from right_tail (t=0) into left_head (t=1)
    seam = right_tail * (1.0 - t) + left_head * t
    # If image has alpha, premultiply weighting to avoid dark fringes
    combined = np.concatenate([body, seam], axis=1)
    res = Image.fromarray(np.clip(combined, 0, 255).astype(np.uint8), mode=img.mode)
    return res.resize((w, h), Image.Resampling.LANCZOS)


def tint_image(img: Image.Image, rgb_mul: Tuple[float, float, float], bias: Tuple[float, float, float] = (0, 0, 0), sat: float = 1.0, contrast: float = 1.0, bright: float = 1.0) -> Image.Image:
    """Atmospheric color grading preserving alpha channel."""
    has_alpha = img.mode == "RGBA"
    alpha = img.split()[3] if has_alpha else None
    base = img.convert("RGB")
    if sat != 1.0:
        base = ImageEnhance.Color(base).enhance(sat)
    if contrast != 1.0:
        base = ImageEnhance.Contrast(base).enhance(contrast)
    if bright != 1.0:
        base = ImageEnhance.Brightness(base).enhance(bright)
    arr = np.array(base, dtype=np.float32)
    arr[:, :, 0] = arr[:, :, 0] * rgb_mul[0] + bias[0]
    arr[:, :, 1] = arr[:, :, 1] * rgb_mul[1] + bias[1]
    arr[:, :, 2] = arr[:, :, 2] * rgb_mul[2] + bias[2]
    res = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    if has_alpha and alpha is not None:
        res.putalpha(alpha)
    return res


def add_vertical_fog(rgba: Image.Image, color: Tuple[int, int, int], strength: float, start_frac: float = 0.45) -> Image.Image:
    arr = np.array(rgba, dtype=np.float32)
    h, w, _ = arr.shape
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    f = np.clip((y - start_frac) / max(0.05, 1.0 - start_frac), 0.0, 1.0) * strength
    for c in range(3):
        arr[:, :, c] = arr[:, :, c] * (1.0 - f) + color[c] * f
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")


def build_sky_variant(base1: Image.Image, base2: Image.Image, top_col: Tuple[int, int, int], horizon_col: Tuple[int, int, int], ember_col: Tuple[int, int, int], flip: bool = False) -> Image.Image:
    w, h = 1280, 512
    a = base1.resize((w, h), Image.Resampling.LANCZOS)
    b = base2.resize((w, h), Image.Resampling.LANCZOS)
    if flip:
        a = ImageOps.mirror(a)
    blended = Image.blend(a.convert("RGB"), b.convert("RGB"), 0.45)
    # Grayscale luminance modulation -> painted cloud strata mapped to chapter palette
    lum = np.array(blended.convert("L"), dtype=np.float32) / 255.0
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    out = np.zeros((h, w, 3), dtype=np.float32)
    for c in range(3):
        grad = top_col[c] * (1.0 - y ** 1.35) + horizon_col[c] * (y ** 1.35)
        out[:, :, c] = grad * (0.48 + lum * 0.92)
    # Subtle localized horizon glow plume
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    glow = np.exp(-((y - 0.86) / 0.16) ** 2) * (0.45 + 0.55 * np.sin(x * math.pi * 2.0 + 0.8) ** 2)
    for c in range(3):
        out[:, :, c] += ember_col[c] * glow * 0.55
    img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGB")
    return make_seamless_horizontal(img, 0.14)


def compose_ch2_near(ch1_near: Image.Image, platform_steel: Image.Image, ch2_far: Image.Image) -> Image.Image:
    w, h = 1280, 512
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    # Rear bridge truss silhouettes from steel platform scaled up & tinted cool slate
    truss = tint_image(platform_steel.resize((380, 150), Image.Resampling.LANCZOS), (0.62, 0.68, 0.74), sat=0.55, bright=0.68)
    for tx in (0, 340, 740, 1020):
        canvas.alpha_composite(truss, (tx, h - 148))
    # Re-use weathered watchtower/concrete/truck silhouettes from ch1_near shifted & cool-graded
    n_cool = tint_image(ImageOps.mirror(ch1_near.resize((w, h), Image.Resampling.LANCZOS)), (0.72, 0.78, 0.86), sat=0.50, bright=0.72)
    # Crop lower band so skyline feels open over gorge
    arr = np.array(n_cool)
    arr[:int(h * 0.25), :, 3] = 0
    canvas.alpha_composite(Image.fromarray(arr, mode="RGBA"), (0, 32))
    # Add painted steel girder suspension arches using textured steel strips
    draw = ImageDraw.Draw(canvas)
    for px in (240, 960):
        # Hanging cable catenary accents matching matte charcoal-rust palette
        pts = [(px + i * 24, int(115 + ((i - 15) ** 2) * 1.15)) for i in range(31)]
        draw.line(pts, fill=(44, 48, 52, 235), width=4)
        for i in range(3, 28, 3):
            x, y = pts[i]
            draw.line([(x, y), (x, h - 142)], fill=(52, 54, 56, 195), width=2)
    canvas = add_vertical_fog(canvas, (72, 78, 82), 0.35, 0.62)
    return make_seamless_horizontal(canvas, 0.12)


def compose_ch3_far(ch1_far: Image.Image, ch2_far: Image.Image) -> Image.Image:
    w, h = 1280, 512
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    f1 = tint_image(ch1_far.resize((w, h), Image.Resampling.LANCZOS), (0.95, 0.76, 0.62), sat=0.65, bright=0.74)
    canvas.alpha_composite(f1, (0, 26))
    # Layered industrial towers/smokestacks silhouettes using darkened painted metal grain from ch1_far
    draw = ImageDraw.Draw(canvas)
    metal = np.array(ch2_far.convert("RGB").resize((w, h), Image.Resampling.LANCZOS))
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    # Smokestacks + cooling towers + distillation lattice
    stacks = [(110, 150, 28), (165, 195, 22), (560, 120, 34), (625, 165, 24), (1040, 140, 32)]
    for sx, sy, sw in stacks:
        od.polygon([(sx - sw // 2 - 8, h), (sx - sw // 2, sy), (sx + sw // 2, sy), (sx + sw // 2 + 8, h)], fill=(48, 42, 40, 255))
        od.rectangle([(sx - sw // 2 - 3, sy + 28), (sx + sw // 2 + 3, sy + 40)], fill=(120, 62, 34, 255))
    # Cooling tower silhouettes
    for cx in (340, 820):
        od.polygon([(cx - 72, h), (cx - 42, 235), (cx + 42, 235), (cx + 72, h)], fill=(54, 46, 42, 255))
        od.rectangle([(cx - 44, 228), (cx + 44, 239)], fill=(68, 52, 44, 255))
    # Apply painted metal texture modulation so silhouettes have real painterly surface
    oa = np.array(overlay, dtype=np.float32)
    mask = oa[:, :, 3] > 0
    grain = (metal.mean(axis=2) / 140.0).clip(0.55, 1.35)
    for c in range(3):
        oa[:, :, c] = np.where(mask, oa[:, :, c] * grain, oa[:, :, c])
    canvas.alpha_composite(Image.fromarray(np.clip(oa, 0, 255).astype(np.uint8), mode="RGBA"))
    canvas = add_vertical_fog(canvas, (112, 74, 48), 0.42, 0.56)
    return make_seamless_horizontal(canvas, 0.14)


def compose_ch3_near(ch1_near: Image.Image, platform_steel: Image.Image, barrel: Image.Image) -> Image.Image:
    w, h = 1280, 512
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    base = tint_image(ch1_near.resize((w, h), Image.Resampling.LANCZOS), (0.86, 0.72, 0.60), sat=0.72, bright=0.68)
    canvas.alpha_composite(base, (0, 28))
    # Industrial catwalk steel decks bridging across mid-height
    deck = tint_image(platform_steel.resize((320, 120), Image.Resampling.LANCZOS), (0.95, 0.72, 0.55), sat=0.80, bright=0.76)
    canvas.alpha_composite(deck, (80, h - 220))
    canvas.alpha_composite(deck, (680, h - 260))
    # Painted horizontal pipeline spanning background with weathered texture
    pipe = deck.crop((0, 0, 320, 42)).resize((w, 34), Image.Resampling.LANCZOS)
    canvas.alpha_composite(tint_image(pipe, (0.76, 0.54, 0.40), bright=0.85), (0, h - 180))
    # Drum clusters from real barrel sprite (darkened atmospheric midground scale)
    b_small = tint_image(barrel.resize((52, 70), Image.Resampling.LANCZOS), (0.75, 0.65, 0.58), sat=0.65, bright=0.70)
    for bx in (420, 466, 980, 1026):
        canvas.alpha_composite(b_small, (bx, h - 88))
    canvas = add_vertical_fog(canvas, (76, 52, 38), 0.30, 0.64)
    return make_seamless_horizontal(canvas, 0.12)


def compose_ch4_far(ch1_far: Image.Image, boss4_hull: Image.Image) -> Image.Image:
    w, h = 1280, 512
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    f = tint_image(ch1_far.resize((w, h), Image.Resampling.LANCZOS), (0.48, 0.50, 0.56), sat=0.35, bright=0.60, contrast=1.18)
    canvas.alpha_composite(f, (0, 44))
    # Brutalist obsidian fortress monoliths textured from boss4 armored steel
    tex = np.array(boss4_hull.convert("RGB").resize((420, 180), Image.Resampling.LANCZOS), dtype=np.float32)
    tex_tile = np.tile(tex, (4, 4, 1))[:h, :w]
    monolith = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    md = ImageDraw.Draw(monolith)
    citadels = [
        [(60, h), (110, 180), (270, 180), (310, h)],
        [(460, h), (520, 88), (680, 88), (745, h)],
        [(880, h), (925, 165), (1095, 165), (1145, h)],
    ]
    for poly in citadels:
        md.polygon(poly, fill=(36, 38, 42, 255))
    # Narrow antenna spires
    for sx, sy in ((598, 12), (620, 44), (1010, 92)):
        md.line([(sx, sy), (sx, 200)], fill=(48, 50, 54, 255), width=4)
    # Apply painted obsidian metal texture onto monoliths
    ma = np.array(monolith, dtype=np.float32)
    mask = ma[:, :, 3] > 0
    for c in range(3):
        ma[:, :, c] = np.where(mask, tex_tile[:, :, c] * 0.68 + 8.0, ma[:, :, c])
    # Tiny amber/crimson fortress bunker slit lights (strictly matte embers, NOT neon)
    m_img = Image.fromarray(np.clip(ma, 0, 255).astype(np.uint8), mode="RGBA")
    sd = ImageDraw.Draw(m_img)
    for lx, ly in ((175, 220), (585, 130), (620, 130), (585, 195), (995, 210)):
        sd.rectangle([(lx, ly), (lx + 18, ly + 5)], fill=(176, 86, 38, 220))
    canvas.alpha_composite(m_img)
    canvas = add_vertical_fog(canvas, (34, 34, 38), 0.45, 0.58)
    return make_seamless_horizontal(canvas, 0.14)


def compose_ch4_near(ch1_near: Image.Image, platform_steel: Image.Image, boss4_hull: Image.Image) -> Image.Image:
    w, h = 1280, 512
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    n = tint_image(ch1_near.resize((w, h), Image.Resampling.LANCZOS), (0.45, 0.46, 0.50), sat=0.30, bright=0.62, contrast=1.22)
    canvas.alpha_composite(n, (0, 32))
    # Armored steel buttresses & blast walls from boss4 & walkway
    steel = tint_image(platform_steel.resize((360, 140), Image.Resampling.LANCZOS), (0.42, 0.43, 0.46), sat=0.25, bright=0.72)
    canvas.alpha_composite(steel, (190, h - 190))
    canvas.alpha_composite(steel, (790, h - 220))
    # Crimson tactical warning chevrons faint on armored columns
    draw = ImageDraw.Draw(canvas)
    for cx in (320, 860):
        draw.rectangle([(cx, h - 280), (cx + 42, h)], fill=(28, 30, 34, 245))
        draw.rectangle([(cx + 8, h - 250), (cx + 34, h - 238)], fill=(138, 42, 38, 210))
    canvas = add_vertical_fog(canvas, (26, 26, 30), 0.36, 0.68)
    return make_seamless_horizontal(canvas, 0.12)


def compose_ground_from_base(
    ch1_ground: Image.Image,
    platform_steel: Image.Image,
    rgb_mul: Tuple[float, float, float],
    sat: float,
    contrast: float,
    bright: float,
    add_girder_band: bool = False,
) -> Tuple[Image.Image, float]:
    """Build chapter ground strip with crisp alpha above walkable surface edge."""
    pure_mag = np.array([255.0, 0.0, 255.0], dtype=np.float32)
    # Sample top strip only (bottom corners are opaque earth)
    rgb = np.array(ch1_ground.convert("RGB"), dtype=np.float32)
    top_bg = np.median(rgb[:12, :, :].reshape(-1, 3), axis=0).astype(np.float32)
    if min(top_bg[0], top_bg[2]) - top_bg[1] < 80:
        top_bg = pure_mag
    keyed = chroma_key_rgba(ch1_ground, remove_interior_magenta=False, soft_lo=50, soft_hi=120, magenta_override=top_bg)
    # Trim excess empty magenta sky above the walkable surface to a consistent padding
    arr = np.array(keyed)
    col_tops = []
    for x in range(arr.shape[1]):
        ys = np.where(arr[:, x, 3] > 200)[0]
        if len(ys):
            col_tops.append(int(ys[0]))
    surf_y = int(np.median(col_tops))
    # Crop leaving just 10px headroom above surface top edge
    crop_top = max(0, surf_y - 10)
    cropped = keyed.crop((0, crop_top, keyed.width, keyed.height))
    graded = tint_image(cropped, rgb_mul, sat=sat, contrast=contrast, bright=bright)
    graded = graded.resize((1280, 320), Image.Resampling.LANCZOS)
    if add_girder_band:
        # Overlay riveted steel truss beam fascia below road surface for Bridge / Refinery
        g = tint_image(platform_steel.resize((320, 128), Image.Resampling.LANCZOS), rgb_mul, sat=sat, bright=bright * 0.92)
        for gx in range(0, 1280, 310):
            graded.alpha_composite(g, (gx, 86))
    # Seamless horizontal blend
    graded = make_seamless_horizontal(graded, 0.10)
    # Compute exact surfaceY fraction where opaque walkable road begins
    g_arr = np.array(graded)
    tops = [int(np.where(g_arr[:, x, 3] > 180)[0][0]) for x in range(0, g_arr.shape[1], 8) if (g_arr[:, x, 3] > 180).any()]
    surface_frac = float(np.median(tops)) / g_arr.shape[0]
    return graded, round(surface_frac, 4)


def main() -> None:
    ensure_dirs()
    audit_results: List[Dict[str, object]] = []
    manifest_assets: Dict[str, Dict[str, object]] = {}
    weapons_meta: Dict[str, Dict[str, float]] = {}
    audit_tiles: List[Tuple[str, Image.Image]] = []
    total_bytes = 0

    def compute_bottom_anchor_offset(img: Image.Image) -> int:
        arr = np.array(img)
        ys = np.where(arr[:, :, 3] > 24)[0]
        if len(ys) == 0:
            return 0
        return int(img.height - 1 - int(ys.max()))

    def register_sprite(key: str, subdir: str, img: Image.Image, pivot: Tuple[float, float] = (0.5, 0.5), is_weapon: bool = False, quality: int = 90) -> Image.Image:
        nonlocal total_bytes
        rel = f"./assets/{subdir}/{key}.webp"
        out_path = OUT / subdir / f"{key}.webp"
        sz = save_webp(img, out_path, quality=quality)
        total_bytes += sz
        v = verify_cutout(img, key)
        audit_results.append(v)
        bottom_off = compute_bottom_anchor_offset(img)
        entry: Dict[str, object] = {
            "url": rel,
            "w": img.width,
            "h": img.height,
            "pivotX": pivot[0],
            "pivotY": pivot[1],
            "bottomAnchorOffset": bottom_off,
        }
        if is_weapon:
            mx, my, ex, ey = detect_weapon_anchors(img)
            entry["muzzleX"] = mx
            entry["muzzleY"] = my
            entry["ejectX"] = ex
            entry["ejectY"] = ey
            weapons_meta[key] = {"muzzleX": mx, "muzzleY": my, "ejectX": ex, "ejectY": ey}
        manifest_assets[key] = entry
        audit_tiles.append((key, img))
        print(f"  [{'OK' if v['ok'] else 'WARN'}] {key:24s} {img.width:4d}x{img.height:<4d}  {sz/1024:6.1f}KB  botOff={bottom_off} spill={v['spill_pct']}%")
        return img

    def register_bg(key: str, img: Image.Image, quality: int = 84, extra: Optional[Dict[str, object]] = None) -> None:
        nonlocal total_bytes
        rel = f"./assets/env/{key}.webp"
        out_path = OUT / "env" / f"{key}.webp"
        sz = save_webp(img, out_path, quality=quality)
        total_bytes += sz
        entry: Dict[str, object] = {"url": rel, "w": img.width, "h": img.height, "pivotX": 0.0, "pivotY": 0.0, "bottomAnchorOffset": 0}
        if extra:
            entry.update(extra)
        manifest_assets[key] = entry
        print(f"  [BG ] {key:24s} {img.width:4d}x{img.height:<4d}  {sz/1024:6.1f}KB")

    # 1. UI Key Art & Portraits
    print("=== UI Key Art & Portraits ===")
    for name, src, target_size in [
        ("title_key_art", RAW / "title_key_art.jpg", (1344, 756)),
        ("portrait_arash", RAW / "portrait_arash.jpg", (384, 384)),
        ("portrait_rafiei", RAW / "portrait_rafiei.jpg", (384, 384)),
        ("portrait_karran", RAW / "portrait_karran.jpg", (384, 384)),
    ]:
        im = Image.open(src).convert("RGB").resize(target_size, Image.Resampling.LANCZOS)
        out_p = OUT / "ui" / f"{name}.webp"
        sz = save_webp(im, out_p, quality=86)
        total_bytes += sz
        manifest_assets[name] = {"url": f"./assets/ui/{name}.webp", "w": im.width, "h": im.height, "pivotX": 0.5, "pivotY": 0.5}
        print(f"  [UI ] {name:24s} {im.width:4d}x{im.height:<4d}  {sz/1024:6.1f}KB")

    # Helper: split an arm sprite at its elbow into two straight +X-aligned segments with rounded overlapping elbow pads
    def split_arm_at_elbow(
        arm_img: Image.Image,
        base_key: str,
        shoulder_uv: Tuple[float, float],
        elbow_uv: Tuple[float, float],
        hand_uv: Tuple[float, float],
        pad_px: int = 12,
    ) -> None:
        w, h = arm_img.size
        sx, sy = shoulder_uv[0] * w, shoulder_uv[1] * h
        ex, ey = elbow_uv[0] * w, elbow_uv[1] * h
        hx, hy = hand_uv[0] * w, hand_uv[1] * h

        def extract_segment(p0: Tuple[float, float], p1: Tuple[float, float], is_upper: bool) -> Image.Image:
            dx, dy = p1[0] - p0[0], p1[1] - p0[1]
            ang_deg = math.degrees(math.atan2(dy, dx))
            seg_len = max(16.0, math.hypot(dx, dy))
            # Rotate image around p0 so segment points right (+X)
            big = int(max(w, h) * 2.2) + 80
            canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
            ox = int(big * 0.5 - p0[0])
            oy = int(big * 0.5 - p0[1])
            canvas.alpha_composite(arm_img, (ox, oy))
            rot = canvas.rotate(ang_deg, resample=Image.Resampling.BICUBIC, center=(big * 0.5, big * 0.5))
            # Mask smoothly along X so elbow overlaps nicely and shoulder/hand stay intact
            cx, cy = big * 0.5, big * 0.5
            # Keep vertical band centered around segment
            arr = np.array(rot, dtype=np.float32)
            xs = np.arange(big, dtype=np.float32)[None, :] - cx
            ys = np.arange(big, dtype=np.float32)[:, None] - cy
            left_lim = -pad_px * (1.2 if not is_upper else 1.8)
            right_lim = seg_len + pad_px * (1.2 if is_upper else 2.6)
            # Rounded cap alpha envelope around joint end so extreme rotations show zero hard cut line
            dist_from_start = np.hypot(np.minimum(0.0, xs), ys)
            dist_from_end = np.hypot(np.maximum(0.0, xs - seg_len), ys)
            cap_r = max(24.0, h * 0.44)
            mask = np.ones((big, big), dtype=np.float32)
            if is_upper:
                mask = np.where(xs > seg_len, np.clip(1.0 - (dist_from_end - cap_r * 0.48) / (cap_r * 0.42), 0.0, 1.0), mask)
            else:
                mask = np.where(xs < 0, np.clip(1.0 - (dist_from_start - cap_r * 0.46) / (cap_r * 0.36), 0.0, 1.0), mask)
            # Also crop off stray pixels far outside segment X bounds
            mask = np.where((xs < left_lim - 26) | (xs > right_lim + 34), 0.0, mask)
            arr[:, :, 3] = np.clip(arr[:, :, 3] * mask, 0, 255)
            out = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
            ys_nz, xs_nz = np.where(arr[:, :, 3] > 18)
            if len(ys_nz) == 0:
                raise RuntimeError(f"Empty arm split for {base_key}")
            pad_c = 4
            # Symmetrical vertical crop around cy so pivotY stays right at 0.5!
            half_y = int(max(abs(ys_nz.min() - cy), abs(ys_nz.max() - cy))) + pad_c
            x0 = max(0, int(min(xs_nz.min(), cx - pad_px)) - pad_c)
            x1 = min(big, int(max(xs_nz.max(), cx + seg_len + pad_px)) + pad_c)
            y0 = max(0, int(cy) - half_y)
            y1 = min(big, int(cy) + half_y)
            cropped = out.crop((x0, y0, x1, y1))
            piv_x = round((cx - x0) / cropped.width, 4)
            end_x = round((cx + seg_len - x0) / cropped.width, 4)
            # Resize neatly to keep crisp HD mobile budget (~140px width)
            if cropped.width > 160:
                sc = 160.0 / cropped.width
                cropped = cropped.resize((160, max(24, int(round(cropped.height * sc)))), Image.Resampling.LANCZOS)
            key = f"{base_key}_{'upper' if is_upper else 'lower'}"
            out_path = OUT / "chars" / f"{key}.webp"
            sz = save_webp(cropped, out_path, quality=90)
            nonlocal total_bytes
            total_bytes += sz
            v = verify_cutout(cropped, key)
            audit_results.append(v)
            manifest_assets[key] = {
                "url": f"./assets/chars/{key}.webp",
                "w": cropped.width,
                "h": cropped.height,
                "pivotX": piv_x,
                "pivotY": 0.5,
                "boneEndX": end_x,
                "bottomAnchorOffset": compute_bottom_anchor_offset(cropped),
            }
            audit_tiles.append((key, cropped))
            print(f"  [{'OK' if v['ok'] else 'WARN'}] {key:24s} {cropped.width:4d}x{cropped.height:<4d}  pivX={piv_x:.2f} endX={end_x:.2f}")
            return cropped

        extract_segment((sx, sy), (ex, ey), True)
        extract_segment((ex, ey), (hx, hy), False)

    # 2. Arash Modular Cutout Sheet (3x2)
    print("\n=== Arash Skeletal Cutouts ===")
    s_arash = Image.open(RAW / "sheet_arash.png").convert("RGB")
    bg_a = sample_bg_color(np.array(s_arash, dtype=np.float32))
    xc, yr = find_grid_splits(s_arash, bg_a, 3, 2)
    register_sprite("arash_head", "chars", crop_grid_region(s_arash, (xc[0], yr[0], xc[1], yr[1]), 220, bg_a), (0.45, 0.85))
    register_sprite("arash_torso", "chars", crop_grid_region(s_arash, (xc[1], yr[0], xc[2], yr[1]), 256, bg_a), (0.50, 0.90))
    arash_ab = register_sprite("arash_arm_back", "chars", crop_grid_region(s_arash, (xc[2], yr[0], xc[3], yr[1]), 220, bg_a), (0.14, 0.42))
    arash_af = register_sprite("arash_arm_front", "chars", crop_grid_region(s_arash, (xc[0], yr[1], xc[1], yr[2]), 220, bg_a), (0.16, 0.34))
    register_sprite("arash_leg_thigh", "chars", crop_grid_region(s_arash, (xc[1], yr[1], xc[2], yr[2]), 220, bg_a), (0.48, 0.14))
    register_sprite("arash_leg_shin", "chars", crop_grid_region(s_arash, (xc[2], yr[1], xc[3], yr[2]), 230, bg_a), (0.42, 0.12))
    split_arm_at_elbow(arash_af, "arash_arm_front", (0.14, 0.24), (0.28, 0.70), (0.86, 0.60))
    split_arm_at_elbow(arash_ab, "arash_arm_back", (0.10, 0.36), (0.36, 0.56), (0.84, 0.44))

    # 3. Weapons Sheet (2x3) with exact trigger grip & support foregrip coordinates
    print("\n=== Weapons Cutouts ===")
    s_wpn = Image.open(RAW / "sheet_weapons.png").convert("RGB")
    bg_w = sample_bg_color(np.array(s_wpn, dtype=np.float32))
    xc, yr = find_grid_splits(s_wpn, bg_w, 2, 3)
    weapon_specs = [
        ("weapon_rifle", (xc[0], yr[0], xc[1], yr[1]), (0.35, 0.62), (0.35, 0.62), (0.64, 0.38)),
        ("weapon_hmg", (xc[1], yr[0], xc[2], yr[1]), (0.25, 0.58), (0.25, 0.58), (0.62, 0.42)),
        ("weapon_rpg", (xc[0], yr[1], xc[1], yr[2]), (0.24, 0.66), (0.24, 0.66), (0.56, 0.68)),
        ("weapon_shotgun", (xc[1], yr[1], xc[2], yr[2]), (0.31, 0.68), (0.31, 0.68), (0.69, 0.54)),
        ("weapon_enemy_ak", (xc[0], yr[2], xc[1], yr[3]), (0.32, 0.64), (0.32, 0.64), (0.61, 0.38)),
        ("weapon_enemy_minigun", (xc[1], yr[2], xc[2], yr[3]), (0.14, 0.56), (0.14, 0.56), (0.45, 0.24)),
    ]
    rifle_img: Optional[Image.Image] = None
    for k, box, piv, grip, fgrip in weapon_specs:
        spr = register_sprite(k, "weapons", crop_grid_region(s_wpn, box, 280, bg_w), piv, is_weapon=True)
        manifest_assets[k]["gripX"] = grip[0]
        manifest_assets[k]["gripY"] = grip[1]
        manifest_assets[k]["foregripX"] = fgrip[0]
        manifest_assets[k]["foregripY"] = fgrip[1]
        if k == "weapon_rifle":
            rifle_img = spr
    if rifle_img is not None:
        mag_crop = rifle_img.crop((int(rifle_img.width * 0.40), int(rifle_img.height * 0.46), int(rifle_img.width * 0.54), rifle_img.height))
        pad_m = Image.new("RGBA", (mag_crop.width + 6, mag_crop.height + 6), (0, 0, 0, 0))
        pad_m.alpha_composite(mag_crop, (3, 3))
        register_sprite("prop_mag", "props", pad_m, (0.50, 0.50))

    # 4. Enemy Infantry Heads/Torsos (3x2)
    print("\n=== Enemy Infantry Cutouts ===")
    s_ei = Image.open(RAW / "sheet_enemy_infantry.png").convert("RGB")
    bg_ei = sample_bg_color(np.array(s_ei, dtype=np.float32))
    xc, yr = find_grid_splits(s_ei, bg_ei, 3, 2)
    register_sprite("rifleman_head", "chars", crop_grid_region(s_ei, (xc[0], yr[0], xc[1], yr[1]), 200, bg_ei), (0.48, 0.85))
    register_sprite("rifleman_torso", "chars", crop_grid_region(s_ei, (xc[1], yr[0], xc[2], yr[1]), 230, bg_ei), (0.50, 0.90))
    register_sprite("grenadier_head", "chars", crop_grid_region(s_ei, (xc[2], yr[0], xc[3], yr[1]), 200, bg_ei), (0.48, 0.85))
    register_sprite("grenadier_torso", "chars", crop_grid_region(s_ei, (xc[0], yr[1], xc[1], yr[2]), 230, bg_ei), (0.50, 0.90))
    register_sprite("rocket_head", "chars", crop_grid_region(s_ei, (xc[1], yr[1], xc[2], yr[2]), 200, bg_ei), (0.48, 0.85))
    register_sprite("rocket_torso", "chars", crop_grid_region(s_ei, (xc[2], yr[1], xc[3], yr[2]), 230, bg_ei), (0.50, 0.90))

    # 5. Heavy & Elite Enemies + Tan Legs (3x2)
    print("\n=== Heavy/Elite Enemy Cutouts ===")
    s_eh = Image.open(RAW / "sheet_enemy_heavy.png").convert("RGB")
    bg_eh = sample_bg_color(np.array(s_eh, dtype=np.float32))
    xc, yr = find_grid_splits(s_eh, bg_eh, 3, 2)
    register_sprite("heavy_head", "chars", crop_grid_region(s_eh, (xc[0], yr[0], xc[1], yr[1]), 210, bg_eh), (0.48, 0.84))
    register_sprite("heavy_torso", "chars", crop_grid_region(s_eh, (xc[1], yr[0], xc[2], yr[1]), 250, bg_eh), (0.50, 0.90))
    register_sprite("elite_head", "chars", crop_grid_region(s_eh, (xc[2], yr[0], xc[3], yr[1]), 210, bg_eh), (0.48, 0.84))
    register_sprite("elite_torso", "chars", crop_grid_region(s_eh, (xc[0], yr[1], xc[1], yr[2]), 250, bg_eh), (0.50, 0.90))
    register_sprite("tan_leg_thigh", "chars", crop_grid_region(s_eh, (xc[1], yr[1], xc[2], yr[2]), 210, bg_eh), (0.48, 0.14))
    register_sprite("tan_leg_shin", "chars", crop_grid_region(s_eh, (xc[2], yr[1], xc[3], yr[2]), 220, bg_eh), (0.42, 0.12))

    # 6. Enemy Arms & Heavy Legs (3x2)
    print("\n=== Enemy Limb Cutouts ===")
    s_el = Image.open(RAW / "sheet_enemy_limbs.png").convert("RGB")
    bg_el = sample_bg_color(np.array(s_el, dtype=np.float32))
    xc, yr = find_grid_splits(s_el, bg_el, 3, 2)
    tan_ab = register_sprite("tan_arm_back", "chars", crop_grid_region(s_el, (xc[0], yr[0], xc[1], yr[1]), 200, bg_el), (0.14, 0.40))
    tan_af = register_sprite("tan_arm_front", "chars", crop_grid_region(s_el, (xc[1], yr[0], xc[2], yr[1]), 200, bg_el), (0.16, 0.42))
    heavy_ab = register_sprite("heavy_arm_back", "chars", crop_grid_region(s_el, (xc[2], yr[0], xc[3], yr[1]), 210, bg_el), (0.14, 0.44))
    heavy_af = register_sprite("heavy_arm_front", "chars", crop_grid_region(s_el, (xc[0], yr[1], xc[1], yr[2]), 210, bg_el), (0.16, 0.36))
    register_sprite("heavy_leg_thigh", "chars", crop_grid_region(s_el, (xc[1], yr[1], xc[2], yr[2]), 220, bg_el), (0.48, 0.14))
    register_sprite("heavy_leg_shin", "chars", crop_grid_region(s_el, (xc[2], yr[1], xc[3], yr[2]), 230, bg_el), (0.42, 0.12))
    split_arm_at_elbow(tan_af, "tan_arm_front", (0.06, 0.50), (0.30, 0.46), (0.84, 0.46))
    split_arm_at_elbow(tan_ab, "tan_arm_back", (0.06, 0.36), (0.36, 0.60), (0.82, 0.46))
    split_arm_at_elbow(heavy_af, "heavy_arm_front", (0.12, 0.32), (0.36, 0.68), (0.86, 0.56))
    split_arm_at_elbow(heavy_ab, "heavy_arm_back", (0.08, 0.40), (0.36, 0.56), (0.85, 0.50))

    # 7. Boss 1: Sand-Iron Heavy Tank (facing LEFT)
    print("\n=== Boss 1: Sand-Iron Heavy Tank ===")
    b1 = Image.open(RAW / "sheet_boss1_tank.png").convert("RGB")
    bg1 = sample_bg_color(np.array(b1, dtype=np.float32))
    register_sprite("boss1_hull", "bosses", crop_grid_region(b1, (0.00, 0.04, 0.64, 0.67), 560, bg1), (0.50, 0.80))
    register_sprite("boss1_turret", "bosses", crop_grid_region(b1, (0.64, 0.02, 0.99, 0.39), 380, bg1), (0.52, 0.65))
    register_sprite("boss1_cannon", "bosses", crop_grid_region(b1, (0.00, 0.72, 0.47, 0.96), 400, bg1), (0.94, 0.45))
    register_sprite("boss1_mg_pod", "bosses", crop_grid_region(b1, (0.47, 0.70, 0.71, 0.95), 210, bg1), (0.72, 0.35))
    register_sprite("boss1_wheel", "bosses", crop_grid_region(b1, (0.71, 0.44, 0.99, 0.96), 160, bg1), (0.50, 0.50))

    # 8. Boss 2: Tempest Assault Gunship (facing LEFT)
    print("\n=== Boss 2: Tempest Gunship ===")
    b2 = Image.open(RAW / "sheet_boss2_gunship.png").convert("RGB")
    bg2 = sample_bg_color(np.array(b2, dtype=np.float32))
    register_sprite("boss2_hull", "bosses", crop_grid_region(b2, (0.00, 0.02, 0.78, 0.50), 580, bg2), (0.50, 0.50))
    register_sprite("boss2_rocket_pod", "bosses", crop_grid_region(b2, (0.77, 0.08, 0.99, 0.46), 240, bg2), (0.52, 0.50))
    register_sprite("boss2_turret", "bosses", crop_grid_region(b2, (0.01, 0.56, 0.30, 0.90), 260, bg2), (0.65, 0.25))
    register_sprite("boss2_rotor", "bosses", crop_grid_region(b2, (0.31, 0.56, 0.80, 0.86), 420, bg2), (0.08, 0.50))
    register_sprite("boss2_tail_rotor", "bosses", crop_grid_region(b2, (0.81, 0.56, 0.98, 0.90), 140, bg2), (0.50, 0.50))

    # 9. Boss 3: Furnace Goliath Mech (facing LEFT)
    print("\n=== Boss 3: Furnace Goliath Mech ===")
    b3 = Image.open(RAW / "sheet_boss3_mech.png").convert("RGB")
    bg3 = sample_bg_color(np.array(b3, dtype=np.float32))
    register_sprite("boss3_hull", "bosses", crop_grid_region(b3, (0.08, 0.02, 0.54, 0.54), 480, bg3), (0.50, 0.75))
    register_sprite("boss3_mortar", "bosses", crop_grid_region(b3, (0.56, 0.02, 0.86, 0.38), 260, bg3), (0.45, 0.82))
    register_sprite("boss3_cannon", "bosses", crop_grid_region(b3, (0.01, 0.62, 0.52, 0.95), 420, bg3), (0.28, 0.52))
    register_sprite("boss3_leg_upper", "bosses", crop_grid_region(b3, (0.52, 0.38, 0.69, 0.98), 260, bg3), (0.50, 0.14))
    register_sprite("boss3_leg_lower", "bosses", crop_grid_region(b3, (0.71, 0.36, 0.98, 0.98), 320, bg3), (0.34, 0.16))

    # 10. Boss 4: Obsidian Dreadnought (strip grid dividers explicitly!)
    print("\n=== Boss 4: Obsidian Dreadnought ===")
    b4 = Image.open(RAW / "sheet_boss4_dreadnought.png").convert("RGB")
    bg4 = sample_bg_color(np.array(b4, dtype=np.float32))
    # Explicit inner boxes avoid the thin black divider lines at ~x=0.70, y=0.51, x=0.51, x=0.75
    b4_hull = register_sprite("boss4_hull", "bosses", crop_grid_region(b4, (0.01, 0.03, 0.68, 0.49), 620, bg4), (0.50, 0.80))
    register_sprite("boss4_turret", "bosses", crop_grid_region(b4, (0.705, 0.03, 0.99, 0.49), 360, bg4), (0.48, 0.72))
    register_sprite("boss4_cannon", "bosses", crop_grid_region(b4, (0.01, 0.535, 0.50, 0.96), 440, bg4), (0.94, 0.50))
    register_sprite("boss4_core", "bosses", crop_grid_region(b4, (0.525, 0.54, 0.742, 0.96), 210, bg4), (0.50, 0.50))
    register_sprite("boss4_wheel", "bosses", crop_grid_region(b4, (0.768, 0.54, 0.99, 0.96), 170, bg4), (0.50, 0.50))

    # 11. Props & Platform Sheet (4x2) — explicit safe crop boxes to eliminate neighboring slivers
    print("\n=== Tactical Props & Pickups ===")
    s_pr = Image.open(RAW / "sheet_props.png").convert("RGB")
    bg_pr = sample_bg_color(np.array(s_pr, dtype=np.float32))
    register_sprite("prop_crate", "props", crop_grid_region(s_pr, (0.00, 0.04, 0.255, 0.48), 170, bg_pr), (0.50, 0.95))
    register_sprite("prop_sandbag", "props", crop_grid_region(s_pr, (0.255, 0.06, 0.585, 0.48), 220, bg_pr), (0.50, 0.95))
    prop_barrel = register_sprite("prop_barrel", "props", crop_grid_region(s_pr, (0.585, 0.03, 0.775, 0.49), 150, bg_pr), (0.50, 0.95))
    register_sprite("prop_medkit", "props", crop_grid_region(s_pr, (0.78, 0.05, 0.995, 0.48), 120, bg_pr), (0.50, 0.90))
    register_sprite("prop_ammo", "props", crop_grid_region(s_pr, (0.01, 0.54, 0.24, 0.94), 120, bg_pr), (0.50, 0.90))
    register_sprite("prop_intel", "props", crop_grid_region(s_pr, (0.27, 0.52, 0.47, 0.95), 120, bg_pr), (0.50, 0.90))
    platform_steel = register_sprite("platform_steel", "props", crop_grid_region(s_pr, (0.48, 0.54, 0.84, 0.95), 340, bg_pr), (0.50, 0.08))
    register_sprite("prop_grenade", "props", crop_grid_region(s_pr, (0.845, 0.54, 0.985, 0.95), 96, bg_pr), (0.50, 0.50))

    # 11b. Tier C Structural & Boss Fix Cutouts (prop_pillar, boss2_rotor_hub, boss2_rotor_blur)
    print("\n=== Tier C: Pillar & Gunship Rotor Assembly ===")
    s_tc = Image.open(RAW / "sheet_tier_c.png").convert("RGB")
    bg_tc = sample_bg_color(np.array(s_tc, dtype=np.float32))
    register_sprite("prop_pillar", "props", crop_grid_region(s_tc, (0.01, 0.015, 0.24, 0.99), 480, bg_tc), (0.50, 0.00))
    register_sprite("boss2_rotor_hub", "bosses", crop_grid_region(s_tc, (0.24, 0.25, 0.44, 0.72), 200, bg_tc), (0.50, 0.50))

    def extract_rotor_blur(sheet: Image.Image, box: Tuple[float, float, float, float], bg_color: np.ndarray) -> Image.Image:
        w, h = sheet.size
        sub = sheet.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
        rgb = np.array(sub, dtype=np.float32)
        r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
        # Pure magenta background distance
        dist = np.sqrt((r - bg_color[0]) ** 2 + (g - bg_color[1]) ** 2 + (b - bg_color[2]) ** 2)
        m_ex = np.minimum(r, b) - g
        # Convert translucent magenta-contaminated motion blur into alpha + neutral steel/rust streaks
        alpha_raw = np.clip((dist - 22.0) / 170.0, 0.0, 1.0)
        # Drop pure magenta pixels strongly
        alpha_raw = np.where((m_ex > 155.0) & (g < 50.0), 0.0, alpha_raw)
        # Boost core dark streaks so rotor disc reads cleanly in side profile
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        # Despill: unmix magenta proportional to m_ex
        f_mag = np.clip(m_ex / 255.0, 0.0, 1.0)
        neutral_g = np.clip(g, 18.0, 165.0)
        # Preserve faint warm gunmetal/rust highlight on low-magenta dark blade streaks
        out_r = np.where(m_ex > 12.0, neutral_g * 1.06, r)
        out_g = np.where(m_ex > 12.0, neutral_g * 1.01, g)
        out_b = np.where(m_ex > 12.0, neutral_g * 0.94, b)
        # Adjust translucent alpha downward for thin outer streaks so it looks like spinning blur
        # while keeping hub tip crisper
        sh, sw = alpha_raw.shape
        x_norm = np.linspace(0.0, 1.0, sw, dtype=np.float32)[None, :]
        # Slightly thicker alpha mid-span, soft fade toward blade tip
        tip_fade = np.clip((1.0 - x_norm) / 0.18, 0.0, 1.0)
        alpha = alpha_raw * (0.68 + 0.24 * (1.0 - np.clip(lum / 210.0, 0.0, 1.0))) * np.where(x_norm > 0.82, tip_fade, 1.0)
        alpha = np.where(alpha < 0.04, 0.0, alpha)
        rgba = np.stack([
            np.clip(np.where(alpha > 0.01, out_r, 0.0), 0, 255).astype(np.uint8),
            np.clip(np.where(alpha > 0.01, out_g, 0.0), 0, 255).astype(np.uint8),
            np.clip(np.where(alpha > 0.01, out_b, 0.0), 0, 255).astype(np.uint8),
            np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
        ], axis=-1)
        right_half = Image.fromarray(rgba, mode="RGBA")
        # Crop vertically to tight non-empty bounds first
        ys, xs = np.where(np.array(right_half)[:, :, 3] > 10)
        if len(ys) == 0:
            raise RuntimeError("Empty boss2_rotor_blur extraction!")
        right_half = right_half.crop((int(xs.min()), max(0, int(ys.min()) - 2), min(right_half.width, int(xs.max()) + 1), min(right_half.height, int(ys.max()) + 3)))
        # Mirror horizontally around narrow left root to produce symmetrical side-profile spinning blur disc
        rw, rh = right_half.size
        left_half = ImageOps.mirror(right_half)
        disc = Image.new("RGBA", (rw * 2 - 4, rh), (0, 0, 0, 0))
        disc.alpha_composite(left_half, (0, 0))
        disc.alpha_composite(right_half, (rw - 4, 0))
        # Resize to crisp mobile-friendly side-profile rotor span (~520px wide)
        scale = 520.0 / disc.width
        disc = disc.resize((520, max(24, int(round(disc.height * scale)))), Image.Resampling.LANCZOS)
        # Ensure clean transparent 2px padding around perimeter so verify_cutout passes cleanly
        padded = Image.new("RGBA", (disc.width + 6, disc.height + 6), (0, 0, 0, 0))
        padded.alpha_composite(disc, (3, 3))
        return padded

    register_sprite("boss2_rotor_blur", "bosses", extract_rotor_blur(s_tc, (0.465, 0.37, 0.985, 0.62), bg_tc), (0.50, 0.50))

    # 12. Parallax Environments & Real Painted Ground Tiles (All 4 Chapters)
    print("\n=== Parallax Environments (4 Chapters — Real Painted Art) ===")
    pure_mag = np.array([255.0, 0.0, 255.0], dtype=np.float32)

    def key_parallax_top(im_path: Path, smoke_safe: bool = False) -> Image.Image:
        rgb_im = Image.open(im_path).convert("RGB")
        arr_p = np.array(rgb_im, dtype=np.float32)
        tbg = np.median(arr_p[:16, :, :].reshape(-1, 3), axis=0).astype(np.float32)
        if min(tbg[0], tbg[2]) - tbg[1] < 80:
            tbg = pure_mag
        soft_hi = 175.0 if smoke_safe else 138.0
        soft_lo = 34.0 if smoke_safe else 44.0
        keyed = chroma_key_rgba(rgb_im, remove_interior_magenta=True, soft_lo=soft_lo, soft_hi=soft_hi, magenta_override=tbg)
        ka = np.array(keyed, dtype=np.float32)
        r, g, b, a = ka[:, :, 0], ka[:, :, 1], ka[:, :, 2], ka[:, :, 3]
        me = np.minimum(r, b) - g
        thresh = 2.0 if smoke_safe else 5.0
        spill = (a > 0) & (me > thresh)
        avg = (r * 0.32 + g * 0.58 + b * 0.10)
        k = np.clip((me - thresh) / (14.0 if smoke_safe else 28.0), 0.0, 1.0)
        ka[:, :, 0] = np.where(spill, r * (1.0 - k) + avg * 1.04 * k, r)
        ka[:, :, 1] = np.where(spill, g * (1.0 - k) + avg * 1.00 * k, g)
        ka[:, :, 2] = np.where(spill, b * (1.0 - k) + avg * 0.94 * k, b)
        # Drop stray faint magenta haze above solid silhouettes or inside smoke edges
        ka[:, :, 3] = np.where((me > (10.0 if smoke_safe else 18.0)) & (a < 240.0), 0.0, a)
        return Image.fromarray(np.clip(ka, 0, 255).astype(np.uint8), mode="RGBA")

    def clean_ch2_near_mist(im: Image.Image) -> Image.Image:
        """Remove straight horizontal fog-wall rectangle on upper ch2_near while keeping pylons & cables crisp."""
        arr = np.array(im, dtype=np.float32)
        h, w, _ = arr.shape
        r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
        # Above y=0.31*h there is pure sky (already keyed). Between 0.30*h and 0.62*h sits a flat slate-blue fog wall.
        # Compute local edge strength so concrete pylons, guardrails, and snapped cables stay 100% opaque.
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        dx = np.abs(np.diff(lum, axis=1, prepend=lum[:, :1]))
        dy = np.abs(np.diff(lum, axis=0, prepend=lum[:1, :]))
        edge = dx + dy
        # Detect slate-blue mist (b > r + 10, moderate luminance, low contrast/edge)
        yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
        is_mist_color = (b - r > 10.0) & (lum > 35.0) & (lum < 130.0) & (edge < 14.0)
        # Only fade the flat upper mist band (y < 0.56); pylons and cables are crisp darker/warmer ink lines!
        band = np.clip((yy - 0.30) / 0.20, 0.0, 1.0)
        # Smooth hard horizontal step right around y=0.306 by feathering out flat mist
        mist_fade = np.where(is_mist_color & (yy < 0.56), band ** 1.6, 1.0)
        arr[:, :, 3] = np.clip(a * mist_fade, 0, 255)
        # Also kill ultra-straight top 4px residue of the slate fog slab
        for y in range(int(h * 0.30), int(h * 0.33)):
            slab = (b[y] - r[y] > 12.0) & (edge[y] < 18.0) & (arr[y, :, 3] > 0)
            arr[y, slab, 3] *= 0.0
        return Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    def process_ground_layer(raw_path: Path, rgb_mul: Tuple[float, float, float] = (1.0, 1.0, 1.0), sat: float = 0.96, contrast: float = 1.04, bright: float = 0.96) -> Tuple[Image.Image, int, float]:
        """Process a real painted ground tile with crisp transparent headroom above road top."""
        raw_im = Image.open(raw_path).convert("RGB")
        rgb = np.array(raw_im, dtype=np.float32)
        top_bg = np.median(rgb[:12, :, :].reshape(-1, 3), axis=0).astype(np.float32)
        if min(top_bg[0], top_bg[2]) - top_bg[1] < 80:
            top_bg = pure_mag
        keyed = chroma_key_rgba(raw_im, remove_interior_magenta=False, soft_lo=48, soft_hi=118, magenta_override=top_bg)
        arr = np.array(keyed)
        col_tops = []
        for x in range(0, arr.shape[1], 4):
            ys = np.where(arr[:, x, 3] > 200)[0]
            if len(ys):
                col_tops.append(int(ys[0]))
        surf_y = int(np.median(col_tops))
        # Crop leaving 8px transparent headroom above walkable surface top edge
        crop_top = max(0, surf_y - 8)
        cropped = keyed.crop((0, crop_top, keyed.width, keyed.height))
        graded = tint_image(cropped, rgb_mul, sat=sat, contrast=contrast, bright=bright)
        graded = graded.resize((1280, 320), Image.Resampling.LANCZOS)
        graded = make_seamless_horizontal(graded, 0.10)
        # Re-clean tiny magenta fringe strictly along top row band after resize
        ga = np.array(graded, dtype=np.float32)
        r, g, b, a = ga[:, :, 0], ga[:, :, 1], ga[:, :, 2], ga[:, :, 3]
        me = np.minimum(r, b) - g
        top_zone = np.arange(ga.shape[0])[:, None] < 48
        fringe = top_zone & (a > 0) & (me > 10.0)
        avg = r * 0.34 + g * 0.56 + b * 0.10
        ga[:, :, 0] = np.where(fringe, avg, r)
        ga[:, :, 1] = np.where(fringe, avg, g)
        ga[:, :, 2] = np.where(fringe, avg * 0.96, b)
        ga[:, :, 3] = np.where(top_zone & (a < 180) & (me > 12.0), 0.0, a)
        final = Image.fromarray(np.clip(ga, 0, 255).astype(np.uint8), mode="RGBA")
        # Exact walkable top pixel row offset (first opaque road deck row across tile)
        f_arr = np.array(final)
        tops = [int(np.where(f_arr[:, x, 3] > 180)[0][0]) for x in range(0, f_arr.shape[1], 8) if (f_arr[:, x, 3] > 180).any()]
        walk_px = int(round(float(np.median(tops))))
        surf_frac = round(walk_px / f_arr.shape[0], 4)
        return final, walk_px, surf_frac

    ch1_sky_raw = Image.open(RAW / "ch1_sky.png").convert("RGB").resize((1280, 512), Image.Resampling.LANCZOS)
    ch1_sky = make_seamless_horizontal(ch1_sky_raw, 0.14)
    ch1_far = make_seamless_horizontal(key_parallax_top(RAW / "ch1_far.png").resize((1280, 512), Image.Resampling.LANCZOS), 0.14)
    ch1_near = make_seamless_horizontal(key_parallax_top(RAW / "ch1_near.png").resize((1280, 512), Image.Resampling.LANCZOS), 0.12)
    ch1_ground, ch1_wpx, ch1_surf = process_ground_layer(RAW / "ch1_ground.png", (1.0, 0.96, 0.90), 0.95, 1.04, 0.94)

    ch2_sky_raw = Image.open(RAW / "ch2_sky.png").convert("RGB").resize((1280, 512), Image.Resampling.LANCZOS)
    ch2_sky = make_seamless_horizontal(ch2_sky_raw, 0.14)
    ch2_far = make_seamless_horizontal(key_parallax_top(RAW / "ch2_far.png").resize((1280, 512), Image.Resampling.LANCZOS), 0.14)
    ch2_near_clean = clean_ch2_near_mist(key_parallax_top(RAW / "ch2_near.png"))
    ch2_near = make_seamless_horizontal(ch2_near_clean.resize((1280, 512), Image.Resampling.LANCZOS), 0.12)
    ch2_ground, ch2_wpx, ch2_surf = process_ground_layer(RAW / "ch2_ground.png", (0.94, 0.95, 0.98), 0.88, 1.05, 0.94)

    ch3_sky_raw = Image.open(RAW / "ch3_sky.png").convert("RGB").resize((1280, 512), Image.Resampling.LANCZOS)
    ch3_sky = make_seamless_horizontal(ch3_sky_raw, 0.14)
    ch3_far = make_seamless_horizontal(key_parallax_top(RAW / "ch3_far.png", smoke_safe=True).resize((1280, 512), Image.Resampling.LANCZOS), 0.14)
    ch3_near = make_seamless_horizontal(key_parallax_top(RAW / "ch3_near.png", smoke_safe=True).resize((1280, 512), Image.Resampling.LANCZOS), 0.12)
    ch3_ground, ch3_wpx, ch3_surf = process_ground_layer(RAW / "ch3_ground.png", (0.98, 0.94, 0.90), 0.92, 1.06, 0.94)

    # Crop ch4_sky to upper storm clouds + horizon glow (keeps tiny baked ground tanks out of sky)
    ch4_sky_img = Image.open(RAW / "ch4_sky.png").convert("RGB")
    ch4_sky_crop = ch4_sky_img.crop((0, 0, ch4_sky_img.width, int(ch4_sky_img.height * 0.62))).resize((1280, 512), Image.Resampling.LANCZOS)
    ch4_sky = make_seamless_horizontal(ch4_sky_crop, 0.14)
    ch4_far = make_seamless_horizontal(key_parallax_top(RAW / "ch4_far.png").resize((1280, 512), Image.Resampling.LANCZOS), 0.14)
    ch4_near = make_seamless_horizontal(key_parallax_top(RAW / "ch4_near.png").resize((1280, 512), Image.Resampling.LANCZOS), 0.12)
    ch4_ground, ch4_wpx, ch4_surf = process_ground_layer(RAW / "ch4_ground.png", (0.92, 0.93, 0.96), 0.85, 1.08, 0.90)

    for ch, sky, far, near, gnd, wpx, sf in [
        ("ch1", ch1_sky, ch1_far, ch1_near, ch1_ground, ch1_wpx, ch1_surf),
        ("ch2", ch2_sky, ch2_far, ch2_near, ch2_ground, ch2_wpx, ch2_surf),
        ("ch3", ch3_sky, ch3_far, ch3_near, ch3_ground, ch3_wpx, ch3_surf),
        ("ch4", ch4_sky, ch4_far, ch4_near, ch4_ground, ch4_wpx, ch4_surf),
    ]:
        register_bg(f"{ch}_sky", sky, quality=82)
        register_bg(f"{ch}_far", far, quality=84)
        register_bg(f"{ch}_near", near, quality=84)
        register_bg(f"{ch}_ground", gnd, quality=86, extra={"surfaceY": sf, "walkableTopOffset": wpx})
        print(f"       {ch}_ground walkableTopOffset={wpx}px (surfaceY={sf})")

    # Verify transparency for far/near/ground alpha layers
    env_checks = []
    for k in ("ch1_far", "ch1_near", "ch1_ground", "ch2_far", "ch2_near", "ch2_ground", "ch3_far", "ch3_near", "ch3_ground", "ch4_far", "ch4_near", "ch4_ground"):
        p = OUT / "env" / f"{k}.webp"
        im = Image.open(p).convert("RGBA")
        arr = np.array(im)
        top_trans = int(arr[2, 2, 3]) == 0 or int(arr[2, im.width // 2, 3]) == 0
        env_checks.append((k, top_trans))
    print("\nParallax top-alpha check:", env_checks)

    # 13. Build visual contact sheet audit image on neutral slate checkerboard
    print("\n=== Generating Visual Audit Contact Sheet ===")
    cols = 8
    cell_w, cell_h = 180, 150
    rows = math.ceil(len(audit_tiles) / cols)
    sheet_audit = Image.new("RGBA", (cols * cell_w, rows * cell_h), (46, 50, 56, 255))
    ad = ImageDraw.Draw(sheet_audit)
    for idx, (label, spr) in enumerate(audit_tiles):
        r, c = divmod(idx, cols)
        ox, oy = c * cell_w, r * cell_h
        for by in range(0, cell_h - 22, 16):
            for bx in range(0, cell_w, 16):
                col = (64, 68, 74, 255) if ((bx // 16 + by // 16) % 2 == 0) else (88, 92, 98, 255)
                ad.rectangle([(ox + bx, oy + by), (ox + bx + 15, oy + by + 15)], fill=col)
        s = spr.copy()
        s.thumbnail((cell_w - 14, cell_h - 32), Image.Resampling.LANCZOS)
        px = ox + (cell_w - s.width) // 2
        py = oy + (cell_h - 22 - s.height) // 2
        sheet_audit.alpha_composite(s, (px, py))
        ad.rectangle([(ox, oy + cell_h - 22), (ox + cell_w - 1, oy + cell_h - 1)], fill=(26, 28, 32, 255))
        ad.text((ox + 5, oy + cell_h - 17), label[:24], fill=(224, 224, 220, 255))
    sheet_audit.convert("RGB").save(RAW / "_cutout_audit.png")

    # 14. Write single-source-of-truth TypeScript manifest
    ts_lines = [
        "// AUTO-GENERATED by scripts/process_assets.py — do not edit manually.",
        "",
        "export interface AssetEntry {",
        "  readonly url: string;",
        "  readonly w: number;",
        "  readonly h: number;",
        "  readonly pivotX: number;",
        "  readonly pivotY: number;",
        "  readonly bottomAnchorOffset?: number;",
        "  readonly walkableTopOffset?: number;",
        "  readonly boneEndX?: number;",
        "  readonly gripX?: number;",
        "  readonly gripY?: number;",
        "  readonly foregripX?: number;",
        "  readonly foregripY?: number;",
        "  readonly muzzleX?: number;",
        "  readonly muzzleY?: number;",
        "  readonly ejectX?: number;",
        "  readonly ejectY?: number;",
        "  readonly surfaceY?: number;",
        "}",
        "",
        "export const ASSET_MANIFEST = {",
    ]
    for k, v in manifest_assets.items():
        ts_lines.append(f"  {k}: {json.dumps(v)},")
    ts_lines += [
        "} as const satisfies Record<string, AssetEntry>;",
        "",
        "export type AssetKey = keyof typeof ASSET_MANIFEST;",
        "",
        f"export const TOTAL_ASSET_COUNT = {len(manifest_assets)};",
        f"export const TOTAL_ASSET_BYTES = {total_bytes};",
        "",
    ]
    MANIFEST_PATH.write_text("\n".join(ts_lines), encoding="utf-8")

    # Print final summary
    bad = [x for x in audit_results if not x["ok"]]
    print(f"\n=== SUMMARY ===")
    print(f"Cutout sprites verified: {len(audit_results)} ({len(audit_results) - len(bad)} OK, {len(bad)} WARN)")
    for b in bad:
        print("  WARN:", b)
    print(f"Total registered assets: {len(manifest_assets)}")
    print(f"Total public/assets size: {total_bytes / (1024 * 1024):.2f} MB")
    print(f"Audit sheet: {RAW / '_cutout_audit.png'}")
    print(f"Manifest: {MANIFEST_PATH}")

    if any(b["corners"] != [0, 0, 0, 0] and min(b["corners"]) > 0 for b in bad):
        print("ERROR: Some cutouts lack transparent corners!", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
