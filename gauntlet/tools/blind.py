#!/usr/bin/env python3
# Usage: blind.py OURS.png THEIRS.png OUTDIR  -> OUTDIR/A.png, OUTDIR/B.png (same size, random order), key in OUTDIR/../key_<name>.txt
import sys, random, os
from PIL import Image
ours, theirs, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True)
imgs = [Image.open(ours).convert('RGB'), Image.open(theirs).convert('RGB')]
w = min(i.width for i in imgs); h = min(i.height for i in imgs)
def fit(im):  # center-crop to a shared aspect, then resize to the same size
    r = w / h; iw, ih = im.size
    if iw / ih > r: nw = int(ih * r); im = im.crop(((iw - nw)//2, 0, (iw - nw)//2 + nw, ih))
    else: nh = int(iw / r); im = im.crop((0, (ih - nh)//2, iw, (ih - nh)//2 + nh))
    return im.resize((w, h), Image.LANCZOS)
flip = random.random() < 0.5
a, b = (imgs[1], imgs[0]) if flip else (imgs[0], imgs[1])
fit(a).save(f"{out}/A.png"); fit(b).save(f"{out}/B.png")
open(os.path.join(os.path.dirname(os.path.abspath(out)), f"key_{os.path.basename(os.path.abspath(out))}.txt"), "w").write("ours=" + ("B" if flip else "A"))
print(f"wrote {out}/A.png and {out}/B.png; key kept outside {out}")
