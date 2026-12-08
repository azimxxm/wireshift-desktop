"""Cut a 5x2 logo storyboard into separate squircle icons (transparent corners).

usage: python3 scripts/cut_logos.py <storyboard.png> <out_dir> <prefix>
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

SIZE = 512          # stored icon size
BG_DIFF = 28        # how far from the background colour a pixel must be to count as icon


def bands(profile, min_len):
    """Runs of True in a boolean list, as (start, end) pairs."""
    out, start = [], None
    for i, v in enumerate(profile + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def main(src, out_dir, prefix):
    im = Image.open(src).convert("RGB")
    w, h = im.size
    px = im.load()
    bg = px[5, 5]
    on = lambda p: sum(abs(a - b) for a, b in zip(p, bg)) > BG_DIFF
    # icons are much taller than the number labels, so long runs = icon rows/cols
    rows = bands([sum(on(px[x, y]) for x in range(0, w, 4)) > w // 40 for y in range(h)], h // 6)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    n = 0
    for (y0, y1) in rows:
        cols = bands([any(on(px[x, y]) for y in range(y0, y1, 3)) for x in range(w)], w // 20)
        for (x0, x1) in cols:
            side = int(max(x1 - x0, y1 - y0) * 0.985)  # trim the soft dark rim
            cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
            box = (cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)
            tile = im.crop(box).resize((SIZE, SIZE), Image.LANCZOS)
            # squircle-ish mask: rounded rect at 22.5% radius (macOS icon shape)
            mask = Image.new("L", (SIZE * 4, SIZE * 4), 0)
            ImageDraw.Draw(mask).rounded_rectangle((6, 6, SIZE * 4 - 6, SIZE * 4 - 6), radius=int(SIZE * 4 * 0.235), fill=255)
            mask = mask.resize((SIZE, SIZE), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
            tile.putalpha(mask)
            n += 1
            tile.save(out / f"{prefix}-{n:02d}.png", optimize=True)
    print(f"{n} icons -> {out}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
