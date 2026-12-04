// Against vite preview. Pass a PNG path to save the two-view training strip.
// BASE_URL optionally compares the same inputs to a build of f57746c.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {openTraining, danwooAttack:attack} = require('./danwoo_training.cjs');

const url = process.env.GAME_URL || 'http://localhost:4173';
const cases = [
  {move:'ws2', label:'D1 일어서며 어퍼', damage:90, cuts:[77,83,89], wake:125},
  {move:'throw', label:'일반 잡기', damage:110, cuts:[76,82,88], wake:124},
  {move:'sp2', label:'벽력권', damage:80, cuts:[92,98,104], wake:140},
];
const step = (page,n) => page.evaluate(n=>advance(n),n);

async function prepareStrip(page) {
  await page.evaluate(labels=>{
    const tile=186, shotHeight=135, title=25, header=28, rowHeight=title+shotHeight+header;
    const canvas=document.createElement('canvas');
    canvas.width=tile*8; canvas.height=rowHeight*3;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#18212c'; ctx.fillRect(0,0,canvas.width,canvas.height);
    window.drawCut=({row,col,face,frame})=>{
      const {fighter,F}=__pm;
      const y=row*rowHeight, start=face>0?0:4*tile;
      ctx.fillStyle='white'; ctx.font='bold 16px sans-serif';
      if(col===0) ctx.fillText(labels[row]+'   ·   '+(face>0?'1P 단우 →':'← 1P 단우'), start+8,y+20);
      const poseY=y+header+title;
      const sourceX=(Math.round(F[0].x)-31)*3, sourceY=47*3;
      const source=document.querySelector('#screen');
      for(const overlay of col===2?[false,true]:[false]) {
        const x=start+(col+Number(overlay))*tile;
        ctx.fillStyle=overlay?'#90efc8':'white'; ctx.font='14px sans-serif';
        ctx.fillText((overlay?'누운 피격 영역':['1. 바닥 충돌','2. 튕김','3. 다운'][col])+'   '+frame+'F',x+7,poseY-7);
        ctx.drawImage(source,sourceX,sourceY,tile,shotHeight,x,poseY,tile,shotHeight);
        if(overlay) {
          ctx.strokeStyle='#76ffbe';
          for(const b of fighter.hurtRects(0)) ctx.strokeRect(x+b.x*3-sourceX+0.5,poseY+b.y*3-sourceY+0.5,b.w*3-1,b.h*3-1);
        }
      }
    };
    window.getStrip=()=>canvas.toDataURL().split(',')[1];
  },cases.map(c=>c.label));
}

async function sequence(page, test, face, captureRow) {
  await page.evaluate(face=>setup({face,defender:'danwoo'}),face);
  await attack(page,test.move,face);
  const trace=[];
  for(let frame=1; frame<=test.wake+12; frame++) {
    if(frame>1) await step(page,1);
    trace.push(await page.evaluate(()=>snapshot()));
    if(captureRow !== undefined && test.cuts.includes(frame))
      await page.evaluate(data=>drawCut(data),{row:captureRow,col:test.cuts.indexOf(frame),frame,face});
  }
  return trace;
}

async function groundTrial(page, face, move, defender='danwoo', ko=false) {
  await page.evaluate(({face,defender,ko})=>{
    setup({face,defender});
    if(ko) __pm.F[0].health=120;
  },{face,defender,ko});
  await attack(page,'ws2',face);
  await step(page,88);
  const before = await page.evaluate(() => {
    const {F,D,moveId,fighter}=__pm;
    const rects = key=>fighter.hurtRects(0,D.MvLevel[moveId('danwoo.'+key)]);
    return {hp:F[0].health,low:rects('clk'),top:rects('lp'),mid:rects('df1')};
  });
  assert.ok((defender==='danwoo')===!!before.low.length);
  assert.deepEqual(before.mid,[]); assert.deepEqual(before.top,[]);
  await attack(page,move,face); // 90F of the D1 sequence
  const frames=await page.evaluate(()=>Array.from({length:75},(_,i)=>{
    if(i) advance(1);
    const {F,fighter}=__pm;
    return {hp:F[0].health,ground:F[0].onGround,state:F[0].state,down:F[0].downPhase,
      contact:F[1].contact,pose:snapshot().pose, active:fighter.inActive(1)};
  }));
  const hit=defender==='danwoo' && move==='clk';
  const first=frames.findIndex(f=>f.hp<before.hp);
  assert.equal(first,hit?15:-1);
  const active=frames.findIndex(f=>f.active);
  assert.ok(active>=0, 'follow-up became active');
  const contact=frames[active].contact;
  assert.equal(contact,hit?'hit':'whiff');
  const damage=before.hp-Math.min(...frames.map(f=>f.hp));
  assert.equal(damage,hit?30:0);
  if(hit) {
    assert.equal(frames[first].hp,before.hp-30);
    assert.ok(frames[first].ground && frames[first].down===1);
    assert.ok(frames[first].pose.startsWith('danwoo.down_prone'));
    if(ko) assert.ok(frames.slice(first).every(f=>f.ground && f.down===1 && f.hp===0));
    else assert.ok(frames.slice(first).some(f=>f.pose.startsWith('danwoo.getup_0')));
  }
  return {move,face,hp:before.hp,damage,contact,active:90+active};
}

