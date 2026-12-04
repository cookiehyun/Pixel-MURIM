// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_hook.cjs [strip.png] [measurements.json]
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openTraining,danwooAttack} = require('./danwoo_training.cjs');
const url = process.env.GAME_URL || 'http://localhost:4173';
const step = (page,n) => page.evaluate(n=>advance(n),n);
const forwardKey = face => face>0?'ArrowLeft':'ArrowRight'; // 2P controls Danwoo

async function setupTrial(page,defender,face,posture='hit') {
  await page.evaluate(({defender,face,posture})=>{
    const {F,fighter,setDummy}=__pm;
    setup({defender,face});
    // Keep the airborne silhouette clear of the training readout at screen left.
    F[0].x=154-face*10; F[1].x=154+face*10;
    setDummy(posture==='guard'?fighter.DUMMY_GUARD:posture==='crouch'?fighter.DUMMY_CGUARD:fighter.DUMMY_IDLE);
    advance(12);
  },{defender,face,posture});
}

async function start(page,move,face,button='s') {
  if(move==='ws2') return danwooAttack(page,move,face);
  const keys=page.keyboard, forward=forwardKey(face);
  if(move==='uf4'){
    for(const key of ['ArrowUp',forward,'x']) await keys.down(key);
    await step(page,1);
    for(const key of ['ArrowUp',forward,'x']) await keys.up(key);
  }else{
    await keys.down(forward); await step(page,2); await keys.up(forward); await step(page,1);
    await keys.down('ArrowDown');await step(page,2);await keys.down(forward);await keys.down(button);
    await step(page,1); await keys.up(button);await keys.up(forward);await keys.up('ArrowDown');
  }
  const picked=await page.evaluate(()=>__pm.F[1].mv);
  const expected=await page.evaluate(move=>__pm.moveId('danwoo.'+move),move);
  if(button==='s') assert.equal(picked,expected,move+' input');
  else assert.notEqual(picked,expected,'623+A must not select H2');
  if(button==='a') return page.evaluate(()=>{
    const {D,F,fighter,moveId}=__pm, id=fighter.currentSprite(1);
    if(F[1].mv!==moveId('danwoo.clp')) throw Error('Expected the crouching jab');
    return D.SprName[fighter.spriteFacing(1)<0?D.SprLeft[id]:id];
  });
}

async function observe(page,defender,face,move,posture,save=false,jabFrame=0) {
  await setupTrial(page,defender,face,posture);
  await start(page,move,face);
  await page.evaluate(({save,move})=>{
    const {D,F,fighter,combat}=__pm,[d,a]=F, hp=d.health,origin=a.x, ground=d.footY;
    const r={damage:0,resource:a.naegong,poseFrames:[],hurtHeight:[],flightPoses:[],followFrames:0,apex:0,pics:{}};
    const view=i=>{
      const id=fighter.currentSprite(i);
      return fighter.spriteFacing(i)<0?D.SprLeft[id]??id:id;
    };
    const screen=document.querySelector('#screen');
    const capture=(key,n)=>{
      if(!save)return;
      const cv=document.createElement('canvas');cv.width=288;cv.height=240;
      const x=Math.max(0,Math.min(screen.width-cv.width,Math.round((a.x+d.x)*1.5)-144));
      cv.getContext('2d').drawImage(screen,x,36,cv.width,cv.height,0,0,cv.width,cv.height);
      r.pics[key]={n,png:cv.toDataURL()};
    };
    window.hookMeasure=n=>{
      const id=view(1), pose=D.SprName[id], victim=D.SprName[view(0)];
      const inMove=a.state===fighter.ST_ATTACK && a.mv===__pm.moveId('danwoo.'+move);
      if(inMove && pose!==r.poseFrames.at(-1)?.name) {
        const hurts=fighter.hurtRects(1);
        r.poseFrames.push({n,name:pose});r.hurtHeight.push(Math.round(a.footY)-Math.min(...hurts.map(b=>b.y)));
        capture('pose'+r.poseFrames.length,n);
      }
      if(inMove && !r.firstActive && fighter.inActive(1)){
        r.firstActive=n; r.travel=+Math.abs(a.x-origin).toFixed(3);
        r.crouchedAtContact=d.crouch;
        if(move==='sp2'){
          const center=Math.round(a.x), boxes=fighter.hitRects(1);
          r.hitTip=Math.max(...boxes.map(b=>a.facing>0?b.x+b.w-1-center:center-b.x));
          const w=D.SprW[id],lo=D.SprAY[id]-28,hi=D.SprAY[id]-24;
          const xs=[];
          for(let y=lo;y<=hi;y++) for(let x=0;x<w;x++){
            if(D.SprPix[D.SprOff[id]+y*w+x]>=0)xs.push(a.facing*(x-D.SprAX[id]));
          }
          r.artTip=Math.max(...xs);
        }
      }
      if(!inMove && r.poseFrames.length && !r.end){r.end={n,pose};capture('end',n);}
      if(d.health<hp-r.damage){
        r.damage=hp-d.health;
        if(!r.firstHit)r.firstHit=n;
        else {r.followHit={n,damage:r.damage,contact:a.contact,combo:combat.comboCount(1)};capture('follow',n);}
      }
      if(fighter.canAirFollow(0))r.followFrames++;
      if(!d.onGround){
        if(victim!==r.flightPoses.at(-1))r.flightPoses.push(victim);
        if(ground-d.footY>r.apex+1e-6){
          r.apex=ground-d.footY;r.apexFrame=n;capture('apex',n);
        }
      } else if(r.apex && !r.land){r.land=n;r.landPose=victim;}
      if(inMove)r.contact=a.contact;
    };
    window.hookResult=r;
  },{save,move});
  const sample=async(first,last)=>page.evaluate(([first,last])=>{
    for(let n=first;n<=last;n++){if(n>1)advance(1);hookMeasure(n);}
  },[first,last]);
  if(jabFrame){
    await sample(1,jabFrame-1);
    await page.keyboard.down('a');await sample(jabFrame,jabFrame);await page.keyboard.up('a');
    assert.ok(await page.evaluate(()=>__pm.F[1].mv===__pm.moveId('danwoo.lp')),'follow-up jab');
    await sample(jabFrame+1,145);
  }else await sample(1,145);
  const r=await page.evaluate(()=>hookResult);r.apex=+r.apex.toFixed(3);return r;
}

