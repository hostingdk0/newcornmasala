from pathlib import Path
from PIL import Image

ROOT = Path(r"D:\Cursor Projects\masalacorn")
SRC = ROOT / "public" / "brand" / "masalacorn-mark.png"
OUT = ROOT / "public" / "admin" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

src = Image.open(SRC).convert("RGBA")
bbox = src.getbbox()
if bbox:
    src = src.crop(bbox)


def square_icon(size: int, pad_ratio: float = 0.06, bg=(0, 0, 0, 0)) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), bg)
    inner = int(size * (1 - pad_ratio * 2))
    fitted = src.copy()
    fitted.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    x = (size - fitted.width) // 2
    y = (size - fitted.height) // 2
    canvas.paste(fitted, (x, y), fitted)
    return canvas


def maskable(size: int) -> Image.Image:
    # Safe zone is the centre 80% for Android adaptive icons.
    canvas = Image.new("RGBA", (size, size), (9, 9, 11, 255))
    inner = int(size * 0.72)
    fitted = src.copy()
    fitted.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    x = (size - fitted.width) // 2
    y = (size - fitted.height) // 2
    canvas.paste(fitted, (x, y), fitted)
    return canvas


square_icon(192).save(OUT / "icon-192.png", "PNG", optimize=True)
square_icon(512).save(OUT / "icon-512.png", "PNG", optimize=True)
maskable(192).save(OUT / "icon-192-maskable.png", "PNG", optimize=True)
maskable(512).save(OUT / "icon-512-maskable.png", "PNG", optimize=True)
square_icon(180).save(OUT / "apple-touch-icon.png", "PNG", optimize=True)
print("admin pwa icons written", OUT)
