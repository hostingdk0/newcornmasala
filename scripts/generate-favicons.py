from pathlib import Path
from PIL import Image

SRC = Path(
    r"C:\Users\Dhruv\.cursor\projects\d-Cursor-Projects-masalacorn\assets\e04ca7a6-1df8-4357-a098-ddff146e2310-efa7d898-3e8a-45b5-b5e6-53dfc4feee80.png"
)
ROOT = Path(r"D:\Cursor Projects\masalacorn")
PUBLIC = ROOT / "public"
ICONS = PUBLIC / "icons"
APP = ROOT / "src" / "app"
BRAND = PUBLIC / "brand"

ICONS.mkdir(parents=True, exist_ok=True)
BRAND.mkdir(parents=True, exist_ok=True)

src = Image.open(SRC).convert("RGBA")
bbox = src.getbbox()
if not bbox:
    raise SystemExit("source image has no visible pixels")
cropped = src.crop(bbox)
cw, ch = cropped.size

# Keep the original square-ish artwork; add ~2% inset so 16px edges are not clipped.
pad = max(2, int(max(cw, ch) * 0.02))
side = max(cw, ch) + pad * 2
master = Image.new("RGBA", (side, side), (0, 0, 0, 0))
master.paste(cropped, ((side - cw) // 2, (side - ch) // 2), cropped)
master.save(BRAND / "masalacorn-mark.png", "PNG", optimize=True)


def fit(size: int) -> Image.Image:
    return master.resize((size, size), Image.Resampling.LANCZOS)


sizes = {
    ICONS / "favicon-16x16.png": 16,
    ICONS / "favicon-32x32.png": 32,
    ICONS / "favicon-48x48.png": 48,
    ICONS / "apple-touch-icon.png": 180,
    ICONS / "android-chrome-192x192.png": 192,
    ICONS / "android-chrome-512x512.png": 512,
    PUBLIC / "apple-touch-icon.png": 180,
    PUBLIC / "apple-touch-icon-precomposed.png": 180,
    BRAND / "favicon.png": 192,
    APP / "icon.png": 192,
    APP / "apple-icon.png": 180,
}

for path, size in sizes.items():
    img = fit(size)
    img.save(path, "PNG", optimize=True)
    print(path.relative_to(ROOT), img.size)

# Multi-size ICO for Chrome, Firefox, Edge, Safari desktop
ico_base = fit(256)
for dest in (PUBLIC / "favicon.ico", APP / "favicon.ico"):
    ico_base.save(
        dest,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print(dest.relative_to(ROOT), "ico")

print("master", master.size, "from bbox", bbox)
