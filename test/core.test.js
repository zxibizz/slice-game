// The rules: throws that stay on the field, the blade (speed, reach, one cut per fruit), halves, combos, misses,
// bombs, the calm mode, the gentle start, and runs of a bot that plays about as well as a person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, LIVES, COMBO_MIN, BOMB_AFTER, MIN_SPEED, TIME0, timeScale, bombChance, waveSize, rng } from '../public/core.js';
import { makeBot, botDriver } from '../public/bot.js';

const W = 1, H = 2.16;   // a phone upright
const still = (g) => { g.queue.length = 0; g.nextWave = 1e9; };
const put = (g, kind, x, y, bomb = false) => g.spawn(kind, { x, y, vx: 0, vy: 0 }, bomb);
// a quick horizontal swipe through height y, from x0 to x1
const swipe = (g, y, x0 = 0, x1 = 1) => { g.strokeStart(); const n = g.blade(x0, y, x1, y, 0.05); return n; };

test('a throw rises from below the field, tops out inside it and comes back down inside its width', () => {
  for (let s = 1; s <= 40; s++) {
    const g = new Game(s, { w: W, h: H });
    let top = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 60 * 8; i++) {
      g.advance(1 / 60);
      for (const f of g.things) { top = Math.max(top, f.y); if (f.y > 0) { lo = Math.min(lo, f.x); hi = Math.max(hi, f.x); } }
      g.events.length = 0;
    }
    assert.ok(top > 0.4 * H && top < H, `seed ${s}: top ${top}`);
    assert.ok(lo > -0.05 && hi < W + 0.05, `seed ${s}: ${lo}..${hi}`);
  }
});

test('late, big waves and bunches too stay inside the width', () => {
  let n = 0, clusters = 0;
  for (let s = 1; s <= 60; s++) {
    const g = new Game(s, { w: W, h: H });
    g.t = 100;
    for (let k = 0; k < 6; k++) {
      g.queue.length = 0;
      g.wave();
      const xs = g.queue.filter((q) => !q.bomb);
      if (xs.length >= 3 && Math.abs(xs[1].at - xs[0].at - 0.06) < 1e-9) clusters++;
      for (const q of g.queue) {
        n++;
        assert.ok(q.x0 >= 0.1 * W - 1e-9 && q.x0 <= 0.9 * W + 1e-9 && q.x1 >= 0.1 * W - 1e-9 && q.x1 <= 0.9 * W + 1e-9, `seed ${s}: ${q.x0}→${q.x1}`);
      }
    }
  }
  assert.ok(n > 500 && clusters > 10, `${n} throws, ${clusters} bunches`);
});

test('the blade cuts what it crosses, once, into two halves flying apart, and scores 1', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  const f = put(g, 'orange', 0.5, 1);
  assert.equal(swipe(g, 1), 1);
  assert.equal(g.things.length, 0);
  assert.equal(g.halves.length, 2);
  assert.equal(g.score, 1);
  const [a, b] = g.halves;
  assert.ok(a.vy * b.vy < 0 || Math.sign(a.vy - f.vy) !== Math.sign(b.vy - f.vy), 'the halves part across the cut');
  const cut = g.events.find((e) => e.type === 'cut');
  assert.equal(cut.kind, 'orange');
  assert.equal(swipe(g, 1), 0, 'the halves are not cut again');
});

test('a blade must move fast enough, and a touch of the edge is enough', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  const f = put(g, 'apple', 0.5, 1);
  g.strokeStart();
  assert.equal(g.blade(0.3, 1, 0.7, 1, 0.4 / (MIN_SPEED * 0.8)), 0, 'too slow');
  assert.equal(g.blade(0.3, 1 + f.r * 1.05, 0.7, 1 + f.r * 1.05, 0.05), 1, 'the edge');
});

