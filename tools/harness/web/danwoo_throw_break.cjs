// From the repo root, with the built game on :4173:
// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_throw_break.cjs [output-directory]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {openTraining} = require('./danwoo_training.cjs');

async function training(page) {
  return page.evaluate(() => {
    const {F,G,D,fighter:f,startMatch,setDummy,moveId} = __pm;
    const check=(ok,msg)=>{if (!ok) throw Error(msg);};
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{keyCode:code}));
    function tap(codes) { for(const c of codes) key(c,true); advance(1); for(const c of codes) key(c,false); }
    function pose(i) {
      const id=f.currentSprite(i);
      return D.SprName[F[i].facing<0 ? D.SprLeft[id]??id : id];
    }
    function setupFight(attacker,defender,owner,dir,mode=0,seed=17,wall=false) {
      Object.assign(G,{GameMode:mode,HumanIndex:owner,P1Char:owner?defender:attacker,P2Char:owner?attacker:defender,
        CpuLevel:2,Multi:false,WatchMode:false,StoryFight:false});
      startMatch(seed); setDummy(f.DUMMY_IDLE);
      F[owner].x=wall?(dir>0?7:185):96-dir*8;
      F[1-owner].x=F[owner].x+dir*16;
      advance(mode===3?165:36);
    }

    const data=[], cpu=[], strip=document.createElement('canvas');
    const w=221,h=163; strip.width=4*w; strip.height=5*(h+24);
    const ctx=strip.getContext('2d');ctx.fillStyle='#152230';ctx.fillRect(0,0,strip.width,strip.height);
    function capture(row,col,label) {
      const center=Math.round((F[0].x+F[1].x)/2), x=col*w,y=row*(h+24);
      ctx.font='bold 13px sans-serif';ctx.fillStyle='#fff1c2';ctx.fillText(label,x+5,y+15);
      ctx.drawImage(document.querySelector('#screen'),3*center-w/2,33*3,w,h,x,y+21,w,h);
    }
    const A=65,S=83,Z=90,X=88,up=38;
    const pairs=[['danwoo','danwoo','F1'],['danwoo','danwoo','F2'],['danwoo','cheolsan','F1'],
      ['danwoo','cheolsan','F2'],['cheolsan','danwoo','F1']];
    function trial(attacker,defender,move,owner,dir,spec,jumpSlot,wall=false,shotRow=-1) {
      setupFight(attacker,defender,owner,dir,0,17,wall);
      const victim=1-owner, a=F[owner], d=F[victim], initHP=d.health, meter=a.meter;
      const hand=move==='F1'?A:S, other=hand===A?S:A;
      const correct=['first','last'].includes(spec), when=spec==='first'?2:spec==='late'?20:19;
      const input=spec==='wrong'||spec==='wrong-correct'?[other]:spec==='both'?[A,S]:[hand];
      tap(move==='F1'?[A,Z]:[S,X]);
      // Profiled throws (Danwoo = Jin 1+3 / 2+4) reach on frame 12, not on the press.
      let reach=1; while(d.state!==f.ST_THROWN && reach<14) {advance(1);reach++;}
      if(attacker==='danwoo') check(reach===12,'danwoo throw i12, got '+reach);
      const tag=[attacker,defender,move,owner,dir,spec,jumpSlot].join('/');
      check(a.mv===moveId(attacker+'.'+(move==='F1'?'throw':'throw2')) && d.state===f.ST_THROWN,tag+' capture');
      f.setControl(victim);
      let escape=0,jump=0,damage=0,gap=0;
      for(let n=2;n<=65;n++) {
        if(spec==='wrong-correct' && n===18) tap([other]);
        else if(n===when) tap(spec==='wrong-correct'?[hand]:input);
        else advance(1);
        if (a.state===f.ST_THROW_BREAK || d.state===f.ST_THROW_BREAK) {
          check(a.state===f.ST_THROW_BREAK && d.state===f.ST_THROW_BREAK, tag+' slot skew');
          if(!escape) escape=n;
          check(a.onGround && d.onGround && a.facing===dir && d.facing===-dir, tag+' facing');
          for(const i of [owner,victim]) {
            const expected=F[i].groundArt ? 'danwoo.'+(n-escape<6?'ground_throw_3':'guard_stand_recoil')+(F[i].facing<0?'_L':'')
              : n-escape<6?'cheolsan.throw_0':'cheolsan.guard';
            check(pose(i)===expected,tag+' '+n+' '+pose(i)+' expected '+expected);
          }
        }
        if(!damage && d.health<initHP) damage=n;
        if(escape && n===escape) {f.setControl(jumpSlot); key(up,true);}
        if(!jump && F[jumpSlot].state===f.ST_JUMP) {jump=n;gap=Math.abs(a.x-d.x);key(up,false);}
        if(shotRow>=0) {
          const col=[4,when,when+6,when+18].indexOf(n);
          if(col>=0) capture(shotRow,col,move+'  '+(dir>0?'R':'L')+'  '+defender+'   '+['Grip','Push','Recoil','Jump'][col]+' '+n+'F');
        }
      }
      check(escape===(correct?when:0),tag+' escape '+escape);
      if(correct) {
        check(jump===when+18 && Math.abs(gap-36)<0.001,tag+' action/gap '+jump+'/'+gap);
        check(!damage && a.meter===meter && d.health===initHP,tag+' damage or meter');
      } else {
        check(damage===(move==='F2'?40:22) && initHP-d.health===194,tag+' damage '+damage+' / '+(initHP-d.health));
      }
      return {attacker,defender,move,owner,dir,input:spec,wall,escape,damageFrame:damage,damage:initHP-d.health,jumpSlot,jump,gap};
    }
    for(const [row,[attacker,defender,move]] of pairs.entries())
      for(const owner of [0,1]) for(const dir of [1,-1]) {
        for(const spec of ['first','last','wrong','late']) {
          const slots=spec==='first'||spec==='last'?[owner,1-owner]:[1-owner];
          for(const who of slots) data.push(trial(attacker,defender,move,owner,dir,spec,who,false,
            owner===1 && dir===(row%2?-1:1) && spec==='last' && who===1-owner ? row : -1));
        }
      }
    for(const move of ['F1','F2']) for(const dir of [1,-1]) {
      for(const spec of ['both','wrong-correct','last'])
        data.push(trial('danwoo','danwoo',move,0,dir,spec,1,true));
    }
    // A held hand from before capture is not a break. Cheolsan (King) now uses
    // Tekken breaks: A breaks A+Z. Use the same real keyboard through the training controller.
    for(const [defender,reply,expect] of [['danwoo','held',false],['muyeong','hand',true],['muyeong','chord',true]]) {
      setupFight('cheolsan',defender,1,1);
      key(A,true);key(Z,true); advance(1);key(Z,false);f.setControl(0);
      if(reply==='held') {advance(24);key(A,false);}
      else {key(A,false);advance(1);tap(reply==='chord'?[A,Z]:[A]);advance(22);}
      advance(30); check((F[0].health===F[0].maxHealth)===expect,'held/legacy '+reply+' hp '+F[0].health+' st '+F[0].state+'/'+F[1].state);
    }
    // A projectile can interrupt the longer grip. Release the victim even
    // when the thrower uses the other character's kit.
    for(const owner of [0,1]) {
      setupFight('cheolsan','danwoo',owner,1);
      tap([A,Z]); advance(10); f.applyHit(owner,5,0,false); advance(24);
      const d=F[1-owner];
      check(d.state===f.ST_IDLE && d.health===d.maxHealth,'interrupted Cheolsan grip');
    }
    // Real arcade CPU through its normal decision loop. Start the round from a
    // reproducible point-blank position, then let the CPU select its own inputs.
    for(const role of ['victim','owner']) for(const move of ['F1','F2']) {
      let found=false;
      for(let seed=1;seed<=64 && !found;seed++) {
        const owner=role==='owner'?0:1, victim=1-owner;
        setupFight('danwoo',role==='owner'?'danwoo':'cheolsan',owner,1,3,seed);
        f.setControl(1);setDummy(f.DUMMY_CPU);
        if(role==='victim') tap(move==='F1'?[A,Z]:[S,X]);
        // Danwoo's 2+4 is a high throw now: the CPU picks it against a standing opponent.
        let grab=0,escaped=0,resumed=false;
        for(let n=1;n<=260;n++) {
          let reply;
          const id=moveId('danwoo.'+(move==='F1'?'throw':'throw2'));
          if(!grab && F[owner].state===f.ST_THROW && F[owner].mv===id) {
            grab=n;
            if(role==='owner') {key(40,false);reply=move==='F1'?A:S;}
          }
          if(grab && !escaped && F[victim].state===f.ST_THROW_BREAK) escaped=n;
          if(escaped && n>=escaped+18 && [f.ST_ATTACK,f.ST_WALK,f.ST_DASH,f.ST_JUMP].includes(F[0].state)) {
            resumed=true;break;
          }
          if(reply) tap([reply]); else advance(1);
        }
        key(40,false);
        if(grab && escaped && resumed) {found=true;cpu.push({role,move,seed,grab,escaped,resumed,nextState:F[0].state});}
      }
      check(found,'arcade CPU '+role+' '+move);
    }
    return {data,cpu,png:strip.toDataURL().split(',')[1]};
  });
}

