"""Rebuilds public/demo/buco/*.jpg from the Instagram screenshots supplied on 2026-12-12.

Usage:  python3 scripts/prepare-buco-photos.py <folder containing IMG_5463.jpeg ... IMG_5476.jpeg>
Needs Pillow (pip install pillow). The crops remove Instagram's own interface badges.
The photographs belong to BuCo.; the output folder is git-ignored and must stay that way.
"""
import os
import sys
from PIL import Image

# output name: (source file, crop box on the 1290px-wide original or None)
JOBS = {
    "brekkie-bun": ("IMG_5463", None),
    "anda-kejriwal-toast": ("IMG_5464", (0, 0, 1290, 1340)),
    "desi-kimchi-omelette": ("IMG_5465", None),
    "toastu": ("IMG_5466", None),
    "anna-banana": ("IMG_5467", None),
    "omelette-kra-pao": ("IMG_5468", (0, 0, 1290, 1340)),
    "cheese-podi-pao": ("IMG_5469", (0, 0, 1290, 1340)),
    "french-vanilla": ("IMG_5470", None),
    "berryamma": ("IMG_5471", None),
    "weekends": ("IMG_5472", None),
    "interior": ("IMG_5473", (0, 0, 1290, 1030)),
    "plate": ("IMG_5474", (0, 0, 1290, 1440)),
    "sandwich": ("IMG_5476", None),
}

source = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), "..", "public", "demo", "buco")
os.makedirs(out, exist_ok=True)
for name, (stem, box) in JOBS.items():
    path = next(os.path.join(source, stem + ext) for ext in (".jpeg", ".jpg", ".JPG", ".JPEG") if os.path.exists(os.path.join(source, stem + ext)))
    image = Image.open(path).convert("RGB")
    if box:
        image = image.crop(box)
    image = image.resize((900, round(image.height * 900 / image.width)), Image.LANCZOS)
    image.save(os.path.join(out, name + ".jpg"), quality=80, optimize=True, progressive=True)
    print("wrote", name + ".jpg")
