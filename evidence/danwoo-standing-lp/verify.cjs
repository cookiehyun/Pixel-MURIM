// Start Vite in web/. The second argument is a scratch folder for lossless game frames.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const version = process.argv[2];
assert.ok(['before', 'after'].includes(version));
const framesDir = path.join(process.argv[3], version);
fs.mkdirSync(framesDir, { recursive: true });
function png(file, base64) {
  fs.writeFileSync(path.join(framesDir, file), Buffer.from(base64, 'base64'));
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    await page.route('**/src/game.ts*', async route => {
      const res = await route.fetch(), src = await res.text(), marker = 'Combat.resolve(steps);';
      assert.equal(src.split(marker).length, 2);
      await route.fulfill({ response: res, body: src.replace(marker, 'window.observeLP?.(); ' + marker) });
    });
    await page.goto((process.env.GAME_URL || 'http://127.0.0.1:4194') + '/?sb=http://127.0.0.1:9&sbkey=x');
    await page.waitForFunction(() => window.__pm, null, { polling: 50 });
    await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/game.ts').name;
      const { gameTick, stepMs } = await import(url);
      const { D, F, G, fighter, startMatch, render, setDummy, MODE_TRAINING } = window.__pm;
      const [a, b] = F;
      let frame, input, frames, health, take, film, firstActive, art, still, hits;
      const canvas = document.querySelector('#screen');
      const shot = () => canvas.toDataURL().split(',')[1];
      window.begin = (face, distance, record) => {
        window.observeLP = null;
        Object.assign(G, { GameMode: MODE_TRAINING, P1Char: 'danwoo', P2Char: 'danwoo', HumanIndex: 0 });
        startMatch(17);
        setDummy(fighter.DUMMY_IDLE);
        for (let i = 0; i < 180; i++) gameTick();
        if (Math.abs(stepMs() - 1000/60) > 1e-6) throw Error('Expected 60 Hz');
        a.x = 96; b.x = a.x + face * distance; a.facing = face; b.facing = -face;
        frame = -13; input = []; frames = []; film = []; hits = []; health = b.health;
        firstActive = null; art = null; still = null; take = record;
        window.observeLP = () => {
          const id = fighter.currentSprite(0), pose = D.SprName[id];
          frames.push({ frame, pose });
          if (firstActive || !fighter.inActive(0)) return;
          const body = i => ({ x: F[i].x, y: F[i].footY, face: F[i].facing, pose: D.SprName[fighter.currentSprite(i)],
            hurt: fighter.hurtRects(i), attack: fighter.hitRects(i) });
          const attacker = body(0), defender = body(1);
          const painted = (i, x, y) => {
            const id = fighter.currentSprite(i), f = F[i];
            const u = D.SprAX[id] + (x - f.x) * f.facing, v = D.SprAY[id] + y - f.footY;
            return u >= 0 && u < D.SprW[id] && v >= 0 && v < D.SprH[id] &&
              D.SprPix[D.SprOff[id] + v*D.SprW[id] + u] >= 0;
          };
          const contactPixels = [];
          for (const strike of attacker.attack) for (const hurt of defender.hurt) {
            const overlap = fighter.intersection(strike, hurt);
            if (!overlap) continue;
            for (let y = overlap.y; y < overlap.y + overlap.h; y++) {
              for (let x = overlap.x; x < overlap.x + overlap.w; x++) {
                contactPixels.push({ dx: (x-a.x)*a.facing, dy: y-a.footY, punch: painted(0,x,y), target: painted(1,x,y) });
              }
            }
          }
          firstActive = { frame, attacker, defender, contactPixels };
          const w = D.SprW[id], h = D.SprH[id];
          art = { w, h, ax: D.SprAX[id], ay: D.SprAY[id], pixels: D.SprPix.slice(D.SprOff[id], D.SprOff[id] + w*h) };
          // Capture both bodies as the collision system sees them, before applying damage.
          render(); still = shot();
        };
      };
      window.advance = end => {
        while (frame < end) {
          frame++;
          gameTick();
          if (a.inPress) input.push(frame);
          if (b.health < health) hits.push({ frame, damage: health - b.health });
          health = b.health;
          if (take) { render(); film.push(shot()); }
        }
      };
      window.result = () => ({ firstActive, art: { ...art, pixels: Array.from(art.pixels) }, hits, input, frames, film, still });
    });
    const cases = [], checks = [];
    for (const face of [1,-1]) {
      for (const distance of [15,16,22, ...(face === 1 ? [64] : [])]) {
        const record = distance === 64;
        await page.evaluate(args => { begin(...args); advance(0); }, [face, distance, record]);
        await page.keyboard.down('a');
        await page.evaluate(() => advance(1));
        await page.keyboard.up('a');
        await page.evaluate(() => advance(35));
        const { firstActive, art, hits, input, frames, film, still } = await page.evaluate(() => result());
        assert.deepEqual(input, [1]);
        assert.equal(firstActive.frame, 7);
        assert.equal(firstActive.attacker.pose, 'danwoo.lp_1');
        assert.equal(firstActive.attacker.face, face);
        assert.equal(Math.abs(firstActive.attacker.x - firstActive.defender.x), distance);
        assert.deepEqual(hits, distance === 15 ? [{frame: 7, damage: 30}] : []);
        const touch = firstActive.contactPixels.filter(p => p.punch && p.target).map(p => [p.dx,p.dy]);
        assert.deepEqual(touch, distance === 15 && version === 'after' ? [[8,-19]] : []);
        const { frame, attacker, defender } = firstActive;
        checks.push({ face, distance, frame, attacker, defender, hits, input });
        const name = (face === 1 ? 'right-' : 'left-') + distance;
        png(name + '.png', still);
        if (record) {
          film.forEach((img,i) => png('film-' + String(i).padStart(2,'0') + '.png', img));
          fs.writeFileSync(path.join(framesDir,'active-art.json'), JSON.stringify(art));
        }
        cases.push({ face, distance, input, hits, firstActive: firstActive,
          transitions: frames.filter((s,i) => i===0 || s.pose!==frames[i-1].pose) });
      }
    }
    assert.deepEqual(errors, []);
    const file = v => path.join(__dirname, v + '.json');
    if (version === 'after') {
      const old = JSON.parse(fs.readFileSync(file('before')));
      const mechanics = rows => rows.map(({firstActive: {contactPixels, ...active}, ...trial}) => ({...trial, active}));
      assert.deepEqual(mechanics(cases), mechanics(old), 'Timing, boxes, state transitions or contacts changed');
    }
    fs.writeFileSync(file(version), JSON.stringify(cases, null, 2) + '\n');
    console.log(checks.map(r => [r.face, r.distance, r.frame, r.hits[0]?.damage ?? 0]));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode=1; });
