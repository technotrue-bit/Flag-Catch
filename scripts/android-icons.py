#!/usr/bin/env python3
"""Build Android adaptive launcher mipmaps and a 512 Play icon from the iOS App Store PNG."""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
RES = ROOT / "android/app/src/main/res"
PLAY = ROOT / "android/play/icon-512.png"
SKY = (0x7C, 0xC4, 0xF2, 255)

# Adaptive icon foreground is 108dp; the inner 72dp is the safe zone.
DENSITIES = {
    "mdpi": 1,
    "hdpi": 1.5,
    "xhdpi": 2,
    "xxhdpi": 3,
    "xxxhdpi": 4,
}


def fit(img: Image.Image, size: int) -> Image.Image:
    out = img.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    return out


def adaptive_foreground(img: Image.Image, canvas: int) -> Image.Image:
    # Keep the full artwork in the 72dp safe zone; sky fills the bleed.
    layer = Image.new("RGBA", (canvas, canvas), SKY)
    inner = int(round(canvas * 72 / 108))
    art = fit(img, inner)
    x = (canvas - inner) // 2
    layer.alpha_composite(art, (x, x))
    return layer


def main() -> None:
    src = Image.open(SRC).convert("RGBA")
    if src.size != (1024, 1024):
        raise SystemExit(f"expected 1024x1024 AppIcon, got {src.size} at {SRC}")

    PLAY.parent.mkdir(parents=True, exist_ok=True)
    fit(src, 512).save(PLAY, "PNG")
    print(f"wrote {PLAY}")

    for name, scale in DENSITIES.items():
        folder = RES / f"mipmap-{name}"
        folder.mkdir(parents=True, exist_ok=True)
        launcher = int(round(48 * scale))
        foreground = int(round(108 * scale))
        icon = fit(src, launcher)
        icon.save(folder / "ic_launcher.png", "PNG")
        icon.save(folder / "ic_launcher_round.png", "PNG")
        adaptive_foreground(src, foreground).save(folder / "ic_launcher_foreground.png", "PNG")
        print(f"wrote {folder} ({launcher} / {foreground})")


if __name__ == "__main__":
    main()
