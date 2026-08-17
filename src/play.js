// Playable scene: renders a generated level with real sprites and runs Mario
// on Arcade Physics. Everything except Mario and the marshmallow enemy is a
// real tile cropped from the Chocolate Island 1 level map.
//
// Solid terrain (X / P / ?) becomes a Phaser tilemap layer so Arcade can cull
// interior tile faces — a static group of per-tile bodies snags a moving body
// on the seams between neighbouring tiles. Coins and enemies are overlap-only
// static sprites, so they never push Mario around, and the goal is a trigger
// zone on the goal column.
//
// Movement is tuned to stay inside the A* solver's assumptions (solver.js):
// it plans jumps of up to 4 tiles high and 5 columns across, and Mario here
// clears ~5.7 tiles and ~7.8 columns. Being able to out-jump the plan only
// makes a level easier, never unbeatable.
import {
  TILE,
  TEXTURE_KEY,
  SOLIDS_TEXTURE_KEY,
  TILE_INDEX,
  SOLID_INDICES,
  SKY_COLOR,
  MARIO_H,
  preloadTileset,
  buildTileset,
} from './tileset.js';
import { makeRng } from './rng.js';

export const VIEW_W = 480;
export const VIEW_H = 256;
export const GRAVITY = 1200;

const RUN_SPEED = 160;
const JUMP_SPEED = 470;
const JUMP_CUTOFF = 240; // release jump early and the rise is clipped to this
const DEATH_PAUSE = 550; // ms Mario stays crumpled before respawning
const STOMP_BOUNCE = 300;
const AIR_TILT = 9; // degrees Mario leans while airborne
const CLOUD_PARALLAX = 0.3;

// Landing on an enemy squashes it instead of killing Mario. Set false for
// "any contact is fatal".
//
// This matters more than it looks: the GAP chunk drops an enemy one tile past
// the landing spot and HILLS puts one on the crest you have to jump onto, so
// the generator routinely builds jumps that end on an enemy's head. Without
// stomping those levels are beatable but savage. Stomping can't make a level
// unbeatable either — the A* solver already routes around every enemy tile, so
// being able to remove one only ever adds options.
const STOMP_ENABLED = true;

// The map's one vertical pipe has a Piranha Plant sitting in its rim, so the
// extracted rim tiles carry the plant with them. Off by default: a plant on
// every generated pipe would advertise a hazard the solver never modelled, and
// the player would read pipes as deadly. True uses the authentic rim, plant
// and all.
const PIPE_RIM_FROM_MAP = false;

const DEPTH = { sky: -30, cloud: -20, bush: -10, path: 5, mario: 10, hud: 50, banner: 60 };

const HUD_STYLE = {
  fontFamily: 'monospace',
  fontSize: '11px',
  color: '#ffffff',
  stroke: '#3a2a10',
  strokeThickness: 3,
};

// Solid tiles map onto the compact tilemap strip. Ground autotiles: a cap where
// nothing sits above, and the turf wraps down whichever side is exposed, so a
// ledge reads as a ledge instead of dirt sheared off flat. Pipes are two
// columns wide and the real SMW pipe is two half-tiles, so each column picks
// the half matching its side of the shaft.
function solidIndex(grid, x, y) {
  const t = grid.get(x, y);
  if (t === 'X') {
    const capped = grid.get(x, y - 1) !== 'X';
    const openLeft = grid.get(x - 1, y) !== 'X';
    const openRight = grid.get(x + 1, y) !== 'X';
    if (capped) {
      if (openLeft) return TILE_INDEX.groundTopLeft;
      if (openRight) return TILE_INDEX.groundTopRight;
      return TILE_INDEX.groundTop;
    }
    if (openLeft) return TILE_INDEX.groundLeft;
    if (openRight) return TILE_INDEX.groundRight;
    return TILE_INDEX.groundMid;
  }
  if (t === 'P') {
    const left = grid.get(x - 1, y) !== 'P';
    const top = PIPE_RIM_FROM_MAP && grid.get(x, y - 1) !== 'P';
    if (top) return left ? TILE_INDEX.pipeTopLeft : TILE_INDEX.pipeTopRight;
    return left ? TILE_INDEX.pipeBodyLeft : TILE_INDEX.pipeBodyRight;
  }
  if (t === '?') return TILE_INDEX.qblock;
  return -1;
}

