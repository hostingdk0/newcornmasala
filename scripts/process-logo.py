from collections import deque
from pathlib import Path
from PIL import Image

src = Path(
    r"C:\Users\Dhruv\.cursor\projects\d-Cursor-Projects-masalacorn\assets\58e72364-9922-4c57-9584-5dbecd1c1fb7-91eb7707-decc-4f1e-8734-51afa3f91841.jpg"
)
out_dir = Path(r"D:\Cursor Projects\masalacorn\public\brand")
app_dir = Path(r"D:\Cursor Projects\masalacorn\src\app")
out_dir.mkdir(parents=True, exist_ok=True)

im = Image.open(src).convert("RGBA")
w, h = im.size
px = im.load()


def is_backdrop(r, g, b):
    return max(r, g, b) < 36


# Flood-fill dark backdrop from the corners so padding and the black card disappear.
seen = [[False] * w for _ in range(h)]
q = deque()
for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1)):
    q.append((x, y))
while q:
    x, y = q.popleft()
    if x < 0 or y < 0 or x >= w or y >= h or seen[y][x]:
        continue
    seen[y][x] = True
    r, g, b, a = px[x, y]
    if not is_backdrop(r, g, b):
        continue
    px[x, y] = (0, 0, 0, 0)
    q.append((x + 1, y))
    q.append((x - 1, y))
    q.append((x, y + 1))
    q.append((x, y - 1))

bbox = im.getbbox()
print("bbox", bbox)
left, top, right, bottom = bbox
logo = im.crop((left, top, right, bottom))
print("logo", logo.size)
logo.save(out_dir / "masalacorn-logo.png", "PNG", optimize=True)

lw, lh = logo.size
lp = logo.load()

# The wordmark bar is a long orange run near vertical mid/lower third.
bar_x = None
best = 0
for y in range(int(lh * 0.4), int(lh * 0.85)):
    run = 0
    start = None
    for x in range(lw):
        r, g, b, a = lp[x, y]
        orange = a > 80 and r > 190 and 90 <= g <= 200 and b < 80
        if orange:
            if start is None:
                start = x
            run += 1
        else:
            if run > best:
                best = run
                bar_x = start
            run = 0
            start = None
    if run > best:
        best = run
        bar_x = start
print("bar start", bar_x, "run", best)

mark_right = (bar_x - 38) if bar_x is not None else int(lw * 0.28)
mark = logo.crop((0, 0, min(lw, max(mark_right, 1)), lh))
mb = mark.getbbox()
if mb:
    mark = mark.crop(mb)
print("mark", mark.size)
mark.save(out_dir / "masalacorn-mark.png", "PNG", optimize=True)

mw, mh = mark.size
side = max(mw, mh)
square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
square.paste(mark, ((side - mw) // 2, (side - mh) // 2), mark)
favicon = square.resize((192, 192), Image.Resampling.LANCZOS)
favicon.save(out_dir / "favicon.png", "PNG", optimize=True)
favicon.save(app_dir / "icon.png", "PNG", optimize=True)
print("done")