async function online(page,local,move,delay,owner) {
  await page.reload(); await page.waitForFunction(()=>window.__pm,null,{polling:50});
  return page.evaluate(({local,move,delay,owner})=>{
    const {G,F,lockstep:net,fighter:f,startMatch,tick}=__pm;
    Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'danwoo',P1Char2:'cheolsan',P2Char2:'seolhwa'});
    startMatch(137);F[0].x=88;F[1].x=104;net.begin(local,2);
    const hashes=[];let broke=false,jumps=[];
    for(let n=0;n<130;n++) {
      const r=[0,0];
      if(n===66) r[owner]=move==='F1'?0x550:0xaa0;
      if(n===66+delay) r[1-owner]=move==='F1'?0x110:0x220;
      if(broke) r.fill(4); // simultaneous Up, accepted by both peers
      net.captureLocal(r[local]);net.receive('I '+(n+2)+' 0 '+r[1-local].toString(16));tick();
      if(net.frame()!==n+1) throw Error('lockstep stalled');
      hashes.push(f.stateHash());
      if(F[0].state===f.ST_THROW_BREAK && F[1].state===f.ST_THROW_BREAK) broke=true;
      for(const i of [0,1]) if(!jumps[i] && F[i].state===f.ST_JUMP) jumps[i]=n;
    }
    net.finish();return {hashes,broke,jumps,damage:1000-F[1-owner].health};
  },{local,move,delay,owner});
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH}), errors=[];
  try {
    const page=await openTraining(browser,process.env.GAME_URL||'http://localhost:4173',errors);
    const {data,cpu,png}=await training(page);
    const peers=[];
    for(const move of ['F1','F2']) for(const owner of [0,1]) for(const delay of [9,10]) {
      // Delay counts from the press; the i12 throw grips three 20 Hz input ticks later.
      const a=await online(page,0,move,delay,owner);
      assert.deepEqual(await online(page,1,move,delay,owner),a);
      assert.equal(a.broke,delay===9);assert.equal(a.damage,delay===9?0:194);
      if(a.broke) {assert.equal(a.jumps.length,2);assert.equal(a.jumps[0],a.jumps[1]);}
      peers.push({move,owner,delay,broke:a.broke,damage:a.damage,jumps:a.jumps,frames:a.hashes.length});
    }
    assert.deepEqual(errors,[]);
    if(process.argv[2]) {
      fs.mkdirSync(process.argv[2],{recursive:true});
      fs.writeFileSync(path.join(process.argv[2],'breaks.png'),Buffer.from(png,'base64'));
      fs.writeFileSync(path.join(process.argv[2],'results.json'),JSON.stringify({data,cpu,peers})+'\n');
    }
    console.log(data.length+' training trials, '+cpu.length+' arcade CPU cases, '+peers.length+' two-peer replays, zero browser errors.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
