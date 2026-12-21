// Cut paper: the sheets everything in the game is made of, and the fruit, the bomb, the juice and the backdrop built
// from them. Pieces are drawn round (0, 0) in units where a common fruit's radius is 40, y down; view.js paints each
// once into a sprite at the size it needs and moves only the sprites.
//
// A piece that turns in flight has the same pale rim all round and no shadow of its own: its shadow is a second
// sprite, always to the lower right (castShadow). What stands still (the backdrop, the waves) is lit from the upper left.

export const TAU = Math.PI * 2;
export const INK = '#1f3440', WHITE = '#fffaf0', BACK = '#bfe3df', SHADE = 'rgba(22,48,58,.36)';
export const LOOKS = {
  melon:  { skin: '#2f8f5b', stripe: '#1d6a45', pith: '#dff2c4', flesh: '#f2545b', seed: '#3a1d24', juice: '#f2545b' },
  orange: { skin: '#f5842b', stripe: '#e26d14', pith: '#fff0d2', flesh: '#ffa63d', juice: '#ff9a2e' },
  lemon:  { skin: '#fbcb35', stripe: '#eab51c', pith: '#fff8da', flesh: '#ffe16a', juice: '#ffd93d' },
  apple:  { skin: '#dd3b46', stripe: '#c22a3a', pith: '#fff3d6', flesh: '#fff3d6', seed: '#6b3a1e', juice: '#ffeebf' },
  kiwi:   { skin: '#94683f', stripe: '#7c5330', pith: '#a9d65b', flesh: '#86c440', seed: '#26301a', juice: '#8fce45' },
  plum:   { skin: '#7a4aa0', stripe: '#643889', pith: '#f59a4c', flesh: '#ffc45c', seed: '#8a4f2a', juice: '#b06ad0' },
  peach:  { skin: '#ffa27a', stripe: '#f47f62', pith: '#ffd27a', flesh: '#ffc15c', seed: '#a55432', juice: '#ffb066' },
};

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
// a small random source: the same shapes every time
export const seeded = (s) => () => ((s = (s * 16807 + 11) % 2147483647) / 2147483647);
export function mix(a, b, k) {
  const v = (s, i) => parseInt(s.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => Math.round(v(a, i) + (v(b, i) - v(a, i)) * k).toString(16).padStart(2, '0')).join('');
}

// ---------- shapes: lists of points ----------
const bump = (a, at, w) => { const d = Math.atan2(Math.sin(a - at), Math.cos(a - at)); return Math.exp(-((d / w) ** 2)); };
const UP = -Math.PI / 2;
function radius(kind, a) {
  const el = (x, y) => 1 / Math.hypot(Math.cos(a) / x, Math.sin(a) / y);
  switch (kind) {
    case 'apple': return el(1.03, 0.97) * (1 - 0.3 * bump(a, UP, 0.3) - 0.07 * bump(a, -UP, 0.25) + 0.05 * bump(a, UP - 0.75, 0.4) + 0.05 * bump(a, UP + 0.75, 0.4));
    case 'peach': return el(1.02, 0.98) * (1 - 0.13 * bump(a, UP + 0.1, 0.18) + 0.05 * bump(a, -UP, 0.3));
    case 'lemon': return el(1.0, 0.82) * (1 + 0.24 * bump(a, 0, 0.2) + 0.2 * bump(a, Math.PI, 0.18));
    case 'kiwi': return el(1.08, 0.9);
    case 'plum': return el(0.93, 1.08) * (1 - 0.05 * bump(a, UP + 0.2, 0.15));
    default: return 1;
  }
}
const ring = (n, f) => Array.from({ length: n }, (_, i) => { const a = (i * TAU) / n, d = f(a, i); return [Math.cos(a) * d, Math.sin(a) * d]; });
const outline = (kind, r) => ring(72, (a) => radius(kind, a) * r);
export const circle = (r, n = 72) => ring(n, () => r);
// half of a round section, the straight side on y = 0, the rest above it
const half = (r, sy = 1, n = 36) => Array.from({ length: n + 1 }, (_, i) => { const a = (i * Math.PI) / n; return [Math.cos(a) * r, -Math.sin(a) * r * sy]; });
export function splat(r, seed, arms = 9) {
  const R = seeded(seed), A = Array.from({ length: arms }, (_, i) => ({ a: ((i + R() * 0.6) * TAU) / arms, l: 0.25 + R() * 0.75, w: 0.15 + R() * 0.07 }));
  return ring(120, (a) => { let d = 0.55; for (const m of A) d += m.l * 0.55 * bump(a, m.a, m.w); return d * r; });
}
export const drop = (l, w) => ring(24, () => 1).map(([x, y]) => [x * l - l * 0.1, y * w * (1 - x) * 0.62]);   // the round end is on the left
export function leafShape(l) {
  const o = [];
  for (let i = 0; i <= 12; i++) o.push([(i / 12) * l, -Math.sin((i / 12) * Math.PI) * l * 0.3]);
  for (let i = 11; i > 0; i--) o.push([(i / 12) * l, Math.sin((i / 12) * Math.PI) * l * 0.24]);
  return o;
}

