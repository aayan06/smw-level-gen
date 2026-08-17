// Composes chunks left to right following the composition rules in patterns.md:
// - always START first, STAIRS+GOAL last
// - hard chunks (GAP, PIPE, ENEMY CLUSTER) only in the middle third
// - a BREATHER after every hard chunk, never two hard chunks back to back
// - easy chunks (HILLS, BLOCKS) open and close the level
// - every chunk contributes to the coin trail
import { Grid } from './grid.js';
import { makeRng } from './rng.js';
import { solve } from './solver.js';
import { start, hills, gap, pipe, blocks, enemyCluster, breather, stairsGoal } from './chunks.js';

const HEIGHT = 16;
const START_GROUND = 3;

// Level length is not a single number to turn up: it emerges from how many
// chunks the plan strings together. LENGTH scales those counts — 1 reproduces
// the original ~83-tile levels exactly, 2 gives ~165.
const LENGTH = 2;

// START and STAIRS+GOAL are structural and cost a fixed ~22 tiles that cannot
// scale, so multiplying only the middle sections undershoots the target. One
// extra section per group makes up the shortfall; at LENGTH 1 it is zero and
// the plan is unchanged.
const EXTRA = LENGTH - 1;

// Buffer the chunks stamp into. Only a cap — the plan decides the real width,
// and the grid is cropped to it. Worst case at LENGTH=2 is ~256 columns.
const MAX_WIDTH = 440;

// Pick n hard chunks. There are only three distinct ones, so longer levels
// walk through reshuffled passes instead of repeating a single chunk.
function pickHard(rng, hard, n) {
  const picks = [];
  while (picks.length < n) picks.push(...rng.shuffle(hard.slice()));
  return picks.slice(0, n);
}

export function generateLevel(seed) {
  const rng = makeRng(seed);
  const easy = [hills, blocks];
  const hard = [gap, pipe, enemyCluster];

  const plan = [start];
  // Opening: easy warm-up.
  const opening = rng.int(1, 2) * LENGTH;
  for (let i = 0; i < opening; i++) plan.push(rng.pick(easy));
  // Middle: the hard part, each hard chunk defused by a breather.
  const hardCount = rng.int(2, 3) * LENGTH + EXTRA;
  for (const chunk of pickHard(rng, hard, hardCount)) plan.push(chunk, breather);
  // Final stretch: ease off, then climb to the goal.
  for (let i = 0; i < LENGTH + EXTRA; i++) plan.push(rng.pick(easy));
  plan.push(stairsGoal);

  const grid = new Grid(MAX_WIDTH, HEIGHT);
  let x = 0;
  let ground = START_GROUND;
  const log = [];
  for (const chunk of plan) {
    const from = x;
    ({ x, ground } = chunk(grid, x, ground, rng));
    log.push({ name: chunk.chunkName, from, to: x - 1 });
  }
  grid.crop(x);
  return { grid, seed, log };
}

// Generate-and-test: run the A* solver on each candidate and step the seed
// deterministically until a beatable level comes out (or maxTries is spent).
// The returned level carries its own seed, so it stays reproducible either via
// generateLevel(level.seed) or generatePlayableLevel(originalSeed).
export function generatePlayableLevel(seed, maxTries = 25) {
  let s = seed >>> 0;
  let last;
  for (let i = 1; i <= maxTries; i++) {
    const level = generateLevel(s);
    const solution = solve(level.grid);
    last = { ...level, solution, tries: i };
    if (solution.solvable) return last;
    s = (s + 0x9e3779b9) >>> 0;
  }
  return last;
}
