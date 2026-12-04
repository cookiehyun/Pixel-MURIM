// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_front_throw.cjs [strip.png]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining} = require('./danwoo_training.cjs');

async function pressThrow(page) {
  await page.keyboard.down('a'); await page.keyboard.down('z');
  await page.evaluate(()=>advance(1));
  await page.keyboard.up('a'); await page.keyboard.up('z');
}

async function prepare(page) {
  await page.evaluate(()=>{
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    const w=228, h=144, header=26, rowHeight=h+42;
    canvas.width=w*7; canvas.height=header+4*rowHeight;
    ctx.fillStyle='#192330'; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.font='bold 14px sans-serif'; ctx.fillStyle='#f1d88a';
    ['1. Reach','2. Grip','3. Knee','4. Push','Landed','Miss 32px: reach','Miss 32px: retract'].forEach((label,i)=>ctx.fillText(label,i*w+8,18));
    window.shot=(row,col,label,frame)=>{
      const x=col*w, y=header+row*rowHeight, [d,a]=__pm.F;
      const center=col===4 ? 0.6*d.x+0.4*a.x : (d.x+a.x)/2;
      ctx.fillStyle='#e3eeff'; ctx.font='13px sans-serif'; ctx.fillText(label,x+7,y+16);
      ctx.fillStyle='#b4c6d9'; ctx.fillText(frame+'F',x+7,y+34);
      ctx.drawImage(document.querySelector('#screen'),Math.round(center)*3-w/2,45*3,w,h,x,y+39,w,h);
    };
    window.strip=()=>canvas.toDataURL().split(',')[1];
  });
}

async function trial(page, attacker, defender, face, gap, row) {
  const max=await page.evaluate(({attacker,defender,face,gap})=>{
    setup({attacker,defender,face});
    __pm.F[1].x=96+face*gap; advance(2);
    return __pm.F[0].health;
  },{attacker,defender,face,gap});
  await pressThrow(page);
  const frames=await page.evaluate(({face,gap,row,attacker,defender})=>{
    const {F,D,fighter,moveId}=__pm, [d,a]=F;
    const id=fighter.currentSprite(1);
    const tipView=a.facing<0 ? D.SprLeft[id] ?? id : id;
    const reach=D.MvHbX[a.mv]+D.MvHbW[a.mv];
    const expected=attacker==='danwoo'?'danwoo.throw':'cheolsan.throw';
    if (a.mv!==moveId(expected)) throw Error('A+Z did not select '+expected);
    if (attacker==='danwoo') {
      // Only scan the extended hands, in native coordinates relative to the foot.
      const off=D.SprOff[tipView], w=D.SprW[tipView], ax=D.SprAX[tipView];
      let tip=0;
      for(let y=13;y<=21;y++) for(let x=0;x<w;x++)
        if(D.SprPix[off+y*w+x]>=0) tip=Math.max(tip,(x-ax)*a.facing);
      if(tip!==reach) throw Error('Hand/throw boundary '+tip+' / '+reach);
    }
    const result=[];
    let landed=false;
    for(let frame=1;frame<=82;frame++) {
      if(frame>1) advance(1);
      const base=fighter.currentSprite(1), pose=D.SprName[a.facing<0 ? D.SprLeft[base] ?? base : base];
      const s=snapshot();
      result.push({frame,pose,defPose:s.pose,life:d.health,contact:a.contact,thrown:d.state===fighter.ST_THROWN,
        down:d.state===fighter.ST_DOWN,ground:d.onGround,ax:a.x,dx:d.x,ay:a.footY,dy:d.footY,idle:a.state===fighter.ST_IDLE});
      if(row<0) continue;
      const hit=gap===reach;
      let col=hit?[1,4,22,37].indexOf(frame):frame===1?5:frame===13?6:-1;
      if(hit && !landed && d.state===fighter.ST_DOWN && d.onGround && d.downPhase===1) {col=4; landed=true;}
      if(col>=0) shot(row,col,(face<0?'R':'L')+'  Danwoo vs '+(defender==='danwoo'?'Danwoo':'Cheolsan'),frame);
    }
    return result;
  },{face,gap,row,attacker,defender});
  const f=n=>frames[n-1], suffix=face>0?'_L':'', victimSuffix=face<0?'_L':'';
  if(attacker==='cheolsan') {
    for(const s of frames.slice(0,21)) assert.equal(s.defPose,'danwoo.react_high'+victimSuffix);
    assert.ok(f(22).down && f(22).life===max-130);
    return;
  }
  if(gap>16) {
    for(const s of frames) {
      assert.equal(s.life,max); assert.equal(s.contact,'whiff'); assert.ok(!s.thrown && !s.down);
      assert.equal(s.pose,'danwoo.'+(s.frame<13?'ground_throw_0':'stance')+suffix);
    }
    assert.equal(frames.find(s=>s.idle).frame,37);
    return;
  }
  for(const s of frames) {
    const n=s.frame;
    const cut=n<4?0:n<22?1:n<37?2:3;
    if(n<61) assert.equal(s.pose,'danwoo.ground_throw_'+cut+suffix);
    assert.equal(s.thrown,n<37);
    assert.equal(s.life,n<22?max:max-110);
    assert.equal(s.contact,n<22?'pending':'hit');
    if(n>=4 && n<37) {
      assert.deepEqual([s.dx,s.ax,s.dy,s.ay],[f(4).dx,f(4).ax,88,88]);
      assert.ok((s.ax-s.dx)*face>0);
    }
  }
  assert.equal(Math.abs(f(1).ax-f(1).dx),16);
  assert.ok(f(37).down && !f(37).ground);
  assert.ok((f(37).dx-f(52).dx)*face>0);
  assert.equal(frames.find(s=>s.idle).frame,61);
  const landed=frames.find(s=>s.down && s.ground);
  assert.ok(landed);
  if(defender==='danwoo') assert.equal(landed.defPose,'danwoo.down_impact'+victimSuffix);
  console.log(defender,face<0?'R':'L','reach/grip/knee/push/land',1,4,22,37,landed.frame,'damage',110);
}

