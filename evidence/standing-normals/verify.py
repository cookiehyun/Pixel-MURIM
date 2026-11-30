"""Compare the two browser runs. The inputs, collision rectangles and action frames must agree."""
import csv
import json
from pathlib import Path

OUT=Path(__file__).resolve().parent
load=lambda f: json.loads((OUT/f).read_text())
before,after=(load(f'{version}.json') for version in ('before','after'))
pre,post=(load(f'{version}-actions.json') for version in ('before','after'))
assert pre == post and len(post)==88
adv={(r['c'],r['m'],r['guard']):r['adv'] for r in post}
assert len(before)==len(after)==44


def compare(r,s):
    for k in ('active','idle','input','seq','hits','guards'):
        assert r[k]==s[k],(k,r[k],s[k])
    for where in ('first','st'):
        a,b=r[where],s[where]
        if a is None:
            assert b is None
            continue
        for field in ('f','pose','other','x','y','otherX','attack','hurt'):
            assert a[field]==b[field],(where,field)
        assert [p[:2] for p in a['overlaps']]==[p[:2] for p in b['overlaps']]


def damage(r):
    return sum(hp for _,hp in r['hits'])


records=[]; contacts=[]
for a,b in zip(before,after):
    c,m=b['c'],b['m']
    assert (c,m)==(a['c'],a['m'])
    for k in ('hit','whiff','guard'):
        compare(a[k],b[k])
    cases=b['cases']
    assert len(cases)==len(a['cases'])
    for o,r in zip(a['cases'],cases):
        assert (r['d'],r['face'])==(o['d'],o['face'])
        compare(o,r)
        if r['st']:
            results=[]
            for row in (o,r):
                st=row['st']; both=[(x,y) for x,y,a,b in st['overlaps'] if a and b]
                results.extend([len(st['overlaps']),len(both),both[:1],len(st['ink'])])
            contacts.append([c,m,r['face'],r['d'],r['st']['f'],damage(r),*results])
    whiff=b['whiff']; active=whiff['active']
    recovery=next(r['f'] for r in whiff['seq'] if r['phase']=='recovery')
    records.append([c,m,active,recovery-active,whiff['idle']-recovery+1,whiff['idle']+1,
                    damage(b['hit']),adv[c,m,False],adv[c,m,True],cases[0]['d'] if cases else ''])
    expected={('danwoo','lp'):(7,15,30),('seolhwa','lp'):(7,22,18),('muyeong','lp'):(10,37,25),
              ('muyeong','hp'):(10,33,85),('heukrimsw','hp'):(10,34,70)}
    if (c,m) in expected:
        first,edge,dmg=expected[c,m]
        assert whiff['active']==first
        for face in [-1,1]:
            for d,hit in [(edge,dmg),(edge+1,0)]+([(22,0)] if (c,m)==('danwoo','lp') else []):
                case=next(z for z in cases if z['face']==face and z['d']==d)
                assert damage(case)==hit
    if (c,m)==('hongryeon','hp'):
        assert b['hit']['hits']==[[10,80]]
        assert b['whiff']['layers']['hongryeon.hp_k']=={'f':16,'fx':None}
    if (c,m)==('hongryeon','hk'):
        assert b['whiff']['layers']['hongryeon.hk_1']=={'f':13,'fx':None}
        for z in cases:
            if z['d']==29: assert not z['hits'] and z['toe'][0]['f']==13
for file,columns,lines in [
    ('frames.csv',['kit','move','first active F','active length','recovery incl transition','next whiff action F','damage 14px','hit ADV 12px','guard ADV 12px','last hit px (swept)'],records),
    ('contacts.csv',['kit','move','face','distance','contact F','damage']+
     [v+' '+k for v in ['before','after'] for k in ['box overlap pixels','both painted in overlap','first such pixel','all overlapping sprite pixels']],contacts)]:
    with (OUT/file).open('w') as f:
        writer=csv.writer(f,lineterminator="\n");writer.writerow(columns);writer.writerows(lines)
print(f'{len(records)} moves/forms; {len(post)} paired jump measurements; {len(contacts)} left/right boundary contacts. Before/after combat traces match.')
