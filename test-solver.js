// Sanity tests for the A* solver on hand-built edge cases. Usage: node test-solver.js
import { Grid } from './src/grid.js';
import { solve } from './src/solver.js';

function gridFrom(text) {
  const rows = text.trim().split('\n').map((r) => r.trim());
  const g = new Grid(rows[0].length, rows.length);
  rows.forEach((row, y) => [...row].forEach((ch, x) => g.set(x, y, ch)));
  return g;
}

const cases = [
  {
    name: 'flat ground',
    expect: true,
    level: `
      --------
      S------G
      XXXXXXXX`,
  },
  {
    name: '4-wide pit (max jumpable)',
    expect: true,
    level: `
      ------------
      S----------G
      XXXX----XXXX`,
  },
  {
    name: '5-wide pit (too far)',
    expect: false,
    level: `
      -------------
      S-----------G
      XXXX-----XXXX`,
  },
  {
    name: 'wall too tall to jump',
    expect: false,
    level: `
      ----X-------
      ----X-------
      ----X-------
      ----X-------
      ----X-------
      ----X-------
      S---X------G
      XXXXXXXXXXXX`,
  },
  {
    name: 'enemy in the open (jump over)',
    expect: true,
    level: `
      --------
      S--E---G
      XXXXXXXX`,
  },
  {
    name: 'enemy under a ceiling (no way around)',
    expect: false,
    level: `
      --???---
      S--E---G
      XXXXXXXX`,
  },
];

let failed = 0;
for (const c of cases) {
  const result = solve(gridFrom(c.level));
  const ok = result.solvable === c.expect;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name} — expected ${c.expect}, got ${result.solvable}`);
}
process.exit(failed > 0 ? 1 : 0);
