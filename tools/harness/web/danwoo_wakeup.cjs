// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_wakeup.cjs [strip.png]
// BASE_URL can point to dbf2a05 to compare collision, damage and wake timing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining, danwooAttack} = require('./danwoo_training.cjs');

const url = process.env.GAME_URL || 'http://localhost:4173';
const step = (page,n) => page.evaluate(n=>advance(n),n);
const cases = [{move:'ws2', wake:125, label:'D1 일어서며 어퍼'}, {move:'throw', wake:124, label:'일반 잡기'}];

async function start(page, {move}, face, pad=0) {
  await page.evaluate(({face,pad})=>{setup({defender:'danwoo',face}); advance(pad);},{face,pad});
  await danwooAttack(page,move,face);
}

async function prepareStrip(page) {
  await page.evaluate(()=>{
    const width=201, height=153, header=26, label=22, rowHeight=height+header+label;
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    canvas.width=4*width; canvas.height=4*rowHeight;
    ctx.fillStyle='#192330'; ctx.fillRect(0,0,canvas.width,canvas.height);
    window.wakeCut=({row,col,frame,title,face})=>{
      const {F}=__pm, x=col*width, y=row*rowHeight;
      const top=y+header+label, left=(Math.round(F[0].x)-33)*3;
      ctx.fillStyle='white'; ctx.font='bold 16px sans-serif';
      if(col===0) ctx.fillText(title+'   ·   '+(face>0?'1P 단우 →':'← 1P 단우'),8,y+19);
      ctx.font='14px sans-serif';
      ctx.fillText(['G7 (3) 누운 자세','G8 (2) 손 짚기','G8 (3) 웅크려 서기','G8 (4) 대기'][col]+'    '+frame+'F',x+7,top-5);
      ctx.drawImage(document.querySelector('#screen'),left,42*3,width,height,x,top,width,height);
    };
    window.wakeStrip=()=>canvas.toDataURL().split(',')[1];
  });
}

async function sequence(page, test, face, pad=0, row) {
  await start(page,test,face,pad);
  await step(page,test.wake-2); // last frame of G7
  return page.evaluate(({wake,label:title,face,row})=>{
    const {D,F,fighter}=__pm, d=F[0];
    const trace=[];
    for(let frame=wake-1;frame<=wake+33;frame++) {
      if(frame!==wake-1) advance(1);
      const base=fighter.currentSprite(0), dir=fighter.spriteFacing?.(0) ?? d.facing;
      const id=dir<0?(D.SprLeft[base]??base):base;
      const col=[wake-1,wake,wake+6,wake+12].indexOf(frame);
      if(row!==undefined && col>=0) wakeCut({row,col,frame,title,face});
      trace.push({frame,pose:D.SprName[id],h:D.SprH[id],body:fighter.hurtRects(0),
        state:d.state,phase:d.downPhase,onGround:d.onGround,x:d.x,y:d.footY,hp:d.health,throwInv:d.wakeInv});
    }
    return trace;
  },{...test,face,row});
}

function checkWake(trace,test,face) {
  const suffix=face<0?'_L':'', name=cut=>'danwoo.'+cut+suffix;
  assert.equal(trace[0].pose,name('down_prone')); assert.ok(trace[0].body.length);
  for(const t of trace.slice(1,13)) {
    const sitting=t.frame<test.wake+6;
    assert.equal(t.pose,name(sitting?'getup_0':'getup_1'));
    assert.equal(t.h,sitting?(face>0?26:27):32);
    assert.ok(t.onGround && t.y===88 && t.phase===2 && t.state===7);
    assert.deepEqual(t.body,[],'invulnerable on '+t.frame+'F');
  }
  for(const t of trace.slice(13)) {
    assert.equal(t.pose,name(t.frame<test.wake+15?'getup_stand':'stance'));
    assert.ok(t.h===40 && t.state===0 && t.body.length>0);
  }
  assert.equal(trace[13].throwInv,6);
  const duration=trace.slice(13).findIndex(t=>t.throwInv===0);
  assert.ok(duration>=16 && duration<=18);
  return duration;
}

// Align the attacker at a legal 15px distance so timing is the only reason for a miss.
async function incoming(page,test,face,move,when) {
  await start(page,test,face);
  const lead={lp:9,clk:15,throw:0}[move];
  await step(page,when-lead-2);
  await page.evaluate(face=>{__pm.F[1].x=__pm.F[0].x+face*15;},face);
  const keys=page.keyboard;
  const buttons={lp:['a'],clk:['ArrowDown','z'],throw:['a','z']}[move];
  for(const key of buttons) await keys.down(key);
  await step(page,1);
  for(const key of buttons) await keys.up(key);
  await step(page,lead);
  return page.evaluate(()=>{
    const {F,fighter}=__pm;
    return {hp:F[0].health,contact:F[1].contact,grab:F[0].state===fighter.ST_THROWN,throwInv:F[0].wakeInv};
  });
}