test('a finger held still cuts the fruit that flies onto it, not one that passes by, and lets a bomb by', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  g.spawn('apple', { x: 0.5, y: 0.6, vx: 0, vy: 2 });
  g.spawn('kiwi', { x: 0.9, y: 0.6, vx: 0, vy: 2 });
  put(g, 'bomb', 0.5, 1, true);
  g.strokeStart();
  assert.equal(g.hold(0.5, 1), 0, 'not there yet');
  let cut = 0;
  for (let i = 0; i < 20; i++) { g.advance(1 / 60); cut += g.hold(0.5, 1); }
  assert.equal(cut, 1);
  assert.equal(g.score, 1);
  assert.equal(g.halves.length, 2);
  assert.ok(!g.over && g.things.some((f) => f.bomb) && g.things.some((f) => f.kind === 'kiwi'));
  const e = g.events.find((x) => x.type === 'cut');
  assert.ok(Math.abs(Math.abs(e.angle) - Math.PI / 2) < 0.01, 'cut along its flight');
});

test('a swipe through a fruit and then a bomb cuts the fruit; through the bomb first, not', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  put(g, 'bomb', 0.7, 1, true); put(g, 'apple', 0.3, 1);
  assert.equal(swipe(g, 1, 0, 1), 1);
  assert.ok(g.over && g.score === 1);
  const h = new Game(1, { w: W, h: H });
  still(h);
  put(h, 'apple', 0.3, 1); put(h, 'bomb', 0.7, 1, true);
  assert.equal(swipe(h, 1, 1, 0), 0);
  assert.ok(h.over && h.score === 0);
});

test('a combo: COMBO_MIN or more in one stroke give that many more points; fewer give none', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  for (const x of [0.2, 0.5, 0.8]) put(g, 'kiwi', x, 1);
  swipe(g, 1);
  g.strokeEnd();
  const combo = g.events.find((e) => e.type === 'combo');
  assert.ok(combo && combo.n === 3 && COMBO_MIN === 3);
  assert.equal(g.score, 6);
  g.events.length = 0;
  put(g, 'kiwi', 0.3, 1.2); put(g, 'kiwi', 0.7, 1.2);
  swipe(g, 1.2); g.strokeEnd();
  assert.ok(!g.events.some((e) => e.type === 'combo'));
  assert.equal(g.score, 8);
});

test('a stroke that stops cutting for a moment closes its combo', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  for (const x of [0.2, 0.5, 0.8]) put(g, 'plum', x, 1.2);
  g.strokeStart();
  g.blade(0, 1.2, 1, 1.2, 0.05);
  for (let i = 0; i < 30; i++) g.advance(1 / 60);
  assert.ok(g.events.some((e) => e.type === 'combo' && e.n === 3));
});

test('a fruit that falls out uncut is a miss; LIVES misses end the run', () => {
  const g = new Game(3, { w: W, h: H });
  still(g);
  for (let i = 0; i < LIVES; i++) put(g, 'lemon', 0.2 + i * 0.3, 0.3);
  for (let i = 0; i < 120 && !g.over; i++) g.advance(1 / 60);
  assert.equal(g.misses, LIVES);
  assert.ok(g.over && g.overBy === 'misses');
  assert.equal(g.events.filter((e) => e.type === 'miss').length, LIVES);
});

test('a bomb touched ends the run at once; a bomb let fall is no miss', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  put(g, 'bomb', 0.5, 0.2, true);
  for (let i = 0; i < 120; i++) g.advance(1 / 60);
  assert.equal(g.misses, 0);
  assert.ok(!g.over);
  put(g, 'bomb', 0.5, 1, true);
  swipe(g, 1);
  assert.ok(g.over && g.overBy === 'bomb');
  assert.ok(g.events.some((e) => e.type === 'bomb'));
});

test('calm: no bombs ever, nothing lost, nothing ends', () => {
  const g = new Game(5, { mode: 'calm', w: W, h: H });
  let bombs = 0;
  for (let i = 0; i < 60 * 240; i++) {
    g.advance(1 / 60);
    for (const e of g.events) if (e.type === 'throw') bombs += e.bombs;
    g.events.length = 0;
  }
  assert.equal(bombs, 0);
  assert.equal(g.misses, 0);
  assert.ok(!g.over);
  assert.equal(timeScale(200, true), TIME0);
});

