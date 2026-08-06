// How often is a raw generated level beatable on the first try?
// Usage: node stats.js [count]
import { generateLevel } from './src/generator.js';
import { solve } from './src/solver.js';

const n = Number(process.argv[2]) || 200;
let ok = 0;
const failures = [];
for (let seed = 1; seed <= n; seed++) {
  if (solve(generateLevel(seed).grid).solvable) ok++;
  else failures.push(seed);
}
console.log(`${ok}/${n} levels solvable on first generation (${((ok / n) * 100).toFixed(1)}%)`);
if (failures.length) console.log('unsolvable seeds: ' + failures.join(', '));
