// CHROME_PATH=/usr/bin/chromium [BASE_URL=http://localhost:4189] node tools/harness/web/danwoo_roll.cjs [strip.png]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining, danwooAttack} = require('./danwoo_training.cjs');

async function roll(page, face, forward, pad, wall, capture) {
  await page.evaluate(face => setup({defender:'danwoo',face}), face);
  await danwooAttack(page, 'ws2', face);
  await page.evaluate(n => advance(n), 88 + pad);
  await page.evaluate(({face,wall,capture}) => {
    const {F,fighter} = __pm;
    if (capture) F[1].x = F[0].x + face * 42; // Keep each silhouette visible on the strip.
    if (wall) {
      // Apply the same offset to the pair, preserving the post-D1 gap.
      const offset = (wall < 0 ? 20 : 172) - F[0].x;
      F[0].x += offset;
      F[1].x = Math.max(8, Math.min(184, F[1].x + offset));
      if ((F[1].x-F[0].x)*face <= 0) throw Error('wall setup reversed');
    }
    fighter.setControl(0);
  }, {face,wall,capture});
  const direction = forward ? face : -face;
  const key = direction > 0 ? 'ArrowRight' : 'ArrowLeft';
  const prone = await page.evaluate(() => snapshot().pose);
  assert.match(prone, /down_prone/);
  await page.keyboard.down(key);
  await page.evaluate(() => advance(1));
  await page.keyboard.up(key);
  const frames = await page.evaluate(({capture}) => {
    const {D,F,fighter} = __pm, d = F[0];
    const records = [];
    // Keep the camera fixed across the captures so the movement stays visible.
    const width = 360, height = 153;
    const origin = Math.max(0, Math.min(576-width, Math.round(d.x*3)-width/2));
    let previous;
    for (let frame=1; frame<=40; frame++) {
      if(frame>1) advance(1);
      const base = fighter.currentSprite(0), facing = fighter.spriteFacing(0);
      const id = facing < 0 ? D.SprLeft[base] ?? base : base;
      const pose = D.SprName[id], x = Math.trunc(d.x+0.5)-D.SprAX[id];
      const body = d.downPhase===3 && d.state===fighter.ST_DOWN ? fighter.hurtRects(0,undefined,true) : [];
      const record = {frame,pose,phase:d.downPhase,state:d.state,x:d.x,facing,opponent:F[1].x,
        span:[x,x+D.SprW[id]-1],height:D.SprH[id],hp:d.health,wakeInv:d.wakeInv,
        vulnerable:fighter.hurtRects(0).length>0,
        bodyHeight:body.length?Math.max(...body.map(b=>b.y+b.h))-Math.min(...body.map(b=>b.y)):0};
      if(capture && previous!==pose) {
        const canvas=document.createElement('canvas');
        canvas.width=width; canvas.height=height;
        canvas.getContext('2d').drawImage(document.querySelector('#screen'),origin,42*3,width,height,0,0,width,height);
        record.png=canvas.toDataURL();
      }
      records.push(record); previous=pose;
    }
    return records;
  },{capture});
  assert.equal(frames[0].phase,3);
  assert.ok(frames.every(t=>t.hp===910));
  return frames;
}

// Keep the opponent at jab distance during startup, isolating the protection
// boundary from roll travel. Sample both the artwork's body and the strike.
async function jabAt(page,face,contactFrame) {
  await page.evaluate(face=>setup({defender:'danwoo',face}),face);
  await danwooAttack(page,'ws2',face);
  await page.evaluate(()=>{advance(88);__pm.fighter.setControl(0);});
  const back=face>0?'ArrowLeft':'ArrowRight';
  await page.keyboard.down(back); await page.evaluate(()=>advance(1)); await page.keyboard.up(back);
  await page.evaluate(({contactFrame,face})=>{
    const {F,fighter}=__pm;
    fighter.setControl(1);
    advance(contactFrame-11);
    F[1].x=F[0].x+face*12;
  },{contactFrame,face});
  await page.keyboard.down('a'); await page.evaluate(()=>advance(1)); await page.keyboard.up('a');
  const result=await page.evaluate(face=>{
    const {F,fighter,moveId}=__pm;
    if(F[1].mv!==moveId('danwoo.lp')) throw Error('jab input failed');
    for(let i=0;i<9;i++){
      F[1].x=F[0].x+face*12;
      advance(1);
    }
    const body=fighter.hurtRects(0,undefined,true);
    return {hp:F[0].health,contact:F[1].contact,pose:snapshot().pose,
      overlap:fighter.hitRects(1).some(a=>body.some(b=>fighter.intersection(a,b)))};
  },face);
  if(contactFrame<36) {
    assert.ok(result.overlap && result.hp===910,JSON.stringify(result));
    assert.match(result.pose,/ground_roll_[12]/);
  } else {
    assert.equal(result.hp,880); assert.equal(result.contact,'hit');
  }
  console.log('jab',face,contactFrame,result);
}

