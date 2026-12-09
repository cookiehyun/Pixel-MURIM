// Two browsers play a room match through server/ (--ws-port 47921) and a vite dev server on 5173; checks no SYNC ERROR at 60 Hz.
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const URL = 'http://localhost:5173/?server=ws://127.0.0.1:47921/&sb=http://mock.sb&sbkey=x';
  async function mk(name, token) {
    const ctx = await b.newContext();
    const page = await ctx.newPage();
    page.errs = [];
    page.on('pageerror', e => page.errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error') page.errs.push(m.text()); });
    await page.route('http://mock.sb/**', r => r.fulfill({status:200, contentType:'application/json', body: JSON.stringify([{name, server_token: token, save:{}}])}));
    await page.addInitScript(() => {
      localStorage.setItem('pixelmurim.session', JSON.stringify({access:'a', refresh:'r', expires: Date.now()+1e9, uid:'u'}));
      window.__msgs = [];
      const W = window.WebSocket;
      window.WebSocket = class extends W { constructor(...a){ super(...a); this.addEventListener('message', e => window.__msgs.push(String(e.data))); } };
    });
    await page.goto(URL);
    await page.waitForFunction(() => window.__pm, null, {polling: 100});
    await sleep(1500);
    return page;
  }
  const host = await mk('HOSTA', 'hostTokenAbcdef0123456789');
  const guest = await mk('GUESTB', 'guestTokenAbcdef0123456789');
  await host.evaluate(() => import('/src/online.ts').then(m => m.beginRoomCreate()));
  let code;
  for (let k = 0; k < 50 && !code; k++) { await sleep(200); code = await host.evaluate(() => (window.__msgs.find(m => m.startsWith('ROOMCODE')) || '').split(' ')[1]); }
  console.log('room', code);
  await guest.evaluate(c => import('/src/online.ts').then(m => m.beginRoomJoin(c)), code);
  await sleep(2500);
  const tap = async (p, key) => { await p.keyboard.down(key); await sleep(120); await p.keyboard.up(key); await sleep(150); };
  for (const p of [host, guest]) { await tap(p, 'a'); await tap(p, 'ArrowRight'); await tap(p, 'a'); }
  await sleep(1500);
  await tap(host, 'a');
  await sleep(2500);
  const st = p => p.evaluate(async () => { const L = await import('/src/lockstep.ts'); const g = await import('/src/game.ts'); const M = await import('/src/match.ts'); const {F} = window.__pm; return {hp:[F[0].health,F[1].health], phase: M.phase(), pt: M.phaseTicks(), wins:[M.wins(0),M.wins(1)], active: L.active(), frame: L.frame(), desync: L.desyncFrame(), fast: g.fastFight(), state: g.G.GameState, chars: [g.G.P1Char, g.G.P2Char]}; });
  console.log('start', await st(host), await st(guest));
  const keys = ['a','s','z','x','ArrowLeft','ArrowRight','ArrowDown','ArrowUp'];
  const t0 = Date.now();
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  while (Date.now() - t0 < 40000) {
    for (const p of [host, guest]) {
      const fwd = p === host ? 'ArrowRight' : 'ArrowLeft';
      const pool = ['a','s','a','s','z','x',fwd,fwd,fwd,'ArrowDown'];
      const k = pool[Math.floor(rnd() * pool.length)];
      p.keyboard.down(k).then(() => sleep(30 + rnd() * 200)).then(() => p.keyboard.up(k));
    }
    await sleep(40 + rnd() * 120);
  }
  await sleep(1000);
  const a = await st(host), g = await st(guest);
  console.log('end', a, g);
  const fails = await Promise.all([host, guest].map(p => p.evaluate(() => window.__msgs.filter(m => /ERROR|SYNC/.test(m)))));
  console.log('server errors', fails, 'page errors', host.errs, guest.errs);
  await host.screenshot({path: '/tmp/ol/host.png'});
  await b.close();
})();
