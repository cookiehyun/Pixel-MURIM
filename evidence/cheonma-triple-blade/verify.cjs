// Run each build with its own Vite dev server. Sample one real game tick per 60 Hz frame.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const version = process.argv[2];
assert.ok(['before', 'after'].includes(version), 'Specify before or after');
const output = process.env.OUTPUT_DIR || __dirname;
const shots = process.argv[3]; // optional folder for the comparison image
const cases = ['sheathed', 'drawn', 'sheathed-guard', 'drawn-guard', 'baekmujin'];
const finish = 'cheonmasw.sp_1';
const oldPose = 'cheonma.sp_1';

async function command(page, directions, onButton) {
  for (const [i, key] of directions.entries()) {
    await page.keyboard.down(key);
    if (i === directions.length - 1) {
      await page.keyboard.down('a');
      await onButton();
      await page.keyboard.up('a');
    } else {
      await page.evaluate(() => advance());
    }
    await page.keyboard.up(key);
  }
}

async function play(browser, name) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    // Observe the main-body argument at the draw call, before compositing extra effects.
    await page.route('**/src/fighter.ts*', async route => {
      const response = await route.fetch();
      const source = await response.text();
      const marker = 'R.drawSprite(cur, x, y, flip, tint,';
      assert.equal(source.split(marker).length, 2);
      await route.fulfill({ response, body: source.replace(marker,
        'if (i === 0) window.drawnBody = cur;\n  ' + marker) });
    });
    await page.goto((process.env.GAME_URL || 'http://127.0.0.1:4192') + '/?sb=http://127.0.0.1:9&sbkey=x');
    await page.waitForFunction(() => window.__pm, null, { polling: 50 });
    await page.evaluate(async name => {
      const gameUrl = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/game.ts').name;
      const { gameTick, stepMs } = await import(gameUrl);
      const { G, F, C, D, fighter, combat, render, startMatch, setDummy, MODE_TRAINING } = window.__pm;
      Object.assign(G, { GameMode: MODE_TRAINING, P1Char: name === 'baekmujin' ? name : 'cheonma', P2Char: 'danwoo', HumanIndex: 0 });
      startMatch(17);
      setDummy(name.endsWith('-guard') ? fighter.DUMMY_GUARD : fighter.DUMMY_IDLE);
      if (Math.abs(stepMs() - 1000 / 60) > 1e-6) throw Error('Expected a 60 Hz fight');
      window.advance = gameTick;
      for (let i = 0; i < 180; i++) gameTick();
      const [attacker, target] = F;
      let frame = 0;
      window.sample = () => {
        gameTick();
        window.drawnBody = undefined;
        render();
        const sprite = D.SprName[window.drawnBody];
        if (!sprite) throw Error('Body was not drawn');
        const phase = attacker.state === fighter.ST_IDLE ? 'idle' :
          fighter.inStartup(0) ? 'startup' : fighter.inActive(0) ? 'active' : 'recovery';
        // Copy all box coordinates now because the simulation mutates them on later frames.
        const boxes = bs => bs.map(({x,y,w,h}) => [x,y,w,h]);
        return { frame: ++frame, tick: attacker.stTick, sub: attacker.subframe, phase, sprite,
          armed: attacker.armed, kit: attacker.kit, hp: target.health, targetState: target.state,
          targetStun: target.stun, combo: combat.comboCount(0), hitStop: C.HitStop, freeze: C.SuperFreeze,
          feet: [attacker.x, attacker.footY, target.x, target.footY],
          strike: boxes([...fighter.hitRects(0), ...attacker.specialBoxes]),
          attackerHurt: boxes(fighter.hurtRects(0)), targetHurt: boxes(fighter.hurtRects(1)) };
      };
      window.crop = () => {
        const cut = document.createElement('canvas');
        cut.width = 168; cut.height = 150;
        const x = Math.round(attacker.x) * 3 - 75, y = Math.round(attacker.footY) * 3 - 137;
        cut.getContext('2d').drawImage(document.querySelector('#screen'), x, y, cut.width, cut.height, 0, 0, cut.width, cut.height);
        return cut.toDataURL().split(',')[1];
      };
    }, name);

    const drawn = name.startsWith('drawn');
    if (drawn) {
      await command(page, ['ArrowRight', 'ArrowDown', 'ArrowLeft'], () => page.evaluate(() => advance()));
      await page.evaluate(() => { for (let i = 0; i < 90; i++) advance(); });
    }
    const initialHp = await page.evaluate(drawn => {
      const { F: [a,b], fighter } = window.__pm;
      if (a.armed !== drawn || a.state !== fighter.ST_IDLE) throw Error('Unexpected starting stance');
      a.x = 66; b.x = 90; a.meter = 1000; a.naegong = 1000;
      return b.health;
    }, drawn);
    let first;
    await command(page, ['ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowRight'],
      async () => { first = await page.evaluate(() => sample()); });
    assert.equal(first.phase, 'startup', name + ': 2626P was not accepted');
    assert.equal(await page.evaluate(() => {
      const { F: [a], fighter, D } = window.__pm;
      return a.mv === a.moves[fighter.MV_SUPER] && D.MvCmd[a.mv] === '2626P';
    }), true);
    const { rows, images } = await page.evaluate(({ first, wantShots }) => {
      const rows = [first], images = {};
      while (rows.length < 400) {
        const row = sample();
        rows.push(row);
        const atTick = [48, 49, 50, 55].includes(row.tick) && row.sub === 0;
        if (wantShots && (atTick || row.phase === 'idle')) images[row.phase === 'idle' ? 'idle' : row.tick] = crop();
        if (row.phase === 'idle') break;
      }
      return { rows, images };
    }, { first, wantShots: !!shots && ['sheathed','drawn'].includes(name) });
    assert.deepEqual(errors, []);
    assert.equal(rows.at(-1).phase, 'idle', name + ': recovery did not finish');
    if (name !== 'baekmujin') {
      const idle = rows.at(-1);
      assert.equal(idle.sprite, 'cheonmasw.idle_0');
      assert.ok(idle.armed);
      assert.equal(rows.at(-2).tick, 55);
      assert.ok(rows.filter(r => r.phase === 'recovery').every(r => r.sprite === finish && r.armed));
      for (const tick of [48,49,50]) {
        const window = rows.filter(r => r.tick === tick);
        assert.deepEqual(window.map(r => r.sub), [0,1,2]);
        const expected = tick === 49 && !drawn && version === 'before' ? oldPose : finish;
        assert.ok(window.every(r => r.armed && r.sprite === expected), name + ' tick ' + tick);
      }
      const clean = name === 'sheathed' || name === 'drawn';
      const damage = rows.flatMap((r,i) => {
        const loss = (i ? rows[i-1].hp : initialHp) - r.hp;
        return loss > 0 ? [loss] : [];
      });
      if (clean) assert.deepEqual(damage, [60,60,100,120]);
      else assert.deepEqual(damage, [15,15,55]);
      console.log(name, 'damage', damage.join('+'), 'idle', idle.frame + 'F');
    }
    for (const [tick, png] of Object.entries(images)) {
      fs.writeFileSync(path.join(shots, [version, name, tick].join('-') + '.png'), Buffer.from(png, 'base64'));
    }
    return rows.map(row => ({ scenario: name, ...row }));
  } finally { await page.close(); }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
  try {
    const rows = [];
    for (const name of cases) rows.push(...await play(browser, name));
    const fields = Object.keys(rows[0]);
    const encode = row => fields.map(f => typeof row[f] === 'string' ? row[f] : JSON.stringify(row[f])).join('\t');
    const lines = [fields.join('\t'), ...rows.map(encode)];
    if (version === 'after') {
      const before = fs.readFileSync(path.join(output, 'before.tsv'), 'utf8').trimEnd().split('\n');
      assert.equal(lines.length, before.length);
      let changes = 0;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i] === before[i]) continue;
        const r = rows[i-1];
        assert.ok(r.scenario.startsWith('sheathed') && r.tick === 49, 'Unexpected difference at row ' + i);
        assert.equal(encode({ ...r, sprite: oldPose }), before[i], 'Gameplay changed at row ' + i);
        changes++;
      }
      assert.equal(changes, 6, '3 changed frames for each sheathed case');
      console.log(rows.length, 'frames compared, only', changes, 'body sprite IDs changed');
    }
    fs.writeFileSync(path.join(output, version + '.tsv'), lines.join('\n') + '\n');
  } finally { await browser.close(); }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