// ---------- a sheet ----------
let grain = null;   // the paper's own grain: specks and fibres, one tile
function grainOf(g) {
  if (grain) return grain;
  const c = canvas(220, 220), x = c.getContext('2d'), R = seeded(5);
  for (let i = 0; i < 5200; i++) { x.fillStyle = R() < 0.5 ? `rgba(60,40,20,${R() * 0.07})` : `rgba(255,255,255,${R() * 0.16})`; x.fillRect(R() * 220, R() * 220, 1 + R() * 1.6, 1 + R()); }
  for (let i = 0; i < 90; i++) {
    const a = R() * TAU, px = R() * 220, py = R() * 220;
    x.strokeStyle = R() < 0.5 ? 'rgba(60,40,20,.06)' : 'rgba(255,255,255,.14)'; x.lineWidth = 0.7;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + 6, py + 4, px + Math.cos(a) * 14, py + Math.sin(a) * 14); x.stroke();
  }
  return (grain = g.createPattern(c, 'repeat'));
}
export function trace(g, pts) { g.beginPath(); for (let i = 0; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
export function at(g, x, y, rot, f) { g.save(); g.translate(x, y); g.rotate(rot); f(); g.restore(); }
function inside(g, pts, f) { g.save(); trace(g, pts); g.clip(); f(); g.restore(); }
// z: how high it lies over what is under it (its shadow); edge: the pale cut edge; lit: the light from the upper left
export function sheet(g, pts, col, { z = 0, edge = 0.8, lit = false } = {}) {
  const m = g.getTransform(), k = Math.hypot(m.a, m.b);   // (a shadow is in pixels, whatever the scale)
  g.save();
  trace(g, pts);
  if (z) { g.shadowColor = SHADE; g.shadowBlur = z * 1.6 * k; g.shadowOffsetX = z * 0.45 * k; g.shadowOffsetY = z * 0.8 * k; }
  g.fillStyle = col; g.fill();
  g.shadowColor = 'transparent';
  g.clip();
  g.fillStyle = grainOf(g); g.fill();
  if (edge) {
    g.lineWidth = 2.4 * edge; g.strokeStyle = 'rgba(255,255,255,.5)';
    if (lit) {
      g.translate(0.7, 0.85); trace(g, pts); g.stroke();
      g.translate(-1.05, -1.3); g.strokeStyle = 'rgba(30,20,30,.13)'; trace(g, pts);
    }
    g.stroke();
  }
  g.restore();
}

// ---------- the fruit ----------
function leaf(g, x, y, l, rot) {
  at(g, x, y, rot, () => {
    sheet(g, leafShape(l), '#3f9a4f', { z: 1.5 });
    g.strokeStyle = '#2b7a3c'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(3, 0); g.lineTo(l * 0.85, -0.5); g.stroke();
  });
}
export function whole(g, kind) {
  const r = 40, c = LOOKS[kind], o = outline(kind, r);
  if (kind === 'apple' || kind === 'peach' || kind === 'plum') { const w = r * 0.07; sheet(g, [[-w, -r * 0.6], [w * 0.4, -r * 1.12], [w * 2.6, -r * 1.15], [w * 1.4, -r * 0.6]], '#6d4526'); }
  sheet(g, o, c.skin);
  inside(g, o, () => {
    if (kind === 'melon') {
      for (let i = -2; i <= 2; i++) {
        const l = [], q = [];
        for (let j = 0; j <= 14; j++) {
          const y = -r + (2 * r * j) / 14, s = Math.sqrt(Math.max(0, 1 - (y / r) ** 2)), x = Math.sin(i * 0.55) * r * s, w = r * 0.1 * (0.4 + s) + (j % 2 ? 2 : -1);
          l.push([x - w, y]); q.unshift([x + w, y]);
        }
        sheet(g, [...l, ...q], c.stripe, { z: 1, edge: 0.4 });
      }
    } else {
      // the shaded side: a second, darker sheet
      const s = [];
      for (let i = 0; i <= 30; i++) { const a = -0.9 + (i / 30) * 2.9; s.push([Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4]); }
      for (let i = 30; i >= 0; i--) { const a = -0.9 + (i / 30) * 2.9; s.push([Math.cos(a) * r * 0.86 - r * 0.12, Math.sin(a) * r * 0.86 - r * 0.12]); }
      sheet(g, s, c.stripe, { z: 1.2, edge: 0.4 });
    }
    const R = seeded(9);
    if (kind === 'orange' || kind === 'lemon') {
      g.fillStyle = 'rgba(255,255,255,.42)';
      for (let i = 0; i < 9; i++) { const a = R() * TAU, d = R() * r * 0.7; g.beginPath(); g.arc(Math.cos(a) * d - r * 0.1, Math.sin(a) * d - r * 0.1, r * 0.035, 0, TAU); g.fill(); }
    } else if (kind === 'kiwi') {
      g.strokeStyle = 'rgba(255,235,200,.45)'; g.lineWidth = 1.3;
      for (let i = 0; i < 22; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r * 0.85, x = Math.cos(a) * d, y = Math.sin(a) * d; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y + 2.4); g.stroke(); }
    } else if (kind === 'peach') {
      g.strokeStyle = '#d9624c'; g.lineWidth = r * 0.06;
      g.beginPath(); g.moveTo(r * 0.08, -r); g.bezierCurveTo(-r * 0.4, -r * 0.4, -r * 0.3, r * 0.2, -r * 0.1, r * 0.45); g.stroke();
    }
  });
  // the highlight: a slip of white paper
  if (kind !== 'kiwi' && kind !== 'melon') at(g, -r * 0.42, -r * 0.4, -0.75, () => { g.globalAlpha = 0.85; sheet(g, half(r * 0.2, 0.45), '#fff6e4', { edge: 0 }); g.globalAlpha = 1; });
  if (kind === 'apple' || kind === 'peach') leaf(g, r * 0.1, -r * 0.92, r * 0.72, -0.4);
  if (kind === 'orange') leaf(g, 0, -r * 0.92, r * 0.6, -0.5);
}
// the upper half, its cut side on y = 0 (the other one is the same, turned round)
export function halfFruit(g, kind) {
  const r = 40, c = LOOKS[kind], o = half(r);
  sheet(g, o, c.skin);
  if (kind === 'melon') inside(g, o, () => { for (let i = 0; i < 9; i++) { const a = -((i + 0.5) * Math.PI) / 9; at(g, Math.cos(a) * r, Math.sin(a) * r, a, () => { g.fillStyle = c.stripe; g.fillRect(-r * 0.12, -r * 0.06, r * 0.2, r * 0.12); }); } });
  const layer = (k, col, sy = 1, z = 1) => { g.save(); g.translate(0, -0.8); sheet(g, half(r * k, sy), col, { z, edge: 0.6 }); g.restore(); };
  layer(0.9, c.pith);
  if (kind === 'orange' || kind === 'lemon') {
    for (let i = 0; i < 5; i++) {
      const a0 = -(i * Math.PI) / 5 - 0.05, a1 = -((i + 1) * Math.PI) / 5 + 0.05, m = (a0 + a1) / 2, p = [[Math.cos(m) * r * 0.1, Math.sin(m) * r * 0.1 - 1.5]];
      for (let j = 0; j <= 8; j++) { const a = a0 + ((a1 - a0) * j) / 8, e = j === 0 || j === 8 ? 0.76 : 0.8; p.push([Math.cos(a) * r * e, Math.sin(a) * r * e - 1.5]); }
      sheet(g, p, c.flesh, { z: 1, edge: 0.5 });
    }
    return;
  }
  layer(kind === 'melon' ? 0.82 : 0.84, c.flesh);
  if (kind === 'melon') {
    for (const [a, d] of [[0.3, 0.58], [0.85, 0.6], [1.4, 0.58], [1.95, 0.61], [2.5, 0.58], [2.95, 0.6], [0.75, 0.3], [1.6, 0.27], [2.4, 0.3]])
      at(g, Math.cos(a) * r * d, -Math.sin(a) * r * d - 2, Math.PI - a, () => sheet(g, drop(r * 0.075, r * 0.06), c.seed, { z: 0.6, edge: 0.2 }));
  } else if (kind === 'kiwi') {
    layer(0.28, '#f3f6d8', 0.8, 0.6);
    g.fillStyle = c.seed;
    for (let i = 0; i < 9; i++) { const a = -((i + 0.5) * Math.PI) / 9; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.4, r * 0.06, r * 0.03, a, 0, TAU); g.fill(); }
  } else if (kind === 'apple') {
    layer(0.3, '#f1dba0', 0.7, 0.6);
    for (const x of [-0.12, 0.12]) at(g, x * r, -r * 0.1, -Math.PI / 2, () => sheet(g, drop(r * 0.08, r * 0.06), c.seed, { z: 0.4, edge: 0.2 }));
  } else layer(0.34, c.seed, 0.85, 0.8);   // a stone
}

