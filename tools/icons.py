"""Draws the game's icons with the game's own sprites (view.js): pwpy tools/icons.py [game-kit checkout]

A watermelon cut in two by a white swoosh, juice flying, an orange behind, on the game's deep blue wall, full bleed
(the icons are maskable: the picture keeps inside the middle 80 %, which every launcher shape keeps).
Writes public/icons/*.png.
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
  const { paint, LOOKS } = await import('./view.js');
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  paint.paintBack({ ctx, W: size, H: size });
  const u = size * inner, cx = size / 2, cy = size / 2;
  const put = (img, x, y, rot, sc = 1, a = 1) => { ctx.globalAlpha = a; ctx.setTransform(Math.cos(rot) * sc, Math.sin(rot) * sc, -Math.sin(rot) * sc, Math.cos(rot) * sc, x, y); ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; };
  // a stain behind
  put(paint.splatSprite(LOOKS.melon.juice + 'bb', u * 0.16, 7), cx + u * 0.02, cy + u * 0.04, 0.4, 1.7, 0.9);
  // an orange behind, upper right
  put(paint.wholeSprite('orange', u * 0.2), cx + u * 0.3, cy - u * 0.28, 0.2);
  // the watermelon's halves parting along the cut
  const r = u * 0.34, a = -0.55, nx = -Math.sin(a), ny = Math.cos(a);
  const half = paint.halfSprite('melon', r);
  put(half, cx - nx * r * 0.28 - u * 0.04, cy - ny * r * 0.28 + u * 0.02, a, 1);
  put(half, cx + nx * r * 0.28 - u * 0.04, cy + ny * r * 0.28 + u * 0.06, a + Math.PI, 1);
  // drops
  const drop = (x, y, s) => { ctx.fillStyle = LOOKS.melon.juice; ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.3, 0, Math.PI * 2); ctx.fill(); };
  for (const [x, y, s] of [[0.36, -0.06, 0.035], [0.44, 0.06, 0.022], [-0.42, 0.12, 0.03], [-0.36, 0.26, 0.018], [0.3, 0.2, 0.02], [-0.18, -0.3, 0.02]]) drop(cx + x * u, cy + y * u, s * u);
  // the swoosh: a tapered white blade along the cut
  const L = u * 0.62, dx = Math.cos(a), dy = Math.sin(a), ox = cx - u * 0.04 - dx * L * 0.5, oy = cy + u * 0.04 - dy * L * 0.5;
  for (const [w, col] of [[0.075, 'rgba(110,200,255,.3)'], [0.05, 'rgba(170,230,255,.6)'], [0.026, '#ffffff']]) {
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.quadraticCurveTo(ox + dx * L * 0.5 - dy * w * u, oy + dy * L * 0.5 + dx * w * u, ox + dx * L, oy + dy * L);
    ctx.arc(ox + dx * L, oy + dy * L, w * u * 0.5, a - Math.PI / 2, a + Math.PI / 2);
    ctx.quadraticCurveTo(ox + dx * L * 0.5 + dy * w * u * 0.2, oy + dy * L * 0.5 - dx * w * u * 0.2, ox, oy);
    ctx.fill();
  }
  return cv.toDataURL('image/png');
}'''

with sync_playwright() as p, serve(GAME) as base:
    page = p.chromium.launch().new_page()
    page.goto(base + '/manifest.webmanifest')   # a page of the origin at its root, for the modules
    for name, size, inner in [('icon-512.png', 512, 0.78), ('icon-192.png', 192, 0.78), ('apple-touch-icon.png', 180, 0.86), ('favicon-64.png', 64, 1.0)]:
        url = page.evaluate(JS, [size, inner])
        (GAME / 'public/icons' / name).write_bytes(base64.b64decode(url.split(',', 1)[1]))
        print(name)
