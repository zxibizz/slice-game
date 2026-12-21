// The rules, with no browser: fruit thrown up from below the field, the blade that cuts them, combos, bombs, misses
// and the pace. The drawing is in view.js, the input in client.js.
//
// - The field is `w` by `h` world units, y going up from the bottom edge; the view picks the unit (about a phone's
//   width), so the rules are the same on every screen. Things fly under one gravity, set so a throw takes about the
//   same share of a second on any screen: `g` follows the field's height.
// - Time runs slower at the start of a run (TIME0 of real time) and speeds up to full over RAMP seconds: with few
//   fruit at a time and no bombs for the first BOMB_AFTER seconds, a child of five gets going.
// - A blade is a segment the finger went along in one frame. It cuts what it crosses as long as it really moves, slowly
//   too: a small child leads a held finger across the screen in seconds; it is generous: a touch of the edge cuts.
// - A held finger that stands still cuts too (`hold`): the fruit that flies onto it. A bomb that does is let by: only a
//   moving finger sets one off.
// - Every cut fruit scores 1. Fruit cut in one stroke (finger down to up, or no cut for COMBO_GAP) are a combo when
//   there are COMBO_MIN or more: n more points.
// - Classic: a fruit that falls back out uncut is a miss; LIVES misses end the run; a bomb touched ends it at once.
//   Every LIFE_BACK cut fruit take one miss back. Calm: no bombs, nothing is lost, the pace stays gentle.

export const FRUITS = {
  //       radius (× R)  how often
  melon:  { r: 1.32, w: 0.8 },
  orange: { r: 1.0, w: 1 },
  lemon:  { r: 0.95, w: 1 },
  apple:  { r: 0.98, w: 1 },
  kiwi:   { r: 0.86, w: 0.9 },
  plum:   { r: 0.84, w: 0.9 },
  peach:  { r: 1.0, w: 0.9 },
};
export const KINDS = Object.keys(FRUITS);
export const R = 0.085;            // a fruit's radius, in field widths of a phone (the unit)
export const BOMB_R = 0.082;
export const LIVES = 3;
export const LIFE_BACK = 30;
export const COMBO_MIN = 3;
export const COMBO_GAP = 0.3;      // s of game time with no cut that ends a stroke's combo
export const MIN_SPEED = 0.2;      // units per s of real time: a slower blade does not cut
export const APEX_T = 1.15;        // s of game time from the throw to the top of a middle-high arc
export const TIME0 = 0.78, RAMP = 70;
export const BOMB_AFTER = 22;      // s of game time before the first bomb (and BOMB_CUTS fruit cut)
export const BOMB_CUTS = 12;
export const HALF_PUSH = 0.32;     // units per s the halves fly apart

// a small seeded random source (tests replay the same runs)
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * clamp(k, 0, 1);

// the time scale at game time t
export const timeScale = (t, calm = false) => (calm ? TIME0 : t < RAMP ? lerp(TIME0, 1, t / RAMP) : lerp(1, 1.15, (t - RAMP) / 120));
// seconds of game time between waves
export const gapAt = (t, calm = false) => (calm ? lerp(2.0, 1.5, t / 80) : t < 100 ? lerp(2.0, 0.95, t / 100) : lerp(0.95, 0.7, (t - 100) / 100));
// the chance that a wave has a bomb
export const bombChance = (t, cuts) => (t < BOMB_AFTER || cuts < BOMB_CUTS ? 0 : lerp(0.13, 0.3, (t - BOMB_AFTER) / 90) + lerp(0, 0.15, (t - 120) / 100));

// how many fruit a wave throws at game time t: few at first, more later; now and then a cluster for a combo
export function waveSize(t, rand, calm = false) {
  const u = rand();
  if (calm) return t < 8 ? 1 : u < 0.45 ? 1 : u < 0.8 ? 2 : 3;
  if (t < 6) return 1;
  if (t < 15) return u < 0.6 ? 1 : 2;
  if (t < 30) return u < 0.3 ? 1 : u < 0.8 ? 2 : 3;
  if (t < 60) return u < 0.35 ? 2 : u < 0.75 ? 3 : u < 0.92 ? 4 : 5;
  if (t < 100) return u < 0.25 ? 2 : u < 0.6 ? 3 : u < 0.85 ? 4 : 6;
  return u < 0.15 ? 3 : u < 0.5 ? 4 : u < 0.8 ? 5 : 6;
}

