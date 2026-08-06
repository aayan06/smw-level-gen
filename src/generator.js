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
const MAX_WIDTH = 220;
const START_GROUND = 3;

export function generateLevel(seed) {
  const rng = makeRng(seed);
  const easy = [hills, blocks];
  const hard = [gap, pipe, enemyCluster];

  const plan = [start];
  // Opening third: easy warm-up.
  const opening = rng.int(1, 2);
  for (let i = 0; i < opening; i++) plan.push(rng.pick(easy));
  // Middle third: the hard part, each hard chunk defused by a breather.
  const hardPicks = rng.shuffle(hard.slice()).slice(0, rng.int(2, 3));
  for (const chunk of hardPicks) plan.push(chunk, breather);
  // Final third: ease off, then climb to the goal.
  plan.push(rng.pick(easy), stairsGoal);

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
