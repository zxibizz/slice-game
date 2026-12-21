// The page: screens and input; the rules are in core.js, the drawing in view.js. The shell (window, canvas, sound,
// saving, updates, languages, settings) comes from kit/.
//
// One finger: the blade is wherever it goes while it touches the field. Every move (all the coalesced points of a
// pointer move, not one a frame: a quick swipe on a 120 Hz screen gives several) is a blade segment for the rules and
// a point of the trail. One finger at a time is the blade: a new touch takes over, and any finger still held gets it
// back by moving once the blade stands still, or at once when the blade is lifted (a palm resting on the screen, a
// second finger that came and went, a pause) — a held finger never goes dead. Standing still it cuts what flies onto it.
// Two ways to play: the classic run (misses and bombs end it, the record is kept) and the calm one for a small child
// (no bombs, nothing lost, gentle all the way; it goes on until the pause). A run is short: leaving the page pauses it.
import { IN_HUB } from './lang.js';   // first: it puts the words into the page
import { initNav, toHub } from './hubnav.js';
import { VERSION } from './version.js';
import { t } from './kit/i18n.js';
import { initShell, makeCanvas, loop, Quality, view as win } from './kit/shell.js';
import { initAudio } from './kit/audio.js';
import { load, save, loadSettings } from './kit/store.js';
import { initUpdate, home as updateHome } from './kit/update.js';
import { addIcons } from './kit/icons.js';
import { $, on, langSheet, settingsSheet, anySheetOpen, closeTopSheet, versionLabel } from './kit/ui.js';
import { perfStrip } from './kit/perf.js';
import { Game, LIVES, MIN_SPEED } from './core.js';
import { makeBot, botDriver } from './bot.js';
import { createView } from './view.js';
import { sfx } from './sounds.js';

addIcons({
  crown: 'M2 18h20v2H2zM2 7l5 4 5-7 5 7 5-4-2 10H4z',
  cross: 'M20 7.2 16.8 4 12 8.8 7.2 4 4 7.2 8.8 12 4 16.8 7.2 20 12 15.2 16.8 20 20 16.8 15.2 12z',
  leaf: 'M6.05 8.05a7 7 0 0 0-.02 9.88c1.47-3.4 4.09-6.24 7.36-7.93a15.95 15.95 0 0 0-4.99 9.92c2.6 1.23 5.8.78 7.95-1.37C19.83 15.07 20 4 20 4S8.93 4.17 6.05 8.05z',
});
const SET_KEY = 'slice.settings', SAVE_KEY = 'slice.save';
const settings = loadSettings(SET_KEY, { vol: 0.7, music: 0.4, haptic: true });
// best: the record of the classic run; runs: runs played (the swipe hint shows in the first ones until a cut)
const progress = { best: 0, runs: 0, calm: false, ...load(SAVE_KEY, 1, {}) };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(SAVE_KEY, progress);
initAudio(settings);
const query = new URLSearchParams(location.search);
const OVER_CARD = 1.4;   // seconds from the end to the card
const bot = query.has('bot');
const newSeed = () => (query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 4294967296)) >>> 0;

// ---------- the game ----------
// home; play; pause; over (the card is coming or shown)
let mode = 'home', runMode = 'classic', game = null, playDrive = null, time = 0, overAt = 0, hinting = false;

// ---------- screen ----------
let c = null, back = null, fresh = true;
const view = createView();
// Full density on phones (an iPhone is 3×): at the kit's default of 2× the edges came out soft next to the page's
// text in Bounce and Fruit (the owner noticed both times). A phone too slow for it steps the resolution down for the
// rest of the visit (Quality, kit/shell.js).
const quality = new Quality();
function resize() {
  const density = { maxDpr: 3, maxPx: 4e6, quality: quality.value };
  c = makeCanvas(document.body, c, density);
  back = makeCanvas(document.body, back, { ...density, id: 'back' });   // (the first time it goes first in the page: under)
  view.layout(c, win, back);
  const f = view.field();
  if (game) game.resize(f.w, f.h);
  fresh = true;
}
initShell({ resize });
const perf = perfStrip();

function hud() {
  const s = String(game.score), b = String(Math.max(progress.best, game.calm ? 0 : game.score));
  if ($('score').textContent !== s) {
    $('score').textContent = s;
    $('score').classList.remove('bump'); void $('score').offsetWidth; $('score').classList.add('bump');
  }
  if ($('hudBest').textContent !== b) $('hudBest').textContent = b;
  const m = String(game.misses);
  if ($('lives').dataset.m !== m) {
    $('lives').dataset.m = m;
    [...$('lives').children].forEach((x, i) => x.classList.toggle('on', i < game.misses));
  }
}
const word = (k) => t(k);
function events(g) {
  view.onEvents(g, g.events, time, word);
  for (const e of g.events) {
    switch (e.type) {
      case 'cut': sfx.cut(e.kind, e.r, e.n, (e.x / g.w - 0.5) * 0.6); hinting = false; keepBest(g); break;
      case 'combo': sfx.combo(e.n); keepBest(g); break;
      case 'throw': sfx.toss(e.n, e.bombs); break;
      case 'miss': sfx.miss(); break;
      case 'drop': sfx.drop(); break;
      case 'life': sfx.life(); break;
      case 'record': sfx.record(); break;
      case 'bomb': sfx.bomb(); break;
      case 'over': mode = 'over'; overAt = time; finish(); break;
    }
  }
  g.events.length = 0;
}
// the record as it goes (saved on the way out too: an app killed in the pause keeps it)
let savedAt = 0;
function keepBest(g) {
  if (g.calm || g.score <= progress.best) return;
  progress.best = g.score;
  if (time - savedAt > 1) { saveProgress(); savedAt = time; }
}
function botFinger(drive, g, dt) {
  const f = drive(g, dt);
  if (f) view.point(f.x, f.y, time); else view.lift();
}

