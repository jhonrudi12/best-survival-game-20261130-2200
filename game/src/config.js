// Embervale — config.js
// One job: every number, name and recipe the game uses, in one place.
// The game is "Embervale: Survive the Ashen Vale", an original top-down
// survival game. Nothing here names or copies any commercial game.

export const GAME_TITLE = 'Embervale';
export const GAME_SUBTITLE = 'Survive the Ashen Vale';

// ---- world ----
export const TILE = 32;
export const WORLD_W = 96; // tiles
export const WORLD_H = 96; // tiles
export const WORLD_PX = WORLD_W * TILE;

// ---- time ----
// One full day lasts DAY_SECONDS of real time. timeOfDay runs 0..1.
export const DAY_SECONDS = 240;
export const WIN_DAY = 5; // survive until dawn of day 5 to win

// ---- player ----
export const PLAYER = {
  radius: 13,
  walkSpeed: 165,
  sprintSpeed: 235,
  sprintStaminaPerSec: 14,
  staminaRegenPerSec: 11,
  maxHealth: 100,
  maxHunger: 100,
  maxWarmth: 100,
  maxStamina: 100,
  hungerPerSec: 0.55, // ~3 minutes from full to starving
  hungerDamagePerSec: 2.2,
  warmthDrainNightPerSec: 1.6,
  warmthDrainFrostPerSec: 1.1,
  warmthNearFirePerSec: 9,
  healFromFoodPerSec: 0,
  attackCooldownSec: 0.38,
  attackRange: 62,
  attackArc: 1.9, // radians
  gatherRange: 74,
  gatherBaseSec: 0.9,
};

// ---- items ----
// id -> { name, icon (drawn glyph), desc, edible?, heal?, hunger?, stack }
export const ITEMS = {
  wood: { name: 'Wood', glyph: '🪵', desc: 'Sturdy timber from the vale trees.' },
  stone: { name: 'Stone', glyph: '🪨', desc: 'Grey river stone. Sharp when split.' },
  fiber: { name: 'Fiber', glyph: '🌿', desc: 'Tough vale-grass fiber. Binds things.' },
  berry: { name: 'Emberberry', glyph: '🫐', desc: 'Sweet emberberries. Eat raw or roast.', food: 12 },
  herb: { name: 'Moonherb', glyph: '🌱', desc: 'Pale herb. Soothes wounds when bound.' },
  mushroom: { name: 'Glowcap', glyph: '🍄', desc: 'A mushroom that glows faintly at night.', food: 8 },
  meat: { name: 'Raw Meat', glyph: '🥩', desc: 'Fresh game. Cook it at a campfire.', food: 6 },
  cookedMeat: { name: 'Roast Meat', glyph: '🍖', desc: 'Hot roast meat. Restores a lot of hunger.', food: 38 },
  roastBerry: { name: 'Roast Berries', glyph: '🍇', desc: 'Warm roasted emberberries.', food: 22 },
  bandage: { name: 'Bandage', glyph: '🩹', desc: 'Use to restore 30 health.', heal: 30 },
  torch: { name: 'Torch', glyph: '🔥', desc: 'A burning brand. Light for dark nights.' },
  axe: { name: 'Stone Axe', glyph: '🪓', desc: 'Chops and mines twice as fast. Hits harder.' },
  spear: { name: 'Vale Spear', glyph: '🔱', desc: 'A long spear. Longer reach, heavy hits.' },
  ember: { name: 'Wisp Ember', glyph: '✨', desc: 'A cold ember dropped by night wisps.' },
};

