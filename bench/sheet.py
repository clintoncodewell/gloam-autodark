#!/usr/bin/env python3
"""bench/sheet.py OUT.jpg RESULTS[,GLOAM_RESULTS] site...  Side-by-side screenshots: no extension, Dark Reader, Gloam."""
import glob, os, sys
from PIL import Image, ImageDraw, ImageFont
out, runs, sites = sys.argv[1], sys.argv[2].split(","), sys.argv[3:]
cols = [("none", "No extension"), ("dr138", "Dark Reader"), ("gloam", "Gloam")]
W, H, P, T = 560, 350, 12, 34
font = ImageFont.load_default(size=18)
sheet = Image.new("RGB", (P + len(cols) * (W + P), P + len(sites) * (H + T + P)), "#808080")
d = ImageDraw.Draw(sheet)
for r, site in enumerate(sites):
    for c, (cfg, name) in enumerate(cols):
        run = runs[-1] if cfg == "gloam" else runs[0]
        found = [p for p in sorted(glob.glob(os.path.join(run, "shots", "%s__%s.*" % (site, cfg)))) if p.endswith(("png", "jpg"))]
        x, y = P + c * (W + P), P + r * (H + T + P)
        d.text((x, y + 6), "%s: %s" % (site, name), fill="white", font=font)
        if not found: d.text((x, y + 60), "missing", fill="red", font=font); continue
        im = Image.open(found[0]).convert("RGB"); im = im.resize((W, round(im.height * W / im.width))).crop((0, 0, W, H))
        sheet.paste(im, (x, y + T))
sheet.save(out, quality=88)
