// CLI: print a generated, solver-verified level as text. Usage: node generate.js [seed]
// The solution path is overlaid with '*' on empty tiles.
import { generatePlayableLevel } from './src/generator.js';

const seed =
  process.argv[2] !== undefined ? Number(process.argv[2]) >>> 0 : (Math.random() * 0xffffffff) >>> 0;

const { grid, log, solution, tries, seed: levelSeed } = generatePlayableLevel(seed);

console.log(`seed ${seed}${levelSeed !== seed ? ` (level seed ${levelSeed})` : ''} — ${grid.width}x${grid.height} tiles`);
console.log('chunks: ' + log.map((c) => `${c.name}[${c.from}..${c.to}]`).join('  '));
console.log(
  solution.solvable
    ? `solvable ✓ — attempt ${tries}, ${solution.path.length - 1} moves, ${solution.explored} states explored`
    : `NOT solvable ✗ after ${tries} attempts`,
);
console.log();

const rows = grid.tiles.map((row) => row.slice());
if (solution.solvable) {
  for (const step of solution.path) {
    if (rows[step.y][step.x] === '-') rows[step.y][step.x] = '*';
  }
}
console.log(rows.map((row) => row.join('')).join('\n'));
