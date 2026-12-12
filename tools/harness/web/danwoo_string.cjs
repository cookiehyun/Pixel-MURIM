// Tekken 8 Jin 1 / 2 / 3 / 4 / 1,2 / 3,1 / 2,4 frame advantage and the 1,2 string window. Run against vite preview.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const out = {};
(async()=>{
const b=await chromium.launch();const page=await b.newPage();const errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.addInitScript(()=>{let draw,time;window.requestAnimationFrame=cb=>{draw=cb;return 1};window.advance=n=>{time??=performance.now()+1000;for(let i=0;i<n;i++)draw(time+=1000/60)};});
await page.goto((process.env.GAME_URL||'http://localhost:4173')+'/?sb=http://127.0.0.1:9&sbkey=x');
await page.waitForFunction(()=>window.__pm,null,{polling:50});
await page.evaluate(()=>{const{G,MODE_TRAINING,startMatch}=__pm;Object.assign(G,{GameMode:MODE_TRAINING,P1Char:'danwoo',P2Char:'cheolsan',HumanIndex:0,Multi:false,WatchMode:false});startMatch(17);advance(140);});
async function trial(label,keys,dist,dummy,crouch=false){
  await page.evaluate(({dist,dummy})=>{const{F,fighter,startMatch,setDummy}=__pm;startMatch(17);setDummy(fighter[dummy]);F[0].x=96;F[1].x=96+dist;advance(32);},{dist,dummy});
  if(crouch){await page.keyboard.down('ArrowDown');await page.evaluate(()=>advance(12));}
  if(crouch==='ws'){await page.keyboard.up('ArrowDown');crouch=false;}
  const log=[];
  for(let f=1;f<=110;f++){
    const k=keys[f]; if(k) for(const x of k.split('+')) await page.keyboard.down(x);
    const r=await page.evaluate(()=>{advance(1);const{F,fighter,D}=__pm;const[a,d]=F;return{mv:a.state===fighter.ST_ATTACK?D.MvName?.[a.mv]??a.mv:'-',act:fighter.hitRects(0).length>0,hp:d.health,st:d.state,stun:d.stun,astate:a.state}});
    if(k) for(const x of k.split('+')) await page.keyboard.up(x);
    log.push(r);
  }
  if(crouch) await page.keyboard.up('ArrowDown');
  // summarize
  const ids=await page.evaluate(()=>({lp:__pm.moveId('danwoo.lp'),hp:__pm.moveId('danwoo.hp'),lp2:__pm.moveId('danwoo.lp2'),lk2:__pm.moveId('danwoo.lk2'),hp2:__pm.moveId('danwoo.hp2'),lk:__pm.moveId('danwoo.lk'),hk:__pm.moveId('danwoo.hk'),clp:__pm.moveId('danwoo.clp'),chp:__pm.moveId('danwoo.chp'),clk:__pm.moveId('danwoo.clk'),chk:__pm.moveId('danwoo.chk'),df1:__pm.moveId('danwoo.df1'),ws1:__pm.moveId('danwoo.ws1'),ws2:__pm.moveId('danwoo.ws2'),ws4:__pm.moveId('danwoo.ws4'),uf4:__pm.moveId('danwoo.uf4'),f4:__pm.moveId('danwoo.f4')}));
  const name=Object.fromEntries(Object.entries(ids).map(([k,v])=>[v,k]));
  let s=[],prev=null;log.forEach((r,i)=>{const t=(name[r.mv]??r.mv)+(r.act?'*':'');if(t!==prev){s.push((i+1)+':'+t);prev=t}});
  const dmg=log.map(r=>r.hp);const hits=[];for(let i=1;i<dmg.length;i++)if(dmg[i]<dmg[i-1])hits.push((i+1)+'(-'+(dmg[i-1]-dmg[i])+')');
  const free=log.findIndex((r,i)=>i>5&&r.mv==='-')+1;const busy=r=>!(r.st===0||(r.st===5&&r.stun<=0));let last=-1;log.forEach((r,i)=>{if(i>5&&busy(r)&&r.stun>0)last=i});const dfree=(last<0?log.findIndex((r,i)=>i>12&&!busy(r)):last+1)+1;
  console.log(label,'|',s.join(' '),'| dmg',hits.join(','),'| adv',dfree-free);const hf=hits.map(h=>parseInt(h));const gap=hf.length>1&&log.slice(hf[0],hf[hf.length-1]-1).some(r=>!busy(r));if(hf.length>1)console.log(label,'free gap between hits:',gap);out[label]={gap,adv:dfree-free,seq:s.join(' '),hits:hits.join(',')};
  const rep=await page.evaluate(()=>{advance(60);return 0});
}
await trial('jab hit',{1:'a'},20,'DUMMY_IDLE');
await trial('jab block',{1:'a'},20,'DUMMY_GUARD');
await trial('str hit',{1:'s'},20,'DUMMY_IDLE');
await trial('1,2 early hit',{1:'a',4:'s'},20,'DUMMY_IDLE');
await trial('1,2 early block',{1:'a',4:'s'},20,'DUMMY_GUARD');
await trial('1,2 whiff',{1:'a',4:'s'},45,'DUMMY_IDLE');
await trial('str block',{1:'s'},20,'DUMMY_GUARD');
await trial('1,2 delay f16',{1:'a',16:'s'},20,'DUMMY_IDLE');
await trial('1,2 late f17',{1:'a',17:'s'},20,'DUMMY_IDLE');
await trial('whiff delay f16',{1:'a',16:'s'},45,'DUMMY_IDLE');
await trial('whiff late f17',{1:'a',17:'s'},45,'DUMMY_IDLE');
await trial('1,1',{1:'a',4:'a'},20,'DUMMY_IDLE');
await trial('1,kick',{1:'a',4:'z'},20,'DUMMY_IDLE');
await trial('kick hit',{1:'z'},20,'DUMMY_IDLE');
await trial('kick block',{1:'z'},20,'DUMMY_GUARD');
await trial('rear kick hit',{1:'x'},20,'DUMMY_IDLE');
await trial('rear kick block',{1:'x'},20,'DUMMY_GUARD');
await trial('3,1 hit',{1:'z',16:'a'},20,'DUMMY_IDLE');
await trial('3,1 block',{1:'z',16:'a'},20,'DUMMY_GUARD');
await trial('3,1 whiff',{1:'z',16:'a'},45,'DUMMY_IDLE');
await trial('2,4 hit',{1:'s',12:'x'},20,'DUMMY_IDLE');
await trial('2,4 block',{1:'s',12:'x'},20,'DUMMY_GUARD');
await trial('2,4 whiff',{1:'s',12:'x'},45,'DUMMY_IDLE');
// Crouching buttons: FC.1 (sl), d+2, d+3, d+4. Lows are blocked crouching.
await trial('FC.1 hit',{1:'a'},20,'DUMMY_IDLE',true);
await trial('FC.1 block',{1:'a'},20,'DUMMY_GUARD',true);
await trial('d+2 hit',{1:'s'},20,'DUMMY_IDLE',true);
await trial('d+2 block',{1:'s'},20,'DUMMY_CGUARD',true);
await trial('d+3 hit',{1:'z'},20,'DUMMY_IDLE',true);
await trial('d+3 block',{1:'z'},20,'DUMMY_CGUARD',true);
await trial('d+4 hit',{1:'x'},20,'DUMMY_IDLE',true);
await trial('d+4 block',{1:'x'},20,'DUMMY_CGUARD',true);
await trial('df+1 hit',{1:'ArrowDown+ArrowRight+a'},20,'DUMMY_IDLE');
await trial('df+1 block',{1:'ArrowDown+ArrowRight+a'},20,'DUMMY_GUARD');
await trial('df+1 crouch block',{1:'ArrowDown+ArrowRight+a'},20,'DUMMY_CGUARD');
await trial('ws1 hit',{1:'a'},20,'DUMMY_IDLE','ws');
await trial('ws1 block',{1:'a'},20,'DUMMY_GUARD','ws');
await trial('ws1 crouch block',{1:'a'},20,'DUMMY_CGUARD','ws');
await trial('ws2 block',{1:'s'},18,'DUMMY_GUARD','ws');
await trial('ws2 hit',{1:'s'},18,'DUMMY_IDLE','ws');
await trial('ws4 hit',{1:'x'},20,'DUMMY_IDLE','ws');
await trial('ws4 block',{1:'x'},20,'DUMMY_GUARD','ws');
// Jin 1,2,4 (3rd hit 20F after the 2nd, -4, launches) / 1,2,3 (24F, mid, +0, knockdown) / ws4,4 (2nd hit 19F after the 1st, -7 / +4).
await trial('1,2,4 hit',{1:'a',4:'s',30:'x'},20,'DUMMY_IDLE');
await trial('1,2,4 block',{1:'a',4:'s',30:'x'},20,'DUMMY_GUARD');
await trial('1,2,3 block',{1:'a',4:'s',30:'z'},20,'DUMMY_GUARD');
await trial('1,2,3 hit',{1:'a',4:'s',30:'z'},20,'DUMMY_IDLE');
await trial('1,2,4 whiff',{1:'a',4:'s',14:'x'},45,'DUMMY_IDLE');
await trial('1,2,3 whiff',{1:'a',4:'s',14:'z'},45,'DUMMY_IDLE');
// Jin 1,2,1 (3rd hit 20F after the 2nd, mid, -16, launches with tornado)
await trial('1,2,1 hit',{1:'a',4:'s',30:'a'},20,'DUMMY_IDLE');
await trial('1,2,1 block',{1:'a',4:'s',30:'a'},20,'DUMMY_GUARD');
await trial('1,2,1 whiff',{1:'a',4:'s',14:'a'},45,'DUMMY_IDLE');
await trial('ws4,4 whiff',{1:'x',10:'x'},45,'DUMMY_IDLE','ws');
await trial('ws4,4 hit',{1:'x',10:'x'},20,'DUMMY_IDLE','ws');
await trial('ws4,4 block',{1:'x',10:'x'},20,'DUMMY_GUARD','ws');
// 236S 회전 벽력권 (not a Jin move): i20, -12 on block, 150 damage, knockdown.
await trial('236S block',{1:'ArrowDown',3:'ArrowDown+ArrowRight',5:'ArrowRight',6:'ArrowRight+s'},20,'DUMMY_GUARD');
await trial('236S hit',{1:'ArrowDown',3:'ArrowDown+ArrowRight',5:'ArrowRight',6:'ArrowRight+s'},20,'DUMMY_IDLE');
await trial('uf+4 block',{1:'ArrowUp+ArrowRight+x'},20,'DUMMY_GUARD');
await trial('uf+4 hit',{1:'ArrowUp+ArrowRight+x'},20,'DUMMY_IDLE');
await trial('f+4 hit',{1:'ArrowRight+x'},20,'DUMMY_IDLE');
await trial('f+4 block',{1:'ArrowRight+x'},20,'DUMMY_GUARD');
// Jin b+3 (i16, -6/+5) and b+3,2 (2nd hit i19~20, -9/+9)
await trial('b+3 hit',{1:'ArrowLeft+z'},20,'DUMMY_IDLE');
await trial('b+3 block',{1:'ArrowLeft+z'},20,'DUMMY_GUARD');
await trial('b+3,2 hit',{1:'ArrowLeft+z',24:'s'},20,'DUMMY_IDLE');
await trial('b+3,2 block',{1:'ArrowLeft+z',24:'s'},20,'DUMMY_GUARD');
await trial('b+3,2 whiff',{1:'ArrowLeft+z',14:'s'},45,'DUMMY_IDLE');
// f,F+2 Demon's Paw (sp1, 66S): dashes in from range, i14 after the button, -8 on block.
await trial('f,F+2 block',{1:'ArrowRight',4:'ArrowRight',6:'s'},40,'DUMMY_GUARD');
// 623S = Jin CD.df+2 Wind Hook Fist (i11, -10); S on the same frame as down-forward = EWHF (+5, 5 chip -> 28).
await trial('WHF block',{1:'ArrowRight',3:'ArrowDown',5:'ArrowDown+ArrowRight',6:'ArrowDown+ArrowRight+s'},16,'DUMMY_GUARD');
await trial('EWHF block',{1:'ArrowRight',3:'ArrowDown',5:'ArrowDown+ArrowRight+s'},16,'DUMMY_GUARD');
await trial('WHF hit',{1:'ArrowRight',3:'ArrowDown',5:'ArrowDown+ArrowRight',6:'ArrowDown+ArrowRight+s'},16,'DUMMY_IDLE');
await trial('EWHF hit',{1:'ArrowRight',3:'ArrowDown',5:'ArrowDown+ArrowRight+s'},16,'DUMMY_IDLE');
assert.deepEqual(errors,[]);
for (const [k,v] of Object.entries({'1,2,4 block':-4,'1,2,3 block':0,'1,2,1 block':-16,'ws4,4 block':-7,'ws4,4 hit':4,'WHF block':-10,'EWHF block':5,'ws2 block':-12,'uf+4 block':-13,'ws4 hit':8,'ws4 block':-3,'ws1 hit':5,'ws1 block':-6,'df+1 hit':4,'df+1 block':-3,'f+4 hit':4,'f+4 block':-8,'b+3 hit':5,'b+3 block':-6,'b+3,2 hit':9,'b+3,2 block':-9,'f,F+2 block':-8,'jab hit':8,'jab block':1,'str hit':9,'str block':0,'1,2 early hit':6,'1,2 early block':-3,'kick hit':4,'kick block':-7,'rear kick hit':10,'rear kick block':-9,'3,1 hit':7,'3,1 block':-1,'2,4 hit':7,'2,4 block':-13,'FC.1 hit':6,'FC.1 block':-5,'d+2 hit':4,'d+2 block':-14,'d+3 hit':-3,'d+3 block':-14,'d+4 hit':-1,'d+4 block':-12})) assert.equal(out[k].adv,v,k);
assert.equal(out['WHF hit'].hits.split('(-')[1],'111)');assert.equal(out['EWHF hit'].hits.split('(-')[1],'139)');assert.equal(out['EWHF block'].hits.split('(-')[1],'28)');assert.equal(out['WHF block'].hits,'');
assert.match(out['1,2,4 whiff'].seq,/20:lp2\* .* 40:\d+\*/);
assert.match(out['1,2,3 whiff'].seq,/20:lp2\* .* 44:\d+\*/);
assert.match(out['b+3,2 whiff'].seq,/16:214\* .* 35:\d+\*/);
assert.match(out['1,2,1 whiff'].seq,/20:lp2\* .* 40:\d+\*/);
assert.match(out['ws4,4 whiff'].seq,/11:ws4\* .* 3[01]:\d+\*/);
assert.match(out['1,2 whiff'].seq,/12:lp2 20:lp2\* 22:lp2 41:-/);
assert.match(out['whiff delay f16'].seq,/16:lp2 24:lp2\*/);
assert.ok(!out['whiff late f17'].seq.includes('lp2'));
assert.equal(out['1,2 early hit'].hits,'10(-28),29(-67)');
assert.equal(out['kick hit'].hits,'14(-94)');
assert.equal(out['rear kick hit'].hits,'13(-83)');
assert.equal(out['df+1 hit'].hits,'13(-56)'); assert.equal(out['ws1 hit'].seq.split(' ').find(x=>x.endsWith('*')).split(':')[0],'13','ws1 i13'); assert.match(out['ws1 hit'].hits,/\(-39\)$/); assert.match(out['ws1 crouch block'].hits,/\(-39\)/,'ws1 is a mid'); assert.equal(out['f+4 hit'].hits,'16(-117)'); assert.equal(out['ws2 block'].seq.split(' ').find(x=>x.endsWith('*')).split(':')[0],'14','ws2 i14'); assert.match(out['ws2 hit'].hits,/^14\(-78\)/); assert.equal(out['ws4 hit'].hits,'11(-72)'); assert.equal(out['uf+4 block'].seq.split(' ').find(x=>x.endsWith('*')).split(':')[0],'15','uf+4 i15'); assert.match(out['uf+4 hit'].hits,/^15\(-72\)/); assert.equal(out['df+1 crouch block'].hits,'13(-56)','df+1 is a mid');
for (const [k,v] of Object.entries({'FC.1 hit':'10(-28)','d+2 hit':'22(-122)','d+3 hit':'15(-39)','d+4 hit':'16(-61)'})) assert.equal(out[k].hits,v,k);
assert.equal(out['3,1 hit'].hits,'14(-94),46(-39)');
assert.equal(out['2,4 hit'].hits,'10(-50),43(-111)');
assert.ok(!out['3,1 hit'].gap && !out['2,4 hit'].gap && !out['1,2 early hit'].gap,'string hits combo');
assert.match(out['3,1 whiff'].seq,/22:lk2/); assert.match(out['2,4 whiff'].seq,/22:hp2/);
assert.ok(!out['1,1'].seq.includes('lp2') && out['1,1'].hits==='10(-28)');
console.log('Tekken 8 1 / 2 / 3 / 4 / 1,2 / 3,1 / 2,4 frame data passed');await b.close();})();
