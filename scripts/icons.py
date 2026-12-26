"""Draws the Gloam icons (a low sun half sunk behind a dark horizon). Needs Pillow."""
import pathlib
from PIL import Image, ImageDraw

root = pathlib.Path(__file__).resolve().parent.parent
S = 1024


def app_icon():
    top, low = (22, 38, 62), (120, 160, 190)
    grad = Image.new("RGB", (1, S))
    for y in range(S):
        t = min(1, y / (S * 0.62)) ** 1.6
        grad.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, low)))
    art = grad.resize((S, S)).convert("RGBA")
    d = ImageDraw.Draw(art)
    d.ellipse((292, 410, 732, 850), fill=(247, 214, 160))
    d.rectangle((0, 634, S, S), fill=(16, 24, 38))
    d.rounded_rectangle((372, 706, 652, 732), 13, fill=(120, 134, 150))
    d.rounded_rectangle((432, 778, 592, 804), 13, fill=(66, 82, 104))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((100, 100, 924, 924), 186, fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(art, mask=mask)
    return out


def tool_icon():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.pieslice((232, 292, 792, 852), 180, 360, fill=(0, 0, 0, 255))
    d.rounded_rectangle((96, 640, 928, 710), 35, fill=(0, 0, 0, 255))
    d.rounded_rectangle((300, 790, 724, 860), 35, fill=(0, 0, 0, 255))
    return im


out = root / "ext/static/icons"
big = app_icon()
for n in (48, 128, 256):
    big.resize((n, n), Image.LANCZOS).save(out / f"{n}.png")
for n in (16, 32):
    tool_icon().resize((n, n), Image.LANCZOS).save(out / f"tool-{n}.png")
big.save(root / "app/Gloam.icns", sizes=[(n, n) for n in (16, 32, 64, 128, 256, 512, 1024)])