export class Game {
  // mode: 'classic' or 'calm'; w, h: the field in units
  constructor(seed = 1, { mode = 'classic', w = 1, h = 2 } = {}) {
    this.rand = rng(seed);
    this.mode = mode;
    this.calm = mode === 'calm';
    this.w = w; this.h = h;
    this.t = 0;              // game time
    this.real = 0;           // real time
    this.things = [];        // fruit and bombs in the air: { id, kind, bomb, x, y, vx, vy, r, rot, vr, born }
    this.halves = [];        // cut halves: { kind, x, y, vx, vy, r, rot, vr, side }
    this.score = 0;
    this.cuts = 0;           // fruit cut this run
    this.misses = 0;
    this.best = 0;           // the record before this run (set by the page): 'record' fires once on passing it
    this.recorded = false;
    this.over = false;
    this.overBy = null;      // 'bomb' or 'misses'
    this.events = [];
    this.nextWave = 0.6;
    this.queue = [];         // throws of the current wave still to come: { at, ...spec }
    this.stroke = null;      // the stroke in progress: { n, last, x, y }
    this.maxCombo = 0;
    this.nextId = 1;
    this.lifeAt = LIFE_BACK;
  }

  get g() { return (2 * 0.72 * this.h) / (APEX_T * APEX_T); }
  get alive() { return this.things.length; }

  resize(w, h) { this.w = w; this.h = h; }

  // ---------- throwing ----------
  // a throw from x0 at the bottom that comes back down at x1 and tops out at `top` (share of the height)
  throwSpec(x0, x1, top) {
    const g = this.g, apex = clamp(top, 0.35, 0.9) * this.h + 0.15;
    const vy = Math.sqrt(2 * g * apex), ta = vy / g;
    return { x: x0, y: -0.15, vx: (x1 - x0) / (2 * ta), vy };
  }
  spawn(kind, spec, bomb = false) {
    const r = bomb ? BOMB_R : R * FRUITS[kind].r;
    const th = { id: this.nextId++, kind: bomb ? 'bomb' : kind, bomb, ...spec, r, rot: this.rand() * Math.PI * 2, vr: (this.rand() - 0.5) * 4, born: this.t };
    this.things.push(th);
    return th;
  }
  pickKind() {
    let sum = 0;
    for (const k of KINDS) sum += FRUITS[k].w;
    let u = this.rand() * sum;
    for (const k of KINDS) { u -= FRUITS[k].w; if (u <= 0) return k; }
    return KINDS[0];
  }
  wave() {
    const t = this.t, rand = this.rand, w = this.w;
    const n = waveSize(t, rand, this.calm);
    const lo = 0.1 * w, hi = 0.9 * w, span = hi - lo;
    const lane = () => lo + rand() * span;
    const specs = [];
    // a cluster: three fruit in a tight bunch on one arc, now and then once the run is going (a combo to catch)
    if (n >= 3 && rand() < (this.calm ? 0.35 : 0.3)) {
      // (the whole bunch inside the lanes: near an edge it moves in rather than flying off the screen)
      const half = Math.min(((n - 1) / 2) * 0.11, span / 2), inside = (x) => clamp(x, lo + half, hi - half);
      const x0 = inside(lo + span * (0.25 + rand() * 0.5)), x1 = inside(x0 + (rand() - 0.5) * 0.5 * w), top = 0.6 + rand() * 0.2;
      for (let i = 0; i < n; i++) {
        const o = n > 1 ? -half + (2 * half * i) / (n - 1) : 0;
        specs.push({ at: t + i * 0.06, x0: x0 + o, x1: x1 + o, top: top + (i % 2) * 0.05 });
      }
    } else {
      // spread over the width, one after another a moment apart (a big wave comes as a quick volley)
      const step = n > 3 ? 0.16 : 0.28;
      for (let i = 0; i < n; i++) {
        const x0 = lane();
        let x1 = x0 + (rand() - 0.5) * 0.9 * w;
        x1 = clamp(x1, lo, hi);
        specs.push({ at: t + i * step * (0.6 + rand() * 0.8), x0, x1, top: 0.55 + rand() * 0.33 });
      }
    }
    for (const s of specs) this.queue.push({ ...s, kind: this.pickKind(), bomb: false });
    // a bomb: away from the fruit of the wave, on an arc of its own
    if (!this.calm && rand() < bombChance(t, this.cuts)) {
      const bombs = t > 75 && rand() < 0.3 ? 2 : 1;
      for (let b = 0; b < bombs; b++) {
        let x0 = lane(), tries = 0;
        while (tries++ < 12 && specs.some((s) => Math.abs(s.x0 - x0) < 0.28 * w)) x0 = lane();
        const x1 = clamp(x0 + (rand() - 0.5) * 0.5 * w, lo, hi);
        this.queue.push({ at: t + 0.15 + rand() * 0.35, x0, x1, top: 0.45 + rand() * 0.35, kind: 'bomb', bomb: true });
      }
    }
    this.queue.sort((a, b) => a.at - b.at);
    this.nextWave = t + gapAt(t, this.calm) + (n - 1) * 0.25;
  }

