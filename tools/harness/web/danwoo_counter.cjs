// Tekken 8 counter hits: Danwoo hits a defender who is in an attack (startup, active or whiff recovery).
// Jin CH data: 4 = +13, df+1 = +6, d+2 = launch (T!), f+4 = launch; moves without CH data act as a normal hit. Run against vite preview.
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
async function trial(label,keys,dist,dummy,crouch=false,counter=false,phase='startup'){
  await page.evaluate(({dist,dummy})=>{const{F,fighter,startMatch,setDummy}=__pm;startMatch(17);setDummy(fighter[dummy]);F[0].x=96;F[1].x=96+dist;advance(32);},{dist,dummy});
  if(crouch){await page.keyboard.down('ArrowDown');await page.evaluate(()=>advance(12));}
  const log=[];
  await page.evaluate(()=>{window.__chDone=false});
  for(let f=1;f<=110;f++){
    const k=keys[f]; if(k) for(const x of k.split('+')) await page.keyboard.down(x);
    const r=await page.evaluate(({counter,phase})=>{const{F,fighter,moveId}=__pm;const hp0=F[1].health;
      // Hold the defender in Cheolsan's 4 until Danwoo's hit lands: startup frame 1, or whiff recovery
      // (or recovery after its own hit when phase = 'touched', which is not a counter hit).
      if(counter&&!window.__chDone){fighter.setState(1,fighter.ST_ATTACK);const d=F[1];d.mv=moveId('cheolsan.hk');d.stTick=phase==='startup'?0:14;d.subframe=0;d.hasHit=phase==='touched';d.contact=phase==='touched'?'hit':'whiff';d.crouch=false;}
      advance(1);if(F[1].health<hp0)window.__chDone=true;const{D}=__pm;const[a,d]=F;return{ct:a.contact,dst:d.state,mv:a.state===fighter.ST_ATTACK?D.MvName?.[a.mv]??a.mv:'-',act:fighter.hitRects(0).length>0,hp:d.health,st:d.state,stun:d.stun,astate:a.state}},{counter,phase});
    if(k) for(const x of k.split('+')) await page.keyboard.up(x);
    log.push(r);
  }
  if(crouch) await page.keyboard.up('ArrowDown');
  // summarize
  const ids=await page.evaluate(()=>({lp:__pm.moveId('danwoo.lp'),hp:__pm.moveId('danwoo.hp'),lp2:__pm.moveId('danwoo.lp2'),lk2:__pm.moveId('danwoo.lk2'),hp2:__pm.moveId('danwoo.hp2'),lk:__pm.moveId('danwoo.lk'),hk:__pm.moveId('danwoo.hk'),clp:__pm.moveId('danwoo.clp'),chp:__pm.moveId('danwoo.chp'),clk:__pm.moveId('danwoo.clk'),chk:__pm.moveId('danwoo.chk'),df1:__pm.moveId('danwoo.df1'),f4:__pm.moveId('danwoo.f4')}));
  const fighter_ST_DOWN=await page.evaluate(()=>__pm.fighter.ST_DOWN);
  const name=Object.fromEntries(Object.entries(ids).map(([k,v])=>[v,k]));
  let s=[],prev=null;log.forEach((r,i)=>{const t=(name[r.mv]??r.mv)+(r.act?'*':'');if(t!==prev){s.push((i+1)+':'+t);prev=t}});
  const dmg=log.map(r=>r.hp);const hits=[];for(let i=1;i<dmg.length;i++)if(dmg[i]<dmg[i-1])hits.push((i+1)+'(-'+(dmg[i-1]-dmg[i])+')');
  const free=log.findIndex((r,i)=>i>5&&r.mv==='-')+1;const busy=r=>!(r.st===0||(r.st===5&&r.stun<=0));let last=-1;log.forEach((r,i)=>{if(i>5&&busy(r)&&r.stun>0)last=i});const dfree=(last<0?log.findIndex((r,i)=>i>12&&!busy(r)):last+1)+1;
  console.log(label,'|',s.join(' '),'| dmg',hits.join(','),'| adv',dfree-free);const hf=hits.map(h=>parseInt(h));const gap=hf.length>1&&log.slice(hf[0],hf[hf.length-1]-1).some(r=>!busy(r));if(hf.length>1)console.log(label,'free gap between hits:',gap);const hi=log.findIndex((r,i)=>i>0&&r.hp<log[i-1].hp);out[label]={contact:hi>=0?log[hi].ct:null,launched:hi>=0&&log.slice(hi,hi+4).some(r=>r.dst===fighter_ST_DOWN),gap,adv:dfree-free,seq:s.join(' '),hits:hits.join(',')};
  const rep=await page.evaluate(()=>{advance(60);return 0});
}

await trial('4 hit',{1:'x'},20,'DUMMY_IDLE');
await trial('CH 4',{1:'x'},20,'DUMMY_IDLE',false,true);
await trial('CH 1',{1:'a'},20,'DUMMY_IDLE',false,true);
await trial('CH 4 whiff recovery',{1:'x'},20,'DUMMY_IDLE',false,true,'recovery');
await trial('4 after own hit',{1:'x'},20,'DUMMY_IDLE',false,true,'touched');
await trial('df+1 hit',{1:'ArrowDown+ArrowRight+a'},20,'DUMMY_IDLE');
await trial('CH df+1',{1:'ArrowDown+ArrowRight+a'},20,'DUMMY_IDLE',false,true);
await trial('d+2 hit',{1:'s'},20,'DUMMY_IDLE',true);
await trial('CH d+2',{1:'s'},20,'DUMMY_IDLE',true,true);
await trial('CH f+4',{1:'ArrowRight+x'},20,'DUMMY_IDLE',false,true);
assert.deepEqual(errors,[]);
for(const [k,v] of Object.entries({'4 hit':10,'CH 4':13,'CH 1':8,'CH 4 whiff recovery':13,'4 after own hit':10,'CH df+1':6})) assert.equal(out[k].adv,v,k);
for(const k of ['CH 4','CH 1','CH 4 whiff recovery','CH df+1','CH d+2','CH f+4']) assert.equal(out[k].contact,'counter',k);
assert.equal(out['4 after own hit'].contact,'hit');
assert.equal(out['CH 4'].hits,out['4 hit'].hits,'CH keeps damage');
assert.ok(out['CH d+2'].launched && !out['d+2 hit'].launched,'CH d+2 launches');
assert.ok(out['CH f+4'].launched,'CH f+4 launches');
console.log('Tekken 8 counter hits passed');await b.close();})();
