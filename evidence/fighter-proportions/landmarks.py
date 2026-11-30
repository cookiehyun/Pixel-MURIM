"""Manually read the visible fighter features in original PNG coordinates, top-left = 0,0."""
from sheets import *
# head (without topknot), eye, chin, collar, shoulder, belt, pelvis, lead
# knee, boot opening, grip/fist, toe. Joint centres under clothes are estimates.
marks={
'danwoo':[
'12,6 13,11 14,14 12,16 9,17 12,23 12,28 15,32 15,35 18,18 18,39',
'11,6 12,11 13,14 11,16 8,17 10,22 11,25 13,27 13,30 15,18 16,32',
'11,6 12,12 12,14 11,15 10,16 10,22 11,25 13,27 13,30 18,16 16,32'],
'seolhwa':[
'13,6 14,10 14,14 13,16 10,17 12,23 12,29 14,32 15,35 18,16 18,38',
'12,6 13,10 13,13 11,15 9,16 11,20 11,26 13,28 14,31 16,16 16,33',
'13,6 14,10 14,13 13,14 12,15 11,20 12,26 15,28 16,31 22,16 17,33'],
'cheolsan':[
'16,2 18,7 17,11 15,12 10,13 13,23 14,28 19,32 20,38 22,16 24,41',
'15,2 18,7 17,11 15,12 10,13 13,23 14,28 20,32 20,38 22,16 24,41',
'15,2 18,7 18,10 15,12 10,12 13,22 14,27 20,31 20,37 28,13 24,40'],
'muyeong':[
'15,2 16,7 16,11 14,12 11,14 14,21 14,28 18,32 18,35 21,16 21,39',
'13,2 15,8 15,12 13,13 11,14 14,22 14,28 17,31 17,33 19,18 21,36',
'18,3 20,7 20,10 17,12 15,13 15,20 15,23 22,24 21,29 28,13 25,33'],
'heukrim':[
'15,1 17,7 16,11 14,12 12,13 14,22 14,28 16,32 16,35 21,15 20,39',
'12,1 14,7 14,11 12,12 9,13 12,22 12,28 16,32 16,35 19,15 20,39',
'14,1 16,7 16,11 14,12 12,13 14,22 14,28 17,32 18,35 24,15 21,39'],
'hongryeon':[
'10,5 12,9 12,13 10,14 8,15 10,22 11,28 12,32 12,35 16,13 15,38',
'10,5 12,9 12,13 10,14 8,15 10,22 11,28 12,32 12,35 17,13 15,38',
'13,5 15,9 15,13 13,14 11,15 12,22 12,28 14,32 14,35 21,15 17,38'],
'cheonma':[
'12,7 13,12 13,16 12,17 9,18 12,25 12,30 15,33 16,37 17,19 19,40',
'14,7 15,12 14,15 13,17 10,18 12,25 12,30 15,33 16,37 17,19 18,40',
'13,7 14,11 14,15 12,16 10,17 12,24 13,29 16,32 16,36 22,17 19,39']}
# Distinct from the hand dot: exposed handle or pivot and farthest visible tip.
weapons={
'muyeong':[(20,21,35,5),(21,21,33,18),(25,19,42,13)],
'hongryeon':[(16,12,22,8),(17,12,22,9),(23,15,28,16)],
'heukrimsw':[(16,17,26,13),(18,17,26,13),(27,14,33,13)],
'cheonmasw':[(18,21,29,11),(22,20,37,15),(29,17,42,16)]}
# Armed stances use different source coordinates.
grips={'heukrimsw':[(15,16),(17,16),(25,14)],'cheonmasw':[(17,20),(21,19),(27,17)]}
def points(s):return [tuple(map(int,p.split(',')))for p in s.split()]
colors=['#ffe276','#ff6b84','#ffcba2','#60d9e2','#a4fcf2','#79d3ff','#9ca2ff','#c9a2ff','#f2c5f3','#8bec92','#e4ffe1']
labels=['머리통','눈','턱','목','어깨≈','띠','골반≈','무릎≈','장화 입구','주먹/쥔 손','발끝']
font=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',16,index=1)
poses=['idle_0','lp_0','lp_1']
records=[]
for c,ms in marks.items():
    plate=Image.new('RGB',(990,585),'#262a31');draw=ImageDraw.Draw(plate)
    for i,(name,s) in enumerate(zip(poses,ms)):
        k=c+'.'+name;a=assets[k];t=tile(k);x=i*330;P=points(s)
        # Fixed foot-aligned body crop, same source pixel scale throughout.
        crop=t.crop((AX-25,AY-50,AX+30,AY+3)).resize((330,318),Image.Resampling.NEAREST)
        plate.paste(crop,(x,60),crop);draw.text((x+12,15),name,font=font)
        ybase=60+50*6
        draw.line((x,ybase+6,x+329,ybase+6),fill='#69727f')
        for j,((sx,sy),color) in enumerate(zip(P,colors)):
            px=x+(25+sx-a['ax'])*6+3;py=ybase+(sy-a['ay'])*6+3
            draw.rectangle((px-2,py-2,px+2,py+2),fill=color)
            records.append([k,labels[j],sx,sy,sx-a['ax'],sy-a['ay']])
        # Eye-centred native pixels enlarged 9x, no marks over the face.
        ex,ey=P[1];face=pixel[k].crop((ex-9,ey-8,ex+9,ey+7)).resize((162,135),Image.Resampling.NEAREST)
        plate.paste(face,(x+78,382),face)
    for i,(label,col) in enumerate(zip(labels,colors)):
        x=10+(i%7)*139;y=528+(i//7)*25;draw.rectangle((x,y+5,x+7,y+12),fill=col);draw.text((x+12,y),label,font=font)
    plate.save(out('anatomy/'+c+'.png'))
# The exposed end of a grip is visible on Muyeong. For small blades and
# fans the handle/pivot continues under the hand, so those points are estimates.
heavy={
 'muyeong':[((20,16),(22,21),(14,1)),((27,16),(25,21),(38,27)),((22,21),(19,24),(32,33))],
 'heukrimsw':[((8,6),(7,7),(17,1)),((25,22),(27,24),(33,26)),((18,19),(20,18),(26,15))],
 'hongryeon':[((16,15),(16,13),(23,12)),((28,14),(30,14),(36,14)),((15,14),(16,12),(21,11))],
 'cheonmasw':[((21,17),(22,21),(14,1)),((26,19),(28,21),(38,29)),((21,24),(23,26),(30,37))]}
for c,ps in weapons.items():
    sheet=Image.new('RGB',(990,700),'#30343c');draw=ImageDraw.Draw(sheet)
    draw.text((10,3),'초록 = 쥔 손     파랑 = 손잡이 / 부채 축 (손에 가려진 점은 추정)     주황 = 끝',font=font)
    keys=poses+['hp_0','hp_1','hp_r' if c=='hongryeon' else 'hp_2']
    samples=[(grips[c][i] if c in grips else points(marks[c][i])[9],(hx,hy),(tx,ty)) for i,(hx,hy,tx,ty) in enumerate(ps)]+heavy[c]
    for i,(pose,sample) in enumerate(zip(keys,samples)):
        k=c+'.'+pose;a=assets[k]
        t=tile(k).crop((AX-22,AY-50,AX+33,AY+2)).resize((330,312),Image.Resampling.NEAREST)
        x=i%3*330;y=24+i//3*334;sheet.paste(t,(x,y+22),t);draw.text((x+8,y),pose,font=font)
        for label,(sx,sy),color in zip(['손','손잡이' if c=='muyeong' else '손잡이/축≈','끝'],sample,['#84f59b','#42c7ff','#ffac55']):
            assert pixel[k].getpixel((sx,sy))[3],(k,sx,sy)
            px=x+(22+sx-a['ax'])*6+3;py=y+22+(50+sy-a['ay'])*6+3
            draw.rectangle((px-2,py-2,px+2,py+2),fill=color);records.append([k,label,sx,sy,sx-a['ax'],sy-a['ay']])
    sheet.save(out('anatomy/'+c+'-weapon.png'))
table('landmarks.csv',['sprite','landmark (≈ estimated)','source x','source y','foot dx','foot dy'],records)
# Exact adjacent decoded game frames, cropped at identical screen coordinates.
# Add the clean native pose underneath; never infer its size from a video codec.
import subprocess, io
for c,m,frames in [('danwoo','lp',[15,16,22]),('seolhwa','lp',[15,16,22]),('cheonma','super',[243,244,247])]:
    trial=next(r for r in d['log'] if (r['c'],r['form'],r['move'])==(c,'base',m))
    timeline=[q for q in trial['seq'] for _ in range(q['n'])]
    sheet=Image.new('RGB',(3*286,382),'#32343b');draw=ImageDraw.Draw(sheet)
    for i,f in enumerate(frames):
        q=timeline[f-1];k=q['sprite'];x=i*286
        cmd=['ffmpeg','-v','error','-i',str(HERE/'video'/(c+'-'+m+'.mp4')),'-vf',f'select=eq(n\\,{f-1})','-frames:v','1','-f','image2pipe','-vcodec','png','-']
        screen=Image.open(io.BytesIO(subprocess.check_output(cmd)))
        sheet.paste(screen.crop((92,77,375,270)),(x,42))
        draw.text((x+6,9),f'{f}F   {k}',font=font)
        im=tile(k).resize((W*2,H*2),Image.Resampling.NEAREST);sheet.paste(im,(x+45,236),im)
    sheet.save(out('anatomy/'+c+'-transition.png'))
# Inclusive observation windows around the skull (no ornament/ponytail), forward
# bare/gloved hand and forward boot. Contours hidden by sleeves/hair are estimates.
regions={
 'danwoo': [('7,5,17,14','16,15,20,20','12,34,19,40'),('7,5,15,14','14,16,17,20','11,29,17,33'),('7,5,15,14','16,14,20,18','10,29,17,33')],
 'seolhwa':[('8,5,18,14','17,14,20,18','12,35,19,39'),('7,5,16,13','15,14,18,17','11,31,17,34'),('8,5,17,13','21,14,24,17','13,31,19,34')],
 'cheolsan':[('10,1,20,11','19,12,24,18','16,37,24,42'),('10,1,20,11','20,12,25,18','16,37,25,42'),('10,1,20,11','24,11,30,15','16,36,24,41')],
 'muyeong':[('10,1,19,11','19,13,25,17','15,34,22,39'),('9,1,18,12','17,15,21,19','15,32,22,36'),('13,3,22,11','25,11,30,16','18,29,26,34')],
 'heukrim':[('9,1,19,11','18,13,24,16','14,34,20,40'),('6,1,17,11','16,13,21,17','14,34,21,40'),('8,1,19,11','22,13,26,16','15,34,21,40')],
 'hongryeon':[('6,4,14,13','14,12,17,15','9,34,15,39'),('6,4,14,13','15,12,18,15','9,34,16,39'),('9,4,17,13','20,13,23,16','11,34,17,39')],
 'cheonma':[('9,7,16,16','16,17,20,21','11,36,19,41'),('10,7,17,16','16,17,19,21','12,36,19,41'),('9,7,17,15','20,15,24,18','12,35,19,40')]
}
rs=[]
for c,triplet in regions.items():
    for p,boxes in zip(poses,triplet):
        for label,box in zip(['머리통 외곽 추정','앞손 외곽 추정','앞 장화 외곽 추정'],boxes):
            x,y,xx,yy=map(int,box.split(','))
            rs.append([c+'.'+p,label,x,y,xx,yy,xx-x+1,yy-y+1])
table('feature-windows.csv',['sprite','부분','left','top','right','bottom','width','height'],rs)
# Same native crop for every entry. Pick special moves by their observed timeline
# so that a cinematic or a draw animation cannot silently fall back to the table.
names=['단우','철산','무영','설화','흑림','홍련','천마']
columns=[('대기','idle_0'),('걷기','walk_1'),('서서 가드','guard'),('앉기','crouch'),('앉아 가드','cguard'),('점프','jump'),('강손 활성','hp_1'),('특수기 2',None),('서서 피격','hit_1'),('앉아 피격','chit'),('다운','down_1')]
cw,ch=124,153
overview=Image.new('RGB',(66+len(columns)*cw,35+len(chars)*ch),'#333740');draw=ImageDraw.Draw(overview)
for j,(title,_) in enumerate(columns):draw.text((70+j*cw,5),title,font=font)
for i,(c,title) in enumerate(zip(chars,names)):
    y=35+i*ch;draw.text((8,y+50),title,font=font)
    special=next(r for r in d['log'] if (r['c'],r['form'],r['move'])==(c,'base','sp2'))
    for j,(_,suffix) in enumerate(columns):
        k=c+'.'+suffix if suffix else next(q['sprite'] for q in special['seq'] if q['phase']=='활성' and q['sprite'] in assets)
        assert uses[k],k
        x=66+j*cw;im=tile(k).crop((AX-30,AY-58,AX+32,AY+6)).resize((124,128),Image.Resampling.NEAREST)
        draw.line((x,y+118,x+122,y+118),fill='#646975');overview.paste(im,(x,y),im)
        draw.text((x+4,y+130),k.split('.')[-1])
overview.save(out('anatomy/roster.png'))
