// Tekken 8 Jin 1 / 2 / 3 / 4 / 1,2 frame advantage and the 1,2 string window. Run against vite preview.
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
async function trial(label,keys,dist,dummy){
  await page.evaluate(({dist,dummy})=>{const{F,fighter,startMatch,setDummy}=__pm;startMatch(17);setDummy(fighter[dummy]);F[0].x=96;F[1].x=96+dist;advance(32);},{dist,dummy});
  const log=[];
  for(let f=1;f<=80;f++){
    const k=keys[f]; if(k) await page.keyboard.down(k);
    const r=await page.evaluate(()=>{advance(1);const{F,fighter,D}=__pm;const[a,d]=F;return{mv:a.state===fighter.ST_ATTACK?D.MvName?.[a.mv]??a.mv:'-',act:fighter.hitRects(0).length>0,hp:d.health,st:d.state,stun:d.stun,astate:a.state}});
    if(k) await page.keyboard.up(k);
    log.push(r);
  }
  // summarize
  const ids=await page.evaluate(()=>({lp:__pm.moveId('danwoo.lp'),hp:__pm.moveId('danwoo.hp'),lp2:__pm.moveId('danwoo.lp2')}));
  const name=Object.fromEntries(Object.entries(ids).map(([k,v])=>[v,k]));
  let s=[],prev=null;log.forEach((r,i)=>{const t=(name[r.mv]??r.mv)+(r.act?'*':'');if(t!==prev){s.push((i+1)+':'+t);prev=t}});
  const dmg=log.map(r=>r.hp);const hits=[];for(let i=1;i<dmg.length;i++)if(dmg[i]<dmg[i-1])hits.push((i+1)+'(-'+(dmg[i-1]-dmg[i])+')');
  const free=log.findIndex((r,i)=>i>5&&r.mv==='-')+1;const dfree=log.findIndex((r,i)=>i>12&&(r.st===0||(r.st===5&&r.stun<=0)))+1;
  console.log(label,'|',s.join(' '),'| dmg',hits.join(','),'| adv',dfree-free);out[label]={adv:dfree-free,seq:s.join(' '),hits:hits.join(',')};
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
assert.deepEqual(errors,[]);
for (const [k,v] of Object.entries({'jab hit':8,'jab block':1,'str hit':9,'str block':0,'1,2 early hit':6,'1,2 early block':-3,'kick hit':4,'kick block':-7,'rear kick hit':10,'rear kick block':-9})) assert.equal(out[k].adv,v,k);
assert.match(out['1,2 whiff'].seq,/12:lp2 20:lp2\* 22:lp2 41:-/);
assert.match(out['whiff delay f16'].seq,/16:lp2 24:lp2\*/);
assert.ok(!out['whiff late f17'].seq.includes('lp2'));
assert.equal(out['1,2 early hit'].hits,'10(-28),29(-67)');
assert.equal(out['kick hit'].hits,'14(-94)');
assert.equal(out['rear kick hit'].hits,'13(-83)');
assert.ok(!out['1,1'].seq.includes('lp2') && out['1,1'].hits==='10(-28)');
console.log('Tekken 8 1 / 2 / 3 / 4 / 1,2 frame data passed');await b.close();})();
