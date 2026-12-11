#!/usr/bin/env python3
"""Render the crop-safe Hermes Marketplace catalog banner (1200x600).

All foreground typography and UI artwork stay strictly inside the shared safe
band (left=60, top=130, right=1140, bottom=470) so the banner renders without
clipping on both the 2:1 browse card (360x180) and the height-capped wide
detail-page hero (1134x359, centered object-fit: cover).
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "docs" / "screenshots" / "catalog-banner-1200x600.png"

W, H, S = 1200, 600, 2

FONT_PATHS = {
    "bold": "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "regular": "/System/Library/Fonts/Supplemental/Arial.ttf",
    "mono": "/System/Library/Fonts/Menlo.ttc",
}


def _font(kind: str, size: float) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_PATHS[kind], round(size * S))


def _s(val: float) -> int:
    return round(val * S)


def _box(x0: float, y0: float, x1: float, y1: float) -> tuple[int, int, int, int]:
    return (_s(x0), _s(y0), _s(x1), _s(y1))


def render_banner() -> Image.Image:
    base = Image.new("RGBA", (W * S, H * S), (12, 13, 20, 255))

    # Subtle ambient glows kept below luminance 45 so background never trips
    # foreground safe-band bounds checks.
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((540, 20, 1100, 520), fill=(48, 58, 160, 48))
    gd.ellipse((-40, 280, 440, 640), fill=(12, 96, 86, 42))
    glow = glow.filter(ImageFilter.GaussianBlur(64)).resize((W * S, H * S), Image.Resampling.BICUBIC)
    base = Image.alpha_composite(base, glow)

    # Subtle 40px architectural grid
    grid = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    grd = ImageDraw.Draw(grid)
    for x in range(0, W, 40):
        grd.line([(_s(x), 0), (_s(x), H * S)], fill=(255, 255, 255, 9), width=max(1, S // 2))
    for y in range(0, H, 40):
        grd.line([(0, _s(y)), (W * S, _s(y))], fill=(255, 255, 255, 9), width=max(1, S // 2))
    base = Image.alpha_composite(base, grid)

    d = ImageDraw.Draw(base)

    # --- Left Column (x = 80..556, y = 148..456) ---
    # Eyebrow
    d.ellipse(_box(82, 154, 90, 162), fill=(36, 214, 174, 255))
    d.text((_s(98), _s(151)), "HERMES MARKET · UNIFIED PLUGIN", font=_font("mono", 11.5), fill=(148, 156, 182, 255))

    # Headline
    d.text((_s(80), _s(173)), "Fleet Model", font=_font("bold", 55), fill=(246, 248, 255, 255))
    d.text((_s(80), _s(231)), "Matrix", font=_font("bold", 55), fill=(108, 126, 255, 255))

    # Subtitle
    sub_font = _font("regular", 16.5)
    d.text((_s(80), _s(302)), "Capture, diff, push atomically, and roll back Auxiliary,", font=sub_font, fill=(168, 177, 202, 255))
    d.text((_s(80), _s(325)), "Delegation routes, and MoA presets across your fleet.", font=sub_font, fill=(168, 177, 202, 255))

    # Capability pills
    def draw_pill(x: float, y: float, label: str, detail: str) -> float:
        f_lbl = _font("mono", 11.5)
        f_det = _font("mono", 11.5)
        w_lbl = d.textlength(label, font=f_lbl) / S
        w_det = d.textlength(detail, font=f_det) / S
        pad_x = 12
        gap = 8
        pill_w = pad_x * 2 + w_lbl + gap + w_det
        pill_h = 26
        d.rounded_rectangle(
            _box(x, y, x + pill_w, y + pill_h),
            radius=_s(5),
            fill=(20, 22, 34, 255),
            outline=(45, 50, 74, 255),
            width=_s(1),
        )
        d.text((_s(x + pad_x), _s(y + 6)), label, font=f_lbl, fill=(116, 134, 255, 255))
        d.text((_s(x + pad_x + w_lbl + gap), _s(y + 6)), detail, font=f_det, fill=(182, 190, 214, 255))
        return x + pill_w

    end_x = draw_pill(80, 360, "AUX", "19+ slots")
    draw_pill(end_x + 10, 360, "MODEL_MAP", "routes & presets")
    draw_pill(80, 394, "MOA", "advisors -> aggregator")

    # Bottom badge bar
    d.rounded_rectangle(_box(80, 432, 224, 456), radius=_s(4), fill=(36, 46, 255, 255))
    d.text((_s(91), _s(438)), "SECRET-FREE PACKS", font=_font("mono", 10.5), fill=(248, 250, 255, 255))
    d.text((_s(236), _s(438)), "mtime CAS   0600 ROLLBACK   TIER-A + TIER-B", font=_font("mono", 10.5), fill=(138, 146, 172, 255))

    # --- Right Column Summary Card (x = 590..1120, y = 148..456) ---
    cx0, cy0, cx1, cy1 = 590, 148, 1120, 456
    d.rounded_rectangle(
        _box(cx0, cy0, cx1, cy1),
        radius=_s(10),
        fill=(19, 20, 31, 255),
        outline=(44, 48, 70, 255),
        width=_s(1),
    )

    # Footer tinted area inside card
    fy0 = 358
    d.rectangle(_box(cx0 + 1, fy0, cx1 - 1, cy1 - 10), fill=(25, 27, 48, 255))
    d.rounded_rectangle(_box(cx0 + 1, fy0, cx1 - 1, cy1 - 1), radius=_s(9), fill=(25, 27, 48, 255))
    # Re-stroke outer border crisply
    d.rounded_rectangle(
        _box(cx0, cy0, cx1, cy1),
        radius=_s(10),
        outline=(44, 48, 70, 255),
        width=_s(1),
    )

    # Card header
    d.text((_s(cx0 + 20), _s(cy0 + 16)), "MODEL MATRIX PACK · fleet-prod", font=_font("mono", 11.5), fill=(162, 170, 198, 255))
    d.rounded_rectangle(
        _box(964, cy0 + 11, 1102, cy0 + 34),
        radius=_s(4),
        fill=(14, 44, 40, 255),
        outline=(28, 116, 98, 255),
        width=_s(1),
    )
    d.text((_s(974), _s(cy0 + 16)), "VERIFIED READBACK", font=_font("mono", 10.5), fill=(52, 214, 158, 255))

    # Dividers
    for dy in (194, 248, 303, fy0):
        d.line([(_s(cx0 + 1), _s(dy)), (_s(cx1 - 1), _s(dy))], fill=(38, 42, 62, 255), width=_s(1))

    # 3 Plane rows
    rows = [
        (194, "Auxiliary Task Slots", "vision · compression · approval · review", "PATCH · 19 SLOTS", 960),
        (248, "Delegation Routing", "model_map options[] + list presets[]", "REPLACE · 6 ROUTES", 948),
        (303, "Mixture of Agents (MoA)", "reference_models[] -> aggregator", "REPLACE · 4 PRESETS", 940),
    ]
    for ry, title, sub, badge, bx0 in rows:
        d.text((_s(cx0 + 20), _s(ry + 11)), title, font=_font("bold", 14), fill=(238, 241, 252, 255))
        d.text((_s(cx0 + 20), _s(ry + 31)), sub, font=_font("mono", 11), fill=(134, 143, 170, 255))
        d.rounded_rectangle(
            _box(bx0, ry + 15, 1102, ry + 38),
            radius=_s(4),
            fill=(28, 31, 56, 255),
            outline=(58, 66, 118, 255),
            width=_s(1),
        )
        d.text((_s(bx0 + 10), _s(ry + 20)), badge, font=_font("mono", 10.5), fill=(166, 180, 255, 255))

    # Fleet target rows in footer
    targets = [
        (372, (42, 216, 168, 255), "@default-workstation (Local)", "Tier A · Verified", (52, 214, 158, 255)),
        (399, (42, 216, 168, 255), "@researcher-vps (Remote SSH)", "Tier A · Verified", (52, 214, 158, 255)),
        (426, (245, 176, 46, 255), "@ops-cloud (Hermes Cloud)", "Tier B · Readback OK", (250, 192, 68, 255)),
    ]
    f_t = _font("mono", 11.5)
    for ty, dot_col, agent, status, st_col in targets:
        d.ellipse(_box(cx0 + 20, ty + 4, cx0 + 27, ty + 11), fill=dot_col)
        d.text((_s(cx0 + 36), _s(ty)), agent, font=f_t, fill=(204, 212, 244, 255))
        st_w = d.textlength(status, font=f_t) / S
        d.text((_s(1102 - st_w), _s(ty)), status, font=f_t, fill=st_col)

    out = base.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    return out


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    img = render_banner()
    img.save(OUT_PATH, format="PNG", optimize=True)
    print(f"Wrote {OUT_PATH} ({img.size[0]}x{img.size[1]}, {OUT_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
