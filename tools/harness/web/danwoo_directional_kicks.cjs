// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_directional_kicks.cjs [comparison.png]
// BASE_URL optionally compares ordinary jumps and Cheolsan air attacks to a previous build.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {openTraining} = require('./danwoo_training.cjs');

const url = process.env.GAME_URL || 'http://localhost:4173';
const forward = dir => dir > 0 ? 'ArrowRight' : 'ArrowLeft';
const step = (page, count) => page.evaluate(n => advance(n), count);
async function chord(page, keys) {
  for (const key of keys) await page.keyboard.down(key);
  await step(page, 1);
  for (const key of keys) await page.keyboard.up(key);
}
const kick = (page, dir, hop) => chord(page, hop ? [forward(dir),'ArrowUp','x'] : [forward(dir),'x']);
async function reset(page, dir, {dist=48, attacker='danwoo', defender='cheolsan', dummy=1}={}) {
  await page.evaluate(({dir,dist,attacker,defender,dummy}) => {
    setup({face:-dir,attacker,defender});
    __pm.F[1].x = __pm.F[0].x - dir * dist;
    __pm.setDummy(dummy);
    advance(12);
    window.kickOrigin = __pm.F[1].x;
  },{dir,dist,attacker,defender,dummy});
}
async function selected(page, name, side=1) {
  assert.ok(await page.evaluate(({side,name}) => {
    const {F,fighter,moveId}=__pm, a=F[side];
    return a.state===fighter.ST_ATTACK && a.mv===moveId(a.kit+'.'+name);
  },{side,name}), 'Expected '+name);
}

async function inputChecks(page, dir) {
  const key=forward(dir);
  await reset(page,dir);
  await chord(page,['x']); await selected(page,'hk');
  for (const delay of [0,1,2]) {
    await reset(page,dir); await page.keyboard.down(key); await page.keyboard.down('ArrowUp');
    await step(page,delay); await chord(page,['x']); await step(page,1);
    if(delay<2) await selected(page,'uf4');
    else assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_JUMP && !__pm.F[1].airAttacked));
    await page.keyboard.up('ArrowUp'); await page.keyboard.up(key);
  }
  for (const held of [1,6]) {
    await reset(page,dir); await page.keyboard.down(key); await page.keyboard.down('ArrowUp');
    await step(page,held); await page.keyboard.up('ArrowUp'); await page.keyboard.up(key); await step(page,3);
    assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_JUMP && !__pm.F[1].onGround));
  }
  await reset(page,dir); await chord(page,[key]); await step(page,1); await chord(page,[key]);
  assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_DASH));
  await reset(page,dir); await chord(page,[key]); await step(page,1);
  await page.keyboard.down(key); await chord(page,['x']); await selected(page,'f4');
  const deferredDash=await page.evaluate(()=>Array.from({length:40},()=>{
    advance(1); return __pm.F[1].state===__pm.fighter.ST_DASH;
  }).some(Boolean));
  assert.equal(deferredDash,false);
  await page.keyboard.up(key);
}

// Sample the real input loop from takeoff through the first actionable frame after landing.
async function jumpTrace(page, dir, travel, char, button, pressFrame=9) {
  await reset(page,dir,{attacker:char});
  const held=['ArrowUp'];
  if(travel) held.push(forward(dir*travel));
  for(const key of held) await page.keyboard.down(key);
  const frames=[];
  const sample=async n=>frames.push(...await page.evaluate(n=>Array.from({length:n},()=>{
    advance(1);
    const {F,D,fighter}=__pm, a=F[1], base=fighter.currentSprite(1);
    const id=a.facing<0?(D.SprLeft[base]??base):base;
    return {x:a.x,y:a.footY,vx:a.vx,vy:a.vy,ground:a.onGround,state:a.state,
      pose:D.SprName[id],press:a.inPress,attacked:a.airAttacked,hits:fighter.hitRects(1),hp:F[0].health};
  }),n));
  await sample(6); // Includes the two-frame up-forward grace period.
  for(const key of held) await page.keyboard.up(key);
  await sample(pressFrame-7);
  if(button) await page.keyboard.down(button);
  await sample(1);
  if(button) await page.keyboard.up(button);
  await sample(72-pressFrame);
  if(button) assert.equal(frames[pressFrame-1].press,1<<'aszx'.indexOf(button),'button sampled on '+pressFrame+'F');
  return frames.map(({press,...frame})=>frame);
}

