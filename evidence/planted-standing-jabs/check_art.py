"""Check the editable strips, their installed sprites and every packed atlas entry."""
import io
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
HI = ROOT/'web/data/hi'
BASE = '63e42af7c4da8804de08203d5c4b47fec464d888'


def old_file(name):
    return subprocess.check_output(['git','show',f'{BASE}:web/data/hi/{name}'],cwd=ROOT)


def unpack(index, get_sheet):
    sheets, frames = {}, {}
    for line in index.splitlines():
        path, *fields = line.split()
        sheet, x, y, w, h = map(int, fields)
        if sheet not in sheets:
            sheets[sheet] = get_sheet(f'atlas_{sheet}.png').convert('RGBA')
        frames[path] = sheets[sheet].crop((x,y,x+w,y+h))
    return frames


def same(a,b):
    return a.size==b.size and a.tobytes()==b.tobytes()


before = unpack(old_file('atlas.txt').decode(),lambda n:Image.open(io.BytesIO(old_file(n))))
current = unpack((HI/'atlas.txt').read_text(),lambda n:Image.open(HI/n))
assert current.keys()==before.keys()
changed = {n for n in current if not same(current[n],before[n])}
assert changed=={f'sd/{c}_f/{n}.png' for c in ('danwoo','seolhwa') for n in ('lp_0','lp_1')}
for f,im in current.items():
    with Image.open(HI/f) as png:
        assert same(png.convert('RGBA'),im), f

manifest={}
for line in (HI/'manifest.txt').read_text().splitlines():
    parts=line.split()
    if len(parts)==5 and parts[-1]=='fight':
        name,path,ax,ay,_=parts
        manifest[name]=(path,int(ax),int(ay))

for c,height,eye_x,belt_y in [('danwoo',41,2,-17),('seolhwa',39,3,-16)]:
    with Image.open(ROOT/f'docs/art/sd/{c}-lp.png') as strip:
        cells = [strip.convert('RGBA').crop((i*88,0,i*88+88,72)) for i in range(3)]
    for frame,cell in zip(('idle_0','lp_0','lp_1'),cells):
        path,ax,ay=manifest[f'{c}.{frame}']
        world=Image.new('RGBA',(88,72))
        # Older idle PNGs carry a matte RGB value where alpha is zero.
        world.alpha_composite(current[path],(42-ax,61-ay))
        assert same(world,cell), f'{c}.{frame} anchor'
        left,top,right,bottom=cell.getchannel('A').getbbox()
        assert bottom-top==height
        assert same(cell.crop((0,44,88,72)),cells[0].crop((0,44,88,72))), 'belt, hips, boots or floor moved'
        for dy in (-29,-28):
            p=(42+eye_x,61+dy)
            assert cell.getpixel(p)==cells[0].getpixel(p)
            assert cell.getpixel(p)[:3]==((28,20,30) if c=='danwoo' else (7,1,1))
        if c=='seolhwa' and frame=='lp_0':
            for x,y in [(45,31),(44,32),(46,32),(44,33),(46,33)]:
                assert cell.getpixel((x,y))==(237,211,193,255)
        print(f'{c}.{frame}: height {height}, eye 29, belt {-belt_y}, anchor {ax},{ay}')
print(f'{len(current)} atlas entries verified; {len(changed)} edited, {len(current)-len(changed)} identical.')
