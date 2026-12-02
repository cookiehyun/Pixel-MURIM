// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_rising.cjs [comparison.png]
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const moves = [
  {label:'D1', name:'ws2', key:'s', first:14, reach:16, damage:90, stand:26, crouch:25},
  {label:'D2', name:'ws4', key:'x', first:11, reach:17, damage:70, stand:27, crouch:27},
  {label:'D3', name:'ws1', key:'a', first:13, reach:17, damage:35, stand:27, crouch:27},
  {label:'E1', name:'df1', key:'a', first:13, reach:17, damage:35, stand:30, crouch:30},
];
async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    await page.addInitScript(() => {
      let callback, now;
      window.requestAnimationFrame = fn => {callback=fn; return 1;};
      window.advance = n => {
        now ??= performance.now()+1000;
        for (let i=0; i<n; i++) callback(now+=1000/60);
      };
    });
    await page.goto((process.env.GAME_URL || 'http://localhost:4173')+'/?sb=http://127.0.0.1:9&sbkey=x');
    await page.waitForFunction(()=>window.__pm,null,{polling:50});
    await page.evaluate(() => {
      const {G,F,D,MODE_TRAINING,startMatch,fighter,setDummy} = __pm;
      Object.assign(G,{GameMode:MODE_TRAINING,P1Char:'danwoo',P2Char:'cheolsan',HumanIndex:0,Multi:false,WatchMode:false});
      startMatch(17); advance(140);
      window.resetTrial = ({face,dist,stance,char}) => {
        G.P1Char=char; startMatch(17);
        const low=stance==='crouch'||stance==='lowGuard';
        setDummy(low?fighter.DUMMY_CGUARD:stance==='guard'?fighter.DUMMY_GUARD:fighter.DUMMY_IDLE);
        F[0].x=96; F[1].x=96+face*dist; advance(32);
        if ((F[1].x-F[0].x)*face!==dist || F[1].crouch!==low) throw Error('Incorrect starting distance/posture');
      };
      const sheet=document.createElement('canvas'), tile=140, band=170, head=30;
      sheet.width=tile*8; sheet.height=head+band*4;
      const ctx=sheet.getContext('2d'), screen=document.querySelector('#screen');
      ctx.fillStyle='#17202d'; ctx.fillRect(0,0,sheet.width,sheet.height);ctx.fillStyle='white';ctx.font='bold 16px sans-serif';
      ctx.fillText('단우 →     준비  ·  일어서기  ·  첫 활성  ·  회수',12,21);
      ctx.fillText('← 단우     준비  ·  일어서기  ·  첫 활성  ·  회수',tile*4+12,21);
      window.capturePose=(row,col,title) => {
        const a=F[0],base=fighter.currentSprite(0),id=a.facing<0?(D.SprLeft[base]??base):base;
        const root=Math.round(a.x), floor=Math.round(a.footY), left=(root-23)*3, top=(floor-44)*3;
        const x=(col+(a.facing<0?4:0))*tile,y=head+row*band;
        ctx.drawImage(screen,left,top,tile,141,x,y+25,tile,141);
        ctx.fillStyle='white';ctx.font='14px sans-serif';ctx.fillText(title+'  '+fighter.attackFrame(0)+'F',x+5,y+18);
        ctx.fillStyle='#8ddff6';ctx.fillRect(x+69,y+25+133,3,4);
        const boxes=fighter.hitRects(0);
        for (const box of boxes) {
          for (let wy=box.y;wy<box.y+box.h;wy++) for (let wx=box.x;wx<box.x+box.w;wx++) {
            const sx=wx-root+D.SprAX[id], sy=wy-floor+D.SprAY[id];
            if (sx<0||sy<0||sx>=D.SprW[id]||sy>=D.SprH[id]||D.SprPix[D.SprOff[id]+sy*D.SprW[id]+sx]<0)
              throw Error('Empty strike pixel '+D.SprName[id]+' '+wx+','+wy);
          }
          ctx.strokeStyle='#ffce78';ctx.strokeRect(x+box.x*3-left-0.5,y+25+box.y*3-top-0.5,box.w*3+1,box.h*3+1);
        }
        return {id:D.SprName[id],height:D.SprH[id],floor};
      };
      window.getComparison=()=>sheet.toDataURL().split(',')[1];
    });
    const keys=page.keyboard, down='ArrowDown';
    const step=n=>page.evaluate(n=>advance(n),n);
    const reset=(face,dist,stance='stand',char='danwoo')=>page.evaluate(a=>resetTrial(a),{face,dist,stance,char});
    const tap=async key=>{await keys.down(key);await step(1);await keys.up(key);};
    const fwd=face=>face>0?'ArrowRight':'ArrowLeft';
    async function enterMove(name,key,face) {
      await keys.down(down);
      if (name==='df1') await keys.down(fwd(face));
      else {await step(12);await keys.up(down);}
      await tap(key);
      if(name==='df1'){await keys.up(fwd(face));await keys.up(down);}
    }
    async function checkSelected(char,move) {
      assert.ok(await page.evaluate(([ch,name])=>{
        const {fighter,F,moveId}=__pm;
        return F[0].state===fighter.ST_ATTACK && F[0].mv===moveId(ch+'.'+name) && fighter.attackFrame(0)===1;
      },[char,move]),char+'.'+move+' not selected');
    }
    for(const face of [1,-1]) {
      for(const [char,key,rise,stand] of [
        ['danwoo','a','ws1','lp'],['danwoo','s','ws2','hp'],['danwoo','x','ws4','hk'],['danwoo','z','lk','lk'],
        ['cheolsan','a','lp','lp'],['cheolsan','s','hp','hp'],['cheolsan','x','hk','hk'],['cheolsan','z','lk','lk'],
      ]) {
        await reset(face,40,'stand',char); await tap(key);await checkSelected(char,stand);
        for(const delay of [0,8,9]) {
          await reset(face,40,'stand',char);await keys.down(down);await step(12);await keys.up(down);
          await step(delay);await tap(key);await checkSelected(char,delay<9?rise:stand);
        }
      }
      for (const char of ['danwoo','cheolsan']) for(const delay of [0,1,2,12]) {
        await reset(face,40,'stand',char);
        await keys.down(down);await keys.down(fwd(face));await step(delay);await tap('a');
        await checkSelected(char,char==='danwoo'&&delay<2?'df1':'clp');
        await keys.up(down);await keys.up(fwd(face));
      }
      for(const [row,move] of moves.entries()) {
        await reset(face,48);await enterMove(move.name,move.key,face);await checkSelected('danwoo',move.name);
        const suffix=face<0?'_L':'';
        const four=move.name==='ws2'||move.name==='ws4';
        const cuts=four?[[1,0,move.name,0],[4,1,move.name,1],[move.first,2,move.name,2],[move.first+6,3,move.name,3]]:
          [[1,0,move.name==='ws1'?'clp':'df1',0],[move.first,2,'df1',1],[move.first+6,3,'df1',2]];
        let frame=1;
        for(const [at,col,pose,cut] of cuts) {
          await step(at-frame);frame=at;
          const snap=await page.evaluate(a=>capturePose(...a),[row,col,move.label+' '+move.name]);
          assert.equal(snap.id,'danwoo.ground_'+pose+'_'+cut+suffix);assert.equal(snap.floor,88);
          if(four&&col<2)assert.equal(snap.height,col===0?32:40);
        }
        for(const stance of ['stand','crouch','guard','lowGuard']){
          const edge=(stance==='crouch'?move.crouch:move.stand)-Number(face<0);
          const guarded=stance==='guard'||stance==='lowGuard';
          const distances=guarded?[18]:Array.from({length:29},(_,i)=>14+i);
          for(const dist of distances) {
            await reset(face,dist,stance);await enterMove(move.name,move.key,face);
            if(stance==='crouch'){await page.evaluate(()=>__pm.fighter.setControl(1));await keys.down(down);}
            const sample=await page.evaluate(({first})=>{
              const {F,fighter}=__pm,[a,b]=F,health=b.health;
              advance(first-2);
              if(fighter.inActive(0)||b.health!==health)throw Error('Early contact');
              const crouching=b.crouch,guard=b.state===fighter.ST_GUARD;
              advance(1);const tip=Math.max(...fighter.hitRects(0).map(box=>a.facing>0?box.x+box.w-1-Math.round(a.x):Math.round(a.x)-box.x));
              const result=a.contact,damage=health-b.health,launched=fighter.canAirFollow(1),ground=b.onGround;
              advance(25);
              if (health-b.health!==damage) throw Error('Unexpected additional contact');
              if (launched) {
                if (b.onGround || b.footY >= 88) throw Error('Launcher did not lift the defender');
                advance(80);
                if (!b.onGround || b.footY !== 88 || fighter.canAirFollow(1)) throw Error('Launcher did not end on landing');
              }
              return {result,tip,damage,launched,ground,crouching,guard};
            },move);
            const hit=stance==='lowGuard'||(!guarded&&dist<=edge);
            const launch=hit&&move.name==='ws2';
            assert.deepEqual(sample,{result:hit?'hit':stance==='guard'?'guard':'whiff',tip:move.reach,
              damage:hit?move.damage:0,launched:launch,ground:!launch,crouching:stance==='crouch'||stance==='lowGuard',guard:guarded},
              [move.name,face,stance,dist].join(' '));
            if(stance==='crouch')await keys.up(down);
          }
        }
        console.log(move.label,face>0?'→':'←','stand edge',move.stand-Number(face<0),'crouch edge',move.crouch-Number(face<0));
      }
    }
    if(process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>getComparison()),'base64'));
    // Replay the same 130 input packets from each peer's side of a tag match.
    const peers = [];
    for (const local of [0,1]) {
      await page.reload();
      await page.waitForFunction(()=>window.__pm,null,{polling:50});
      peers.push(await page.evaluate(local => {
        const {G,F,fighter,lockstep:net,startMatch,tick,moveId} = __pm;
        Object.assign(G,{GameMode:4,Multi:true,P1Char:'danwoo',P2Char:'cheolsan',P1Char2:'seolhwa',P2Char2:'muyeong'});
        startMatch(137);
        net.begin(local,2);
        const hashes=[], moves=[];
        const down=8, right=2, a=0x110, s=0x220, x=0x880;
        function raw(side,t) {
          if (side===1) return 0;
          if (t===69) return s;
          if (t===86) return down|right|a;
          if (t===104) return x;
          if (t===122) return a;
          if ((t>=65&&t<69)||(t>=100&&t<104)||(t>=118&&t<122)) return down;
          return 0;
        }
        const names=['ws2','df1','ws4','ws1'];
        for(let t=0;t<130;t++) {
          net.captureLocal(raw(local,t));
          net.receive('I '+(t+2)+' 0 '+raw(1-local,t).toString(16));
          tick();
          if(net.frame()!==t+1) throw Error('Lockstep stalled at '+t);
          if (F[0].state===fighter.ST_ATTACK) {
            const name=names.find(n=>F[0].mv===moveId('danwoo.'+n));
            if (name!==moves.at(-1)) moves.push(name);
          }
          hashes.push(fighter.stateHash());
        }
        net.finish();
        return {hashes,moves};
      },local));
    }
    assert.deepEqual(peers[0].moves,['ws2','df1','ws4','ws1']);
    assert.deepEqual(peers[0],peers[1]);
    console.log('130 lockstep frames matched, including '+peers[0].moves.join(', '));
    assert.deepEqual(errors,[]);console.log('Input windows, both guards, launch and both rendered views passed.');
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
