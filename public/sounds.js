// The game's sounds. The swish of the blade, the knife, the juicy splats, the bomb and the chimes are recordings (CC0,
// OpenGameArt; sources in CREDITS.md), public/sfx/*.wav, loaded once on the first sound and played through the kit's
// effects bus; until they are loaded (or offline before the first load) the kit's notes stand in where it matters.
// Soft and low, as the owner asked of an earlier game (Bounce, 2026-12-08: "too high, they cut"): a low-pass on
// everything. Many cuts at once (a combo, a big wave) do not pile up into a roar: a few sounds per moment at most.
import { note, semi, vary, haptic, live, fxBus } from './kit/audio.js';

const FILES = ['swish1', 'swish2', 'swish3', 'slice1', 'slice2', 'splat1', 'splat2', 'splat3', 'splat4', 'boom', 'rumble', 'toss', 'thud', 'combo', 'chime1', 'chime2', 'record', 'fizz'];
export const SFX_FILES = FILES;
const bufs = {};
let loading = false, failedAt = -1e9;
function loadAll(ctx) {
  if (loading || performance.now() - failedAt < 30000) return;
  loading = true;
  const decode = (ab) => new Promise((ok, no) => { const p = ctx.decodeAudioData(ab, ok, no); if (p && p.catch) p.catch(no); });   // old Safari: callbacks only
  Promise.all(FILES.map((id) => fetch(`sfx/${id}.wav`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(decode).then((b) => { bufs[id] = b; })))
    .catch(() => { failedAt = performance.now(); loading = false; });
}
let tone = null, toneCtx = null;
function bus(ctx) {
  if (toneCtx !== ctx) {
    const lp = ctx.createBiquadFilter(), low = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.5;
    low.type = 'lowshelf'; low.frequency.value = 220; low.gain.value = 3;
    lp.connect(low); low.connect(fxBus());
    tone = lp; toneCtx = ctx;
  }
  return tone;
}
// a recording, if it is here: rate — its pitch (1 as recorded), vol — 0..1; false — not loaded yet (the caller stands in)
function play(id, { rate = 1, vol = 0.6, delay = 0, lp = 0, pan = 0 } = {}) {
  const ctx = live();
  if (!ctx) return true;   // no sound now (muted, hidden): nothing to stand in for
  if (!bufs[id]) { loadAll(ctx); return false; }
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = bufs[id]; src.playbackRate.value = rate;
  g.gain.value = vol;
  let head = src;
  if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.4; head.connect(f); head = f; }
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); head.connect(p); head = p; }
  head.connect(g);
  g.connect(bus(ctx));
  src.start(ctx.currentTime + delay);
  return true;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];   // pentatonic, two octaves
// at most a few sounds of a kind in a moment
const recent = {};
function room(kind, max, win = 0.06) {
  const now = performance.now() / 1000, list = (recent[kind] ||= []);
  while (list.length && now - list[0] > win) list.shift();
  if (list.length >= max) return false;
  list.push(now);
  return true;
}

export const sfx = {
  tap() { if (!play('chime1', { vol: 0.35, rate: 0.9 })) note(440, { type: 'triangle', vol: 0.12, dur: 0.1, lp: 1800 }); },
  // the blade cuts the air (once a stroke gets fast, and again on a long one)
  swish(speed) { play(pick(['swish1', 'swish2', 'swish3']), { rate: (0.62 + Math.min(0.25, speed * 0.04)) * vary(0.05), vol: 0.32, lp: 3600 }); },
  // a fruit is cut: the knife, a splat (a big fruit lower and wetter), a little higher for each cut in a stroke
  cut(kind, r, n, pan) {
    if (!room('cut', 3)) return;
    const big = r > 0.1, up = semi(1, Math.min(6, (n - 1) * 1.2));
    play(pick(['slice1', 'slice2']), { rate: 0.85 * vary(0.06) * up, vol: 0.32, lp: 4200, pan });
    if (!play(pick(['splat1', 'splat2', 'splat3', 'splat4']), { rate: (big ? 0.78 : 1.0) * vary(0.07), vol: big ? 0.75 : 0.6, lp: big ? 2600 : 3400, pan, delay: 0.012 }))
      note(180, { type: 'sine', vol: 0.12, dur: 0.12, to: 90 });
    haptic(big ? 14 : 8);
  },
  combo(n) {
    play('combo', { vol: 0.5, rate: 0.95, lp: 3400 });
    for (let i = 0; i < Math.min(n, 6); i++) {
      const step = LADDER[Math.min(LADDER.length - 1, i + 2)];
      if (!play(i % 2 ? 'chime2' : 'chime1', { rate: semi(1, step * 0.5 - 4), vol: 0.32, delay: 0.06 + i * 0.07, lp: 3000 }))
        note(semi(392, step), { type: 'triangle', vol: 0.08, dur: 0.16, delay: 0.06 + i * 0.07, lp: 2000 });
    }
    haptic([12, 30, 12]);
  },
  // fruit thrown up from below: a soft thump; a bomb fizzes
  toss(n, bombs) {
    if (n) play('toss', { vol: 0.32 + Math.min(0.2, n * 0.04), rate: 0.75 * vary(0.06), lp: 1800 });
    if (bombs) play('fizz', { vol: 0.28, rate: 0.7, lp: 3000, delay: 0.05 });
  },
  miss() {
    play('thud', { vol: 0.6, rate: 0.7, lp: 1400 });
    note(semi(262, 4), { type: 'triangle', vol: 0.08, dur: 0.18, lp: 1500 });
    note(semi(262, -1), { type: 'triangle', vol: 0.08, dur: 0.25, delay: 0.12, lp: 1500 });
    haptic(30);
  },
  drop() { play('thud', { vol: 0.25, rate: 0.75, lp: 1200 }); },
  bomb() {
    if (!play('boom', { vol: 0.75, rate: 0.85, lp: 2800 })) note(80, { type: 'sine', vol: 0.3, dur: 0.6, to: 40 });
    play('rumble', { vol: 0.8, rate: 0.9, delay: 0.02 });
    haptic([60, 40, 90]);
  },
  life() { for (const [i, n] of [0, 4, 7].entries()) if (!play('chime1', { rate: semi(1, n - 2), vol: 0.3, delay: i * 0.07, lp: 3000 })) note(semi(523, n), { type: 'triangle', vol: 0.08, dur: 0.14, delay: i * 0.07, lp: 2000 }); },
  record() {
    if (!play('record', { vol: 0.55, rate: 0.95 })) for (const [i, n] of [0, 4, 7, 12, 16].entries()) note(semi(392, n), { type: 'triangle', vol: 0.1, dur: 0.2, delay: i * 0.07, lp: 2000 });
    haptic([20, 40, 20]);
  },
};