async function nextJump(page,defender,face,slot) {
  await setupTrial(page,defender,face,'guard');await start(page,'sp2',face);await step(page,10);
  assert.equal(await page.evaluate(()=>__pm.F[1].contact),'guard');
  await page.evaluate(slot=>__pm.fighter.setControl(slot),slot);
  await page.keyboard.down('ArrowUp');
  const first=await page.evaluate(slot=>{
    for(let n=12;n<=100;n++){
      advance(1);if(__pm.F[slot].state===__pm.fighter.ST_JUMP)return n;
    }
  },slot);
  await page.keyboard.up('ArrowUp');assert.ok(first);return first;
}

// Replay the same 623 motion through both ends of a delayed packet stream.
async function online(page,local,face,rightHand) {
  await page.reload();await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,face,rightHand})=>{
    const {F,G,fighter,startMatch,lockstep:net,moveId,tick}=__pm, forward=face>0?1:2;
    Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'danwoo',P1Char2:'cheolsan',P2Char2:'seolhwa'});
    startMatch(137);F[0].x=96;F[1].x=96+face*20;net.begin(local,2);
    const packet=(p,n)=>p!==1?0:n===62?forward:n===64?8:n===65?forward|8|(rightHand?0x220:0x110):0;
    const hashes=[];let picked=false,peak=0;
    for(let n=0;n<130;n++){
      net.captureLocal(packet(local,n));net.receive('I '+(n+2)+' 0 '+packet(1-local,n).toString(16));tick();
      if(net.frame()!==n+1)throw Error('Lockstep stalled at '+n);
      hashes.push(fighter.stateHash());
      if(F[1].state===fighter.ST_ATTACK && F[1].mv===moveId('danwoo.sp2'))picked=true;
      peak=Math.max(peak,88-F[0].footY);
    }
    net.finish();return {hashes,picked,peak,hp:F[0].health};
  },{local,face,rightHand});
}