async function boundaryProbes(page,test,face) {
  const hp=test.move==='ws2'?910:890;
  for(const move of ['lp','clk']) for(const firstActive of [test.wake,test.wake+6,test.wake+12]) {
    const result=await incoming(page,test,face,move,firstActive);
    const hit=firstActive===test.wake+12;
    assert.equal(result.contact,hit?'hit':'whiff'); assert.equal(result.hp,hp-(hit?30:0));
    if(hit) assert.ok(result.throwInv>0);
  }
  for(const delta of [6,12,27,30]) {
    const result=await incoming(page,test,face,'throw',test.wake+delta);
    assert.equal(result.grab,delta===30,'throw at wake +'+delta);
  }
  await start(page,test,face);
  await step(page,test.wake+10); // last kneeling frame
  await page.evaluate(()=>__pm.fighter.setControl(0));
  await page.keyboard.down('a'); await step(page,1); await page.keyboard.up('a');
  assert.ok(await page.evaluate(()=>__pm.F[0].state===__pm.fighter.ST_IDLE));
  await step(page,1);
  assert.ok(await page.evaluate(()=>__pm.F[0].state===__pm.fighter.ST_ATTACK && __pm.F[0].mv===__pm.moveId('danwoo.lp')));
}

// Check the frame at which the sheet turns, without changing the defender's input facing.
async function sideChange(page,face) {
  const test=cases[0]; await start(page,test,face); await step(page,test.wake-1);
  const samples=await page.evaluate(face=>{
    const {F,D,fighter}=__pm;
    F[1].x=F[0].x-30*face;
    return Array.from({length:13},(_,i)=>{
      if(i)advance(1);
      const base=fighter.currentSprite(0), dir=fighter.spriteFacing(0);
      return [D.SprName[dir<0?(D.SprLeft[base]??base):base],F[0].facing];
    });
  },face);
  const suffix=sign=>sign<0?'_L':'';
  assert.deepEqual(samples[0],['danwoo.getup_0'+suffix(face),face]);
  assert.deepEqual(samples[6],['danwoo.getup_1'+suffix(-face),face]);
  assert.deepEqual(samples[12],['danwoo.getup_stand'+suffix(-face),-face]);
}

async function rollWake(page,face,rollDir) {
  await start(page,cases[0],face); await step(page,88);
  await page.evaluate(()=>__pm.fighter.setControl(0));
  const key=rollDir>0?'ArrowRight':'ArrowLeft';
  await page.keyboard.down(key); await step(page,1); await page.keyboard.up(key);
  assert.ok(await page.evaluate(dir=>__pm.F[0].downPhase===3 && __pm.F[0].rollDir===dir,rollDir));
  const poses=await page.evaluate(()=>Array.from({length:40},()=>{
    advance(1); return snapshot().pose.replace(/_L$/,'');
  }));
  const changes=poses.filter((pose,i)=>!i || pose!==poses[i-1]);
  const forward=rollDir===face, prefix=forward?'danwoo.ground_forward_roll_':'danwoo.ground_roll_';
  const expected=[...(forward?['danwoo.getup_0']:[]),...[0,1,2,3].map(cut=>prefix+cut),'danwoo.getup_stand'];
  assert.deepEqual(changes.slice(0,expected.length),expected);
  assert.ok(poses.indexOf('danwoo.getup_stand')-poses.indexOf(prefix+'3')>=12);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,url,errors);
    const base=process.env.BASE_URL?await openTraining(browser,process.env.BASE_URL,errors):null;
    await prepareStrip(page);
    const durations=new Set();
    for(const [n,test] of cases.entries()) for(const [side,face] of [1,-1].entries()) {
      const trace=await sequence(page,test,face,0,2*n+side);
      checkWake(trace,test,face);
      if(base) {
        const before=await sequence(base,test.move==='throw'?{...test,wake:test.wake-15}:test,face);
        const physics=t=>t.map(({body,state,onGround,x,y,hp,phase})=>[body,state,onGround,x,y,hp,phase]);
        assert.deepEqual(physics(trace),physics(before));
        assert.ok(before.slice(1,13).every(t=>t.pose==='danwoo.crouch'));
      }
      for(const pad of [0,1,2]) durations.add(checkWake(await sequence(page,test,face,pad),test,face));
      await boundaryProbes(page,test,face);
      console.log(test.move,face,'sit / kneel / idle',test.wake,test.wake+6,test.wake+12,'strike and throw checks passed');
    }
    for(const face of [1,-1]) {
      await sideChange(page,face);
      for(const rollDir of [face,-face]) await rollWake(page,face,rollDir);
    }
    assert.deepEqual([...durations].sort(),[16,17,18]); assert.deepEqual(errors,[]);
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>wakeStrip()),'base64'));
    console.log('12 protected wake frames; post-wake throw protection lasted 16, 17 or 18 frames. No browser errors.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