// ---- resources in the world ----
// kind -> { hp (hits), yields {item: count}, gatherSec, respawnSec, tool }
export const RESOURCES = {
  oak: { name: 'Vale Oak', yields: { wood: 3, fiber: 1 }, hits: 3, gatherSec: 0.85, respawnSec: 150 },
  pine: { name: 'Frost Pine', yields: { wood: 3, fiber: 1 }, hits: 3, gatherSec: 0.85, respawnSec: 150 },
  ashTree: { name: 'Ashwood', yields: { wood: 2, ember: 1 }, hits: 3, gatherSec: 0.85, respawnSec: 150 },
  rock: { name: 'Boulder', yields: { stone: 3 }, hits: 4, gatherSec: 1.0, respawnSec: 180 },
  bush: { name: 'Berry Bush', yields: { berry: 3, fiber: 1 }, hits: 2, gatherSec: 0.6, respawnSec: 120 },
  herbs: { name: 'Moonherb Patch', yields: { herb: 2, fiber: 1 }, hits: 2, gatherSec: 0.6, respawnSec: 120 },
  glowcap: { name: 'Glowcap Cluster', yields: { mushroom: 3 }, hits: 2, gatherSec: 0.6, respawnSec: 120 },
};

// ---- crafting (C menu) ----
// id -> { name, icon, cost, needsFire?, needsLevel, makes, desc }
export const RECIPES = {
  torch: { name: 'Torch', icon: '🔥', cost: { wood: 1, fiber: 1 }, makes: { torch: 1 }, desc: 'Light for the dark. Burns in hand.' },
  axe: { name: 'Stone Axe', icon: '🪓', cost: { wood: 2, stone: 2 }, makes: { axe: 1 }, needsLevel: 1, once: true, desc: 'Gather twice as fast, hit harder.' },
  spear: { name: 'Vale Spear', icon: '🔱', cost: { wood: 3, stone: 1 }, makes: { spear: 1 }, needsLevel: 2, once: true, desc: 'Long reach, heavy hits.' },
  bandage: { name: 'Bandage', icon: '🩹', cost: { fiber: 2, herb: 1 }, makes: { bandage: 1 }, desc: 'Restore 30 health.' },
  cookedMeat: { name: 'Roast Meat', icon: '🍖', cost: { meat: 1 }, makes: { cookedMeat: 1 }, needsFire: true, desc: 'Cook raw meat at a campfire.' },
  roastBerry: { name: 'Roast Berries', icon: '🍇', cost: { berry: 2 }, makes: { roastBerry: 1 }, needsFire: true, desc: 'Roast emberberries at a campfire.' },
};

// ---- buildings (B menu) ----
export const BUILDINGS = {
  campfire: { name: 'Campfire', icon: '🔥', cost: { wood: 5, stone: 3 }, radius: 150, desc: 'Warmth, light and cooking. The heart of camp.' },
  torchPost: { name: 'Torch Post', icon: '🕯️', cost: { wood: 2, fiber: 1 }, radius: 90, desc: 'A standing torch. Keeps the dark back.' },
  wall: { name: 'Wooden Wall', icon: '🧱', cost: { wood: 4 }, needsLevel: 2, desc: 'Blocks wolves and wisps.' },
  shelter: { name: 'Shelter', icon: '⛺', cost: { wood: 8, fiber: 4 }, needsLevel: 2, desc: 'Sleep to dawn. Restores health.' },
  spikes: { name: 'Spike Trap', icon: '⚠️', cost: { wood: 3, stone: 2 }, needsLevel: 3, desc: 'Hurts anything that steps on it.' },
  farm: { name: 'Berry Farm', icon: '🌾', cost: { wood: 4, fiber: 2 }, needsLevel: 3, desc: 'Grows emberberries over time.' },
};