async function strip(page, rows, path) {
  const img = await page.evaluate(async rows => {
    const w=360,h=153, band=30, header=31;
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    canvas.width=w*5; canvas.height=rows.length*(h+band+header);
    ctx.fillStyle='#192330'; ctx.fillRect(0,0,canvas.width,canvas.height);
    for(const [row,{label,shots}] of rows.entries()){
      const y=row*(h+band+header);
      ctx.fillStyle='white'; ctx.font='bold 17px sans-serif'; ctx.fillText(label,8,y+21);
      for(const [i,t] of shots.entries()){
        const pic=new Image(); pic.src=t.png; await pic.decode();
        ctx.drawImage(pic,i*w,y+band+header);
        ctx.fillStyle='#c9dbea'; ctx.font='15px sans-serif';
        ctx.fillText(['G9 (1) 몸 말기','G9 (2) 머리 위로','G9 (3) 웅크려 착지','G9 (4) 가드','G8 (4) 대기'][i]+'   '+t.frame+'F',i*w+8,y+band+21);
      }
    }
    return canvas.toDataURL().split(',')[1];
  }, rows);
  fs.writeFileSync(path,Buffer.from(img,'base64'));
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,process.env.GAME_URL || 'http://localhost:4173',errors);
    const base=process.env.BASE_URL && await openTraining(browser,process.env.BASE_URL,errors);
    const rows=[];
    for(const face of [1,-1]) for(const forward of [false,true]) {
      for(const pad of [0,1,2]) {
        const frames=await roll(page,face,forward,pad,0,false);
        const firstUp=frames.find(f=>f.state===0 && f.vulnerable);
        const stopped=frames.find(f=>f.phase===2);
        const travel=Number((stopped.x-frames[0].x).toFixed(3));
        assert.equal(firstUp.frame-stopped.frame,12);
        assert.ok(frames.slice(0,firstUp.frame-1).every(t=>!t.vulnerable));
        assert.ok(Math.sign(travel)===(forward?face:-face));
        const cutKey=t=>t.pose.replace(/_L$/,'');
        const cuts=frames.filter((t,i)=>!i || cutKey(t)!==cutKey(frames[i-1]));
        console.log(JSON.stringify({face,forward,pad,travel,invulnerable:firstUp.frame-1,
          recovery:stopped.frame,sequence:cuts.map(t=>[t.frame,t.pose,t.bodyHeight])}));
        if (process.env.OLD_ROLL) continue;
        const names=cuts.map(t=>t.pose.replace(/_L$/,''));
        assert.deepEqual(names.slice(0,5),[0,1,2,3].map(i=>'danwoo.ground_roll_'+i).concat('danwoo.getup_stand'));
        for(const t of frames) {
          if (/ground_roll_[12](?:_L)?$/.test(t.pose)) {
            assert.ok(t.bodyHeight>0 && t.bodyHeight<=32);
            assert.equal(t.bodyHeight,t.height);
          } else assert.equal(t.bodyHeight,0);
        }
        if(base) {
          const physical=records=>records.map(t=>[t.x,t.state,t.phase,t.hp,t.vulnerable,t.wakeInv]);
          assert.deepEqual(physical(frames),physical(await roll(base,face,forward,pad,0,false)));
        }
        assert.equal(firstUp.frame-1,[35,34,36][pad]);
        assert.equal(Math.abs(travel),[26.833,25.667,28][pad]);
        if(pad===0 && process.argv[2]) {
          const visible=await roll(page,face,forward,0,0,true);
          const shots=visible.filter(t=>t.png).slice(0,5);
          assert.deepEqual(shots.map(cutKey),names.slice(0,5));
          rows.push({label:'상대가 '+(face>0?'오른쪽':'왼쪽')+'   ·   '+(forward?'앞구르기':'뒤구르기'),shots});
        }
      }
      if(!process.env.OLD_ROLL) {
        const wall=forward?face:-face;
        const frames=await roll(page,face,forward,0,wall,false);
        for(const t of frames) assert.ok(t.span[0]>=0 && t.span[1]<192,JSON.stringify({wall,forward,t}));
        console.log('wall',wall,'forward',forward,'extent',Math.min(...frames.map(t=>t.span[0])),Math.max(...frames.map(t=>t.span[1])));
      }
    }
    if(!process.env.OLD_ROLL) for(const face of [1,-1])
      for(const frame of [11,14,36]) await jabAt(page,face,frame);
    if(process.argv[2]) await strip(page,rows,process.argv[2]);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
