#!/usr/bin/env python3
"""
ASH SOLDIER (سرباز خاکستر) — Phaser v4.3.0 Asset, Extruded Atlas, Normal Map & 2.5D Road Builder

Generates:
  1. Extruded <= 2048x2048 TexturePacker JSON-Hash atlases (padding >= 2px, 2px edge extrusion)
     containing all modular character parts, split IK arms, weapons, boss sub-parts, props, and VFX textures.
  2. Alpha-dilated OpenGL-layout (green UP) matte Sobel normal maps (*_n.webp) with neutral (128,128,255)
     outside opaque pixels and gentle relief so matte military gear never looks like shiny plastic.
  3. Centered 2.5D highway/road deck ribbons (ch1..ch4_road.webp + ch1..ch4_road_n.webp) built from each
     chapter's real painted ground textures, placing midLaneY (~50% across visible road asphalt) cleanly
     between farShoulder/roadBackAsphalt and nearLaneAsphalt/foregroundCurb.
  4. Foreground curb/barbed-wire stanchion strips (ch1..ch4_fg.webp) and matte gunmetal NineSlice HUD plate.
  5. Single-source-of-truth TypeScript metadata (src/data/atlasManifest.ts).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public" / "assets"
ATLAS_OUT = ASSETS / "atlases"
ENV_OUT = ASSETS / "env"
UI_OUT = ASSETS / "ui"
MANIFEST_TS = ROOT / "src" / "data" / "atlasManifest.ts"

# Virtual world coordinates (must match physicsConfig.ts & RoadRenderer.ts)
ROAD_W = 1280
ROAD_H = 192
ROAD_TOP_Y = 348        # 348 + 192 = 540 (bottom of virtual screen)
FAR_EDGE_Y = 366        # row 18
MID_LANE_Y = 438        # row 90 (~50% across visible asphalt row 18..156!)
NEAR_CURB_Y = 500       # row 152

MAX_PAGE = 2048
PAD = 3
EXTRUDE = 2


def ensure_dirs() -> None:
    ATLAS_OUT.mkdir(parents=True, exist_ok=True)
    ENV_OUT.mkdir(parents=True, exist_ok=True)
    UI_OUT.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Alpha-dilated OpenGL Sobel Normal Map Baker (Matte Military Relief)
# ---------------------------------------------------------------------------
def dilate_rgb_alpha(arr: np.ndarray, iters: int = 5) -> np.ndarray:
    """Propagate edge RGB outward into transparent pixels so Sobel gradients have zero halo bevel."""
    out = arr.astype(np.float32).copy()
    mask = out[:, :, 3] > 20.0
    rgb = out[:, :, :3].copy()
    for _ in range(iters):
        if mask.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            sm = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            w = 1.0 if (dy == 0 or dx == 0) else 0.7
            valid = sm & (~mask)
            acc[valid] += sr[valid] * w
            cnt[valid] += w
        fill = cnt > 0
        rgb[fill] = acc[fill] / cnt[fill, None]
        mask |= fill
    out[:, :, :3] = rgb
    return out


def bake_normal_map(rgba: Image.Image, strength: float = 1.35, opaque_floor: bool = False) -> Image.Image:
    """
    Generate OpenGL tangent-space normal map (R=+X right, G=+Y up, B=+Z out).
    Keeps pixels outside opaque silhouette strictly neutral (128, 128, 255).
    """
    arr = np.array(rgba.convert("RGBA"))
    orig_alpha = arr[:, :, 3]
    if opaque_floor:
        work = arr.astype(np.float32)
        # Wrap horizontally seamlessly for road strips
        lum = 0.299 * work[:, :, 0] + 0.587 * work[:, :, 1] + 0.114 * work[:, :, 2]
        lum = np.array(Image.fromarray(np.clip(lum, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
    else:
        work = dilate_rgb_alpha(arr, iters=6)
        lum = 0.299 * work[:, :, 0] + 0.587 * work[:, :, 1] + 0.114 * work[:, :, 2]
        lum = np.array(Image.fromarray(np.clip(lum, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float32) / 255.0

    # Sobel derivatives (periodic wrap if road strip, clamped edge otherwise)
    def shift(a: np.ndarray, dy: int, dx: int) -> np.ndarray:
        if opaque_floor:
            s = np.roll(a, -dx, axis=1)
            if dy < 0:
                s = np.vstack([np.repeat(s[:1, :], -dy, axis=0), s[:dy, :]])
            elif dy > 0:
                s = np.vstack([s[dy:, :], np.repeat(s[-1:, :], dy, axis=0)])
            return s
        return np.roll(np.roll(a, -dy, axis=0), -dx, axis=1)

    tl = shift(lum, -1, -1)
    tc = shift(lum, -1, 0)
    tr = shift(lum, -1, 1)
    ml = shift(lum, 0, -1)
    mr = shift(lum, 0, 1)
    bl = shift(lum, 1, -1)
    bc = shift(lum, 1, 0)
    br = shift(lum, 1, 1)

    gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)
    gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)

    nx = -gx * strength
    # OpenGL green UP: bright bottom edge slopes downward, so +Y points upward
    ny = gy * strength
    nz = np.ones_like(nx) * 1.15  # matte clamp keeps highlights broad, never plastic!

    inv_len = 1.0 / np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-5)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    rn = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    gn = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    bn = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)

    if not opaque_floor:
        outside = orig_alpha < 12
        rn[outside] = 128
        gn[outside] = 128
        bn[outside] = 255

    rgb_n = np.stack([rn, gn, bn], axis=-1)
    return Image.fromarray(rgb_n, mode="RGB")


def extrude_sprite(img: Image.Image, ext: int = EXTRUDE) -> Image.Image:
    """Create padded image with `ext` px edge extrusion around transparent or opaque sprite."""
    arr = np.array(img.convert("RGBA"))
    h, w, _ = arr.shape
    out = np.zeros((h + ext * 2, w + ext * 2, 4), dtype=np.uint8)
    out[ext:ext + h, ext:ext + w] = arr
    # Top/bottom borders
    out[:ext, ext:ext + w] = arr[:1, :]
    out[ext + h:, ext:ext + w] = arr[-1:, :]
    # Left/right borders including corners
    out[:, :ext] = out[:, ext:ext + 1]
    out[:, ext + w:] = out[:, ext + w - 1:ext + w]
    return Image.fromarray(out, mode="RGBA")


# ---------------------------------------------------------------------------
# Procedural Soft VFX Textures (GPU-batched in Atlas)
# ---------------------------------------------------------------------------
def make_fx_textures() -> Dict[str, Image.Image]:
    fx: Dict[str, Image.Image] = {}

    # 1. Soft radial glow/flash
    size = 128
    yy, xx = np.mgrid[0:size, 0:size]
    r = np.sqrt(((xx - 63.5) / 63.5) ** 2 + ((yy - 63.5) / 63.5) ** 2)
    a = np.clip(1.0 - r, 0.0, 1.0) ** 2.2
    rgb = np.full((size, size, 3), 255, dtype=np.uint8)
    fx["fx_glow_soft"] = Image.fromarray(np.dstack([rgb, (a * 255).astype(np.uint8)]), mode="RGBA")

    # 2. Elliptical AO contact shadow (baked neutral dark grey-black, multiplied un-lit!)
    sw, sh = 128, 48
    yy, xx = np.mgrid[0:sh, 0:sw]
    er = np.sqrt(((xx - sw * 0.5) / (sw * 0.48)) ** 2 + ((yy - sh * 0.5) / (sh * 0.46)) ** 2)
    ea = np.clip(1.0 - er, 0.0, 1.0) ** 1.45
    s_rgb = np.zeros((sh, sw, 3), dtype=np.uint8)
    fx["fx_shadow_ao"] = Image.fromarray(np.dstack([s_rgb, (ea * 215).astype(np.uint8)]), mode="RGBA")

    # 3. Organic billowy smoke puff (grayscale for tinting)
    rng = np.random.default_rng(42)
    ps = 128
    canvas = Image.new("RGBA", (ps, ps), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    for _ in range(18):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0, 26)
        cx = ps * 0.5 + math.cos(ang) * rad
        cy = ps * 0.5 + math.sin(ang) * rad
        br = rng.uniform(18, 36)
        v = int(rng.uniform(175, 240))
        al = int(rng.uniform(45, 110))
        draw.ellipse([cx - br, cy - br, cx + br, cy + br], fill=(v, v, v, al))
    canvas = canvas.filter(ImageFilter.GaussianBlur(7.5))
    arr = np.array(canvas)
    yy, xx = np.mgrid[0:ps, 0:ps]
    mask = np.clip((1.0 - np.sqrt(((xx - 63.5) / 60.0) ** 2 + ((yy - 63.5) / 60.0) ** 2)) * 1.4, 0.0, 1.0)
    arr[:, :, 3] = np.clip(arr[:, :, 3].astype(np.float32) * mask, 0, 255).astype(np.uint8)
    fx["fx_smoke_puff"] = Image.fromarray(arr, mode="RGBA")

    # 4. Crisp velocity-stretched spark / tracer streak
    tw, th = 96, 16
    yy, xx = np.mgrid[0:th, 0:tw]
    dx = np.clip(1.0 - np.abs(xx - tw * 0.62) / (tw * 0.55), 0.0, 1.0)
    tail = np.where(xx < tw * 0.62, np.clip(xx / (tw * 0.62), 0.0, 1.0) ** 1.7, np.clip((tw - xx) / (tw * 0.38), 0.0, 1.0))
    dy = np.clip(1.0 - np.abs(yy - th * 0.5) / (th * 0.45), 0.0, 1.0) ** 1.8
    ta = np.clip(tail * dy * (0.4 + 0.6 * dx), 0.0, 1.0)
    fx["fx_tracer"] = Image.fromarray(np.dstack([np.full((th, tw, 3), 255, np.uint8), (ta * 255).astype(np.uint8)]), mode="RGBA")

    # 5. Muzzle flash starburst
    mw, mh = 112, 72
    m_img = Image.new("RGBA", (mw, mh), (0, 0, 0, 0))
    md = ImageDraw.Draw(m_img)
    md.polygon([(4, 36), (48, 22), (108, 36), (48, 50)], fill=(255, 220, 145, 255))
    md.polygon([(6, 36), (34, 8), (58, 30), (34, 64)], fill=(255, 175, 92, 220))
    md.ellipse([8, 24, 52, 48], fill=(255, 248, 225, 255))
    m_img = m_img.filter(ImageFilter.GaussianBlur(1.4))
    fx["fx_muzzle_flash"] = m_img

    # 6. Perspective-squashed blast crater decal (elliptical!)
    cw, ch = 128, 52
    c_img = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    cd = ImageDraw.Draw(c_img)
    cd.ellipse([4, 4, cw - 4, ch - 4], fill=(16, 14, 12, 195))
    cd.ellipse([18, 9, cw - 18, ch - 9], fill=(8, 7, 6, 225))
    for _ in range(18):
        ang = rng.uniform(0, math.tau)
        rx = rng.uniform(28, 56)
        ry = rng.uniform(10, 22)
        x2 = cw * 0.5 + math.cos(ang) * rx
        y2 = ch * 0.5 + math.sin(ang) * ry
        cd.line([(cw * 0.5, ch * 0.5), (x2, y2)], fill=(28, 24, 20, 165), width=2)
    c_img = c_img.filter(ImageFilter.GaussianBlur(1.6))
    fx["fx_crater_decal"] = c_img

    # 7. Scorch / oil stain decal
    sc_img = Image.new("RGBA", (112, 42), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sc_img)
    sd.ellipse([8, 6, 104, 36], fill=(18, 16, 14, 145))
    sd.ellipse([24, 11, 88, 31], fill=(10, 9, 8, 175))
    fx["fx_scorch_decal"] = sc_img.filter(ImageFilter.GaussianBlur(3.2))

    # 8. Perspective-squashed shockwave ring
    rw, rh = 128, 56
    r_img = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
    rd = ImageDraw.Draw(r_img)
    rd.ellipse([5, 5, rw - 5, rh - 5], outline=(255, 225, 175, 235), width=5)
    fx["fx_shock_ring"] = r_img.filter(ImageFilter.GaussianBlur(1.2))

    # 9. Brass shell casing & shrapnel shard
    sh_img = Image.new("RGBA", (16, 8), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh_img)
    sd.rectangle([1, 2, 13, 6], fill=(214, 174, 82, 255))
    sd.rectangle([12, 2, 15, 6], fill=(156, 122, 54, 255))
    fx["fx_shell"] = sh_img

    shard = Image.new("RGBA", (18, 12), (0, 0, 0, 0))
    shd = ImageDraw.Draw(shard)
    shd.polygon([(2, 6), (8, 1), (16, 4), (13, 10), (5, 9)], fill=(120, 114, 108, 255), outline=(42, 40, 38, 255))
    fx["fx_shrapnel"] = shard

    # 10. Solid white 4x4 helper pixel (for untextured/SDF tints)
    fx["fx_white"] = Image.new("RGBA", (8, 8), (255, 255, 255, 255))

    return fx


# ---------------------------------------------------------------------------
# Shelf Packer (<= 2048x2048 extruded pages)
# ---------------------------------------------------------------------------
def pack_atlas(items: List[Tuple[str, Image.Image]], max_size: int = MAX_PAGE) -> Tuple[Image.Image, Image.Image, Dict[str, dict]]:
    """Deterministic shelf packing with EXTRUDE px border replication and PAD px gutter."""
    # Sort tallest first for tight packing
    items_sorted = sorted(items, key=lambda kv: kv[1].height, reverse=True)
    x, y, shelf_h = PAD, PAD, 0
    placements = []
    for name, img in items_sorted:
        ext = extrude_sprite(img, EXTRUDE)
        fw, fh = ext.size
        if x + fw + PAD > max_size:
            x = PAD
            y += shelf_h + PAD
            shelf_h = 0
        if y + fh + PAD > max_size:
            raise RuntimeError(f"Atlas overflow at {name} ({fw}x{fh}) y={y} > {max_size}")
        placements.append((name, img, ext, x, y))
        x += fw + PAD
        shelf_h = max(shelf_h, fh)

    used_h = y + shelf_h + PAD
    # Round up to next clean multiple of 16 (<= 2048)
    atlas_h = min(max_size, int(math.ceil(used_h / 16.0) * 16))
    atlas_w = max_size

    diff_page = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    norm_page = Image.new("RGB", (atlas_w, atlas_h), (128, 128, 255))
    frames: Dict[str, dict] = {}

    for name, orig_img, ext_img, px, py in placements:
        ow, oh = orig_img.size
        diff_page.paste(ext_img, (px, py))
        # Bake normal map on un-extruded sprite then copy inner region so borders stay neutral!
        is_fx = name.startswith("fx_")
        if is_fx:
            # VFX sprites use neutral normals (128,128,255) — unlit additive/alpha
            pass
        else:
            strength = 1.65 if name.startswith("boss") or name.startswith("platform") or name.startswith("prop_pillar") else 1.25
            n_tile = bake_normal_map(orig_img, strength=strength, opaque_floor=False)
            norm_page.paste(n_tile, (px + EXTRUDE, py + EXTRUDE))

        frames[name] = {
            "frame": {"x": px + EXTRUDE, "y": py + EXTRUDE, "w": ow, "h": oh},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": ow, "h": oh},
            "sourceSize": {"w": ow, "h": oh},
        }

    return diff_page, norm_page, frames


# ---------------------------------------------------------------------------
# Centered 2.5D Highway / Road Deck Synthesizer (From Real Painted Ground Art!)
# ---------------------------------------------------------------------------
def build_seamless_tile(arr: np.ndarray, target_w: int, target_h: int) -> np.ndarray:
    """Resize/crop a texture band seamlessly horizontally via cosine crossfade."""
    im = Image.fromarray(arr).resize((target_w, target_h), Image.Resampling.LANCZOS)
    a = np.array(im, dtype=np.float32)
    blend = max(48, target_w // 10)
    out = a.copy()
    t = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, blend, dtype=np.float32))
    # Cross-blend right edge into left edge
    left = a[:, :blend]
    right = a[:, target_w - blend:]
    mixed = right * (1.0 - t[None, :, None]) + left * t[None, :, None]
    out[:, :blend] = mixed
    return np.clip(out, 0, 255).astype(np.uint8)


def add_grain(arr: np.ndarray, seed: int, sigma: float = 4.5) -> np.ndarray:
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, sigma, arr.shape[:2]).astype(np.float32)
    out = arr.astype(np.float32)
    for c in range(3):
        out[:, :, c] = np.clip(out[:, :, c] + noise, 0, 255)
    return out.astype(np.uint8)


def build_chapter_road(ch: str) -> Tuple[Image.Image, Image.Image, Image.Image]:
    """
    Create a true 2.5D 1280x192 centered road deck ribbon from each chapter's REAL painted ground art:
      - rows   0..18  (y=348..366): transparent sky + weathered far Jersey barrier / curb rail
      - rows  18..88  (y=366..436): far traffic lane asphalt, faded tire ruts, dashed lane divider
      - row   90      (y=438):      MID_LANE_Y active combat plane (~50% road depth!)
      - rows  88..150 (y=436..498): near traffic lane asphalt, loose gravel, oil sheen
      - rows 150..162 (y=498..510): painted near curb edge lip
      - rows 162..192 (y=510..540): thick structural deck / rebar / basalt underside
    Returns (road_rgba, road_normal_rgb, fg_stanchions_rgba)
    """
    src = Image.open(ENV_OUT / f"{ch}_ground.webp").convert("RGBA")
    sw, sh = src.size
    sa = np.array(src)

    # Extract authentic asphalt/top surface patch & authentic curb/underside patch per chapter
    if ch == "ch1":
        # ch1_ground: rich painted sandy asphalt road rows 22..68 (zero curb edge inside surface!)
        surf_patch = sa[22:68, :, :3]
        curb_patch = sa[74:94, :, :3]
        side_patch = sa[96:310, :, :3]
        stripe_col = (182, 152, 92, 96)    # dusty desert amber-cream
        shoulder_col = (78, 66, 52)
        tint_mult = (0.98, 0.94, 0.88)
        seed = 101
        tile_vertical = False
    elif ch == "ch2":
        # ch2_ground: dark scorched asphalt rows 2..20 (exclude bright concrete curb starting ~22!)
        surf_patch = sa[2:19, :, :3]
        curb_patch = sa[22:42, :, :3]
        side_patch = sa[52:290, :, :3]
        stripe_col = (168, 170, 166, 86)   # faded highway white
        shoulder_col = (58, 62, 66)
        tint_mult = (0.90, 0.94, 1.00)
        seed = 202
        tile_vertical = True
    elif ch == "ch3":
        # ch3_ground: dark oil-stained tarmac rows 2..24
        surf_patch = sa[2:24, :, :3]
        curb_patch = sa[28:50, :, :3]
        side_patch = sa[62:290, :, :3]
        stripe_col = (188, 134, 52, 92)    # weathered industrial hazard amber
        shoulder_col = (52, 48, 44)
        tint_mult = (0.96, 0.90, 0.86)
        seed = 303
        tile_vertical = True
    else:
        # ch4_ground: riveted dark basalt-concrete armored deck rows 4..50
        surf_patch = sa[4:50, :, :3]
        curb_patch = sa[52:74, :, :3]
        side_patch = sa[82:290, :, :3]
        stripe_col = (148, 62, 48, 86)     # dim crimson tactical guide stripe
        shoulder_col = (38, 40, 46)
        tint_mult = (0.88, 0.90, 0.96)
        seed = 404
        tile_vertical = False

    # Build continuous road surface ribbon (rows 18..152 -> height 134px) WITHOUT mirror seams
    if tile_vertical:
        # Scale up smoothly with subtle offset horizontal crops stacked seamlessly
        strips = []
        sh_src = surf_patch.shape[0]
        sw_src = surf_patch.shape[1]
        for idx, roll_x in enumerate([0, sw_src // 3, (sw_src * 2) // 3, sw_src // 2]):
            rolled = np.roll(surf_patch, roll_x, axis=1)
            strips.append(rolled if idx % 2 == 0 else rolled[:, ::-1])
        stacked = np.vstack(strips)
        road_surf = build_seamless_tile(stacked, ROAD_W, 134)
    else:
        road_surf = build_seamless_tile(surf_patch, ROAD_W, 134)

    # Subtle perspective depth grading (slightly hazier/darker far edge, slightly brighter foreground)
    yy = np.linspace(0.0, 1.0, 134, dtype=np.float32)[:, None, None]
    persp_gain = 0.78 + 0.28 * (yy ** 0.82)
    rf = road_surf.astype(np.float32) * persp_gain
    rf[:, :, 0] *= tint_mult[0]
    rf[:, :, 1] *= tint_mult[1]
    rf[:, :, 2] *= tint_mult[2]
    # Worn tire track ruts framing the central combat lane (y~0.32 and y~0.68 of asphalt)
    rut = (
        np.exp(-((yy[:, :, 0] - 0.30) / 0.09) ** 2) * 0.20
        + np.exp(-((yy[:, :, 0] - 0.72) / 0.10) ** 2) * 0.18
    )
    rf *= (1.0 - rut[:, :, None])
    # Very slight warm dusty highlight along midLane center (0.50..0.56) for actor readability
    mid_band = np.exp(-((yy[:, :, 0] - 0.54) / 0.16) ** 2) * 0.08
    rf *= (1.0 + mid_band[:, :, None])
    road_surf = np.clip(rf, 0, 255).astype(np.uint8)
    road_surf = add_grain(road_surf, seed, sigma=4.8)

    # Assemble 1280x192 RGBA canvas; composite ALL translucent details via alpha_composite!
    out = Image.new("RGBA", (ROAD_W, ROAD_H), (0, 0, 0, 0))
    road_img = Image.fromarray(road_surf, mode="RGB").convert("RGBA")
    out.paste(road_img, (0, 18))

    overlay = Image.new("RGBA", (ROAD_W, ROAD_H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(overlay, "RGBA")
    rng = np.random.default_rng(seed + 17)

    # Far shoulder base & Jersey barrier / guardrails (rows 4..21)
    sh_r, sh_g, sh_b = shoulder_col
    dr.rectangle([0, 14, ROAD_W, 20], fill=(max(0, sh_r - 12), max(0, sh_g - 12), max(0, sh_b - 10), 255))
    dr.rectangle([0, 19, ROAD_W, 21], fill=(16, 16, 14, 185))
    seg_w = 160 if ch in ("ch1", "ch2") else 213
    for sx in range(0, ROAD_W, seg_w):
        if ch in ("ch1", "ch2"):
            if (sx // seg_w) % 4 == 2:
                dr.rectangle([sx + 8, 9, sx + seg_w - 18, 13], fill=(54, 56, 58, 255))
                dr.rectangle([sx + 20, 5, sx + 28, 18], fill=(38, 38, 36, 255))
                dr.rectangle([sx + seg_w - 42, 5, sx + seg_w - 34, 18], fill=(38, 38, 36, 255))
            else:
                dr.polygon(
                    [(sx + 6, 18), (sx + 10, 7), (sx + seg_w - 14, 7), (sx + seg_w - 10, 18)],
                    fill=(sh_r + 12, sh_g + 10, sh_b + 8, 255),
                    outline=(24, 24, 22, 240),
                )
                dr.line([(sx + 12, 9), (sx + seg_w - 16, 9)], fill=(min(255, sh_r + 36), min(255, sh_g + 32), min(255, sh_b + 28), 210), width=1)
        elif ch == "ch3":
            dr.rectangle([sx + 6, 6, sx + seg_w - 6, 11], fill=(66, 64, 60, 255), outline=(22, 22, 20, 240))
            dr.rectangle([sx + 12, 11, sx + 22, 19], fill=(40, 38, 36, 255))
            dr.rectangle([sx + seg_w - 28, 11, sx + seg_w - 18, 19], fill=(40, 38, 36, 255))
            dr.rectangle([sx + 24, 14, sx + 56, 18], fill=(154, 108, 38, 210))
        else:
            dr.polygon([(sx + 10, 18), (sx + 16, 4), (sx + 58, 4), (sx + 66, 18)], fill=(44, 48, 54, 255), outline=(16, 18, 22, 255))
            dr.line([(sx + 20, 6), (sx + 56, 6)], fill=(86, 92, 100, 195), width=1)
            dr.rectangle([sx + 78, 11, sx + seg_w - 14, 18], fill=(34, 36, 40, 255))
            dr.rectangle([sx + 84, 12, sx + 102, 14], fill=(156, 54, 42, 205))

    # Faded dashed center stripe RUNNING BEHIND feet (~row 68..73)
    sr, sg, sb, sa_c = stripe_col
    dash_y = 67
    for dx in range(20, ROAD_W, 124):
        alpha_mod = int(sa_c * rng.uniform(0.55, 0.95))
        dr.polygon(
            [(dx, dash_y), (dx + 68, dash_y), (dx + 63, dash_y + 5), (dx - 3, dash_y + 5)],
            fill=(sr, sg, sb, alpha_mod),
        )
        # Weathered scuff breaks
        for _ in range(3):
            bx = dx + int(rng.uniform(4, 58))
            dr.rectangle([bx, dash_y, bx + int(rng.uniform(3, 8)), dash_y + 5], fill=(sh_r, sh_g, sh_b, 85))

    # Subtle outer lane boundary stripes (far row 29, near row 139)
    dr.line([(0, 29), (ROAD_W, 29)], fill=(sr, sg, sb, 42), width=2)
    dr.line([(0, 139), (ROAD_W, 139)], fill=(sr, sg, sb, 66), width=3)

    # Subtle perspective-angled transverse expansion joints & drainage grates
    for jx in range(0, ROAD_W, 320):
        dr.line([(jx + 14, 21), (jx, 150)], fill=(10, 10, 10, 95), width=2)
        dr.line([(jx + 16, 21), (jx + 2, 150)], fill=(165, 160, 152, 28), width=1)
        gx = jx + 92
        dr.rectangle([gx, 21, gx + 42, 27], fill=(16, 17, 18, 220), outline=(52, 52, 50, 190))
        for sl in range(gx + 6, gx + 38, 6):
            dr.line([(sl, 21), (sl, 27)], fill=(42, 44, 46, 200), width=1)

    # Organic dark weathered cracks & soft soot/oil puddles (composited cleanly, NEVER punching holes!)
    for _ in range(26):
        cx = int(rng.uniform(10, ROAD_W - 10))
        cy = int(rng.uniform(26, 144))
        pts = [(cx, cy)]
        for _ in range(4):
            cx += int(rng.uniform(-22, 22))
            cy += int(rng.uniform(-8, 8))
            pts.append((cx, max(22, min(148, cy))))
        dr.line(pts, fill=(14, 13, 12, int(rng.uniform(55, 105))), width=1)

    # Soft blurred oil stains layer
    stain_layer = Image.new("RGBA", (ROAD_W, ROAD_H), (0, 0, 0, 0))
    std = ImageDraw.Draw(stain_layer, "RGBA")
    for _ in range(8):
        ox = int(rng.uniform(40, ROAD_W - 140))
        oy = int(rng.uniform(38, 126))
        ow = int(rng.uniform(56, 128))
        oh = int(rng.uniform(12, 22))
        std.ellipse([ox, oy, ox + ow, oy + oh], fill=(10, 9, 8, int(rng.uniform(45, 78))))
    stain_layer = stain_layer.filter(ImageFilter.GaussianBlur(5.0))
    out = Image.alpha_composite(out, stain_layer)
    out = Image.alpha_composite(out, overlay)

    # Scattered subtle gravel chips (drawn opaque onto fresh overlay)
    grit_layer = Image.new("RGBA", (ROAD_W, ROAD_H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grit_layer, "RGBA")
    for _ in range(110):
        px = int(rng.uniform(0, ROAD_W))
        py = int(rng.uniform(23, 147))
        sz = 1 if py < 75 else 2
        gv = int(rng.uniform(32, 92))
        gd.rectangle([px, py, px + sz, py + sz], fill=(gv + 6, gv + 2, gv - 4, int(rng.uniform(95, 155))))
    out = Image.alpha_composite(out, grit_layer)

    # Near curb lip (rows 150..162) & heavy deck underside (rows 160..192)
    curb_arr = build_seamless_tile(curb_patch, ROAD_W, 14)
    side_arr = build_seamless_tile(side_patch, ROAD_W, 32)
    side_arr = np.clip(side_arr.astype(np.float32) * 0.72, 0, 255).astype(np.uint8)
    out.paste(Image.fromarray(curb_arr, mode="RGB").convert("RGBA"), (0, 150))
    out.paste(Image.fromarray(side_arr, mode="RGB").convert("RGBA"), (0, 160))

    lip = Image.new("RGBA", (ROAD_W, ROAD_H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lip, "RGBA")
    ld.line([(0, 150), (ROAD_W, 150)], fill=(185, 178, 165, 58), width=1)
    ld.line([(0, 161), (ROAD_W, 161)], fill=(6, 6, 6, 210), width=3)
    out = Image.alpha_composite(out, lip)

    # Bake road normal map (gentle matte relief, openGL green UP, seamless wrap)
    road_norm = bake_normal_map(out, strength=1.55, opaque_floor=True)
    # Neutralize sky above barrier
    na = np.array(road_norm)
    oa = np.array(out)
    na[oa[:, :, 3] < 20] = (128, 128, 255)
    road_norm = Image.fromarray(na, mode="RGB")

    # Build fast-scrolling foreground curb stanchions / low barbed-wire strip (1280 x 56)
    fg = Image.new("RGBA", (ROAD_W, 56), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fg, "RGBA")
    post_xs = [110, 440, 790, 1120]
    for i, px in enumerate(post_xs):
        # Matte silhouette foreground steel stanchion + angled barbed-wire edge
        fd.polygon([(px - 5, 56), (px - 3, 18), (px + 4, 18), (px + 6, 56)], fill=(12, 13, 15, 225))
        fd.line([(px + 3, 18), (px + 4, 56)], fill=(58, 56, 52, 140), width=1)
        if i % 2 == 0:
            # Low concrete chip mound / hazard marker
            fd.polygon([(px - 36, 56), (px - 22, 39), (px + 26, 42), (px + 42, 56)], fill=(14, 14, 15, 210))
    # Subtle low tension cable between posts (never higher than y=34 so it NEVER blocks player!)
    for i in range(len(post_xs)):
        x0 = post_xs[i]
        x1 = post_xs[(i + 1) % len(post_xs)]
        if x1 < x0:
            x1 += ROAD_W
        for k in range(2):
            pts = []
            for s in range(0, 13):
                t = s / 12.0
                xx = (x0 + (x1 - x0) * t) % ROAD_W
                if len(pts) and abs(xx - pts[-1][0]) > 400:
                    fd.line(pts, fill=(18, 19, 21, 165), width=2 if k == 0 else 1)
                    pts = []
                sag = math.sin(t * math.pi) * (10 + k * 5)
                pts.append((xx, 34 + k * 10 + sag))
            if len(pts) > 1:
                fd.line(pts, fill=(18, 19, 21, 165), width=2 if k == 0 else 1)
    fg = fg.filter(ImageFilter.GaussianBlur(0.6))

    return out, road_norm, fg


# ---------------------------------------------------------------------------
# Matte Gunmetal NineSlice Tactical Panel Texture (for WorldHudScene)
# ---------------------------------------------------------------------------
def build_nineslice_panel() -> Image.Image:
    s = 64
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    # Chamfered outer border
    cham = 6
    poly = [
        (cham, 1), (s - cham - 1, 1),
        (s - 2, cham), (s - 2, s - cham - 1),
        (s - cham - 1, s - 2), (cham, s - 2),
        (1, s - cham - 1), (1, cham),
    ]
    d.polygon(poly, fill=(18, 21, 24, 222), outline=(145, 138, 124, 155))
    inner = [
        (cham + 2, 4), (s - cham - 3, 4),
        (s - 5, cham + 2), (s - 5, s - cham - 3),
        (s - cham - 3, s - 5), (cham + 2, s - 5),
        (4, s - cham - 3), (4, cham + 2),
    ]
    d.polygon(inner, outline=(217, 130, 43, 68))
    # Tiny brushed gunmetal grain + 4 corner rivets
    for ry in (10, s - 11):
        for rx in (10, s - 11):
            d.ellipse([rx - 1, ry - 1, rx + 1, ry + 1], fill=(118, 120, 122, 165))
    return im


def main() -> None:
    ensure_dirs()
    print("=== ASH SOLDIER Phaser v4.3.0 Asset, Atlas & 2.5D Road Builder ===")

    # 1. Load existing verified cutout assets from public/assets/{chars,weapons,bosses,props}
    items: List[Tuple[str, Image.Image]] = []
    skip_prefixes = ("ch1_", "ch2_", "ch3_", "ch4_", "title_", "portrait_")
    for folder in ("chars", "weapons", "bosses", "props"):
        for p in sorted((ASSETS / folder).glob("*.webp")):
            key = p.stem
            if key.startswith(skip_prefixes):
                continue
            im = Image.open(p).convert("RGBA")
            items.append((key, im))

    # Add procedural GPU-batched VFX textures
    for k, im in make_fx_textures().items():
        items.append((k, im))

    print(f"Packing {len(items)} sprites into extruded <= {MAX_PAGE}x{MAX_PAGE} atlas + matte normal map...")
    diff_page, norm_page, frames = pack_atlas(items, max_size=MAX_PAGE)

    atlas_diff_path = ATLAS_OUT / "game_atlas.webp"
    atlas_norm_path = ATLAS_OUT / "game_atlas_n.webp"
    atlas_json_path = ATLAS_OUT / "game_atlas.json"

    diff_page.save(atlas_diff_path, format="WEBP", quality=90, method=4, alpha_quality=100)
    norm_page.save(atlas_norm_path, format="WEBP", quality=86, method=4)

    atlas_doc = {
        "frames": frames,
        "meta": {
            "app": "ash-soldier-asset-builder",
            "version": "4.3",
            "image": "game_atlas.webp",
            "normalMap": "game_atlas_n.webp",
            "format": "RGBA8888",
            "size": {"w": diff_page.width, "h": diff_page.height},
            "scale": "1",
        },
    }
    atlas_json_path.write_text(json.dumps(atlas_doc, indent=None, separators=(",", ":")), encoding="utf-8")
    print(f"  Atlas diffuse: {diff_page.width}x{diff_page.height} ({atlas_diff_path.stat().st_size / 1024:.1f} KB)")
    print(f"  Atlas normal : {norm_page.width}x{norm_page.height} ({atlas_norm_path.stat().st_size / 1024:.1f} KB)")
    print(f"  Atlas JSON   : {len(frames)} frames ({atlas_json_path.stat().st_size / 1024:.1f} KB)")

    # Verify zero bleed: check corners of packed page are empty/neutral
    na = np.array(norm_page)
    assert tuple(na[0, 0]) == (128, 128, 255), f"Normal map corner not neutral: {na[0, 0]}"

    # 2. Build centered 2.5D chapter road ribbons + road normal maps + foreground stanchions
    road_stats = {}
    for ch in ("ch1", "ch2", "ch3", "ch4"):
        road_rgba, road_norm, fg_rgba = build_chapter_road(ch)
        rp = ENV_OUT / f"{ch}_road.webp"
        rnp = ENV_OUT / f"{ch}_road_n.webp"
        fgp = ENV_OUT / f"{ch}_fg.webp"
        road_rgba.save(rp, format="WEBP", quality=88, method=4)
        road_norm.save(rnp, format="WEBP", quality=82, method=4)
        fg_rgba.save(fgp, format="WEBP", quality=86, method=4)
        road_stats[ch] = {
            "road": f"./assets/env/{ch}_road.webp",
            "roadNormal": f"./assets/env/{ch}_road_n.webp",
            "fg": f"./assets/env/{ch}_fg.webp",
            "w": road_rgba.width,
            "h": road_rgba.height,
        }
        print(f"  {ch}_road: {road_rgba.width}x{road_rgba.height} ({rp.stat().st_size / 1024:.1f} KB) | norm {rnp.stat().st_size / 1024:.1f} KB | fg {fgp.stat().st_size / 1024:.1f} KB")

    # 3. Build matte gunmetal NineSlice HUD plate
    ns = build_nineslice_panel()
    ns_path = UI_OUT / "ui_panel_9slice.webp"
    ns.save(ns_path, format="WEBP", quality=92, method=4)
    print(f"  ui_panel_9slice: {ns.size} ({ns_path.stat().st_size / 1024:.1f} KB)")

    # 4. Emit calibrated per-weapon rig JSON metadata + road metrics
    weapon_rigs = {
        "weapon_rifle": {
            "shoulderAnchor": {"x": 0.14, "y": 0.44},
            "rearGrip": {"x": 0.35, "y": 0.62},
            "foreGrip": {"x": 0.64, "y": 0.40},
            "muzzleTip": {"x": 0.99, "y": 0.32},
            "ejectionPort": {"x": 0.44, "y": 0.28},
            "magWell": {"x": 0.50, "y": 0.72},
            "recoilVector": {"x": -7.5, "y": -0.052},
            "muzzleHeightClamp": 10.0,
        },
        "weapon_shotgun": {
            "shoulderAnchor": {"x": 0.12, "y": 0.46},
            "rearGrip": {"x": 0.31, "y": 0.68},
            "foreGrip": {"x": 0.69, "y": 0.52},
            "muzzleTip": {"x": 0.99, "y": 0.27},
            "ejectionPort": {"x": 0.44, "y": 0.23},
            "magWell": {"x": 0.48, "y": 0.62},
            "recoilVector": {"x": -14.5, "y": -0.13},
            "muzzleHeightClamp": 10.0,
        },
        "weapon_hmg": {
            "shoulderAnchor": {"x": 0.10, "y": 0.45},
            "rearGrip": {"x": 0.25, "y": 0.58},
            "foreGrip": {"x": 0.62, "y": 0.42},
            "muzzleTip": {"x": 0.99, "y": 0.29},
            "ejectionPort": {"x": 0.44, "y": 0.25},
            "magWell": {"x": 0.46, "y": 0.78},
            "recoilVector": {"x": -9.8, "y": -0.072},
            "muzzleHeightClamp": 11.0,
        },
        "weapon_rpg": {
            "shoulderAnchor": {"x": 0.34, "y": 0.56},
            "rearGrip": {"x": 0.30, "y": 0.68},
            "foreGrip": {"x": 0.56, "y": 0.66},
            "muzzleTip": {"x": 0.99, "y": 0.30},
            "ejectionPort": {"x": 0.04, "y": 0.32},
            "magWell": {"x": 0.92, "y": 0.30},
            "recoilVector": {"x": -18.5, "y": -0.14},
            "muzzleHeightClamp": 14.0,
        },
        "weapon_enemy_ak": {
            "shoulderAnchor": {"x": 0.14, "y": 0.44},
            "rearGrip": {"x": 0.32, "y": 0.64},
            "foreGrip": {"x": 0.61, "y": 0.38},
            "muzzleTip": {"x": 0.99, "y": 0.18},
            "ejectionPort": {"x": 0.44, "y": 0.18},
            "magWell": {"x": 0.50, "y": 0.74},
            "recoilVector": {"x": -5.5, "y": -0.04},
            "muzzleHeightClamp": 10.0,
        },
        "weapon_enemy_minigun": {
            "shoulderAnchor": {"x": 0.08, "y": 0.48},
            "rearGrip": {"x": 0.16, "y": 0.56},
            "foreGrip": {"x": 0.46, "y": 0.28},
            "muzzleTip": {"x": 0.99, "y": 0.35},
            "ejectionPort": {"x": 0.42, "y": 0.32},
            "magWell": {"x": 0.34, "y": 0.78},
            "recoilVector": {"x": -4.2, "y": -0.025},
            "muzzleHeightClamp": 12.0,
        },
    }

    ts_code = f"""// AUTO-GENERATED by scripts/build_phaser_assets.py — do not edit manually.