async function ordinaryJumps(page,base,dir) {
  const keys=['a','s','z','x'];
  for(const travel of [0,1,-1]) {
    const plain=await jumpTrace(page,dir,travel,'danwoo');
    const air=plain.filter(f=>!f.ground);
    assert.ok(air.length>30 && air.every(f=>!f.attacked && !f.hits.length && f.pose.startsWith('danwoo.jump')));
    assert.equal(Math.sign(air.at(-1).x-air[0].x),dir*travel || 0);
    const land=plain.findIndex((f,i)=>i>0 && f.ground && !plain[i-1].ground)+1;
    assert.ok(land>30 && land<72);
    if(base) {
      // Older builds can enter a forward jump immediately. Compare trajectories from takeoff.
      const old=(await jumpTrace(base,dir,travel,'danwoo')).filter(f=>!f.ground);
      assert.deepEqual(air,old);
    }
    for(const key of keys) {
      for(const frame of [9,land]) { // Rising and airborne at the start of the landing frame.
        assert.deepEqual(await jumpTrace(page,dir,travel,'danwoo',key,frame),plain,
          'jump changed: '+[dir,travel,key,frame]);
      }
    }
    console.log('Danwoo jump',dir,travel,'landing',land+'F','A/S/Z/X matched the no-button trajectory');
  }
  await reset(page,dir,{attacker:'cheolsan'});
  await chord(page,[forward(dir),'x']); await selected(page,'hk');
  for(const key of keys) {
    const seq=await jumpTrace(page,dir,1,'cheolsan',key);
    const cut='cheolsan.'+('as'.includes(key)?'jp':'jk');
    assert.ok(seq.some(f=>!f.ground && f.attacked && f.pose===cut && f.hits.length));
    if(base) assert.deepEqual(seq,await jumpTrace(base,dir,1,'cheolsan',key),'Cheolsan '+key);
  }
}

async function arcadeJump(page,dir) {
  const result=await page.evaluate(dir=>{
    const {F,G,fighter,startMatch,setDummy}=__pm;
    Object.assign(G,{GameMode:3,P1Char:'cheolsan',P2Char:'danwoo',HumanIndex:0,
      Multi:false,WatchMode:false,StoryFight:false,CpuLevel:2});
    for(const seed of [17,67,137,19,23]) {
      startMatch(seed); setDummy(fighter.DUMMY_CPU);
      F[1].x=96-dir*24; F[0].x=96+dir*24;
      let jump=0, near=0, landing=0;
      for(let t=1;t<=1800;t++) {
        const a=F[1], wasJump=a.state===fighter.ST_JUMP;
        const couldKick=wasJump && a.vy>0 && Math.abs(a.x-F[0].x)<26;
        advance(1);
        if(wasJump && (a.inPress || a.state===fighter.ST_ATTACK || a.airAttacked))
          throw Error('CPU attacked during an ordinary jump');
        if(!wasJump && a.state===fighter.ST_JUMP && !landing) { jump=t; near=0; }
        if(couldKick && !landing) near=t;
        if(wasJump && a.onGround && near && !landing) landing=t;
        if(landing && a.state===fighter.ST_ATTACK && a.onGround)
          return {seed,jump,near,landing,nextAttack:t};
      }
    }
    throw Error('CPU did not finish a close jump and resume fighting');
  },dir);
  assert.ok(result.jump<result.near && result.near<=result.landing && result.landing<result.nextAttack);
  console.log('Arcade CPU',dir,result);
}

