# SMW Chocolate Island Level Generator

Constructive level generator based on the design patterns in `../patterns.md`.
Levels are 2D character grids composed from 8 reusable chunks stamped left to right.

## Tiles

`X` ground · `-` empty · `P` pipe · `?` question block · `C` coin · `E` enemy · `G` goal · `S` start

## Run

Text output (optionally pass a seed for a reproducible level). Levels are
verified beatable by the A* solver before being returned; the solution path is
overlaid with `*`:

```
npm run generate
node generate.js 12345
```

Solver tests and solvability stats:

```
node test-solver.js
node stats.js 300
```

Browser view (ES modules need a local server):

```
npm run serve
```

then open http://localhost:5173 — one level per page load, **Regenerate** button for a new one.

## Structure

- `src/grid.js` — 2D tile grid (row 0 = top)
- `src/chunks.js` — the 8 chunk stamp functions (START, HILLS, GAP, PIPE, BLOCKS, ENEMY CLUSTER, BREATHER, STAIRS+GOAL)
- `src/generator.js` — composes chunks per the composition rules (hard chunks mid-level, breathers between, coin trail throughout); `generatePlayableLevel` retries until the solver approves
- `src/solver.js` — A* playability checker: one-tile Mario, walk right / jump (≤4 high, clears ≤4-wide gaps) / fall; pits and enemy tiles kill
- `src/rng.js` — seeded RNG so levels are reproducible
- `generate.js` — CLI text output
- `src/main.js` + `index.html` — Phaser renderer (colored rectangles; swap in sprites later)
