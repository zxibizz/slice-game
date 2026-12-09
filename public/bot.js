// A player for the tests, the home screen's demo and ?bot: it moves a finger the way a person would — waits a moment
// after a throw, then swipes through a fruit (through two or three when they are close), keeps away from bombs, and
// rests a little between swipes. `skill` — the share of fruit it means to cut (the rest it lets fall); `clumsy` — the
// chance it swipes through a bomb anyway; `react` — seconds of real time before it goes for a fresh fruit; `rest` —
// seconds between swipes. step(game, dt) → the finger: { down, x, y } (field units), or null when it is up.
import { rng, timeScale } from './core.js';

export function makeBot({ skill = 0.95, clumsy = 0.03, react = 0.3, rest = 0.15, seed = 7 } = {}) {
  const rand = rng(seed);
  const wants = new Map();   // fruit id → { cut: bool, seen: real time first seen }
  const bombsOk = new Map(); // bomb id → true if the bot will (clumsily) not mind it
  let path = null, at = 0, wait = 0, clock = 0;
  const near = (x0, y0, x1, y1, px, py) => {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l2));
    return Math.hypot(px - x0 - dx * k, py - y0 - dy * k);
  };
  function plan(g) {
    const targets = [];
    for (const f of g.things) {
      if (f.bomb) { if (!bombsOk.has(f.id)) bombsOk.set(f.id, rand() < clumsy); continue; }
      let w = wants.get(f.id);
      if (!w) { w = { cut: rand() < skill, seen: clock }; wants.set(f.id, w); }
      if (!w.cut || clock - w.seen < react || f.y < 0.12 * g.h) continue;
      if (f.vy > 0.6 * Math.sqrt(2 * g.g * 0.72 * g.h) && f.y < 0.3 * g.h) continue;   // still rising fast and low
      targets.push(f);
    }
    if (!targets.length) return null;
    // the one about to fall out first, and any close to it
    targets.sort((a, b) => (a.vy < 0 ? a.y : a.y + 2) - (b.vy < 0 ? b.y : b.y + 2));
    const t0 = targets[0];
    const group = targets.filter((f) => Math.hypot(f.x - t0.x, f.y - t0.y) < 0.32);
    let cx = 0, cy = 0;
    for (const f of group) { cx += f.x; cy += f.y; }
    cx /= group.length; cy /= group.length;
    let dir = Math.atan2(-0.6, 1);
    if (group.length > 1) {
      const far = group.reduce((a, f) => (Math.hypot(f.x - t0.x, f.y - t0.y) > Math.hypot(a.x - t0.x, a.y - t0.y) ? f : a), group[0]);
      dir = Math.atan2(far.y - t0.y, far.x - t0.x);
      cx = (t0.x + far.x) / 2; cy = (t0.y + far.y) / 2;
    }
    const half = 0.2 + (group.length > 1 ? Math.hypot(cx - t0.x, cy - t0.y) : 0);
    for (let i = 0; i < 10; i++) {
      const a = dir + (i === 0 ? 0 : (rand() - 0.5) * Math.PI);
      const x0 = cx - Math.cos(a) * half, y0 = cy - Math.sin(a) * half, x1 = cx + Math.cos(a) * half, y1 = cy + Math.sin(a) * half;
      // where each bomb will be while the swipe runs (it lasts about 0.13 s)
      const safe = g.things.every((b) => {
        if (!b.bomb || bombsOk.get(b.id)) return true;
        for (let k = 0; k <= 3; k++) {
          const s = k * 0.06 * timeScale(g.t, g.calm);
          if (near(x0, y0, x1, y1, b.x + b.vx * s, b.y + b.vy * s - 0.5 * g.g * s * s) < b.r + 0.08) return false;
        }
        return true;
      });
      if (!safe) continue;
      const n = 6, pts = [];
      for (let k = 0; k <= n; k++) pts.push([x0 + (x1 - x0) * (k / n), y0 + (y1 - y0) * (k / n)]);
      return pts;
    }
    return null;
  }
  return function step(g, dt) {
    clock += dt;
    if (path) {
      at += dt;
      const i = Math.min(path.length - 1, Math.floor(at / 0.018));
      if (at > path.length * 0.018) { path = null; wait = rest * (0.6 + rand() * 0.8); return null; }
      return { down: true, x: path[i][0], y: path[i][1] };
    }
    if ((wait -= dt) > 0 || g.over) return null;
    path = plan(g);
    at = 0;
    if (wants.size > 200) for (const id of wants.keys()) if (!g.things.some((f) => f.id === id)) wants.delete(id);
    if (bombsOk.size > 50) for (const id of bombsOk.keys()) if (!g.things.some((f) => f.id === id)) bombsOk.delete(id);
    return path ? { down: true, x: path[0][0], y: path[0][1] } : null;
  };
}

// Drives a game with a bot the way the page drives it with a finger: a stroke from finger down to up, a blade
// segment between finger positions. Returns the finger (for the trail) or null.
export function botDriver(bot) {
  let prev = null;
  return function drive(g, dt) {
    const f = bot(g, dt);
    if (!f) { if (prev) { g.strokeEnd(); prev = null; } return null; }
    if (!prev) g.strokeStart();
    else g.blade(prev.x, prev.y, f.x, f.y, dt);
    prev = f;
    return f;
  };
}
