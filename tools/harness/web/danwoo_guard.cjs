// CHROME_PATH=/usr/bin/chromium node tools/harness/web/danwoo_guard.cjs [comparison.png]
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {openTraining, danwooAttack} = require('./danwoo_training.cjs');

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  const errors = [];
  try {
    const page = await openTraining(browser,process.env.GAME_URL || 'http://localhost:4173',errors);
    await page.evaluate(() => {
      const tile = 204, imageH = 141, rowH = 170;
      const strip = document.createElement('canvas');
      strip.width = 6*tile; strip.height = 4*rowH;
      const ctx = strip.getContext('2d');
      ctx.fillStyle = '#1b2530'; ctx.fillRect(0,0,strip.width,strip.height);
      window.guardShot = (column, row, text) => {
        const sx = column*tile, sy = row*rowH;
        ctx.fillStyle = '#ebeff4'; ctx.font = '14px sans-serif';
        ctx.fillText(text,sx+5,sy+19);
        ctx.drawImage(document.querySelector('#screen'),(96-34)*3,45*3,tile,imageH,sx,sy+25,tile,imageH);
      };
      window.guardStrip = () => strip.toDataURL().split(',')[1];
    });
    for (const [side,face] of [1,-1].entries()) {
      for (const [stance,dummy] of [2,4].entries()) {
        for (const [index,[move,level,active,damage,outcome]] of [
          ['lp','상단',10,0,stance?'whiff':'guard'],
          ['df1','중단',13,stance?35:0,stance?'hit':'guard'],
          ['clk','하단',16,stance?0:30,stance?'guard':'hit'],
        ].entries()) {
          await page.evaluate(({face,dummy})=>{
            setup({defender:'danwoo',face}); __pm.setDummy(dummy); advance(12);
          },{face,dummy});
          await danwooAttack(page,move,face);
          const observed = await page.evaluate(({index,stance,side,face,active,level,move,outcome})=>{
            const {F,fighter} = __pm;
            const ready = 'danwoo.'+(stance?'guard_low':'guard_stand');
            const suffix = face<0?'_L':'';
            const row = 2*side+stance, result = [];
            for (let frame=1;frame<=active+18;frame++) {
              if (frame>1) advance(1);
              const s = snapshot();
              if (F[0].state===fighter.ST_GUARD) {
                const expected = ready+(F[0].stun>0?'_recoil':'')+suffix;
                if (s.pose!==expected) throw Error('Guard sprite '+frame+'F '+s.pose+' != '+expected);
              }
              if (frame===3 || frame===active) {
                result.push(s);
                guardShot(index*2+(frame===3?0:1),row,
                  (face>0?'→ ':'← ')+(stance?'앉아 ':'서서 ')+level+' '+move+' · '+frame+'F '+
                  (frame===3?'준비':({guard:'가드',hit:'명중',whiff:'통과'}[outcome])));
              }
            }
            return result;
          },{index,stance,side,face,active,level,move,outcome});
          const [prep,contact] = observed;
          const guard = 'danwoo.'+(stance?'guard_low':'guard_stand'), suffix = face<0?'_L':'';
          assert.equal(prep.pose, guard+suffix);
          assert.equal(contact.hp,1000-damage);
          assert.equal(contact.contact,outcome);
          if (outcome==='guard') assert.equal(contact.pose,guard+'_recoil'+suffix);
          if (outcome==='whiff') assert.equal(contact.pose,guard+suffix);
          console.log([face,stance?'crouch':'stand',move,active,outcome,damage,contact.pose].join('\t'));
        }
      }
      await page.evaluate(face=>{setup({defender:'cheolsan',face}); __pm.setDummy(2); advance(12);},face);
      await danwooAttack(page,'lp',face);
      const other = await page.evaluate(()=>{advance(9);return snapshot()});
      assert.equal(other.pose,'cheolsan.guard');
      assert.equal(other.contact,'guard');
    }
    if (process.argv[2]) fs.writeFileSync(process.argv[2],Buffer.from(await page.evaluate(()=>guardStrip()),'base64'));
    assert.deepEqual(errors,[]);
    console.log('12 Danwoo trials; Cheolsan retained his original guard on both sides; zero browser errors.');
  } finally { await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
