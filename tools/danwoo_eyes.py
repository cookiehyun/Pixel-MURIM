"""Paint the native Danwoo fight eyes using the corresponding idle eye as the brush."""
import csv
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
HEADS = ROOT / "docs/art/sd/danwoo-heads"


def archived_views():
    """Names of preserved SD rasters excluded from the deployed fighter."""
    folder = ROOT / "web/data/hi/sd/danwoo_f_legacy"
    return {path.stem for path in folder.glob("*.png")}


def eye_marks():
    with (HEADS / "eyes.csv").open(encoding="utf-8") as source:
        marks = {}
        for row in csv.DictReader(source):
            name = row["sprite"]
            if name in marks:
                raise ValueError(f"{name}: 눈 표식 중복")
            marks[name] = row
        return marks


def idle_eyes():
    eyes = []
    for side, x in (("right", 13), ("left", 4)):
        head = Image.open(HEADS / f"{side}-open.png").convert("RGBA")
        eyes.append(head.crop((x, 11, x + 1, 13)))
    return eyes


def paint(image, mark, brush):
    image = image.convert("RGBA")
    # Explicit native cheek colours also remove stray marks from the old fist or fringe.
    for dot in mark["retouch"].split():
        x, y, rgb = dot.split(":")
        image.putpixel((int(x), int(y)), (*bytes.fromhex(rgb), 255))
    image.paste(brush, (int(mark["x"]), int(mark["y"])))
    return image


def paint_sd(out, anchors):
    out = Path(out)
    marks, brushes = eye_marks(), idle_eyes()
    mirrors = []
    for name, ax, ay in anchors:
        path = out / f"{name}.png"
        mark = marks["danwoo." + name]
        if mark["source"] == "approved" and mark["x"] == mark["y"] == "":
            continue  # The registered face is completely hidden in this approved cut.
        image = paint(Image.open(path), mark, brushes[name.endswith("_L")])
        image.save(path)
        if mark["source"] == "sd-mirror":
            # Keep the original mirrored silhouette and pivot, including the alternate eye inks.
            left = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            left.paste(brushes[1], (left.width-1-int(mark["x"]), int(mark["y"])))
            left.save(out / f"{name}_L.png")
            mirrors.append((name + "_L", left.width-1-ax, ay))
    return mirrors
