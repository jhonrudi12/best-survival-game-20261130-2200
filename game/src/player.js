// Embervale — player.js
// One job: the survivor — movement, vitals (health / hunger / warmth /
// stamina), inventory, tools, dodge roll, and levelling.

import { PLAYER, ITEMS, WORLD_PX, xpForLevel } from './config.js';
import { clamp } from './random.js';

export class Player {
  constructor(world, x, y) {
    this.world = world;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.faceX = 1;
    this.faceY = 0;
    this.radius = PLAYER.radius;
    this.health = PLAYER.maxHealth;
    this.hunger = PLAYER.maxHunger;
    this.warmth = PLAYER.maxWarmth;
    this.stamina = PLAYER.maxStamina;
    this.xp = 0;
    this.level = 1;
    this.inventory = new Map();
    this.hotbar = ['axe', 'torch', 'bandage', 'cookedMeat', 'berry', 'meat', 'spear'];
    this.selected = 0; // hotbar index
    this.hasAxe = false;
    this.hasSpear = false;
    this.torchLit = false;
    this.attackCd = 0;
    this.hurtCd = 0;
    this.gatherTarget = null;
    this.gatherProgress = 0;
    this.gatherNeed = 1;
    this.dodgeCd = 0;
    this.dodgeTime = 0;
    this.moving = false;
    this.sprinting = false;
    this.dead = false;
    this.steps = 0;
    this.kills = 0;
    this.crafted = {};
    this.built = {};
    this.cooked = 0;
    this.visitedBiomes = new Set(['meadow']);
  }

  // ---- inventory ----
  addItem(id, n = 1) {
    this.inventory.set(id, (this.inventory.get(id) || 0) + n);
  }

  count(id) {
    return this.inventory.get(id) || 0;
  }

  has(cost) {
    return Object.entries(cost).every(([id, n]) => this.count(id) >= n);
  }

  take(cost) {
    for (const [id, n] of Object.entries(cost)) {
      this.inventory.set(id, this.count(id) - n);
    }
  }

  // ---- tools & weapons ----
  get weapon() {
    if (this.hasSpear && this.selectedItem() === 'spear') return 'spear';
    if (this.hasAxe) return 'axe';
    return 'hands';
  }

  get damage() {
    if (this.weapon === 'spear') return 26;
    if (this.weapon === 'axe') return 16;
    return 8;
  }

  get attackRange() {
    if (this.weapon === 'spear') return 78;
    return PLAYER.attackRange;
  }

  get gatherSpeed() {
    return this.hasAxe ? 2 : 1;
  }

  selectedItem() {
    return this.hotbar[this.selected];
  }

  useSelected() {
    const id = this.selectedItem();
    if (id === 'bandage' && this.count('bandage') > 0 && this.health < PLAYER.maxHealth) {
      this.take({ bandage: 1 });
      this.health = clamp(this.health + ITEMS.bandage.heal, 0, PLAYER.maxHealth);
      return 'bandage';
    }
    if (id === 'torch') {
      if (this.count('torch') > 0) {
        this.torchLit = !this.torchLit;
        return this.torchLit ? 'torch_on' : 'torch_off';
      }
      return 'error';
    }
    const item = ITEMS[id];
    if (item && item.food && this.count(id) > 0 && this.hunger < PLAYER.maxHunger) {
      this.take({ [id]: 1 });
      this.hunger = clamp(this.hunger + item.food, 0, PLAYER.maxHunger);
      if (id === 'meat') this.health = clamp(this.health - 3, 0, PLAYER.maxHealth);
      return 'eat';
    }
    return null;
  }

  gainXp(n) {
    this.xp += n;
    let leveled = false;
    while (this.xp >= xpForLevel(this.level)) {
      this.xp -= xpForLevel(this.level);
      this.level++;
      leveled = true;
      this.health = clamp(this.health + 20, 0, PLAYER.maxHealth);
    }
    return leveled;
  }

  hurt(amount) {
    if (this.hurtCd > 0 || this.dead) return false;
    this.hurtCd = 0.6;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
    }
    return true;
  }

  heal(amount) {
    this.health = clamp(this.health + amount, 0, PLAYER.maxHealth);
  }

  update(dt, input, timeOfDay, biome) {
    if (this.dead) return;
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.hurtCd = Math.max(0, this.hurtCd - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);

    // Movement (WASD / arrows), with a dodge roll on Space.
    let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const mag = Math.hypot(mx, my);
    if (mag > 0) {
      mx /= mag;
      my /= mag;
    }
    this.moving = mag > 0;
    this.sprinting = input.sprint && this.stamina > 1 && this.moving;
    let speed = this.sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (this.dodgeTime > 0) {
      this.dodgeTime -= dt;
      speed = 430;
      mx = this.dodgeX;
      my = this.dodgeY;
    } else if (input.dodge && this.dodgeCd <= 0 && this.stamina >= 20 && mag > 0) {
      this.dodgeCd = 1.1;
      this.dodgeTime = 0.22;
      this.dodgeX = mx;
      this.dodgeY = my;
      this.stamina -= 20;
    }
    if (this.sprinting) this.stamina = Math.max(0, this.stamina - PLAYER.sprintStaminaPerSec * dt);
    else this.stamina = Math.min(PLAYER.maxStamina, this.stamina + PLAYER.staminaRegenPerSec * dt);

    const nx = this.x + mx * speed * dt;
    const ny = this.y + my * speed * dt;
    // Axis-separated collision so the player slides along walls and water.
    if (this.world.walkableAt(nx, this.y)) this.x = nx;
    if (this.world.walkableAt(this.x, ny)) this.y = ny;
    // Keep inside the world.
    this.x = clamp(this.x, TILE_SAFE, WORLD_PX - TILE_SAFE);
    this.y = clamp(this.y, TILE_SAFE, WORLD_PX - TILE_SAFE);
    if (mag > 0) {
      this.faceX = mx;
      this.faceY = my;
      this.steps += speed * dt;
    }

    // Vitals tick.
    this.hunger = Math.max(0, this.hunger - PLAYER.hungerPerSec * dt);
    if (this.hunger <= 0) this.health -= PLAYER.hungerDamagePerSec * dt;
    const isNight = timeOfDay > 0.55 && timeOfDay < 0.95;
    const nearFire = this.world.nearestFire(this.x, this.y, 170);
    if (nearFire) {
      this.warmth = Math.min(PLAYER.maxWarmth, this.warmth + PLAYER.warmthNearFirePerSec * dt);
      if (this.hunger > 40) this.health = Math.min(PLAYER.maxHealth, this.health + 1.2 * dt);
    } else {
      if (isNight) this.warmth -= PLAYER.warmthDrainNightPerSec * dt;
      if (biome === 'frost') this.warmth -= PLAYER.warmthDrainFrostPerSec * dt;
      if (this.torchLit) this.warmth += 0.8 * dt;
    }
    if (this.warmth <= 0) {
      this.warmth = 0;
      this.health -= 1.5 * dt;
    }
    this.warmth = clamp(this.warmth, 0, PLAYER.maxWarmth);
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
    }
    this.visitedBiomes.add(biome);
  }
}

const TILE_SAFE = 20;
