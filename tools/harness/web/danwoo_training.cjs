const assert = require('node:assert/strict');

// Step the real RAF/input loop one 60Hz frame at a time with 2P on the keyboard.
async function openTraining(browser, base, errors) {
  const page = await browser.newPage();
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.addInitScript(() => {
    let callback, now;
    window.requestAnimationFrame = fn => { callback = fn; return 1; };
    window.advance = frames => {
      now ??= performance.now() + 1000;
      for (let i = 0; i < frames; i++) callback(now += 1000 / 60);
    };
  });
  await page.goto(base + '/?sb=http://127.0.0.1:9&sbkey=x');
  await page.waitForFunction(() => window.__pm, null, {polling:50});
  await page.evaluate(() => {
    const {D,F,G,MODE_TRAINING,combat,fighter,setDummy,startMatch} = __pm;
    window.setup = ({defender,face,attacker='danwoo'}) => {
      Object.assign(G,{GameMode:MODE_TRAINING, P1Char:defender, P2Char:attacker, HumanIndex:1, Multi:false, WatchMode:false});
      startMatch(17);
      setDummy(fighter.DUMMY_IDLE);
      F[0].x = 96;
      F[1].x = 96 + face * 16;
      advance(36);
      if (F[0].facing !== face || fighter.controlled() !== 1) throw Error('Wrong facing or control');
    };
    window.snapshot = () => {
      const [d,a] = F;
      const base = fighter.currentSprite(0);
      const facing = fighter.spriteFacing?.(0) ?? d.facing;
      const id = facing < 0 ? D.SprLeft[base] ?? base : base;
      return {
        pose:D.SprName[id], x:d.x, y:d.footY, vy:d.vy, hp:d.health,
        ground:d.onGround, canFollow:fighter.canAirFollow(0), state:d.state,
        hurts:fighter.hurtRects(0), contact:a.contact, combo:combat.comboCount(1),
      };
    };
  });
  return page;
}

async function danwooAttack(page, move, face) {
  const step = n => page.evaluate(n => advance(n), n);
  const keys = page.keyboard, down = 'ArrowDown', forward = face>0?'ArrowLeft':'ArrowRight';
  let buttons;
  switch (move) {
    case 'ws2':
      await keys.down(down); await step(12); await keys.up(down);
      buttons=['s']; break;
    case 'throw': buttons=['a','z']; break;
    case 'sp2':
      await keys.down(forward); await step(2); await keys.up(forward);
      await keys.down(down); await step(2);
      buttons=[forward,'s']; break;
    case 'lp': buttons=['a']; break;
    case 'clp': buttons=[down,'a']; break;
    case 'clk': buttons=[down,'z']; break;
    case 'df1': buttons=[down,forward,'a']; break;
    default: throw Error('Unknown input '+move);
  }
  for (const key of buttons) await keys.down(key);
  await step(1);
  for (const key of buttons) await keys.up(key);
  if (move==='sp2') await keys.up(down);
  assert.ok(await page.evaluate(name=>__pm.F[1].mv===__pm.moveId('danwoo.'+name),move),'2P input '+move);
}

module.exports = {openTraining, danwooAttack};
