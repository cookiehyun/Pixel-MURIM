"""Render plates from unscaled Chromium canvas captures at matched world coordinates."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
root = Path(sys.argv[1])
fighters = ('cheolsan', 'danwoo', 'seolhwa')
names = dict(zip(fighters, ('철산', '단우', '설화')))
phases = ('대기', '준비', '뻗기', '회복', '대기 복귀')
logs = {v: json.loads((HERE / f'{v}.json').read_text()) for v in ('before', 'after')}
bg, fg, dim = '#18232b', '#f1f3ef', '#b6c7ca'
cyan, yellow, red, green = '#63e6eb', '#ffcd54', '#ff826a', '#a0e092'
near = Image.Resampling.NEAREST


def label(image, x, y, text, size=17, color=fg, bold=False):
    weight = 'Bold' if bold else 'Regular'
    font = ImageFont.truetype(f'NotoSansCJK-{weight}.ttc', size, index=1)
    ImageDraw.Draw(image).text((x,y), text, font=font, fill=color, anchor='lt')


def example(v, c, distance, face=1):
    trials = next(r['examples'] for r in logs[v] if r['character']==c and r['face']==face)
    return next(t for t in trials if t['distance']==distance)


def capture(v, c, file, box, zoom=1):
    # World pixels are rendered at 3x by the game. Zoom only by integer multiples.
    with Image.open(root/v/c/file) as im:
        cut = im.convert('RGB').crop(tuple(n*3 for n in box))
    return cut.resize((cut.width*zoom, cut.height*zoom), near)


def actor(v, c, frame, zoom=1):
    return capture(v,c,f'film-{frame+12:02}.png',(76,44,116,92),zoom)


def change_frames(v,c):
    changes = example(v,c,64)['transitions']
    assert [r['pose'].split('.')[-1] for r in changes] == ['idle_0','lp_0','lp_1','lp_0','idle_0']
    return [0] + [r['frame'] for r in changes[1:]]


def floor_mark(im,x,y):
    pen=ImageDraw.Draw(im)
    pen.line((x-7,y,x+7,y),fill=cyan)
    pen.line((x,y-2,x,y+3),fill=cyan)


def triptych():
    # Each column comes from its own match, with identical seed, positions and input frame.
    clocks={c:change_frames('after',c) for c in fighters}
    with tempfile.TemporaryDirectory() as tmp:
        frames=[]
        for i in range(48):
            f=i-12
            im=Image.new('RGB',(752,397),bg)
            label(im,12,10,'제자리 약손',23,bold=True)
            label(im,492,16,f'동시 A 입력 1F     /     현재 {f}F',17,dim)
            for j,c in enumerate(fighters):
                x=8+248*j
                label(im,x+3,47,names[c],19,bold=True)
                phase=max((k for k,t in enumerate(clocks[c]) if t<=f),default=0)
                label(im,x+115,48,phases[phase],16,dim)
                im.paste(actor('after',c,f,2),(x,74))
                floor_mark(im,x+120,74+44*6+8)
            label(im,12,372,'훈련 캔버스   ·   세 화면 모두 1도트 = 6px   ·   발 원점 y = 88',15,dim)
            frames.append(im)
            im.save(Path(tmp)/f'{i:02}.png')
        durations=[round((i+1)*1000/60)-round(i*1000/60) for i in range(48)]
        frames[0].save(HERE/'three-jabs.webp',save_all=True,append_images=frames[1:],loop=0,
                       lossless=True,duration=durations)
        # Even video dimensions for 4:2:0 encoders.
        subprocess.run(['ffmpeg','-v','error','-y','-stream_loop','2','-framerate','60','-i',
                        str(Path(tmp)/'%02d.png'),'-frames:v','144','-vf','pad=iw:398',
                        '-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',
                        str(HERE/'three-jabs.mp4')],check=True)

    plate=Image.new('RGB',(832,1026),bg)
    label(plate,15,12,'철산 · 단우 · 설화   /   서서 약손',26,bold=True)
    label(plate,15,49,'동일 발 원점과 6배율. 각자의 첫 활성 프레임에서 팔과 몸의 비율을 비교한다.',17,dim)
    for j,c in enumerate(fighters):
        x=85+248*j
        label(plate,x+3,87,names[c],22,bold=True)
        for k,frame in enumerate(clocks[c][:3]):
            y=120+300*k
            plate.paste(actor('after',c,frame,2),(x,y))
            floor_mark(plate,x+120,y+44*6+8)
            label(plate,x+6,y+5,f'{frame}F',16)
            if j==0:
                label(plate,14,y+128,phases[k],21,bold=True)
    plate.save(HERE/'three-poses.png')


def changes():
    plate=Image.new('RGB',(834,1018),bg)
    label(plate,14,12,'대기에서 대기까지   /   기준판과 제자리 약손',24,bold=True)
    label(plate,14,49,'같은 발 원점 · 모두 3배율 · 헛침을 사용해 히트스톱 없이 비교',16,dim)
    for k,t in enumerate(phases):
        label(plate,147+138*k,83,f'{t}   {change_frames("after","danwoo")[k]}F',15)
    for j,(c,v) in enumerate([(c,v) for c in fighters[1:] for v in ('before','after')]):
        y=120+164*j
        label(plate,14,y+47,names[c],21,bold=True)
        label(plate,14,y+77,'수정 전' if v=='before' else '수정 후',17,dim)
        for k,f in enumerate(change_frames(v,c)):
            x=145+138*k
            plate.paste(actor(v,c,f),(x,y))
            floor_mark(plate,x+60,y+44*3+5)
    label(plate,14,793,'설화 얼굴 확대',21,bold=True)
    label(plate,216,797,'양옆의 청록 눈금은 대기 눈높이. 준비의 두 눈점 위와 옆에 살색이 보인다.',14,dim)
    for phase,(name,f) in enumerate(zip(phases[:3],(0,1,7))):
        for j,v in enumerate(('before','after')):
            x=18+phase*272+j*122
            label(plate,x,837,name+(' 전' if j==0 else ' 후'),16)
            tile=capture(v,'seolhwa',f'film-{f+12:02}.png',(89,50,106,72),2)
            plate.paste(tile,(x,867))
            draw=ImageDraw.Draw(plate)
            eye_y=867+(88-29-50)*6+2
            draw.line((x-4,eye_y,x+2,eye_y),fill=cyan)
            draw.line((x+99,eye_y,x+105,eye_y),fill=cyan)
    plate.save(HERE/'before-after.png')


def contact():
    plate=Image.new('RGB',(875,906),bg)
    label(plate,14,12,'최대 거리 7F   /   첫 피해 적용 직전',25,bold=True)
    label(plate,14,54,'주황선  공격',16,red)
    label(plate,162,54,'연두선  단우 피격',16,green)
    label(plate,384,54,'노랑 테두리  판정 교차',16,yellow)
    label(plate,639,54,'청록점  양쪽 손 도트 중첩',16,cyan)
    for k,(c,face) in enumerate([(c,f) for c in fighters[1:] for f in (1,-1)]):
        y=92+202*k
        dist=15 if c=='danwoo' else 22
        f=f'{"right" if face==1 else "left"}-{dist}.png'
        label(plate,14,y,names[c]+(' →' if face==1 else ' ←'),22,bold=True)
        label(plate,14,y+30,f'{dist}px',18,dim)
        for j,(version,plain) in enumerate([('after',True),('before',False),('after',False)]):
            e=example(version,c,dist,face)
            snap=e['snapshot']
            mid=(snap['attacker']['x']+snap['target']['x'])//2
            cx=98+j*259
            label(plate,cx,y+(2 if j else 0),['수정 후 원본 화면','수정 전 · 손 확대','수정 후 · 손 확대'][j],16)
            if plain:
                plate.paste(capture(version,c,f,(mid-28,42,mid+28,92)), (cx,y+32))
                continue
            # Zoom the actual framebuffer. Draw each world-pixel intersection in place.
            scale=9
            left,top=mid-13,57
            tile=capture(version,c,f,(left,top,left+26,top+17),scale//3)
            draw=ImageDraw.Draw(tile)
            def rect(x,y,w,h,color,width):
                x=(x-left)*scale
                y=(y-top)*scale
                draw.rectangle((x,y,x+w*scale-1,y+h*scale-1),outline=color,width=width)
            for boxes,color in [(snap['target']['hurt'],green),(snap['attack'],red)]:
                for b in boxes:
                    rect(b['x'],b['y'],b['w'],b['h'],color,1)
            for p in snap['intersect']:
                rect(p['x'],p['y'],1,1,yellow,2)
            for p in snap['handEdge']:
                if p['x']==p['otherX']:
                    x=(p['x']-left)*scale+3
                    yy=(p['y']-top)*scale+3
                    draw.rectangle((x,yy,x+2,yy+2),fill=cyan)
            plate.paste(tile,(cx,y+32))
    plate.save(HERE/'contact.png')


def pose_boxes():
    shapes={v:json.loads((HERE/f'geometry-{v}.json').read_text()) for v in logs}
    plate=Image.new('RGB',(802,537),bg)
    label(plate,14,12,'준비와 첫 활성   /   본체와 기존 판정',24,bold=True)
    label(plate,14,54,'연두선  피격',16,green)
    label(plate,194,54,'주황선  공격',16,red)
    label(plate,363,54,'분홍점  피격 밖 본체',16,'#ff9fc1')
    label(plate,593,54,'노란점  빈 공격 칸',16,yellow)
    for i,(frame,v) in enumerate([(f,v) for f in (1,7) for v in logs]):
        x=76+181*i
        label(plate,x,93,f'{frame}F   '+('수정 전' if v=='before' else '수정 후'),17)
        for j,c in enumerate(fighters[1:]):
            row=next(r for r in shapes[v][c] if r['from']<=frame<=r['to'])
            tile=capture(v,c,f'film-{frame+12:02}.png',(81,44,111,92))
            tile=tile.resize((120,192),near)
            draw=ImageDraw.Draw(tile)
            for boxes,color in [(row['hurt'],green),(row['attack'],red)]:
                for b in boxes:
                    l,t=(b['x']-81)*4,(b['y']-44)*4
                    draw.rectangle((l,t,l+b['w']*4-1,t+b['h']*4-1),outline=color)
            for dots,color in [(row['uncovered'],'#ff9fc1'),(row['emptyAttack'],yellow)]:
                for dx,dy in dots:
                    draw.point(((15+dx)*4+1,(44+dy)*4+1),fill=color)
            y=133+j*200
            plate.paste(tile,(x,y))
            if i==0:
                label(plate,10,y+75,names[c],18,bold=True)
    plate.save(HERE/'pose-boxes.png')


if __name__=='__main__':
    triptych()
    changes()
    contact()
    pose_boxes()
