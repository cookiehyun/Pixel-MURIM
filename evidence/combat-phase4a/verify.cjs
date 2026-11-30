// Run against Vite dev with Playwright and Chromium. Frame 1 is the first input.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {saveGif} = require('../combat-phase3a/verify.cjs');
const phase = process.argv[2];
const file = name => path.join(__dirname,name);

async function openFight(browser, mode, swordSide) {
  const page = await browser.newPage();
  await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
  await page.route('**/src/game.ts*',async route=>{
    const response=await route.fetch();
    let code=await response.text();
    for(const [from,to] of [
      ['Fighter.feedDummy(i, pulse)','Fighter.feedHuman(i, 2)'],
      ['Combat.resolve(steps);','window.beforeCollision?.(); Combat.resolve(steps);']
    ]) {
      assert.ok(code.includes(from)); code=code.replace(from,to);
    }
    await route.fulfill({response,body:code});
  });
  await page.goto((process.env.GAME_URL||'http://127.0.0.1:4190')+'/?sb=http://127.0.0.1:9&sbkey=x');
  await page.waitForFunction(()=>window.__pm,null,{polling:50});
  await page.evaluate(async({mode,swordSide})=>{
    const load=n=>import(performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/'+n+'.ts').name);
    const {gameTick}=await load('game'), K=await load('input'), R=await load('renderer'), {profiles}=await load('data');
    const pm=window.__pm,{fighter:Ftr,F,G,D}=pm;
    const key=(c,v)=>dispatchEvent(new KeyboardEvent(v?'keydown':'keyup',{keyCode:c}));
    const tap=c=>{key(c,true);key(c,false);};
    const ticks=n=>{for(let i=0;i<n;i++) gameTick();};
    const menu=c=>{tap(c);ticks(2);};
    menu(65);for(let i=0;i<{training:3,arcade:1,tag:2}[mode];i++)menu(40);
    menu(65);
    // Slots start at 0,1 (or 0,1,2,3 for tag). Pick through the normal selector.
    const picks= mode==='arcade'?[0]:mode==='tag'?[0,0,2,2]:swordSide===1?[0,2]:[2,0];
    picks.forEach((pick,i)=>{
      for(let j=0;j<Math.abs(pick-i);j++) menu(pick>i?39:37);
      menu(65);
    });
    if(mode==='arcade'){
      // Fix only the ladder shuffle to replay the same scheduled match.
      const random=Math.random;
      try{Math.random=()=>0.5;menu(65);}finally{Math.random=random;}
    }else menu(65);
    if(mode==='arcade'){
      for(let match=0;match<6;match++){
        ticks(75);if(G.P2Char==='muyeong')break;
        pm.arcade.matchOver(true);
      }
    }else if(mode==='tag')menu(65);
    if(G.GameState!==1 || G.Multi || G.GameMode!=={training:0,arcade:3,tag:4}[mode] ||
        F[swordSide].prefix!=='muyeong' || F[1-swordSide].prefix!=='danwoo')
      throw Error('menu route '+JSON.stringify([mode,G.GameState,G.GameMode,G.P1Char,G.P2Char]));
    // The second keyboard supplies repeatable opponent inputs while preserving the mode.
    const keys=[[37,39,38,40,65,83,90,88],[78,76,79,75,85,73,66,77]];
    keys[1].forEach((c,i)=>K.setVK(K.keyOf(2,i),c));
    let config,frame,events,observed,images,still,tagCount,overlaps,guardFrames;
    const round=v=>+v.toFixed(3);
    function begin(c) {
      for(const code of keys.flat()) key(code,false);
      pm.startMatch(c.seed??17);pm.setDummy(Ftr.DUMMY_IDLE);ticks(180);
      if(c.tag){tap(67);ticks(90);}
      tagCount=pm.tag.active()?pm.tag.tagCount(0):0;
      if(tagCount!==Number(!!c.tag)) throw Error('tag swap failed');
      F[0].x=96-c.face*c.distance/2;F[1].x=F[0].x+c.face*c.distance;
      F[0].facing=c.face;F[1].facing=-c.face;
      // Integer foot placement avoids testing a different rounding origin for odd distances.
      F[0].x=Math.floor(F[0].x);F[1].x=F[0].x+c.face*c.distance;
      if(c.cpu) pm.setDummy(Ftr.DUMMY_CPU);
      config=c;frame=0;events=[];images=[];still=null;observed=null;overlaps=[];guardFrames=[];
    }
    const canvas=()=>document.querySelector('#screen');
    function snapshot(){
      pm.render();return canvas().toDataURL().split(',')[1];
    }
    window.beforeCollision=()=>{
      if(!config)return;
      const bodies=F.slice(0,2).map((f,i)=>({
        state:f.state,sprite:D.SprName[Ftr.currentSprite(i)],x:round(f.x),y:f.footY,
        active:Ftr.inActive(i),recovery:Ftr.inRecovery(i),attack:Ftr.hitRects(i),hurt:Ftr.hurtRects(i)
      }));
      observed=bodies;
      if(config.inspect){
        const actor=F[swordSide], body=bodies[swordSide], profile=profiles.muyeong;
        if(profile?.spriteHurt[body.sprite]){
          const sprite=Ftr.currentSprite(swordSide);
          const painted=R.spriteMask(sprite,Math.round(actor.x),Math.round(actor.footY),actor.facing<0);
          const hurtCells=new Set();
          for(const [kind,boxes] of [['hurt',body.hurt],['attack',body.attack]])
            for(const b of boxes)for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){
              const cell=x+1024*y;
              if(!painted.has(cell) || hurtCells.has(cell))throw Error('material mismatch '+body.sprite+' '+kind);
              if(kind==='hurt')hurtCells.add(cell);
            }
          if(!hurtCells.size || hurtCells.size===painted.size)throw Error('missing body or weapon '+body.sprite);
        }
      }
      const sword=bodies[swordSide], punch=bodies[1-swordSide];
      if(sword.state===Ftr.ST_GUARD)guardFrames.push(frame);
      if(punch.attack.length && ['muyeong.hp_1','muyeong.lp_1'].includes(sword.sprite)){
        const move=sword.sprite.slice(8,10);
        const steel=profiles.muyeong?.moves[move]?.[0].boxes.map(b=>Ftr.worldBox(swordSide,b))??[];
        const contactCells=regions=>punch.attack.flatMap(a=>regions.map(b=>Ftr.intersection(a,b)).filter(Boolean));
        const blade=contactCells(steel), body=contactCells(sword.hurt);
        if(blade.length||body.length)overlaps.push({frame,sprite:sword.sprite,blade,body});
      }
      if(frame===config.still){
        const plain=snapshot(),copy=document.createElement('canvas');
        copy.width=canvas().width;copy.height=canvas().height;
        const ctx=copy.getContext('2d');ctx.drawImage(canvas(),0,0);
        const scale=copy.width/192;
        function paint(boxes,color,alpha){
          ctx.fillStyle=color;ctx.globalAlpha=alpha;
          for(const b of boxes)ctx.fillRect(b.x*scale,b.y*scale,b.w*scale,b.h*scale);
        }
        paint(bodies.flatMap(b=>b.hurt),'#39ff84',0.4);
        paint(sword.attack,'#ff4528',0.7);paint(punch.attack,'#25bfff',0.7);
        const overlap=overlaps.find(o=>o.frame===frame);
        if(overlap){paint(overlap.blade,'#ffb839',1);paint(overlap.body,'#ffff29',1);}
        still={plain,overlay:copy.toDataURL().split(',')[1],bodies};
      }
    };
    function advance(end){
      while(frame<end){
        frame++;observed=null;
        const hp=F.map(f=>f.health);
        gameTick();
        const states=F.slice(0,2).map((f,i)=>({
          state:f.state,x:round(f.x),result:f.contact,damage:hp[i]-f.health,press:f.inPress,dir:f.inDir,
          active:observed?.[i].active||false,recovery:observed?.[i].recovery||false,
          sprite:observed?.[i].sprite
        }));
        events.push(states);
        if(config.capture && frame%2===1)images.push(snapshot());
      }
    }
    const code=(side,k)=>keys[side][{back:F[side].facing===1?0:1,forward:F[side].facing===1?1:0,up:2,down:3,lp:4,hp:5,lk:6,hk:7}[k]];
    function actions(c){return c.actions.flatMap(([f,side,k,hold])=>{
      const n=code(side,k); return [[f,n,true],[hold??f,n,false]];
    }).sort((a,b)=>a[0]-b[0]);}
    function result(){
      const contacts=[],inputs=[],jumps=[],active=[[],[]];
      events.forEach((row,j)=>row.forEach((s,i)=>{
        const f=j+1;
        const a=1-i, blocked=row[a].result==='guard' && events[j-1]?.[a].result!=='guard';
        if(s.damage || blocked)
          contacts.push({f,defender:i,damage:s.damage,result:row[a].result,attackerSprite:row[a].sprite,distance:round(Math.abs(row[0].x-row[1].x)),recovery:s.recovery,sprite:s.sprite});
        if(s.press)inputs.push([f,i,s.press]);
        if(s.state===Ftr.ST_JUMP && events[j-1]?.[i].state!==Ftr.ST_JUMP)jumps.push([f,i]);
        if(s.active)active[i].push(f);
      }));
      const poses=[];
      for(const [j,row] of events.entries()){
        const s=row[swordSide];
        if(s.sprite && poses.at(-1)?.sprite!==s.sprite)poses.push({f:j+1,sprite:s.sprite});
      }
      return {actions:config.actions,distance:config.distance,tagCount,inputs,contacts,jumps,poses,overlaps,firstGuard:guardFrames[0]??null,firstActive:active.map(a=>a[0]??null),
        advance:round(Math.max(...events.map(r=>(r[swordSide].x-events[0][swordSide].x)*(swordSide===0?config.face:-config.face))))};
    }
    function trial(c){
      config=null;begin(c);
      for(const [f,k,d] of actions(c)){advance(f-1);key(k,d);}
      advance(c.end??65);return result();
    }
    window.verifier={begin:c=>{config=null;begin(c);},advance,schedule:actions,trial,result,images:()=>images,still:()=>still};
  },{mode,swordSide});
  return page;
}
const names={37:'ArrowLeft',39:'ArrowRight',38:'ArrowUp',40:'ArrowDown',65:'a',83:'s',90:'z',88:'x',78:'n',76:'l',79:'o',75:'k',85:'u',73:'i',66:'b',77:'m'};
async function play(page,c){
  const inputs=await page.evaluate(c=>{verifier.begin(c);return verifier.schedule(c);},c);
  for(const [f,k,d] of inputs){
    await page.evaluate(f=>verifier.advance(f-1),f);
    await page.keyboard[d?'down':'up'](names[k]);
  }
  return page.evaluate(end=>{verifier.advance(end);return verifier.result();},c.end??65);
}
async function measure(page,c,swordSide){
  const rows=[];
  for(const move of ['lp','hp']){
    const actions=[[1,swordSide,move]];
    const last=await page.evaluate(({c,actions,swordSide})=>{
      let last=0;for(let distance=8;distance<=55;distance++)
        if(verifier.trial({...c,distance,actions,end:22}).contacts.some(h=>h.defender===1-swordSide && h.damage))last=distance;
      return last;
    },{c,actions,swordSide});
    assert.ok(last>0 && last<55);
    const oldShape=phase==='before' && swordSide===1 && c.face===1 && move==='hp';
    const hit=await play(page,{...c,actions,distance:last,still:oldShape?10:null});
    if(oldShape)await writeStill(page,'before-hp');
    const miss=await play(page,{...c,actions:[...actions,[16,swordSide,'up',60]],distance:last+1});
    assert.equal(hit.contacts.filter(h=>h.damage).length,1);
    assert.equal(miss.contacts.length,0);assert.ok(miss.jumps.length);
    rows.push({move,hit,miss});
  }
  return rows;
}
async function examples(page,c,s,save){
  const d=1-s, at=(distance,actions,options={})=>play(page,{...c,distance,actions,...options});
  const rows={};
  rows.close=await at(12,[[1,s,'lp'],[1,d,'lp']]);
  assert.deepEqual(rows.close.contacts.map(h=>[h.f,h.defender,h.damage]),[[7,s,38]]);
  for(const [name,side] of [['swordTip',s],['shortPunch',d]]){
    rows[name]=await at(37,[[1,side,'lp']],{still:save?10:null});
    assert.equal(rows[name].contacts.length,side===s?1:0);
    if(save && side===s)await writeStill(page,name);
  }
  for(const [name,distance] of [['blade',24],['hand',23]]){
    const r=await at(distance,[[1,s,'lp'],[1,d,'lp']],{still:save?10:null});
    rows[name]=r;
    const o=r.overlaps[0];
    assert.equal(o.frame,10);assert.ok(o.blade.length);
    assert.equal(o.body.length>0,name==='hand');
    assert.deepEqual(r.contacts.filter(h=>h.defender===s).map(h=>h.damage),name==='hand'?[30]:[]);
    assert.equal(r.contacts.find(h=>h.defender===d).damage,25);
    if(save)await writeStill(page,name);
  }
  if(save){
    rows.stances={};
    for(const [pose,actions] of Object.entries({
      idle_0:[],crouch:[[1,s,'down',28]],jump:[[1,s,'up',2]],
      guard:[[1,s,'back',28],[1,d,'hk']],cguard:[[1,s,'back',28],[1,s,'down',28],[1,d,'hk']]
    })){
      const trial=await at(26,actions);
      assert.ok(trial.poses.some(p=>p.sprite==='muyeong.'+pose),pose);
      rows.stances[pose]=trial.poses;
    }
  }
  rows.punish=[];
  for(let input=21;input<=27;input++){
    const capture=save && input===21;
    const r=await at(34,[[1,s,'hp'],[2,s,'back',60],[16,d,'forward',21],[input,d,'hk']],{capture});
    assert.equal(r.contacts.length,1);
    const hit=r.contacts[0];
    assert.equal(hit.defender,s);
    assert.equal(hit.damage,input<26?100:0);
    if(input===21){assert.equal(hit.f,33);assert.ok(hit.recovery);}
    if(input>=26){assert.equal(hit.result,'guard');assert.equal(r.firstGuard,38);}
    rows.punish.push({input,...r});
    if(capture)await saveGif(page,file('whiff-punish.gif'));
  }
  return rows;
}
async function writeStill(page,name){
  const still=await page.evaluate(()=>verifier.still());
  for(const type of ['plain','overlay'])fs.writeFileSync(file(name+'-'+type+'.png'),Buffer.from(still[type],'base64'));
}
async function main(){
  assert.ok(['before','after'].includes(phase));
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
  const rows=[];
  try{
    for(const mode of ['training',...(phase==='after'?['arcade','tag']:[])]){
      for(const swordSide of mode==='training'?[0,1]:[1]){
        const page=await openFight(browser,mode,swordSide);
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        for(const tag of mode==='tag'?[false,true]:[false])for(const face of [1,-1]){
          const c={tag,face,inspect:phase==='after'},row={mode,swordSide,...c};
          row.ranges=await measure(page,c,swordSide);
          for(const [i,r] of row.ranges.entries()){
            const last=phase==='before'?[37,39][i]:[37,33][i];
            assert.equal(r.hit.distance,last);assert.equal(r.miss.distance,last+1);
            assert.equal(r.hit.firstActive[swordSide],10);
            assert.equal(r.miss.advance,[0,2.4][i]);assert.equal(r.miss.jumps[0][0],[29,38][i]);
            assert.equal(r.hit.contacts[0].damage,[25,85][i]);
          }
          if(phase==='after')row.examples=await examples(page,c,swordSide,mode==='training' && swordSide===1 && face===1);
          if(mode!=='training'){
            // CPU decisions now take precedence over the test dummy's second keyboard.
            for(let seed=1;seed<=32;seed++){
              const duel=await play(page,{...c,inspect:false,seed,cpu:true,distance:37,actions:[[1,0,'lp']],end:120});
              if(duel.contacts.some(h=>h.defender===0 && h.damage && ['muyeong.lp_1','muyeong.hp_1'].includes(h.attackerSprite))){
                row.cpu={seed,...duel};break;
              }
            }
            assert.ok(row.cpu,'CPU sword hit');
          }
          rows.push(row);
        }
        assert.deepEqual(errors,[]);await page.close();
      }
    }
    fs.writeFileSync(file(phase+'.json'),JSON.stringify(rows,null,2)+'\n');
    console.log(phase,rows.length,'match configurations');
  }finally{await browser.close();}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={openFight,play};
