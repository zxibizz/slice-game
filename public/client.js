// The page: screens and input; the rules are in core.js, the drawing in view.js. The shell (window, canvas, sound,
// saving, updates, languages, settings) comes from kit/.
//
// One finger: the blade is wherever it goes while it touches the field. Every move (all the coalesced points of a
// pointer move, not one a frame: a quick swipe on a 120 Hz screen gives several) is a blade segment for the rules and
// a point of the trail. One finger is the blade: a new touch takes over from one still held (whose lift may have been
// lost with a canvas made anew).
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
import { Game, LIVES } from './core.js';
import { makeBot, botDriver } from './bot.js';
import { createView } from './view.js';
import { sfx } from './sounds.js';

addIcons({
  crown: 'M2 18h20v2H2zM2 7l5 4 5-7 5 7 5-4-2 10H4z',
  cross: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  leaf: 'M6.05 8.05a7 7 0 0 0-.02 9.88c1.47-3.4 4.09-6.24 7.36-7.93a15.95 15.95 0 0 0-4.99 9.92c2.6 1.23 5.8.78 7.95-1.37C19.83 15.07 20 4 20 4S8.93 4.17 6.05 8.05z',
});
const SET_KEY = 'slice.settings', SAVE_KEY = 'slice.save';
const settings = loadSettings(SET_KEY, { vol: 0.7, music: 0.4, haptic: true });
// best: the record of the classic run; runs: runs played (the swipe hint shows in the first ones until a cut)
const progress = { best: 0, runs: 0, ...load(SAVE_KEY, 1, {}) };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(SAVE_KEY, progress);
initAudio(settings);
const query = new URLSearchParams(location.search);
const OVER_CARD = 1.4;   // seconds from the end to the card
const bot = query.has('bot');
const newSeed = () => (query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 4294967296)) >>> 0;

// ---------- the game ----------
// home (the demo plays behind the title); play; pause; over (the card is coming or shown)
let mode = 'home', runMode = 'classic', game = null, demo = null, demoDrive = null, demoEnd = 0, playDrive = null, time = 0, overAt = 0, hinting = false;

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
  for (const g of [game, demo]) if (g) g.resize(f.w, f.h);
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
function events(g, sound) {
  view.onEvents(g, g.events, time, word);
  if (sound) for (const e of g.events) {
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
// the home screen's demo: the bot slices away, round and round
function demoGame() {
  if (!demo || (demo.over && time - demoEnd > 2)) {
    const f = view.field();
    demo = new Game(11 + Math.floor(time * 7), { mode: 'calm', ...f });
    demoDrive = botDriver(makeBot({ skill: 0.9, react: 0.35, rest: 0.25, seed: 5 + Math.floor(time) }));
    demoGame.t0 = time;
  }
  return demo;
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
    } else game.advance(dt);
    events(game, true);
    hud();
    if (mode === 'over' && time - overAt > OVER_CARD && $('over').hidden) showOver();
  } else if (mode === 'home') {
    const d = demoGame();
    if (!d.over && time - demoGame.t0 > 50) { d.end('misses'); demoEnd = time; }   // a fresh demo now and then
    botFinger(demoDrive, d, dt);
    d.advance(dt);
    events(d, false);
  }
  if (mode === 'pause' && !perf && !fresh) return;   // nothing moves: the last frame stays under the pause (redrawn after a resize)
  const g = mode === 'home' ? demo : game;
  if (!g) return;
  fresh = false;
  view.draw(c, g, { time, dt: mode === 'pause' ? 0 : dt, hint: hinting && mode === 'play', dim: mode === 'home' ? 0.22 : 0 });
  if (perf) perf.draw(c.ctx, c.W, c.H, c.dpr, `v${VERSION} ${c.dpr.toFixed(2)}x`);   // (the density: Quality may have lowered it)
  const work = performance.now() - t0;
  if (perf) perf.frame(now, work);
  if (mode === 'play' && quality.watch(now - (loop.prev ?? now), work)) resize();
  loop.prev = now;
});

// ---------- input: the blade ----------
let finger = null;   // { id, x, y, at, swishAt, run }
function fingerAt(e) { return view.toWorld(e.clientX, e.clientY); }
document.addEventListener('pointerdown', (e) => {
  if (mode !== 'play' || e.target !== c.cv || (e.pointerType === 'mouse' && e.button !== 0)) return;
  // a new touch is the blade: one still held is let go (its lift may have been lost with a canvas made anew)
  if (finger) { view.lift(); game.strokeEnd(); }
  const p = fingerAt(e);
  finger = { id: e.pointerId, x: p.x, y: p.y, at: e.timeStamp / 1000, swishAt: -1, run: 0 };
  game.strokeStart();
  view.point(p.x, p.y, e.timeStamp / 1000 - timeBase);
});
document.addEventListener('pointermove', (e) => {
  if (!finger || e.pointerId !== finger.id) return;
  if (mode !== 'play') { finger = null; return; }
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const ev of list.length ? list : [e]) {
    // (dt at most 0.05 s: after the finger stood still with no events, a flick is timed from about now)
    const p = fingerAt(ev), at = ev.timeStamp / 1000, dt = Math.min(0.05, Math.max(0.001, at - finger.at));
    const d = Math.hypot(p.x - finger.x, p.y - finger.y);
    game.blade(finger.x, finger.y, p.x, p.y, dt);
    const speed = d / dt;
    finger.run = speed > 1.6 ? finger.run + d : 0;
    if (finger.run > 0.12 && at - finger.swishAt > 0.25) { sfx.swish(speed); finger.swishAt = at; }
    finger.x = p.x; finger.y = p.y; finger.at = at;
    view.point(p.x, p.y, at - timeBase);
  }
});
function lift(e) {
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
    if (mode === 'home') start('classic');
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
  demo = null;   // a fresh demo (the old one stood still under the run)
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

on('btnPlay', () => start('classic'));
on('btnCalm', () => start('calm'));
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
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && !bot) pause(); });
addEventListener('pagehide', () => saveProgress());
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
document.title = t('app.name');
showHome();
window.__slice = { get mode() { return mode; }, get game() { return game; }, get demo() { return demo; }, progress, view, start, pause };   // for the browser checks
