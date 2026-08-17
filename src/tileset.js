// Art loading for the play scene. Two sources feed it:
//
// 1. assets/tiles/*.png — real Chocolate Island 1 tiles, cropped straight out
//    of the level map by tools/extract-tiles.mjs (`npm run tiles`). One file
//    per tile, already carrying alpha, so they load as plain images with no
//    processing. These draw everything except Mario.
//
// 2. assets/SugarSweetsComplete.png — now only Mario and the marshmallow
//    enemy. It is a hand-laid reference sheet, not a clean grid: each labelled
//    section starts at its own origin and the tiles inside are 16x16 with a 1px
//    separator (pitch 17). Loading it as a Phaser spritesheet with frameWidth
//    16 would slice every tile 2-7px out of phase, so it loads as one image
//    with named frames at exact pixel coordinates, and its two background
//    purples are keyed to transparent.
export const TILE = 16;

export const SHEET_URL = 'assets/SugarSweetsComplete.png';

// The level's own sky, used as the camera background.
export const SKY_COLOR = '#98e0e0';

// Chocolate Island tiles. Key = Phaser texture key, value = file.
export const TILE_IMAGES = {
  groundTop: 'assets/tiles/ground_top.png',
  groundMid: 'assets/tiles/ground_mid.png',
  groundTopLeft: 'assets/tiles/ground_top_left.png',
  groundTopRight: 'assets/tiles/ground_top_right.png',
  groundLeft: 'assets/tiles/ground_left.png',
  groundRight: 'assets/tiles/ground_right.png',
  pipeTopLeft: 'assets/tiles/pipe_top_left.png',
  pipeTopRight: 'assets/tiles/pipe_top_right.png',
  pipeBodyLeft: 'assets/tiles/pipe_body_left.png',
  pipeBodyRight: 'assets/tiles/pipe_body_right.png',
  qblock: 'assets/tiles/qblock.png',
  qblockAlt: 'assets/tiles/qblock_alt.png', // second animation phase
  coin: 'assets/tiles/coin.png',
  goal: 'assets/tiles/goal.png', // 16x64 goal post — the whole 4-tile column
  cloud: 'assets/tiles/cloud.png',
  bushSmall: 'assets/tiles/bush_small.png',
  bushLarge: 'assets/tiles/bush_large.png',
  // Extracted and available, but the marshmallow below is what the game uses.
  rex: 'assets/tiles/enemy.png',
};

const KEY_COLORS = [
  [167, 5, 254], // outer magenta (#a705fe — the "roughly #a020f0" background)
  [223, 125, 255], // inner section-box purple (#df7dff)
];

// Sugar Sweets frames still in use, as [x, y, width, height] in sheet pixels.
export const FRAMES = {
  mario: [186, 442, 16, 26], // banner art at the bottom of the sheet
  enemy: [104, 269, 16, 16], // "Semi-Solids" marshmallow blob with a face
};

export const MARIO_W = FRAMES.mario[2];
export const MARIO_H = FRAMES.mario[3];

// A Phaser tilemap needs its tileset on one regular grid, but the solid tiles
// live in separate files. They are copied into a compact 16x16 strip whose
// column numbers become the tilemap indices below. Index 0 is left blank so
// the indices read naturally; empty cells use -1.
export const TILE_INDEX = {
  groundTop: 1,
  groundMid: 2,
  groundTopLeft: 3,
  groundTopRight: 4,
  groundLeft: 5,
  groundRight: 6,
  pipeTopLeft: 7,
  pipeTopRight: 8,
  pipeBodyLeft: 9,
  pipeBodyRight: 10,
  qblock: 11,
  qblockAlt: 12,
};

export const SOLID_INDICES = Object.values(TILE_INDEX);

const RAW_KEY = 'sugarsweets-raw';
const TEX_KEY = 'sugarsweets';
const STRIP_KEY = 'level-solids';

export function preloadTileset(scene) {
  scene.load.image(RAW_KEY, SHEET_URL);
  for (const [key, url] of Object.entries(TILE_IMAGES)) scene.load.image(key, url);
}

// Copy the loaded sheet into a canvas texture, punch the two background
// colours out to alpha 0, register the named frames on it, then assemble the
// tilemap strip. Returns the atlas texture key. Idempotent — later scenes
// reuse what was built.
//
// Note: this reads pixels back off a canvas, so the page must be served over
// http(s). Opening index.html via file:// taints the canvas and throws.
export function buildTileset(scene) {
  if (scene.textures.exists(TEX_KEY)) return TEX_KEY;

  const source = scene.textures.get(RAW_KEY).getSourceImage();
  const { width, height } = source;
  const tex = scene.textures.createCanvas(TEX_KEY, width, height);
  const ctx = tex.getContext();
  ctx.drawImage(source, 0, 0);

  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    for (const [r, g, b] of KEY_COLORS) {
      if (data[i] === r && data[i + 1] === g && data[i + 2] === b) {
        data[i + 3] = 0;
        break;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  tex.refresh();

  for (const [name, [x, y, w, h]] of Object.entries(FRAMES)) tex.add(name, 0, x, y, w, h);

  buildSolidsStrip(scene);
  return TEX_KEY;
}

function buildSolidsStrip(scene) {
  const names = Object.keys(TILE_INDEX);
  const strip = scene.textures.createCanvas(STRIP_KEY, TILE * (names.length + 1), TILE);
  const sctx = strip.getContext();
  for (const name of names) {
    sctx.drawImage(scene.textures.get(name).getSourceImage(), TILE_INDEX[name] * TILE, 0);
  }
  strip.refresh();
}

export const TEXTURE_KEY = TEX_KEY;
export const SOLIDS_TEXTURE_KEY = STRIP_KEY;
