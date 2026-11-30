// Serve the extracted kit over loopback to support managed browsers that block file URLs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('node:http');

async function main() {
  const server = createServer((req, res) => {
    const file = path.join(__dirname, new URL(req.url, 'http://localhost').pathname.slice(1));
    if (!file.startsWith(__dirname + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', file.endsWith('.html') ? 'text/html; charset=utf-8' : 'image/png');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await page.getByRole('button', { name: '22F lp_1 · 활성', exact: true }).click();
    assert.match(await page.locator('#state').innerText(), /^22 .*활성/);
    await page.locator('#next').click();
    await page.keyboard.press('ArrowLeft');
    assert.match(await page.locator('#state').innerText(), /^22 /);
    await page.selectOption('#ch', 'cheonma');
    await page.selectOption('#move', 'super');
    await page.getByRole('button', { name: '244F sp_1 · 활성', exact: true }).click();
    assert.match(await page.locator('#state').innerText(), /cheonma.sp_1$/);
    await page.locator('#play').click();
    await page.waitForFunction(() => +document.getElementById('bar').value > 244);
    await page.locator('#play').click();
    const result = await page.evaluate(async () => {
      const values = id => [...el(id).options].map(o => o.value);
      let trials = 0;
      const films = new Set();
      for (const c of values('ch')) {
        el('ch').value = c;
        character();
        await atlas.decode();
        for (const f of values('form')) {
          el('form').value = f;
          moves();
          for (const m of values('move')) {
            el('move').value = m;
            load();
            step(frames.length - 1);
            if (!frames.every(q => q.sprite === 'hidden' || data.cell[q.sprite]?.[0] === c)) {
              throw Error([c, f, m].join('/'));
            }
            for (const a of el('links').querySelectorAll('a')) {
              if (a.pathname.endsWith('.mp4')) films.add(a.pathname.slice(1));
            }
            trials++;
          }
        }
      }
      return { trials, films: [...films] };
    });
    assert.equal(result.trials, 295);
    assert.equal(result.films.length, 21);
    for (const name of result.films) assert.ok(fs.statSync(path.join(__dirname, name)).size > 0);
    assert.deepEqual(errors, []);
    console.log('Chromium viewer passed for 295 trials and 21 film links');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
