// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_shoulder_throw.cjs [strip.png]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining} = require('./danwoo_training.cjs');

async function press(page) {
  await page.keyboard.down('s'); await page.keyboard.down('x');
  await page.evaluate(() => advance(1));
  await page.keyboard.up('s'); await page.keyboard.up('x');
}

async function prepare(page) {
  await page.evaluate(() => {
    const {F,D,fighter} = __pm;
    window.readPose = i => {
      const f=F[i], base=fighter.currentSprite(i);
      const left=fighter.spriteFacing(i)<0, alt=D.SprLeft[base];
      const id=left && alt!=null ? alt : base;
      const ax=left && alt==null ? D.SprW[id]-1-D.SprAX[id] : D.SprAX[id];
      const x0=Math.floor(f.x+0.5)-ax;
      return {id:D.SprName[id], facing:f.facing, x:f.x, y:f.footY, x0, x1:x0+D.SprW[id]-1};
    };
    const strip=document.createElement('canvas'), ctx=strip.getContext('2d');
    const w=228,h=183,top=30,rowHeight=h+29;
    strip.width=8*w; strip.height=top+4*rowHeight;
    ctx.fillStyle='#192330'; ctx.fillRect(0,0,strip.width,strip.height);
    ctx.font='bold 15px sans-serif'; ctx.fillStyle='#ffdc8d';
    ['Attempt','1. Grip','2. Shoulder','3. Toss','4. Impact','4. Finish','Miss: reach','Miss: retract']
      .forEach((label,i)=>ctx.fillText(label,i*w+8,20));
    window.shot=(row,col,label)=>{
      const x=col*w,y=top+row*rowHeight;
      ctx.fillStyle='#e3eeff'; ctx.font='14px sans-serif'; ctx.fillText(label,x+6,y+19);
      const center=Math.round((F[0].x+F[1].x)/2);
      ctx.drawImage(document.querySelector('#screen'),center*3-w/2,31*3,w,h,x,y+26,w,h);
    };
    window.image=()=>strip.toDataURL().split(',')[1];
  });
}

async function trial(page, defender, facing, gap, row, wall) {
  const max=await page.evaluate(({defender,facing,gap,wall})=>{
    setup({defender,face:-facing});
    const [v,a]=__pm.F;
    if (wall==='back') a.x=facing>0?a.halfW:192-a.halfW;
    if (wall==='front') a.x=facing>0?192-v.halfW-gap:v.halfW+gap;
    v.x=a.x+facing*gap; advance(2);
    return v.health;
  },{defender,facing,gap,wall});
  await press(page);
  const frames=await page.evaluate(({row,gap,defender,facing})=>{
    const {F,moveId,fighter}=__pm, [v,a]=F, result=[];
    if(a.mv!==moveId('danwoo.throw2')) throw Error('S+X selected move '+a.mv);
    for(let n=1;n<=51;n++) {
      if(n>1) advance(1);
      const owner=readPose(1), victim=readPose(0);
      result.push({owner,victim,life:v.health,held:v.state===fighter.ST_THROWN,
        down:v.state===fighter.ST_DOWN && v.onGround, idle:a.state===fighter.ST_IDLE});
      const col=gap===16?[1,4,14,24,28,47].indexOf(n):n===1?6:n===13?7:-1;
      if(row>=0 && col>=0) shot(row,col,'Danwoo '+(facing>0?'R':'L')+'  vs  '+defender+'    '+n+'F');
    }
    return result;
  },{row,gap,defender,facing});
  const suffix=dir=>dir<0?'_L':'';
  for(let n=1;n<=frames.length;n++) {
    const {owner,victim,life,held,down,idle}=frames[n-1];
    if(gap>16) {
      assert.equal(owner.id,'danwoo.'+(n<13?'ground_throw_0':'stance')+suffix(facing));
      assert.ok(life===max && !held && !down && owner.facing===facing);
      assert.equal(idle,n>=37);
      continue;
    }
    const cut=n<4?-1:n<10?0:n<19?1:n<28?2:3;
    const dir=n<10?facing:-facing;
    assert.equal(owner.facing,dir);
    const pose=n>=49?'stance':cut===-1?'ground_throw_0':'ground_shoulder_'+cut;
    assert.equal(owner.id,'danwoo.'+pose+suffix(dir));
    assert.equal(held,n<28); assert.equal(down,n>=28);
    assert.equal(life,n<28?max:max-110);
    if(n>=10 && n<28) {
      assert.equal(victim.facing,facing);
      assert.equal(victim.id,defender==='danwoo'?'danwoo.launched_2'+suffix(facing):'cheolsan.down_0');
    }
    if(n<10 && defender==='danwoo') assert.equal(victim.id,'danwoo.react_high'+suffix(-facing));
    if(n===28 && defender==='danwoo') assert.equal(victim.id,'danwoo.down_impact'+suffix(facing));
    if(n>=28) assert.ok((victim.x-owner.x)*facing<0 && victim.facing===facing && victim.y===88);
    if(wall) for(const sprite of [owner,victim]) assert.ok(sprite.x0>=0 && sprite.x1<192,
      JSON.stringify({wall,defender,facing,n,sprite}));
  }
  if(gap===16) {
    const positions=frames.slice(9,28).map(f=>(f.victim.x-f.owner.x)*facing);
    assert.ok(positions[0]>0 && positions.at(-1)<0);
    assert.ok(positions.every((p,i)=>!i || p<positions[i-1]));
    assert.ok(frames[16].victim.y<frames[9].victim.y && frames[23].victim.y>frames[16].victim.y);
    const end=frames[27];
    console.log(defender,facing>0?'R':'L',wall||'center','landing 28F; owner/victim x',end.owner.x,end.victim.x,'damage',max-end.life);
  }
}

