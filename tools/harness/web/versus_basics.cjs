// Run against the built game on localhost:4173. Optional argument: screenshot directory.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const { chromium }=require("playwright");
const out=process.argv[2];
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    const errors=[];
    const pages=await Promise.all([0,1].map(async side=>{
      const p=await browser.newPage({viewport:{width:576,height:300}});
      p.on("pageerror",err=>errors.push(String(err)));
      await p.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
      await p.goto("http://127.0.0.1:4173/?sb=http://127.0.0.1:9&sbkey=x");
      await p.waitForFunction(()=>window.__pm,null,{polling:100});
      await p.evaluate(side=>{
        const pm=window.__pm;
        Object.assign(pm.G,{P1Char:"cheolsan",P2Char:"cheolsan",GameMode:pm.MODE_TRAINING,
          StageIndex:0,StoryFight:false,Multi:false,HumanIndex:0,FieldStage:null});
        pm.startMatch();pm.setDummy(1);
        for(let i=0;i<100;i++)pm.tick();
      },side);
      return p;
    }));
    const result=await pages[0].evaluate(()=>{
      const {fighter:f,combat:c,G,D,F,render}=window.__pm;
      const records=[],shots=[],poses=[],basics={
        cheolsan:[[10,10,15,13],[28,56,94,111],7.2,18.3],
        danwoo:[[10,10,14,13],[28,50,94,83],null,19.2],
        muyeong:[[10,11,15,12],[28,56,67,89],10.5,18.3],
        heukrim:[[10,10,14,12],[28,50,56,89],11.4,19.5],
        seolhwa:[[10,10,14,11],[28,50,83,78],10.8,18.6],
        hongryeon:[[10,10,14,11],[28,44,94,83],10.2,17.7],
        cheonma:[[10,12,12,13],[28,56,61,83],10.8,19.5],
        hyeolma:[[10,10,17,17],[28,50,89,133],11.1,19.2],
        baekmujin:[[10,12,15,12],[28,56,78,83],10.5,18.3],
      };
      let now=0;
      function reset(ch,gap){
        c.init(); f.init(ch,"cheolsan",0); F[1].x=F[0].x+gap; now=0;
      }
      function tick(btn=0,dir=5,other=5,btn2=0){
        now++; f.feedInput(0,dir,btn,btn); f.feedInput(1,other,btn2,btn2);
        f.update(3,now%3===0);c.resolve(3);
      }
      function check(ok,why){if(!ok)throw Error(why)}
      for(const [ch,[frames,power,d8,d18]] of Object.entries(basics)){
        for(let i=0;i<4;i++){
          reset(ch,17);
          for(let t=1;t<=frames[i];t++){
            tick(t===1?1<<i:0);
            check(f.inActive(0)===(t===frames[i]),ch+" startup "+i);
            check(1080-F[1].health===(t===frames[i]?power[i]:0),ch+" damage "+i);
          }
          records.push(ch+" "+i);
        }
        reset(ch,48); tick(0,4);tick();tick(0,4);
        const start=F[0].x;
        for(let t=1;t<=18;t++){
          tick();
          if(t===8&&d8!==null)check(Math.abs(start-F[0].x-d8)<1e-6,ch+" F8");
        }
        check(Math.abs(start-F[0].x-d18)<1e-6,ch+" F18");
        for(let slot=4;slot<=14;slot++)if(F[0].moves[slot]>=0)
          check(!f.versusBasic(0,F[0].moves[slot]),ch+" special/other "+slot);
        G.StoryFight=true;
        for(let slot=0;slot<=3;slot++)check(!f.versusBasic(0,F[0].moves[slot]),ch+" story "+slot);
        G.StoryFight=false;
      }
      for(const [gap,dir,loss] of [[19,5,111],[19,4,0],[50,5,0],[19,2,0]]){
        reset("cheolsan",gap);
        for(let t=1;t<=42;t++){
          tick(t===1?1:t===6?2:0,5,dir);
          check(f.inActive(0)===[10,20,21,22].includes(t),"contact window "+t);
          check(1080-F[1].health===(loss===0||t<10?0:t<20?28:111),"1,2 damage "+t);
        }
      }
      // Reset all effects from previous collisions before recording a whiff.
      Object.assign(G,{StageIndex:1,GameMode:1,Multi:true});
      window.__pm.startMatch();
      for(let t=0;t<100;t++)window.__pm.tick();
      reset("cheolsan",50);
      for(let t=1;t<=42;t++){
        const btn=t===1?1:t===6?2:0; tick(btn,5,5,btn);
        const name="cheolsan.vs_"+(t<10?"ready":t<16?"jab":t<20?"jab_return":t<29?"straight":"straight_return");
        const id=f.currentSprite(0);
        check(D.SprName[id]===name && D.SprName[D.SprLeft[id]]===name+"_L","pose "+t);
        poses.push(name);
        render();
        shots.push(document.getElementById("screen").toDataURL());
      }
      return {shots,poses,records};
    });
    if(out){
      fs.mkdirSync(out,{recursive:true});
      result.shots.forEach((s,i)=>fs.writeFileSync(out+"/frame"+(i+1)+".png",Buffer.from(s.split(",")[1],"base64")));
    }
    assert.equal(result.records.length,36);
    // Two independent pages exchange real lockstep packets, without a remote server.
    await Promise.all(pages.map((p,i)=>p.evaluate(side=>{
      const pm=window.__pm;
      Object.assign(pm.G,{GameMode:4,Multi:false,P1Char:"cheolsan",P2Char:"cheolsan",P1Char2:"muyeong",P2Char2:"seolhwa"});
      pm.startMatch(); pm.F[1].x=pm.F[0].x+19;pm.lockstep.begin(side,2);
    },i)));
    let last;
    for(let n=0;n<64;n++){
      const packets=await Promise.all(pages.map((p,i)=>p.evaluate(raw=>{
        const l=window.__pm.lockstep;l.captureLocal(raw);return [l.outPacket(),l.outHash()];
      },i===0?(n===2?0x110:n===4?0x220:0):(n===25||n===27?2:0))));
      const states=await Promise.all(pages.map((p,i)=>p.evaluate(pkts=>{
        const {lockstep:l,fighter:f,combat:c,F,C}=window.__pm;
        pkts.forEach(s=>l.receive(s));
        if(!l.ready()||l.desyncFrame()!==-1)throw Error("lockstep "+l.frame());
        for(let s=0;s<3;s++){
          l.feedFrame(s===0);
          if(C.HitStop>0)C.HitStop=(Math.round(C.HitStop*3)-1)/3;
          else {f.update(3,s===2);c.resolve(3);}
        }
        l.endFrame();return [f.stateHash(),F[1].health];
      },packets[1-i])));
      assert.deepEqual(states[0],states[1]); last=states[0];
    }
    assert.equal(last[1],969);
    assert.deepEqual(errors,[]);
    console.log("PASS 36 standing attacks, 9 retreats, story/special isolation, 4 link outcomes, both views, 64 lockstep ticks");
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
