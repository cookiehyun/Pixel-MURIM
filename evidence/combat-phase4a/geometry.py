"""Build foot-relative boxes from the shipped SD art. Run from the repo root."""
import json
import re
from pathlib import Path
from PIL import Image, ImageDraw

root = Path('web/data')
# Artist annotations in source PNG pixels, top-left origin. The first polygon
# follows the steel including its dark outline. Other polygons are exposed
# fittings/grip. Silhouette clipping preserves holes, gloves and sleeve edges.
parts = {
    'idle_0': [[(20,0),(39,0),(39,14),(25,14),(24,12),(20,12)], [(19,19),(21,19),(21,25),(19,25)]],
    'idle_1': [[(20,0),(39,0),(39,15),(25,15),(24,13),(20,11)], [(19,20),(21,20),(21,25),(19,25)]],
    'walk_0': [[(22,0),(39,0),(39,14),(26,14),(25,12),(22,12)], [(20,20),(22,20),(22,24),(20,24)]],
    'walk_1': [[(20,0),(39,0),(39,14),(25,14),(24,12),(20,10)], [(19,19),(21,19),(21,24),(19,24)]],
    'walk_2': [[(20,0),(39,0),(39,15),(25,15),(24,13),(20,11)], [(19,20),(21,20),(21,25),(19,25)]],
    'walk_3': [[(20,0),(39,0),(39,14),(25,14),(24,12),(20,10)], [(19,19),(21,19),(21,24),(19,24)]],
    'crouch': [[(19,0),(28,0),(28,15),(18,15),(16,14)], [(16,22),(18,22),(18,27),(16,27)]],
    'jump': [[(20,0),(29,0),(29,14),(22,14),(19,12)]],
    'guard': [[(20,0),(27,0),(27,18),(20,17)], [(18,18),(25,18),(25,20),(18,20)], [(20,27),(22,27),(22,34),(20,32)]],
    'cguard': [[(20,0),(26,0),(26,18),(20,17)], [(18,18),(25,18),(25,20),(18,20)], [(20,25),(22,25),(22,28),(20,28)]],
    'lp_0': [[(22,16),(34,16),(34,19),(22,19)], [(20,21),(22,21),(22,24),(20,24)]],
    'lp_1': [[(31,12),(42,12),(42,15),(30,15),(30,14),(31,13)], [(24,16),(26,16),(26,20),(24,20)]],
    'hp_0': [[(12,0),(24,0),(24,12),(17,12)], [(21,18),(24,18),(23,23),(20,23)]],
    'hp_a': [[(5,0),(20,0),(18,10),(14,11),(5,7)], [(18,16),(21,16),(21,21),(18,20)]],
    'hp_1': [[(30,19),(31,19),(40,24),(40,30),(36,30),(29,22),(28,20)], [(25,19),(26,20),(26,22),(23,22),(23,20)]],
    'hp_2': [[(24,23),(33,29),(33,34),(30,34),(22,25),(22,24)], [(18,23),(20,23),(20,26),(18,26)]],
    'hp_3': [[(20,0),(36,0),(36,18),(24,17),(22,15),(20,13)], [(20,21),(23,21),(23,23),(20,23)]],
}
manifest = {p[0]: p for line in (root/'hi/manifest.txt').read_text().splitlines() if (p:=line.split())}

def rectangles(mask, ax, ay):
    boxes = []
    prior = {}
    for y in range(mask.height):
        current = {}
        x = 0
        while x < mask.width:
            if not mask.getpixel((x,y)):
                x += 1
                continue
            start = x
            while x < mask.width and mask.getpixel((x,y)):
                x += 1
            span = (start,x)
            if span in prior:
                box = prior[span]
                box[3] += 1
            else:
                box = [start-ax,y-ay,x-start,1]
                boxes.append(box)
            current[span] = box
        prior = current
    return boxes

profile = dict(fight60Only=True,frames={m:dict(startup=9,active=6,recovery=r) for m,r in [('lp',13),('hp',22)]},
               shapes={},poses={},evades={},moves={},spriteHurt={})
sheet = Image.new('RGB',(5*210,4*229),'#4a4854')
draw = ImageDraw.Draw(sheet)
for index,(pose,polys) in enumerate(parts.items()):
    name='muyeong.'+pose
    _,source,ax,ay,_=manifest[name]
    im=Image.open(root/'hi'/source).convert('RGBA')
    body=im.getchannel('A')
    blade=Image.new('L',im.size)
    ImageDraw.Draw(blade).polygon(polys[0],fill=255)
    for poly in polys:
        ImageDraw.Draw(body).polygon(poly,fill=0)
    for y in range(im.height):
        for x in range(im.width):
            if not im.getpixel((x,y))[3]:
                blade.putpixel((x,y),0)
    ax,ay=int(ax),int(ay)
    profile['spriteHurt'][name]=rectangles(body,ax,ay)
    if pose in ('lp_1','hp_1'):
        profile['moves'][pose[:2]]=[dict(group='strike',grade='mid',guard='either',
                                          boxes=rectangles(blade,ax,ay),**{'from':0})]
    # Inspection sheet: flesh/clothes green, steel red, fittings in source colours.
    for y in range(im.height):
        for x in range(im.width):
            tint=(68,235,136) if body.getpixel((x,y)) else (255,72,67) if blade.getpixel((x,y)) else None
            if tint:
                rgb=im.getpixel((x,y))
                im.putpixel((x,y),(*[(a+b)//2 for a,b in zip(rgb,tint)],255))
    im=im.resize((im.width*4,im.height*4),Image.Resampling.NEAREST)
    ox,oy=index%5*210,index//5*229
    sheet.paste(im,(ox,oy+18),im)
    draw.text((ox+2,oy+2),pose)
    draw.line((ox+ax*4-3,oy+18+ay*4,ox+ax*4+3,oy+18+ay*4),fill='yellow')
sheet.save(Path(__file__).with_name('poses.png'))
# Keep other fighters' hand-authored formatting.
file=root/'combat-profiles.json'
text=file.read_text()
formatted=json.dumps(profile,indent=2)
formatted=re.sub(r'\[\s*(-?\d+),\s*(-?\d+),\s*(\d+),\s*(\d+)\s*\]',r'[\1, \2, \3, \4]',formatted)
value=formatted.replace('\n','\n  ')
match=re.search(r'^  "muyeong":\s*',text,re.M)
if match:
    start=match.end()
    _,length=json.JSONDecoder().raw_decode(text[start:])
    text=text[:start]+value+text[start+length:]
else:
    start=text.rindex('}')
    text=text[:start].rstrip()+',\n  "muyeong": '+value+'\n'+text[start:]
file.write_text(text)