let timeBase = 0;   // performance.now() / 1000 − time: the pointer's events in the frames' clock
loop((dt, now) => {
  const t0 = performance.now();
  time += dt;
  timeBase = now / 1000 - time;
  if (mode === 'play' || mode === 'over') {
    if (mode === 'play') {
      if (bot) botFinger(playDrive, game, dt);
      game.advance(dt);
      if (!finger && held.size) take([...held.values()].pop());
      if (finger) game.hold(finger.x, finger.y);
    } else game.advance(dt);
    events(game);
    hud();
    if (mode === 'over' && time - overAt > OVER_CARD && $('over').hidden) showOver();
  }
  if (mode === 'pause' && !perf && !fresh) return;   // nothing moves: the last frame stays under the pause (redrawn after a resize)
  fresh = false;
  if (mode === 'home') view.drawHome(c, time, $('room').getBoundingClientRect());
  else view.draw(c, game, { time, dt: mode === 'pause' ? 0 : dt, hint: hinting && mode === 'play' });
  if (perf) perf.draw(c.ctx, c.W, c.H, c.dpr, `v${VERSION} ${c.dpr.toFixed(2)}x`);   // (the density: Quality may have lowered it)
  const work = performance.now() - t0;
  if (perf) perf.frame(now, work);
  if (mode === 'play' && quality.watch(now - (loop.prev ?? now), work)) resize();
  loop.prev = now;
});

// ---------- input: the blade ----------
const FLICK = 0.7;     // units per s: one step this quick is a swipe by itself
const LOOK = 0.1;      // s: a slower finger is judged by how far it got in this time (a trembling one gets nowhere)
const IDLE = 0.12;     // s with no cutting move: another held finger that moves is the blade then
let finger = null;     // { id, x, y, at, movedAt, swishAt, run, past: [{ x, y, at }] }
const held = new Map();   // every finger on the field: pointerId → its last event
const onControl = (e) => e.target.closest?.('button, a, .screen');
function take(e) {
  if (finger) { view.lift(); game.strokeEnd(); }
  const p = view.toWorld(e.clientX, e.clientY), at = e.timeStamp / 1000;
  finger = { id: e.pointerId, x: p.x, y: p.y, at, movedAt: at, swishAt: -1, run: 0, past: [{ ...p, at }] };
  game.strokeStart();
  view.point(p.x, p.y, at - timeBase);
}
// (the canvases take no touches themselves, see index.html: one made anew under a held finger would take the rest of
// that touch with it on iOS)
document.addEventListener('pointerdown', (e) => {
  if (e.isPrimary) held.clear();   // the first finger down: none can be left from before
  if (mode !== 'play' || onControl(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
  held.set(e.pointerId, e);
  take(e);
});
document.addEventListener('pointermove', (e) => {
  if (held.has(e.pointerId)) {
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) held.delete(e.pointerId); else held.set(e.pointerId, e);
  }
  if (mode !== 'play') return;
  if (!finger || e.pointerId !== finger.id) {
    // a finger held since before: the blade is free, or stands still under another one
    if (!(e.buttons & 1) || e.target.closest?.('#hud button') || (finger && e.timeStamp / 1000 - finger.movedAt < IDLE)) return;
    take(e);
    return;
  }
  if (e.pointerType === 'mouse' && !(e.buttons & 1)) { lift(e); return; }   // let go outside the window
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const ev of list.length ? list : [e]) {
    // (dt at most 0.05 s: after the finger stood still with no events, a flick is timed from about now)
    const p = view.toWorld(ev.clientX, ev.clientY), at = ev.timeStamp / 1000, dt = Math.min(0.05, Math.max(0.001, at - finger.at));
    const d = Math.hypot(p.x - finger.x, p.y - finger.y), past = finger.past;
    while (past.length > 1 && at - past[0].at > LOOK) past.shift();
    let speed = d / dt;
    if (speed < FLICK) speed = Math.hypot(p.x - past[0].x, p.y - past[0].y) / Math.max(0.03, at - past[0].at);
    if (speed >= MIN_SPEED) finger.movedAt = at;
    if (d > 0) game.blade(finger.x, finger.y, p.x, p.y, d / Math.max(speed, 1e-6));
    finger.run = speed > 1.6 ? finger.run + d : 0;
    if (finger.run > 0.12 && at - finger.swishAt > 0.25) { sfx.swish(speed); finger.swishAt = at; }
    finger.x = p.x; finger.y = p.y; finger.at = at;
    past.push({ ...p, at });
    view.point(p.x, p.y, at - timeBase);
  }
});
function lift(e) {
  held.delete(e.pointerId);
  if (!finger || e.pointerId !== finger.id) return;
  finger = null;
  view.lift();
  if (game && mode === 'play') game.strokeEnd();
}
document.addEventListener('pointerup', lift);
document.addEventListener('pointercancel', lift);
document.addEventListener('keydown', (e) => {
  if (anySheetOpen() || e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); }
  else if (e.code === 'Space' || e.code === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON' || document.activeElement?.tagName === 'A') return;   // the button takes it
    e.preventDefault();
    if (mode === 'home') start(homeMode());
    else if (mode === 'pause') resume();
    else if (mode === 'over' && !$('over').hidden) start(runMode);
  }
});

