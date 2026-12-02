// Against a built Vite preview: node danwoo_crouch_jab.cjs <comparison.png> [--with-c2]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => {
      let callback, now;
      window.requestAnimationFrame = fn => { callback = fn; return 1; };
      window.advance = n => {
        now ??= performance.now() + 1000;
        for (let k = 0; k < n; k++) callback(now += 1000 / 60);
      };
    });
    await page.goto((process.env.GAME_URL || 'http://localhost:4173') + '/?sb=http://127.0.0.1:9&sbkey=x');
    await page.waitForFunction(() => window.__pm, null, {polling:50});
    const withC2 = process.argv.includes('--with-c2');
    await page.evaluate(withC2 => {
      const { G, F, D, fighter, MODE_TRAINING, startMatch, setDummy } = __pm;
      Object.assign(G, {GameMode:MODE_TRAINING, P1Char:'danwoo', P2Char:'danwoo', StageIndex:1, Multi:false, HumanIndex:0});
      startMatch(17); advance(140);
      window.reset = ([face, distance, dummy]) => {
        startMatch(17); setDummy(fighter[dummy]);
        F[0].x = 96 - face * distance / 2; F[1].x = 96 + face * distance / 2;
        advance(30);
      };
      const screen = document.querySelector('#screen');
      const sheet = document.createElement('canvas');
      const tile = 195, height = 132, header = 32;
      sheet.width = (withC2 ? 4 : 3) * tile; sheet.height = (withC2 ? 4 : 2) * (height + header);
      const ctx = sheet.getContext('2d');
      window.sheetPNG = () => sheet.toDataURL().split(',')[1];
      window.sample = (col = -1) => {
        const [a,b] = F, base = fighter.currentSprite(0);
        const id = a.facing < 0 ? D.SprLeft[base] ?? base : base;
        const box = fighter.hitRects(0)[0], frame = fighter.attackFrame(0);
        const x = Math.round(a.x), y = a.footY;
        if (col >= 0) {
          const straight = a.mv === a.moves[fighter.MV_CHP];
          const row = (a.facing > 0 ? 0 : 1) * (withC2 ? 2 : 1) + Number(straight);
          const offset = row * (height + header);
          const label = ['Guard','Extension','Recovery','Crouch hit'][col];
          ctx.fillStyle = '#182132'; ctx.fillRect(col*tile,offset,tile,header);
          ctx.fillStyle = 'white'; ctx.font = 'bold 15px sans-serif';
          ctx.fillText((straight?'C2':'C1')+' '+(a.facing>0?'→':'←')+'   '+label+'   '+frame+'F',col*tile+8,offset+22);
          const center = col === 3 ? (a.x+b.x)/2 : x;
          ctx.drawImage(screen,Math.round(center*3)-96,144,tile,height,col*tile,offset+header,tile,height);
          if (col === 1) {
            const rgba = screen.getContext('2d').getImageData(0,0,screen.width,screen.height).data;
            for (let wy=box.y; wy<box.y+box.h; wy++) for (let wx=box.x; wx<box.x+box.w; wx++) {
              const sx=wx-x+D.SprAX[id], sy=wy-y+D.SprAY[id];
              const pix=D.SprPix[D.SprOff[id]+sy*D.SprW[id]+sx];
              const k=((wy*3+1)*screen.width+wx*3+1)*4;
              if (pix<0 || pix!==(rgba[k] | rgba[k+1]<<8 | rgba[k+2]<<16)) throw Error('Hitbox misses drawn fist');
            }
            const beyond = a.facing>0 ? box.x+box.w : box.x-1;
            for (let wy=box.y; wy<box.y+box.h; wy++) {
              const sx=beyond-x+D.SprAX[id], sy=wy-y+D.SprAY[id];
              if (sx>=0 && sx<D.SprW[id] && D.SprPix[D.SprOff[id]+sy*D.SprW[id]+sx]>=0) throw Error('Hitbox stops short of fist');
            }
          }
        }
        return {name:D.SprName[id], height:D.SprH[id], anchorY:D.SprAY[id], y, face:a.facing, frame,
          reach:box && (a.facing>0 ? box.x+box.w-1-x : x-box.x),
          contact:a.contact, hp:b.health, stun:b.stun, crouch:b.crouch, grounded:b.onGround};
      };
    }, withC2);
    const step = n => page.evaluate(n => advance(n),n);
    async function crouch(face, distance, dummy) {
      await page.evaluate(args => reset(args), [face,distance,dummy]);
      await page.keyboard.down('ArrowDown'); await step(12);
    }
    async function tap(key) {
      await page.keyboard.down(key); await step(1); await page.keyboard.up(key);
    }
    const moves = [
      {slot:'clp',key:'a',first:10,recovery:16,done:25,reach:16,damage:25,stun:6,block:4},
    ];
    if (withC2) moves.push({slot:'chp',key:'s',first:11,recovery:20,done:44,reach:18,damage:80,stun:10,block:7});
    for (const face of [1,-1]) for (const move of moves) {
      const {slot,key,first,recovery,done,reach,damage,stun,block} = move;
      const suffix = face>0 ? '' : '_L';
      await crouch(face,80,'DUMMY_IDLE');
      await tap(key);
      const trace = await page.evaluate(({first,recovery,done}) => {
        const poses = [];
        for (let f=1; f<=done+2; f++) {
          if (f>1) advance(1);
          poses.push(sample([1,first,recovery].indexOf(f)));
        }
        return poses;
      },move);
      for (const [i,s] of trace.entries()) {
        const f = i+1;
        const cut = f<first ? 0 : f<recovery ? 1 : 2;
        const pose = f<done ? slot+'_'+cut : 'squat_1';
        assert.equal(s.name,'danwoo.ground_'+pose+suffix, f+'F');
        assert.deepEqual([s.face,s.y,s.anchorY,s.height],[face,88,31,32]);
        assert.equal(s.reach,cut===1 ? reach : undefined);
      }
      await page.keyboard.up('ArrowDown'); await step(15);
      for (const dummy of ['DUMMY_IDLE','DUMMY_GUARD','DUMMY_CGUARD']) {
        await crouch(face,18,dummy);
        const hp = await page.evaluate(() => sample().hp);
        await tap(key); await step(first-2);
        assert.equal((await page.evaluate(() => sample())).hp,hp);
        await step(1);
        const s = await page.evaluate(() => sample());
        const hit = dummy === 'DUMMY_IDLE';
        assert.deepEqual([s.frame,s.contact,hp-s.hp,s.stun,s.crouch],
          [first,hit?'hit':'guard',hit?damage:0,hit?stun:block,dummy==='DUMMY_CGUARD']);
        console.log(slot,face,dummy,s.frame+'F',s.contact,'damage',hp-s.hp,'stun',s.stun);
        await page.keyboard.up('ArrowDown'); await step(54);
      }
      if (withC2) {
        // Switch control after the punch starts. The defender now holds only Down.
        const lastHit = reach+7; // The crouching mirror's lead arm projects 7px.
        for (const distance of [22,lastHit,lastHit+1]) {
          await crouch(face,distance,'DUMMY_CGUARD');
          const hp = await page.evaluate(() => sample().hp);
          await tap(key);
          await page.evaluate(() => __pm.fighter.setControl(1));
          await step(first-2);
          assert.ok(await page.evaluate(() => __pm.F[1].state===__pm.fighter.ST_CROUCH && __pm.F[1].inDir===2));
          await step(1);
          if (distance <= lastHit) {
            const s = await page.evaluate(col => sample(col),distance===22 ? 3 : -1);
            assert.deepEqual([s.frame,s.contact,hp-s.hp,s.stun,s.crouch,s.grounded],[first,'hit',damage,stun,true,true]);
          } else {
            await step(recovery-first);
            const s = await page.evaluate(() => sample());
            assert.deepEqual([s.contact,s.hp,s.crouch],['whiff',hp,true]);
          }
          await page.keyboard.up('ArrowDown'); await step(60);
        }
        console.log(slot,face,'vs crouch:',lastHit+'px hit,',(lastHit+1)+'px whiff');
        if (slot==='chp') {
          await crouch(face,18,'DUMMY_CGUARD');
          await tap(key); await page.evaluate(() => __pm.fighter.setControl(1));
          await step(5); await tap('s'); await step(first-7);
          const s = await page.evaluate(() => sample());
          assert.deepEqual([s.frame,s.contact,s.hp,s.stun,s.grounded],[11,'counter',900,14,true]);
          await page.keyboard.up('ArrowDown'); await step(60);
        }
      }
      // Releasing Down during recovery should rise through the approved intermediate pose.
      await crouch(face,80,'DUMMY_IDLE'); await tap(key); await step(recovery-1);
      await page.keyboard.up('ArrowDown'); await step(done-recovery);
      assert.equal((await page.evaluate(() => sample())).name,'danwoo.ground_squat_2'+suffix);
      await step(12);
      assert.equal((await page.evaluate(() => sample())).name,'danwoo.stance'+suffix);
    }
    assert.deepEqual(errors,[]);
    fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(() => sheetPNG()),'base64'));
    console.log('Checked both facings, the 32px crouch, floor 88 and the hitbox against the rendered fist. Zero browser errors.');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode=1; });
