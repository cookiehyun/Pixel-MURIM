"""Build comparison plates from the Chromium frames and the loader's actual pixel buffers."""
import csv
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
scratch = Path(sys.argv[1])
versions = ('before', 'after')
labels = ['수정 전', '수정 후']
logs = {v: json.loads((HERE / (v + '.json')).read_text()) for v in versions}
regular = ImageFont.truetype('NotoSansCJK-Regular.ttc', 15, index=1)
bold = ImageFont.truetype('NotoSansCJK-Bold.ttc', 17, index=1)
bg, fg = '#20232b', '#e9edf2'
red, blue, green, yellow = '#ff594d', '#72b8ff', '#72e296', '#ffe365'
orange, pink = '#ffae59', '#e38cd7'


def crop_frame(version, filename, bounds):
    with Image.open(scratch / version / filename) as im:
        return im.convert('RGB').crop(bounds)


def cells(boxes):
    return {(x, y) for b in boxes for x in range(b['x'], b['x'] + b['w'])
            for y in range(b['y'], b['y'] + b['h'])}


def body_crop(v, i):
    # Physical pixels at the game's 3x scale, same x=96, floor y=88 for both runs.
    return crop_frame(v, f'film-{i:02}.png', (228, 135, 354, 279))


def label(pen, pos, text, font=regular, fill=fg):
    pen.text(pos, text, font=font, fill=fill)


# True-speed, infinite 800 ms WebP cycle and a 60 fps MP4 showing three cycles.
# Every input video frame is the equivalent frame of each of the two game builds.
with tempfile.TemporaryDirectory() as tmp:
    loop = []
    for i in range(48):
        im = Image.new('RGB', (288, 182), bg)
        pen = ImageDraw.Draw(im)
        for j, v in enumerate(versions):
            x = 8 + 144*j
            label(pen, (x, 3), labels[j])
            im.paste(body_crop(v, i), (x, 30))
        loop.append(im)
        im.save(Path(tmp) / f'{i:02}.png')
    durations = [round((i+1)*1000/60) - round(i*1000/60) for i in range(len(loop))]
    loop[0].save(HERE / 'jab-loop.webp', save_all=True, append_images=loop[1:],
                 lossless=True, loop=0, duration=durations)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '2', '-framerate', '60',
                    '-i', str(Path(tmp) / '%02d.png'), '-frames:v', '144', '-c:v', 'libx264',
                    '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                    str(HERE / 'jab-60fps.mp4')], check=True)

sheet = Image.new('RGB', (779, 378), bg)
draw = ImageDraw.Draw(sheet)
steps = [(0, '대기'), (1, '준비'), (7, '첫 활성'), (13, '회복'), (22, '대기 복귀')]
for i, (frame, name) in enumerate(steps):
    x = 74 + 140*i
    label(draw, (x, 5), f'{frame}F  {name}', bold)
    for j, v in enumerate(versions):
        y = 40 + 163*j
        sheet.paste(body_crop(v, frame+12), (x, y))
        if i == 0:
            label(draw, (6, y+53), labels[j])
sheet.save(HERE / 'poses.png')

# For each direction and distance draw the actual pre-resolve rectangles in world space.
def border(pen, b, color):
    x, y, w, h = [b[key] for key in ('x','y','w','h')]
    pen.rectangle((3*x, 3*y, 3*(x+w)-1, 3*(y+h)-1), outline=color)


sheet = Image.new('RGB', (760, 445), bg)
draw = ImageDraw.Draw(sheet)
label(draw, (9, 5), '교정 후 7F   충돌 처리 직전', bold)
for x, (text, color) in zip([259,377,494,610], [('공격',red),('단우 피격',blue),('상대 피격',green),('접촉 픽셀',yellow)]):
    label(draw, (x, 6), text, fill=color)
for r in logs['after']:
    distance, face = r['distance'], r['face']
    if distance == 64:
        continue
    snap = r['firstActive']
    a, b = snap['attacker'], snap['defender']
    im = Image.open(scratch / 'after' / (('right-' if face == 1 else 'left-') + str(distance) + '.png')).convert('RGB')
    pen = ImageDraw.Draw(im)
    for boxes, color in [(a['hurt'],blue),(b['hurt'],green),(a['attack'],red)]:
        for box in boxes:
            border(pen, box, color)
    for x, y in cells(a['attack']) & cells(b['hurt']):
        pen.rectangle((3*x,3*y,3*x+2,3*y+2), fill=yellow)
    center = round((a['x']+b['x'])*1.5)
    crop = im.crop((center-106, 132, center+106, 282))
    x = 10 + [15,16,22].index(distance)*250
    y = 43 + (face == -1)*193
    label(draw, (x, y), f'{"→" if face==1 else "←"}   {distance}px   {"30 피해" if r["hits"] else "헛침"}')
    sheet.paste(crop, (x, y+32))
sheet.save(HERE / 'boundaries.png')

