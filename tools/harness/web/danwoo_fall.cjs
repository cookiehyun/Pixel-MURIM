// CHROME_PATH=/usr/bin/chromium [BASE_URL=<83c92c2 build>] node tools/harness/web/danwoo_fall.cjs [strip.png]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining, danwooAttack} = require('./danwoo_training.cjs');

const cases = [
  {attacker:'cheolsan', move:'throw', label:'철산 잡기', hp:870},
  {attacker:'danwoo', move:'sp2', label:'단우 벽력권', hp:920},
  {attacker:'danwoo', move:'lp', label:'아케이드 KO', hp:0},
];

async function prepareStrip(page) {
  await page.evaluate(() => {
    const w=225, h=186, header=44, rowHeight=h+35;
    const strip=document.createElement('canvas');
    strip.width=4*w; strip.height=header+6*rowHeight;
    const ctx=strip.getContext('2d');
    ctx.fillStyle='#192330'; ctx.fillRect(0,0,strip.width,strip.height);
    ctx.font='bold 16px sans-serif'; ctx.fillStyle='#fff';
    ctx.fillText('단우  ·  서 있는 상태에서 넘어짐',10,22);
    ctx.fillStyle='#b9daef'; ctx.font='13px sans-serif';
    ['맞은 직후 자세  ·  G6-1','낙하 시작  ·  G6-4','착지 한 프레임 전  ·  G6-4','착지  ·  G7-1'].forEach((s,i)=>ctx.fillText(s,w*i+10,40));
    // Keep the ground fixed in every crop and the victim in view through knockback.
    window.cut=()=>{
      const screen=document.querySelector('#screen');
      const x=Math.min(screen.width-w,Math.max(0,Math.round((__pm.F[0].x+__pm.F[0].facing*6)*3-w/2)));
      return screen.getContext('2d').getImageData(x,92*3-h,w,h);
    };
    window.paintRow=(row,label,shots)=>{
      shots.forEach(({image,frame},col)=>{
        const x=col*w, y=header+row*rowHeight;
        ctx.fillStyle='#eee'; ctx.font='14px sans-serif';
        ctx.fillText((col===0?label+'   ':'')+frame+'F',x+8,y+22);
        ctx.putImageData(image,x,y+30);
      });
    };
    window.png=()=>strip.toDataURL().split(',')[1];
  });
}

async function prepareFight(page,test,defender,face) {
  await page.evaluate(({attacker,defender,face,ko})=>{
    if (ko) {
      const {F,G,startMatch,fighter,setDummy}=__pm;
      Object.assign(G,{GameMode:3,P1Char:defender,P2Char:attacker,HumanIndex:1,Multi:false,WatchMode:false,StoryFight:false});
      startMatch(17); setDummy(fighter.DUMMY_IDLE);
      F[0].x=96; F[1].x=96+16*face; advance(162); // Play the arcade round intro.
      F[0].health=30;
    } else setup({attacker,defender,face});
    const d=__pm.F[0];
    if(!d.onGround || d.state!==__pm.fighter.ST_IDLE || d.facing!==face) throw Error('Victim must be standing');
  },{attacker:test.attacker,defender,face,ko:test.move==='lp'});
  if(test.attacker==='danwoo') return danwooAttack(page,test.move,face);
  const keys=page.keyboard;
  if(test.move==='sp1') {
    for(const dir of [face>0?'ArrowLeft':'ArrowRight','ArrowDown']) {
      await keys.down(dir); await page.evaluate(()=>advance(2)); await keys.up(dir);
    }
    const back=face>0?'ArrowRight':'ArrowLeft';
    await keys.down(back); await keys.down('a'); await page.evaluate(()=>advance(1));
    await keys.up('a'); await keys.up(back);
  } else {
    await keys.down('a'); await keys.down('z'); await page.evaluate(()=>advance(1));
    await keys.up('a'); await keys.up('z');
  }
  assert.ok(await page.evaluate(move=>__pm.F[1].mv===__pm.moveId('cheolsan.'+move),test.move));
}

