// Run against vite preview. Every distance is measured between floor origins at input.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const moves = [
  // rightEdge is the last standing Cheolsan hit with Danwoo facing right.
  {name:'lp',  first:10, tip:15, damage:30,  rightEdge:25},
  {name:'hp',  first:10, tip:16, damage:90,  rightEdge:28},
  {name:'lk',  first:14, tip:21, damage:40,  rightEdge:31},
  {name:'hk',  first:13, tip:23, damage:100, rightEdge:37},
  {name:'clp', first:10, tip:14, damage:25,  rightEdge:24},
  {name:'chp', first:11, tip:15, damage:80,  rightEdge:25},
  {name:'clk', first:16, tip:20, damage:30,  rightEdge:30},
  {name:'chk', first:12, tip:19, damage:90,  rightEdge:29},
];

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.addInitScript(() => {
      let draw, time;
      window.requestAnimationFrame = cb => { draw = cb; return 1; };
      window.advance = n => {
        time ??= performance.now() + 1000;
        for (let i = 0; i < n; i++) draw(time += 1000/60);
      };
    });
    async function open(defender) {
      await page.goto((process.env.GAME_URL || 'http://localhost:4173') + '/?sb=http://127.0.0.1:9&sbkey=x');
      await page.waitForFunction(() => window.__pm, null, {polling:50});
      await page.evaluate(char => {
        const { G, MODE_TRAINING, startMatch } = __pm;
        Object.assign(G, {GameMode:MODE_TRAINING, P1Char:'danwoo', P2Char:char, HumanIndex:0, Multi:false, WatchMode:false});
        startMatch(17); advance(140);
      }, defender);
    }

    async function trial(slot, face, dist, stance, result) {
      const {name, first, tip, damage} = moves[slot];
      const low = stance === 'crouch' || stance === 'lowGuard';
      await page.evaluate(({face,dist,stance,low}) => {
        const {F,fighter,startMatch,setDummy} = __pm;
        startMatch(17);
        setDummy(low ? fighter.DUMMY_CGUARD : stance === 'guard' ? fighter.DUMMY_GUARD : fighter.DUMMY_IDLE);
        F[0].x = 96; F[1].x = 96 + face*dist; advance(32);
        if ((F[1].x-F[0].x)*face !== dist || F[1].crouch !== low) throw Error('Bad starting pose or distance');
      }, {face,dist,stance,low});
      if (slot >= 4) {
        await page.keyboard.down('ArrowDown');
        await page.evaluate(() => advance(12));
      }
      const key = 'aszx'[slot % 4];
      await page.keyboard.down(key); await page.evaluate(() => advance(1)); await page.keyboard.up(key);
      if (stance === 'crouch') {
        // Hand control to the defender so Down alone holds an unguarded crouch.
        await page.evaluate(() => __pm.fighter.setControl(1));
        if (slot < 4) await page.keyboard.down('ArrowDown');
      }
      const observed = await page.evaluate(({slot,first,stance}) => {
        const {F,fighter} = __pm, [a,b] = F, health = b.health;
        if (a.mv !== a.moves[slot] || fighter.attackFrame(0) !== 1) throw Error('Attack did not start on 1F');
        advance(first-2);
        if (fighter.inActive(0) || b.health !== health) throw Error('Early activation');
        if (stance === 'crouch' && b.state !== fighter.ST_CROUCH) throw Error('Defender left neutral crouch');
        advance(1);
        const x = Math.round(a.x);
        const tip = Math.max(...fighter.hitRects(0).map(box => a.facing>0 ? box.x+box.w-1-x : x-box.x));
        const contact = a.contact;
        // Continue through the whole active window, including shared hitstop.
        advance(25);
        return [tip, contact, health-b.health];
      }, {slot,first,stance});
      if (slot >= 4 || stance === 'crouch') await page.keyboard.up('ArrowDown');
      assert.deepEqual(observed, [tip,result,result === 'hit' ? damage : 0], [name,face,dist,stance].join(' '));
    }

    await open('cheolsan');
    for (const [slot,{name,rightEdge}] of moves.entries()) {
      for (const face of [1,-1]) {
        // Cheolsan's 20px wide hurtbox occupies x=-10..9.
        const edge = rightEdge - Number(face < 0);
        for (let dist = 14; dist <= 50; dist++) {
          await trial(slot, face, dist, 'stand', dist <= edge ? 'hit' : 'whiff');
          await trial(slot, face, dist, 'crouch', slot >= 4 && dist <= edge ? 'hit' : 'whiff');
        }
        await trial(slot, face, 18, 'guard', slot >= 6 ? 'hit' : 'guard');
        await trial(slot, face, 18, 'lowGuard', slot < 4 ? 'whiff' : 'guard');
      }
      console.log(name, 'both directions, 14–50px and both guards passed');
    }
    // M has no shipped user yet. Feed a real M row through the loader and resolver,
    // including a defender whose old profile evades the jab's historical high grade.
    await page.route('**/moves.txt', async route => {
      const source = await route.fetch();
      const body = (await source.text()).replace(/^(danwoo\s+lp\s+(?:\S+\s+){7})T\b/m, '$1M');
      assert.match(body, /^danwoo\s+lp\s+(?:\S+\s+){7}M\b/m);
      await route.fulfill({response:source,body});
    });
    for (const defender of ['cheolsan','danwoo']) {
      await open(defender);
      for (const stance of ['stand','guard','crouch','lowGuard'])
        await trial(0, 1, 14, stance, stance === 'guard' ? 'guard' : 'hit');
    }
    assert.deepEqual(errors, []);
    console.log('M fixture passed against both defenders; zero browser errors.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
