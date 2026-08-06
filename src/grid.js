// 2D tile grid. Row 0 is the top of the level; row height-1 is the bottom.
// Tiles: X=ground, -=empty, P=pipe, ?=question block, C=coin, E=enemy, G=goal, S=start
export const EMPTY = '-';

export class Grid {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.tiles = Array.from({ length: height }, () => Array(width).fill(EMPTY));
  }

  inBounds(x, y) {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  get(x, y) {
    return this.inBounds(x, y) ? this.tiles[y][x] : undefined;
  }

  set(x, y, tile) {
    if (this.inBounds(x, y)) this.tiles[y][x] = tile;
  }

  // Fill a column with ground from the bottom up, `ground` tiles tall.
  fillGroundColumn(x, ground) {
    for (let y = this.height - ground; y < this.height; y++) this.set(x, y, 'X');
  }

  // Trim unused columns on the right after generation.
  crop(width) {
    this.tiles = this.tiles.map((row) => row.slice(0, width));
    this.width = width;
  }

  toText() {
    return this.tiles.map((row) => row.join('')).join('\n');
  }
}
