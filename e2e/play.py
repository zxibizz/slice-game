"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen with its picture; play starts a classic run with the swipe hint (a first visit);
- a swipe of a finger across a fruit cuts it in the swipe itself (before the finger lifts): halves, juice, stains,
  a point; a slow drag cuts too, and so does a finger held still under a fruit (a bomb is let by); a swipe through three is a combo; a touch on the pause button cuts nothing;
- a held finger never goes dead: after a pause, after a second finger, with the canvas made anew under it;
- a fruit let fall is a miss (a red cross in the top bar); a bomb touched ends the run: the card with the points and
  the record comes up, the record is saved; again starts a new run;
- calm: no crosses and no record in the bar, fruit fall out with nothing lost;
- the bot (?bot) plays a run for a while;
- phones upright and on their side, a tablet and a desktop: the fruit fly inside the screen.
The shell itself (offline, update, iPhone window, languages) is checked by game-kit's e2e/shell.py.
Screenshots: ~/tmp/e2e/slice/.
"""
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import Check, serve, shots, watch_errors  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
OUT = shots(GAME)
# the sounds of public/sounds.js
SFX = ['swish1', 'swish2', 'swish3', 'slice1', 'slice2', 'splat1', 'splat2', 'splat3', 'splat4', 'boom', 'rumble', 'toss', 'thud', 'combo', 'chime1', 'chime2', 'record', 'fizz']
# freeze the run and put things where the check wants them: [kind, x, y] in field units
STAGE = '''(list) => { const g = __slice.game; g.things.length = 0; g.queue.length = 0; g.nextWave = 1e9;
  for (const [k, x, y] of list) { const f = g.spawn(k, { x, y, vx: 0, vy: 0 }, k === 'bomb'); f.vr = 0; f.frozen = true; }
  if (!g._adv) { g._adv = g.advance; g.advance = function (dt) { const keep = this.things.filter((f) => f.frozen).map((f) => [f, f.x, f.y]); this._adv(dt); for (const [f, x, y] of keep) { f.x = x; f.y = y; f.vy = 0; } }; } }'''
# field units → CSS px
PX = '''([x, y]) => { const L = __slice.view.L; return [x * L.S / L.u, (L.H - y * L.S) / L.u]; }'''


def main():
    c = Check('slice: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        page = ctx.new_page()
        errors = watch_errors(page)
        page.goto(base + '/?lang=ru')
        page.wait_for_selector('#home:not([hidden])')
        page.wait_for_timeout(3500)
        page.screenshot(path=str(OUT / 'home.png'))
        c.ok(page.evaluate('__slice.mode') == 'home' and page.evaluate('!!__slice.view.hero'), 'the home screen with its picture')
        page.click('#btnPlay')
        page.wait_for_function('__slice.mode === "play"')
        c.ok(page.evaluate('__slice.game.mode') == 'classic' and page.evaluate('__slice.game.score') == 0, 'play: a classic run')
        page.wait_for_function('__slice.game.things.length > 0', timeout=5000)
        page.wait_for_timeout(900)
        page.screenshot(path=str(OUT / 'start.png'))
        bad = page.evaluate('''async (ids) => { const ctx = new AudioContext(), bad = [];
          for (const id of ids)
            try { const b = await ctx.decodeAudioData(await (await fetch(`sfx/${id}.wav`)).arrayBuffer()); if (b.duration < 0.03) bad.push(id); } catch (e) { bad.push(id); }
          return bad; }''', SFX)
        c.ok(not bad, 'the recordings load and decode: ' + ', '.join(bad))

        cdp = ctx.new_cdp_session(page)

        def touch(kind, px=0, py=0):
            cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': px, 'y': py}]})

        def swipe(a, z, steps=8, gap=10, lift=True):
            (x0, y0), (x1, y1) = page.evaluate(PX, a), page.evaluate(PX, z)
            touch('touchStart', x0, y0)
            for i in range(1, steps + 1):
                page.wait_for_timeout(gap)
                touch('touchMove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)
            if lift:
                touch('touchEnd')

        # a swipe cuts, before the finger lifts
        page.evaluate(STAGE, [['orange', 0.5, 1.2]])
        swipe([0.15, 1.25], [0.85, 1.15], lift=False)
        page.wait_for_timeout(40)
        c.ok(page.evaluate('__slice.game.score') == 1 and page.evaluate('__slice.game.halves.length') == 2, 'a swipe cuts the fruit in two before the finger lifts')
        page.screenshot(path=str(OUT / 'cut.png'))
        touch('touchEnd')
        page.wait_for_timeout(150)
        c.ok(page.evaluate('__slice.view.fx.splats.length') >= 1 and page.evaluate('__slice.view.fx.drops.length') > 5, 'juice: drops in the air and a stain on the wall')
        # a finger held still cuts the fruit that comes onto it, and lets a bomb by; a slow drag cuts too
        page.evaluate(STAGE, [])
        x, y = page.evaluate(PX, [0.5, 1.2])
        touch('touchStart', x, y)
        page.wait_for_timeout(300)
        page.evaluate(STAGE, [['lemon', 0.5, 1.2]])
        page.wait_for_timeout(150)
        c.ok(page.evaluate('__slice.game.score') == 2, 'a finger held still cuts the fruit that comes onto it')
        page.evaluate(STAGE, [['bomb', 0.5, 1.2]])
        for i in range(30):
            page.wait_for_timeout(15)
            touch('touchMove', x + i % 2, y)
        touch('touchEnd')
        c.ok(page.evaluate('__slice.game.score') == 2 and not page.evaluate('__slice.game.over'), 'a finger trembling in place lets a bomb by')
        page.evaluate(STAGE, [['apple', 0.5, 1.2]])
        swipe([0.3, 1.2], [0.7, 1.2], steps=20, gap=60)
        c.ok(page.evaluate('__slice.game.score') == 3, 'a slow drag across a fruit cuts it')
        # a held finger stays the blade whatever comes between (the touch goes on: no new touchstart)
        page.evaluate('__slice.game.score = 1')
        held = '''(what) => { const at = (type, id, x, y) => document.body.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, bubbles: true }));
          const g = __slice.game, L = __slice.view.L, px = (x) => x * L.S / L.u, y = (L.H - 1.2 * L.S) / L.u, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
          return (async () => {
            at('pointerdown', 21, px(0.1), y); at('pointermove', 21, px(0.12), y);
            if (what === 'pause') { __slice.pause(); at('pointermove', 21, px(0.1), y); await wait(50); document.getElementById('btnResume').click(); }
            if (what === 'second') { at('pointerdown', 22, px(0.5), y + 300); await wait(30); at('pointerup', 22, px(0.5), y + 300); }
            if (what === 'palm') { at('pointerdown', 22, px(0.5), y + 300); await wait(200); }
            if (what === 'canvas') { dispatchEvent(new Event('resize')); await wait(50); }
            const was = g.score;
            for (let i = 0; i <= 20; i++) { at('pointermove', 21, px(0.1 + i * 0.04), y); await wait(10); }
            at('pointerup', 21, px(0.9), y); at('pointerup', 22, px(0.5), y + 300);
            return g.score - was; })(); }'''
        for what in ['pause', 'second', 'palm', 'canvas']:
            page.evaluate(STAGE, [['apple', 0.5, 1.2]])
            c.ok(page.evaluate(held, what) == 1, f'a held finger still cuts: {what}')
        page.evaluate('__slice.game.score = 1')
        # three in one swipe: a combo
        page.evaluate(STAGE, [['kiwi', 0.25, 1.0], ['plum', 0.5, 1.02], ['lemon', 0.75, 0.98]])
        swipe([0.05, 1.0], [0.95, 1.0], steps=10)
        page.wait_for_timeout(80)
        page.screenshot(path=str(OUT / 'combo.png'))
        c.ok(page.evaluate('__slice.game.score') == 1 + 3 + 3, f'three in one swipe: 3 points and a combo of 3 more ({page.evaluate("__slice.game.score")})')
        # the pause button cuts nothing
        page.evaluate(STAGE, [['peach', 0.12, 2.05]])
        page.click('#btnPause')
        c.ok(not page.is_hidden('#pause') and page.evaluate('__slice.game.score') == 7, 'the pause button pauses and cuts nothing')
        page.click('#btnResume')
        # a fruit let fall: a miss
        page.evaluate('(() => { const g = __slice.game; g.things.length = 0; g.spawn("melon", { x: 0.5, y: 0.1, vx: 0, vy: -0.5 }); })()')
        page.wait_for_function('__slice.game.misses === 1', timeout=4000)
        page.wait_for_timeout(100)
        page.screenshot(path=str(OUT / 'miss.png'))
        c.ok(page.evaluate("document.querySelectorAll('#lives svg.on').length") == 1, 'a fruit let fall is a miss: one red cross in the bar')
        # a bomb: the end
        page.evaluate(STAGE, [['bomb', 0.5, 1.2]])
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / 'bomb.png'))
        swipe([0.2, 1.2], [0.8, 1.2])
        page.wait_for_timeout(120)
        page.screenshot(path=str(OUT / 'boom.png'))
        c.ok(page.evaluate('__slice.mode') == 'over' and page.evaluate('__slice.game.overBy') == 'bomb', 'a bomb touched ends the run')
        page.wait_for_selector('#over:not([hidden])', timeout=4000)
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT / 'over.png'))
        c.ok(page.text_content('#overScore') == '7' and page.evaluate('__slice.progress.best') == 7, 'the card shows the points, the record is kept')
        c.ok('"best":7' in (page.evaluate("localStorage.getItem('slice.save')") or ''), 'the record is saved on the device')
        page.click('#btnRetry')
        c.ok(page.evaluate('__slice.mode') == 'play' and page.evaluate('__slice.game.score') == 0 and page.evaluate('__slice.game.best') == 7, 'again: a new run with the record to beat')

        # calm
        page.click('#btnPause')
        page.click('#btnHome')
        page.click('#btnCalm')
        page.wait_for_timeout(300)
        c.ok(page.evaluate('__slice.mode') == 'home' and page.get_attribute('#btnCalm', 'aria-checked') == 'true', 'the "No bombs" switch only switches, no run starts')
        page.screenshot(path=str(OUT / 'home-calm.png'))
        page.click('#btnPlay')
        page.wait_for_function('__slice.mode === "play"')
        c.ok(page.evaluate('__slice.game.mode') == 'calm' and page.evaluate("getComputedStyle(document.getElementById('lives')).visibility") == 'hidden', 'calm: a run with no crosses in the bar')
        page.evaluate('(() => { const g = __slice.game; for (let i = 0; i < 4; i++) g.spawn("apple", { x: 0.2 + i * 0.2, y: 0.1, vx: 0, vy: -0.5 }); })()')
        page.wait_for_timeout(1200)
        c.ok(page.evaluate('__slice.game.misses') == 0 and page.evaluate('__slice.mode') == 'play', 'calm: fruit fall out and nothing is lost')
        page.screenshot(path=str(OUT / 'calm.png'))

        # the bot plays
        page.goto(base + '/?lang=ru&bot&seed=3')
        page.wait_for_selector('#home:not([hidden])')
        page.click('#btnPlay')
        page.wait_for_function('__slice.game.score >= 15 || __slice.mode === "over"', timeout=120000)
        page.screenshot(path=str(OUT / 'bot.png'))
        c.ok(page.evaluate('__slice.game.score') >= 15, 'the bot slices fifteen fruit')

        # sizes: the fruit fly inside the screen
        for name, w, h in [('phone-side', 844, 390), ('tablet', 820, 1180), ('desktop', 1440, 900), ('small', 360, 640)]:
            pg = b.new_page(viewport={'width': w, 'height': h})
            more = watch_errors(pg)
            pg.goto(base + '/?lang=ru&bot&seed=4')
            pg.wait_for_selector('#home:not([hidden])')
            pg.evaluate("__slice.start('classic')")
            box = pg.evaluate('''() => new Promise((ok) => { let lo = 1e9, hi = -1e9, top = 0, n = 0; const L = __slice.view.L;
              const tick = () => { for (const f of __slice.game.things) { if (f.y > 0) { lo = Math.min(lo, f.x); hi = Math.max(hi, f.x); top = Math.max(top, f.y); } }
                if (++n < 400) requestAnimationFrame(tick); else ok({ lo, hi, top, w: L.w, h: L.h }); }; tick(); })''')
            c.ok(box['lo'] >= -0.05 and box['hi'] <= box['w'] + 0.05 and box['top'] < box['h'], f'{name}: the fruit fly inside the screen ({box["lo"]:.2f}..{box["hi"]:.2f} of {box["w"]:.2f}, top {box["top"]:.2f} of {box["h"]:.2f})')
            pg.screenshot(path=str(OUT / f'{name}.png'))
            errors.extend(more)
            pg.close()
        # (Chrome's note on the kit's double-tap guard: a touchend soon after a swipe can't be cancelled — harmless)
        errors = [e for e in errors if 'Ignored attempt to cancel a touchend' not in e]
        c.ok(not errors, 'no errors on the page: ' + '; '.join(errors[:3]))
        b.close()
    c.done()


main()
