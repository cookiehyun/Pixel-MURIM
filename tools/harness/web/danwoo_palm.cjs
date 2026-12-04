// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_palm.cjs [strip.png] [results.json]
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openTraining} = require('./danwoo_training.cjs');
const step = (page,n) => page.evaluate(n=>advance(n),n);
const forwardKey = face => face>0?'ArrowLeft':'ArrowRight'; // 2P attacks 1P
const base = process.env.GAME_URL || 'http://localhost:4173';

async function setupMatch(page,defender,face,posture='hit') {
  await page.evaluate(({defender,face,posture})=>{
    const {F,setDummy,fighter}=__pm;
    setup({defender,face});
    const gap=posture==='whiff'?62:32;
    F[0].x=96-face*gap/2; F[1].x=96+face*gap/2;
    const mode=posture==='guard'?fighter.DUMMY_GUARD:posture==='crouch'?fighter.DUMMY_CGUARD:fighter.DUMMY_IDLE;
    setDummy(mode); advance(12);
  },{defender,face,posture});
}

async function startPalm(page, face, dashFrames=0) {
  const keys=page.keyboard, forward=forwardKey(face);
  await keys.down(forward); await step(page,2); await keys.up(forward); await step(page,2);
  await keys.down(forward);
  if(dashFrames) {
    await step(page,dashFrames);
    assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_DASH));
  }
  await keys.down('s'); await step(page,1); await keys.up('s'); await keys.up(forward);
  assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_ATTACK && __pm.F[1].mv===__pm.moveId('danwoo.sp1')));
}

async function observe(page, defender, face, posture, capture) {
  await setupMatch(page,defender,face,posture);
  await startPalm(page,face);
  return page.evaluate(({capture,posture})=>{
    const {D,F,fighter}=__pm, [d,a]=F, hp=d.health;
    const sprite=i=>{
      const id=fighter.currentSprite(i);
      return D.SprName[fighter.spriteFacing(i)<0?D.SprLeft[id]??id:id];
    };
    const pics=[], poses=[], victim=[], origin=a.x, ng=a.naegong;
    let active,tip,edge,damageAt,apex=0,apexFrame,flight,land,prone,travel;
    const screen=document.querySelector('#screen');
    const record=(n,label)=>{
      if(!capture) return;
      const canvas=document.createElement('canvas');canvas.width=426;canvas.height=153;
      const sx=Math.max(0,Math.min(screen.width-canvas.width,Math.round((a.x+d.x)*1.5)-213));
      canvas.getContext('2d').drawImage(screen,sx,42*3,426,153,0,0,426,153);
      pics.push({n,label,png:canvas.toDataURL()});
    };
    for(let n=1;n<=130;n++){
      if(n>1) advance(1);
      const attacking=a.state===fighter.ST_ATTACK, pose=sprite(1), other=sprite(0);
      if(attacking && pose!==poses.at(-1)) poses.push(pose);
      if(d.state===fighter.ST_DOWN && other!==victim.at(-1)) victim.push(other);
      if(n===1) record(n,'H1 (1) 파고들기');
      if(!active && fighter.hitRects(1).length) {
        active=n; travel=Math.abs(a.x-origin);record(n,'H1 (2) 첫 활성');
        const base=fighter.currentSprite(1), id=a.facing<0?D.SprLeft[base]:base;
        const w=D.SprW[id], ax=D.SprAX[id], ay=D.SprAY[id];
        const chest=[];
        for(let y=ay-26;y<=ay-19;y++) for(let x=0;x<w;x++){
          if(D.SprPix[D.SprOff[id]+y*w+x]>=0) chest.push(a.facing*(x-ax));
        }
        tip=Math.max(...chest);
        const center=Math.round(a.x);
        edge=Math.max(...fighter.hitRects(1).map(b=>a.facing>0?b.x+b.w-1-center:center-b.x));
      }
      if(d.health!==hp && !damageAt) {damageAt=n;flight=d.x;}
      if(!d.onGround && 88-d.footY>apex+1e-6) {
        apex=88-d.footY;apexFrame=n;
        if(capture && pics.length===3) pics.pop();
        record(n,'낮은 궤적 정점');
      }
      if(apex && d.onGround && land===undefined) {
        land={n,dx:+Math.abs(d.x-flight).toFixed(3),pose:other};
      }
      if(land && !prone && (other.includes('down_prone') || other.endsWith('down_1'))){
        prone=n;record(n,'다운');
      }
      if(posture==='guard' || posture==='whiff'){
        if(attacking && poses.length===3 && pics.length===2) record(n,'H1 (3) 기 남기기');
        if(attacking && poses.length===4 && pics.length===3) record(n,'H1 (4) 회수');
      }
    }
    return {active,tip,edge,damage:hp-d.health,damageAt,ng,travel:+travel.toFixed(3),apex:+apex.toFixed(3),apexFrame,land,prone,poses,victim,pics,contact:a.contact};
  },{capture,posture});
}

