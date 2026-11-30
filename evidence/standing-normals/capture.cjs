// Freeze the render callback and step the real training loop one 60 Hz frame at a time.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const [version,dir]=process.argv.slice(2),root=path.join(dir,version);
assert.ok(['before','after'].includes(version));
fs.mkdirSync(root,{recursive:true});
const names=['cheolsan','danwoo','seolhwa','baekmujin','muyeong','hongryeon','heukrim','heukrimsw','cheonma','cheonmasw','hyeolma'];
const moves={lp:'a',hp:'s',lk:'z',hk:'x'};
async function main(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
  await page.route('**/src/game.ts*',async route=>{
   const r=await route.fetch(),s=await r.text(),key='Combat.resolve(steps);';
   assert.equal(s.split(key).length,2);
   const game = s.replace(key,'window.probe?.(); '+key);
   const dummy = 'Fighter.feedDummy(i, pulse)';
   assert.ok(game.includes(dummy));
   await route.fulfill({response:r,body:game.replace(dummy,'(window.dualJump ? Fighter.feedHuman(i, 2) : '+dummy+')')});
  });
  await page.route('**/src/renderer.ts*',async route=>{
   const r=await route.fetch(),s=await r.text(),re=/(function drawSprite\([^)]*\)\s*\{)/;
   assert.match(s,re);
   await route.fulfill({response:r,body:s.replace(re,'$1 if(window.hideSprite?.(id)) return;')});
  });
  if(process.env.CLASSIC_ONLY)
   await page.route('**/hi/manifest.txt',async route=>{
    const response=await route.fetch();
    const lines=(await response.text()).split('\n').filter(l=>!l.startsWith('hongryeon.'));
    await route.fulfill({response,body:lines.join('\n')});
   });
  await page.goto(process.env.GAME_URL+'/?sb=http://127.0.0.1:9&sbkey=x');
  await page.waitForFunction(()=>window.__pm,null,{polling:50});
  await page.evaluate(async()=>{
   const url=n=>performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/'+n+'.ts').name;
   const {gameTick}=await import(url('game')),R=await import(url('renderer'));
   const {G,F:[a,b],D,fighter,startMatch,setDummy,render,MODE_TRAINING}=window.__pm;
   const K=await import(url('input')); K.setVK(K.keyOf(2,K.BTN_UP),79);
   const key=(k,d)=>dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{keyCode:k}));
   const game=document.querySelector('#screen'),cut=document.createElement('canvas');
   cut.width=192;cut.height=174;
   function shot(full=false){
    render();
    if(full)return game.toDataURL().split(',')[1];
    cut.getContext('2d').drawImage(game,192,102,192,174,0,0,192,174);
    return cut.toDataURL().split(',')[1];
   }
   window.catalog=()=>D.SprName.flatMap((name,i)=>{
    if(!/^(danwoo(_chp)?|cheolsan(rg)?|seolhwa|muyeong|heukrim(sw)?|hongryeon|cheonma(sw)?|hyeolma|baekmujin|fx)\./.test(name))return [];
    const w=D.SprW[i],h=D.SprH[i],off=D.SprOff[i];
    return [{name,w,h,ax:D.SprAX[i],ay:D.SprAY[i],hi:!!D.SprHi[i],px:D.SprPix.slice(off,off+w*h)}];
   });
   window.begin=(kit,move,dist,face,film,guard)=>{
    window.probe=null;window.hideSprite=null;window.dualJump=false;
    const char=kit.replace(/sw$/,'');
    Object.assign(G,{P1Char:char,P2Char:'danwoo',HumanIndex:0,Multi:false,GameMode:MODE_TRAINING,FieldStage:null});
    startMatch(17);setDummy(guard?fighter.DUMMY_GUARD:fighter.DUMMY_IDLE);
    for(let n=0;n<180;n++)gameTick();
    if(kit.endsWith('sw')){
     const dirs=char==='cheonma'?[39,40,37]:[40,39];
     for(const [i,k] of dirs.entries()){key(k,true);if(i===dirs.length-1)key(65,true);gameTick();key(k,false);}
     key(65,false);for(let i=0;i<90;i++)gameTick();
     if(a.kit!==kit)throw Error('failed to draw weapon '+kit);
    }
    a.x=96;b.x=96+face*dist;a.facing=face;b.facing=-face;
    let frame=-9,active=null,idle=null,last='',first=null,st=null;
    const input=[],seq=[],hits=[],filmstrip=[],layers={},toe=[],area=[],guards=[];
    window.probe=()=>{
     const id=fighter.currentSprite(0),id2=fighter.currentSprite(1),sprite=D.SprName[id];
     const phase=a.state!==fighter.ST_ATTACK?'idle':fighter.inStartup(0)?'ready':fighter.inActive(0)?'active':'recovery';
     const hb=fighter.hitRects(0),hurt=fighter.hurtRects(1);
     if(frame>=1 && phase==='active' && active===null)active=frame;
     if(frame>1 && phase==='idle' && idle===null)idle=frame;
     if(last!==sprite+'/'+phase){seq.push({f:frame,sprite,phase});last=sprite+'/'+phase;}
     if(!film && kit!=='hongryeon' && !hb.length)return;
     const existingHit=hits.length>0;
     const att=R.spriteMask(id,Math.trunc(a.x),a.footY,face<0),def=R.spriteMask(id2,Math.trunc(b.x),b.footY,face>0);
     const overlaps=[];
     for(const h of hb)for(const d of hurt){
      const rect=fighter.intersection(h,d);if(!rect)continue;
      for(let y=rect.y;y<rect.y+rect.h;y++)for(let x=rect.x;x<rect.x+rect.w;x++){
       const key=y*1024+x;
       overlaps.push([x,y,+att.has(key),+def.has(key)]);
      }
     }
     const hand=[];
     for(const p of att)if(def.has(p))hand.push([p%1024,Math.floor(p/1024)]);
     const contact={f:frame,pose:sprite,other:D.SprName[id2],x:a.x,y:a.footY,otherX:b.x,attack:hb,hurt,overlaps,ink:hand};
     if(hb.length && !first)first=contact;
     if(phase!=='idle' && !existingHit && !st && overlaps.length) st={...contact,png:film?shot(true):null};
     if(kit==='hongryeon' && move==='hk' && sprite==='hongryeon.hk_1'){
      const boots=hand.filter(([x,y])=>(x-Math.trunc(a.x))*face>=18 && y-a.footY>=-32 && y-a.footY<=-23);
      if(boots.length && !toe.some(p=>p.hitBefore===existingHit))toe.push({f:frame,hitBefore:existingHit,phase,boots,attack:hb,overlaps,png:film && !existingHit ? shot(true):null});
     }
     if(film && dist===64 && kit==='hongryeon' && phase!=='idle' && !layers[sprite]){
      const fx=D.SprFx[id];
      window.hideSprite=k=>k===fx; const body=shot();
      window.hideSprite=k=>k===id; const effect=shot();
      window.hideSprite=null;layers[sprite]={frame,fx:D.SprName[fx]||null,body,effect,both:shot()};
     }
     if(film && area.at(-1)?.pose!==sprite && phase!=='idle'){
      let air=0,ink=0;
      for(const h of hb)for(let x=h.x;x<h.x+h.w;x++)for(let y=h.y;y<h.y+h.h;y++)att.has(y*1024+x)?ink++:air++;
      area.push({f:frame,pose:sprite,air,ink});
     }
    };
    const jumps=[null,null];
    window.actionData=()=>({frame,contact:a.contact,damage:hits,jumps});
    window.advance=end=>{
     while(frame<end){
      frame++;const hp=b.health;gameTick();
      if(window.dualJump)for(const [i,p] of [a,b].entries())
       if(p.state===fighter.ST_JUMP && jumps[i]===null)jumps[i]=frame;
      if(a.inPress)input.push(frame);
      if(b.health<hp)hits.push([frame,hp-b.health]);
      if(b.state===fighter.ST_GUARD && !guards.length)guards.push(frame);
      if(film && dist===64)filmstrip.push(shot());
     }
    };
    window.result=()=>({active,idle,input,seq,hits,first,st,toe,guards,filmstrip,layers,area});
   };
  });
  if(process.env.CLASSIC_ONLY) {
   const frames=await page.evaluate(()=>catalog().filter(r=>r.name==='hongryeon.hp_k'||r.name==='hongryeon.hp_r'));
   assert.equal(frames.length,2);
   assert.ok(frames.every(r=>!r.hi));
   assert.deepEqual(frames[0].px,frames[1].px);
   const actions=[];
   for(const m of ['hp','hk']){
    const r=await play('hongryeon',m,12,1);
    actions.push({move:m,input:r.input,active:r.active,idle:r.idle,hits:r.hits,sequence:r.seq.filter(p=>p.f<=r.idle)});
   }
   fs.writeFileSync(path.join(__dirname,'classic.json'),JSON.stringify(actions,null,1)+'\n');
   return;
  }
  fs.writeFileSync(path.join(root,'catalog.json'),JSON.stringify(await page.evaluate(()=>catalog())));
  if(process.env.CATALOG_ONLY)return;
  if(process.env.ACTIONS_ONLY){
   const rows=[];
   for(const c of names)for(const [m,button] of Object.entries(moves))for(const guard of [false,true]){
    await page.evaluate(args=>{begin(...args);advance(0);},[c,m,12,1,false,guard]);
    await page.keyboard.down(button);await page.evaluate(()=>advance(1));await page.keyboard.up(button);
    const touch=await page.evaluate(()=>{
     while(actionData().frame<35 && !['hit','guard'].includes(actionData().contact))advance(actionData().frame+1);
     return actionData();
    });
    assert.equal(touch.contact,guard?'guard':'hit',JSON.stringify({c,m,guard,touch}));
    await page.evaluate(()=>{window.dualJump=true;});
    await page.keyboard.down('ArrowUp');await page.keyboard.down('o');
    const {jumps}=await page.evaluate(()=>{advance(150);return actionData();});
    await page.keyboard.up('ArrowUp');await page.keyboard.up('o');
    assert.ok(jumps.every(f=>f!==null),JSON.stringify({c,m,guard,jumps}));
    rows.push({c,m,guard,contact:touch.frame,damage:touch.damage,jumps,adv:jumps[1]-jumps[0]});
   }
   fs.writeFileSync(path.join(__dirname,version+'-actions.json'),JSON.stringify(rows,null,1)+'\n');
   assert.deepEqual(errors,[]);return;
  }
  async function play(kit,m,d,face,film=false,guard=false){
   await page.evaluate(args=>{begin(...args);advance(0);},[kit,m,d,face,film,guard]);
   await page.keyboard.down(moves[m]);await page.evaluate(()=>advance(1));await page.keyboard.up(moves[m]);
   await page.evaluate(()=>advance(82));
   const r=await page.evaluate(()=>result());assert.deepEqual(r.input,[1]);assert.ok(r.active && r.idle,JSON.stringify([kit,m,d,face,r.active,r.idle,r.seq]));
   const sub=path.join(root,kit+'-'+m);
   if(film){
    fs.mkdirSync(sub,{recursive:true});
    const png=(file,data)=>fs.writeFileSync(path.join(sub,file+'.png'),Buffer.from(data,'base64'));
    if(d===64)r.filmstrip.forEach((b,i)=>png(String(i).padStart(3,'0'),b));
    if(r.st?.png)png('hit-'+face+'-'+d,r.st.png);
    for(const t of r.toe)if(t.png)png('toe-'+face+'-'+d,t.png);
    if(d===64)for(const [pose,parts] of Object.entries(r.layers))for(const part of ['both','body','effect'])png(pose+'-'+part,parts[part]);
   }
   if(r.st)delete r.st.png;
   for(const t of r.toe)delete t.png;
   r.layers=Object.fromEntries(Object.entries(r.layers).map(([k,v])=>[k,{f:v.frame,fx:v.fx}]));
   delete r.filmstrip;
   return r;
  }
  const log=[];
  for(const c of names)for(const m of Object.keys(moves)){
   const whiff=await play(c,m,64,1,true);
   const hit=await play(c,m,14,1),guard=await play(c,m,14,1,false,true);
   const cases=[];
   const inspect=['muyeong','danwoo','seolhwa','baekmujin','hongryeon'].includes(c)||c==='heukrimsw'&&m==='hp';
   if(inspect){
    let edge=0;
    // Walk inward from well beyond the blade tip, using the real key handler per trial.
    for(let d=51;d>=12;d--){const r=await play(c,m,d,1);if(r.hits.length){edge=d;break;}}
    assert.ok(edge);
    for(const face of [1,-1])for(const d of [...new Set([edge,edge+1,...(c==='danwoo'&&m==='lp'?[22]:c==='heukrimsw'&&m==='hp'?[34]:[])])]){
      cases.push({face,d,...await play(c,m,d,face,true)});
    }
   }
   log.push({c,m,whiff,hit,guard,cases});
   fs.writeFileSync(path.join(__dirname,version+'.json'),JSON.stringify(log)+'\n');
   console.log(c,m,whiff.active,whiff.idle,cases[0]?.d);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
