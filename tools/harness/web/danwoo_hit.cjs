// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_hit.cjs OUTPUT.png [--baseline]
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const previousSimulation = require('../../../evidence/danwoo-hit/simulation-c59d7e6.json');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openTraining, danwooAttack} = require('./danwoo_training.cjs');

async function main() {
  const baseline = process.argv.includes('--baseline');
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  const errors = [];
  try {
    const page = await openTraining(browser, process.env.GAME_URL || 'http://localhost:4173', errors);
    await page.evaluate(() => {
      const strip = document.createElement('canvas');
      const w = 210, h = 183, s = 3;
      strip.width = w * 4; strip.height = h * 4;
      const ctx = strip.getContext('2d');
      ctx.fillStyle = '#192530'; ctx.fillRect(0,0,strip.width,strip.height);
      window.hitShot = (row,col,label) => {
        const x = col*w, y = row*h;
        ctx.fillStyle = '#f4f6f7'; ctx.font = '15px sans-serif';
        ctx.fillText(label,x+7,y+22);
        ctx.drawImage(document.querySelector('#screen'), (96-35)*s,42*s,w,50*s,x,y+29,w,50*s);
      };
      window.shotData = () => strip.toDataURL().split(',')[1];
    });
    const records = [];
    for (const face of [1,-1]) {
      for (const [row,[move,crouch,group,first]] of [
        ['lp',false,'high',10], ['df1',false,'body',13], ['clk',false,'body',16],
        ['clp',true,'crouch',10], ['clp',false,'body',10],
      ].entries()) {
        await page.evaluate(face => setup({defender:'danwoo',face}),face);
        await danwooAttack(page,move,face);
        if (crouch) {
          await page.evaluate(() => __pm.fighter.setControl(0));
          await page.keyboard.down('ArrowDown');
        }
        const frames = await page.evaluate(({face,row,move,baseline}) => {
          const result = [];
          let photographedImpact = false, photographedRecovery = false;
          for (let frame=1;frame<=64;frame++) {
            if (frame>1) advance(1);
            const d = __pm.F[0], s = snapshot();
            const hit = d.state===__pm.fighter.ST_HIT;
            const record = {frame,pose:s.pose,hit,hp:s.hp,x:s.x,y:s.y,hurts:s.hurts,
              tick:d.stTick,stun:d.stun,flash:d.flash,crouch:d.crouch};
            result.push(record);
            if (baseline || row>=4 || !hit) continue;
            const recovery = s.pose.includes('_recover');
            // Capture normal-colour ink during hitstop after the brief hit flash.
            if ((!recovery && !photographedImpact && d.flash<=0) || (recovery && !photographedRecovery)) {
              const direction = face>0?'R':'L';
              hitShot(row,(face>0?0:2)+Number(recovery),
                move+'   '+direction+'   '+(recovery?'recovery':'impact')+'   '+frame+'F');
              if (recovery) photographedRecovery=true;
              else photographedImpact=true;
            }
          }
          if (!baseline && row<4 && !(photographedImpact && photographedRecovery)) throw Error('Missing cut '+move+' '+face);
          return result;
        },{face,row,move,baseline});
        if (crouch) await page.keyboard.up('ArrowDown');
        const hits = frames.filter(f=>f.hit);
        assert.ok(hits.length>3,move+' hit '+face);
        assert.equal(hits[0].frame,first);
        assert.equal(hits[0].crouch,crouch);
        const suffix = face<0?'_L':'';
        const base = 'danwoo.react_'+group;
        const secondCut = hits.find(f=>f.tick>=1);
        for (const f of hits) {
          if (!baseline) assert.ok(f.pose===base+suffix || f.pose===base+'_recover'+suffix, f.pose);
          assert.equal(f.hurts.length,1);
          assert.equal(f.hurts[0].w,16); assert.equal(f.hurts[0].h,crouch?21:30);
        }
        if (!baseline) {  // hit pose holds for the first half of hitstun, then the idle/crouch picture, switching once
          const poses = hits.map(f=>f.pose);
          assert.equal(poses[0], base+suffix);
          assert.equal(poses[poses.length-1], base+'_recover'+suffix);
          assert.equal(poses.filter((p,k)=>k>0&&p!==poses[k-1]).length, 1);
        }
        // Compare every simulated frame, including world-space hurtboxes, to the pre-G3 build.
        const simulation = createHash('sha256').update(JSON.stringify(frames.map(({pose,...state})=>state))).digest('hex');
        const key = [move, crouch?'crouch':'stand', face>0?'R':'L'].join('/');
        assert.equal(simulation, previousSimulation[key], 'simulation changed for '+key);
        records.push({move,crouch,face,first,damage:1000-hits[0].hp,recovery:secondCut.frame,
          free:hits.at(-1).frame+1,impact:hits[0].pose,second:secondCut.pose,
          simulation});
      }
      for (const [defender,move] of [['danwoo','throw'],['cheolsan','lp']]) {
        await page.evaluate(({defender,face})=>setup({defender,face}),{defender,face});
        await danwooAttack(page,move,face);
        const poses = await page.evaluate(move=>{
          const poses=new Set();
          for (let i=0;i<72;i++) {
            if (__pm.F[0].state===(move==='throw'?__pm.fighter.ST_THROWN:__pm.fighter.ST_HIT)) poses.add(snapshot().pose);
            advance(1);
          }
          return [...poses];
        },move);
        assert.ok(poses.length,move+' '+defender);
        if (!baseline && move==='throw') assert.deepEqual(poses,['danwoo.react_high'+(face<0?'_L':'')]);
        if (defender==='cheolsan') assert.deepEqual(poses,['cheolsan.hit_0','cheolsan.hit_1']);
        records.push({move,defender,face,poses});
      }
    }
    if (!baseline) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>shotData()),'base64'));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(records,null,2));
  } finally { await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