  // ---------- time ----------
  // dt: real seconds
  advance(dt) {
    if (this.over) { this.move(dt * timeScale(this.t, this.calm), true); return; }
    this.real += dt;
    const k = timeScale(this.t, this.calm), gdt = dt * k;
    this.t += gdt;
    // the next wave: when its time comes, or sooner once the field is empty
    if (!this.queue.length) {
      if (!this.things.length && this.nextWave - this.t > 0.45) this.nextWave = this.t + 0.45;
      if (this.t >= this.nextWave) this.wave();
    }
    let thrown = 0, bombs = 0;
    while (this.queue.length && this.queue[0].at <= this.t) {
      const q = this.queue.shift();
      this.spawn(q.kind, this.throwSpec(q.x0, q.x1, q.top), q.bomb);
      if (q.bomb) bombs++; else thrown++;
    }
    if (thrown || bombs) this.events.push({ type: 'throw', n: thrown, bombs });
    this.move(gdt, false);
    if (this.stroke && this.stroke.n && this.t - this.stroke.last > COMBO_GAP) this.endCombo();
  }
  move(gdt, quiet) {
    const g = this.g;
    for (let i = this.things.length - 1; i >= 0; i--) {
      const f = this.things[i];
      f.vy -= g * gdt; f.x += f.vx * gdt; f.y += f.vy * gdt; f.rot += f.vr * gdt;
      if (f.vy < 0 && f.y < -f.r - 0.05) {
        this.things.splice(i, 1);
        if (!f.bomb && !quiet && !this.over) this.miss(f);
      }
    }
    for (let i = this.halves.length - 1; i >= 0; i--) {
      const p = this.halves[i];
      p.vy -= g * gdt; p.x += p.vx * gdt; p.y += p.vy * gdt; p.rot += p.vr * gdt;
      if (p.y < -p.r * 2 - 0.1) this.halves.splice(i, 1);
    }
  }
  miss(f) {
    if (this.calm) { this.events.push({ type: 'drop', x: f.x, kind: f.kind }); return; }
    this.misses++;
    this.events.push({ type: 'miss', x: f.x, kind: f.kind, misses: this.misses });
    if (this.misses >= LIVES) this.end('misses');
  }
  end(by) {
    if (this.over) return;
    this.endCombo();
    this.over = true; this.overBy = by;
    this.queue.length = 0;
    this.events.push({ type: 'over', by, score: this.score });
  }

