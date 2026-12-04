// Run from any directory: node tools/harness/web/danwoo-trace/run.cjs report.json [baseline.json]
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { gzipSync, gunzipSync } = require('node:zlib');
const web = path.resolve(__dirname, '../../../../web');
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function main() {
  const { createServer } = await import(
    pathToFileURL(path.join(web, 'node_modules/vite/dist/node/index.js'))
  );
  // Instrument the actual renderer and the successful PNG installation in this test server only.
  const plugin = {
    name: 'danwoo-render-trace',
    enforce: 'pre',
    transform(source, id) {
      if (id.endsWith('/src/data.ts')) {
        const needle = 'D.SprOff[id] = D.SprPix.length;\n    const cut';
        assert.ok(source.includes(needle), 'PNG installation hook moved');
        return source.replace(needle, 'window.__artSources.set(id,p[1]);\n    ' + needle);
      }
      if (id.endsWith('/src/online.ts')) {
        // Replay the accepted START and peer packets offline through the real OS_FIGHT screen.
        return (
          source +
          '\nexport function traceStart(host) { reset(); mHost=host; startFight(0,2,0,1,0,2); }' +
          '\nexport function traceReceive(packet) { inbox.push(packet); }'
        );
      }
      if (id.endsWith('/src/renderer.ts')) {
        const needle = '({id, flip} = spriteView(id, flip));';
        assert.equal(source.split(needle).length, 3, 'drawSprite and drawSpriteScaled');
        return source.replaceAll(
          needle,
          needle + '\n  window.__recordDraw?.(D,id,flip,Array.from(arguments).slice(1));',
        );
      }
    },
  };
  const server = await createServer({
    root: web,
    plugins: [plugin],
    define: { __BUILD__: JSON.stringify('trace') },
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
  const errors = [];
  try {
    await server.listen();
    const report = { cases: {}, assets: {} };
    const lines = [];
    const onlineHashes = {};
    for (const suite of [
      'training',
      'modes',
      'story',
      'online/R/0',
      'online/R/1',
      'online/L/0',
      'online/L/1',
    ]) {
      const page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
      });
      page.on('requestfailed', (r) => errors.push(r.failure().errorText + ' ' + r.url()));
      await page.addInitScript(() => {
        window.__appWarnings = [];
        const warn = console.warn.bind(console);
        console.warn = (...args) => {
          window.__appWarnings.push(args.join(' '));
          warn(...args);
        };
        window.__artSources = new Map();
        window.requestAnimationFrame = () => 1; // the harness advances and renders every simulation frame
        let seed = 9;
        Math.random = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 0x100000000;
        };
      });
      await page.goto(server.resolvedUrls.local[0] + '?sb=http://127.0.0.1:9&sbkey=x');
      await page.waitForFunction(() => window.__pm, null, { polling: 50 });
      await page.addScriptTag({ path: path.join(__dirname, 'scenarios.js'), type: 'module' });
      await page.waitForFunction(() => window.traceReady, null, { polling: 50 });

      if (suite === 'training') {
        const kits = await page.evaluate(() => {
          const { F, D, fighter } = window.__pm;
          return Object.fromEntries(
            ['sd_danwoo', 'sd_heuksa', 'cheolsan'].map((name) => {
              fighter.init(name, name, 0);
              const moves = F[0].moves.map((m) => m < 0 ? null : [
                D.SprName[D.MvSprS[m]],
                D.SprName[D.MvSprA[m]],
                ...[D.MvSeqPre[m], D.MvSeqAct[m], D.MvSeqRec[m]].map((a) =>
                  a < 0
                    ? null
                    : Array.from(
                        { length: D.AnimLen[a] },
                        (_, k) => D.SprName[D.AnimFrames[D.AnimStart[a] + k]],
                      ),
                ),
              ]);
              return [name, moves];
            }),
          );
        });
        assert.deepEqual(
          kits,
          JSON.parse(fs.readFileSync(path.join(web, '../evidence/danwoo-sprite-usage/shared-kits.json'))),
          'shared kits',
        );
      }
      const result = await page.evaluate((suite) => window.runTrace(suite), suite);
      for (const [label, { events, frames, screenSamples, actors }] of Object.entries(result.cases)) {
        const uses = {};
        for (const [frame, name] of events) {
          const row = (uses[name] ??= { first: frame, last: frame, calls: 0 });
          row.last = frame;
          row.calls++;
        }
        if (process.env.TRACE_CALLS) lines.push(JSON.stringify({ label, events }));
        report.cases[label] = {
          frames,
          actors,
          uses,
          drawHash: digest(events),
          screenHash: digest(screenSamples),
        };
      }
      Object.assign(report.assets, result.assets);
      if (suite.startsWith('online/')) {
        const side = suite.split('/')[1];
        if (suite.endsWith('/0')) onlineHashes[side] = result.hashes;
        else assert.deepEqual(result.hashes, onlineHashes[side], '130 lockstep states ' + side);
      }
      assert.deepEqual(await page.evaluate(() => window.__appWarnings), [], suite + ' application warnings');
      await page.close();
    }
    for (const [name, asset] of Object.entries(report.assets)) {
      asset.pixelHash = digest(asset.pixels);
      delete asset.pixels;
    }
    assert.deepEqual(errors, []);
    if (process.env.CHECK_MISSING) await checkMissing(browser, server.resolvedUrls.local[0]);
    if (process.env.TRACE_CALLS) fs.writeFileSync(process.env.TRACE_CALLS, gzipSync(lines.join('\n') + '\n'));
    fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n');
    if (process.argv[3]) {
      const bytes = fs.readFileSync(process.argv[3]);
      const baseline = process.argv[3].endsWith('.gz') ? gunzipSync(bytes) : bytes;
      assert.deepEqual(report, JSON.parse(baseline), 'resolved art, draw calls or screen samples changed');
    }
    console.log(
      Object.keys(report.cases).length +
        ' cases; ' +
        Object.keys(report.assets).length +
        ' Danwoo render IDs; zero missing draws, failed requests, application warnings or browser errors.',
    );
  } finally {
    await browser.close();
    await server.close();
  }
}
// Independent negative control. Hide manifest rows only in this one browser.
async function checkMissing(browser, url) {
  const page = await browser.newPage();
  const warnings = [],
    errors = [];
  const hidden = ['danwoo.ground_lp_0', 'danwoo.ground_lp_0_L', 'danwoo.ground_hp_1_L', 'danwoo.getup_0'];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
    if (msg.type() === 'warning' && msg.text().includes('Missing Danwoo')) warnings.push(msg.text());
  });
  await page.addInitScript(() => {
    window.__artSources = new Map();
    window.requestAnimationFrame = () => 1;
  });
  await page.route('**/hi/manifest.txt', async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .split('\n')
      .filter((line) => !hidden.includes(line.split(' ')[0]))
      .join('\n');
    await route.fulfill({ response, body });
  });
  await page.goto(url + '?sb=http://127.0.0.1:9&sbkey=x');
  await page.waitForFunction(() => window.__pm, null, { polling: 50 });
  const checked = await page.evaluate(async () => {
    const { spriteId, D } = await import('/src/data.ts');
    const { spriteView } = await import('/src/renderer.ts');
    const { fighter, F } = window.__pm;
    fighter.init('danwoo', 'cheolsan', 0);
    const resolve = (id, flip) => {
      const view = spriteView(id, flip);
      const off = D.SprOff[view.id];
      return [
        D.SprName[view.id],
        D.SprPix.slice(off, off + D.SprW[view.id] * D.SprH[view.id]).every((color) => color < 0),
      ];
    };
    const hp = D.MvSprA[F[0].moves[fighter.MV_HP]];
    fighter.debugStart(0, fighter.MV_LP);
    const lp = fighter.currentSprite(0);
    F[0].state = fighter.ST_DOWN;
    F[0].downPhase = 2;
    F[0].stTick = 0;
    return [
      resolve(lp, false),
      resolve(lp, true),
      resolve(hp, true),
      resolve(hp, false),
      resolve(fighter.currentSprite(0), false),
      resolve(spriteId('cheolsan.lp_0'), true),
    ];
  });
  assert.deepEqual(checked.slice(0, 5), [
    [hidden[0], true],
    [hidden[1], true],
    [hidden[2], true],
    ['danwoo.ground_hp_1', false],
    [hidden[3], true],
  ]);
  assert.equal(checked[5][1], false);
  assert.deepEqual(warnings.sort(), hidden.map((n) => 'Missing Danwoo fight sprite: ' + n).sort());
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    'Missing-art control: both absent, left-only absent and getup absent; expected development warnings only.',
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
