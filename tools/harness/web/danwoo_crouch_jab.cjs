// Against a built Vite preview: node danwoo_crouch_jab.cjs <comparison.png>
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
    await page.evaluate(() => {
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
      sheet.width = 3 * tile; sheet.height = 2 * (height + header);
      const ctx = sheet.getContext('2d');
      window.sheetPNG = () => sheet.toDataURL().split(',')[1];
      window.sample = (capture = false) => {
        const [a,b] = F, base = fighter.currentSprite(0);
        const id = a.facing < 0 ? D.SprLeft[base] ?? base : base;
        const box = fighter.hitRects(0)[0], frame = fighter.attackFrame(0);
        const x = Math.round(a.x), y = a.footY;
        if (capture) {
          const col = [1,10,16].indexOf(frame), row = a.facing > 0 ? 0 : 1;
          const offset = row * (height + header);
          ctx.fillStyle = '#182132'; ctx.fillRect(col*tile,offset,tile,header);
          ctx.fillStyle = 'white'; ctx.font = 'bold 15px sans-serif';
          ctx.fillText('1P ' + (row ? '←' : '→') + '   ' + ['Guard','Extension','Recovery'][col] + '   ' + frame + 'F', col*tile+8,offset+22);
          ctx.drawImage(screen,x*3-96,144,tile,height,col*tile,offset+header,tile,height);
          if (box) {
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
          contact:a.contact, hp:b.health, stun:b.stun, crouch:b.crouch};
      };
    });
    const step = n => page.evaluate(n => advance(n),n);
    async function crouch(face, distance, dummy) {
      await page.evaluate(args => reset(args), [face,distance,dummy]);
      await page.keyboard.down('ArrowDown'); await step(12);
    }
    async function jab() {
      await page.keyboard.down('a'); await step(1); await page.keyboard.up('a');
    }
    for (const face of [1,-1]) {
      const suffix = face>0 ? '' : '_L';
      await crouch(face,80,'DUMMY_IDLE');
      await jab();
      const trace = await page.evaluate(() => {
        const poses = [];
        for (let f=1; f<=27; f++) {
          if (f>1) advance(1);
          poses.push(sample([1,10,16].includes(f)));
        }
        return poses;
      });
      for (const [i,s] of trace.entries()) {
        const f = i+1;
        const pose = f<10?'clp_0':f<16?'clp_1':f<25?'clp_2':'squat_1';
        assert.equal(s.name,'danwoo.ground_'+pose+suffix, f+'F');
        assert.deepEqual([s.face,s.y,s.anchorY,s.height],[face,88,31,32]);
        assert.equal(s.reach,f>=10 && f<=15 ? 16 : undefined);
      }
      await page.keyboard.up('ArrowDown'); await step(15);
      for (const dummy of ['DUMMY_IDLE','DUMMY_GUARD','DUMMY_CGUARD']) {
        await crouch(face,18,dummy);
        const hp = await page.evaluate(() => sample().hp);
        await jab(); await step(8);
        assert.equal((await page.evaluate(() => sample())).hp,hp);
        await step(1);
        const s = await page.evaluate(() => sample());
        const hit = dummy === 'DUMMY_IDLE';
        assert.deepEqual([s.frame,s.contact,hp-s.hp,s.stun,s.crouch],
          [10,hit?'hit':'guard',hit?25:0,hit?6:4,dummy==='DUMMY_CGUARD']);
        console.log(face,dummy,s.frame+'F',s.contact,'damage',hp-s.hp,'stun',s.stun);
        await page.keyboard.up('ArrowDown'); await step(54);
      }
      // Releasing Down during recovery should visibly rise through the approved intermediate pose.
      await crouch(face,80,'DUMMY_IDLE'); await jab(); await step(15);
      await page.keyboard.up('ArrowDown'); await step(9);
      assert.equal((await page.evaluate(() => sample())).name,'danwoo.ground_squat_2'+suffix);
      await step(12);
      assert.equal((await page.evaluate(() => sample())).name,'danwoo.stance'+suffix);
    }
    assert.deepEqual(errors,[]);
    fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(() => sheetPNG()),'base64'));
    console.log('Both facings: 32px, floor 88, first active 10F, fist and box end at 16px. Zero browser errors.');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode=1; });
