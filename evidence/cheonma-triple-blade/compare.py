"""Lay out lossless Chromium canvas crops from the two verify.cjs runs."""
import csv
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

here = Path(__file__).resolve().parent
shots = Path(sys.argv[1])
with (here / "after.tsv").open() as f:
    frames = {(r["tick"] if r["phase"] != "idle" else "idle"): r["frame"]
              for r in csv.DictReader(f, delimiter="\t")
              if r["scenario"] == "sheathed" and r["sub"] == "0"}
font = ImageFont.truetype("NotoSansCJK-Regular.ttc", 15, index=1)
heading = ImageFont.truetype("NotoSansCJK-Bold.ttc", 18, index=1)
sheet = Image.new("RGB", (846, 918), "#181a20")
d = ImageDraw.Draw(sheet)
columns = [("sheathed", 109), ("drawn", 479)]
for scenario, x in columns:
    d.text((x + 80, 8), "발도 전 시작" if scenario == "sheathed" else "발도 후 시작", font=heading)
    for dx, label in [(0, "수정 전"), (179, "수정 후")]:
        d.text((x + dx + 54, 38), label, fill="#d2d6dc", font=font)
for row, key in enumerate(["48", "49", "50", "55", "idle"]):
    y = 72 + row * 164
    d.text((13, y + 46), "대기 복귀" if key == "idle" else key + "틱", font=heading)
    d.text((13, y + 74), frames[key] + "F", font=font, fill="#ced4dc")
    for scenario, x in columns:
        images = [Image.open(shots / f"{v}-{scenario}-{key}.png").convert("RGB")
                  for v in ("before", "after")]
        changed = ImageChops.difference(*images).getbbox() is not None
        assert changed == (scenario == "sheathed" and key == "49"), (key, scenario)
        for i, image in enumerate(images):
            left = x + i * 179
            sheet.paste(image, (left, y))
            if changed:
                d.rectangle((left - 2, y - 2, left + image.width + 1, y + image.height + 1),
                            outline="#edbb62", width=2)
d.text((109, 889), "60Hz  ·  입력을 받은 프레임 = 1F  ·  각 틱의 첫 화면", font=font, fill="#d2d6dc")
sheet.save(here / "comparison.png")