// Hold Up through the same block twice, giving keyboard control to each side
// in turn. The first jump is that side's first uncancelled ordinary action.
async function jumpAfterGuard(page,defender,face,side) {
  await setupMatch(page,defender,face,'guard'); await startPalm(page,face); await step(page,14);
  assert.equal(await page.evaluate(()=>__pm.F[1].contact),'guard');
  await page.evaluate(side=>__pm.fighter.setControl(side),side);
  await page.keyboard.down('ArrowUp');
  const first=await page.evaluate(side=>{
    for(let n=16;n<=90;n++){advance(1); if(__pm.F[side].state===__pm.fighter.ST_JUMP)return n;}
  },side);
  await page.keyboard.up('ArrowUp');
  assert.ok(first); return first;
}

async function commands(page,face) {
  const k=page.keyboard, f=forwardKey(face);
  await setupMatch(page,'danwoo',face); await startPalm(page,face,6);
  for(const key of ['a','s']){
    await setupMatch(page,'danwoo',face);
    await k.down('ArrowDown');await step(page,4);await k.up('ArrowDown');
    await k.down(f);await k.down(key);await step(page,1);await k.up(key);await k.up(f);
    assert.notEqual(await page.evaluate(()=>__pm.F[1].mv),await page.evaluate(()=>__pm.moveId('danwoo.sp1')));
  }
  await setupMatch(page,'danwoo',face);
  await k.down(f);await step(page,2);await k.up(f);await step(page,2);await k.down(f);
  await step(page,1);await k.up(f);
  assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_DASH));
  await step(page,19);
  assert.ok(await page.evaluate(()=>__pm.F[1].state===__pm.fighter.ST_IDLE && __pm.F[1].naegong===1000));
  await setupMatch(page,'danwoo',face);
  await k.down(f);await step(page,5);await k.down('s');await step(page,1);await k.up('s');await k.up(f);
  assert.ok(await page.evaluate(()=>__pm.F[1].mv===__pm.moveId('danwoo.hp')));
}

// Two packet streams use the online clock and the normal command decoder.
async function online(page,local,face,duringDash) {
  await page.reload();await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,face,duringDash})=>{
    const {F,G,D,lockstep:net,fighter,startMatch,moveId,tick}=__pm, forward=face>0?1:2;
    Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'danwoo',P1Char2:'cheolsan',P2Char2:'seolhwa'});
    startMatch(137);F[0].x=96;F[1].x=96+face*32;net.begin(local,2);
    const press=duringDash?67:65;
    const packet=(p,n)=>p!==1?0:n===press?forward|0x220:n===62 || (n>=65 && n<press)?forward:0;
    const hashes=[],poses=[],victim=[];
    for(let n=0;n<130;n++){
      net.captureLocal(packet(local,n));net.receive('I '+(n+2)+' 0 '+packet(1-local,n).toString(16));tick();
      if(net.frame()!==n+1) throw Error('Lockstep stalled at '+n);
      hashes.push(fighter.stateHash());
      for(const [i,changes] of [[0,victim],[1,poses]]){
        if(i?F[1].state!==fighter.ST_ATTACK || F[1].mv!==moveId('danwoo.sp1'):F[0].state!==fighter.ST_DOWN) continue;
        const id=fighter.currentSprite(i), name=D.SprName[fighter.spriteFacing(i)<0?D.SprLeft[id]??id:id];
        if(name!==changes.at(-1)) changes.push(name);
      }
    }
    net.finish();return {hashes,poses,victim,hp:F[0].health};
  },{local,face,duringDash});
}

