# Swish (slice-game)

Swipe to slice the fruit: no ads, works offline.

A slicing game for the family. Fruit are thrown up from below the screen; a finger swiped across one cuts it in two,
and so does a held finger a fruit flies onto.
Everything is cut out of coloured paper, the finger cuts a slit in the backdrop, juice splashes and pales on the
wall. Three or more fruit cut in one swipe are a combo, worth that many more points. Now and then a bomb comes up
with them: touching it ends the run. Three fruit let fall end it too (every 30 cut take one miss back). The record is
kept on the device.

For a child of five too: a run starts slow (time runs at 0.78 and speeds up over a minute), one fruit at a time, no
bombs for the first twenty seconds or so; a hint finger shows in the first runs. The calm mode (the "No bombs" switch on the home screen) has
no bombs and loses nothing: fruit come gently until the pause. A classic run lasts a minute or two.

## Layout

- `public/` — the game, served as it is (no build step):
  - `core.js` — the rules, with no browser: throws, the blade, halves, combos, misses, bombs, the pace, the calm
    mode; `bot.js` — a player for the tests and `?bot` (`?seed=N` fixes a run);
  - `paper.js` — the pieces of cut paper: fruit, halves, the bomb, juice, the backdrop, the waves; `view.js` — the
    drawing: the pieces painted once per layout into sprites and moved, the blade's slit, the texts, the home screen's
    picture; the backdrop on its own canvas; `sounds.js` —
    recorded swishes, knife cuts, splats and the bomb (`sfx/`, CC0, see `CREDITS.md`); `client.js` — screens and the
    finger;
  - `hubnav.js` — the phone's "back" inside the games hub; `lang.js` and `lang/<code>.js` — the game's words in 13 languages;
  - `version.js`, `sw.js` — the version and the offline cache (`tools/release.mjs` writes both);
  - `kit/` — the shell from [game-kit](https://github.com/zxibizz/game-kit): screen and canvas, sound, saving,
    updates, languages, settings. **Not edited here**: change it in game-kit and run `tools/kit-sync.mjs`.
- `server/` — Node 22 without dependencies: static files and `/healthz`.
- `test/` — `node --test test/*.test.js`: `core.test.js` (the rules, the pace, runs of the bot), `kit.test.js` comes
  from game-kit.
- `e2e/play.py` — the game in Chromium (`pwpy e2e/play.py`), screenshots in `~/tmp/e2e/slice/`.
- `tools/icons.py` — draws the icons with the game's own sprites.

## Develop

```sh
npm start                      # http://localhost:8080
node --test test/*.test.js
node tools/release.mjs --assets   # after adding or removing a file in public/
```

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```
