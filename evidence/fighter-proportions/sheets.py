"""Build audit plates from the very pixels observed by capture.cjs; write only to evidence."""
from pathlib import Path
from collections import defaultdict
import csv, json, hashlib
from PIL import Image, ImageDraw, ImageFont

HERE=Path(__file__).resolve().parent
DATA=HERE.parents[1]/'web/data'
def out(p):
    f=HERE/p
    f.parent.mkdir(exist_ok=True,parents=True)
    return f
def table(p,header,rows):
    with out(p).open('w',newline='') as f:
        w=csv.writer(f,lineterminator="\n");w.writerow(header);w.writerows(rows)
def family(s):
    return s.split('.')[0].replace('danwoo_chp','danwoo').replace('cheolsanrg','cheolsan').removesuffix('sw')
def classic(kit):
    lines=(DATA/(kit+'.txt')).read_text().splitlines();pal={};frames={}
    for i,s in enumerate(lines):
        p=s.split()
        if not p:continue
        if p[0]=='PAL':pal[p[1]]=tuple(bytes.fromhex(p[2]))+(255,)
        if p[0]!='SPRITE':continue
        _,key,w,h,ax,ay=p
        im=Image.new('RGBA',(int(w),int(h)))
        im.putdata([pal.get(c,(0,0,0,0)) for row in lines[i+1:i+1+int(h)] for c in row[:int(w)]])
        frames[kit+'.'+key]=im
    return frames

d=json.loads((HERE/'capture.json').read_text())
assets={a['name']:a for a in d['assets'] if not a['name'].endswith('__fx')}
manifest={p[0]:p for s in (DATA/'hi/manifest.txt').read_text().splitlines() if (p:=s.split()) and p[0] in assets}
uses=defaultdict(set);declared=defaultdict(set)
for r in d['log']:
    for q in r['seq']:uses[q['sprite']].add(f"{r['c']}/{r['form']}/{r['move']}/{q['phase']}")
for m in d['moves']:
    for phase in ['pre','act','rec']:
        for k in m[phase]:declared[k].add(m['name']+'/'+phase)
legacy={};pixel={};origins={};cell={};rows=[]
for k,a in assets.items():
    kit=k.split('.')[0]
    if a['hi']:
        source='hi/'+manifest[k][1];im=Image.open(DATA/source).convert('RGBA')
    else:
        if kit not in legacy:legacy[kit]=classic(kit)
        im=legacy[kit][k];source=kit+'.txt#'+k.split('.')[1]
    assert im.size==(a['w'],a['h']),k
    h=2166136261
    for r,g,b,alpha in im.getdata():
        h=((h^(r+256*g+65536*b if alpha>=128 else 0xffffffff))*16777619)&0xffffffff
    assert h==a['hash'],k
    pixel[k]=im;origins[k]=source

W,H,AX,AY=88,72,42,61
def tile(k):
    im=Image.new('RGBA',(W,H))
    a=assets[k];x,y=AX-a['ax'],AY-a['ay'];b=pixel[k].getbbox()
    assert x+b[0]>=0 and y+b[1]>=0 and x+b[2]<=W and y+b[3]<=H,k
    im.alpha_composite(pixel[k],(x,y));return im