  // ---------- the blade ----------
  strokeStart() { this.endCombo(); this.stroke = { n: 0, last: this.t, x: 0, y: 0 }; }
  strokeEnd() { this.endCombo(); this.stroke = null; }
  endCombo() {
    const s = this.stroke;
    if (!s || !s.n) return;
    if (s.n >= COMBO_MIN && !this.over) {
      this.score += s.n;
      this.maxCombo = Math.max(this.maxCombo, s.n);
      this.events.push({ type: 'combo', n: s.n, bonus: s.n, x: s.x, y: s.y });
      this.checkRecord();
    }
    s.n = 0;
  }
  // the finger went from (x0, y0) to (x1, y1) in `dt` real seconds; returns the number of fruit cut
  blade(x0, y0, x1, y1, dt) {
    if (this.over) return 0;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 1e-6 || len / Math.max(dt, 1e-3) < MIN_SPEED) return 0;
    if (!this.stroke) this.strokeStart();
    const ux = dx / len, uy = dy / len;
    // what the segment crosses, in the order the blade meets it: a fruit before a bomb is cut, one after it is not
    const hits = [];
    for (const f of this.things) {
      if (f.bomb && this.calm) continue;
      const k = clamp(((f.x - x0) * ux + (f.y - y0) * uy), 0, len);   // the nearest point of the segment to the centre
      const px = x0 + ux * k, py = y0 + uy * k;
      if (Math.hypot(f.x - px, f.y - py) <= f.r * (f.bomb ? 0.82 : 1.08)) hits.push([k, f]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    let cut = 0;
    for (const [, f] of hits) {
      this.things.splice(this.things.indexOf(f), 1);
      if (f.bomb) {
        this.events.push({ type: 'bomb', x: f.x, y: f.y });
        this.end('bomb');
        return cut;
      }
      this.cutFruit(f, ux, uy);
      cut++;
    }
    return cut;
  }
  // the finger is held at (x, y), moving or not: cuts the fruit flying over it; returns how many
  hold(x, y) {
    if (this.over) return 0;
    let cut = 0;
    for (let i = this.things.length - 1; i >= 0; i--) {
      const f = this.things[i];
      if (f.bomb || Math.hypot(f.x - x, f.y - y) > f.r * 1.08) continue;
      if (!this.stroke) this.strokeStart();
      this.things.splice(i, 1);
      const v = Math.hypot(f.vx, f.vy);   // the fruit runs onto the blade: the cut goes along its flight
      if (v > 1e-6) this.cutFruit(f, -f.vx / v, -f.vy / v); else this.cutFruit(f, 1, 0);
      cut++;
    }
    return cut;
  }
  cutFruit(f, ux, uy) {
    const s = this.stroke;
    s.n++; s.last = this.t; s.x = f.x; s.y = f.y;
    this.score++; this.cuts++;
    const angle = Math.atan2(uy, ux), nx = -uy, ny = ux;
    for (const side of [1, -1]) {
      this.halves.push({
        kind: f.kind, side, r: f.r,
        x: f.x + nx * side * f.r * 0.12, y: f.y + ny * side * f.r * 0.12,
        vx: f.vx * 0.85 + nx * side * HALF_PUSH + ux * 0.08, vy: Math.max(f.vy * 0.6, -0.4) + ny * side * HALF_PUSH + 0.15,
        rot: angle + (side > 0 ? 0 : Math.PI), vr: side * (1.4 + this.rand() * 1.8),
      });
    }
    this.events.push({ type: 'cut', kind: f.kind, x: f.x, y: f.y, r: f.r, vx: f.vx, vy: f.vy, angle, n: s.n, score: this.score });
    if (!this.calm && this.cuts >= this.lifeAt) {
      this.lifeAt += LIFE_BACK;
      if (this.misses > 0) { this.misses--; this.events.push({ type: 'life', misses: this.misses }); }
    }
    this.checkRecord();
  }
  checkRecord() {
    if (!this.calm && !this.recorded && this.best > 0 && this.score > this.best) {
      this.recorded = true;
      this.events.push({ type: 'record', score: this.score });
    }
  }
}
