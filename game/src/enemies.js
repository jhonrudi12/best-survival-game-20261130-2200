// Embervale — enemies.js
// One job: the vale's creatures — wolves, wisps, stalkers and rabbits —
// their movement, their hunting, and the spawn director that paces them
// across the day-night cycle.

import { ENEMIES, TILE, WORLD_PX } from './config.js';
import { mulberry32, clamp, dist2 } from './random.js';

export class Enemy {
  constructor(kind, x, y) {
    const def = ENEMIES[kind];
    this.kind = kind;
    this.def = def;
    this.x = x;
    this.y = y;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.speed = def.speed;
    this.radius = kind === 'stalker' ? 17 : kind === 'wolf' ? 14 : 12;
    this.state = 'wander';
    this.stateT = 0;
    this.wanderX = x;
    this.wanderY = y;
    this.hitCd = 0;
    this.flash = 0;
    this.shootCd = 0;
    this.dead = false;
    this.bob = Math.random() * Math.PI * 2;
  }

  update(dt, game) {
    const player = game.player;
    const d2 = dist2(this.x, this.y, player.x, player.y);
    const aggroR = this.def.aggro;
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.shootCd = Math.max(0, this.shootCd - dt);
    this.stateT += dt;
    this.bob += dt * 3;

    let tx = this.wanderX;
    let ty = this.wanderY;
    let speed = this.speed * 0.45;

    if (this.def.prey) {
      // Rabbits flee the player and anything loud.
      if (d2 < 120 * 120) {
        const a = Math.atan2(this.y - player.y, this.x - player.x);
        tx = this.x + Math.cos(a) * 100;
        ty = this.y + Math.sin(a) * 100;
        speed = this.speed;
        this.state = 'flee';
      } else if (this.stateT > 3) {
        this.stateT = 0;
        this.wanderX = this.x + (Math.random() - 0.5) * 160;
        this.wanderY = this.y + (Math.random() - 0.5) * 160;
      }
    } else if (d2 < aggroR * aggroR && !player.dead) {
      // Hunt the player.
      tx = player.x;
      ty = player.y;
      speed = this.speed;
      this.state = 'hunt';
      if (this.kind === 'wisp' && d2 < 200 * 200 && this.shootCd <= 0) {
        this.shootCd = 2.4;
        game.spawnProjectile(this.x, this.y, player.x, player.y, 'wispBolt');
      }
    } else {
      if (this.stateT > 4) {
        this.stateT = 0;
        this.wanderX = this.x + (Math.random() - 0.5) * 220;
        this.wanderY = this.y + (Math.random() - 0.5) * 220;
      }
    }

    // Steer toward the target, sliding around water and walls.
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) {
      const nx = this.x + (dx / d) * speed * dt;
      const ny = this.y + (dy / d) * speed * dt;
      if (game.world.walkableAt(nx, this.y)) this.x = nx;
      if (game.world.walkableAt(this.x, ny)) this.y = ny;
      this.x = clamp(this.x, 16, WORLD_PX - 16);
      this.y = clamp(this.y, 16, WORLD_PX - 16);
    }

    // Spike traps hurt anything stepping on them.
    for (const s of game.world.structures) {
      if (s.kind === 'spikes' && dist2(this.x, this.y, s.x, s.y) < 26 * 26 && this.hitCd <= 0) {
        this.hitCd = 0.8;
        this.hp -= 10;
        game.addParticles(this.x, this.y, 'spike', 6);
        if (this.hp <= 0) this.die(game);
      }
    }

    // Touch damage.
    if (!this.def.prey && d2 < (this.radius + player.radius + 4) ** 2 && this.hitCd <= 0) {
      this.hitCd = 0.9;
      if (player.hurt(this.def.damage)) game.onPlayerHurt(this);
    }
  }

  hurt(amount, game) {
    this.hp -= amount;
    this.flash = 0.15;
    if (this.hp <= 0) this.die(game);
  }

  die(game) {
    if (this.dead) return;
    this.dead = true;
    game.onEnemyKilled(this);
  }
}

export class SpawnDirector {
  constructor(world, seed = 99) {
    this.world = world;
    this.rng = mulberry32(seed);
    this.timer = 20;
    this.population = 0;
  }

  // Called every frame; keeps pressure fair: few by day, more at night,
  // stalkers only from day 2, and never right on top of the player.
  update(dt, game) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 9 + this.rng() * 6;
    const night = game.isNight();
    const day = game.day;
    const alive = game.enemies.filter((e) => !e.dead && !e.def.prey).length;
    const cap = night ? 7 : 4;
    if (alive >= cap) return;

    const roll = this.rng();
    let kind = 'wolf';
    if (night) kind = roll < 0.45 ? 'wisp' : roll < 0.75 ? 'wolf' : day >= 2 ? 'stalker' : 'wisp';
    else kind = roll < 0.6 ? 'wolf' : 'rabbit';
    if (kind === 'rabbit') {
      const rabbits = game.enemies.filter((e) => !e.dead && e.kind === 'rabbit').length;
      if (rabbits >= 5) return;
    }

    // Spawn 380-520 px away from the player, on dry land.
    for (let i = 0; i < 8; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 380 + this.rng() * 140;
      const x = game.player.x + Math.cos(a) * r;
      const y = game.player.y + Math.sin(a) * r;
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      if (tx < 1 || ty < 1 || tx >= 95 || ty >= 95) continue;
      if (this.world.isWater(tx, ty)) continue;
      if (kind === 'wisp' && this.world.biomeAt(tx, ty) === 'frost') continue;
      game.enemies.push(new Enemy(kind, x, y));
      return;
    }
  }

  // Seed the first morning with a few rabbits and one wolf, far away.
  seedMorning(game) {
    for (let i = 0; i < 4; i++) {
      const t = this.world.randomTileInBiome('meadow', this.rng);
      game.enemies.push(new Enemy('rabbit', t.tx * TILE + 16, t.ty * TILE + 16));
    }
    const t = this.world.randomTileInBiome('ember', this.rng);
    game.enemies.push(new Enemy('wolf', t.tx * TILE + 16, t.ty * TILE + 16));
  }
}
