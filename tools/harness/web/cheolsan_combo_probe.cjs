// Probe Cheolsan (King) juggles: run input timelines in training vs an idle Danwoo and print every hit.
// Usage: node danwoo_combo_probe.cjs '<json timelines>'  (run against vite preview)
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const arg = process.argv[2] || path.join(__dirname, 'cheolsan_combos.json');
const spec = JSON.parse(fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : arg);
delete spec._doc;
const expected = {}, timelines = {};
const counters = new Set();
for (const [k, v] of Object.entries(spec)) { timelines[k] = Array.isArray(v) || !v.seq ? v : v.seq; if (v.hits) expected[k] = v.hits; if (v.counter) counters.add(k); }
(async () => {
  const b = await chromium.launch({executablePath: process.env.CHROME_PATH});
  const page = await b.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { let draw, time; window.requestAnimationFrame = cb => { draw = cb; return 1; };
    window.advance = n => { time ??= performance.now() + 1000; for (let i = 0; i < n; i++) draw(time += 1000/60); }; });
  await page.goto((process.env.GAME_URL || 'http://localhost:4173') + '/?sb=http://127.0.0.1:9&sbkey=x');
  await page.waitForFunction(() => window.__pm, null, {polling: 50});
  await page.evaluate(() => { const {G, MODE_TRAINING, startMatch} = __pm;
    Object.assign(G, {GameMode: MODE_TRAINING, P1Char: 'cheolsan', P2Char: 'danwoo', HumanIndex: 0, Multi: false, WatchMode: false});
    startMatch(17); advance(140); });
  const out = {};
  for (let [label, tl] of Object.entries(timelines)) {
    await page.evaluate(() => { const {F, fighter, startMatch, setDummy} = __pm; startMatch(17); setDummy(fighter.DUMMY_IDLE);
      F[0].x = 96; F[1].x = 96 + 16; advance(32); window.__chDone = false; });
    const counter = counters.has(label);
    const held = new Set(); const hits = []; const trace = []; let last = await page.evaluate(() => __pm.F[1].health);
    // A sequence ["keys@delay", ...]: each step waits until Danwoo can act again (idle), then delay frames,
    // then taps keys (joined by +). A step starting with "," is a string follow-up: pressed delay frames after the previous tap.
    if (Array.isArray(tl)) {
      const seq = tl; const timeline = {}; let f = 1, si = 0, freeSince = -1, lastTap = 0;
      const tap = (fr, keys) => { for (const spec of keys) { const [k, n] = spec.split('#'); (timeline[fr] ??= []).push(k); (timeline[fr + (+n || 1)] ??= []).push('-' + k); } };
      tl = { dyn: true, seq, timeline, tap };
    }
    const end = tl.dyn ? 400 : Math.max(...Object.keys(tl).map(Number)) + 90;
    let si = 0, lastTap = 0, freeFor = 0;
    for (let f = 1; f <= end; f++) {
      if (tl.dyn && si < tl.seq.length) {
        const st = await page.evaluate(() => __pm.F[0].state);
        freeFor = st === 0 || st === 1 ? freeFor + 1 : 0;
        let [keys, delay] = tl.seq[si].split('@'); delay = +(delay || 0);
        const follow = keys.startsWith(',');
        if (follow ? f >= lastTap + delay : (si === 0 || freeFor >= 1 + delay)) {
          tl.tap(f, (follow ? keys.slice(1) : keys).split('+')); lastTap = f; si++; freeFor = 0;
        }
      }
      for (const k of ((tl.dyn ? tl.timeline : tl)[f] || [])) {
        if (k.startsWith('-')) { await page.keyboard.up(k.slice(1)); held.delete(k.slice(1)); }
        else { await page.keyboard.down(k); held.add(k); }
      }
      const r = await page.evaluate((counter) => { const hp0 = __pm.F[1].health;
        // "counter": hold the defender in the startup of Cheolsan's 4 until the first hit lands (Tekken counter hit).
        if (counter && !window.__chDone) { const {F, fighter, moveId} = __pm; fighter.setState(1, fighter.ST_ATTACK); Object.assign(F[1], {mv: moveId('danwoo.hk'), stTick: 0, subframe: 0, hasHit: false, crouch: false}); }
        advance(1); if (__pm.F[1].health < hp0) window.__chDone = true; const {F, D} = __pm; const [a, d] = F;
        return {hp: d.health, mv: (window.__names ??= Object.fromEntries(['lp','hp','lk','hk','lp2','lp3','hp2','lk2','lk3','ws1','ws3','ws4','ws12','df1','df12','df2','df21','f4','uf4','b3','clp','chp','clk','chk'].map(n => [__pm.moveId('cheolsan.' + n), n])))[a.mv] ?? a.mv, st: a.state, h: Math.round(88 - d.footY), dx: Math.round(d.x - a.x), dph: d.downPhase, jh: d.juggleHits}; }, counter);
      if (process.env.TRACE && f % 4 === 0 && hits.length) trace.push(`${f}:${r.mv}/${r.st} h${r.h} dx${r.dx} p${r.dph}`);
      if (r.hp < last) hits.push(`${f}:${r.mv}(-${last - r.hp}) h${r.h} dx${r.dx} ph${r.dph}`);
      last = r.hp;
    }
    for (const k of held) await page.keyboard.up(k);
    const total = await page.evaluate(() => __pm.F[1].maxHealth - __pm.F[1].health);
    out[label] = {hits, total};
    console.log(label, '| total', total, '|', hits.join(' , '));
    if (trace.length) console.log('  trace', trace.join(' '));
  }
  if (errors.length) console.log('ERR', errors);
  for (const [k, n] of Object.entries(expected)) assert.equal(out[k].hits.length, n, k + ' hit count');
  assert.deepEqual(errors, []);
  if (Object.keys(expected).length) console.log('combo routes passed');
  await b.close();
})();
