// Embervale — world.js
// One job: the vale itself — tiles, biomes, resources, placed structures,
// weather, and the queries the player, enemies and renderer ask of it.

import { TILE, WORLD_W, WORLD_H, RESOURCES, BIOMES } from './config.js';
import { mulberry32, makeNoise, hash2, clamp, pick } from './random.js';

// Tile kinds: 0 grass, 1 grass dark, 2 dirt, 3 ash, 4 snow, 5 pine floor,
// 6 water, 7 sand, 8 rock floor.
const T = {
  GRASS: 0, GRASS2: 1, DIRT: 2, ASH: 3, SNOW: 4, PINE: 5, WATER: 6, SAND: 7, ROCK: 8,
};

export class World {
  constructor(seed = 20261130) {
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.noise = makeNoise(seed, 9);
    this.noise2 = makeNoise(seed + 77, 5);
    this.tiles = new Uint8Array(WORLD_W * WORLD_H);
    this.biomeMap = new Uint8Array(WORLD_W * WORLD_H); // 0 meadow, 1 ember, 2 frost, 3 lake
    this.resources = []; // {id, kind, tx, ty, x, y, hp, maxHp, alive, regrowAt}
    this.structures = []; // {id, kind, tx, ty, x, y, hp, maxHp, ...}
    this.nextId = 1;
    this.weather = 'clear';
    this.weatherTimer = 45;
    this.time = 0; // seconds since world start (drives water shimmer, regrow)
    this.generate();
  }

  idx(tx, ty) {
    return ty * WORLD_W + tx;
  }

  inBounds(tx, ty) {
    return tx >= 0 && ty >= 0 && tx < WORLD_W && ty < WORLD_H;
  }

  tileAt(tx, ty) {
    if (!this.inBounds(tx, ty)) return T.WATER;
    return this.tiles[this.idx(tx, ty)];
  }

  biomeAt(tx, ty) {
    if (!this.inBounds(tx, ty)) return 'lake';
    return ['meadow', 'ember', 'frost', 'lake'][this.biomeMap[this.idx(tx, ty)]];
  }

  biomeNameAt(tx, ty) {
    return BIOMES[this.biomeAt(tx, ty)].name;
  }

  isWater(tx, ty) {
    return this.tileAt(tx, ty) === T.WATER;
  }

