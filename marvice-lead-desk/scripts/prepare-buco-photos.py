"""Rebuilds public/demo/buco/*.jpg from the Instagram screenshots supplied on 2026-12-12.

Usage:  python3 scripts/prepare-buco-photos.py <folder containing IMG_5463.jpeg ... IMG_5488.jpeg and IMG_5490.png>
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

# Round plate cut-outs for the 3D hero plate and the dish ring: (centre x, centre y, radius) on the 900px image.
from PIL import ImageDraw

ROUNDS = {
    "brekkie-bun": (495, 450, 270),
    "anda-kejriwal-toast": (450, 420, 390),
    "desi-kimchi-omelette": (450, 495, 315),
    "toastu": (450, 465, 360),
    "anna-banana": (474, 450, 324),
    "omelette-kra-pao": (450, 450, 375),
    "cheese-podi-pao": (465, 645, 285),
    "french-vanilla": (456, 480, 276),
    "berryamma": (450, 495, 285),
    "plate": (450, 510, 414),
}
for name, (cx, cy, r) in ROUNDS.items():
    image = Image.open(os.path.join(out, name + ".jpg")).convert("RGBA")
    image = image.crop((cx - r, cy - r, cx + r, cy + r)).resize((640, 640), Image.LANCZOS)
    mask = Image.new("L", (2560, 2560), 0)
    ImageDraw.Draw(mask).ellipse((8, 8, 2552, 2552), fill=255)
    image.putalpha(mask.resize((640, 640), Image.LANCZOS))
    image.save(os.path.join(out, "round-" + name + ".webp"), quality=86, method=6)
    print("wrote", "round-" + name + ".webp")

Image.open(os.path.join(out, "weekends.jpg")).crop((90, 335, 870, 665)).save(
    os.path.join(out, "weekends-toast.jpg"), quality=85, optimize=True, progressive=True)
print("wrote weekends-toast.jpg")

# Bakehouse items from the screenshots supplied later on 2026-12-12. Each post has its name lettered across
# the top; the crop starts just below that lettering (fraction of the image height) and keeps a square.
BAKES = {
    "mr-bobs": ("IMG_5479", 0.21),
    "chilly-cheese-toast": ("IMG_5482", 0.225),
    "chicken-pad-kra-pao-bun": ("IMG_5481", 0.195),
    "the-fun-gui": ("IMG_5480", 0.20),
    "roast-chicken-sandwich": ("IMG_5483", 0.28),
    "the-grinch": ("IMG_5484", 0.16),
    "motte-roast-bun": ("IMG_5485", 0.15),
    "kimchi-korean-bun": ("IMG_5486", 0.21),
    "naughty-bob": ("IMG_5487", 0.15),
    "the-cucu-sandwich": ("IMG_5488", 0.27),
}
for name, (stem, top) in BAKES.items():
    image = Image.open(os.path.join(source, stem + ".jpeg")).convert("RGB")
    y = round(image.height * top)
    side = min(image.width, image.height - y)
    x = (image.width - side) // 2
    image.crop((x, image.height - side, x + side, image.height)).resize((800, 800), Image.LANCZOS).save(
        os.path.join(out, "bake-" + name + ".jpg"), quality=82, optimize=True, progressive=True)
    print("wrote", "bake-" + name + ".jpg")

# BuCo.'s own round logo, cut from the profile-picture screenshot (coordinates for a 923px-wide copy).
logo = Image.open(os.path.join(source, "IMG_5490.png")).convert("RGBA")
k = logo.width / 923
logo = logo.crop(tuple(round(v * k) for v in (157, 598, 765, 1206)))
mask = Image.new("L", logo.size, 0)
ImageDraw.Draw(mask).ellipse((2, 2, logo.width - 3, logo.height - 3), fill=255)
logo.putalpha(mask)
logo.resize((320, 320), Image.LANCZOS).save(os.path.join(out, "logo.webp"), quality=90, method=6)
print("wrote logo.webp")