export class PlayScene extends Phaser.Scene {
  constructor() {
    super('play');
  }

  init(data) {
    this.level = data.level;
    this.showPath = data.showPath ?? true;
    this.coins = 0;
    this.deaths = 0;
    this.state = 'play'; // 'play' | 'dead' | 'won'
    this.wasOnGround = true;
    this.prevFallSpeed = 0;
  }

  preload() {
    preloadTileset(this);
  }

  create() {
    buildTileset(this);
    const { grid } = this.level;
    this.worldW = grid.width * TILE;
    this.worldH = grid.height * TILE;
    // Scenery is placed from the level seed, so a given level always dresses
    // itself the same way.
    this.rng = makeRng(this.level.seed ^ 0x5bf03635);

    this.createScenery();
    this.createTerrain();
    this.createPickups();
    this.createMario();
    this.createPath();
    this.createHud();
    this.createInput();

    this.cameras.main.setBounds(0, 0, this.worldW, this.worldH);
    this.cameras.main.setBackgroundColor(SKY_COLOR);
    this.cameras.main.startFollow(this.mario, true, 0.12, 0.12);
  }

  // Clouds drift behind everything at a slower scroll rate; bushes sit on the
  // ground itself, so they stay world-anchored and just render behind terrain.
  createScenery() {
    const { grid } = this.level;
    const rng = this.rng;

    // At scroll factor f a cloud only has to exist across f x the camera's
    // travel plus one screen; spread them on a jittered even grid over exactly
    // that span so the sky never clumps or runs out.
    const span = Math.round(CLOUD_PARALLAX * Math.max(0, this.worldW - VIEW_W)) + VIEW_W;
    const clouds = Math.max(5, Math.round(span / 105));
    const step = span / clouds;
    for (let i = 0; i < clouds; i++) {
      const x = Math.round(i * step + rng.int(0, Math.round(step * 0.7)));
      const y = rng.int(14, 140);
      this.add
        .image(x, y, 'cloud')
        .setScrollFactor(CLOUD_PARALLAX)
        .setDepth(DEPTH.cloud)
        .setAlpha(0.95);
    }

    // A bush needs a run of flat, undecorated surface wide enough to sit on.
    const surfaceAt = (x) => {
      for (let y = 0; y < grid.height; y++) if (grid.get(x, y) === 'X') return y;
      return -1;
    };
    let x = 2;
    while (x < grid.width - 6) {
      const key = rng.chance(0.5) ? 'bushLarge' : 'bushSmall';
      const span = key === 'bushLarge' ? 4 : 3;
      const top = surfaceAt(x);
      let flat = top > 0;
      for (let i = 0; i < span && flat; i++) {
        if (surfaceAt(x + i) !== top) flat = false;
        // keep clear of anything the player interacts with
        if (grid.get(x + i, top - 1) !== '-' || grid.get(x + i, top - 2) !== '-') flat = false;
      }
      if (flat) {
        this.add
          .image(x * TILE, top * TILE + 1, key)
          .setOrigin(0, 1)
          .setDepth(DEPTH.bush);
        x += span + rng.int(6, 14);
      } else {
        x += 1;
      }
    }
  }

  createTerrain() {
    const { grid } = this.level;
    const data = [];
    for (let y = 0; y < grid.height; y++) {
      const row = [];
      for (let x = 0; x < grid.width; x++) row.push(solidIndex(grid, x, y));
      data.push(row);
    }
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tiles = map.addTilesetImage('solids', SOLIDS_TEXTURE_KEY, TILE, TILE, 0, 0);
    this.solids = map.createLayer(0, tiles, 0, 0);
    this.solids.setCollision(SOLID_INDICES);

    // ? blocks flip between the two phases the map happened to capture. The
    // index swap is display-only — collision was resolved above and a tile
    // keeps its collides flag when its index changes.
    this.qTiles = [];
    this.solids.forEachTile((t) => {
      if (t.index === TILE_INDEX.qblock) this.qTiles.push(t);
    });
    if (this.qTiles.length) {
      let phase = 0;
      this.time.addEvent({
        delay: 130,
        loop: true,
        callback: () => {
          phase = (phase + 1) % 10;
          const index = phase === 0 ? TILE_INDEX.qblockAlt : TILE_INDEX.qblock;
          for (const t of this.qTiles) t.index = index;
        },
      });
    }
  }