async function saveStrip(page,rows,path) {
  const bytes=await page.evaluate(async rows=>{
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d'), h=206;
    cv.width=1704;cv.height=rows.length*h;
    ctx.fillStyle='#192330';ctx.fillRect(0,0,cv.width,cv.height);ctx.fillStyle='white';
    for(const [j,row] of rows.entries()){
      ctx.font='bold 17px sans-serif';ctx.fillText(row.title,8,j*h+20);
      for(const [i,p] of row.pics.entries()){
        const img=new Image();img.src=p.png;await img.decode();
        ctx.font='14px sans-serif';ctx.fillText(p.label+'   '+p.n+'F',i*426+8,j*h+45);
        ctx.drawImage(img,i*426,j*h+53);
      }
    }
    return cv.toDataURL().split(',')[1];
  },rows);
  fs.writeFileSync(path,Buffer.from(bytes,'base64'));
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,base,errors), rows=[], results=[];
    for(const face of [1,-1]){
      await commands(page,face);
      for(const defender of ['danwoo','cheolsan']){
        for(const posture of ['hit','guard','whiff','crouch']){
          const capture=!!process.argv[2] && posture!=='crouch';
          const {pics,...r}=await observe(page,defender,face,posture,capture);
          console.log(defender,face,posture,JSON.stringify(r));
          assert.equal(r.active,15);assert.equal(r.ng,700);
          assert.equal(r.tip,16);assert.equal(r.edge,r.tip);
          assert.deepEqual(r.poses,[0,1,2,3].map(i=>'danwoo.ground_palm_'+i+(face>0?'_L':'')));
          assert.equal(r.damage,posture==='guard'?18:posture==='whiff'?0:75);
          assert.equal(r.contact,posture==='crouch'?'hit':posture);
          if(posture==='hit'||posture==='crouch'){
            assert.equal(r.damageAt,15);assert.ok(r.apex>0 && r.land.dx>3*r.apex && r.prone);
            if(defender==='danwoo'){
              const suffix=face<0?'_L':'';
              assert.deepEqual(r.victim.slice(0,7),
                ['launched_0','launched_1','launched_2','launched_3','down_impact','down_bounce','down_prone']
                  .map(key=>'danwoo.'+key+suffix));
            }
          }
          if(posture==='whiff') assert.ok(Math.abs(r.travel-16)<1e-8);
          if(posture==='guard'){
            r.attackerJump=await jumpAfterGuard(page,defender,face,1);
            r.defenderJump=await jumpAfterGuard(page,defender,face,0);
            r.adv=r.defenderJump-r.attackerJump;
            console.log('guard jumps',r.attackerJump,r.defenderJump,r.adv);
            assert.equal(r.adv,-8);
          }
          if(capture){
            assert.equal(pics.length,4);
            rows.push({title:'단우 '+(face>0?'←':'→')+'    상대 '+(defender==='danwoo'?'단우':'철산')+'    '+({hit:'명중',guard:'선 가드',whiff:'헛침'})[posture],pics});
          }
          results.push({defender,facing:face>0?'left':'right',posture,...r});
        }
      }
    }
    if(process.argv[2]) await saveStrip(page,rows,process.argv[2]);
    if(process.argv[3]) fs.writeFileSync(process.argv[3],JSON.stringify(results,null,2)+'\n');
    for(const face of [-1,1]) for(const duringDash of [false,true]){
      const host=await online(page,0,face,duringDash);
      assert.deepEqual(await online(page,1,face,duringDash),host);
      assert.equal(host.hp,925);
      assert.deepEqual(host.poses,[0,1,2,3].map(i=>'danwoo.ground_palm_'+i+(face>0?'_L':'')));
      assert.ok(host.victim.some(p=>p.includes('launched_2')) && host.victim.some(p=>p.includes('down_prone')));
    }
    console.log('Both H1 commands, both views, all 130 online frames matched.');
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