async function makeStrip(page) {
  await page.evaluate(()=>{
    const sheet=document.createElement('canvas'), w=200, h=193;
    sheet.width=6*w; sheet.height=4*h;
    const ctx=sheet.getContext('2d');
    ctx.fillStyle='#192331'; ctx.fillRect(0,0,sheet.width,sheet.height);
    window.captureKick=({row,col,label,frame,boxes=false})=>{
      const {F,D,fighter}=__pm,a=F[1],id=fighter.currentSprite(1);
      const spr=a.facing<0?(D.SprLeft[id]??id):id;
      const root=Math.round(a.x),foot=Math.round(a.footY);
      const camera=col===5?Math.round((a.x+F[0].x)/2)-32:Math.round(kickOrigin)-(a.facing>0?23:44);
      const x=col*w, y=row*h, left=camera*3, top=36*3;
      ctx.fillStyle='white'; ctx.font='bold 14px sans-serif';
      ctx.fillText(label+'  '+frame+'F',x+6,y+19);
      ctx.drawImage(document.querySelector('#screen'),left,top,w,167,x,y+25,w,167);
      if (boxes) for (const b of fighter.hitRects(1)) {
        for(let cy=b.y;cy<b.y+b.h;cy++) for(let cx=b.x;cx<b.x+b.w;cx++) {
          const sx=cx-root+D.SprAX[spr],sy=cy-foot+D.SprAY[spr];
          if(sx<0||sx>=D.SprW[spr]||sy<0||sy>=D.SprH[spr]||D.SprPix[D.SprOff[spr]+sy*D.SprW[spr]+sx]<0)
            throw Error('Strike outside sprite '+D.SprName[spr]+' at '+sx+','+sy);
        }
        ctx.strokeStyle='#ffcc63'; ctx.strokeRect(x+b.x*3-left+0.5,y+25+b.y*3-top+0.5,3*b.w-1,3*b.h-1);
      }
    };
    window.kickPNG=()=>sheet.toDataURL().split(',')[1];
  });
}

async function poses(page, dir, hop, row) {
  const name=hop?'uf4':'f4', prefix='danwoo.ground_'+(hop?'uf4':'ws4')+'_', suffix=dir<0?'_L':'';
  await reset(page,dir,{dist:72}); await kick(page,dir,hop); await selected(page,name);
  const frames=hop?[1,7,15,21,39]:[1,10,16,22,37];
  const cuts=hop?[0,1,2,3]:[1,1,2,3], labels=hop?['E4 도약 준비','무릎 접고 도약','첫 활성','착지','대기']:['E3 무릎 들기','전진','첫 활성','회수','대기'];
  for (let frame=1; frame<=frames[4]; frame++) {
    if (frame>1) await step(page,1);
    const state=await page.evaluate(()=>{
      const {F,D,fighter,moveId}=__pm,a=F[1],base=fighter.currentSprite(1);
      return {pose:D.SprName[a.facing<0?(D.SprLeft[base]??base):base],x:a.x,foot:a.footY,ground:a.onGround,
        low:['clk','chk'].every(k=>fighter.evades(1,D.MvLevel[moveId('danwoo.'+k)])),active:fighter.inActive(1)};
    });
    const air=hop && frame>=7 && frame<=20;
    assert.equal(state.ground,!air); assert.equal(state.foot<88,air); assert.equal(state.low,air);
    assert.equal(state.active,frame>=frames[2] && frame<frames[3]);
    const col=frames.indexOf(frame);
    if(col>=0) {
      assert.equal(state.pose,(col===4?'danwoo.stance':prefix+cuts[col])+suffix);
      await page.evaluate(a=>captureKick(a),{row,col,label:labels[col]+(col===0?(dir>0?' →':' ←'):''),frame,boxes:col===2});
    }
    if(frame===frames[4]) assert.ok(Math.abs((state.x-(96-dir*72))*dir-(hop?8:4))<1e-6);
  }
}