export interface NormalizedAnchor {{
  readonly x: number;
  readonly y: number;
}}

export interface WeaponRigConfig {{
  readonly shoulderAnchor: NormalizedAnchor;
  readonly rearGrip: NormalizedAnchor;
  readonly foreGrip: NormalizedAnchor;
  readonly muzzleTip: NormalizedAnchor;
  readonly ejectionPort: NormalizedAnchor;
  readonly magWell: NormalizedAnchor;
  readonly recoilVector: NormalizedAnchor;
  readonly muzzleHeightClamp: number;
}}

export const ATLAS_META = {{
  key: 'game_atlas',
  diffuseUrl: './assets/atlases/game_atlas.webp',
  normalUrl: './assets/atlases/game_atlas_n.webp',
  jsonUrl: './assets/atlases/game_atlas.json',
  width: {diff_page.width},
  height: {diff_page.height},
  frameCount: {len(frames)},
  nineSliceUrl: './assets/ui/ui_panel_9slice.webp',
}} as const;

export const ROAD_METRICS = {{
  roadWidth: {ROAD_W},
  roadHeight: {ROAD_H},
  roadTopY: {ROAD_TOP_Y},
  farEdgeY: {FAR_EDGE_Y},
  midLaneY: {MID_LANE_Y},
  nearCurbY: {NEAR_CURB_Y},
}} as const;

export const CHAPTER_ROADS = {json.dumps(road_stats, indent=2)} as const;

export const WEAPON_RIG_CONFIGS: Record<string, WeaponRigConfig> = {json.dumps(weapon_rigs, indent=2)};
"""
    MANIFEST_TS.write_text(ts_code, encoding="utf-8")
    print(f"  Emitted {MANIFEST_TS}")
    print("DONE!")


if __name__ == "__main__":
    main()
