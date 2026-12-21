"""Draws the game's icons with the game's own paper pieces (paper.js): pwpy tools/icons.py [game-kit checkout]

A paper watermelon cut in two over a slit in the backdrop, red juice, an orange behind, full bleed (the icons are
maskable: the picture keeps inside the middle 80 %, which every launcher shape keeps). Writes public/icons/*.png.
"""
import base64
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
JS = '''async ([size, inner]) => {
  const P = await import('./paper.js');
  const cv = P.canvas(size, size), g = cv.getContext('2d'), k = (size * inner) / 200;   // the picture: 200 units across
  const lay = (pts, col, o) => P.sheet(g, pts, col, { lit: true, ...o });
  g.scale(size / 200, size / 200);
  lay([[0, 0], [200, 0], [200, 200], [0, 200]], '#8fd0cb', { edge: 0 });
  P.at(g, 100, 100, 0, () => { lay(P.circle(118, 160), '#a9dcd6', { z: 4 }); lay(P.circle(82, 160), '#c6e9e3', { z: 4 }); });
  g.setTransform(k, 0, 0, k, size / 2, size / 2);
  const put = (draw, x, y, rot, s) => { const img = P.sprite(draw, s * k, 66), sh = P.castShadow(img, s * k, 7); g.save(); g.translate(x, y); g.save(); g.translate(3 * s, 5 * s); g.rotate(rot); g.scale(2 / k, 2 / k); g.drawImage(sh, -sh.width / 2, -sh.height / 2); g.restore(); g.rotate(rot); g.scale(1 / k, 1 / k); g.drawImage(img, -img.width / 2, -img.height / 2); g.restore(); };
  put((x) => P.whole(x, 'orange'), 52, -50, 0.2, 0.68);
  P.at(g, 4, 6, -0.55, () => {
    P.at(g, 0, 0, 0.5, () => lay(P.splat(82, 24, 11), P.LOOKS.melon.juice, { z: 3 }));
    const slit = (w) => { const o = []; for (let i = 0; i <= 30; i++) o.push([-98 + i * 6.53, -w * Math.sin((i * Math.PI) / 30) ** 0.7]); for (let i = 30; i >= 0; i--) o.push([-98 + i * 6.53, w * Math.sin((i * Math.PI) / 30) ** 0.7]); return o; };
    lay(slit(13), '#fffdf6', { z: 3, edge: 0.5 }); lay(slit(7), '#17434d', { edge: 0 });
  });
  const a = -0.55, d = 13;
  put((x) => P.halfFruit(x, 'melon'), 4 + Math.sin(a) * d, 6 - Math.cos(a) * d, a - 0.05, 1.62);
  put((x) => P.halfFruit(x, 'melon'), 4 - Math.sin(a) * d, 6 + Math.cos(a) * d, a + Math.PI - 0.05, 1.62);
  return cv.toDataURL('image/png');
}'''

with sync_playwright() as p, serve(GAME) as base:
    page = p.chromium.launch().new_page()
    page.goto(base + '/manifest.webmanifest')   # a page of the origin at its root, for the modules
    for name, size, inner in [('icon-512.png', 512, 0.78), ('icon-192.png', 192, 0.78), ('apple-touch-icon.png', 180, 0.86), ('favicon-64.png', 64, 1.0)]:
        url = page.evaluate(JS, [size, inner])
        (GAME / 'public/icons' / name).write_bytes(base64.b64decode(url.split(',', 1)[1]))
        print(name)