chars=list(dict.fromkeys(r['c'] for r in d['log']))
for c in chars:
    names=[k for k in assets if family(k)==c]
    order=list(dict.fromkeys(q['sprite'] for r in d['log'] if r['c']==c for q in r['seq'] if q['sprite'] in names))
    order+=sorted(k for k in names if k not in order)
    tiles=[];aliases=[];seen={}
    for k in order:
        t=tile(k);uid=hashlib.sha256(t.tobytes()).digest()
        if uid not in seen:
            seen[uid]=len(tiles);tiles.append(t);aliases.append([])
        i=seen[uid];aliases[i].append(k);cell[k]=[c,i%8*W,i//8*H]
    atlas=Image.new('RGBA',(8*W,((len(tiles)+7)//8)*H))
    plates=Image.new('RGB',(8*W*2,((len(tiles)+7)//8)*(H*2+26)),'#34363e');draw=ImageDraw.Draw(plates)
    for i,t in enumerate(tiles):
        x,y=i%8*W,i//8*H;atlas.alpha_composite(t,(x,y));px=x*2;py=i//8*(H*2+26)
        draw.line((px+4,py+2*AY+2,px+2*W-4,py+2*AY+2),fill='#626571')
        draw.line((px+2*AX,py+2*AY-5,px+2*AX,py+2*AY+7),fill='#f4cda4')
        im=t.resize((W*2,H*2),Image.Resampling.NEAREST);plates.paste(im,(px,py),im)
        label=aliases[i][0];draw.text((px+4,py+2*H),label,fill='white')
        draw.text((px+4,py+2*H+12),('observed' if any(uses[k] for k in aliases[i]) else 'source only')+(' +alias' if len(aliases[i])>1 else ''),fill='#cad1db')
    atlas.save(out('atlas/'+c+'.png'));plates.save(out('compare/'+c+'.png'))
    strip=Image.new('RGBA',(3*W,H))
    for j,pose in enumerate(['idle_0','lp_0','lp_1']):
        strip.alpha_composite(tile(c+'.'+pose),(j*W,0))
    strip.save(out('original/'+c+'.png'))
    editable=out('edit/'+c+'.png')
    if not editable.exists():strip.save(editable)
for k,a in assets.items():
    x0,y0,x1,y1=pixel[k].getbbox()
    rows.append([k,origins[k],a['ax'],a['ay'],a['scale'],x1-x0,y1-y0,y1-1-a['ay'],a['fx'] or '',*cell[k],
                 '실측' if uses[k] else '원본만',' | '.join(sorted(uses[k])),' | '.join(sorted(declared[k]))])
table('sources.csv',['sprite','web/data source','anchorX','anchorY','screen pixels / dot','opaque W','opaque H','lowest y from anchor','overlay','sheet','cell x','cell y','status','runtime uses','declared uses'],rows)
groups=[]
for r in d['log']:
    f=1;seq=[]
    for q in r['seq']:
        seq.append(f"{f}–{f+q['n']-1}F {q['phase']} {q['sprite']}");f+=q['n']
    groups.append([r['c'],r['form'],r['move'],f-1,' → '.join(seq)])
table('transitions.csv',['캐릭터','세트','동작','관측 F','60Hz 순서'],groups)
data=json.dumps({'cell':cell,'log':d['log'],'W':W,'H':H,'AX':AX,'AY':AY},ensure_ascii=False,separators=(',',':'))
(HERE/'index.html').write_text((HERE/'viewer.template').read_text().replace('/*TRACE*/',data))
# A move-by-move lookup, including frames briefly returned by the cinematic path.
attack_names='lp hp lk hk clp chp clk chk jp jk ovh throw sp1 sp2 super'.split()
lines=['# 공격별 표시 원본', '', '각 칸은 해당 구간에 화면에 나온 본체의 순서다. 잡기·연출 상태는 별도 열에 실었다. 전체 프레임 번호와 같은 그림의 유지 시간은 [전환표](transitions.csv)에 있다.', '']
for c in chars:
    for form in dict.fromkeys(r['form'] for r in d['log'] if r['c']==c):
        lines+=['## '+c+' · '+form,'','| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |','|---|---|---|---|---|']
        for r in d['log']:
            if (r['c'],r['form'])!=(c,form) or r['move'] not in attack_names:continue
            cells=[]
            for phase in ['준비','활성','회복','throw']:
                sequence=[]
                for q in r['seq']:
                    if q['phase']!=phase:continue
                    k=q['sprite'].removeprefix(c+'.')
                    if not sequence or sequence[-1]!=k:sequence.append(k)
                cells.append(' → '.join(sequence) or '—')
            assert any(q['mv'].endswith('.'+r['move']) for q in r['seq']),(c,form,r['move'])
            lines+=['| '+' | '.join([r['move'],*cells])+' |']
        lines+=['']
out('moves.md').write_text('\n'.join(lines).rstrip()+'\n')