  // Walkable: not water, and no wall/shelter structure on the tile.
  walkableAt(px, py) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (this.isWater(tx, ty)) return false;
    for (const s of this.structures) {
      if (s.solid && s.tx === tx && s.ty === ty) return false;
    }
    return true;
  }

  generate() {
    const cx = WORLD_W / 2;
    const cy = WORLD_H / 2;
    for (let ty = 0; ty < WORLD_H; ty++) {
      for (let tx = 0; tx < WORLD_W; tx++) {
        const dx = (tx - cx) / WORLD_W;
        const dy = (ty - cy) / WORLD_H;
        const r = Math.sqrt(dx * dx + dy * dy);
        const n = this.noise(tx, ty);
        const n2 = this.noise2(tx, ty);
        let biome = 0; // meadow
        let tile = n2 > 0.62 ? T.GRASS2 : T.GRASS;
        // Frostwood: north-west corner.
        const frostD = Math.sqrt(((tx - 16) / 26) ** 2 + ((ty - 16) / 26) ** 2);
        // Ember wastes: east band.
        const emberD = Math.abs(tx - 78) / 20 + Math.abs(ty - 62) / 34;
        // Lake: south-west bowl.
        const lakeD = Math.sqrt(((tx - 22) / 15) ** 2 + ((ty - 76) / 11) ** 2);
        if (lakeD < 1 && n < 0.62) {
          biome = 3;
          tile = T.WATER;
        } else if (frostD < 1) {
          biome = 2;
          tile = n2 > 0.55 ? T.SNOW : T.PINE;
        } else if (emberD < 1) {
          biome = 1;
          tile = n > 0.5 ? T.ASH : T.DIRT;
        } else if (r > 0.62) {
          // Wild edge ring: dirt and rock floor.
          tile = n > 0.5 ? T.DIRT : T.ROCK;
        }
        // Dirt patches inside the meadow.
        if (biome === 0 && n > 0.78) tile = T.DIRT;
        // Sandy shore around the lake.
        if (biome === 3 && lakeD >= 1 && lakeD < 1.25) tile = T.SAND;
        this.tiles[this.idx(tx, ty)] = tile;
        this.biomeMap[this.idx(tx, ty)] = biome;
      }
    }
    this.scatterResources();
  }

  scatterResources() {
    const rng = this.rng;
    const counts = { oak: 150, pine: 70, ashTree: 55, rock: 80, bush: 70, herbs: 55, glowcap: 40 };
    for (const [kind, count] of Object.entries(counts)) {
      let placed = 0;
      let tries = 0;
      while (placed < count && tries < count * 12) {
        tries++;
        const tx = 2 + Math.floor(rng() * (WORLD_W - 4));
        const ty = 2 + Math.floor(rng() * (WORLD_H - 4));
        if (this.isWater(tx, ty)) continue;
        const biome = this.biomeAt(tx, ty);
        if (kind === 'pine' && biome !== 'frost') continue;
        if (kind === 'ashTree' && biome !== 'ember') continue;
        if (kind === 'glowcap' && biome !== 'frost' && biome !== 'ember') continue;
        if (kind === 'oak' && biome === 'frost') continue;
        if (kind === 'bush' && biome === 'ember') continue;
        if (this.resourceNear(tx, ty, 1)) continue;
        this.addResource(kind, tx, ty);
        placed++;
      }
    }
  }

  resourceNear(tx, ty, radius) {
    for (const r of this.resources) {
      if (Math.abs(r.tx - tx) <= radius && Math.abs(r.ty - ty) <= radius) return true;
    }
    return false;
  }

  addResource(kind, tx, ty) {
    const def = RESOURCES[kind];
    const res = {
      id: this.nextId++,
      kind,
      tx,
      ty,
      x: tx * TILE + TILE / 2 + (hash2(tx, ty, 5) - 0.5) * 10,
      y: ty * TILE + TILE / 2 + (hash2(tx, ty, 6) - 0.5) * 10,
      hp: def.hits,
      maxHp: def.hits,
      alive: true,
      regrowAt: 0,
      sway: hash2(tx, ty, 7) * Math.PI * 2,
    };
    this.resources.push(res);
    return res;
  }

  nearestResource(x, y, maxDist) {
    let best = null;
    let bestD = maxDist * maxDist;
    for (const r of this.resources) {
      if (!r.alive) continue;
      const dx = r.x - x;
      const dy = r.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  hitResource(res, damage) {
    res.hp -= damage;
    if (res.hp > 0) return null;
    res.alive = false;
    res.regrowAt = this.time + RESOURCES[res.kind].respawnSec;
    return { ...RESOURCES[res.kind].yields };
  }

  update(dt) {
    this.time += dt;
    for (const r of this.resources) {
      if (!r.alive && this.time >= r.regrowAt) {
        r.alive = true;
        r.hp = r.maxHp;
      }
    }
    // Farms grow berries over time.
    for (const s of this.structures) {
      if (s.kind === 'farm' && s.grow < 3) {
        s.growTimer += dt;
        if (s.growTimer > 40) {
          s.growTimer = 0;
          s.grow++;
        }
      }
      if (s.kind === 'campfire' || s.kind === 'torchPost') {
        s.flicker = 0.75 + Math.sin(this.time * 9 + s.id * 3.1) * 0.15 + Math.sin(this.time * 23 + s.id) * 0.1;
      }
    }
    // Weather drifts every 45-90 seconds, biased by the player's biome.
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 45 + this.rng() * 45;
      const roll = this.rng();
      this.weather = roll < 0.45 ? 'clear' : pick(this.rng, ['rain', 'ashfall', 'snow', 'fog']);
    }
  }

  addStructure(kind, tx, ty, extra = {}) {
    const s = {
      id: this.nextId++,
      kind,
      tx,
      ty,
      x: tx * TILE + TILE / 2,
      y: ty * TILE + TILE / 2,
      hp: kind === 'wall' ? 60 : kind === 'shelter' ? 120 : 40,
      maxHp: kind === 'wall' ? 60 : kind === 'shelter' ? 120 : 40,
      solid: kind === 'wall' || kind === 'shelter',
      flicker: 1,
      grow: 0,
      growTimer: 0,
      ...extra,
    };
    this.structures.push(s);
    return s;
  }

  structureAt(tx, ty) {
    return this.structures.find((s) => s.tx === tx && s.ty === ty) || null;
  }

  nearestFire(x, y, maxDist = 170) {
    let best = null;
    let bestD = maxDist * maxDist;
    for (const s of this.structures) {
      if (s.kind !== 'campfire' && s.kind !== 'torchPost') continue;
      const dx = s.x - x;
      const dy = s.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  // A tile is buildable when it is dry land, has no resource and no structure.
  buildableAt(tx, ty) {
    if (!this.inBounds(tx, ty) || this.isWater(tx, ty)) return false;
    if (this.structureAt(tx, ty)) return false;
    for (const r of this.resources) {
      if (r.alive && r.tx === tx && r.ty === ty) return false;
    }
    return true;
  }

  // Spawn point: a clear meadow tile near the world centre.
  spawnPoint() {
    const cx = Math.floor(WORLD_W / 2);
    const cy = Math.floor(WORLD_H / 2);
    for (let r = 0; r < 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (this.buildableAt(tx, ty) && this.biomeAt(tx, ty) === 'meadow') {
            return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
          }
        }
      }
    }
    return { x: cx * TILE, y: cy * TILE };
  }

  // Random dry tile inside a biome, for enemy spawns.
  randomTileInBiome(biome, rng) {
    for (let i = 0; i < 40; i++) {
      const tx = 2 + Math.floor(rng() * (WORLD_W - 4));
      const ty = 2 + Math.floor(rng() * (WORLD_H - 4));
      if (this.biomeAt(tx, ty) === biome && !this.isWater(tx, ty)) return { tx, ty };
    }
    return { tx: 48, ty: 48 };
  }
}

export { T };
