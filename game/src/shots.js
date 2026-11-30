// Embervale — shots.js
// One job: staging real game states for the maker's screenshots.
// Each scene is the actual game — same world, same systems, same render —
// with the clock, the camp and the creatures arranged so one frame shows
// as much of the survival game as possible. Used only when the page is
// opened with ?shot=<name>.

import { TILE } from './config.js';
import { Enemy } from './enemies.js';

function giveStock(game) {
  const p = game.player;
  p.addItem('wood', 24);
  p.addItem('stone', 18);
  p.addItem('fiber', 12);
  p.addItem('berry', 9);
  p.addItem('herb', 6);
  p.addItem('mushroom', 5);
  p.addItem('meat', 4);
  p.addItem('cookedMeat', 3);
  p.addItem('bandage', 2);
  p.addItem('torch', 2);
  p.hasAxe = true;
  p.hasSpear = true;
  p.gainXp(200); // level 3: walls, shelter, spikes, farm unlocked
  p.health = 86;
  p.hunger = 74;
  p.warmth = 91;
  p.stamina = 88;
}

// Build a small camp around the player: campfire, walls, shelter, farm,
// torch posts — the "something built" the screenshots must show.
function buildCamp(game) {
  const w = game.world;
  const p = game.player;
  const ctx0 = Math.floor(p.x / TILE);
  const ty0 = Math.floor(p.y / TILE);
  const put = (kind, dx, dy) => {
    const tx = ctx0 + dx;
    const ty = ty0 + dy;
    if (w.buildableAt(tx, ty)) w.addStructure(kind, tx, ty);
  };
  put('campfire', 1, 0);
  put('torchPost', -1, -1);
  put('torchPost', 3, 1);
  put('wall', -2, -1);
  put('wall', -2, 0);
  put('wall', -2, 1);
  put('shelter', -3, 2);
  put('spikes', 3, -1);
  const farm = w.addStructure('farm', ctx0 + 2, ty0 + 2);
  farm.grow = 3;
  // Mark the camp as built so the quest log reflects the staged camp.
  p.built.campfire = 1;
  p.built.shelter = 1;
  p.built.wall = 3;
  p.built.farm = 1;
  p.built.torchPost = 2;
  p.built.spikes = 1;
}

// Mid-game progress flags, so the quest log shows the chain mid-way
// (the staged camp already satisfies the early quests).
function setMidGame(game) {
  const p = game.player;
  p.crafted.axe = 1;
  p.crafted.spear = 1;
  p.cooked = 3;
  game.quests.bankItems(p);
  game.quests.check(game);
}

function placeCreature(game, kind, dx, dy) {
  const e = new Enemy(kind, game.player.x + dx, game.player.y + dy);
  game.enemies.push(e);
  return e;
}

export function stageShot(game, name) {
  const p = game.player;
  if (name === 'cover') {
    // Dusk, day 1: camp built, wolf and wisp closing in, stores stocked.
    game.day = 1;
    game.timeOfDay = 0.5; // dusk: long shadows, fire already glowing
    game.world.weather = 'clear';
    giveStock(game);
    buildCamp(game);
    setMidGame(game);
    placeCreature(game, 'wolf', 120, -55);
    placeCreature(game, 'wisp', -140, 70);
    placeCreature(game, 'rabbit', 120, 110);
    game.toast('Night is coming — the wisps are out.', 'warn');
    return 'cover: dusk camp, wolf + wisp, full stores';
  }
  if (name === 'day') {
    // Bright morning in the meadow: chopping an oak, rabbits about.
    game.day = 1;
    game.timeOfDay = 0.22;
    game.world.weather = 'clear';
    giveStock(game);
    p.hunger = 82;
    game.quests.bankItems(p);
    game.quests.check(game);
    placeCreature(game, 'rabbit', 130, 60);
    placeCreature(game, 'rabbit', -140, 40);
    placeCreature(game, 'wolf', 260, -160);
    // Start chopping the nearest oak so the progress ring shows.
    const oak = game.world.resources.find((r) => r.alive && r.kind === 'oak');
    if (oak) {
      p.x = oak.x - 50;
      p.y = oak.y + 30;
      p.gatherTarget = oak;
      p.gatherProgress = 0.45;
      p.gatherNeed = 0.85;
    }
    return 'day: morning gathering in the meadow';
  }
  if (name === 'night') {
    // Deep night: campfire lit, torch in hand, wisps closing in.
    game.day = 2;
    game.timeOfDay = 0.72;
    game.world.weather = 'clear';
    giveStock(game);
    buildCamp(game);
    setMidGame(game);
    p.torchLit = true;
    p.warmth = 68;
    placeCreature(game, 'wisp', 130, -60);
    placeCreature(game, 'wisp', -150, -40);
    placeCreature(game, 'stalker', 220, 110);
    game.toast('Something hunts in the dark…', 'warn');
    return 'night: campfire, torch, wisps and a stalker';
  }
  if (name === 'build') {
    // Midday at a growing camp: build menu open, ghost wall preview.
    game.day = 2;
    game.timeOfDay = 0.3;
    game.world.weather = 'clear';
    giveStock(game);
    buildCamp(game);
    setMidGame(game);
    p.health = 94;
    game.toggleBuild();
    game.buildSelected = 'wall';
    game.renderBuildPanel();
    game.mouseWorldX = p.x - 260;
    game.mouseWorldY = p.y + 120;
    placeCreature(game, 'rabbit', -160, 80);
    return 'build: camp expansion with the build menu open';
  }
  return null;
}