// ---- enemies ----
export const ENEMIES = {
  wolf: {
    name: 'Ash Wolf', glyph: '🐺', hp: 30, speed: 118, damage: 8, range: 26,
    xp: 25, drops: { meat: 2 }, aggro: 260, active: 'day',
    desc: 'A grey wolf of the vale. Hunts at dusk.',
  },
  wisp: {
    name: 'Night Wisp', glyph: '👻', hp: 20, speed: 88, damage: 6, range: 30,
    xp: 30, drops: { ember: 2, mushroom: 1 }, aggro: 300, active: 'night',
    desc: 'A cold flame that drifts in the dark.',
  },
  stalker: {
    name: 'Ember Stalker', glyph: '😈', hp: 85, speed: 132, damage: 14, range: 30,
    xp: 90, drops: { meat: 3, ember: 3 }, aggro: 340, active: 'night', minDay: 2,
    desc: 'The thing the wisps follow. It hunts from day two.',
  },
  rabbit: {
    name: 'Vale Rabbit', glyph: '🐇', hp: 6, speed: 150, damage: 0, range: 0,
    xp: 8, drops: { meat: 1 }, aggro: 0, active: 'day', prey: true,
    desc: 'Quick and shy. Good eating, if you catch it.',
  },
};

// ---- biomes ----
export const BIOMES = {
  meadow: { name: 'Verdant Meadow', tint: '#5d8a4a', desc: 'Soft grass, berry bushes and oaks.' },
  ember: { name: 'Ember Wastes', tint: '#8a5a3a', desc: 'Ash drifts here. Ashwood and wisps.' },
  frost: { name: 'Frostwood', tint: '#7d9bb5', desc: 'Snow pines. Cold bites without fire.' },
  lake: { name: 'Stillwater Lake', tint: '#3f6d8a', desc: 'Cold clear water. Fish would be nice.' },
};

// ---- quests (the mission chain) ----
export const QUESTS = [
  { id: 'wood', title: 'Gather 8 Wood', desc: 'Chop vale oaks with E or a click.', goal: { item: 'wood', count: 8 }, xp: 30 },
  { id: 'stone', title: 'Gather 6 Stone', desc: 'Mine boulders for grey stone.', goal: { item: 'stone', count: 6 }, xp: 30 },
  { id: 'axe', title: 'Craft a Stone Axe', desc: 'Open the craft menu (C) and forge an axe.', goal: { craft: 'axe' }, xp: 40 },
  { id: 'fire', title: 'Build a Campfire', desc: 'Open the build menu (B) before nightfall.', goal: { build: 'campfire' }, xp: 50 },
  { id: 'cook', title: 'Cook 3 Meals', desc: 'Roast meat or berries at your campfire.', goal: { cook: 3 }, xp: 50 },
  { id: 'shelter', title: 'Build a Shelter', desc: 'A roof over your head. Needs level 2.', goal: { build: 'shelter' }, xp: 60 },
  { id: 'hunt', title: 'Defeat 5 Night Creatures', desc: 'Wisps and stalkers come out after dark.', goal: { kills: 5 }, xp: 80 },
  { id: 'frost', title: 'Reach the Frostwood', desc: 'Cross to the snowy pines in the north-west.', goal: { biome: 'frost' }, xp: 80 },
  { id: 'survive', title: 'Survive to Day 5', desc: 'See the dawn of the fifth day.', goal: { day: 5 }, xp: 150 },
];

// ---- levels ----
export function xpForLevel(level) {
  return 60 + (level - 1) * 70; // level 1 -> 60 xp, level 2 -> 130, ...
}

// ---- weather ----
export const WEATHER = {
  clear: { name: 'Clear', particle: null },
  rain: { name: 'Rain', particle: 'rain' },
  ashfall: { name: 'Ashfall', particle: 'ash' },
  snow: { name: 'Snow', particle: 'snow' },
  fog: { name: 'Fog', particle: 'fog' },
};

// ---- help / controls ----
export const CONTROLS = [
  ['W A S D / Arrows', 'Move'],
  ['Mouse', 'Aim, attack & gather'],
  ['E (hold)', 'Gather nearest resource'],
  ['Left click', 'Attack / gather / interact'],
  ['1 – 7', 'Use hotbar item'],
  ['C', 'Crafting menu'],
  ['B', 'Build menu'],
  ['Shift', 'Sprint'],
  ['Space', 'Dodge roll'],
  ['Esc / P', 'Pause'],
  ['M', 'Mute'],
];