async function online(page,local,face) {
  await page.reload(); await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,face})=>{
    const {F,G,D,fighter,lockstep:net,startMatch,tick}=__pm;
    Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'danwoo',P1Char2:'cheolsan',P2Char2:'seolhwa'});
    startMatch(137); F[0].x=96; F[1].x=96+16*face; net.begin(local,2);
    const hashes=[],cuts=[]; let damage=0,land=false;
    for(let t=0;t<130;t++) {
      const input=t===66?0x550:0; // A+Z, both pressed and held
      net.captureLocal(local===1?input:0);
      net.receive('I '+(t+2)+' 0 '+(local===0?input:0).toString(16)); tick();
      if(net.frame()!==t+1) throw Error('network frame '+t);
      hashes.push(fighter.stateHash());
      const base=fighter.currentSprite(1), name=D.SprName[F[1].facing<0?D.SprLeft[base]??base:base];
      if(name.includes('ground_throw_') && cuts.at(-1)!==name) cuts.push(name);
      damage=Math.max(damage,F[0].maxHealth-F[0].health);
      if(F[0].state===fighter.ST_DOWN && F[0].downPhase===1) land=true;
    }
    net.finish(); return {hashes,cuts,damage,land};
  },{local,face});
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,process.env.GAME_URL||'http://localhost:4173',errors);
    await prepare(page);
    let row=0;
    for(const defender of ['danwoo','cheolsan']) for(const face of [-1,1]) {
      for(const gap of [16,17,32]) await trial(page,'danwoo',defender,face,gap,gap===17?-1:row);
      row++;
    }
    for(const face of [-1,1]) await trial(page,'cheolsan','danwoo',face,20,-1);
    await page.evaluate(()=>{setup({attacker:'danwoo',defender:'danwoo',face:1}); __pm.F[0].health=110;});
    await pressThrow(page);
    const ko=await page.evaluate(()=>{
      advance(21); const hp=__pm.F[0].health, held=__pm.F[0].state===__pm.fighter.ST_THROWN;
      advance(15); return {hp,held,released:__pm.F[0].state===__pm.fighter.ST_DOWN};
    });
    assert.deepEqual(ko,{hp:0,held:true,released:true});
    await page.evaluate(()=>setup({attacker:'danwoo',defender:'danwoo',face:-1}));
    await pressThrow(page);
    const interrupted=await page.evaluate(()=>{
      advance(3); __pm.fighter.applyHit(1,4,0,false); advance(28);
      return {held:__pm.F[0].state===__pm.fighter.ST_THROWN,hp:__pm.F[0].health};
    });
    assert.deepEqual(interrupted,{held:false,hp:1000});
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>strip()),'base64'));
    for(const face of [-1,1]) {
      const expected=await online(page,0,face);
      assert.deepEqual(await online(page,1,face),expected);
      assert.deepEqual(expected.cuts,[0,1,2,3].map(k=>'danwoo.ground_throw_'+k+(face>0?'_L':'')));
      assert.ok(expected.land && expected.damage===110);
    }
    assert.deepEqual(errors,[]);
    console.log('Both throw boundaries, Cheolsan/G3, and two 130-frame peer replays per facing passed.');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
