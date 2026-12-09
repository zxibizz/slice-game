// The drawing: the fruit and their halves, the bomb, the juice (drops in the air, stains on the wall behind, big drops
// running down the glass in front), the blade's trail and the little texts. The rules are in core.js.
//
// - World to screen: S device pixels a unit, y up from the bottom edge. S = min(width, height / 1.7): a phone upright
//   is one unit wide, a phone on its side or a tablet shows more field around the same fruit size.
// - Every fruit, half, bomb, stain and drop is painted once per layout into a sprite of its own (offscreen canvas)
//   and only moved and turned in a frame: a frame is a few dozen drawImage calls, no gradients made, nothing to
//   collect. The light comes from the upper left: a bright spot and a gloss there, the far edge in shade, a soft
//   shadow behind each thing to lift it off the wall.
// - A cut fruit shows its inside: each half is the skin's dome over the cut face, a cross-section (seeds, segments,
//   rind) squashed to an ellipse as if seen a little from the side.
// - The background is on its own canvas, painted once per layout: a deep blue wall with a soft light from above and
//   a mottled texture — nothing in it looks like a fruit or a drop.
import { FRUITS, R, BOMB_R } from './core.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

// what each fruit looks like: skin colours (base, light, dark), the inside, the juice
export const LOOKS = {
  melon:  { base: '#2f9440', light: '#8fe07a', dark: '#0c3d18', juice: '#ff3352', flesh: '#ff4d63' },
  orange: { base: '#ff9214', light: '#ffd98a', dark: '#c23d08', juice: '#ff9a1a', flesh: '#ffae33' },
  lemon:  { base: '#ffd52e', light: '#fff7b0', dark: '#c08a00', juice: '#ffe94d', flesh: '#fff07a' },
  apple:  { base: '#e3243a', light: '#ff8a78', dark: '#7c0a1a', juice: '#ffe9a6', flesh: '#fff3cf' },
  kiwi:   { base: '#8e5c2c', light: '#cf9d62', dark: '#40250e', juice: '#8fe04a', flesh: '#7fd13b' },
  plum:   { base: '#6b2a92', light: '#bd86e0', dark: '#250a3a', juice: '#ef4f8a', flesh: '#ffc23d' },
  peach:  { base: '#ffa066', light: '#ffe2b8', dark: '#d2441c', juice: '#ffb050', flesh: '#ffbf4d' },
};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
function radial(ctx, x, y, r0, x1, y1, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x1, y1, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

// ---------- skins ----------
// the outline of each fruit around (0, 0), radius r
function outline(kind, r) {
  const p = new Path2D();
  if (kind === 'lemon') {
    p.moveTo(-1.14 * r, 0);
    p.bezierCurveTo(-1.05 * r, -0.62 * r, -0.55 * r, -0.9 * r, 0, -0.9 * r);
    p.bezierCurveTo(0.55 * r, -0.9 * r, 1.05 * r, -0.62 * r, 1.14 * r, 0);
    p.bezierCurveTo(1.05 * r, 0.62 * r, 0.55 * r, 0.9 * r, 0, 0.9 * r);
    p.bezierCurveTo(-0.55 * r, 0.9 * r, -1.05 * r, 0.62 * r, -1.14 * r, 0);
  } else if (kind === 'apple') {
    p.moveTo(0, -0.72 * r);
    p.bezierCurveTo(0.42 * r, -1.08 * r, 1.08 * r, -0.86 * r, 1.02 * r, -0.08 * r);
    p.bezierCurveTo(0.98 * r, 0.56 * r, 0.6 * r, 0.98 * r, 0.24 * r, 0.96 * r);
    p.quadraticCurveTo(0, 0.9 * r, -0.24 * r, 0.96 * r);
    p.bezierCurveTo(-0.6 * r, 0.98 * r, -0.98 * r, 0.56 * r, -1.02 * r, -0.08 * r);
    p.bezierCurveTo(-1.08 * r, -0.86 * r, -0.42 * r, -1.08 * r, 0, -0.72 * r);
  } else if (kind === 'kiwi') {
    p.ellipse(0, 0, 1.06 * r, 0.9 * r, 0, 0, TAU);
  } else if (kind === 'peach') {
    p.moveTo(0, -0.86 * r);
    p.bezierCurveTo(0.62 * r, -1.02 * r, 1.04 * r, -0.5 * r, 1.0 * r, 0.06 * r);
    p.bezierCurveTo(0.96 * r, 0.66 * r, 0.5 * r, 1.0 * r, 0, 1.0 * r);
    p.bezierCurveTo(-0.5 * r, 1.0 * r, -0.96 * r, 0.66 * r, -1.0 * r, 0.06 * r);
    p.bezierCurveTo(-1.04 * r, -0.5 * r, -0.62 * r, -1.02 * r, 0, -0.86 * r);
  } else {
    p.arc(0, 0, r, 0, TAU);
  }
  return p;
}
// the half-width of the outline at the middle (where a cut through the centre runs)
const midWidth = (kind) => (kind === 'lemon' ? 1.14 : kind === 'kiwi' ? 1.06 : kind === 'apple' ? 1.02 : 1);

// light and shade over whatever was painted inside the outline
function shade(ctx, r, L, k = 1) {
  ctx.fillStyle = radial(ctx, -0.38 * r, -0.45 * r, 0, -0.1 * r, -0.1 * r, 1.25 * r, [
    [0, `rgba(255,255,255,${0.5 * k})`], [0.28, 'rgba(255,255,255,0.08)'], [0.62, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.5)'],
  ]);
  ctx.fillRect(-1.3 * r, -1.3 * r, 2.6 * r, 2.6 * r);
  // the light bounced up from below onto the lower right edge
  ctx.fillStyle = radial(ctx, 0.5 * r, 0.75 * r, 0, 0.5 * r, 0.75 * r, 0.7 * r, [[0, L.light + '30'], [1, 'rgba(0,0,0,0)']]);
  ctx.fillRect(-1.3 * r, -1.3 * r, 2.6 * r, 2.6 * r);
}
function gloss(ctx, r, k = 1) {
  ctx.save();
  ctx.translate(-0.4 * r, -0.46 * r); ctx.rotate(-0.7);
  ctx.scale(1, 0.55);
  ctx.fillStyle = radial(ctx, 0, 0, 0, 0, 0, 0.34 * r, [[0, `rgba(255,255,255,${0.9 * k})`], [0.5, `rgba(255,255,255,${0.35 * k})`], [1, 'rgba(255,255,255,0)']]);
  ctx.beginPath(); ctx.arc(0, 0, 0.34 * r, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.fillStyle = `rgba(255,255,255,${0.85 * k})`;
  ctx.beginPath(); ctx.ellipse(-0.47 * r, -0.5 * r, 0.07 * r, 0.045 * r, -0.7, 0, TAU); ctx.fill();
}
function dots(ctx, r, n, size, col, seed) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, d = Math.sqrt(rand()) * r * 1.1;
    ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, size * (0.6 + rand() * 0.8), 0, TAU); ctx.fill();
  }
}
function leaf(ctx, x, y, len, ang, col = '#3fa63a', dark = '#1d6b21') {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  const p = new Path2D();
  p.moveTo(0, 0);
  p.bezierCurveTo(len * 0.3, -len * 0.42, len * 0.75, -len * 0.38, len, 0);
  p.bezierCurveTo(len * 0.75, len * 0.3, len * 0.3, len * 0.32, 0, 0);
  ctx.fillStyle = radial(ctx, len * 0.35, -len * 0.15, 0, len * 0.4, 0, len * 0.8, [[0, '#9be36b'], [0.4, col], [1, dark]]);
  ctx.fill(p);
  ctx.strokeStyle = 'rgba(20,70,20,.55)'; ctx.lineWidth = Math.max(1, len * 0.04);
  ctx.beginPath(); ctx.moveTo(len * 0.05, 0); ctx.quadraticCurveTo(len * 0.5, -len * 0.06, len * 0.92, 0); ctx.stroke();
  ctx.restore();
}
function stem(ctx, x0, y0, x1, y1, w) {
  ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2 + w, (y0 + y1) / 2, x1, y1); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,170,.35)'; ctx.lineWidth = w * 0.35;
  ctx.beginPath(); ctx.moveTo(x0 - w * 0.2, y0); ctx.quadraticCurveTo((x0 + x1) / 2 + w * 0.8, (y0 + y1) / 2, x1 - w * 0.2, y1); ctx.stroke();
}