test('a gentle start: slow time, one fruit at a time, no bombs for the first seconds', () => {
  assert.ok(timeScale(0) < 0.8 && timeScale(70) >= 1);
  const rand = rng(1);
  for (let i = 0; i < 200; i++) assert.equal(waveSize(3, rand), 1);
  assert.equal(bombChance(BOMB_AFTER - 1, 100), 0);
  assert.equal(bombChance(100, 0), 0, 'and not before a few fruit are cut');
  let seen = 0;
  for (let s = 1; s <= 20; s++) {
    const g = new Game(s, { w: W, h: H });
    let firstBomb = null;
    while (g.t < 60 && !g.over) {
      g.advance(1 / 60);
      for (const e of g.events) if (e.type === 'throw' && e.bombs && firstBomb === null) firstBomb = g.t;
      g.events.length = 0;
      for (const f of g.things) if (!f.bomb && f.vy < 0 && f.y < 0.3) swipe(g, f.y, f.x - 0.2, f.x + 0.2);   // (keeps the run alive)
    }
    assert.ok(firstBomb === null || firstBomb >= BOMB_AFTER, `seed ${s}: a bomb at ${firstBomb}`);
    if (firstBomb !== null) seen++;
  }
  assert.ok(seen >= 10, `bombs do come later in a classic run (${seen} of 20 runs by a minute)`);
});

test('a miss is taken back for every 30 fruit cut', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  g.misses = 2;
  for (let i = 0; i < 30; i++) { put(g, 'orange', 0.5, 1); swipe(g, 1); g.strokeEnd(); }
  assert.equal(g.misses, 1);
  assert.ok(g.events.some((e) => e.type === 'life'));
});

test('the record fires once, when the run passes the old one', () => {
  const g = new Game(1, { w: W, h: H });
  still(g);
  g.best = 2;
  for (let i = 0; i < 5; i++) { put(g, 'apple', 0.5, 1); swipe(g, 1); g.strokeEnd(); }
  assert.equal(g.events.filter((e) => e.type === 'record').length, 1);
});

// runs of the bot: a child (slow, misses some, now and then swipes into a bomb) and a grown-up
function runs(profile, n = 30) {
  const out = [];
  for (let s = 1; s <= n; s++) {
    const g = new Game(s, { w: W, h: H });
    const drive = botDriver(makeBot({ ...profile, seed: s * 13 }));
    while (!g.over && g.real < 900) { drive(g, 1 / 60); g.advance(1 / 60); g.events.length = 0; }
    out.push(g.real);
  }
  out.sort((a, b) => a - b);
  return out[out.length >> 1];
}
test('runs are short: about a minute for a child, a few for a grown-up, never endless', () => {
  const child = runs({ skill: 0.94, clumsy: 0.12, react: 0.5, rest: 0.35 });
  const grown = runs({ skill: 0.97, clumsy: 0.03, react: 0.28, rest: 0.16 });
  assert.ok(child > 35 && child < 120, `child: ${child}`);
  assert.ok(grown > child && grown < 300, `grown-up: ${grown}`);
});

test('the field may change size mid-run (the phone turned)', () => {
  const g = new Game(2, { w: W, h: H });
  for (let i = 0; i < 300; i++) g.advance(1 / 60);
  g.resize(2.4, 1.7);
  let top = 0, hi = 0;
  for (let i = 0; i < 600; i++) {
    g.advance(1 / 60);
    for (const f of g.things) { assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y)); if (f.born > 6) { top = Math.max(top, f.y); hi = Math.max(hi, f.x); } }
  }
  assert.ok(top > 0.5 && top < 1.7 && hi > 1.2, `new throws use the new field: top ${top}, right ${hi}`);
});