async function guardAndReach(page,dir,hop,row) {
  const first=hop?15:16;
  for(const dummy of [2,4]) {
    await reset(page,dir,{dist:18,dummy}); await kick(page,dir,hop); await step(page,first-2);
    assert.ok(await page.evaluate(()=>__pm.F[0].state===__pm.fighter.ST_GUARD));
    assert.equal(await page.evaluate(()=>__pm.F[0].crouch),dummy===4);
    await step(page,1);
    const state=await page.evaluate(()=>({hp:__pm.F[0].health,contact:__pm.F[1].contact,launch:__pm.fighter.canAirFollow(0),ground:__pm.F[0].onGround}));
    const hit=dummy===4;
    assert.deepEqual(state,{hp:1080-(hit?(hop?90:70):0),contact:hit?'hit':'guard',launch:hit&&hop,ground:!(hit&&hop)});
    if(hit&&!hop) {
      await step(page,10); // Let the hit flash clear while both fighters still show the contact.
      await page.evaluate(a=>captureKick(a),{row,col:5,label:'앉은 가드 명중 후',frame:first+10});
    }
  }
  for(const low of [false,true]) {
    const hits=[];
    for(let dist=14;dist<=41;dist++) {
      await reset(page,dir,{dist,dummy:low?4:1});
      await kick(page,dir,hop);
      if(low) {await page.evaluate(()=>__pm.fighter.setControl(0)); await page.keyboard.down('ArrowDown');}
      const touch=await page.evaluate(({first,low})=>{
        const {F,fighter}=__pm,health=F[0].health;
        for(let frame=2;frame<first+6;frame++) {
          advance(1);
          if (F[0].health<health) {if(frame<first) throw Error('Early hit'); return frame;}
          if (F[0].crouch!==low || F[0].state===fighter.ST_GUARD) throw Error('Wrong target posture');
        }
        return 0;
      },{first,low});
      if(low) await page.keyboard.up('ArrowDown');
      if(touch) hits.push(dist);
    }
    assert.deepEqual(hits,Array.from({length:hits.length},(_,i)=>14+i));
    const edge=hits.at(-1);
    assert.equal(edge,(hop?36:31)-Number(dir<0));
    console.log(hop?'E4':'E3',dir,low?'crouching':'standing',edge,edge+1);
  }
}

async function lowTrial(page, dir, slot, frame) {
  const first=slot==='clk'?16:12, lead=first-frame;
  // Start the earlier kick, then transfer the keyboard to the other fighter.
  await reset(page,dir,{dist:17,defender:'danwoo'});
  const low=()=>chord(page,['ArrowDown',slot==='clk'?'z':'x']);
  if(lead>=0){
    await page.evaluate(()=>__pm.fighter.setControl(0));
    await low(); await selected(page,slot,0); await step(page,lead-1);
    await page.evaluate(()=>__pm.fighter.setControl(1)); await kick(page,dir,true);
    await step(page,frame-1);
  } else {
    await kick(page,dir,true); await step(page,-lead-1);
    await page.evaluate(()=>__pm.fighter.setControl(0));
    await low(); await selected(page,slot,0); await step(page,first-1);
  }
  const result=await page.evaluate(()=>({hp:__pm.F[1].health,low:__pm.F[0].contact}));
  assert.equal(result.hp,frame<7?(slot==='clk'?962:887):1000,slot+' vs E4 at '+frame+'F '+JSON.stringify(result));
  assert.equal(result.low,frame<7?'counter':'whiff');
}

