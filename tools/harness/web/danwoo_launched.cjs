// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_launched.cjs [strip.png]
// BASE_URL can point at a built c4b7e35 for a frame-by-frame before/after comparison.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');

const url = process.env.GAME_URL || 'http://localhost:4173';
const baselineHash = ['741f158f10337ac84ade1ca4fc19dedcd22d81eb0361192af02df7e50e200db0',
                      'e92cca6f8580df2b100ce9b317bd1edaabe95075c235d2a9152c86adcdf87db8'];
const framesToShow = [14, 21, 39, 53, 68];
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

const {openTraining} = require('./danwoo_training.cjs');

async function open(browser, base, errors) {
  const page = await openTraining(browser, base, errors);
  await page.evaluate(() => {
    const {D,F,fighter} = __pm;
    const tile = 282, height = 171, label = 24, header = 29;
    const strip = document.createElement('canvas');
    strip.width = tile * 5;
    strip.height = 2 * (header + (height + label)*2);
    const ctx = strip.getContext('2d');
    ctx.fillStyle = '#18212e';
    ctx.fillRect(0,0,strip.width,strip.height);
    window.captureCut = ({col,face,frame}) => {
      const row = face > 0 ? 0 : 1;
      const band = row * strip.height/2;
      const x = col * tile;
      const labelY = band + header;
      const top = 35*3, left = (96-47)*3;
      const names = ['1. 맞는 순간','1. 섬광 뒤','2. 상승','3. 정점','4. 낙하'];
      const picture = document.querySelector('#screen');
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px sans-serif';
      if (col === 0) ctx.fillText(face > 0 ? '1P 단우 →   ·   2P D1에 맞고 왼쪽으로 날아감' : '← 1P 단우   ·   2P D1에 맞고 오른쪽으로 날아감',10,band+20);
      ctx.font = '15px sans-serif';
      for (const overlay of [false,true]) {
        const y = labelY + (overlay ? height + label : 0);
        ctx.fillStyle = overlay ? '#86f1c5' : '#ffffff';
        ctx.fillText(names[col]+'   '+frame+'F'+(overlay?'   피격 영역':''),x+8,y+17);
        ctx.drawImage(picture,left,top,tile,height,x,y+label,tile,height);
        if (overlay) {
          ctx.strokeStyle = '#77ffc2';
          for (const box of fighter.hurtRects(0))
            ctx.strokeRect(x+box.x*3-left+0.5,y+label+box.y*3-top+0.5,box.w*3-1,box.h*3-1);
        }
      }
    };
    window.checkBody = () => {
      const d = F[0], base = fighter.currentSprite(0);
      const id = d.facing < 0 ? D.SprLeft[base] : base;
      for (const b of fighter.hurtRects(0)) {
        let solid = 0;
        for (let y = b.y; y < b.y+b.h; y++) for (let x = b.x; x < b.x+b.w; x++) {
          const sx=x-Math.round(d.x)+D.SprAX[id], sy=y-Math.round(d.footY)+D.SprAY[id];
          if (sx>=0 && sx<D.SprW[id] && sy>=0 && sy<D.SprH[id] && D.SprPix[D.SprOff[id]+sy*D.SprW[id]+sx]>=0) solid++;
        }
        if (solid < b.w*b.h*0.85) throw Error('Misaligned body box on '+D.SprName[id]);
      }
    };
    window.stripPng = () => strip.toDataURL().split(',')[1];
  });
  return page;
}

async function flight(page, defender, face, {follow=false, capture=false} = {}) {
  const step = n => page.evaluate(n=>advance(n),n);
  await page.evaluate(args=>setup(args),{defender,face});
  await page.keyboard.down('ArrowDown');
  await step(12);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.down('s');
  await step(1);
  await page.keyboard.up('s');
  assert.ok(await page.evaluate(()=>__pm.F[1].mv===__pm.moveId('danwoo.ws2')), '2P D1');
  const trace = [];
  // Input on 1F; sample once after each real 60Hz simulation step.
  for (let frame = 1; frame <= 142; frame++) {
    if (follow && frame === 66) await page.keyboard.down('a');
    if (frame > 1) await step(1);
    if (follow && frame === 66) {
      await page.keyboard.up('a');
      assert.ok(await page.evaluate(()=>__pm.F[1].mv===__pm.moveId('danwoo.lp')), '2P standing jab');
    }
    trace.push(await page.evaluate(()=>snapshot()));
    if (capture && framesToShow.includes(frame))
      await page.evaluate(args=>{checkBody();captureCut(args);},{col:framesToShow.indexOf(frame),face,frame});
  }
  return trace;
}

