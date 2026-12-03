"""Redraw the native G6/G7 comparison and the source-to-game eye crops."""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from check_danwoo_size import AUDIT, center, load_frames, write_csv
from danwoo_standing import ART, figures


def font(size):
    return ImageFont.truetype("DejaVuSans.ttf", size)


def outline_counts(image):
    pixels = image.load()
    total = dark = 0
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if not a:
                continue
            neighbors = ((x-1, y), (x+1, y), (x, y-1), (x, y+1))
            if all(0 <= u < image.width and 0 <= v < image.height and pixels[u, v][3]
                   for u, v in neighbors):
                continue
            total += 1
            dark += max(r, g, b) <= 48
    return total, dark


def draw():
    # This figure documents the old atlas, including the missing E4 eye.
    try:
        frames = load_frames(AUDIT / "landmarks.csv")
    except ValueError as exc:
        raise SystemExit("교정 전 상세 그림은 c05d4e3 체크아웃에서 재현하세요.") from exc
    names = ("stance", "launched_3", "down_impact", "down_bounce", "down_prone", "getup_0")
    labels = ("Idle", "G6 / fall", "G7 / impact", "G7 / bounce", "G7 / prone", "G8 / sit")
    cw, zoom = 215, 4
    panel = Image.new("RGB", (cw*len(names), 772), "#1d2935")
    pen = ImageDraw.Draw(panel)
    pen.text((14, 12), "DANWOO  /  landing   |   cyan: measured skull   |   gold: topknot centre   |   pink: visible eye", font=font(20))
    counts = []
    for row, side in enumerate(("", "_L")):
        baseline = 262 + row*220
        for col, (name, label) in enumerate(zip(names, labels)):
            x = col*cw
            f = frames[name+side]
            im = f["image"]
            total, dark = outline_counts(im)
            distance = math.dist(center(f["boxes"]["eye"]), center(f["boxes"]["knot_center"]))
            counts.append({"프레임": name+side, "눈–상투 중심거리(px)": round(distance, 1),
                           "외곽 도트": total, "근흑색 외곽 도트": dark, "비율(%)": round(100*dark/total, 1)})
            # Keep the registered floor line; centre the image horizontally so prone boots always fit.
            px = x + (cw-im.width*zoom)//2
            py = baseline-f["ay"]*zoom
            large = im.resize((im.width*zoom, im.height*zoom), Image.Resampling.NEAREST)
            pen.line((x,baseline+zoom,x+cw-1,baseline+zoom),fill="#728394")
            panel.paste(large, (px,py), large)
            l,t,r,b = f["boxes"]["head"]
            pen.rectangle((px+l*zoom,py+t*zoom,px+(r+1)*zoom-1,py+(b+1)*zoom-1),outline="#61dfe7")
            for part, color in (("knot_center","#ffd16a"),("eye","#ff87ab")):
                u,v = center(f["boxes"][part])
                ax,ay = round(px+(u+.5)*zoom),round(py+(v+.5)*zoom)
                pen.rectangle((ax-1,ay-1,ax+1,ay+1),fill=color)
            pen.text((x+10,52+row*220), label+("  L" if side else "  R"),font=font(17))
            pen.text((x+10,74+row*220),f"skull {r-l+1} x {b-t+1} px",font=font(14),fill="#a7dee3")
    # The same rectangle in sheet and game coordinates. The approved sources themselves
    # stay at their native resolution until this display-only zoom.
    pairs = (("256", 3, 0, 2, "down_prone", (0,0,22,17), "G7 prone  R", 35),
             ("257", 4, 1, 1, "ground_uf4_1_L", (0,0,19,17), "E4 take-off  L", 52))
    for i,(number,count,row,cut,name,roi,label,gap) in enumerate(pairs):
        raw = figures(ART/"sd/src"/(number+".webp"), count, 2, blue_gap=gap)[row][cut]
        game = frames[name]["image"]
        l,t,r,b = roi
        raw_roi = tuple(round(v*scale) for v,scale in zip(roi, (raw.width/game.width,raw.height/game.height)*2))
        for k, im in enumerate((raw.crop(raw_roi),game.crop(roi))):
            x=(2*i+k)*cw*len(names)//4+28
            pen.text((x,519),label+(" / sheet" if k==0 else " / atlas"),font=font(18))
            large=im.resize(((r-l)*11,(b-t)*11), Image.Resampling.NEAREST)
            panel.paste(large,(x,558),large)
    panel.save(AUDIT/"danwoo-size-detail.png")
    write_csv(AUDIT/"landing.csv", counts)


if __name__ == "__main__":
    draw()
