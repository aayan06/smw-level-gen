# SMW Chocolate Island Level Generator

Constructive level generator based on the design patterns in `../patterns.md`,
plus a playable Phaser front end. Levels are 2D character grids composed from 8
reusable chunks stamped left to right, verified beatable by an A* solver, and
then rendered with real Super Mario World tiles you can run and jump around in.

## Tiles

`X` ground · `-` empty · `P` pipe · `?` question block · `C` coin · `E` enemy · `G` goal · `S` start

## Play

ES modules need a local server:

```
npm run serve
```

then open http://localhost:5173.

**←/→** move · **Space** or **↑** jump (tap for a hop, hold for height) · **R**
restart the level · **Regenerate** for a new one. Collect coins, land on enemies
to squash them, reach the goal post. Walking into an enemy or falling in a pit
sends you back to the start.

A local server is required, not just convenient: the renderer reads pixels back
off a canvas to key the magenta out of the Sugar Sweets sheet, and `file://`
taints the canvas and throws.

## Text output

Optionally pass a seed for a reproducible level. The solution path is overlaid
with `*`:

```
npm run generate
node generate.js 12345
```

Solver tests and solvability stats:

```
node test-solver.js
node stats.js 300
```

## Art

Terrain, pipes, coins, ? blocks, the goal post, clouds and bushes are real 16x16
tiles cropped out of the Chocolate Island 1 level map. Mario and the marshmallow
enemy come from the Sugar Sweets tileset.

```
npm run tiles
```

re-crops everything into `assets/tiles/` and writes a contact sheet next to it.
The tool has no dependencies — it decodes and re-encodes PNG with `node:zlib`.
Every crop is a real contiguous rectangle of the source; nothing is composited
or redrawn, and where a rectangle picks up a stray pixel from something else in
the scene, the colour is listed in the tile's `alsoKey` with a note saying why.

Two known compromises, both documented at the top of `src/play.js`:

- The level contains exactly one vertical green pipe and it has a Piranha Plant
  sitting in its rim, so `pipe_top_*` carry the plant. `PIPE_RIM_FROM_MAP` is
  off by default and pipes render from body tiles only.
- Landing on an enemy squashes it (`STOMP_ENABLED`). Without it, levels are
  beatable but savage — the GAP chunk drops an enemy one tile past the landing
  spot and HILLS puts one on the crest you have to jump onto.

The extraction step reads `../assets/ChocolateIsland1.png`, which lives outside
this repository, so `npm run tiles` only works in the original working copy. The
cropped tiles it produces are committed, so the game itself runs from a clean
clone.

## Structure

- `src/grid.js` — 2D tile grid (row 0 = top)
- `src/chunks.js` — the 8 chunk stamp functions (START, HILLS, GAP, PIPE, BLOCKS, ENEMY CLUSTER, BREATHER, STAIRS+GOAL)
- `src/generator.js` — composes chunks per the composition rules (hard chunks mid-level, breathers between, coin trail throughout); `generatePlayableLevel` retries until the solver approves. `LENGTH` scales how many chunks a plan strings together — 1 gives the original ~83-tile levels, 2 gives ~165
- `src/solver.js` — A* playability checker: one-tile Mario, walk right / jump (≤4 high, clears ≤4-wide gaps) / fall; pits and enemy tiles kill
- `src/rng.js` — seeded RNG so levels are reproducible
- `src/tileset.js` — loads the tile PNGs and the Sugar Sweets sheet, keys its background out, assembles the tilemap strip
- `src/play.js` — the playable scene: Arcade Physics, autotiled terrain, animation, scenery
- `src/main.js` + `index.html` — game boot and page chrome
- `tools/extract-tiles.mjs` — crops tiles out of the level map
- `generate.js` — CLI text output

Movement is tuned to stay inside the solver's assumptions: it plans jumps of up
to 4 tiles high and 5 columns across, and Mario clears ~5.7 tiles and ~7.8
columns, so being able to out-jump the plan only ever makes a level easier.