// the skin of a fruit, centred at (0, 0); `top` — draw what sticks out at the top (stem, leaf)
function paintSkin(ctx, kind, r, top = true) {
  const L = LOOKS[kind], p = outline(kind, r);
  ctx.save();
  ctx.clip(p);
  ctx.fillStyle = radial(ctx, -0.3 * r, -0.35 * r, 0, 0, 0, 1.2 * r, [[0, L.light], [0.45, L.base], [1, L.dark]]);
  ctx.fillRect(-1.3 * r, -1.3 * r, 2.6 * r, 2.6 * r);
  if (kind === 'melon') {
    // dark stripes along the meridians, their edges ragged
    ctx.fillStyle = '#12561f';
    for (let i = -4; i <= 4; i++) {
      const lam = i * 0.36, N = 30, left = [], right = [];
      for (let k = 0; k <= N; k++) {
        const y = -r + (2 * r * k) / N, c = Math.sqrt(Math.max(0, 1 - (y / r) ** 2));
        const x = r * Math.sin(lam + Math.sin(k * 0.35 + i) * 0.05) * c;
        const w = r * (0.085 + 0.02 * Math.sin(k * 0.8 + i * 1.3)) * Math.cos(lam) * (0.35 + 0.65 * c);
        const zz = (k % 2 ? 1 : -1) * 0.022 * r * c;
        left.push([x - w + zz, y]); right.push([x + w - zz, y]);
      }
      ctx.beginPath();
      ctx.moveTo(...left[0]);
      for (const q of left) ctx.lineTo(...q);
      for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(...right[k]);
      ctx.closePath(); ctx.fill();
    }
    dots(ctx, r, 70, 0.025 * r, 'rgba(190,240,170,.12)', 11);
  } else if (kind === 'orange' || kind === 'lemon') {
    dots(ctx, r, 160, 0.022 * r, 'rgba(120,40,0,.10)', kind === 'orange' ? 3 : 5);
    dots(ctx, r, 120, 0.018 * r, 'rgba(255,255,220,.16)', kind === 'orange' ? 7 : 9);
  } else if (kind === 'apple') {
    // a yellow blush low on the left and fine streaks
    ctx.fillStyle = radial(ctx, -0.55 * r, 0.45 * r, 0, -0.55 * r, 0.45 * r, 0.75 * r, [[0, 'rgba(255,214,90,.65)'], [1, 'rgba(255,214,90,0)']]);
    ctx.fillRect(-1.3 * r, -1.3 * r, 2.6 * r, 2.6 * r);
    ctx.strokeStyle = 'rgba(120,0,20,.18)'; ctx.lineWidth = 0.025 * r;
    for (let i = -5; i <= 5; i++) { ctx.beginPath(); ctx.moveTo(i * 0.16 * r, -0.7 * r); ctx.quadraticCurveTo(i * 0.22 * r, 0.1 * r, i * 0.14 * r, 0.95 * r); ctx.stroke(); }
    dots(ctx, r, 40, 0.018 * r, 'rgba(255,240,200,.35)', 13);
  } else if (kind === 'kiwi') {
    // fuzz: short light and dark hairs
    let s = 17;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    ctx.lineWidth = Math.max(1, 0.018 * r); ctx.lineCap = 'round';
    for (let i = 0; i < 420; i++) {
      const a = rand() * TAU, d = Math.sqrt(rand()) * r * 1.1, x = Math.cos(a) * d, y = Math.sin(a) * d, b = rand() * TAU;
      ctx.strokeStyle = rand() < 0.5 ? 'rgba(60,30,8,.35)' : 'rgba(230,190,130,.22)';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(b) * 0.06 * r, y + Math.sin(b) * 0.06 * r); ctx.stroke();
    }
  } else if (kind === 'plum') {
    // the bloom: a pale haze, and the crease down one side
    dots(ctx, r, 90, 0.07 * r, 'rgba(225,215,255,.06)', 19);
    ctx.strokeStyle = 'rgba(30,5,50,.4)'; ctx.lineWidth = 0.05 * r;
    ctx.beginPath(); ctx.moveTo(0.1 * r, -0.95 * r); ctx.bezierCurveTo(0.5 * r, -0.4 * r, 0.5 * r, 0.4 * r, 0.15 * r, 0.98 * r); ctx.stroke();
    ctx.strokeStyle = 'rgba(220,180,255,.18)'; ctx.lineWidth = 0.03 * r;
    ctx.beginPath(); ctx.moveTo(0.04 * r, -0.92 * r); ctx.bezierCurveTo(0.42 * r, -0.4 * r, 0.42 * r, 0.4 * r, 0.08 * r, 0.96 * r); ctx.stroke();
  } else if (kind === 'peach') {
    ctx.fillStyle = radial(ctx, 0.35 * r, -0.05 * r, 0, 0.35 * r, -0.05 * r, 0.85 * r, [[0, 'rgba(240,40,40,.62)'], [0.6, 'rgba(240,60,40,.28)'], [1, 'rgba(240,60,40,0)']]);
    ctx.fillRect(-1.3 * r, -1.3 * r, 2.6 * r, 2.6 * r);
    ctx.strokeStyle = 'rgba(150,30,10,.35)'; ctx.lineWidth = 0.045 * r;
    ctx.beginPath(); ctx.moveTo(-0.02 * r, -0.85 * r); ctx.bezierCurveTo(-0.38 * r, -0.3 * r, -0.36 * r, 0.4 * r, -0.05 * r, 0.98 * r); ctx.stroke();
    dots(ctx, r, 200, 0.015 * r, 'rgba(255,240,220,.12)', 23);
  }
  shade(ctx, r, L, kind === 'kiwi' ? 0.5 : 1);
  ctx.restore();
  // the edge: a thin dark line for a crisp shape
  ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = Math.max(1, 0.025 * r);
  ctx.stroke(p);
  if (kind !== 'kiwi') gloss(ctx, r, kind === 'plum' ? 0.55 : kind === 'peach' ? 0.45 : 1);
  if (!top) return;
  if (kind === 'apple') { stem(ctx, 0, -0.7 * r, 0.1 * r, -1.08 * r, 0.075 * r); leaf(ctx, 0.08 * r, -0.92 * r, 0.55 * r, -0.35); }
  else if (kind === 'orange') {
    ctx.fillStyle = '#3b7d2a';
    ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * TAU) / 5; ctx.lineTo(Math.cos(a) * 0.1 * r, -0.92 * r + Math.sin(a) * 0.07 * r); ctx.lineTo(Math.cos(a + 0.6) * 0.04 * r, -0.92 * r + Math.sin(a + 0.6) * 0.03 * r); } ctx.fill();
    leaf(ctx, 0.04 * r, -0.94 * r, 0.5 * r, -0.55);
  } else if (kind === 'peach') leaf(ctx, 0, -0.86 * r, 0.6 * r, -0.4);
  else if (kind === 'plum') stem(ctx, 0.05 * r, -0.92 * r, 0.16 * r, -1.18 * r, 0.06 * r);
  else if (kind === 'lemon') {
    ctx.fillStyle = '#c9a400'; ctx.beginPath(); ctx.ellipse(1.13 * r, 0, 0.06 * r, 0.045 * r, 0, 0, TAU); ctx.fill();
  }
}

