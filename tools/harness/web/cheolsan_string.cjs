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
await page.evaluate(()=>{const{G,MODE_TRAINING,startMatch}=__pm;Object.assign(G,{GameMode:MODE_TRAINING,P1Char:'cheolsan',P2Char:'danwoo',HumanIndex:0,Multi:false,WatchMode:false});startMatch(17);advance(140);});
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
  const ids=await page.evaluate(()=>Object.fromEntries(['lp','hp','lp2','lp3','hp2','lk','lk2','lk3','hk','clp','chp','clk','chk','throw','throw2','ws1','ws3','ws4','ws12','uf4','f4','df1','df12','df2','df21','b3'].map(k=>[k,__pm.moveId('cheolsan.'+k)])));
  const name=Object.fromEntries(Object.entries(ids).map(([k,v])=>[v,k]));
  let s=[],prev=null;log.forEach((r,i)=>{const t=(name[r.mv]??r.mv)+(r.act?'*':'');if(t!==prev){s.push((i+1)+':'+t);prev=t}});
  const dmg=log.map(r=>r.hp);const hits=[];for(let i=1;i<dmg.length;i++)if(dmg[i]<dmg[i-1])hits.push((i+1)+'(-'+(dmg[i-1]-dmg[i])+')');
  const free=log.findIndex((r,i)=>i>5&&r.mv==='-')+1;const busy=r=>!(r.st===0||(r.st===5&&r.stun<=0));let last=-1;log.forEach((r,i)=>{if(i>5&&busy(r)&&r.stun>0)last=i});const dfree=(last<0?log.findIndex((r,i)=>i>12&&!busy(r)):last+1)+1;
  console.log(label,'|',s.join(' '),'| dmg',hits.join(','),'| adv',dfree-free);const hf=hits.map(h=>parseInt(h));const gap=hf.length>1&&log.slice(hf[0],hf[hf.length-1]-1).some(r=>!busy(r));if(hf.length>1)console.log(label,'free gap between hits:',gap);out[label]={gap,adv:dfree-free,seq:s.join(' '),hits:hits.join(',')};
  const rep=await page.evaluate(()=>{advance(60);return 0});
}

const T=[
 ['1 hit',{1:'a'},'DUMMY_IDLE',8],['1 block',{1:'a'},'DUMMY_GUARD',1],
 ['2 hit',{1:'s'},'DUMMY_IDLE',7],['2 block',{1:'s'},'DUMMY_GUARD',1],
 ['1,2 hit',{1:'a',4:'s'},'DUMMY_IDLE',8],['1,2 block',{1:'a',4:'s'},'DUMMY_GUARD',-3],
 ['1,2,1 hit',{1:'a',4:'s',24:'a'},'DUMMY_IDLE',5],['1,2,1 block',{1:'a',4:'s',24:'a'},'DUMMY_GUARD',-4],
 ['2,1 hit',{1:'s',12:'a'},'DUMMY_IDLE',8],['2,1 block',{1:'s',12:'a'},'DUMMY_GUARD',-3],
 ['3 hit',{1:'z'},'DUMMY_IDLE',2],['3 block',{1:'z'},'DUMMY_GUARD',-9],
 ['3,2 hit',{1:'z',16:'s'},'DUMMY_IDLE',5],['3,2 block',{1:'z',16:'s'},'DUMMY_GUARD',-9],
 ['3,2,2 hit',{1:'z',16:'s',50:'s'},'DUMMY_IDLE',17],['3,2,2 block',{1:'z',16:'s',34:'s'},'DUMMY_GUARD',-13],
 ['4 hit',{1:'x'},'DUMMY_IDLE',6],['4 block',{1:'x'},'DUMMY_GUARD',-5],
];
const C=[
 ['d+1 hit',{1:'a'},'DUMMY_IDLE',6],['d+1 block',{1:'a'},'DUMMY_GUARD',-5],
 ['d+2 hit',{1:'s'},'DUMMY_IDLE',7],['d+2 block',{1:'s'},'DUMMY_CGUARD',-4],
 ['d+3 hit',{1:'z'},'DUMMY_IDLE',1],['d+3 block',{1:'z'},'DUMMY_CGUARD',-12],
 ['d+4 hit',{1:'x'},'DUMMY_IDLE',-4],['d+4 block',{1:'x'},'DUMMY_CGUARD',-15],
];
const bad=[];
for(const [l,k,dm,want] of T){await trial(l,k,16,dm);if(out[l].adv!==want)bad.push(l+' got '+out[l].adv+' want '+want);}
for(const [l,k,dm,want] of C){await trial(l,k,16,dm,true);if(out[l].adv!==want)bad.push(l+' got '+out[l].adv+' want '+want);}
const DF='ArrowDown+ArrowRight+';
const S2=[
 ['df+1 hit',{1:DF+'a'},'DUMMY_IDLE',3],['df+1 block',{1:DF+'a'},'DUMMY_GUARD',-1],
 ['df+1,2 hit',{1:DF+'a',12:'s'},'DUMMY_IDLE',5],['df+1,2 block',{1:DF+'a',12:'s'},'DUMMY_GUARD',-10],
 ['df+2 hit',{1:DF+'s'},'DUMMY_IDLE',4],['df+2 block',{1:DF+'s'},'DUMMY_GUARD',-6],
 ['df+2,1 block',{1:DF+'s',12:'a'},'DUMMY_GUARD',-4],['df+2,1 hit',{1:DF+'s',12:'a'},'DUMMY_IDLE',null],
 ['f+4 block',{1:'ArrowRight+x'},'DUMMY_GUARD',-9],['f+4 hit',{1:'ArrowRight+x'},'DUMMY_IDLE',null],
 ['uf+4 block',{1:'ArrowUp+ArrowRight+x'},'DUMMY_GUARD',-13],['uf+4 hit',{1:'ArrowUp+ArrowRight+x'},'DUMMY_IDLE',null],
 ['b+3 block',{1:'ArrowLeft+z'},'DUMMY_GUARD',-10],['b+3 hit',{1:'ArrowLeft+z'},'DUMMY_IDLE',null],
];
for(const [l,k,dm,want] of S2){await trial(l,k,16,dm);if(want!==null&&out[l].adv!==want)bad.push(l+' got '+out[l].adv+' want '+want);}
const WS=[
 ['ws1 hit',{1:'a'},'DUMMY_IDLE',4],['ws1 block',{1:'a'},'DUMMY_GUARD',-3],
 ['ws4 hit',{1:'x'},'DUMMY_IDLE',5],['ws4 block',{1:'x'},'DUMMY_GUARD',-6],
 ['ws3 block',{1:'z'},'DUMMY_GUARD',0],['ws3 hit',{1:'z'},'DUMMY_IDLE',null],
 ['ws1+2 block',{1:'a+s'},'DUMMY_GUARD',-10],['ws1+2 hit',{1:'a+s'},'DUMMY_IDLE',null],
];
for(const [l,k,dm,want] of WS){await trial(l,k,16,dm,'ws');if(want!==null&&out[l].adv!==want)bad.push(l+' got '+out[l].adv+' want '+want);}
await trial('1+3 throw',{1:'a+z'},14,'DUMMY_IDLE');
await trial('2+4 throw',{1:'s+x'},14,'DUMMY_IDLE');
console.log('MISMATCH',JSON.stringify(bad));
console.log('errors',errors.length);
await b.close();
})();