  // Coins and enemies: static bodies used for overlap only. Their sprites
  // animate, and a static body ignores sprite movement or scaling, so the
  // hitboxes stay locked to their tiles no matter what the art does.
  createPickups() {
    const { grid } = this.level;
    this.coinGroup = this.physics.add.staticGroup();
    this.enemyGroup = this.physics.add.staticGroup();
    let goalX = -1;

    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const t = grid.get(x, y);
        const cx = x * TILE + TILE / 2;
        const cy = y * TILE + TILE / 2;
        if (t === 'C') {
          const coin = this.coinGroup.create(cx, cy, 'coin');
          coin.body.setSize(12, 14);
          this.spin(coin, x);
        } else if (t === 'E') {
          const foe = this.enemyGroup.create(cx, cy, TEXTURE_KEY, 'enemy');
          // A little slack so a near-miss doesn't read as unfair.
          foe.body.setSize(12, 12).setOffset(2, 4);
          this.bob(foe, 1.5, 1300);
        } else if (t === 'G' && grid.get(x, y - 1) !== 'G') {
          // goal.png is one 16x64 image covering the whole 4-tile G column, so
          // it is drawn once at the top of the run. Decoration only — the win
          // trigger is the zone below.
          this.add.image(cx, y * TILE, 'goal').setOrigin(0.5, 0).setDepth(4);
          if (goalX === -1) goalX = x;
        }
      }
    }
    this.totalCoins = this.coinGroup.getLength();

    // Full-height trigger on the goal column. The post is only 4 tiles tall and
    // Mario out-jumps that, so a tile-sized trigger can be sailed clean over.
    // The solver already wins on "reached the goal column", so matching it here
    // keeps the two in step.
    if (goalX >= 0) {
      this.goalZone = this.add.zone(goalX * TILE + TILE / 2, this.worldH / 2, TILE, this.worldH * 3);
      this.physics.add.existing(this.goalZone, true);
    }
  }

  // The map only ever captured one coin frame, so the spin is faked by
  // squeezing the sprite edge-on and back. Staggered by column so a row of
  // coins ripples instead of pulsing in lockstep.
  spin(coin, col) {
    this.tweens.add({
      targets: coin,
      scaleX: 0.12,
      duration: 340,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: (col * 90) % 680,
    });
  }

  bob(sprite, amount, duration) {
    this.tweens.add({
      targets: sprite,
      y: sprite.y - amount,
      duration,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  createMario() {
    const { grid } = this.level;
    this.spawn = this.findSpawn(grid);

    this.mario = this.physics.add.sprite(this.spawn.x, this.spawn.y, TEXTURE_KEY, 'mario');
    this.mario.setDepth(DEPTH.mario);
    // Origin at the feet so squash and stretch pivot on the ground rather than
    // sinking him through it.
    this.mario.setOrigin(0.5, 1);
    // Narrower than the art so shoulders don't catch on tile corners.
    this.mario.body.setSize(12, 24).setOffset(2, 2);
    this.placeMarioAtSpawn();

    // Walled in horizontally, open at the top and bottom so falling off the
    // level still counts as a pit.
    this.physics.world.setBounds(0, -1000, this.worldW, this.worldH + 2000, true, true, false, false);
    this.mario.setCollideWorldBounds(true);

    this.physics.add.collider(this.mario, this.solids);
    this.physics.add.overlap(this.mario, this.coinGroup, (_m, coin) => this.collect(coin));
    this.physics.add.overlap(this.mario, this.enemyGroup, (_m, foe) => this.hitEnemy(foe));
    if (this.goalZone) this.physics.add.overlap(this.mario, this.goalZone, () => this.win());
  }

  // The S tile the generator stamps; falls back to the bottom-left corner.
  findSpawn(grid) {
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (grid.get(x, y) === 'S') return { x: x * TILE + TILE / 2, y: (y + 1) * TILE };
      }
    }
    return { x: TILE, y: this.worldH - TILE };
  }

  placeMarioAtSpawn() {
    this.mario.setPosition(this.spawn.x, this.spawn.y);
    this.mario.setVelocity(0, 0);
    this.mario.setFlipX(false);
    this.mario.clearTint();
    this.mario.setAngle(0);
    this.mario.setScale(1);
  }

  createPath() {
    this.pathG = this.add.graphics().setDepth(DEPTH.path).setVisible(this.showPath);
    const sol = this.level.solution;
    if (!sol.solvable) return;
    const cx = (p) => p.x * TILE + TILE / 2;
    const cy = (p) => p.y * TILE + TILE / 2;
    this.pathG.lineStyle(2, 0x1b1b2f, 0.45);
    this.pathG.beginPath();
    this.pathG.moveTo(cx(sol.path[0]), cy(sol.path[0]));
    for (const step of sol.path.slice(1)) {
      for (const v of step.via ?? []) this.pathG.lineTo(cx(v), cy(v));
      this.pathG.lineTo(cx(step), cy(step));
    }
    this.pathG.strokePath();
    this.pathG.fillStyle(0x1b1b2f, 0.5);
    for (const step of sol.path) this.pathG.fillCircle(cx(step), cy(step), 2.5);
  }

  createHud() {
    this.add.image(11, 11, 'coin').setScrollFactor(0).setDepth(DEPTH.hud);
    this.coinText = this.add.text(21, 5, '', HUD_STYLE).setScrollFactor(0).setDepth(DEPTH.hud);
    this.deathText = this.add
      .text(VIEW_W - 6, 5, '', HUD_STYLE)
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);
    this.banner = this.add
      .text(VIEW_W / 2, VIEW_H / 2 - 24, '', {
        ...HUD_STYLE,
        fontSize: '22px',
        strokeThickness: 5,
        align: 'center',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.banner)
      .setVisible(false);
    this.updateHud();
  }

  updateHud() {
    this.coinText.setText(`${this.coins} / ${this.totalCoins}`);
    this.deathText.setText(this.deaths > 0 ? `deaths ${this.deaths}` : '');
  }

  createInput() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.jumpKeys = [
      this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      this.cursors.up,
    ];
    this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R).on('down', () => {
      this.scene.restart({ level: this.level, showPath: this.showPath });
    });
    // Keys are read off window, so this is only a safety net for when another
    // page control (the checkbox, say) has swallowed focus.
    this.game.canvas.tabIndex = 0;
    this.input.on('pointerdown', () => this.game.canvas.focus());
  }

  collect(coin) {
    if (!coin.active) return;
    this.coins += 1;
    this.updateHud();
    coin.body.enable = false;
    coin.setActive(false);
    this.tweens.killTweensOf(coin);
    coin.setScale(1);
    this.tweens.add({
      targets: coin,
      y: coin.y - 16,
      alpha: 0,
      duration: 280,
      ease: 'Quad.easeOut',
      onComplete: () => coin.destroy(),
    });
  }

  // Coming down on top of an enemy squashes it; anything else is fatal.
  hitEnemy(foe) {
    if (this.state !== 'play' || !foe.active) return;
    const body = this.mario.body;
    const fromAbove = body.velocity.y > 0 && body.bottom <= foe.body.top + 8;
    if (STOMP_ENABLED && fromAbove) this.stomp(foe);
    else this.die();
  }

  stomp(foe) {
    foe.body.enable = false;
    foe.setActive(false);
    this.tweens.killTweensOf(foe);
    this.tweens.add({
      targets: foe,
      scaleY: 0.25,
      y: foe.y + 6,
      alpha: 0,
      duration: 220,
      onComplete: () => foe.destroy(),
    });
    this.mario.setVelocityY(-STOMP_BOUNCE);
    this.puff(this.mario.x, this.mario.y, 4);
  }

  // A few motes kicked up on landing. Purely cosmetic — no bodies involved.
  puff(x, y, n = 5) {
    for (let i = 0; i < n; i++) {
      const dot = this.add
        .circle(x, y - 1, this.rng.int(1, 2), 0xffffff, 0.75)
        .setDepth(DEPTH.mario - 1);
      this.tweens.add({
        targets: dot,
        x: x + this.rng.int(-14, 14),
        y: y - this.rng.int(2, 9),
        alpha: 0,
        duration: this.rng.int(220, 380),
        ease: 'Quad.easeOut',
        onComplete: () => dot.destroy(),
      });
    }
  }

  die() {
    if (this.state !== 'play') return;
    this.state = 'dead';
    this.deaths += 1;
    this.updateHud();
    this.mario.body.enable = false;
    this.mario.setTint(0xff8080);
    this.cameras.main.shake(160, 0.006);
    this.tweens.add({ targets: this.mario, angle: -25, y: this.mario.y - 10, duration: 220 });
    this.time.delayedCall(DEATH_PAUSE, () => {
      if (this.state !== 'dead') return;
      this.tweens.killTweensOf(this.mario);
      this.placeMarioAtSpawn();
      this.mario.body.enable = true;
      this.cameras.main.centerOn(this.mario.x, this.mario.y);
      this.state = 'play';
    });
  }

  win() {
    if (this.state !== 'play') return;
    this.state = 'won';
    this.mario.setVelocity(0, 0);
    this.mario.body.enable = false;
    this.banner.setText('YOU WIN!\nR to replay').setVisible(true);
  }

  // Squash on landing, stretch on take-off. The body scales with the sprite,
  // but the origin sits at Mario's feet, so his soles stay planted either way
  // and the hitbox change is a few pixels for a tenth of a second.
  squash(sx, sy, duration) {
    this.tweens.killTweensOf(this.mario);
    this.mario.setScale(sx, sy);
    this.tweens.add({
      targets: this.mario,
      scaleX: 1,
      scaleY: 1,
      duration,
      ease: 'Quad.easeOut',
    });
  }

  update() {
    if (this.state !== 'play') return;

    const body = this.mario.body;
    const onGround = body.blocked.down || body.touching.down;

    if (this.cursors.left.isDown) {
      this.mario.setVelocityX(-RUN_SPEED);
      this.mario.setFlipX(true);
    } else if (this.cursors.right.isDown) {
      this.mario.setVelocityX(RUN_SPEED);
      this.mario.setFlipX(false);
    } else {
      this.mario.setVelocityX(0);
    }

    const jumpDown = this.jumpKeys.some((k) => k.isDown);
    if (jumpDown && onGround) {
      this.mario.setVelocityY(-JUMP_SPEED);
      this.squash(0.86, 1.16, 160);
    }
    // Tap for a hop, hold for the full arc.
    if (!jumpDown && body.velocity.y < -JUMP_CUTOFF) this.mario.setVelocityY(-JUMP_CUTOFF);

    // Lean into the jump, straighten up the moment he lands.
    if (!onGround) {
      const lean = body.velocity.x === 0 ? 0 : Math.sign(body.velocity.x) * AIR_TILT;
      this.mario.setAngle(Phaser.Math.Linear(this.mario.angle, lean, 0.2));
    } else {
      this.mario.setAngle(Phaser.Math.Linear(this.mario.angle, 0, 0.4));
    }

    // Only a real fall gets a landing thump. Arcade reports "airborne" for the
    // frame after a respawn or a step down, and without the speed test Mario
    // would puff dust every time he walked off a one-tile lip.
    if (onGround && !this.wasOnGround && this.prevFallSpeed > 140) {
      this.squash(1.18, 0.82, 190);
      this.puff(this.mario.x, this.mario.y);
    }
    this.wasOnGround = onGround;
    this.prevFallSpeed = body.velocity.y;

    if (this.mario.y > this.worldH + 48) this.die();
  }
}