async function online(page,local,facing) {
  await page.reload(); await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,facing})=>{
    const {F,G,lockstep:net,fighter,startMatch,tick}=__pm;
    Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'danwoo',P1Char2:'cheolsan',P2Char2:'seolhwa'});
    startMatch(137); F[1].x=96; F[0].x=96+16*facing; net.begin(local,2);
    const hashes=[]; let swapped=false;
    for(let t=0;t<130;t++) {
      const input=t===66?0xaa0:0; // S+X (held and pressed)
      net.captureLocal(local===1?input:0);
      net.receive('I '+(t+2)+' 0 '+(local===0?input:0).toString(16)); tick();
      if(net.frame()!==t+1) throw Error('network frame '+t);
      hashes.push(fighter.stateHash());
      if(F[0].state===fighter.ST_DOWN && F[0].onGround)
        swapped ||= (F[0].x-F[1].x)*facing<0 && F[1].facing===-facing && F[0].facing===facing;
    }
    net.finish(); return {hashes,swapped,damage:F[0].maxHealth-F[0].health};
  },{local,facing});
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,process.env.GAME_URL||'http://localhost:4173',errors);
    await prepare(page);
    let row=0;
    for(const defender of ['danwoo','cheolsan']) for(const facing of [1,-1]) {
      for(const gap of [16,17,32]) await trial(page,defender,facing,gap,gap===17?-1:row);
      for(const wall of ['front','back']) await trial(page,defender,facing,16,-1,wall);
      row++;
    }
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>image()),'base64'));
    for(const facing of [1,-1]) {
      await page.evaluate(face=>setup({attacker:'cheolsan',defender:'danwoo',face}),facing);
      await press(page);
      assert.ok(await page.evaluate(()=>__pm.F[1].mv===__pm.moveId('cheolsan.ovh') && __pm.F[0].state!==__pm.fighter.ST_THROWN));
    }
    await page.evaluate(()=>{
      setup({defender:'danwoo',face:-1}); __pm.F[0].health=110;
      if (__pm.D.SprName.includes('danwoo.ovh_1__fx')) throw Error('Retired overhead effect is still installed');
    });
    await press(page);
    const ko=await page.evaluate(()=>{
      const {F,fighter}=__pm;
      // Try the existing A+Z escape before the turn. F2 has no break yet.
      F[0].bufAtk=fighter.MV_THROW; F[0].bufAge=0; advance(26);
      const before=[F[0].health,F[0].state===fighter.ST_THROWN]; advance(1);
      return [...before,F[0].health,F[0].state===fighter.ST_DOWN,F[0].onGround];
    });
    assert.deepEqual(ko,[110,true,0,true,true]);
    for(const facing of [1,-1]) {
      const a=await online(page,0,facing);
      assert.deepEqual(await online(page,1,facing),a);
      assert.ok(a.swapped && a.damage===110);
    }
    assert.deepEqual(errors,[]);
    console.log('Both walls, both victims, S+X whiffs, Cheolsan overhead and 130-frame peer replays passed.');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