async function strip(page,rows,out) {
  const b64=await page.evaluate(async rows=>{
    const cv=document.createElement('canvas'),h=286;cv.width=288*5;cv.height=h*rows.length;
    const ctx=cv.getContext('2d');ctx.fillStyle='#192330';ctx.fillRect(0,0,cv.width,cv.height);
    for(const [row,{title,shots}] of rows.entries()){
      ctx.fillStyle='#fff';ctx.font='bold 17px sans-serif';ctx.fillText(title,8,row*h+17);
      for(const [col,{n,label,png}] of shots.entries()){
        const pic=new Image();pic.src=png;await pic.decode();ctx.drawImage(pic,col*288,row*h+46);
        ctx.font='15px sans-serif';ctx.fillText(label+'  '+n+'F',col*288+8,row*h+39);
      }
    }
    return cv.toDataURL().split(',')[1];
  },rows);
  fs.writeFileSync(out,Buffer.from(b64,'base64'));
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}),errors=[],results=[],rows=[];
  try{
    const page=await openTraining(browser,url,errors);
    for(const face of [-1,1]){
      await setupTrial(page,'danwoo',face);
      const leftPunchPose=await start(page,'sp2',face,'a');
      results.push({face,input:'623+A',selectedH2:false,pose:leftPunchPose});
      for(const defender of ['danwoo','cheolsan']){
        for(const move of ['ws2','uf4','sp2']){
          const r=await observe(page,defender,face,move,'hit');
          assert.ok(r.land && r.followFrames>0);
          delete r.pics;results.push({defender,face,move,posture:'hit',...r});
          console.log(defender,face,move,JSON.stringify(r));
        }
        const controls=results.slice(-3), hit=controls[2];
        assert.ok(controls.slice(0,2).every(r=>hit.apex>r.apex && hit.followFrames>r.followFrames));
        for(const posture of ['follow','guard','crouch']){
          const jabFrame=posture==='follow'?77:0;
          const r=await observe(page,defender,face,'sp2',posture,!!process.argv[2],jabFrame);
          console.log(defender,face,posture,JSON.stringify({...r,pics:undefined}));
          assert.equal(r.firstActive,11);assert.equal(r.resource,500);
          assert.equal(r.hitTip,16);assert.equal(r.artTip,16);assert.deepEqual(r.hurtHeight,[30,31,37,36]);
          assert.deepEqual(r.poseFrames.map(p=>p.name),[0,1,2,3].map(i=>'danwoo.ground_hook_'+i+(face>0?'_L':'')));
          assert.equal(r.end.pose,'danwoo.stance'+(face>0?'_L':''));
          if(posture==='follow'){
            assert.equal(hit.damage,80);assert.equal(hit.firstHit,11);
            assert.ok(r.followHit && r.followHit.combo===2 && r.followHit.damage===110 && r.followHit.contact==='air');
          }else if(posture==='guard'){
            assert.equal(r.contact,'guard');assert.equal(r.damage,20);
            r.defenderJump=await nextJump(page,defender,face,0);
            r.attackerJump=await nextJump(page,defender,face,1);
            r.adv=r.defenderJump-r.attackerJump;console.log('block ADV',r.adv,r.defenderJump,r.attackerJump);
            assert.equal(r.adv,-10);
          }else{
            assert.equal(r.contact,'whiff');assert.equal(r.damage,0);assert.ok(r.crouchedAtContact);
          }
          const shots=posture==='follow'?[['pose1','1. 스텝'],['pose2','2. 주먹 모으기'],['pose3','3. 명중'],['apex','정점'],['follow','공중 잽']]:
            [['pose1','1. 스텝'],['pose2','2. 주먹 모으기'],['pose3',posture==='guard'?'3. 가드':'3. 상단 헛침'],['pose4','4. 회수'],['end','대기 복귀']];
          if(process.argv[2])rows.push({title:'단우 '+(face>0?'←':'→')+'  ·  상대 '+(defender==='danwoo'?'단우':'철산')+'  ·  '+({follow:'명중과 추가타',guard:'선 가드',crouch:'앉은 상대'})[posture],
            shots:shots.map(([key,label])=>({label,...r.pics[key]}))});
          delete r.pics;results.push({defender,face,move:'sp2',posture,jabFrame,...r});
        }
      }
    }
    if(process.argv[2])await strip(page,rows,process.argv[2]);
    if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(results,null,2)+'\n');
    for(const face of [-1,1]) for(const rightHand of [false,true]){
      const host=await online(page,0,face,rightHand);
      assert.deepEqual(await online(page,1,face,rightHand),host);
      assert.equal(host.picked,rightHand);
      if(rightHand){assert.ok(host.peak>30);assert.equal(host.hp,920);}
    }
    assert.deepEqual(errors,[]);
    console.log('Both hands and both facings matched for all 130 online frames.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
