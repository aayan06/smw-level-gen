// Crops individual tiles out of the Chocolate Island 1 level map and writes
// them to assets/tiles/ as transparent PNGs.
//
//   node tools/extract-tiles.mjs
//
// No dependencies: the source is an 8-bit truecolour non-interlaced PNG, which
// node:zlib plus ~80 lines of scanline handling is enough to read and write.
//
// Every crop below is a real, contiguous rectangle of the map — nothing is
// composited or redrawn. Where a rectangle picks up stray pixels that belong to
// something else in the scene, the offending colours are listed in `alsoKey`
// and punched to alpha 0; each case is explained on the entry.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(app, '..');

const MAP = join(repo, 'assets', 'ChocolateIsland1.png');
// Canonical output, alongside the map.
const OUT_DIR = join(repo, 'assets', 'tiles');
// Mirror inside the app so the dev server can serve them.
const SERVE_DIR = join(app, 'assets', 'tiles');
// Anything replaced gets parked here rather than deleted.
const BACKUP_DIR = join(OUT_DIR, '_previous');

// The level's sky. Everything painted in it is "empty".
const SKY = [152, 224, 224];

// Flat mountain fill used as a backdrop mid-level; only keyed where a sprite
// happens to stand in front of it.
const MOUNTAIN = [144, 192, 192];

// The wing colours of the winged ? block.
const WING = [
  [136, 136, 248],
  [64, 64, 216],
];

const TILES = [
  {
    name: 'ground_top',
    rect: [528, 272, 16, 16],
    note: 'grass-topped surface — the most common capped ground tile in the level',
  },
  {
    name: 'ground_mid',
    rect: [464, 272, 16, 16],
    note: 'buried dirt — the level\'s single most common tile (974 occurrences)',
  },
  // Edge pieces, so a ledge shows grass wrapping down its exposed sides
  // instead of dirt sheared off flat.
  {
    name: 'ground_top_left',
    rect: [512, 272, 16, 16],
    note: 'grass cap with the turf wrapping down the left side',
  },
  {
    name: 'ground_top_right',
    rect: [3440, 272, 16, 16],
    note: 'grass cap with the turf wrapping down the right side',
  },
  {
    name: 'ground_left',
    rect: [512, 288, 16, 16],
    note: 'buried dirt with a turf edge on the left',
  },
  {
    name: 'ground_right',
    rect: [3440, 288, 16, 16],
    note: 'buried dirt with a turf edge on the right',
  },
  // The level contains exactly one vertical green pipe, at x=1488..1519.
  // Its shaft is clean; its rim has a Piranha Plant sitting in it (see below).
  {
    name: 'pipe_body_left',
    rect: [1488, 352, 16, 16],
    note: 'left half of the pipe shaft',
  },
  {
    name: 'pipe_body_right',
    rect: [1504, 352, 16, 16],
    note: 'right half of the pipe shaft',
  },
  {
    name: 'pipe_top_left',
    rect: [1488, 336, 16, 16],
    note: 'left half of the pipe rim — CONTAMINATED: a Piranha Plant sits in it',
  },
  {
    name: 'pipe_top_right',
    rect: [1504, 336, 16, 16],
    note: 'right half of the pipe rim — CONTAMINATED: a Piranha Plant sits in it',
  },
  {
    name: 'coin',
    rect: [1072, 272, 16, 16],
    note: 'the one coin in the level that floats on plain sky',
  },
  {
    name: 'goal',
    rect: [4816, 240, 16, 64],
    note: 'left goal post: rounded cap plus three tiles of shaft, 16px wide exactly',
  },
  {
    name: 'qblock',
    rect: [1167, 288, 16, 16],
    // Off the 16px grid by one pixel: the sprite itself is drawn at x=1167.
    alsoKey: WING,
    note: 'the level\'s only front-facing ? block; it is a winged one, so six wing pixels intrude on the right edge and are keyed out',
  },
  {
    name: 'qblock_alt',
    rect: [3600, 273, 16, 16],
    note: 'the same ? block caught mid-spin — the second animation phase',
  },
  {
    name: 'enemy',
    rect: [3744, 352, 16, 16],
    alsoKey: [MOUNTAIN],
    note: 'Rex standing in front of a flat mountain backdrop, which is keyed out',
  },
  // Background scenery. Both bushes were chosen from the handful in the level
  // that sit on plain sky rather than in front of the mountain layer.
  {
    name: 'cloud',
    rect: [737, 225, 30, 14],
    note: 'the small sky cloud the level repeats every 512px',
  },
  {
    name: 'bush_small',
    rect: [542, 255, 34, 17],
    note: 'two-bump bush',
  },
  {
    name: 'bush_large',
    rect: [3375, 255, 60, 17],
    note: 'four-bump bush',
  },
];

// ---------------------------------------------------------------- PNG decode

function decodePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) throw new Error('not a PNG');
  }
  let width = 0;
  let height = 0;
  const idat = [];
  let offset = 8;
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const body = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, colorType, , , interlace] = [body[8], body[9], body[10], body[11], body[12]];
      if (depth !== 8 || colorType !== 2 || interlace !== 0) {
        throw new Error(`unsupported PNG: depth=${depth} colorType=${colorType} interlace=${interlace}`);
      }
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }

  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 3;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) {
        throw new Error(`bad filter ${filter}`);
      }
      cur[x] = v & 0xff;
    }
  }
  return { width, height, stride, data: out };
}

