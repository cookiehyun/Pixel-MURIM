// Run against a Vite dev server. One call to gameTick advances one real combat frame.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const version = process.argv[2];
assert.ok(['before', 'after'].includes(version));
const scratch = path.join(process.argv[3], version);
fs.mkdirSync(scratch, { recursive: true });

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    await page.route('**/src/game.ts*', async route => {
      const res = await route.fetch(), source = await res.text(), call = 'Combat.resolve(steps);';
      assert.equal(source.split(call).length, 2);
      await route.fulfill({response: res, body: source.replace(call,'window.sampleContact?.(); ' + call)});
    });
    await page.goto((process.env.GAME_URL || 'http://127.0.0.1:4196')+'/?sb=http://127.0.0.1:9&sbkey=x');
    await page.waitForFunction(() => window.__pm, null, {polling: 50});
    await page.evaluate(async () => {
      const moduleUrl = file => performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/'+file+'.ts').name;
      const { gameTick, stepMs } = await import(moduleUrl('game'));
      const { spriteMask } = await import(moduleUrl('renderer'));
      const { G, F: [a,b], D, fighter, startMatch, render, setDummy, MODE_TRAINING } = window.__pm;
      const canvas = document.getElementById('screen');
      const shot = () => { render(); return canvas.toDataURL().split(',')[1]; };
      window.begin = (character, face, distance, detailed) => {
        window.sampleContact = null;
        Object.assign(G,{P1Char:character, P2Char:'danwoo', GameMode:MODE_TRAINING, HumanIndex:0, Multi:false});
        startMatch(17); setDummy(fighter.DUMMY_IDLE);
        for(let n=0; n<180; n++) gameTick();
        if (Math.abs(stepMs()-1000/60)>1e-6) throw Error('Expected 60 Hz');
        a.x=96; a.facing=face; b.x=a.x+face*distance; b.facing=-face;
        let frame=-13, firstActive=null, candidate=null, still=null;
        const input=[], hits=[], transitions=[], film=[], geometry=[];
        window.sampleContact = () => {
          const ids=[fighter.currentSprite(0),fighter.currentSprite(1)];
          const pose=D.SprName[ids[0]];
          if(pose!==transitions.at(-1)?.pose) transitions.push({frame,pose});
          const attack=fighter.hitRects(0);
          if (distance===64 && detailed && frame>=0) {
            const hurt=fighter.hurtRects(0);
            const previous=geometry.at(-1);
            if (previous && previous.pose===pose && JSON.stringify([attack,hurt])===JSON.stringify([previous.attack,previous.hurt])) {
              previous.to=frame;
            } else {
              const ink=spriteMask(ids[0],a.x,a.footY,a.facing<0);
              const uncovered=[];
              for (const p of ink) {
                const x=p%1024,y=Math.floor(p/1024);
                if (!hurt.some(b=>x>=b.x && x<b.x+b.w && y>=b.y && y<b.y+b.h))
                  uncovered.push([x-a.x,y-a.footY]);
              }
              const emptyAttack=[];
              for (const b of attack) for(let y=b.y;y<b.y+b.h;y++) for(let x=b.x;x<b.x+b.w;x++)
                if (!ink.has(x+y*1024)) emptyAttack.push([x-a.x,y-a.footY]);
              geometry.push({from:frame,to:frame,pose,attack,hurt,uncovered,emptyAttack});
            }
          }
          if (!attack.length) return;
          if (firstActive===null) firstActive=frame;
          if (!detailed || hits.length) return;
          const [attacker,target]=[a,b].map((f,i)=>({
            x:f.x, y:f.footY, face:f.facing, pose:D.SprName[ids[i]], hurt:fighter.hurtRects(i)
          }));
          const [art,other]=[a,b].map((f,i)=>spriteMask(ids[i],f.x,f.footY,f.facing<0));
          const intersect=[];
          for (const hit of attack) for (const hurt of target.hurt) {
            const box=fighter.intersection(hit,hurt);
            if (!box) continue;
            for(let y=box.y; y<box.y+box.h; y++) for(let x=box.x; x<box.x+box.w; x++){
              const p=x+y*1024;
              if (!intersect.some(c=>c.x===x && c.y===y))
                intersect.push({x,y,dx:(x-a.x)*a.facing,dy:y-a.footY,attackInk:art.has(p),targetInk:other.has(p)});
            }
          }
          const touching=[...art].filter(p=>other.has(p)).map(p=>[p%1024,Math.floor(p/1024)]);
          if (!candidate || intersect.length) {
            const handEdge = [];
            for (const p of art) {
              const x=p%1024, y=Math.floor(p/1024);
              if ((x-a.x)*a.facing<5 || y-a.footY < -28 || y-a.footY > -15) continue;
              if (other.has(p) || other.has(p+face)) {
                handEdge.push({x,y,otherX:other.has(p)?x:x+face});
              }
            }
            candidate={frame,attacker,target,attack,intersect,touching,handEdge};
            still=shot();
          }
        };
        window.advance = end => {
          while(frame<end) {
            frame++;
            const previous=b.health;
            gameTick();
            if (distance===64 && (a.x!==96 || a.footY!==88)) throw Error('Whiff moved the foot origin at '+frame);
            if(a.inPress) input.push(frame);
            if(b.health<previous) hits.push({frame,damage:previous-b.health});
            if(detailed && distance===64) film.push(shot());
          }
        };
        window.result=()=>({firstActive,input,hits,transitions,candidate,still,film,geometry});
      };
    });
    async function press(character,face,distance,detailed=false) {
      await page.evaluate(args=>{begin(...args);advance(0);},[character,face,distance,detailed]);
      await page.keyboard.down('a'); await page.evaluate(()=>advance(1)); await page.keyboard.up('a');
      await page.evaluate(()=>advance(35));
      const data=await page.evaluate(()=>result());
      assert.deepEqual(data.input,[1]);
      assert.ok(data.firstActive && data.hits.length<=1);
      return data;
    }
    const report=[], silhouettes={};
    for (const character of ['cheolsan','danwoo','seolhwa']) {
      const folder=path.join(scratch, character);
      fs.mkdirSync(folder,{recursive:true});
      for (const face of character==='cheolsan' ? [1] : [1,-1]) {
        const sweep=[];
        if (character!=='cheolsan') {
          for(let d=14;d<=40;d++) {
            const {firstActive,hits}=await press(character,face,d);
            sweep.push({distance:d,firstActive,hits});
          }
        }
        const edge=sweep.filter(r=>r.hits.length).at(-1)?.distance ?? null;
        const examples=[];
        const distances=edge===null ? [64] : [...new Set([edge,edge+1,22,...(face===1?[64]:[])])];
        for(const d of distances) {
          const {firstActive,input,hits,transitions,candidate,still,film,geometry}=await press(character,face,d,true);
          assert.equal(candidate.attacker.face,face);
          assert.equal(Math.abs(candidate.attacker.x-candidate.target.x),d);
          assert.equal(candidate.frame, hits[0]?.frame ?? firstActive);
          if (d===64) {
            silhouettes[character]=geometry;
            assert.equal(film.length,48);
            assert.deepEqual(transitions.map(t=>t.frame), character==='cheolsan'?[-12,1,10,16,28]:[-12,1,7,13,22]);
          }
          if (version==='after' && edge!==null) {
            const hand = candidate.handEdge.filter(p=>p.x===p.otherX)
              .map(p=>[(p.x-96)*face,p.y-88]);
            const paintedOverlap = candidate.intersect.filter(p=>p.attackInk && p.targetInk).map(p=>[p.dx,p.dy]);
            const expectedHand = character==='danwoo'?[[8,-19]]:[[14,-24],[14,-23],[14,-22]];
            assert.deepEqual(hand,d===edge?expectedHand:[]);
            assert.deepEqual(paintedOverlap,character==='danwoo' && d===edge?[[8,-19]]:[]);
            if (character==='seolhwa' && d===edge) {
              assert.deepEqual(candidate.intersect.map(p=>[p.dx,p.dy,p.attackInk,p.targetInk]),
                [-24,-23,-22].map(y=>[13,y,true,false]));
            }
          }
          const name=(face===1?'right':'left')+'-'+d;
          fs.writeFileSync(path.join(folder,name+'.png'),Buffer.from(still,'base64'));
          film.forEach((img,i)=>fs.writeFileSync(path.join(folder,'film-'+String(i).padStart(2,'0')+'.png'),Buffer.from(img,'base64')));
          examples.push({distance:d,input,firstActive,hits,transitions,snapshot:candidate});
        }
        if (character!=='cheolsan') {
          const expected=character==='danwoo'?15:22, damage=character==='danwoo'?30:18;
          assert.equal(edge,expected);
          for(const r of sweep) {
            assert.equal(r.firstActive,7);
            assert.deepEqual(r.hits,r.distance<=expected ? [{frame:7,damage}] : []);
          }
        }
        report.push({character,face,edge,sweep,examples});
        console.log(character,face,edge,JSON.stringify(examples[0].hits));
      }
    }
    assert.deepEqual(errors,[]);
    const output=v=>path.join(__dirname,v+'.json');
    if(version==='after'){
      const baseline=JSON.parse(fs.readFileSync(output('before')));
      const mechanics = rows=>rows.map(({examples,...group})=>({...group, examples:examples.map(({snapshot,...r})=>{
        const {intersect,touching,handEdge,...state}=snapshot;
        return {...r,state,overlap:intersect.map(({x,y})=>[x,y])};
      })}));
      assert.deepEqual(mechanics(report),mechanics(baseline),'Combat changed from the measured baseline');
    }
    fs.writeFileSync(output(version),JSON.stringify(report,null,2)+'\n');
    fs.writeFileSync(path.join(__dirname,'geometry-'+version+'.json'),JSON.stringify(silhouettes)+'\n');
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