async function play(page,test,defender,face,row=-1) {
  await prepareFight(page,test,defender,face);
  return page.evaluate(({row,label,ko})=>{
    const {F,D,fighter,combat}=__pm, [d,a]=F, frames=[], shots=[];
    let landed=false;
    for(let frame=1;frame<420;frame++) {
      if(frame>1) advance(1);
      const s=snapshot(), down=d.state===fighter.ST_DOWN;
      const attackerPose=D.SprName[fighter.currentSprite(1)];
      frames.push({...s,frame,down,phase:d.downPhase,ko:combat.isKO(),attackerPose});
      if(row>=0) {
        const take=i=>{shots[i]={image:cut(), frame};};
        if(down && !d.onGround) {
          if(d.vy<0 && !d.flash && !shots[0]) take(0);
          if(s.pose.includes('launched_3')) { if(!shots[1]) take(1); take(2); }
        }
        if(down && d.onGround && !landed) {
          take(3); paintRow(row,label,shots);
          if(shots.filter(Boolean).length!==4) throw Error('Missing capture '+label);
        }
      }
      if(down && d.onGround) landed=true;
      if(landed && (!ko || attackerPose==='danwoo.win')) return frames;
    }
    throw Error('Missing landing or round victory: '+label);
  },{row,label:test.label+(face>0?'  →':'  ←'),ko:test.move==='lp'});
}

const distinct = frames=>[...new Set(frames.map(f=>f.pose))];
async function main() {
  const b=await chromium.launch({executablePath:process.env.CHROME_PATH});
  const errors=[];
  try {
    const page=await openTraining(b,process.env.GAME_URL||'http://localhost:4173',errors);
    const base=process.env.BASE_URL && await openTraining(b,process.env.BASE_URL,errors);
    await prepareStrip(page);
    for(const [index,test] of cases.entries()) for(const face of [1,-1]) {
      const suffix=face<0?'_L':'';
      const frames=await play(page,test,'danwoo',face,2*index+Number(face<0));
      const air=frames.filter(f=>f.down && !f.ground), land=frames.find(f=>f.down && f.ground);
      const impact='danwoo.launched_0'+suffix, fall='danwoo.launched_3'+suffix;
      const high=test.move==='sp2';
      const descent=air.findIndex(f=>f.pose===fall);
      if(high){
        assert.deepEqual(distinct(air),[0,1,2,3].map(i=>'danwoo.launched_'+i+suffix));
        assert.ok(air.every(f=>f.canFollow && f.hurts.length));
      }else{
        assert.deepEqual(distinct(air),[impact,fall]);
        assert.ok(air.slice(0,descent).every(f=>f.pose===impact));
        assert.ok(air.slice(descent).every(f=>f.pose===fall));
        assert.ok(air.every(f=>!f.canFollow && !f.hurts.length));
      }
      assert.equal(air.at(-1).frame+1,land.frame);
      assert.equal(land.pose,'danwoo.down_impact'+suffix);
      assert.equal(land.hp,test.hp);
      if(test.move==='lp') assert.ok(air.some(f=>f.ko && f.hp===0));
      if(base && !high) {
        const old=await play(base,test,'danwoo',face);
        assert.deepEqual(distinct(old.filter(f=>f.down && !f.ground)),['danwoo.down_0'+suffix]);
        const normalize=seq=>seq.map(f=>f.down && !f.ground?{...f,pose:null}:f);
        // F3 adds 12 undamaged grip frames before the regular throw commits.
        const aligned=test.move==='throw'
          ? frames.filter(s=>s.frame<7 || s.frame>=19).map((s,i)=>({...s,frame:i+1}))
          : frames;
        assert.deepEqual(normalize(aligned),normalize(old),'fall physics, damage and landing vs 83c92c2');
      }
      console.log(test.label,face,'G6.1 / G6.4 / G7.1',air[0].frame,air[descent].frame,land.frame,
        'max height',(88-Math.min(...air.map(f=>f.y))).toFixed(2),'hp',land.hp);
    }
    for(const face of [1,-1]) {
      const test={attacker:'cheolsan',move:'sp1',label:'철산 커맨드 잡기'};
      const seq=await play(page,test,'danwoo',face), suffix=face<0?'_L':'';
      const lifted=seq.filter(s=>!s.down && s.y<88);
      assert.deepEqual(distinct(lifted),[0,1,2,3].map(i=>'danwoo.launched_'+i+suffix));
      const other=await play(page,cases[1],'cheolsan',face);
      assert.deepEqual(distinct(other.filter(f=>f.down && !f.ground)),['cheolsan.hit_1']);
    }
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>png()),'base64'));
    assert.deepEqual(errors,[]);
  } finally { await b.close(); }
}
main().catch(e=>{ console.error(e); process.exitCode=1; });