// ---------------------------------------------------------------- PNG encode

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'ascii');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

// rgba: Buffer of width*height*4
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ cropping

function cropToRgba(src, [x0, y0, w, h], keys) {
  const out = Buffer.alloc(w * h * 4);
  let kept = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y0 + y) * src.stride + (x0 + x) * 3;
      const r = src.data[s];
      const g = src.data[s + 1];
      const b = src.data[s + 2];
      const d = (y * w + x) * 4;
      const transparent = keys.some((k) => k[0] === r && k[1] === g && k[2] === b);
      out[d] = r;
      out[d + 1] = g;
      out[d + 2] = b;
      out[d + 3] = transparent ? 0 : 255;
      if (!transparent) kept++;
    }
  }
  return { rgba: out, kept, total: w * h };
}

// A checkerboard-backed sheet of every tile at 6x, so alpha is visible.
// Wraps into rows once a row would get wider than maxRowPx.
function contactSheet(tiles, scale = 6, pad = 10, maxRowPx = 1100) {
  const rows = [[]];
  let rowW = pad;
  for (const t of tiles) {
    const w = t.w * scale + pad;
    if (rowW + w > maxRowPx && rows[rows.length - 1].length) {
      rows.push([]);
      rowW = pad;
    }
    rows[rows.length - 1].push(t);
    rowW += w;
  }
  const rowHeights = rows.map((r) => Math.max(...r.map((t) => t.h)) * scale + pad);
  const width = Math.max(...rows.map((r) => r.reduce((a, t) => a + t.w * scale + pad, pad)));
  const height = rowHeights.reduce((a, h) => a + h, pad);
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = (y * width + x) * 4;
      const v = ((x >> 3) + (y >> 3)) % 2 ? 190 : 220;
      out[d] = v;
      out[d + 1] = v;
      out[d + 2] = v;
      out[d + 3] = 255;
    }
  }
  let oy = pad;
  rows.forEach((row, ri) => {
    let ox = pad;
    for (const t of row) {
      for (let y = 0; y < t.h * scale; y++) {
        for (let x = 0; x < t.w * scale; x++) {
          const s = (Math.floor(y / scale) * t.w + Math.floor(x / scale)) * 4;
          if (!t.rgba[s + 3]) continue;
          const d = ((oy + y) * width + ox + x) * 4;
          out[d] = t.rgba[s];
          out[d + 1] = t.rgba[s + 1];
          out[d + 2] = t.rgba[s + 2];
          out[d + 3] = 255;
        }
      }
      ox += t.w * scale + pad;
    }
    oy += rowHeights[ri];
  });
  return { width, height, rgba: out };
}

// ---------------------------------------------------------------------- main

const src = decodePng(readFileSync(MAP));
console.log(`source ${MAP.split(/[\\/]/).pop()} — ${src.width}x${src.height}`);
mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(SERVE_DIR, { recursive: true });

// Park any hand-made tiles this run would clobber, plus the ones its new
// naming leaves orphaned. Only the first version of a name is kept: re-running
// must not bury the originals under this tool's own previous output.
const SUPERSEDED = ['pipe_top', 'pipe_body'];
const replaced = [];
for (const name of [...TILES.map((t) => t.name), ...SUPERSEDED]) {
  for (const dir of [OUT_DIR, SERVE_DIR]) {
    const from = join(dir, `${name}.png`);
    if (!existsSync(from)) continue;
    const backup = join(BACKUP_DIR, `${name}.png`);
    if (dir === OUT_DIR && !existsSync(backup)) {
      mkdirSync(BACKUP_DIR, { recursive: true });
      renameSync(from, backup);
      replaced.push(name);
    } else if (SUPERSEDED.includes(name)) {
      rmSync(from); // orphaned by the new naming; the copy in _previous is the record
    }
  }
}
if (replaced.length) console.log(`kept ${replaced.length} pre-existing tile(s) in tiles/_previous/: ${replaced.join(', ')}`);

const made = [];
for (const tile of TILES) {
  const keys = [SKY, ...(tile.alsoKey ?? [])];
  const [x, y, w, h] = tile.rect;
  const { rgba, kept, total } = cropToRgba(src, tile.rect, keys);
  const png = encodePng(w, h, rgba);
  writeFileSync(join(OUT_DIR, `${tile.name}.png`), png);
  writeFileSync(join(SERVE_DIR, `${tile.name}.png`), png);
  made.push({ ...tile, w, h, rgba });
  const pct = Math.round((kept / total) * 100);
  console.log(`  ${tile.name.padEnd(17)} ${String(`${x},${y}`).padStart(9)}  ${w}x${h}  ${String(pct).padStart(3)}% opaque  ${tile.note}`);
}

const sheet = contactSheet(made);
writeFileSync(join(OUT_DIR, '_contact_sheet.png'), encodePng(sheet.width, sheet.height, sheet.rgba));
console.log(`\nwrote ${made.length} tiles + _contact_sheet.png to assets/tiles/, mirrored to smw-level-gen/assets/tiles/`);