// ---------- the bomb ----------
export const FUSE = [32, -55.2];   // where its spark sits
// a black cog with a white cross: another silhouette and another colour than any fruit
export function bomb(g) {
  const r = 40;
  sheet(g, [[r * 0.35, -r * 0.8], [r * 0.62, -r * 1.3], [r * 0.86, -r * 1.18], [r * 0.66, -r * 0.66]], '#e9dcc0');
  sheet(g, ring(22, (a, i) => (i % 2 ? r * 0.92 : r * 1.17)), '#1d2a33');
  sheet(g, circle(r * 0.8), '#2c3d48', { z: 1.4, edge: 0.5 });
  cross(g, r * 0.5, r * 0.13, WHITE);
}
export function spark(g) { sheet(g, splat(40, 21, 8), '#f04b32'); sheet(g, splat(23, 8, 7), '#ffd23f', { z: 1.5 }); }
export function cross(g, l, w, col, z = 0) {
  const p = [[-l, -w], [-w, -w], [-w, -l], [w, -l], [w, -w], [l, -w], [l, w], [w, w], [w, l], [-w, l], [-w, w], [-l, w]];
  at(g, 0, 0, Math.PI / 4, () => sheet(g, p, col, { z, edge: 0.6 }));
}
export function star(g, seed, arms, col, inner) { sheet(g, splat(40, seed, arms), col); if (inner) sheet(g, splat(25, seed + 3, arms), inner, { z: 1.5 }); }
export function puff(g) { sheet(g, ring(80, (a) => 34 + 5 * Math.abs(Math.sin(a * 3.5))), '#8fa3a8'); }