// ---------- screens ----------
const screens = ['home', 'pause', 'over'];
function show(id) { for (const s of screens) $(s).hidden = s !== id; $('hud').hidden = id === 'home' || id === 'over'; }
function showHome() {
  mode = 'home';
  finger = null;
  show('home');
  $('bestN').textContent = String(progress.best);
  view.clear();
  updateHome();
}
function start(m = runMode) {
  runMode = m;
  mode = 'play';
  finger = null;
  game = new Game(newSeed(), { mode: m, ...view.field() });
  game.best = progress.best;
  playDrive = bot ? botDriver(makeBot({ skill: 0.97, clumsy: 0, react: 0.25, rest: 0.12, seed: newSeed() })) : null;
  hinting = progress.runs < 3 && progress.best < 10;
  progress.runs++; saveProgress();
  view.clear();
  document.body.classList.toggle('calm', m === 'calm');
  $('lives').innerHTML = Array.from({ length: LIVES }, () => '<svg><use href="#i-cross"/></svg>').join('');
  $('lives').dataset.m = '';
  hud();
  show(null);
}
function finish() {
  if (game && !game.calm && game.score > progress.best) progress.best = game.score;
  saveProgress();
}
function showOver() {
  $('overScore').textContent = String(game.score);
  $('overBest').textContent = String(progress.best);
  $('newRec').hidden = !(game.score > game.best && game.score > 0);
  show('over');
}
function pause() {
  if (mode !== 'play') return;
  if (finger) { finger = null; view.lift(); game.strokeEnd(); }
  mode = 'pause'; show('pause');
}
function resume() { mode = 'play'; show(null); }

const homeMode = () => (progress.calm ? 'calm' : 'classic');
const showCalm = () => $('btnCalm').setAttribute('aria-checked', String(!!progress.calm));
showCalm();
on('btnPlay', () => start(homeMode()));
on('btnCalm', () => { progress.calm = !progress.calm; saveProgress(); showCalm(); });   // a switch: the play button starts the run
on('btnPause', pause);
on('btnResume', resume);
on('btnHome', () => { finish(); showHome(); });
on('btnAgain', () => { finish(); start(runMode); });
on('btnRetry', () => start(runMode));
on('btnOverHome', showHome);
const langs = langSheet({ beforeReload: () => saveProgress() });
const sets = settingsSheet(settings, { save: saveSettings, preview: sfx.tap });
on('btnLang', () => langs.open());
$('btnHub').hidden = !IN_HUB;   // a button back to the hub when opened inside it
$('btnHub').addEventListener('click', (e) => { e.preventDefault(); toHub(); });
// the phone's "back": in a run — the pause (at the end — the home screen), on the home screen — out to the hub
initNav({ inside: () => mode !== 'home' || anySheetOpen(), back: () => { if (closeTopSheet()) return; if (mode === 'over') showHome(); else pause(); } });
on('btnSet', () => sets.open());
on('btnPauseSet', () => sets.open());
// leaving the page pauses the run
// (a finger lifted while the page is away may never be told of)
document.addEventListener('visibilitychange', () => { if (document.hidden) held.clear(); });
addEventListener('blur', () => held.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && !bot) pause(); });
addEventListener('pagehide', () => saveProgress());
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
document.title = t('app.name');
// the name: letters of coloured paper, cut through by one swipe (two copies, each clipped to its side of the cut)
{
  const h = document.querySelector('#home h1'), name = t('app.name'), chars = [...name];
  h.style.setProperty('--n', String(chars.reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 1.6 : 1), 0)));
  h.setAttribute('aria-label', name);
  h.replaceChildren(...['up', 'low'].map((half) => {
    const s = document.createElement('span');
    s.className = half; s.setAttribute('aria-hidden', 'true');
    const w = document.createElement('span');
    w.append(...chars.map((ch) => { const l = document.createElement('i'); l.textContent = ch; return l; }));
    s.append(w);
    return s;
  }));
}
showHome();
window.__slice = { get mode() { return mode; }, get game() { return game; }, progress, view, start, pause };   // for the browser checks
