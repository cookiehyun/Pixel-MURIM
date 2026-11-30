"""Inspect actual runtime sprites on light/dark mattes and verify the installed PNG/atlas/rebuild."""
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
HI = ROOT / 'web/data/hi'
CAP, REBUILT = map(Path,sys.argv[1:3])
sys.path.insert(0,str(ROOT/'tools'))
from sd_matte import MATTE

folder=OUT/'outline'
folder.mkdir(exist_ok=True)
catalogs=[{r['name']:r for r in json.loads((CAP/v/'catalog.json').read_text())} for v in ['before','after']]
manifest={p[0]:p for line in (HI/'manifest.txt').read_text().splitlines()
          if (p:=line.split()) and len(p)==5 and p[-1]=='fight'}
placements={p[0]:list(map(int,p[1:])) for line in (HI/'atlas.txt').read_text().splitlines() if (p:=line.split())}
atlases={}
for k in {row[0] for row in placements.values()}:
    atlases[k]=Image.open(HI/f'atlas_{k}.png').convert('RGBA')
names=sorted(set(catalogs[0])|set(catalogs[1]))
groups=defaultdict(list)
for name in names:
    groups[name.split('.')[0]].append(name)


def runtime(r):
    a=np.array(r['px']).reshape(r['h'],r['w'])
    return Image.fromarray(np.stack((a & 255,(a>>8)&255,(a>>16)&255,(a>=0)*255),axis=2).astype('uint8'))


def equal_visible(a,b):
    a,b=np.asarray(a),np.asarray(b)
    return a.shape==b.shape and np.array_equal(a[:,:,3],b[:,:,3]) and np.array_equal(a[a[:,:,3]>0],b[b[:,:,3]>0])


def kind(n):
    if n.endswith('__fx') or n.startswith('fx.') or '_fx/' in ' '.join(manifest.get(n,[])):
        return 'effect'
    return 'PNG' if n in manifest else 'classic'


font=ImageFont.truetype('DejaVuSansMono.ttf',11)
index=[]; table=[]
for kit,ids in groups.items():
    # Two backgrounds per version. Preserve the same pivot and pixel size for each four-way comparison.
    for start in range(0,len(ids),24):
        batch=ids[start:start+24]
        source=[cat[n] for n in batch for cat in catalogs if n in cat]
        ax=max(r['ax'] for r in source)+3; ay=max(r['ay'] for r in source)+2
        w=max(55,ax+max(r['w']-r['ax'] for r in source)+3)
        h=max(43,ay+max(r['h']-r['ay'] for r in source)+3)
        page=Image.new('RGB',(3*(w*4+4),math.ceil(len(batch)/3)*(h+20)+22),'#333842')
        draw=ImageDraw.Draw(page)
        draw.text((3,2),f"{kit}  |  each ID: baseline dark/light, corrected dark/light  |  1 image pixel = 1 game pixel",font=font)
        for j,n in enumerate(batch):
            x=j%3*(w*4+4);y=22+j//3*(h+20)
            draw.text((x+1,y),n.split('.')[1]+'  '+kind(n),font=font)
            for i,cat in enumerate(catalogs):
                for t,color in enumerate(['#262730','#e6e4e0']):
                    x0=x+(2*i+t)*w; y0=y+15
                    draw.rectangle((x0,y0,x0+w-1,y0+h-1),fill=color)
                    if n in cat:
                        r=cat[n];im=runtime(r)
                        page.paste(im,(x0+ax-r['ax'],y0+ay-r['ay']),im)
        fn=f'{kit}-{start//24+1}.png'
        page.save(folder/fn,optimize=True)
        index.append(f'<a href="{fn}">{kit} {start//24+1}</a>')
    for n in ids:
        before,after=(c.get(n) for c in catalogs)
        status='removed overlay' if after is None else 'same'
        if before and after and (before['px']!=after['px'] or (before['ax'],before['ay'])!=(after['ax'],after['ay'])):
            status='edited'
        count=''
        if n in manifest and after:
            _,f,x,y,_=manifest[n]
            im=Image.open(HI/f).convert('RGBA'); k,l,t,w,h=placements[f]
            assert equal_visible(im,atlases[k].crop((l,t,l+w,t+h))),n
            assert equal_visible(im,runtime(after)),n
            assert (int(x),int(y))==(after['ax'],after['ay']),n
            count='PNG = atlas = browser'
            owner=Path(f).parent.name
            if owner.endswith('_f') and owner[:-2] in MATTE:
                c=owner[:-2]; dest=REBUILT/c/Path(f).name
                assert equal_visible(im,Image.open(dest).convert('RGBA')),(c,n)
                anchors={r[0]:r[1:] for line in (dest.parent/'anchors.txt').read_text().splitlines() if (r:=line.split())}
                assert anchors[dest.stem]==[x,y],n
                count+=' = rebuilt'
        table.append([kit,n,kind(n),status,count])