// ---------- juice ----------
// a splash: the blot with a few drops round it, flat on the wall
export function splash(g, col, seed, z) {
  const R = seeded(seed * 7 + 5);
  sheet(g, splat(40, seed, 9 + (seed % 3)), col, { z, lit: true });
  for (let j = 0; j < 6; j++) { const a = R() * TAU, d = 42 + R() * 16; at(g, Math.cos(a) * d, Math.sin(a) * d, a + Math.PI, () => sheet(g, drop(3 + R() * 4, 2.4 + R() * 3), col, { z, edge: 0.5 })); }
}

// ---------- the backdrop and the waves in front ----------
// u: pixels a unit of these drawings (a phone is 390 units wide)
export function backdrop(ctx, W, H, u) {
  const w = W / u, h = H / u;
  ctx.setTransform(u, 0, 0, u, 0, 0);
  sheet(ctx, [[0, 0], [w, 0], [w, h], [0, h]], BACK, { edge: 0 });
  // big pale discs, one on another: the wall is layers of paper, not a flat fill
  const k = Math.max(1, Math.min(w / 390, h / 600)), x = w * 0.85, y = Math.min(170 * k, h * 0.35);
  for (const [r, col] of [[330, '#cbe9e4'], [215, '#d8efe9'], [110, '#e6f5ee']]) at(ctx, x, y, 0, () => sheet(ctx, circle(r * k, 160), col, { z: 3, edge: 0.6, lit: true }));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
export const WAVES = 62;   // the height of the waves' crests over the bottom edge
export function waves(ctx, W, u) {
  const w = W / u, h = WAVES + 14;
  const row = (y, a, len, ph) => { const o = [[-20, h + 30]]; for (let x = -20; x <= w + 20; x += 3) o.push([x, y - Math.abs(Math.sin(((x + ph) * Math.PI) / len)) * a]); o.push([w + 20, h + 30]); return o; };
  ctx.setTransform(u, 0, 0, u, 0, 0);
  sheet(ctx, row(h - 38, 22, 78, 10), '#4fa9a8', { z: 6, lit: true });
  sheet(ctx, row(h - 10, 24, 92, 60), '#2c7f86', { z: 6, lit: true });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------- sprites ----------
// `draw` painted at `scale` pixels a unit into a square canvas `span` units to each side of the centre
export function sprite(draw, scale, span = 60) {
  const c = canvas(span * 2 * scale, span * 2 * scale), g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2); g.scale(scale, scale);
  draw(g);
  return c;
}
// the soft shadow of a sprite (half its size: a blur needs no more), to be drawn under it at ×2, shifted
export function castShadow(img, scale, z = 6) {
  const c = canvas(img.width / 2, img.height / 2), g = c.getContext('2d'), far = c.width * 2;
  g.shadowColor = SHADE; g.shadowBlur = z * 0.8 * scale; g.shadowOffsetX = far;   // the picture itself stays outside
  g.drawImage(img, -far, 0, c.width, c.height);
  return c;
}