# Inspect the isolated attacker's actual body pixels, including their black outline.
def read_actor(v):
    row = next(r for r in logs[v] if r['distance']==64)
    snap = row['firstActive']['attacker']
    art = json.loads((scratch/v/'active-art.json').read_text())
    pigment = {}
    for i, p in enumerate(art['pixels']):
        if p >= 0:
            pigment[(i%art['w']-art['ax'], i//art['w']-art['ay'])] = (p&255, p>>8&255, p>>16&255)
    def relative(boxes):
        return {(x-snap['x'], y-snap['y']) for x,y in cells(boxes)}
    return pigment, relative(snap['attack']), relative(snap['hurt'])


zoom = 6
sheet = Image.new('RGB', (644, 620), bg)
draw = ImageDraw.Draw(sheet)
for i,t in enumerate(['본체', '첫 활성 판정', '그림과 판정의 차이']):
    label(draw, (87+i*184, 4), t, bold)
rows = []
for j,v in enumerate(versions):
    pigment, strike, hurt = read_actor(v)
    y0 = 39 + j*256
    label(draw,(4,y0+96),labels[j])
    for i in range(3):
        x0 = 70+i*184
        tile = Image.new('RGB',(27*zoom,42*zoom),'#353943')
        pen = ImageDraw.Draw(tile)
        for (x,y) in pigment.keys() | strike | hurt:
            color = pigment.get((x,y))
            if i==2:
                if (x,y) in strike and not color: color=red
                elif (x,y) in hurt and not color: color=orange
                elif color and (x,y) not in hurt: color=pink
                if (x,y)==(8,-19) and v=='after': color=yellow
            if color:
                left, top = (x+13)*zoom, (y+39)*zoom
                pen.rectangle((left,top,left+zoom-1,top+zoom-1),fill=color)
        if i==1:
            r = next(r for r in logs[v] if r['distance']==64)['firstActive']['attacker']
            for boxes,color in [(r['hurt'],blue),(r['attack'],red)]:
                for b in boxes:
                    left,top = (b['x']-r['x']+13)*zoom,(b['y']-r['y']+39)*zoom
                    pen.rectangle((left,top,left+b['w']*zoom-1,top+b['h']*zoom-1), outline=color,width=2)
        sheet.paste(tile,(x0,y0))
    for x,y in sorted(pigment.keys() | strike | hurt,key=lambda p:(p[1],p[0])):
        rows.append([v,7,x,y,int((x,y) in pigment),int((x,y) in strike),int((x,y) in hurt)])
    print(v, 'strike on art',len(strike & pigment.keys()),'/',len(strike),'strike on air',sorted(strike-pigment.keys()),
          'hurt on air',len(hurt-pigment.keys()),'art outside hurt',len(pigment.keys()-hurt))
for x,y,text,c in [(70,559,'빨강  빈 공격 칸',red),(288,559,'주황  빈 피격 칸',orange),
                    (70,586,'분홍  피격 밖 실루엣',pink),(288,586,'노랑  새로 맞닿은 주먹 끝 1px',yellow)]:
    label(draw,(x,y),text,fill=c)
sheet.save(HERE/'first-active.png')
with (HERE/'f7-pixels.tsv').open('w',newline='') as f:
    w=csv.writer(f,delimiter='\t',lineterminator='\n')
    w.writerow(['version','frame','forward dx','floor dy','opaque','attack','hurt'])
    w.writerows(rows)

# Anatomical landmarks are foot-relative. The audit measured the old joints by
# eye; retain those estimates and mark the corresponding folds on the new sheet.
audit = HERE.parent / 'fighter-proportions'
old = Image.open(audit/'original/danwoo.png').convert('RGBA')
new = Image.open(HERE.parents[1]/'docs/art/sd/danwoo-lp.png').convert('RGBA')
poses = ['idle_0','lp_0','lp_1']
joints = ['골반≈','무릎≈','장화 입구']
with (audit/'landmarks.csv').open() as f:
    marks = {(r['sprite'],r['landmark (≈ estimated)']): (int(r['foot dx']),int(r['foot dy']))
             for r in csv.DictReader(f)}
new_joints = [[(-1,-10),(1,-8),(2,-5)], [(-1,-10),(2,-8),(4,-5)]]
sheet = Image.new('RGB',(565,574),bg)
draw = ImageDraw.Draw(sheet)
for i,name in enumerate(poses):
    origin = 42+88*i
    shoe = new.crop((origin+[1,-1,1][i],55,origin+[1,-1,1][i]+8,63))
    assert shoe.tobytes() == old.crop((43,55,51,63)).tobytes()
    label(draw,(88+i*161,5),name,bold)
    for j, reference in enumerate([old,new]):
        cell = reference.crop((i*88,0,(i+1)*88,72))
        bbox = cell.getbbox()
        eye = min(y for y in range(bbox[1],bbox[1]+17) for x in range(36,49)
                  if cell.getpixel((x,y)) == (28,20,30,255))
        assert bbox[3]-bbox[1] == [[41,34,33],[41,38,36]][j][i]
        assert eye-bbox[1] == (11 if (j,i)==(0,2) else 10)
        if i==0:
            assert cell.tobytes() == old.crop((0,0,88,72)).tobytes()
        tile = cell.crop((27,18,58,65)).resize((155,235),Image.Resampling.NEAREST)
        x,y = 68+i*162, 38+j*244
        sheet.paste(tile,(x,y),tile)
        if i==0:
            label(draw,(4,y+95),labels[j])
        points = [marks['danwoo.'+name,k] for k in joints] if j==0 or i==0 else new_joints[i-1]
        for (dx,dy), color in zip(points,[green,yellow,'#78c4ff']):
            cx,cy=x+(15+dx)*5+2,y+(43+dy)*5+2
            draw.rectangle((cx-2,cy-2,cx+2,cy+2),outline=color,width=1)
for i,(t,c) in enumerate(zip(['골반 중심 (추정)','앞 무릎 (추정)','앞 장화 입구'],[green,yellow,'#78c4ff'])):
    label(draw,(68+i*162,535),t,fill=c)
sheet.save(HERE/'landmarks.png')
