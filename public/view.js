// The drawing: the fruit and their halves, the bomb, the juice, the blade's cut and the little texts, all of cut paper
// (the pieces themselves are in paper.js). The rules are in core.js.
//
// - World to screen: S device pixels a unit, y up from the bottom edge. S = min(width, height / 1.7): a phone upright
//   is one unit wide, a phone on its side or a tablet shows more field around the same fruit size.
// - Every piece is painted once per layout into a sprite of its own (offscreen canvas) and only moved and turned in a
//   frame: a frame is a few dozen drawImage calls, no gradients or shadows made. A piece in the air has its shadow as
//   a second sprite, shifted to the lower right whatever its turn.
// - The blade cuts the backdrop: a dark slit with curled white edges along the last moments of the finger, behind the
//   fruit. Juice splashes bright and pales into the wall.
// - Two rows of paper waves stand in front at the bottom: the fruit jump out from behind them. The backdrop is on its
//   own canvas, painted once per layout.
import { FRUITS, R, BOMB_R } from './core.js';
import * as P from './paper.js';

const { TAU, LOOKS } = P;
const KINDS = Object.keys(FRUITS);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const FONT = '900 40px system-ui, -apple-system, "Segoe UI", sans-serif';

export function createView() {
  const v = { L: null, spr: {}, fx: { drops: [], splats: [], slashes: [], texts: [], booms: [], misses: [], smoke: [] }, trail: [], flash: 0 };

  // Safari keeps the memory of a dropped canvas until its size is zero
  const drop = (o) => { if (o instanceof HTMLCanvasElement) o.width = o.height = 0; else if (o && typeof o === 'object') Object.values(o).forEach(drop); };
  v.layout = (c, win, back) => {
    drop(v.spr); drop(v.hero);
    const W = c.W, H = c.H, S = Math.min(W, H / 1.7), u = S / 390;   // u: pixels a unit of paper.js's backdrop
    v.L = { W, H, S, u: c.dpr, w: W / S, h: H / S, top: (win.insets?.t || 0) * c.dpr, pu: u };
    const spr = { whole: {}, half: {}, juice: {}, stain: {}, drop: {} };
    const air = (draw, k, span) => { const img = P.sprite(draw, k, span); return { img, sh: P.castShadow(img, k), z: k }; };
    for (const kind of KINDS) {
      const k = (R * FRUITS[kind].r * S) / 40, J = LOOKS[kind].juice;
      spr.whole[kind] = air((g) => P.whole(g, kind), k, 66);
      spr.half[kind] = air((g) => P.halfFruit(g, kind), k, 48);
      const seeds = [7, 24, 41].map((s) => s + kind.length * 3), pale = P.mix(J, '#f0f2e6', 0.55);
      spr.juice[kind] = seeds.map((s) => P.sprite((g) => P.splash(g, J, s, 2), u, 70));
      spr.stain[kind] = seeds.map((s) => P.sprite((g) => P.splash(g, pale, s, 1.2), u, 70));
      spr.drop[kind] = P.sprite((g) => P.sheet(g, P.drop(9, 6), J, { edge: 0.6 }), u, 12);
    }
    const kb = (BOMB_R * S) / 40;
    spr.bomb = air(P.bomb, kb, 62);
    spr.spark = P.sprite(P.spark, kb * 0.6, 48);
    spr.bit = P.sprite((g) => P.sheet(g, P.circle(7, 7), '#ffc52e', { edge: 0.5 }), u, 9);
    spr.puff = P.sprite(P.puff, u, 44);
    spr.boom = [[5, 14, '#ffffff', '#ffe08a'], [9, 12, '#ffd23f', '#f04b32']].map(([s, n, a, b]) => P.sprite((g) => P.star(g, s, n, a, b), 3 * u, 48));
    spr.badge = P.sprite((g) => { g.scale(1.2, 1); P.sheet(g, P.splat(46, 4, 14), '#ffd23f', { z: 4, lit: true }); }, u, 78);
    spr.miss = P.sprite((g) => P.cross(g, 22, 6.5, '#e2404b', 3), u, 32);
    spr.waves = P.canvas(W, (P.WAVES + 14) * u);
    P.waves(spr.waves.getContext('2d'), W, u);
    v.spr = spr;
    v.hero = null;   // the home screen's bigger pieces, painted when it shows
    if (back) P.backdrop(back.ctx, W, H, u);
  };
  v.field = () => (v.L ? { w: v.L.w, h: v.L.h } : { w: 1, h: 2 });
  // CSS px on the page → field units
  v.toWorld = (px, py) => ({ x: (px * v.L.u) / v.L.S, y: (v.L.H - py * v.L.u) / v.L.S });
  v.clear = () => { for (const k of Object.keys(v.fx)) v.fx[k].length = 0; v.trail.length = 0; v.flash = 0; drop(v.hero); v.hero = null; };

  // the finger's trail: field units with the time
  v.point = (x, y, time) => { v.trail.push({ x, y, t: time }); if (v.trail.length > 90) v.trail.shift(); };
  v.lift = () => { if (v.trail.length) v.trail[v.trail.length - 1].end = true; };

  // ---------- reacting to the rules ----------
  v.onEvents = (g, events, time, word) => {
    const fx = v.fx;
    for (const e of events) {
      if (e.type === 'cut') {
        const big = e.r > 0.1, n = big ? 20 : 13;
        const cs = Math.cos(e.angle), sn = Math.sin(e.angle);
        for (let i = 0; i < n; i++) {
          const side = i % 2 ? 1 : -1, sp = rnd(0.25, 1.3), a = rnd(-0.9, 0.9);
          const dx = -sn * side * Math.cos(a) + cs * Math.sin(a), dy = cs * side * Math.cos(a) + sn * Math.sin(a);
          if (fx.drops.length > 200) fx.drops.shift();
          fx.drops.push({ x: e.x + dx * e.r * 0.5, y: e.y + dy * e.r * 0.5, vx: dx * sp + e.vx * 0.4, vy: dy * sp + e.vy * 0.3 + 0.25, s: rnd(0.4, 1.15) * (big ? 1.2 : 1), life: rnd(0.5, 1.0), age: 0, kind: e.kind });
        }
        if (fx.splats.length > 12) fx.splats.shift();
        fx.splats.push({ x: e.x, y: e.y, kind: e.kind, v: Math.floor(Math.random() * 3), rot: rnd(-0.4, 0.4), s: e.r / R, born: time });
        fx.slashes.push({ x: e.x, y: e.y, a: e.angle, r: e.r, born: time });
      } else if (e.type === 'combo') {
        fx.texts.push({ x: e.x, y: e.y + 0.12, text: `×${e.n}`, born: time });
      } else if (e.type === 'miss') {
        fx.misses.push({ x: e.x, born: time });
      } else if (e.type === 'bomb') {
        v.flash = 1;
        fx.booms.push({ x: e.x, y: e.y, born: time });
        for (let i = 0; i < 34; i++) {
          const a = Math.random() * TAU, sp = rnd(0.3, 1.8);
          fx.drops.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: rnd(0.4, 1.2), life: rnd(0.4, 1.0), age: 0 });
        }
        for (let i = 0; i < 9; i++) {
          const a = Math.random() * TAU;
          fx.smoke.push({ x: e.x + Math.cos(a) * 0.03, y: e.y + Math.sin(a) * 0.03, vx: Math.cos(a) * rnd(0.08, 0.32), vy: Math.sin(a) * rnd(0.08, 0.32) + 0.08, s: rnd(0.5, 0.9), rot: a, born: time, life: rnd(1.0, 1.7) });
        }
      } else if (e.type === 'record') {
        fx.texts.push({ x: g.w / 2, y: g.h * 0.72, text: word('record'), born: time, record: true });
      }
    }
  };

  // ---------- one frame ----------
  // an image centred at (x, y) in pixels
  const put = (ctx, img, x, y, rot = 0, sx = 1, sy = sx) => {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    ctx.setTransform(cs * sx, sn * sx, -sn * sy, cs * sy, x, y);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
  };
  const shadowOf = (ctx, p, x, y, rot, s = 1) => put(ctx, p.sh, x + 2.7 * p.z * s, y + 4.8 * p.z * s, rot, 2 * s);
  const piece = (ctx, p, x, y, rot, s = 1) => { shadowOf(ctx, p, x, y, rot, s); put(ctx, p.img, x, y, rot, s); };
  const start = (ctx) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, v.L.W, v.L.H); };
  const front = (ctx) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(v.spr.waves, 0, v.L.H - v.spr.waves.height); };

  v.draw = (c, g, { time, dt, hint = false } = {}) => {
    const { ctx } = c, { S, H, W, pu } = v.L, fx = v.fx, spr = v.spr;
    const X = (x) => x * S, Y = (y) => H - y * S;
    start(ctx);

    // juice on the wall: it splashes in bright, pales, stays a while and fades
    for (let i = fx.splats.length - 1; i >= 0; i--) {
      const s = fx.splats[i], age = time - s.born;
      if (age > 4.2) { fx.splats.splice(i, 1); continue; }
      const sc = (0.6 + 0.4 * Math.min(1, age / 0.08)) * Math.min(1.45, s.s) * 1.1, fresh = clamp(1 - (age - 0.35) / 0.5, 0, 1);
      ctx.globalAlpha = age < 2.8 ? 1 : 1 - (age - 2.8) / 1.4;
      if (fresh < 1) put(ctx, spr.stain[s.kind][s.v], X(s.x), Y(s.y), s.rot, sc);
      if (fresh > 0) { ctx.globalAlpha = fresh; put(ctx, spr.juice[s.kind][s.v], X(s.x), Y(s.y), s.rot, sc); }
    }
    ctx.globalAlpha = 1;
    drawTrail(ctx, time, X, Y);

    // fruit and bombs in the air
    for (const f of g.things) {
      if (!f.bomb) { piece(ctx, spr.whole[f.kind], X(f.x), Y(f.y), f.rot); continue; }
      const rot = Math.sin(f.rot) * 0.4, k = (f.r * S) / 40;   // a bomb rocks, it does not spin: the fuse stays up
      const tx = P.FUSE[0] * k, ty = P.FUSE[1] * k, cs = Math.cos(rot), sn = Math.sin(rot);
      const sx = X(f.x) + tx * cs - ty * sn, sy = Y(f.y) + tx * sn + ty * cs;
      piece(ctx, spr.bomb, X(f.x), Y(f.y), rot);
      put(ctx, spr.spark, sx, sy, Math.floor(time * 12) * 0.9, 0.9 + 0.25 * Math.sin(time * 22));   // (it flickers in steps, like paper swapped)
      if (dt > 0 && Math.random() < 0.3 && fx.drops.length < 200) fx.drops.push({ x: sx / S, y: (H - sy) / S, vx: rnd(-0.3, 0.3), vy: rnd(0, 0.4), s: rnd(0.2, 0.45), life: rnd(0.2, 0.4), age: 0 });
    }
    for (const p of g.halves) piece(ctx, spr.half[p.kind], X(p.x), Y(p.y), -p.rot);
    ctx.globalAlpha = 1;

    // drops of juice, the round end first, and a bomb's bits (no kind)
    const gk = g.g * 0.75;
    for (let i = fx.drops.length - 1; i >= 0; i--) {
      const d = fx.drops[i];
      d.age += dt;
      if (d.age > d.life) { fx.drops.splice(i, 1); continue; }
      d.vy -= gk * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      const k = Math.min(1, (1 - d.age / d.life) * 2.5);
      put(ctx, d.kind ? spr.drop[d.kind] : spr.bit, X(d.x), Y(d.y), Math.atan2(-d.vy, d.vx) + Math.PI, d.s * k);
    }
    for (let i = fx.smoke.length - 1; i >= 0; i--) {
      const s = fx.smoke[i], age = time - s.born;
      if (age > s.life) { fx.smoke.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt;
      const k = age / s.life;
      ctx.globalAlpha = Math.min(1, (1 - k) * 2);
      put(ctx, spr.puff, X(s.x), Y(s.y), s.rot, s.s * (0.7 + k));
    }
    ctx.globalAlpha = 1;
    // a bomb's burst: two stars, one after the other
    for (let i = fx.booms.length - 1; i >= 0; i--) {
      const b = fx.booms[i], age = time - b.born;
      if (age > 0.7) { fx.booms.splice(i, 1); continue; }
      spr.boom.forEach((img, j) => {
        const k = clamp((age - j * 0.06) / 0.5, 0, 1);
        if (!k || k >= 1) return;
        ctx.globalAlpha = Math.min(1, (1 - k) * 2);
        put(ctx, img, X(b.x), Y(b.y), j * 0.5 + k * 0.3, (0.3 + 1.1 * (1 - (1 - k) ** 3)) * (j ? 0.75 : 1.1));
      });
    }
    // the slash across a cut fruit
    for (let i = fx.slashes.length - 1; i >= 0; i--) {
      const s = fx.slashes[i], k = (time - s.born) / 0.18;
      if (k > 1) { fx.slashes.splice(i, 1); continue; }
      const len = s.r * S * (1.6 + k * 0.8), w = s.r * S * 0.14 * (1 - k), cs = Math.cos(s.a), sn = -Math.sin(s.a);
      ctx.setTransform(cs, sn, -sn, cs, X(s.x), Y(s.y));
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(-len, 0); ctx.quadraticCurveTo(0, -w, len, 0); ctx.quadraticCurveTo(0, w, -len, 0); ctx.fill();
    }
    front(ctx);
    if (hint) drawHint(ctx, time, g, X, Y, S);

    // misses: a red cross where a fruit fell out
    for (let i = fx.misses.length - 1; i >= 0; i--) {
      const m = fx.misses[i], age = time - m.born;
      if (age > 1.1) { fx.misses.splice(i, 1); continue; }
      const pop = 0.6 + 0.4 * Math.min(1, age / 0.15) + 0.2 * Math.sin(Math.min(1, age / 0.25) * Math.PI), half = 34 * pu;
      ctx.globalAlpha = age > 0.7 ? 1 - (age - 0.7) / 0.4 : 1;
      put(ctx, spr.miss, clamp(X(m.x), half, W - half), H - 44 * pu, 0, pop);
    }
    for (let i = fx.texts.length - 1; i >= 0; i--) {
      const t = fx.texts[i], age = time - t.born, life = t.record ? 1.8 : 1.1;
      if (age > life) { fx.texts.splice(i, 1); continue; }
      drawText(ctx, t, age, life, X, Y);
    }
    ctx.globalAlpha = 1;
    if (v.flash > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(255,250,240,${v.flash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
      v.flash = Math.max(0, v.flash - dt * 2.2);
    }
  };

  // a combo: a yellow star with the number; a record: a ribbon with the words
  function drawText(ctx, t, age, life, X, Y) {
    const { W, H, pu, top } = v.L;
    const pop = age < 0.25 ? 0.4 + 0.7 * Math.sin((age / 0.25) * Math.PI * 0.6) : 1;
    ctx.globalAlpha = age > life - 0.3 ? Math.max(0, (life - age) / 0.3) : 1;
    ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = t.record ? ctx.measureText(t.text).width / 2 + 34 : 0;
    const k = pu * pop * (t.record ? Math.min(0.9, (W / pu - 24) / (2 * w)) : 1), m = t.record ? w * k : 62 * pu;
    const x = clamp(X(t.x), m, Math.max(m, W - m)), y = clamp(Y(t.y + age * 0.05), top + 130 * pu, H - 60 * pu);
    if (t.record) {
      const band = [[-w, -31], [w, -31], [w - 14, 0], [w, 31], [-w, 31], [-w + 14, 0]];
      ctx.setTransform(k, 0, 0, k, x + 3 * k, y + 6 * k); ctx.fillStyle = 'rgba(22,48,58,.25)'; P.trace(ctx, band); ctx.fill();
      ctx.setTransform(k, 0, 0, k, x, y); ctx.fillStyle = '#ffd23f'; P.trace(ctx, band); ctx.fill();
    } else {
      put(ctx, v.spr.badge, x, y, -0.12, pop);
      ctx.setTransform(k, -0.12 * k, 0.12 * k, k, x, y);
    }
    ctx.fillStyle = P.INK; ctx.fillText(t.text, 0, 2);
  }

  // ---------- the blade ----------
  // the slit: along the last moments of the finger, widest in the middle, closing from the tail
  const TRAIL = 0.24;
  const pts = [], left = [], right = [];
  function drawTrail(ctx, time, X, Y) {
    const tr = v.trail;
    while (tr.length && time - tr[0].t > TRAIL) tr.shift();
    // a lifted finger ends the slit: only the points from its last touch on are one
    let from = 0;
    for (let i = 0; i < tr.length - 1; i++) if (tr[i].end) from = i + 1;
    if (from) tr.splice(0, from);
    if (tr.length < 2) return;
    // smooth it: Catmull-Rom, 3 points a span
    pts.length = 0;
    for (let i = 0; i < tr.length - 1; i++) {
      const p0 = tr[Math.max(0, i - 1)], p1 = tr[i], p2 = tr[i + 1], p3 = tr[Math.min(tr.length - 1, i + 2)];
      for (let k = 0; k < 3; k++) {
        const t = k / 3, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        pts.push([X(f(p0.x, p1.x, p2.x, p3.x)), Y(f(p0.y, p1.y, p2.y, p3.y))]);
      }
    }
    const last = tr[tr.length - 1];
    pts.push([X(last.x), Y(last.y)]);
    slit(ctx, pts, Math.max(0, 1 - (time - last.t) / TRAIL));
  }
  function slit(ctx, line, open) {
    const n = line.length - 1, pu = v.L.pu;
    let len = 0;
    for (let i = 1; i <= n; i++) len += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const wide = Math.min(8.5 * pu, len * 0.09) * open;   // (a short one stays slim)
    if (wide < 0.3) return;
    const ribbon = (kl, kr, col, dx = 0, dy = 0) => {
      left.length = right.length = 0;
      for (let i = 0; i <= n; i++) {
        const a = line[Math.max(0, i - 1)], b = line[Math.min(n, i + 1)], p = line[i];
        const ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, w = wide * Math.sin(Math.PI * Math.min(1, (i / n) * 0.94 + 0.03)) ** 0.7;
        left.push(p[0] - (ey / l) * w * kl + dx, p[1] + (ex / l) * w * kl + dy);
        right.push(p[0] + (ey / l) * w * kr + dx, p[1] - (ex / l) * w * kr + dy);
      }
      ctx.beginPath();
      for (let i = 0; i <= n; i++) ctx.lineTo(left[i * 2], left[i * 2 + 1]);
      for (let i = n; i >= 0; i--) ctx.lineTo(right[i * 2], right[i * 2 + 1]);
      ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ribbon(1.9, 1.9, 'rgba(22,48,58,.2)', 1.6 * pu, 3.2 * pu);
    ribbon(1.95, 1.75, '#fffdf6');
    ribbon(1, 1, '#0d2c34');
    ribbon(0.95, 0.45, '#1b4b56');
  }

  // the first runs: a ghost finger swipes across the first fruit
  function drawHint(ctx, time, g, X, Y, S) {
    const f = g.things.find((t) => !t.bomb);
    if (!f) return;
    const k = (time * 0.9) % 1, x0 = f.x - 0.3, x1 = f.x + 0.3;
    const x = x0 + (x1 - x0) * k, y = f.y + 0.12 - 0.24 * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9;
    ctx.strokeStyle = P.INK; ctx.lineWidth = 0.012 * S; ctx.lineCap = 'round';
    ctx.setLineDash([0.02 * S, 0.025 * S]);
    ctx.beginPath(); ctx.moveTo(X(x0), Y(f.y + 0.12)); ctx.lineTo(X(x), Y(y)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = P.WHITE; ctx.lineWidth = 0.009 * S;
    ctx.beginPath(); ctx.arc(X(x), Y(y), 0.042 * S, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // ---------- the home screen ----------
  // box: the room between the name and the play button, CSS px. In the middle a fruit comes, a swipe cuts it, the
  // halves hang apart, then the next one; round it others hang, and three look out from behind the waves.
  const ACT = 3.6, CUT = 0.9, ORDER = ['melon', 'orange', 'kiwi', 'plum', 'lemon', 'peach'];
  v.drawHome = (c, time, box) => {
    const { ctx } = c, { W, H, u, pu } = v.L;
    start(ctx);
    let bw = box.width * u, bh = box.height * u, cx = box.left * u + bw / 2, cy = box.top * u + bh / 2;
    if (bh < 120 * u && W > H) { bw = W * 0.34; bh = H * 0.62; cx = W * 0.21; cy = H * 0.42; }   // a phone on its side: to the left of the buttons
    const k = Math.min(bw / 390, bh / 235, 2.2 * pu);   // pixels a unit of the picture (390 by 235)
    if (k > 0.35 * u) {
      if (!v.hero || v.hero.k !== k) {
        const air = (draw, s, span) => { const img = P.sprite(draw, s, span); return { img, sh: P.castShadow(img, s), z: s }; };
        // (each painted when first shown: all at once is a visible hitch)
        const lazy = (make) => { const got = {}; return { got, of: (kind) => (got[kind] ??= make(kind)) }; };
        drop(v.hero);
        v.hero = {
          k, whole: lazy((kind) => air((g) => P.whole(g, kind), 1.6 * k, 66)), half: lazy((kind) => air((g) => P.halfFruit(g, kind), 1.6 * k, 48)),
          juice: lazy((kind) => P.sprite((g) => P.splash(g, P.mix(LOOKS[kind].juice, P.BACK, 0.35), 24, 2), 2.1 * k, 70)), apple: air((g) => P.whole(g, 'apple'), 0.93 * k, 66),
        };
      }
      const h = v.hero, bob = (i) => Math.sin(time * 1.3 + i * 1.9);
      const around = (p, x, y, rot, i, s = 1) => piece(ctx, p, cx + x * k, cy + (y + bob(i) * 4) * k, rot + bob(i + 1) * 0.06, s);
      const pair = (kind, x, y, rot, r, i) => { const s = r / 64, d = r * 0.3; around(h.half.of(kind), x + Math.sin(rot) * d, y - Math.cos(rot) * d, rot - 0.16, i, s); around(h.half.of(kind), x - Math.sin(rot) * d, y + Math.cos(rot) * d, rot + Math.PI + 0.16, i, s); };
      const n = Math.floor(time / ACT + 0.4), t = time + 0.4 * ACT - n * ACT, kind = ORDER[n % ORDER.length], out = clamp((t - ACT + 0.3) / 0.3, 0, 1);   // (the first picture is a cut fruit)
      const a = -0.42, cs = Math.cos(a), sn = Math.sin(a);
      if (t > CUT) {
        ctx.globalAlpha = 1 - out;
        put(ctx, h.juice.of(kind), cx, cy, 0.2, 0.6 + 0.4 * Math.min(1, (t - CUT) / 0.1));
        ctx.globalAlpha = 1;
      }
      pair(kind === 'orange' ? 'melon' : 'orange', -138, -8, -0.6, 36, 1);
      pair(kind === 'kiwi' ? 'plum' : 'kiwi', 140, -52, 0.3, 32, 2);
      around(h.apple, 134, 62, 0.3, 3); around(h.whole.of('lemon'), -118, 84, -0.5, 4, 0.52);
      const sw = clamp((t - CUT + 0.1) / 0.16, 0, 1), gone = clamp((t - CUT - 0.25) / 0.35, 0, 1);
      if (sw > 0 && gone < 1) {
        const line = [];
        for (let i = 0; i <= 24; i++) { const q = (-1 + (2 * sw * i) / 24) * 150 * k; line.push([cx + cs * q, cy + sn * q - Math.cos(q / (100 * k)) * 6 * k]); }
        slit(ctx, line, 1 - gone);
      }
      if (t < CUT) { const s = Math.min(1, t / 0.3); piece(ctx, h.whole.of(kind), cx, cy + bob(0) * 3 * k, 0.1 + bob(5) * 0.08, s * (1 + 0.25 * Math.sin(s * Math.PI))); }
      else {
        const q = 1 - (1 - Math.min(1, (t - CUT) / 0.4)) ** 3, d = (4 + 22 * q) * k, s = 1 - out, y = cy + bob(0) * 3 * k * q;
        if (s > 0) { piece(ctx, h.half.of(kind), cx + sn * d, y - cs * d, a - 0.16 * q, s); piece(ctx, h.half.of(kind), cx - sn * d, y + cs * d, a + Math.PI + 0.16 * q, s); }
      }
    }
    // those behind the waves
    const spots = [[0.19, 'peach'], [0.5, 'melon'], [0.79, 'plum']];
    spots.forEach(([x, kind], i) => piece(ctx, v.spr.whole[kind], W * x, H - (kind === 'melon' ? 46 : 62) * pu + Math.sin(time * 1.1 + i * 2) * 5 * pu, 0.2 - i * 0.2 + Math.sin(time * 0.9 + i) * 0.08, 1.2));
    front(ctx);
  };

  return v;
}
