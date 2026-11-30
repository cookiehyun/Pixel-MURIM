// Observe the browser's fight tick and main body sprite. No production modifications.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const chars=['danwoo','cheolsan','muyeong','seolhwa','heukrim','hongryeon','cheonma'];
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  const page=await browser.newPage();
  await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
  await page.route('**/src/fighter.ts*',async route=>{
    const r=await route.fetch();
    await route.fulfill({response:r,body:await r.text()+'\nexport function auditBody(i){const id=currentSprite(i);return vanished(i)?-1:rageShown(i)?rageSprite(id):id;}'});
  });
  await page.route('**/src/game.ts*',async route=>{
    const r=await route.fetch(),s=await r.text();if(!s.includes('Fighter.feedDummy(i, pulse)'))throw Error('dummy');
    await route.fulfill({response:r,body:s.replace('Fighter.feedDummy(i, pulse)','Fighter.feedHuman(i, 2)')});
  });
  await page.goto((process.env.GAME_URL||'http://127.0.0.1:4190')+'/?sb=http://127.0.0.1:9&sbkey=x');
  await page.waitForFunction(()=>window.__pm,null,{polling:50});
  await page.evaluate(async()=>{
    const load=n=>import(performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/'+n+'.ts').name);
    const {gameTick,MODE_ARCADE}=await load('game'),K=await load('input'),{mvKeyOf}=await load('data');
    const pm=window.__pm,{F,G,D,fighter:T}=pm,f=F[0],o=F[1];
    const kd=(k,d)=>dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{keyCode:k}));
    const ticks=n=>{for(let i=0;i<n;i++)gameTick();};
    K.setVK(K.keyOf(2,4),85); K.setVK(K.keyOf(2,3),75); K.setVK(K.keyOf(2,7),77); K.setVK(K.keyOf(2,6),66);
    const dirs={2:[40],3:[40,39],4:[37],6:[39]};
    function motion(cmd,step){
      const directions=cmd.slice(0,-1), button=cmd.endsWith('P')?65:90;
      for(let i=0;i<directions.length;i++){
        const keys=dirs[directions[i]];keys.forEach(k=>kd(k,true));
        if(i===directions.length-1)kd(button,true);step();
        keys.forEach(k=>kd(k,false));
      }
      kd(button,false);
    }
    const kits=['danwoo','danwoo_chp','cheolsan','cheolsanrg','muyeong','seolhwa','heukrim','heukrimsw','hongryeon','cheonma','cheonmasw'];
    const subset=s=>kits.includes(s?.split('.')[0]);
    const checksum=i=>{
      let h=2166136261;
      for(let j=0;j<D.SprW[i]*D.SprH[i];j++)h=Math.imul(h^D.SprPix[D.SprOff[i]+j],16777619);
      return h>>>0;
    };
    window.assets=()=>D.SprName.flatMap((name,i)=>subset(name)?[{
      name,w:D.SprW[i],h:D.SprH[i],ax:D.SprAX[i],ay:D.SprAY[i],scale:D.SprHiS[i]||3,
      hash:checksum(i),hi:!!D.SprHi[i],fx:D.SprName[D.SprFx[i]]||null
    }]:[]);
    window.moves=()=>Array.from({length:D.MvCount},(_,i)=>i).filter(i=>subset(mvKeyOf(i))).map(i=>{
      function anim(id,def){return id<0?[D.SprName[def]]:D.AnimFrames.slice(D.AnimStart[id],D.AnimStart[id]+D.AnimLen[id]).map(s=>D.SprName[s]);}
      return {name:mvKeyOf(i),pre:anim(D.MvSeqPre[i],D.MvSprS[i]),act:anim(D.MvSeqAct[i],D.MvSprA[i]),rec:anim(D.MvSeqRec[i],D.MvSprS[i])};
    });
    window.audit=(c,form,move,film)=>{
      Object.assign(G,{P1Char:c,P2Char:c==='danwoo'?'muyeong':'danwoo',GameMode:['intro','win'].includes(move)?MODE_ARCADE:pm.MODE_TRAINING,Multi:false,HumanIndex:0,FieldStage:null});
      for(const k of [37,38,39,40,65,83,88,90,85,75,77,66])kd(k,false);
      pm.startMatch(17);pm.setDummy(T.DUMMY_IDLE);ticks(move==='intro'?0:180);
      f.meter=1000;
      if(form==='armed'){motion(c==='cheonma'?'624P':'26P',gameTick);ticks(90);if(!f.armed)throw Error('weapon');}
      if(form==='rage'){motion('2626P',gameTick);ticks(90);if(!f.rage)throw Error('rage');}
      f.x=66;o.x=['throw','thrown','win'].includes(move)||move==='sp1'&&c==='cheolsan'?76:move==='guard'||move==='cguard'||move==='hit'||move==='chit'||move==='down'||move==='roll'?79:move==='super'||move==='sp1'?90:140;
      f.meter=1000;f.naegong=1000;
      if(form==='awakened'){
        f.health=Math.floor(f.maxHealth*0.3);
        if(!T.demonAwake(0))throw Error('awakening');
      }
      const seq=[],images=[],states=['idle','walk','crouch','jump','attack','guard','hit','down','throw','thrown','dash','land'];
      let frame=0;
      const sample=()=>{
        const id=T.auditBody(0),sprite=id<0?'hidden':D.SprName[id];
        let phase=states[f.state]||String(f.state),mv='';
        if(f.state===T.ST_ATTACK){phase=T.inStartup(0)?'준비':T.inActive(0)?'활성':'회복';mv=mvKeyOf(f.mv);}
        if(f.state===T.ST_THROW)mv=mvKeyOf(f.mv);
        const prev=seq.at(-1);
        if(prev && prev.sprite===sprite && prev.phase===phase && prev.mv===mv && prev.flip===(f.facing<0))prev.n++;
        else {seq.push({sprite,phase,mv,n:1,flip:f.facing<0});if(!film)pm.render();}
        if(film){pm.render();images.push(document.querySelector('#screen').toDataURL().split(',')[1]);}
        frame++;
      };
      const step=()=>{gameTick();sample();};
      for(let i=0;i<(film?15:1);i++)step();
      const buttons={lp:65,hp:83,lk:90,hk:88,clp:65,chp:83,clk:90,chk:88,jp:65,jk:90};
      if(move in buttons){
        if(move.startsWith('c'))kd(40,true);
        if(['jp','jk'].includes(move)){kd(38,true);step();kd(38,false);step();}
        const k=buttons[move];kd(k,true);step();kd(k,false);kd(40,false);
      }else if(['sp1','sp2','super'].includes(move))motion(D.MvCmd[f.moves[{sp1:11,sp2:12,super:13}[move]]],step);
      else if(move==='ovh'||move==='throw'){
        const keys=move==='ovh'?[83,88]:[65,90];keys.forEach(k=>kd(k,true));step();keys.forEach(k=>kd(k,false));
      }else if(move==='win'){o.health=1;kd(65,true);kd(90,true);step();kd(65,false);kd(90,false);}
      else if(move==='thrown'){kd(85,true);kd(66,true);step();kd(66,false);kd(85,false);}
      else if(move==='walk')kd(39,true);
      else if(move==='crouch')kd(40,true);
      else if(move==='jump'){kd(38,true);step();kd(38,false);}
      else if(['dash','bdash'].includes(move)){const k=move==='dash'?39:37;kd(k,true);step();kd(k,false);step();kd(k,true);step();kd(k,false);}
      else if(['hit','chit','guard','cguard'].includes(move)){
        if(move.includes('guard'))kd(37,true);
        if(['chit','cguard'].includes(move))kd(40,true);
        kd(85,true);step();kd(85,false);
      }else if(move==='down'||move==='roll'){kd(75,true);kd(77,true);step();kd(77,false);kd(75,false);if(move==='roll'){while(frame<125 && !(f.downPhase===1 && f.stTick>=1))step();kd(39,true);}}
      const end=move==='win'?360:move==='intro'?155:move==='super'?360:move==='sp1'||move==='throw'?180:['down','roll'].includes(move)?180:move==='walk'?44:85;
      while(frame<end)step();
      return {seq,images};
    };
  });
  const log=[];
  for(const c of chars)for(const form of ['base',...(c==='cheonma'?['armed','awakened']:c==='heukrim'?['armed']:c==='cheolsan'?['rage']:[])])
    for(const move of form==='awakened'?['lp']:[...(form==='base'?['intro','win']:[]),'thrown','idle','walk','dash','bdash','guard','cguard','crouch','jump','hit','chit','down','roll','lp','hp','lk','hk','clp','chp','clk','chk','jp','jk','ovh','throw','sp1','sp2','super']){
      const film=(form==='base' && (['lp','hp'].includes(move)||c==='danwoo'&&move==='chp'||['seolhwa','cheonma'].includes(c)&&move==='super'))||(form==='armed'&&move==='hp')||(['rage','awakened'].includes(form)&&move==='lp');
      const {seq,images}=await page.evaluate(args=>audit(...args),[c,form,move,film]);
      log.push({c,form,move,seq});
      if(film){
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'murim-poses-'));
        try {
        images.forEach((b,i)=>fs.writeFileSync(path.join(dir,String(i).padStart(3,'0')+'.png'),Buffer.from(b,'base64')));
        fs.mkdirSync(path.join(__dirname,'video'),{recursive:true});
        execFileSync('ffmpeg',['-v','error','-y','-framerate','60','-i',dir+'/%03d.png','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',path.join(__dirname,'video',c+(form==='base'?'':'-'+form)+'-'+move+'.mp4')]);
        } finally { fs.rmSync(dir,{recursive:true,force:true}); }
      }
    }
  const data=await page.evaluate(()=>({assets:assets(),moves:moves()}));
  fs.writeFileSync(path.join(__dirname,'capture.json'),JSON.stringify({...data,log})+'\n');
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
