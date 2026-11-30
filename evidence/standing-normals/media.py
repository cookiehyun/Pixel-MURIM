"""Compose native game captures (no tweening). Run after capture.cjs for both versions."""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
CAP = Path(sys.argv[1])
versions = ("before", "after")
records = {v: {(r["c"], r["m"]): r for r in json.loads((OUT / f"{v}.json").read_text())} for v in versions}
keys = dict(lp="A", hp="S", lk="Z", hk="X")
font = ImageFont.truetype("DejaVuSans.ttf", 12)
small = ImageFont.truetype("DejaVuSans.ttf", 11)
bg = "#191e26"


def stamp(im, pos, label, color="#efede8", face=font):
    ImageDraw.Draw(im).text(pos, label, font=face, fill=color)


def shot(version, char, move, frame):
    return Image.open(CAP / version / f"{char}-{move}" / f"{frame+8:03d}.png").convert("RGB")


def film(name, fighters, moves, variants=("after",)):
    rows = [[(v, c, m) for c in fighters] for v in variants for m in moves]
    if name == "hongryeon":
        rows = [[(v, "hongryeon", m) for m in moves] for v in variants]
    if name == "cheolsan-reference":
        rows = [rows[0] + rows[1], rows[2] + rows[3]]
    size = (len(rows[0]) * 192, len(rows) * 194)
    # Identical 60 Hz samples are repeated as a whole cycle, including a visible idle interval.
    path = OUT / "video" / (name + ".mp4")
    with subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pixel_format", "rgb24",
           "-video_size", f"{size[0]}x{size[1]}", "-framerate", "60", "-i", "-", "-c:v", "libx264",
           "-threads", "2", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)], stdin=subprocess.PIPE) as proc:
        cache = []
        for f in range(-8, 61):
            frame = Image.new("RGB", size, bg)
            for row, cells in enumerate(rows):
                for col, (v, char, m) in enumerate(cells):
                    x, y = col*192, row*194
                    stamp(frame,(x+4,y+2),f"{char}   {keys[m]}   {v}   {f}F")
                    frame.paste(shot(v,char,m,f),(x,y+20))
            cache.append(frame.tobytes())
        for _ in range(3):
            for data in cache:
                proc.stdin.write(data)
        proc.stdin.close()
        assert proc.wait() == 0


def phases(c,m):
    # Same frames for before and after, with an extra late-active sample for the returning fan.
    s = records["before"][c,m]["whiff"]["seq"]
    a = records["before"][c,m]["whiff"]
    return [("idle",0),("ready",1),("first active",a["active"])] + ([("late active",16)] if (c,m)==("hongryeon","hp") else []) + [
            ("recovery",next(p["f"] for p in s if p["phase"]=="recovery")),("idle return",a["idle"])]


def stills(c, moves):
    width = max(len(phases(c,m)) for m in moves)*192
    result=Image.new("RGB",(width,194*2*len(moves)),bg)
    for i,m in enumerate(moves):
        for j,v in enumerate(versions):
            y=(i*2+j)*194
            for k,(p,f) in enumerate(phases(c,m)):
                stamp(result,(k*192+3,y+2),f"{keys[m]}  {v}   {p}  {f}F")
                result.paste(shot(v,c,m,f),(k*192,y+20))
    result.save(OUT/"poses"/(c+".png"),optimize=True)


def collision(out, c, m, row, v, y, special=False):
    """Read the renderer exactly at the pre-resolve hook. Image has 3 screen pixels per world pixel."""
    face, d = row["face"],row["d"]
    toe = special and c=="hongryeon"
    h = (row["toe"][0] if toe else row["st"])
    src=CAP/v/f"{c}-{m}"/f"{'toe' if toe else 'hit'}-{face}-{d}.png"
    frame=Image.open(src).convert("RGB"); left= min(94,96+face*d)-23
    bounds=(left*3,38*3,(left+80)*3,92*3)
    plain=frame.crop(bounds)
    marked=frame.copy(); draw=ImageDraw.Draw(marked)
    for box in h["attack"]:
        x0,y0,w,h0=(box[k] for k in ("x","y","w","h"))
        draw.rectangle((3*x0,3*y0,3*(x0+w)-1,3*(y0+h0)-1),outline="#ff7850")
    for x0,y0,a,b in h["overlaps"]:
        draw.point((3*x0+1,3*y0+1),fill="#04ffb3" if a and b else "#ffff48")
    if toe:
        for x0,y0 in h["boots"]: draw.point((3*x0+1,3*y0+1),fill="#42dfff")
    x=0 if v=="before" else 480
    stamp(out,(x+2,y+1),f"{c} {keys[m]}  {v}  {'right' if face==1 else 'left'}  {d}px  {h['f']}F  damage {sum(t[1] for t in row['hits'])}")
    out.paste(plain,(x,y+20));out.paste(marked.crop(bounds),(x+240,y+20))


def contacts(c,moves):
    rows=[(m,face,toe) for m in moves for face in (1,-1)
          for toe in ([False,True] if (c,m)==('hongryeon','hk') else [False])]
    out=Image.new("RGB",(960,len(rows)*182+22),bg)
    for i,(m,face,toe) in enumerate(rows):
        for v in versions:
            sample=records[v][c,m]["cases"]
            r=next(z for z in sample if z["face"]==face and
                (z["d"]==29 if toe else bool(z["hits"])))
            collision(out,c,m,r,v,i*182,special=toe)
    stamp(out,(4,len(rows)*182+2),"Orange: strike box    Green: both sprites in box intersection    Yellow: missing ink in intersection    Blue: visible boot meets target outside box")
    out.save(OUT/"contact"/(c+".png"),optimize=True)


def layers():
    s=Image.new("RGB",(3*192,194*4),bg)
    for i,(m,pose) in enumerate([("hp","hp_k"),("hk","hk_1")]):
        for j,v in enumerate(versions):
            for k,layer in enumerate(("body","effect","both")):
                y=(i*2+j)*194
                stamp(s,(k*192+3,y+2),f"{keys[m]}   {v}    {layer}")
                s.paste(Image.open(CAP/v/f"hongryeon-{m}"/f"hongryeon.{pose}-{layer}.png"),(k*192,y+20))
    s.save(OUT/"poses"/"hongryeon-layers.png",optimize=True)


for directory in ("poses","video","contact"):
    (OUT/directory).mkdir(exist_ok=True)
film("fists",["cheolsan","danwoo","seolhwa"],["lp","hp"])
film("swords",["baekmujin","muyeong"],list(keys))
film("hongryeon",["hongryeon"],["hp","hk"],versions)
film("cheolsan-reference",["cheolsan"],list(keys))
for char, moves in {"danwoo":["lp","hp"],"seolhwa":["lp","hp"],"muyeong":list(keys),
                    "baekmujin":["lk","hk"],"hongryeon":["hp","hk"]}.items():
    stills(char,moves)
    contacts(char,list(keys))
contacts("heukrimsw",["hp"])
layers()