with (folder/'index.csv').open('w') as f:
    writer=csv.writer(f,lineterminator="\n");writer.writerow(['kit','sprite','layer','before/after','pixel identity']);writer.writerows(table)
(folder/'index.html').write_text('<!doctype html><meta charset="utf-8"><title>원본 도트와 외곽</title><h1>대전 도트 외곽</h1><p>각 ID를 수정 전 어두움·밝음, 수정 후 어두움·밝음 순으로 원본 배율에 배치했다. effect는 별도 이펙트다.</p>'+' · '.join(index))
print(len(names),'runtime IDs',Counter(row[3] for row in table),Counter(row[4] for row in table))

# Compare every non-redrawn body to a clean pass over the baseline. This also
# checks the unmodified costume/blade pixels, not just the set of rejected hues.
from tempfile import TemporaryDirectory
from sd_matte import clean

authored={f'{p[1]}.{pose}' for line in (ROOT/'tools/sd_sheets.txt').read_text().splitlines()
          if (p:=line.split()) and p[0]=='@strip' for pose in p[3].split(',') if pose!='-'}
totals=defaultdict(Counter)
with TemporaryDirectory() as work:
    tmp=Path(work)/'sprite.png'
    for n in names:
        if n not in manifest or not manifest[n][1].split('/')[1].endswith('_f'): continue
        kit=n.split('.')[0];a,b=(cat[n] for cat in catalogs)
        totals[kit]['body IDs']+=1
        if n not in authored:
            runtime(a).save(tmp)
            count=clean(kit,tmp)
            assert equal_visible(Image.open(tmp),runtime(b)),n
            totals[kit]['unchanged poses checked']+=1
            totals[kit]['removed matte pixels in unchanged poses']+=count
        runtime(b).save(tmp)
        assert clean(kit,tmp)==0,n
with (folder/'matte.csv').open('w') as f:
    fields=['body IDs','unchanged poses checked','removed matte pixels in unchanged poses']
    w=csv.writer(f,lineterminator="\n"); w.writerow(['kit',*fields]);w.writerows([kit,*[r[k] for k in fields]] for kit,r in totals.items())

out=Image.new('RGB',(800,304),'#333842'); draw=ImageDraw.Draw(out)
for row,kit in enumerate(['muyeong','baekmujin']):
    n=kit+'.idle_0'; old,new=(runtime(c[n]) for c in catalogs)
    mask=np.any(np.array(old)!=np.array(new),axis=2)
    for col,(im,color,legend) in enumerate([(old,'#e6e4e0','before / light'),(new,'#e6e4e0','after / light'),
                      (old,'#262730','before / dark'),(new,'#262730','after / dark'),(new,'#262730',f'{mask.sum()} corrected')]):
        x0=col*160;y0=row*152
        draw.text((x0+2,y0+1),kit+' '+legend,font=font);draw.rectangle((x0,y0+18,x0+158,y0+150),fill=color)
        art=im.resize((im.width*3,im.height*3),Image.Resampling.NEAREST)
        x=x0+16;y=y0+22;out.paste(art,(x,y),art)
        if col==4:
            for yy,xx in zip(*np.nonzero(mask)):
                draw.rectangle((x+xx*3,y+yy*3,x+xx*3+2,y+yy*3+2),fill='#ffb230')
out.save(folder/'idle-detail.png',optimize=True)