async function juggle(page,dir,row) {
  await reset(page,dir,{dist:18,defender:'danwoo'}); await kick(page,dir,true);
  await step(page,14);
  assert.ok(await page.evaluate(()=>__pm.fighter.canAirFollow(0) && snapshot().pose.includes('.launched_0') && __pm.F[0].health===910));
  await step(page,23);
  assert.ok(await page.evaluate(()=>snapshot().pose.includes('.launched_1')));
  await page.evaluate(a=>captureKick(a),{row,col:5,label:'미러전 G6 상승',frame:38});
  await step(page,24); await chord(page,['a']); await selected(page,'lp'); // E4 63F
  const second=await page.evaluate(()=>Array.from({length:42},(_,i)=>{
    if(i)advance(1); const {F,combat}=__pm;
    return {hp:F[0].health,contact:F[1].contact,combo:combat.comboCount(1),ground:F[0].onGround};
  }));
  const at=second.findIndex(s=>s.hp===880);
  assert.ok(at>=0 && second[at].contact==='air' && second[at].combo===2 && !second[at].ground);
  assert.ok(second.slice(at).some(s=>s.ground));
  console.log('mirror',dir,'jab input 63F, contact',63+at,'landing',63+second.findIndex((s,i)=>i>at&&s.ground));
}

async function lockstep(page, local, dir) {
  await page.reload(); await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,dir})=>{
    const {D,G,F,lockstep:net,startMatch,tick,fighter,moveId}=__pm;
    Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'danwoo',P1Char2:'cheolsan',P2Char2:'seolhwa'});
    startMatch(137); F[0].x=96-dir*9; F[1].x=96+dir*9; net.begin(local,2);
    const hashes=[], moves=[], ignored=[]; let launch=false,air=false;
    const fwd=dir>0?2:1;
    // Ground E4, a plain vertical jump with four separate buttons, then ground E3.
    const packets=new Map([[66,0x884|fwd],[88,4],[91,0x110],[94,0x220],[97,0x440],[100,0x880],[110,0x880|fwd]]);
    const raw=(side,t)=>side===0?(packets.get(t)??0):0;
    for(let t=0;t<130;t++){
      const jumping=F[0].state===fighter.ST_JUMP;
      net.captureLocal(raw(local,t)); net.receive('I '+(t+2)+' 0 '+raw(1-local,t).toString(16)); tick();
      if(net.frame()!==t+1)throw Error('Lockstep stalled');
      hashes.push(fighter.stateHash());
      if(jumping && F[0].inPress) {
        if(F[0].state!==fighter.ST_JUMP || F[0].airAttacked) throw Error('Online air attack');
        ignored.push(F[0].inPress);
      }
      if(F[0].state===fighter.ST_ATTACK){
        const key=['uf4','f4'].find(k=>F[0].mv===moveId('danwoo.'+k));
        if(key!==moves.at(-1))moves.push(key);
        if(key==='uf4' && !F[0].onGround)air=true;
      }
      if(fighter.canAirFollow(1) && D.SprName[fighter.currentSprite(1)].includes('launched_'))launch=true;
    }
    net.finish(); return {hashes,moves,air,launch,ignored};
  },{local,dir});
}

(async()=>{
  const errors=[],browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const page=await openTraining(browser,url,errors);
    const base=process.env.BASE_URL?await openTraining(browser,process.env.BASE_URL,errors):null;
    await makeStrip(page);
    for(const [side,dir] of [1,-1].entries()){
      await inputChecks(page,dir);
      await ordinaryJumps(page,base,dir);
      await arcadeJump(page,dir);
      for(const [k,hop] of [true,false].entries()){
        const row=2*side+k;
        await poses(page,dir,hop,row); await guardAndReach(page,dir,hop,row);
        if(hop) await juggle(page,dir,row);
      }
      for(const slot of ['clk','chk']) for(const at of [6,7,15]) await lowTrial(page,dir,slot,at);
    }
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>kickPNG()),'base64'));
    for(const dir of [1,-1]) {
      const peer=await lockstep(page,0,dir); assert.deepEqual(peer,await lockstep(page,1,dir));
      assert.deepEqual(peer.moves,['uf4','f4']); assert.ok(peer.air && peer.launch);
      assert.deepEqual(peer.ignored,[1,2,4,8]);
    }
    assert.deepEqual(errors,[]);
    console.log('Both peer hashes matched for 130 frames; all input, combat and facing checks passed.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