async function online(page, local, face, roll = 0) {
  await page.reload();
  await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,face,roll}) => {
    const {D,G,F,fighter,lockstep:net,startMatch,tick} = __pm;
    Object.assign(G,{GameMode:4, Multi:true, P1Char:'danwoo', P2Char:'danwoo', P1Char2:'seolhwa', P2Char2:'cheolsan'});
    startMatch(137);
    F[0].x=96; F[1].x=96+16*face;
    net.begin(local,2);
    const hashes=[], poses=[], downPoses=[], wakePoses=[], rollPoses=[];
    let lowHit=false;
    const raw = (side,t) => {
      if (side===0) return roll && t===97 ? (roll>0?2:1) : 0;
      if (t>=62 && t<66) return 8;
      if (!roll && t===97) return 8 | 0x440; // ↓+Z after D1 lands
      return t===66 ? 0x220 : 0;
    };
    for(let t=0; t<130; t++) {
      net.captureLocal(raw(local,t));
      net.receive('I '+(t+2)+' 0 '+raw(1-local,t).toString(16));
      tick();
      if (net.frame()!==t+1) throw Error('Lockstep stalled');
      hashes.push(fighter.stateHash());
      const id = fighter.currentSprite(0);
      const pose = D.SprName[fighter.spriteFacing(0)<0 ? D.SprLeft[id] ?? id : id];
      const cut = pose.replace(/_L$/, "");
      if (/^danwoo\.ground_(?:forward_)?roll_/.test(cut) && cut!==rollPoses.at(-1)) rollPoses.push(cut);
      if (fighter.canAirFollow(0) && pose!==poses.at(-1)) poses.push(pose);
      if (pose.startsWith('danwoo.getup_') && pose!==wakePoses.at(-1)) wakePoses.push(pose);
      if (F[0].downPhase===1 && F[0].state===fighter.ST_DOWN) {
        if (pose!==downPoses.at(-1)) downPoses.push(pose);
        if (F[0].health===880 && F[1].contact==='hit' && F[1].mv===__pm.moveId('danwoo.clk')) lowHit=true;
      }
    }
    net.finish();
    return {hashes,poses,downPoses,wakePoses,rollPoses,lowHit};
  },{local,face,roll});
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  const errors = [];
  try {
    const page = await open(browser,url,errors);
    const base = process.env.BASE_URL ? await open(browser,process.env.BASE_URL,errors) : null;
    for (const face of [1,-1]) {
      const suffix=face>0?'':'_L';
      const poses=[0,1,2,3].map(cut=>'danwoo.launched_'+cut+suffix);
      const trace=await flight(page,'danwoo',face,{capture:true});
      const airborne=trace.filter(f=>f.canFollow);
      const transitions=airborne.filter((f,i)=>i===0 || f.pose!==airborne[i-1].pose);
      assert.deepEqual(transitions.map(f=>f.pose),poses);
      const first=poses.map(pose=>1+trace.findIndex(f=>f.pose===pose));
      assert.deepEqual(first,[14,29,48,60]);
      assert.deepEqual(framesToShow.map(f=>trace[f-1].pose),[poses[0],...poses]);
      assert.ok(trace[38].vy<0 && Math.abs(trace[52].vy)<0.01 && trace[67].vy>0);
      const apex=trace[52].hurts;
      const width=Math.max(...apex.map(b=>b.x+b.w))-Math.min(...apex.map(b=>b.x));
      const height=Math.max(...apex.map(b=>b.y+b.h))-Math.min(...apex.map(b=>b.y));
      assert.ok(width>=height*1.5);
      const landing=trace.findIndex((f,i)=>i>13 && f.ground);
      assert.equal(landing+1,77);
      assert.ok((trace[landing].x-trace[13].x)*face<0, 'recoil away from the attacker');
      assert.ok(trace[landing].pose.startsWith('danwoo.down_'));
      if (base) {
        const old=await flight(base,'danwoo',face);
        const wake=old.findIndex((f,i)=>i>landing && !f.pose.startsWith('danwoo.down_'));
        assert.ok(wake>landing);
        assert.deepEqual(trace.slice(wake).map(f=>f.hurts),old.slice(wake).map(f=>f.hurts),'wakeup protection');
        assert.deepEqual(trace.slice(wake+15),old.slice(wake+15),'idle after G8');
        const physics=t=>t.slice(13).map(({x,y,vy,hp,ground,canFollow})=>[x,y,vy,hp,ground,canFollow]);
        assert.deepEqual(physics(trace),physics(old));
      }
      const combo=await flight(page,'danwoo',face,{follow:true});
      const second=combo.findIndex(f=>f.contact==='air');
      assert.equal(second+1,76);
      assert.equal(combo[second].hp,880);
      assert.equal(combo[second].combo,2);
      assert.ok(!combo[second].canFollow && !combo[second].ground && !combo[second].hurts.length);
      assert.equal(second+1 + combo.slice(second).findIndex(f=>f.ground),86);
      const falling=combo.slice(second).filter(f=>!f.ground);
      assert.ok(falling.every(f=>f.pose===poses[3] && !f.hurts.length));
      const cheolsan=(await flight(page,'cheolsan',face)).slice(13);
      if (base) assert.deepEqual(cheolsan,(await flight(base,'cheolsan',face)).slice(13));
      const hash=digest(cheolsan);
      console.log({face,first,apex:[width,height],landing:landing+1,jab:second+1,cheolsan:hash});
      assert.equal(hash,baselineHash[face>0?0:1]);
      await page.evaluate(face=>setup({attacker:'cheolsan',defender:'danwoo',face}),face);
      await page.keyboard.down('ArrowDown');
      await page.keyboard.down('x');
      await page.evaluate(()=>advance(1));
      await page.keyboard.up('x');
      await page.keyboard.up('ArrowDown');
      const knockdown=await page.evaluate(()=>Array.from({length:95},()=>{advance(1);return snapshot();}));
      const lowFall=knockdown.filter(f=>!f.ground);
      assert.deepEqual([...new Set(lowFall.map(f=>f.pose))],[poses[0],poses[3]]);
      assert.ok(lowFall.every(f=>!f.canFollow && !f.hurts.length));
    }
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>stripPng()),'base64'));
    for (const face of [1,-1]) {
      const p1=await online(page,0,face);
      assert.deepEqual(await online(page,1,face),p1);
      assert.deepEqual(p1.poses,[0,1,2,3].map(cut=>'danwoo.launched_'+cut+(face<0?'_L':'')));
      assert.deepEqual(p1.downPoses,['impact','bounce','prone'].map(cut=>'danwoo.down_'+cut+(face<0?'_L':'')));
      assert.deepEqual(p1.wakePoses,['0','1','stand'].map(cut=>'danwoo.getup_'+cut+(face<0?'_L':'')));
      assert.ok(p1.lowHit, 'grounded C3 after D1');
      for (const direction of [face,-face]) {
        const a=await online(page,0,face,direction);
        assert.deepEqual(await online(page,1,face,direction),a);
        const forward=direction===face;
        const prefix=forward?'danwoo.ground_forward_roll_':'danwoo.ground_roll_';
        assert.deepEqual(a.rollPoses,[0,1,2,3].map(cut=>prefix+cut));
        assert.deepEqual(a.wakePoses.map(p=>p.replace(/_L$/,'')),forward?['danwoo.getup_0','danwoo.getup_stand']:['danwoo.getup_stand']);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('D1 launch, landing, prone C3, G10 forward/G9 back rolls and G8 wakeup matched in both views for 130 lockstep frames; zero browser errors.');
  } finally { await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
