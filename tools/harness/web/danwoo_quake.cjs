// CHROME_PATH=/usr/bin/chromium [BASE_URL=...] node tools/harness/web/danwoo_quake.cjs [strip.png]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining} = require('./danwoo_training.cjs');

async function quake(page, face, hand) {
  await page.evaluate(face => {
    setup({defender:'danwoo', attacker:'cheolsan', face});
    const {F, fighter} = __pm;
    fighter.setControl(0);
    F[0].meter = fighter.METER_MAX;
    F[1].x = F[0].x + face * 36;
  }, face);
  const forward = face > 0 ? 'ArrowRight' : 'ArrowLeft';
  for (const key of ['ArrowDown', forward, 'ArrowDown']) {
    await page.keyboard.down(key);
    await page.evaluate(() => advance(2));
    await page.keyboard.up(key);
  }
  await page.keyboard.down(forward);
  await page.keyboard.down(hand);
  await page.evaluate(() => advance(1));
  await page.keyboard.up(hand);
  await page.keyboard.up(forward);
  return page.evaluate(({face, hand}) => {
    const {D,F,fighter,moveId} = __pm, [a,d] = F;
    if (a.mv !== moveId('danwoo.super')) throw Error('2626+'+hand+' did not start super');
    const startHp = d.health, sequence = [], record = [], shots = {};
    for(let frame=1; frame<=180; frame++) {
      if(frame>1) advance(1);
      const state = snapshot(), attacking = a.state === fighter.ST_ATTACK;
      const active = attacking && fighter.inActive(0);
      if (state.pose !== sequence.at(-1)?.[1]) sequence.push([frame,state.pose]);
      record.push([fighter.stateHash(),a.state,a.stTick,a.contact,d.state,d.health,fighter.hitRects(0)]);
      const label = attacking && a.stTick===3 ? '준비' : active && d.health<startHp && a.stTick===D.MvStartup[a.mv] ? '바닥 타격' :
        attacking && a.stTick===D.MvStartup[a.mv]+2 ? '양옆 충격파' : !attacking && state.pose.includes('stance') ? '대기 복귀' : '';
      if(label && !shots[label]) {
        const c = document.createElement('canvas');
        c.width=324; c.height=171;
        c.getContext('2d').drawImage(document.querySelector('#screen'),96*3-c.width/2,36*3,c.width,c.height,0,0,c.width,c.height);
        shots[label]={frame,image:c.toDataURL()};
      }
    }
    return {face, hand, damage:startHp-d.health, down:record.some(f=>f[4]===fighter.ST_DOWN), sequence, record, shots};
  }, {face,hand});
}

async function strip(page,runs,path) {
  const png = await page.evaluate(async rows => {
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    const w=324,h=171;
    canvas.width=4*w; canvas.height=rows.length*(h+32);
    ctx.fillStyle='#192330'; ctx.fillRect(0,0,canvas.width,canvas.height);
    for(const [row,{face,shots}] of rows.entries()) {
      for(const [col,label] of ['준비','바닥 타격','양옆 충격파','대기 복귀'].entries()) {
        const shot=shots[label], pic=new Image(); pic.src=shot.image; await pic.decode();
        const x=col*w, y=row*(h+32);
        ctx.drawImage(pic,x,y+32);
        ctx.fillStyle='#d9e7f2'; ctx.font='17px sans-serif';
        ctx.fillText((face>0?'오른쪽':'왼쪽')+' 보기   ·   '+label+'   '+shot.frame+'F',x+8,y+22);
      }
    }
    return canvas.toDataURL().split(',')[1];
  },runs.map(({face,shots})=>({face,shots})));
  fs.writeFileSync(path,Buffer.from(png,'base64'));
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,process.env.GAME_URL||'http://localhost:4173',errors);
    const base=process.env.BASE_URL && await openTraining(browser,process.env.BASE_URL,errors);
    const rows=[];
    for(const face of [1,-1]) for(const hand of ['a','s']) {
      const run=await quake(page,face,hand);
      const names=run.sequence.map(([,id])=>id);
      for(const cut of [1,2,3]) assert.ok(names.includes('danwoo.ground_super_'+cut+(face<0?'_L':'')),JSON.stringify(names));
      assert.equal(run.damage,300);
      assert.ok(run.down,'knockdown');
      if(base) {
        const old=await quake(base,face,hand);
        assert.deepEqual(run.record,old.record);
        assert.deepEqual(run.sequence,old.sequence);
      }
      console.log(JSON.stringify({face,hand,damage:run.damage,sequence:run.sequence,shots:Object.keys(run.shots)}));
      if(hand==='s') rows.push(run);
    }
    if(process.argv[2]) await strip(page,rows,process.argv[2]);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
