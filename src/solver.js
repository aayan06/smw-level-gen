// A* playability checker. Mario occupies one tile and is always grounded
// between moves; each move resolves a full action to the next grounded state:
//   walk  — one tile right, falling off ledges automatically
//   jump  — rise up to 4 tiles, travel up to 5 columns right at the apex
//           (clears a 4-wide gap), then fall to a landing
// Falling any distance is safe; falling out of the world (pit) or passing
// through an enemy tile is death, so such moves are simply never offered.
// Solid (standable): X, P, ?. Deadly: E. Everything else is passable air.

const SOLID = new Set(['X', 'P', '?']);
const MAX_JUMP_H = 4;
const MAX_JUMP_D = 5;

function isSolid(grid, x, y) {
  return SOLID.has(grid.get(x, y));
}

// Can Mario's body occupy this cell?
function isPassable(grid, x, y) {
  const t = grid.get(x, y);
  return t !== undefined && !SOLID.has(t) && t !== 'E';
}

// Fall straight down from (x, y) until standing on solid ground.
// Returns the landing row, or null if the fall kills Mario (pit or enemy).
function drop(grid, x, y) {
  let cy = y;
  while (cy < grid.height) {
    if (!isPassable(grid, x, cy)) return null; // fell into an enemy
    if (cy + 1 >= grid.height) return null; // bottomless pit
    if (isSolid(grid, x, cy + 1)) return cy;
    cy += 1;
  }
  return null;
}

function* neighbors(grid, x, y) {
  // Walk one tile right.
  if (isPassable(grid, x + 1, y)) {
    const land = drop(grid, x + 1, y);
    if (land !== null) yield { x: x + 1, y: land, move: 'walk' };
  }
  // Jump: rise h tiles (needs headroom), travel d columns at the apex
  // (needs a clear arc), then fall. `via` records the arc for rendering.
  for (let h = 1; h <= MAX_JUMP_H; h++) {
    if (!isPassable(grid, x, y - h)) break;
    const apexY = y - h;
    for (let d = 1; d <= MAX_JUMP_D; d++) {
      if (!isPassable(grid, x + d, apexY)) break;
      const land = drop(grid, x + d, apexY);
      if (land !== null) {
        yield {
          x: x + d,
          y: land,
          move: 'jump',
          via: [
            { x, y: apexY },
            { x: x + d, y: apexY },
          ],
        };
      }
    }
  }
}

class MinHeap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(n) {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

// A* from the S tile to the G tape column. Cost = 1 per action; heuristic =
// remaining columns / max horizontal reach per action (admissible).
export function solve(grid) {
  let sx = -1;
  let sy = -1;
  let goalX = -1;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const t = grid.get(x, y);
      if (t === 'S') {
        sx = x;
        sy = y;
      } else if (t === 'G' && goalX === -1) {
        goalX = x;
      }
    }
  }
  if (sx === -1 || goalX === -1) {
    return { solvable: false, reason: 'missing S or G tile', explored: 0, goalX };
  }
  const startY = drop(grid, sx, sy);
  if (startY === null) {
    return { solvable: false, reason: 'start has no ground', explored: 0, goalX };
  }

  const key = (x, y) => x * grid.height + y;
  const open = new MinHeap();
  const gScore = new Map();
  const cameFrom = new Map();
  const startKey = key(sx, startY);
  gScore.set(startKey, 0);
  open.push({ x: sx, y: startY, g: 0, f: (goalX - sx) / MAX_JUMP_D });
  let explored = 0;

  while (open.size > 0) {
    const cur = open.pop();
    const ck = key(cur.x, cur.y);
    if (cur.g > gScore.get(ck)) continue; // stale heap entry
    explored++;

    if (cur.x >= goalX) {
      const path = [];
      let k = ck;
      while (k !== undefined) {
        const info = cameFrom.get(k);
        path.unshift({
          x: Math.floor(k / grid.height),
          y: k % grid.height,
          move: info ? info.move : 'start',
          via: info?.via,
        });
        k = info?.prev;
      }
      return { solvable: true, path, explored, goalX };
    }

    for (const n of neighbors(grid, cur.x, cur.y)) {
      const nk = key(n.x, n.y);
      const g = cur.g + 1;
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g);
        cameFrom.set(nk, { prev: ck, move: n.move, via: n.via });
        open.push({ x: n.x, y: n.y, g, f: g + Math.max(0, goalX - n.x) / MAX_JUMP_D });
      }
    }
  }
  return { solvable: false, explored, goalX };
}
