// Loaded only by the local Playwright/Vite trace runner.
import {
  gameTick,
  gameRender,
  G,
  startMatch,
  GS_FIGHT,
  MODE_TRAINING,
  MODE_ARCADE,
  MODE_TAG,
  MODE_SANDBOX,
  MODE_VSCPU,
} from '/src/game.ts';
import * as match from '/src/match.ts';
import * as netScreen from '/src/online.ts';
import * as screens from '/src/screens.ts';
import { preload } from '/src/fieldmap.ts';
const { F, D, fighter, story, tag, arcade, lockstep, moveId, setDummy } = window.__pm;
const screen = document.querySelector('#screen').getContext('2d');
const keys = new Set();
let cases, assets, current, face;
const requireThat = (ok, message) => {
  if (!ok) throw Error(message);
};
function begin(name) {
  current = cases[name] ??= { events: [], frames: 0, screenSamples: [], actors: {} };
}
window.__recordDraw = (data, id, mirrored, args) => {
  if (!current) return;
  const name = data.SprName[id];
  requireThat(name && data.SprW[id] > 0 && data.SprH[id] > 0, 'missing sprite ' + id);
  const actor = name.split('.')[0];
  current.actors[actor] = (current.actors[actor] || 0) + 1;
  const source = window.__artSources.get(id);
  if (actor !== 'danwoo' && actor !== 'danwoo_chp' && !source?.startsWith('sd/danwoo_f/')) return;
  if (!assets[name]) {
    const w = data.SprW[id],
      h = data.SprH[id],
      off = data.SprOff[id];
    const pixels = data.SprPix.slice(off, off + w * h);
    requireThat(pixels.length === w * h && pixels.some((c) => c >= 0), 'empty art ' + name);
    assets[name] = {
      source: source ?? (name.includes('__fx') ? 'effect' : 'palette'),
      w,
      h,
      ax: data.SprAX[id],
      ay: data.SprAY[id],
      pixels,
    };
  }
  current.events.push([current.frames, name, mirrored, ...args]);
};
function render() {
  if (current) current.frames++;
  gameRender();
  if (current && (current.frames === 1 || current.frames % 32 === 0)) {
    const pixels = new Uint32Array(
      screen.getImageData(0, 0, screen.canvas.width, screen.canvas.height).data.buffer,
    );
    let hash = 2166136261;
    for (const color of pixels) hash = Math.imul(hash ^ color, 16777619);
    current.screenSamples.push(hash >>> 0);
  }
}
function step(count = 1) {
  for (let n = 0; n < count; n++) {
    gameTick();
    render();
  }
}
function key(code, down) {
  if (keys.has(code) === down) return;
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { keyCode: code }));
  if (down) keys.add(code);
  else keys.delete(code);
}
function release() {
  for (const code of keys) key(code, false);
}
function tap(...codes) {
  codes.forEach((c) => key(c, true));
  step();
  codes.forEach((c) => key(c, false));
}
const A = 65,
  S = 83,
  Z = 90,
  X = 88,
  down = 40,
  up = 38;
const forward = () => (face > 0 ? 39 : 37),
  back = () => (face > 0 ? 37 : 39);
