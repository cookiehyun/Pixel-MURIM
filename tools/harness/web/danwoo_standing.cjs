// Against a built Vite preview: node danwoo_standing.cjs <comparison.png>
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    // Drive the production RAF loop and input queue, one fight frame per callback.
    await page.addInitScript(() => {
      let callback, now;
      window.requestAnimationFrame = fn => { callback = fn; return 1; };
      window.advance = count => {
        now ??= performance.now() + 1000;
        for (let i = 0; i < count; i++) callback(now += 1000 / 60);
      };
    });
    await page.goto((process.env.GAME_URL || 'http://localhost:4173') + '/?sb=http://127.0.0.1:9&sbkey=x');
    await page.waitForFunction(() => window.__pm, null, {polling: 50});
    await page.evaluate(() => {
      const {G, F, MODE_TRAINING, startMatch, setDummy, fighter, D} = window.__pm;
      Object.assign(G, {P1Char:'danwoo', P2Char:'cheolsan', StageIndex:1, GameMode:MODE_TRAINING, Multi:false, HumanIndex:0});
      startMatch(17); setDummy(fighter.DUMMY_IDLE); advance(140);
      window.sample = () => {
        const a = F[0], base = fighter.currentSprite(0);
        const id = a.facing < 0 ? D.SprLeft[base] ?? base : base;
        return {name:D.SprName[id], face:a.facing, height:D.SprH[id], frame:fighter.attackFrame(0),
          active:fighter.inActive(0), boxes:fighter.hitRects(0), x:Math.trunc(a.x+0.5), y:a.footY};
      };
      // Each tile contains the two fighters at native screen scale.
      const result = document.createElement('canvas');
      const tile = 279, height = 153;
      result.width = tile * 4; result.height = (height+28)*2;
      const ctx = result.getContext('2d');
      window.capture = (col,row,label) => {
        const s = sample(), id = D.SprName.indexOf(s.name), screen = document.querySelector('#screen');
        const rgba = screen.getContext('2d').getImageData(0,0,screen.width,screen.height).data;
        // Verify the drawn PNG, including its actual anchor and authored left view.
        let matched = 0, count = 0;
        for (let y = 0; y < D.SprH[id]; y++) for (let x = 0; x < D.SprW[id]; x++) {
          const color = D.SprPix[D.SprOff[id]+y*D.SprW[id]+x];
          if (color < 0) continue;
          const px = (s.x+x-D.SprAX[id])*3+1, py = (s.y+y-D.SprAY[id])*3+1;
          const k = (py*screen.width+px)*4;
          if ((rgba[k] | rgba[k+1]<<8 | rgba[k+2]<<16) === color) matched++;
          count++;
        }
        if (matched !== count) throw Error(s.name + ' screen pixel match ' + matched + '/' + count);
        for (const box of s.boxes) for (let y = box.y; y < box.y+box.h; y++) for (let x = box.x; x < box.x+box.w; x++) {
          const sx = x-s.x+D.SprAX[id], sy = y-s.y+D.SprAY[id];
          if (D.SprPix[D.SprOff[id]+sy*D.SprW[id]+sx] < 0) throw Error(s.name+' hitbox outside limb');
        }
        const left = Math.round((F[0].x+F[1].x)*1.5 - tile/2);
        const dest = row*(height+28);
        ctx.fillStyle = '#182132'; ctx.fillRect(col*tile,dest,tile,28);
        ctx.fillStyle = 'white'; ctx.font = 'bold 16px sans-serif';
        ctx.fillText(label,col*tile+9,dest+20);
        ctx.drawImage(screen,left,123,tile,height,col*tile,dest+28,tile,height);
      };
      window.comparison = () => result.toDataURL().split(',')[1];
    });
    const step = n => page.evaluate(n => advance(n), n);
    const inputs = [['a','lp',10,15],['s','hp',10,16],['z','lk',14,21],['x','hk',13,23]];
    for (const face of [1,-1]) {
      if (face < 0) {
        // Walk up, jump across the other fighter and let the facing logic turn 1P.
        await page.keyboard.down('ArrowRight'); await step(52);
        await page.keyboard.down('ArrowUp'); await step(1); await page.keyboard.up('ArrowUp');
        await step(75); await page.keyboard.up('ArrowRight'); await step(12);
        assert.equal(await page.evaluate(() => sample().face), -1, '1P crossed the opponent');
      }
      for (const [col,[key,move,first,reach]] of inputs.entries()) {
        await page.evaluate(face => {
          const [a,b] = __pm.F;
          a.x=96-face*24; b.x=96+face*24; advance(24);
        },face);
        await page.keyboard.down(key); await step(1); await page.keyboard.up(key);
        const trace = await page.evaluate(frames => {
          const poses = [sample()];
          for (let f=2; f<=frames; f++) { advance(1); poses.push(sample()); }
          return poses;
        }, first);
        const peak = trace.at(-1), cut = col < 2 ? 1 : 2;
        const name = n => 'danwoo.ground_'+move+'_'+n+(face < 0 ? '_L' : '');
        assert.equal(trace[0].name, name(0));
        assert.equal(peak.name, name(cut));
        assert.equal(peak.face,face);
        assert.equal(peak.frame,first);
        assert.ok(trace.slice(0,-1).every((s,i) => !s.active && s.frame === i+1));
        if (cut===2) assert.ok(trace.some(s => s.name===name(1)));
        assert.ok(peak.active);
        assert.equal(Math.max(...peak.boxes.map(box => face>0 ? box.x+box.w-1-peak.x : peak.x-box.x)),reach);
        await page.evaluate(([col,row,label]) => capture(col,row,label),
          [col, face>0?0:1, '1P '+(face>0?'→':'←')+'    '+key.toUpperCase()+'    '+first+'F']);
        console.log(peak.name, peak.frame+'F', 'height', peak.height, 'reach', reach);
        await step(move==='hk'?9:6);
        assert.equal(await page.evaluate(() => sample().name),name(cut+1));
        await step(35);
      }
    }
    // Check ground transitions and actual damage in the same production loop.
    for (const face of [1,-1]) {
      const results = await page.evaluate(face => {
        const {F,D,startMatch,setDummy,fighter} = __pm;
        const [a,b] = F;
        const key = (code,down) => dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{keyCode:code}));
        const reset = (distance=64) => {
          startMatch(17); setDummy(fighter.DUMMY_IDLE);
          a.x=96-face*distance/2; b.x=96+face*distance/2; advance(30);
        };
        const seen = new Set();
        const run = n => {
          for (let i=0;i<n;i++) { advance(1); const s=sample(); seen.add(s.name);
            if (a.onGround && a.footY!==88) throw Error('lost floor '+s.name);
          }
        };
        reset();
        const neutralHeight=sample().height;
        key(40,true); run(12); const crouchHeight=sample().height;
        key(40,false); run(15);
        const forward=face>0?39:37, back=face>0?37:39;
        for (const dir of [forward,back]) {
          reset(); key(dir,true); run(40); key(dir,false); run(30);
          key(dir,true); run(1); key(dir,false); run(2); key(dir,true); run(1); key(dir,false); run(22);
        }
        // A crossing while standing must present the front view, then the new stance.
        reset(); b.x=a.x-face*15; run(12);
        const hits = [];
        for (const [slot,code,dist] of [[0,65,18],[1,83,18],[2,90,18],[3,88,32]]) {
          reset(dist); const hp=b.health;
          key(code,true); advance(1); key(code,false);
          for (let i=0;i<20 && hp===b.health;i++) advance(1);
          const damage=hp-b.health, hitstun=b.stun;
          reset(dist); setDummy(fighter.DUMMY_GUARD);
          key(code,true); advance(1); key(code,false);
          for (let i=0;i<20 && a.contact!=='guard';i++) advance(1);
          hits.push([damage,hitstun,a.contact,b.stun]);
        }
        return {seen:[...seen],neutralHeight,crouchHeight,hits};
      },face);
      assert.equal(results.neutralHeight,40);
      assert.equal(results.crouchHeight,32);
      for (const [name,count] of [['squat',4],['walk',3],['retreat',4],['dash',3],['backdash',3]]) {
        for (let k=0;k<count;k++)
          assert.ok(results.seen.includes('danwoo.ground_'+name+'_'+k+(face<0?'_L':'')),name+' cut '+k);
      }
      for (const name of ['turn_mid','turn_end'])
        assert.ok(results.seen.includes('danwoo.'+name+(face>0?'_L':'')),name);
      assert.deepEqual(results.hits,[[30,6,'guard',4],[90,10,'guard',7],[40,7,'guard',5],[100,11,'guard',8]]);
    }
    assert.deepEqual(errors,[]);
    console.log('Both views: movement, floor, 40/32px, damage and stun checked; zero browser errors.');
    fs.writeFileSync(process.argv[2], Buffer.from(await page.evaluate(() => comparison()), 'base64'));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