// ---------- insides ----------
// the cross-section through the middle, as a circle of radius r (the caller squashes it into an ellipse)
function paintFace(ctx, kind, r) {
  const L = LOOKS[kind];
  const ring = (rad, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.fill(); };
  const seed = (x, y, a, len, col) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, len, len * 0.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-len * 0.3, -len * 0.15, len * 0.35, len * 0.15, 0, 0, TAU); ctx.fill();
    ctx.restore();
  };
  if (kind === 'melon') {
    ring(r, '#16632a'); ring(0.94 * r, '#d8f5b8'); ring(0.86 * r, '#ffd1cf');
    ctx.fillStyle = radial(ctx, -0.15 * r, -0.15 * r, 0, 0, 0, 0.84 * r, [[0, '#ff7487'], [0.6, '#ff3f58'], [1, '#e8213f']]);
    ctx.beginPath(); ctx.arc(0, 0, 0.83 * r, 0, TAU); ctx.fill();
    for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12 + (i % 2) * 0.12, d = (i % 2 ? 0.42 : 0.6) * r; seed(Math.cos(a) * d, Math.sin(a) * d, a, 0.07 * r, '#2a1410'); }
  } else if (kind === 'orange' || kind === 'lemon') {
    const peel = kind === 'orange' ? '#ff8a00' : '#f3c400', pith = kind === 'orange' ? '#fff1d6' : '#fffbe2';
    const seg = kind === 'orange' ? ['#ffc35a', '#ff9d1f'] : ['#fff6a3', '#ffe14a'];
    ring(r, peel); ring(0.9 * r, pith);
    const n = kind === 'orange' ? 10 : 9;
    for (let i = 0; i < n; i++) {
      const a0 = (i * TAU) / n + 0.05, a1 = ((i + 1) * TAU) / n - 0.05;
      ctx.fillStyle = radial(ctx, 0, 0, 0.08 * r, 0, 0, 0.82 * r, [[0, seg[0]], [1, seg[1]]]);
      ctx.beginPath(); ctx.moveTo(Math.cos((a0 + a1) / 2) * 0.1 * r, Math.sin((a0 + a1) / 2) * 0.1 * r);
      ctx.arc(0, 0, 0.82 * r, a0, a1); ctx.closePath(); ctx.fill();
      // juice cells: little light dashes
      ctx.strokeStyle = 'rgba(255,255,230,.45)'; ctx.lineWidth = 0.02 * r;
      for (let k = 0; k < 3; k++) { const a = a0 + ((k + 1) * (a1 - a0)) / 4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.3 * r, Math.sin(a) * 0.3 * r); ctx.lineTo(Math.cos(a) * 0.7 * r, Math.sin(a) * 0.7 * r); ctx.stroke(); }
    }
    ring(0.1 * r, pith);
  } else if (kind === 'apple') {
    ring(r, '#c8142c'); ring(0.95 * r, '#fff8de');
    ctx.fillStyle = radial(ctx, 0, 0, 0, 0, 0, 0.95 * r, [[0, '#fff3c4'], [0.7, '#fbe8ac'], [1, '#f6e3a6']]);
    ctx.beginPath(); ctx.arc(0, 0, 0.93 * r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#efd08a';
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * TAU) / 10, d = (i % 2 ? 0.14 : 0.32) * r; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); } ctx.closePath(); ctx.fill();
    for (let i = 0; i < 5; i += 2) { const a = (i * TAU) / 10 + 0.3; seed(Math.cos(a) * 0.2 * r, Math.sin(a) * 0.2 * r, a, 0.08 * r, '#5a2e12'); }
  } else if (kind === 'kiwi') {
    ring(r, '#6b4420');
    ctx.fillStyle = radial(ctx, 0, 0, 0.1 * r, 0, 0, 0.94 * r, [[0, '#d3f28a'], [0.45, '#8fdc45'], [1, '#5fb52a']]);
    ctx.beginPath(); ctx.arc(0, 0, 0.94 * r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(240,255,200,.35)'; ctx.lineWidth = 0.02 * r;
    for (let i = 0; i < 28; i++) { const a = (i * TAU) / 28; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.32 * r, Math.sin(a) * 0.32 * r); ctx.lineTo(Math.cos(a) * 0.86 * r, Math.sin(a) * 0.86 * r); ctx.stroke(); }
    ctx.fillStyle = '#f4f7d6'; ctx.beginPath(); ctx.ellipse(0, 0, 0.26 * r, 0.2 * r, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 26; i++) { const a = (i * TAU) / 26, d = (0.34 + (i % 3) * 0.04) * r; seed(Math.cos(a) * d, Math.sin(a) * d, a, 0.045 * r, '#1a120a'); }
  } else if (kind === 'plum') {
    ring(r, '#4a1366');
    ctx.fillStyle = radial(ctx, 0, 0, 0.2 * r, 0, 0, 0.95 * r, [[0, '#ffd45a'], [0.6, '#ffb52e'], [0.9, '#f0604a'], [1, '#c8285a']]);
    ctx.beginPath(); ctx.arc(0, 0, 0.95 * r, 0, TAU); ctx.fill();
    ctx.fillStyle = radial(ctx, -0.05 * r, -0.05 * r, 0, 0, 0, 0.32 * r, [[0, '#c27a3c'], [1, '#7a3f17']]);
    ctx.beginPath(); ctx.ellipse(0, 0, 0.32 * r, 0.24 * r, 0.3, 0, TAU); ctx.fill();
  } else if (kind === 'peach') {
    ring(r, '#ff7a4a');
    ctx.fillStyle = radial(ctx, 0, 0, 0.25 * r, 0, 0, 0.95 * r, [[0, '#ff7b3a'], [0.35, '#ffb347'], [1, '#ffcf5e']]);
    ctx.beginPath(); ctx.arc(0, 0, 0.95 * r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(220,50,30,.45)'; ctx.lineWidth = 0.025 * r;
    for (let i = 0; i < 16; i++) { const a = (i * TAU) / 16; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.3 * r, Math.sin(a) * 0.3 * r); ctx.lineTo(Math.cos(a + 0.1) * 0.5 * r, Math.sin(a + 0.1) * 0.5 * r); ctx.stroke(); }
    ctx.fillStyle = radial(ctx, -0.05 * r, -0.05 * r, 0, 0, 0, 0.34 * r, [[0, '#a5452a'], [1, '#5a1c10']]);
    ctx.beginPath(); ctx.ellipse(0, 0, 0.34 * r, 0.27 * r, 0.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(30,5,0,.5)'; ctx.lineWidth = 0.02 * r;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-0.25 * r, i * 0.08 * r); ctx.quadraticCurveTo(0, i * 0.08 * r + 0.05 * r, 0.25 * r, i * 0.08 * r); ctx.stroke(); }
  }
  // wet: a sheen over the upper left
  ctx.fillStyle = radial(ctx, -0.35 * r, -0.35 * r, 0, -0.35 * r, -0.35 * r, 0.7 * r, [[0, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  void L;
}

// ---------- sprites ----------
const FACE = 0.4;   // the cut face's height over its width
function shadowUnder(ctx, r, kind) {
  ctx.save();
  ctx.translate(0.1 * r, 0.16 * r);
  ctx.fillStyle = radial(ctx, 0, 0, 0.7 * r, 0, 0, 1.18 * r, [[0, 'rgba(5,8,25,.38)'], [1, 'rgba(5,8,25,0)']]);
  ctx.beginPath(); ctx.arc(0, 0, 1.2 * r * midWidth(kind), 0, TAU); ctx.fill();
  ctx.restore();
}
function wholeSprite(kind, r) {
  const size = 2.8 * r * midWidth(kind) + 4, c = canvas(size, size), ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  shadowUnder(ctx, r, kind);
  paintSkin(ctx, kind, r);
  return c;
}
// the half above the cut (y < 0), cut face showing; the other half is the same turned over
function halfSprite(kind, r) {
  const size = 2.8 * r * midWidth(kind) + 4, c = canvas(size, size), ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  const mw = midWidth(kind) * r;
  ctx.save();
  ctx.beginPath(); ctx.rect(-size, -size, 2 * size, size); ctx.ellipse(0, 0, mw, mw * FACE, 0, 0, TAU, true); ctx.clip('evenodd');
  ctx.beginPath(); ctx.rect(-size, -size, 2 * size, size); ctx.clip();
  shadowUnder(ctx, r, kind);
  paintSkin(ctx, kind, r);
  ctx.restore();
  // the face
  ctx.save();
  ctx.scale(1, FACE);
  paintFace(ctx, kind, mw);
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = Math.max(1, 0.03 * r);
  ctx.beginPath(); ctx.arc(0, 0, mw, 0, TAU); ctx.stroke();
  ctx.restore();
  return c;
}
function bombSprite(r) {
  const size = 3.4 * r + 4, c = canvas(size, size), ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = radial(ctx, 0.1 * r, 0.16 * r, 0.7 * r, 0.1 * r, 0.16 * r, 1.2 * r, [[0, 'rgba(5,8,25,.45)'], [1, 'rgba(5,8,25,0)']]);
  ctx.beginPath(); ctx.arc(0.1 * r, 0.16 * r, 1.2 * r, 0, TAU); ctx.fill();
  // the body: glossy blue-black with a red band
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.clip();
  ctx.fillStyle = radial(ctx, -0.3 * r, -0.35 * r, 0, 0, 0, 1.1 * r, [[0, '#6c7aa6'], [0.35, '#2b3150'], [1, '#07080f']]);
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.fillStyle = '#e8283a';
  ctx.beginPath(); ctx.ellipse(0, 0.1 * r, 1.2 * r, 0.2 * r, -0.12, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ff7a7a';
  ctx.beginPath(); ctx.ellipse(-0.1 * r, 0.02 * r, 1.0 * r, 0.06 * r, -0.12, 0, TAU); ctx.fill();
  shade(ctx, r, { light: '#9aa8d8' }, 0.6);
  ctx.restore();
  gloss(ctx, r);
  // the cap and the fuse
  ctx.fillStyle = radial(ctx, -0.05 * r, -1.0 * r, 0, 0, -0.95 * r, 0.3 * r, [[0, '#d6dbe8'], [1, '#5b6378']]);
  ctx.beginPath(); ctx.rect(-0.22 * r, -1.1 * r, 0.44 * r, 0.26 * r); ctx.fill();   // (not roundRect: Safari 16+ only)
  ctx.strokeStyle = '#8b6a3a'; ctx.lineWidth = 0.09 * r; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -1.1 * r); ctx.bezierCurveTo(0.05 * r, -1.35 * r, 0.35 * r, -1.25 * r, 0.32 * r, -1.42 * r); ctx.stroke();
  return c;
}
const FUSE_TIP = [0.32, -1.46];   // where the spark sits, in radii from the body's centre (screen axes, before the turn)

function splatSprite(col, r, seed) {
  const size = r * 5, c = canvas(size, size), ctx = c.getContext('2d');
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = col;
  // the blob: a wobbly round shape
  ctx.beginPath();
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const a = (i * TAU) / N, d = r * (0.8 + rand() * 0.35);
    if (i === 0) ctx.moveTo(d, 0); else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.fill();
  // spikes with round tips, and drops further out
  for (let i = 0; i < 8; i++) {
    const a = rand() * TAU, len = r * (1.2 + rand() * 0.9), w = r * (0.08 + rand() * 0.12);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a + 0.25) * r * 0.7, Math.sin(a + 0.25) * r * 0.7);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a - 0.25) * r * 0.7, Math.sin(a - 0.25) * r * 0.7);
    ctx.fill();
    ctx.beginPath(); ctx.arc(Math.cos(a) * len, Math.sin(a) * len, w, 0, TAU); ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    const a = rand() * TAU, d = r * (1.3 + rand() * 1.1);
    ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.04 + rand() * 0.1), 0, TAU); ctx.fill();
  }
  // darker where it is thick, a wet light in the middle
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = radial(ctx, -0.2 * r, -0.2 * r, 0, 0, 0, 2.4 * r, [[0, 'rgba(255,255,255,.28)'], [0.35, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.35)']]);
  ctx.fillRect(-size / 2, -size / 2, size, size);
  return c;
}
function dropSprite(col, px) {
  const size = px * 2 + 2, c = canvas(size, size), ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = radial(ctx, -0.3 * px, -0.3 * px, 0, 0, 0, px, [[0, '#ffffff'], [0.25, col], [1, col]]);
  ctx.beginPath(); ctx.arc(0, 0, px, 0, TAU); ctx.fill();
  return c;
}
// a big drop on the glass: a clear lens tinted with the juice
function lensSprite(col, px) {
  const size = px * 2 + 4, c = canvas(size, size * 1.3), ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2 + px * 0.15);
  const shape = new Path2D();
  shape.moveTo(0, -px * 1.15);
  shape.bezierCurveTo(px * 0.55, -px * 0.6, px, -px * 0.1, px, px * 0.25);
  shape.arc(0, px * 0.25, px, 0, Math.PI);
  shape.bezierCurveTo(-px, -px * 0.1, -px * 0.55, -px * 0.6, 0, -px * 1.15);
  // clear in the middle, the colour gathered at the rim; a dark band under the top edge and a bright crescent low
  // inside (the light through the drop), a sharp highlight at the upper left
  ctx.fillStyle = radial(ctx, 0, px * 0.25, 0, 0, px * 0.25, px * 1.15, [[0, col + '38'], [0.6, col + '66'], [0.9, col + 'b8'], [1, col + 'e0']]);
  ctx.fill(shape);
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = radial(ctx, 0, -px * 0.55, 0, 0, -px * 0.55, px * 1.0, [[0, 'rgba(10,10,30,.32)'], [1, 'rgba(10,10,30,0)']]);
  ctx.fillRect(-px * 1.2, -px * 1.3, px * 2.4, px * 2.7);
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = px * 0.16; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, px * 0.22, px * 0.78, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,20,.32)'; ctx.lineWidth = Math.max(1, px * 0.07); ctx.stroke(shape);
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  ctx.beginPath(); ctx.ellipse(-px * 0.38, -px * 0.12, px * 0.2, px * 0.11, -0.9, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-px * 0.12, -px * 0.42, px * 0.06, 0, TAU); ctx.fill();
  return c;
}

