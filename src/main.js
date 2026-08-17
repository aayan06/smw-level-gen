// Boots the Phaser game, wires the Regenerate button and the HUD.
// Level content still comes from the untouched generator + A* solver.
import { generatePlayableLevel } from './generator.js';
import { PlayScene, VIEW_W, VIEW_H, GRAVITY } from './play.js';

function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}

const showPathBox = document.getElementById('showpath');
let level = generatePlayableLevel(randomSeed());

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW_W,
  height: VIEW_H,
  zoom: 2,
  pixelArt: true,
  backgroundColor: '#89c4f4',
  physics: {
    default: 'arcade',
    arcade: { gravity: { y: GRAVITY }, debug: false },
  },
  scene: [],
});
game.scene.add('play', PlayScene, true, { level, showPath: showPathBox.checked });

// Console handle: `game.scene.getScene('play')` from devtools.
window.game = game;

function updateInfo() {
  document.getElementById('seed').textContent = level.seed;
  document.getElementById('plan').textContent = level.log.map((c) => c.name).join('  ·  ');
  document.getElementById('size').textContent = `${level.grid.width}×${level.grid.height} tiles`;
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
  game.scene.getScene('play').scene.restart({ level, showPath: showPathBox.checked });
  updateInfo();
});

showPathBox.addEventListener('change', (e) => {
  game.scene.getScene('play').pathG.setVisible(e.target.checked);
});

updateInfo();
