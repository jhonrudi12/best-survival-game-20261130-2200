// Embervale — crafting.js
// One job: turning gathered things into useful things — the craft recipes
// (C menu) and the buildings the player places (B menu).

import { RECIPES, BUILDINGS, ITEMS } from './config.js';

// Can the player craft this recipe right now? Returns a reason or null.
export function craftBlocked(recipeId, player, nearFire) {
  const r = RECIPES[recipeId];
  if (!r) return 'Unknown recipe.';
  if (r.needsLevel && player.level < r.needsLevel) return `Needs level ${r.needsLevel}.`;
  if (r.once && player.crafted[recipeId]) return 'Already made.';
  if (r.needsFire && !nearFire) return 'Needs a campfire nearby.';
  if (!player.has(r.cost)) {
    const missing = Object.entries(r.cost)
      .filter(([id, n]) => player.count(id) < n)
      .map(([id, n]) => `${n - player.count(id)} ${ITEMS[id].name}`)
      .join(', ');
    return `Needs ${missing}.`;
  }
  return null;
}

export function craft(recipeId, player, nearFire) {
  const blocked = craftBlocked(recipeId, player, nearFire);
  if (blocked) return { ok: false, reason: blocked };
  const r = RECIPES[recipeId];
  player.take(r.cost);
  for (const [id, n] of Object.entries(r.makes)) player.addItem(id, n);
  player.crafted[recipeId] = (player.crafted[recipeId] || 0) + 1;
  if (recipeId === 'axe') player.hasAxe = true;
  if (recipeId === 'spear') player.hasSpear = true;
  if (recipeId === 'cookedMeat' || recipeId === 'roastBerry') player.cooked++;
  return { ok: true, made: r.makes };
}

// Can the player place this building on this tile? Returns a reason or null.
export function buildBlocked(buildingId, player, world, tx, ty) {
  const b = BUILDINGS[buildingId];
  if (!b) return 'Unknown building.';
  if (b.needsLevel && player.level < b.needsLevel) return `Needs level ${b.needsLevel}.`;
  if (!player.has(b.cost)) {
    const missing = Object.entries(b.cost)
      .filter(([id, n]) => player.count(id) < n)
      .map(([id, n]) => `${n - player.count(id)} ${ITEMS[id].name}`)
      .join(', ');
    return `Needs ${missing}.`;
  }
  if (!world.buildableAt(tx, ty)) return 'No room there.';
  return null;
}

export function placeBuilding(buildingId, player, world, tx, ty) {
  const blocked = buildBlocked(buildingId, player, world, tx, ty);
  if (blocked) return { ok: false, reason: blocked };
  const b = BUILDINGS[buildingId];
  player.take(b.cost);
  const s = world.addStructure(buildingId, tx, ty);
  player.built[buildingId] = (player.built[buildingId] || 0) + 1;
  return { ok: true, structure: s };
}