// ---------- the background ----------
function paintBack(b) {
  const { ctx, W, H } = b;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a5f86'); g.addColorStop(0.5, '#1d3f6b'); g.addColorStop(1, '#1a1a46');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // a mottled texture: value noise, small and stretched up with smoothing (no shapes to make out), coarse and fine
  let s = 31;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  for (const [nw, lo, hi] of [[7, 0, 34], [22, 0, 14]]) {
    const nh = Math.max(4, Math.round((nw * H) / W)), n = canvas(nw, nh), nc = n.getContext('2d'), img = nc.createImageData(nw, nh);
    for (let i = 0; i < nw * nh; i++) {
      const v = rand(), o = i * 4;
      img.data[o] = 150 + v * 60; img.data[o + 1] = 190 + v * 40; img.data[o + 2] = 255; img.data[o + 3] = lo + v * (hi - lo);
    }
    nc.putImageData(img, 0, 0);
    // stretched in two steps: one big jump leaves the cells' edges visible
    const mid = canvas(nw * 8, nh * 8), mc = mid.getContext('2d');
    mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = 'high';
    mc.drawImage(n, 0, 0, mid.width, mid.height);
    ctx.drawImage(mid, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1);
  }
  // a soft light from above, warm, and a darker floor of the frame
  ctx.fillStyle = radial(ctx, W * 0.5, -H * 0.1, 0, W * 0.5, -H * 0.1, Math.max(W, H) * 0.85, [[0, 'rgba(255,214,160,.22)'], [0.5, 'rgba(255,200,150,.06)'], [1, 'rgba(0,0,0,0)']]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = radial(ctx, W * 0.5, H * 0.45, Math.min(W, H) * 0.3, W * 0.5, H * 0.5, Math.max(W, H) * 0.8, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(4,6,20,.55)']]);
  ctx.fillRect(0, 0, W, H);
}

// ---------- the view ----------
export function createView() {
  const v = {
    L: null, spr: {}, fx: { drops: [], splats: [], lenses: [], slashes: [], texts: [], rings: [], misses: [], smoke: [] },
    trail: [], flash: 0, shake: 0, hint: null,
  };
  const DROP_PX = 24;

  v.layout = (c, win, back) => {
    const W = c.W, H = c.H, S = Math.min(W, H / 1.7);
    v.L = { W, H, S, u: c.dpr, w: W / S, h: H / S, top: (win.insets?.t || 0) * c.dpr };
    const spr = { whole: {}, half: {}, splat: {}, drop: {}, lens: {} };
    for (const k of Object.keys(FRUITS)) {
      const r = R * FRUITS[k].r * S, J = LOOKS[k].juice;
      spr.whole[k] = wholeSprite(k, r);
      spr.half[k] = halfSprite(k, r);
      spr.splat[k] = [0, 1, 2].map((i) => splatSprite(J + 'bb', r * 0.45, 7 + i * 101 + k.length * 13));   // half size, drawn ×2
      spr.drop[k] = dropSprite(J, DROP_PX);
      spr.lens[k] = lensSprite(J, Math.round(0.06 * S));
    }
    spr.bomb = bombSprite(BOMB_R * S);
    spr.spark = dropSprite('#ffc94a', DROP_PX);
    spr.smoke = dropSprite('#6b7088', DROP_PX * 2);
    v.spr = spr;
    if (back) paintBack(back);
  };
  v.field = () => (v.L ? { w: v.L.w, h: v.L.h } : { w: 1, h: 2 });
  // CSS px on the page → field units
  v.toWorld = (px, py) => ({ x: (px * v.L.u) / v.L.S, y: (v.L.H - py * v.L.u) / v.L.S });
  v.clear = () => { for (const k of Object.keys(v.fx)) v.fx[k].length = 0; v.trail.length = 0; v.flash = 0; };
  v.busy = (time) => v.fx.drops.length || v.fx.lenses.length || v.fx.splats.length || v.trail.length || v.flash > 0 || v.fx.texts.length;

  // the finger's trail: field units with the time
  v.point = (x, y, time) => { v.trail.push({ x, y, t: time }); if (v.trail.length > 40) v.trail.shift(); };
  v.lift = () => { if (v.trail.length) v.trail[v.trail.length - 1].end = true; };

  // ---------- reacting to the rules ----------
  v.onEvents = (g, events, time, word) => {
    const fx = v.fx;
    for (const e of events) {
      if (e.type === 'cut') {
        const J = LOOKS[e.kind].juice, big = e.r > 0.1;
        const nx = -Math.sin(e.angle), ny = Math.cos(e.angle), n = big ? 30 : 20;
        for (let i = 0; i < n; i++) {
          const side = i % 2 ? 1 : -1, sp = rnd(0.25, 1.3), a = rnd(-0.9, 0.9);
          const dx = nx * side * Math.cos(a) + Math.cos(e.angle) * Math.sin(a), dy = ny * side * Math.cos(a) + Math.sin(e.angle) * Math.sin(a);
          if (fx.drops.length > 320) fx.drops.shift();
          fx.drops.push({ x: e.x + dx * e.r * 0.5, y: e.y + dy * e.r * 0.5, vx: dx * sp + e.vx * 0.4, vy: dy * sp + e.vy * 0.3 + 0.25, r: rnd(0.004, 0.017) * (big ? 1.25 : 1), life: rnd(0.45, 1.0), age: 0, kind: e.kind });
        }
        if (fx.splats.length > 12) fx.splats.shift();
        fx.splats.push({ x: e.x, y: e.y, kind: e.kind, v: Math.floor(Math.random() * 3), rot: Math.random() * TAU, s: e.r / R, born: time });
        fx.slashes.push({ x: e.x, y: e.y, a: e.angle, r: e.r, born: time });
        fx.rings.push({ x: e.x, y: e.y, r: e.r, col: J, born: time });
        // big drops on the glass now and then (always for a big one, more in a combo)
        if (Math.random() < (big ? 0.9 : 0.3 + Math.min(0.4, e.n * 0.12))) {
          const m = big ? 3 : 1 + (Math.random() < 0.4 ? 1 : 0);
          for (let i = 0; i < m; i++) {
            if (fx.lenses.length > 14) fx.lenses.shift();
            fx.lenses.push({ x: e.x + rnd(-0.22, 0.22), y: e.y + rnd(-0.18, 0.22), s: rnd(0.55, 1.15), kind: e.kind, born: time + i * 0.05, vy: rnd(0.012, 0.04), y0: 0, life: rnd(2.6, 4.2) });
          }
        }
      } else if (e.type === 'combo') {
        fx.texts.push({ x: e.x, y: e.y + 0.12, text: `${word('combo')} ×${e.n}`, sub: `+${e.bonus}`, born: time, big: true });
      } else if (e.type === 'miss') {
        fx.misses.push({ x: e.x, born: time });
      } else if (e.type === 'bomb') {
        v.flash = 1;
        fx.rings.push({ x: e.x, y: e.y, r: BOMB_R * 2, col: '#ffe9b0', born: time, boom: true });
        for (let i = 0; i < 40; i++) {
          const a = Math.random() * TAU, sp = rnd(0.3, 1.8);
          fx.drops.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rnd(0.004, 0.014), life: rnd(0.4, 1.0), age: 0, spark: true });
        }
        for (let i = 0; i < 9; i++) {
          const a = Math.random() * TAU;
          fx.smoke.push({ x: e.x + Math.cos(a) * 0.03, y: e.y + Math.sin(a) * 0.03, vx: Math.cos(a) * rnd(0.05, 0.25), vy: Math.sin(a) * rnd(0.05, 0.25) + 0.08, s: rnd(0.04, 0.08), born: time, life: rnd(1.2, 2) });
        }
      } else if (e.type === 'record') {
        fx.texts.push({ x: g.w / 2, y: g.h * 0.72, text: word('record'), born: time, gold: true });
      }
    }
  };

  // ---------- one frame ----------
  v.draw = (c, g, { time, dt, dim = 0, hint = false } = {}) => {
    const { ctx } = c, L = v.L, S = L.S, H = L.H;
    const X = (x) => x * S, Y = (y) => H - y * S;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, L.W, L.H);
    const fx = v.fx, spr = v.spr;
    const sprite = (img, x, y, rot, scale = 1, alpha = 1) => {
      const cs = Math.cos(rot) * scale, sn = Math.sin(rot) * scale;
      ctx.globalAlpha = alpha;
      ctx.setTransform(cs, sn, -sn, cs, X(x), Y(y));
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
    };

    // stains on the wall: they splash in, stay a while and fade
    for (let i = fx.splats.length - 1; i >= 0; i--) {
      const s = fx.splats[i], age = time - s.born;
      if (age > 4.2) { fx.splats.splice(i, 1); continue; }
      const k = Math.min(1, age / 0.08), a = age < 2.6 ? 0.9 : 0.9 * (1 - (age - 2.6) / 1.6);
      sprite(spr.splat[s.kind][s.v], s.x, s.y, s.rot, 2 * (0.6 + 0.4 * k) * Math.min(1.5, s.s), a);
    }
    ctx.globalAlpha = 1;

    // the drops in the air
    const gk = g.g * 0.75;
    for (let i = fx.drops.length - 1; i >= 0; i--) {
      const d = fx.drops[i];
      d.age += dt;
      if (d.age > d.life) { fx.drops.splice(i, 1); continue; }
      d.vy -= gk * dt; d.x += d.vx * dt; d.y += d.vy * dt;
    }

    // fruit and bombs in the air
    for (const f of g.things) {
      if (f.bomb) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 9);
        ctx.globalAlpha = 1;
        ctx.setTransform(1, 0, 0, 1, X(f.x), Y(f.y));
        const rr = f.r * S;
        ctx.fillStyle = radial(ctx, 0, 0, rr * 0.9, 0, 0, rr * (1.55 + 0.15 * pulse), [[0, `rgba(255,60,60,${0.35 + 0.25 * pulse})`], [1, 'rgba(255,40,40,0)']]);
        ctx.beginPath(); ctx.arc(0, 0, rr * 1.8, 0, TAU); ctx.fill();
        const rot = Math.sin(f.rot) * 0.4;   // a bomb rocks, it does not spin: the fuse stays up
        sprite(spr.bomb, f.x, f.y, rot);
        // the spark at the fuse's end (the turn is the screen's: y down)
        const tx = FUSE_TIP[0] * f.r, ty = FUSE_TIP[1] * f.r, cs = Math.cos(rot), sn = Math.sin(rot);
        const sx = f.x + tx * cs - ty * sn, sy = f.y - (tx * sn + ty * cs);
        sprite(spr.spark, sx, sy, 0, ((0.16 + pulse * 0.1) * f.r * S) / DROP_PX, 1);
        ctx.globalAlpha = 0.5 + 0.5 * pulse;
        ctx.strokeStyle = '#fff2b0'; ctx.lineWidth = Math.max(1, 0.03 * f.r * S); ctx.lineCap = 'round';
        ctx.setTransform(1, 0, 0, 1, X(sx), Y(sy));
        ctx.beginPath();
        for (let k = 0; k < 4; k++) { const a = time * 7 + (k * Math.PI) / 2, l = f.r * S * (0.28 + 0.12 * pulse); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); }
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (Math.random() < 0.7 && fx.drops.length < 320) fx.drops.push({ x: sx, y: sy, vx: rnd(-0.3, 0.3), vy: rnd(0, 0.4), r: rnd(0.002, 0.006), life: rnd(0.15, 0.35), age: 0, spark: true });
      } else sprite(spr.whole[f.kind], f.x, f.y, f.rot);
    }
    // the halves
    for (const p of g.halves) sprite(spr.half[p.kind], p.x, p.y, -p.rot);

    // drops: juice and sparks
    for (const d of fx.drops) {
      const k = 1 - d.age / d.life, img = d.spark ? spr.spark : spr.drop[d.kind];
      const sc = (d.r * S * (0.5 + 0.5 * k)) / DROP_PX;
      ctx.globalAlpha = d.spark ? k : Math.min(1, k * 1.6);
      ctx.setTransform(sc, 0, 0, sc, X(d.x), Y(d.y));
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
    }
    // smoke of a bomb
    for (let i = fx.smoke.length - 1; i >= 0; i--) {
      const s = fx.smoke[i], age = time - s.born;
      if (age > s.life) { fx.smoke.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.97; s.vy *= 0.97;
      const k = age / s.life, sc = (s.s * S * (1 + k * 2.5)) / (DROP_PX * 2);
      ctx.globalAlpha = 0.55 * (1 - k);
      ctx.setTransform(sc, 0, 0, sc, X(s.x), Y(s.y));
      ctx.drawImage(spr.smoke, -spr.smoke.width / 2, -spr.smoke.height / 2);
    }
    ctx.globalAlpha = 1;
    // rings: a quick light wave from a cut, a big one from a bomb
    for (let i = fx.rings.length - 1; i >= 0; i--) {
      const r = fx.rings[i], age = time - r.born, life = r.boom ? 0.7 : 0.3;
      if (age > life) { fx.rings.splice(i, 1); continue; }
      const k = age / life;
      ctx.setTransform(1, 0, 0, 1, X(r.x), Y(r.y));
      ctx.globalAlpha = (1 - k) * (r.boom ? 0.9 : 0.55);
      ctx.strokeStyle = r.col; ctx.lineWidth = r.r * S * (r.boom ? 0.5 : 0.18) * (1 - k);
      ctx.beginPath(); ctx.arc(0, 0, r.r * S * (1 + k * (r.boom ? 6 : 1.1)), 0, TAU); ctx.stroke();
    }
    // the slash across a cut fruit
    for (let i = fx.slashes.length - 1; i >= 0; i--) {
      const s = fx.slashes[i], age = time - s.born;
      if (age > 0.18) { fx.slashes.splice(i, 1); continue; }
      const k = age / 0.18, len = s.r * S * (1.6 + k * 0.8), w = s.r * S * 0.12 * (1 - k);
      ctx.setTransform(Math.cos(-s.a), Math.sin(-s.a), -Math.sin(-s.a), Math.cos(-s.a), X(s.x), Y(s.y));
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(-len, 0); ctx.quadraticCurveTo(0, -w, len, 0); ctx.quadraticCurveTo(0, w, -len, 0); ctx.fill();
    }
    ctx.globalAlpha = 1;

    drawTrail(ctx, time, X, Y, S);
    if (hint) drawHint(ctx, time, g, X, Y, S);

    // big drops running down the glass
    for (let i = fx.lenses.length - 1; i >= 0; i--) {
      const d = fx.lenses[i], age = time - d.born;
      if (age < 0) continue;
      if (age > d.life) { fx.lenses.splice(i, 1); continue; }
      const pop = Math.min(1, age / 0.09), run = Math.max(0, age - 0.6);
      const y = d.y - run * d.vy - run * run * d.vy * 0.6, img = spr.lens[d.kind];
      const a = age > d.life - 0.8 ? (d.life - age) / 0.8 : 1;
      // the wet streak above it
      if (run > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 0.28 * a;
        ctx.strokeStyle = LOOKS[d.kind].juice; ctx.lineCap = 'round';
        ctx.lineWidth = d.s * S * 0.012;
        ctx.beginPath(); ctx.moveTo(X(d.x), Y(d.y)); ctx.lineTo(X(d.x), Y(y)); ctx.stroke();
      }
      const sc = d.s * (0.5 + 0.5 * pop);
      ctx.globalAlpha = 0.92 * a;
      ctx.setTransform(sc, 0, 0, sc * (1 + Math.min(0.25, run * 0.1)), X(d.x), Y(y));
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
    }
    ctx.globalAlpha = 1;

    // misses: a red cross where a fruit fell out
    for (let i = fx.misses.length - 1; i >= 0; i--) {
      const m = fx.misses[i], age = time - m.born;
      if (age > 1.1) { fx.misses.splice(i, 1); continue; }
      const k = Math.min(1, age / 0.15), a = age > 0.7 ? 1 - (age - 0.7) / 0.4 : 1, s = 0.045 * S * (0.6 + 0.4 * k + 0.15 * Math.sin(Math.min(1, age / 0.25) * Math.PI));
      ctx.setTransform(1, 0, 0, 1, Math.max(s * 1.5, Math.min(L.W - s * 1.5, X(m.x))), Y(0.09));
      ctx.globalAlpha = a;
      ctx.lineCap = 'round';
      for (const [w, col] of [[s * 0.55, 'rgba(60,0,10,.6)'], [s * 0.36, '#ff3b4a']]) {
        ctx.strokeStyle = col; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(-s, -s); ctx.lineTo(s, s); ctx.moveTo(s, -s); ctx.lineTo(-s, s); ctx.stroke();
      }
    }
    // texts: a combo, a record
    for (let i = fx.texts.length - 1; i >= 0; i--) {
      const t = fx.texts[i], age = time - t.born, life = t.gold ? 1.8 : 1.2;
      if (age > life) { fx.texts.splice(i, 1); continue; }
      const pop = age < 0.25 ? 0.4 + 0.6 * Math.sin((age / 0.25) * Math.PI * 0.5) * 1.15 : 1, a = age > life - 0.35 ? (life - age) / 0.35 : 1;
      const px = Math.round((t.gold ? 0.1 : 0.085) * S);
      const x = Math.max(px * 3, Math.min(L.W - px * 3, X(t.x))), y = Math.max(L.top + px * 2.4, Y(t.y + age * 0.05));
      ctx.setTransform(pop, 0, 0, pop, x, y);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = px * 0.22; ctx.strokeStyle = 'rgba(40,10,40,.8)';
      ctx.strokeText(t.text, 0, 0);
      const gr = ctx.createLinearGradient(0, -px / 2, 0, px / 2);
      gr.addColorStop(0, '#fff6b0'); gr.addColorStop(0.5, '#ffd23a'); gr.addColorStop(1, '#ff9a1a');
      ctx.fillStyle = gr; ctx.fillText(t.text, 0, 0);
      if (t.sub) {
        ctx.font = `900 ${Math.round(px * 0.8)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.lineWidth = px * 0.18; ctx.strokeText(t.sub, 0, px * 0.95);
        ctx.fillStyle = '#ffffff'; ctx.fillText(t.sub, 0, px * 0.95);
      }
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (v.flash > 0) {
      ctx.fillStyle = `rgba(255,248,230,${Math.min(1, v.flash) * 0.85})`;
      ctx.fillRect(0, 0, L.W, L.H);
      v.flash -= dt * 1.6;
    }
    if (dim > 0) { ctx.fillStyle = `rgba(8,12,34,${dim})`; ctx.fillRect(0, 0, L.W, L.H); }
  };

  // the blade's trail: a ribbon along the last moments of the finger, thick at the finger, thin at the tail
  const TRAIL = 0.16;
  const pts = [];
  function drawTrail(ctx, time, X, Y, S) {
    const tr = v.trail;
    while (tr.length && time - tr[0].t > TRAIL) tr.shift();
    // a lifted finger cuts the ribbon: only the points from its last touch on are one ribbon
    let from = 0;
    for (let i = 0; i < tr.length - 1; i++) if (tr[i].end) from = i + 1;
    if (from) tr.splice(0, from);
    if (tr.length < 2) return;
    // smooth it: Catmull-Rom, 3 points per span
    pts.length = 0;
    for (let i = 0; i < tr.length - 1; i++) {
      const p0 = tr[Math.max(0, i - 1)], p1 = tr[i], p2 = tr[i + 1], p3 = tr[Math.min(tr.length - 1, i + 2)];
      for (let k = 0; k < 3; k++) {
        const t = k / 3, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        pts.push([X(f(p0.x, p1.x, p2.x, p3.x)), Y(f(p0.y, p1.y, p2.y, p3.y)), p1.t + (p2.t - p1.t) * t]);
      }
    }
    const last = tr[tr.length - 1];
    pts.push([X(last.x), Y(last.y), last.t]);
    const n = pts.length, head = time - last.t;
    const fade = Math.max(0, 1 - head / TRAIL);
    if (fade <= 0) return;
    const ribbon = (wmax, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      const L = [], Rr = [];
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        let dx = b[0] - a[0], dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const k = Math.max(0, 1 - (time - pts[i][2]) / TRAIL), w = wmax * Math.pow(k, 0.9) * (0.25 + 0.75 * (i / (n - 1)));
        L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]); Rr.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
      }
      ctx.moveTo(L[0][0], L[0][1]);
      for (const p of L) ctx.lineTo(p[0], p[1]);
      const e = pts[n - 1], wl = wmax * fade;
      ctx.arc(e[0], e[1], wl, Math.atan2(L[n - 1][1] - e[1], L[n - 1][0] - e[0]), Math.atan2(Rr[n - 1][1] - e[1], Rr[n - 1][0] - e[0]));
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(Rr[i][0], Rr[i][1]);
      ctx.closePath();
      ctx.fill();
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = fade;
    const w = 0.022 * S;
    ribbon(w * 2.3, 'rgba(110,200,255,.22)');
    ribbon(w * 1.45, 'rgba(170,230,255,.5)');
    ribbon(w * 0.75, '#ffffff');
    ctx.globalAlpha = 1;
  }

  // the first runs: a ghost finger swipes across the first fruit
  function drawHint(ctx, time, g, X, Y, S) {
    const f = g.things.find((t) => !t.bomb);
    if (!f) return;
    const k = (time * 0.9) % 1, x0 = f.x - 0.3, x1 = f.x + 0.3;
    const x = x0 + (x1 - x0) * k, y = f.y + 0.12 - 0.24 * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8;
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 0.012 * S; ctx.lineCap = 'round';
    ctx.setLineDash([0.02 * S, 0.025 * S]);
    ctx.beginPath(); ctx.moveTo(X(x0), Y(f.y + 0.12)); ctx.lineTo(X(x), Y(y)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(X(x), Y(y), 0.035 * S, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 0.01 * S;
    ctx.beginPath(); ctx.arc(X(x), Y(y), 0.055 * S, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return v;
}

// for the icons (tools/icons.py): the sprites, painted at any size
export const paint = { wholeSprite, halfSprite, splatSprite, lensSprite, bombSprite, paintBack };