async function main() {
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  const errors=[];
  try {
    const page=await openTraining(browser,url,errors), base=process.env.BASE_URL ? await openTraining(browser,process.env.BASE_URL,errors) : null;
    await prepareStrip(page);
    for(const face of [1,-1]) {
      for(const [row,test] of cases.entries()) {
        const trace=await sequence(page,test,face,row);
        const names=['impact','bounce','prone'].map(c=>'danwoo.down_'+c+(face<0?'_L':''));
        for(const [i,cut] of test.cuts.entries()) {
          assert.equal(trace.findIndex(f=>f.pose===names[i])+1,cut);
          assert.ok(trace[cut-1].ground && trace[cut-1].y===88);
          assert.equal(trace[cut-1].hp,1000-test.damage);
          assert.equal(trace[cut-1].hurts.length>0,i===2);
        }
        assert.equal(trace[test.wake-1].pose,'danwoo.getup_0'+(face<0?'_L':''));
        assert.equal(trace[test.wake+11].pose,'danwoo.getup_stand'+(face<0?'_L':''));
        if(base && test.move!=='sp2') { // H2 now uses a higher launch than the G7 reference.
          const old=await sequence(base,test,face);
          const physics=t=>t.map(({x,y,vy,ground,hp,state})=>[x,y,vy,ground,hp,state]);
          if (test.move==='throw') {
            // F1 holds through the knee. Align the two falls at first floor contact.
            const landed=t=>t.findIndex(f=>f.ground && f.hp===890 && f.state===7);
            const now=landed(trace), prior=landed(old);
            assert.equal(now-prior,15);
            assert.deepEqual(physics(trace.slice(now,now+48)),physics(old.slice(prior,prior+48)));
          } else {
            // Ordinary knockdowns now use two G6 cuts in the old airborne slot.
            const preLanding=old.slice(0,test.cuts[0]-1).map(s=>{
              if(s.pose!=='danwoo.down_0' || s.ground) return s;
              return {...s,pose:'danwoo.launched_'+(s.vy<0?0:3)+(face<0?'_L':'')};
            });
            assert.deepEqual(trace.slice(0,test.cuts[0]-1),preLanding);
            assert.deepEqual(physics(trace),physics(old));
            assert.deepEqual(trace.slice(test.wake-1).map(f=>f.hurts),old.slice(test.wake-1).map(f=>f.hurts));
          }
        }
        console.log(test.move,face,'cuts',test.cuts,'wake',test.wake);
      }
      for(const move of ['lp','clk','df1']) console.log(await groundTrial(page,face,move));
      await groundTrial(page,face,'clk','danwoo',true);
      await groundTrial(page,face,'clk','cheolsan');
      await page.evaluate(face=>setup({face,defender:'danwoo'}),face);
      await attack(page,'clk',face);
      await step(page,16);
      assert.ok(await page.evaluate(()=>__pm.F[0].onGround && __pm.F[0].health===970 && __pm.F[0].state===__pm.fighter.ST_HIT));
    }
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>getStrip()),'base64'));
    assert.deepEqual(errors,[]);
    console.log('G7 landing, prone attacks, grounded KO and recovery passed.');
  } finally { await browser.close(); }
}
main().catch(error=>{ console.error(error); process.exitCode=1; });