function setup(direction, opp = 'cheolsan', mode = MODE_TRAINING, gap = 16) {
  current = null;
  release();
  face = direction;
  Object.assign(G, {
    GameMode: mode,
    Multi: false,
    StoryFight: false,
    WatchMode: false,
    HumanIndex: 0,
    P1Char: 'danwoo',
    P2Char: opp,
    P1Char2: 'muyeong',
    P2Char2: 'seolhwa',
    FieldStage: null,
    StageIndex: 0,
  });
  startMatch(67);
  setDummy(fighter.DUMMY_IDLE);
  F[0].x = 96 - (face * gap) / 2;
  F[1].x = 96 + (face * gap) / 2;
  step(32);
}
const normals = { lp: A, hp: S, lk: Z, hk: X, clp: A, chp: S, clk: Z, chk: X, ws1: A, ws2: S, ws4: X };
function attack(name) {
  const button = normals[name];
  if (name.startsWith('ws')) {
    key(down, true);
    step(12);
    key(down, false);
    tap(button);
  } else if (button) {
    if (name.startsWith('c')) {
      key(down, true);
      step(12);
    }
    tap(button);
    release();
  } else if (name === 'jump-A' || name === 'jump-Z') {
    key(up, true);
    step(5);
    release();
    tap(name === 'jump-Z' ? Z : A);
    requireThat(F[0].state === fighter.ST_JUMP && !F[0].airAttacked, name + ' stays a jump');
    return;
  } else if (name === 'throw') tap(A, Z);
  else if (name === 'throw2') tap(S, X);
  else if (name === 'df1') tap(down, forward(), A);
  else if (name === 'uf4') tap(up, forward(), X);
  else if (name === 'f4') tap(forward(), X);
  else {
    const motions = {
      sp1: [[forward()], [], [forward()]],
      sp2: [[forward()], [down], [down, forward()]],
      super: [[down], [forward()], [down], [forward()]],
    };
    const dirs = motions[name];
    for (const dir of dirs.slice(0, -1)) {
      release();
      dir.forEach((c) => key(c, true));
      step(2);
    }
    release();
    tap(...dirs.at(-1), S);
  }
  requireThat(F[0].mv === moveId('danwoo.' + name), name + ' input selected move ' + F[0].mv);
}
function training() {
  for (const dir of [1, -1]) {
    const side = dir > 0 ? 'R' : 'L';
    for (const move of [
      ...Object.keys(normals),
      'jump-A',
      'jump-Z',
      'df1',
      'uf4',
      'f4',
      'throw',
      'throw2',
      'sp1',
      'sp2',
      'super',
    ]) {
      setup(dir);
      begin('training/' + move + '/' + side);
      attack(move);
      step(move === 'super' ? 190 : 140);
    }
    for (const move of ['throw', 'throw2']) {
      setup(dir, 'danwoo');
      begin('training/break-' + move + '/' + side);
      attack(move);
      step(16);
      fighter.setControl(1);
      tap(move === 'throw' ? A : S);
      requireThat(F.every((f, i) => i > 1 || f.state === fighter.ST_THROW_BREAK), 'both break');
      step(60);
    }
    setup(dir, 'cheolsan', MODE_TRAINING, 72);
    for (const [name, dirKey] of [
      ['walk', forward()],
      ['retreat', back()],
    ]) {
      begin('movement/' + name + '/' + side);
      key(dirKey, true);
      step(60);
      release();
      step(24);
      begin('movement/' + (name === 'walk' ? 'dash' : 'backdash') + '/' + side);
      tap(dirKey);
      step(1);
      key(dirKey, true);
      step(26);
      release();
      step(24);
    }
    begin('movement/crouch-rise/' + side);
    key(down, true);
    step(16);
    release();
    step(16);
    begin('movement/turn/' + side);
    F[1].x = F[0].x - dir * 30;
    step(18);
    for (const move of ['lp', 'df1', 'clk'])
      for (const [posture, dummy] of [
        ['stand', 2],
        ['crouch', 4],
        ['hit', 1],
      ]) {
        setup(dir, 'danwoo');
        setDummy(dummy);
        step(18);
        begin('defence/' + posture + '-' + move + '/' + side);
        attack(move);
        step(62);
        const expected =
          posture === 'hit'
            ? 'hit'
            : posture === 'crouch' && move === 'lp'
              ? 'whiff'
              : (posture === 'crouch' && move === 'df1') || (posture === 'stand' && move === 'clk')
                ? 'hit'
                : 'guard';
        requireThat(F[0].contact === expected, move + ' ' + posture + ' ' + F[0].contact);
      }
    for (const move of ['ws2', 'throw', 'sp2']) {
      setup(dir, 'danwoo');
      begin('defence/down-' + move + '/' + side);
      attack(move);
      step(205);
    }
    for (const direction of ['away', 'toward']) {
      setup(dir, 'danwoo');
      begin('defence/roll-' + direction + '/' + side);
      attack('ws2');
      step(88);
      fighter.setControl(1);
      const toward = direction === 'toward';
      const rollDir = toward ? F[1].facing : -F[1].facing;
      tap(rollDir > 0 ? 39 : 37);
      requireThat(F[1].downPhase === 3 && F[1].rollDir === rollDir, 'wrong ground roll');
      step(48);
      const cuts = current.events.map(event => event[1].replace(/_L$/, ''))
        .filter(name => /^danwoo\.ground_(?:forward_)?roll_/.test(name));
      const prefix = toward ? 'danwoo.ground_forward_roll_' : 'danwoo.ground_roll_';
      requireThat([...new Set(cuts)].join() === [0,1,2,3].map(i => prefix + i).join(), 'wrong roll art');
    }
  }
}
function modes() {
  begin('menu/title');
  G.GameState = 0;
  step(14);
  G.GameMode = MODE_TRAINING;
  screens.selectBegin();
  begin('menu/select');
  step(16);
  for (const dir of [1, -1]) {
    const side = dir > 0 ? 'R' : 'L';
    for (const win of [true, false]) {
      current = null;
      release();
      G.GameMode = MODE_ARCADE;
      G.Multi = false;
      G.HumanIndex = 0;
      G.StoryFight = false;
      arcade.begin('danwoo');
      begin('arcade/ladder/' + side);
      step(70);
      requireThat(G.GameState === GS_FIGHT, 'arcade ladder');
      F[0].x = 96 - 8 * dir;
      F[1].x = 96 + 8 * dir;
      F[0].facing = dir;
      F[1].facing = -dir;
      begin('arcade/intro/' + side);
      step(150);
      const winner = win ? 0 : 1,
        loser = 1 - winner;
      begin('arcade/' + (win ? 'win' : 'loss') + '/' + side);
      // A one-HP target finishes both rounds through real hits and the normal KO transition.
      for (let round = 0; round < 2; round++) {
        fighter.setControl(winner);
        setDummy(1);
        F[winner].x = 96 - 8 * (win ? dir : -dir);
        F[loser].x = 96 + 8 * (win ? dir : -dir);
        F[loser].health = 1;
        step(1);
        tap(A);
        fighter.setControl(0);
        for (let i = 0; i < 600 && match.wins(winner) <= round; i++) step();
        requireThat(match.wins(winner) === round + 1, 'arcade KO ' + side + ' ' + win);
        if (round === 0) {
          step(1);
          for (let i = 0; i < 600 && match.phase() !== match.MP_FIGHT; i++) step();
          requireThat(match.phase() === match.MP_FIGHT, 'second arcade round');
        }
      }
      for (let i = 0; i < 600 && G.GameState === GS_FIGHT; i++) step();
      requireThat(G.GameState === (win ? 5 : 6), 'arcade result screen ' + G.GameState + ' ' + win);
      step(15);
    }
    current = null;
    G.GameMode = MODE_ARCADE;
    arcade.begin('danwoo');
    for (let stage = 0; stage < 5; stage++) arcade.matchOver(true);
    begin('arcade/shadow-ladder/' + side);
    step(70);
    requireThat(F[0].prefix === 'danwoo' && F[1].prefix === 'danwoo', 'shadow match');
    F[0].x = 96 - 8 * dir;
    F[1].x = 96 + 8 * dir;
    begin('arcade/shadow-fight/' + side);
    step(162);
    setup(dir, 'cheolsan', MODE_TAG, 68);
    begin('tag/substitute/' + side);
    step(126);
    tap(67);
    requireThat(F[0].prefix === 'muyeong', 'tag out');
    step(150);
    tap(67);
    requireThat(F[0].prefix === 'danwoo', 'tag in');
    step(90);
    setup(dir, 'danwoo', MODE_TAG);
    G.Multi = true;
    begin('local-versus/fight/' + side);
    step(80);
    setup(dir, 'danwoo', MODE_SANDBOX);
    G.WatchMode = true;
    begin('watch/cpu-mirror/' + side);
    step(80);
    setup(dir, 'cheolsan', MODE_SANDBOX);
    begin('sandbox/fight/' + side);
    attack('lp');
    step(25);
    setup(dir, 'cheolsan', MODE_VSCPU);
    begin('vscpu/fight/' + side);
    step(30);
    attack('lp');
    step(25);
  }
}
function storyCases() {
  current = null;
  release();
  story.debugPlay('prologue', 0);
  let altar = 0;
  for (let t = 0; t < 7000 && story.debugView().view !== 0; t++) {
    const field = JSON.parse(story.fieldDebug());
    const duel =
      field.step === story.playSteps('prologue', 0).findIndex((p) => p.kind === 'altarDuel') + 1 &&
      !field.talk;
    begin(duel ? 'story/altar' : 'story/prologue');
    if (duel) altar++;
    key(A, !duel && t % 4 === 0);
    step();
  }
  requireThat(altar === 294 && story.debugView().view === 0, 'full altar and prologue ' + altar);
  release();
  for (const route of ['danwoo', 'muyeong']) {
    story.debugPlay(route, 1);
    begin('story/chapter2-dialogue/' + route);
    for (let n = 0; n < 1800 && G.GameState !== GS_FIGHT; n++) {
      key(A, n % 2 === 0);
      step();
    }
    release();
    requireThat(G.StoryFight && G.GameState === GS_FIGHT, 'chapter2 fight ' + route);
    begin('story/chapter2-fight/' + route);
    step(75);
    tap(A);
    step(25);
  }
}
function online(dir, local) {
  current = null;
  release();
  G.StoryFight = false;
  netScreen.traceStart(local === 0);
  F[0].x = 96;
  F[1].x = 96 + 16 * dir;
  begin('online/' + (dir > 0 ? 'R' : 'L') + '/peer' + local);
  const raw = (side, t) => (side !== 1 ? 0 : t >= 62 && t < 66 ? 8 : t === 66 ? 0x220 : t === 97 ? 0x448 : 0);
  const hashes = [];
  for (let t = 0; t < 130; t++) {
    lockstep.captureLocal(raw(local, t));
    netScreen.traceReceive('I ' + (t + 2) + ' 0 ' + raw(1 - local, t).toString(16));
    step();
    requireThat(lockstep.frame() === t + 1, 'lockstep stalled');
    hashes.push(fighter.stateHash());
  }
  netScreen.leave();
  return hashes;
}
window.runTrace = (suite) => {
  cases = {};
  assets = {};
  current = null;
  if (suite.startsWith('online/')) {
    const [, side, peer] = suite.split('/');
    return { hashes: online(side === 'R' ? 1 : -1, Number(peer)), cases, assets };
  }
  ({ training, modes, story: storyCases })[suite]();
  return { cases, assets };
};
await preload();
window.traceReady = true;
