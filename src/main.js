// Phaser renderer: draws the tile grid as colored rectangles (coins as circles)
// plus the solver's solution path. Phaser is loaded globally from the CDN
// script tag in index.html.
import { generatePlayableLevel } from './generator.js';

const TILE = 16;

const COLORS = {
  X: 0x7a4a21, // chocolate ground
  P: 0x2f9e44, // pipe green
  '?': 0xf5a623, // question block
  E: 0xd62828, // enemy
  S: 0x3a86ff, // start marker
  G: 0xf1f1f1, // goal tape
};

const PATH_COLOR = 0x333333;

function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}

let level = generatePlayableLevel(randomSeed());

class LevelScene extends Phaser.Scene {
  constructor() {
    super('level');
  }

  create() {
    const { grid } = level;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const tile = grid.get(x, y);
        if (tile === '-') continue;
        const px = x * TILE + TILE / 2;
        const py = y * TILE + TILE / 2;
        if (tile === 'C') {
          this.add.circle(px, py, TILE * 0.32, 0xffd700).setStrokeStyle(1, 0xb8860b);
        } else {
          this.add.rectangle(px, py, TILE, TILE, COLORS[tile]).setStrokeStyle(1, 0x000000, 0.15);
        }
      }
    }
    this.pathG = this.add.graphics();
    this.drawPath();
  }

  drawPath() {
    const sol = level.solution;
    this.pathG.clear();
    if (!sol.solvable) return;
    this.pathG.setVisible(document.getElementById('showpath').checked);
    const cx = (p) => p.x * TILE + TILE / 2;
    const cy = (p) => p.y * TILE + TILE / 2;
    this.pathG.lineStyle(2, PATH_COLOR, 0.85);
    this.pathG.beginPath();
    this.pathG.moveTo(cx(sol.path[0]), cy(sol.path[0]));
    for (const step of sol.path.slice(1)) {
      for (const v of step.via ?? []) this.pathG.lineTo(cx(v), cy(v));
      this.pathG.lineTo(cx(step), cy(step));
    }
    this.pathG.strokePath();
    this.pathG.fillStyle(PATH_COLOR, 0.9);
    for (const step of sol.path) this.pathG.fillCircle(cx(step), cy(step), 3);
  }
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: level.grid.width * TILE,
  height: level.grid.height * TILE,
  backgroundColor: '#a9d6f5',
  scene: LevelScene,
});

function updateInfo() {
  document.getElementById('seed').textContent = level.seed;
  document.getElementById('plan').textContent = level.log.map((c) => c.name).join('  ·  ');
  const el = document.getElementById('solvable');
  if (level.solution.solvable) {
    const attempts = level.tries > 1 ? `, attempt ${level.tries}` : '';
    el.textContent = `solvable ✓ (${level.solution.path.length - 1} moves${attempts})`;
    el.className = 'ok';
  } else {
    el.textContent = `not solvable ✗ (gave up after ${level.tries} tries)`;
    el.className = 'bad';
  }
}

document.getElementById('regen').addEventListener('click', () => {
  level = generatePlayableLevel(randomSeed());
  game.scale.resize(level.grid.width * TILE, level.grid.height * TILE);
  game.scene.getScene('level').scene.restart();
  updateInfo();
});

document.getElementById('showpath').addEventListener('change', (e) => {
  game.scene.getScene('level').pathG.setVisible(e.target.checked);
});

updateInfo();
