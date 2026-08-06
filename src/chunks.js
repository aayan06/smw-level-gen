// The 8 reusable chunks from patterns.md. Each chunk stamps tiles into the grid
// starting at column x, with the terrain currently `ground` tiles tall, and
// returns { x, ground } so the next chunk connects seamlessly.
import { EMPTY } from './grid.js';

const MIN_GROUND = 2;
const MAX_GROUND = 7;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function flat(grid, x, w, ground) {
  for (let i = 0; i < w; i++) grid.fillGroundColumn(x + i, ground);
}

// Decorations (coins, enemies, blocks) never overwrite terrain.
function place(grid, x, y, tile) {
  if (grid.get(x, y) === EMPTY) grid.set(x, y, tile);
}

// Row index of the first air tile above the ground surface.
function airRow(grid, ground) {
  return grid.height - ground - 1;
}

// 1. START — flat safe ground, a coin or two, no threats.
export function start(grid, x, ground, rng) {
  const w = 10;
  flat(grid, x, w, ground);
  place(grid, x + 1, airRow(grid, ground), 'S');
  const coins = rng.int(1, 2);
  for (let i = 0; i < coins; i++) place(grid, x + 6 + i * 2, airRow(grid, ground) - 2, 'C');
  return { x: x + w, ground };
}
start.chunkName = 'START';

// 2. HILLS — rolling terrain stepping up/down 1-2 tiles, an enemy on a crest,
// a couple of coins over a dip to keep the trail going.
export function hills(grid, x, ground, rng) {
  const segments = rng.int(4, 6);
  let cx = x;
  const tops = [];
  for (let s = 0; s < segments; s++) {
    const w = rng.int(2, 3);
    flat(grid, cx, w, ground);
    tops.push({ x: cx + Math.floor(w / 2), ground, seg: s });
    cx += w;
    if (s < segments - 1) ground = clamp(ground + rng.int(-2, 2), MIN_GROUND, MAX_GROUND);
  }
  // Enemy on the highest crest past the first segment (never at a chunk's door).
  const crest = tops.filter((t) => t.seg > 0).reduce((a, b) => (b.ground > a.ground ? b : a));
  place(grid, crest.x, airRow(grid, crest.ground), 'E');
  // Coins over the deepest dip.
  const dip = tops.reduce((a, b) => (b.ground < a.ground ? b : a));
  if (dip.x !== crest.x) {
    place(grid, dip.x, airRow(grid, dip.ground) - 2, 'C');
    place(grid, dip.x + 1, airRow(grid, dip.ground) - 2, 'C');
  }
  return { x: cx, ground };
}
hills.chunkName = 'HILLS';

// 3. GAP — a jumpable pit (max 4 wide per the rules) with a coin arc tracing
// the jump, sometimes an enemy waiting on the landing.
export function gap(grid, x, ground, rng) {
  const approach = 2;
  const pitW = rng.int(2, 4);
  const landing = 3;
  flat(grid, x, approach, ground);
  const pitX = x + approach;
  for (let i = 0; i < pitW; i++) {
    const lift = i === 0 || i === pitW - 1 ? 2 : 3; // arc shape
    place(grid, pitX + i, airRow(grid, ground) - lift, 'C');
  }
  const landX = pitX + pitW;
  flat(grid, landX, landing, ground);
  if (rng.chance(0.5)) place(grid, landX + 1, airRow(grid, ground), 'E');
  return { x: landX + landing, ground };
}
gap.chunkName = 'GAP';

// 4. PIPE — a 2-wide pipe, 1-4 tall, to jump over; coins above it mark the route.
export function pipe(grid, x, ground, rng) {
  const approach = 2;
  const exit = 3;
  const h = rng.int(1, 4);
  const w = approach + 2 + exit;
  flat(grid, x, w, ground);
  const px = x + approach;
  for (let i = 0; i < 2; i++) {
    for (let dy = 0; dy < h; dy++) place(grid, px + i, airRow(grid, ground) - dy, 'P');
  }
  place(grid, px, airRow(grid, ground) - h - 1, 'C');
  place(grid, px + 1, airRow(grid, ground) - h - 1, 'C');
  return { x: x + w, ground };
}
pipe.chunkName = 'PIPE';

// 5. BLOCKS — a floating row (or small arch) of 3-5 ? blocks over safe ground,
// hittable from below.
export function blocks(grid, x, ground, rng) {
  const n = rng.int(3, 5);
  const w = n + 4;
  flat(grid, x, w, ground);
  const rowY = airRow(grid, ground) - 3;
  const arch = rng.chance(0.5);
  for (let i = 0; i < n; i++) {
    const raise = arch && i > 0 && i < n - 1 ? 1 : 0;
    place(grid, x + 2 + i, rowY - raise, '?');
  }
  return { x: x + w, ground };
}
blocks.chunkName = 'BLOCKS';

// 6. ENEMY CLUSTER — 2-3 enemies spaced out on flat ground.
export function enemyCluster(grid, x, ground, rng) {
  const n = rng.int(2, 3);
  const w = 2 + n * 3;
  flat(grid, x, w, ground);
  for (let i = 0; i < n; i++) place(grid, x + 2 + i * 3, airRow(grid, ground), 'E');
  return { x: x + w, ground };
}
enemyCluster.chunkName = 'ENEMY CLUSTER';

// 7. BREATHER — flat empty ground to rest, with a coin or two so the trail
// never dies.
export function breather(grid, x, ground, rng) {
  const w = rng.int(5, 7);
  flat(grid, x, w, ground);
  if (rng.chance(0.7)) {
    const cx = x + rng.int(1, w - 2);
    place(grid, cx, airRow(grid, ground) - 2, 'C');
    place(grid, cx + 1, airRow(grid, ground) - 2, 'C');
  }
  return { x: x + w, ground };
}
breather.chunkName = 'BREATHER';

// 8. STAIRS + GOAL — a 1-tile-per-step climb up to the goal tape.
export function stairsGoal(grid, x, ground, rng) {
  let cx = x;
  flat(grid, cx, 2, ground);
  cx += 2;
  const steps = rng.int(3, 4);
  for (let s = 0; s < steps; s++) {
    ground += 1;
    flat(grid, cx, 1, ground);
    cx += 1;
  }
  const top = 6;
  flat(grid, cx, top, ground);
  for (let dy = 0; dy < 4; dy++) place(grid, cx + 2, airRow(grid, ground) - dy, 'G');
  return { x: cx + top, ground };
}
stairsGoal.chunkName = 'STAIRS+GOAL';
