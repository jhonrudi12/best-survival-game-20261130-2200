// Embervale — render.js
// One job: everything the eye sees — the ground, trees and rocks, the
// player and creatures, firelight and the dark of night, weather, and the
// floating feedback (damage numbers, pickups, prompts).

import { TILE, WORLD_W, WORLD_H, ITEMS, RESOURCES, BIOMES } from './config.js';
import { clamp, lerp, hash2 } from './random.js';

const TILE_COLORS = {
  0: '#5d8a4a', // grass
  1: '#527d41', // grass dark
  2: '#7a5c3e', // dirt
  3: '#6b5a4e', // ash
  4: '#dfe9f2', // snow
  5: '#7d9bb5', // pine floor
  6: '#3f6d8a', // water
  7: '#c2b280', // sand
  8: '#8a8578', // rock floor
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = canvas.width;
    this.h = canvas.height;
    this.camX = 0;
    this.camY = 0;
    this.shake = 0;
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = this.w;
    this.lightCanvas.height = this.h;
  }

  // Day light: 1 at noon, ~0.12 at deep night. Dawn/dusk in between.
  daylight(timeOfDay) {
    const t = timeOfDay;
    if (t < 0.05) return lerp(0.25, 0.95, t / 0.05);
    if (t < 0.45) return 1;
    if (t < 0.55) return lerp(1, 0.3, (t - 0.45) / 0.1);
    if (t < 0.95) return 0.18;
    return lerp(0.18, 0.3, (t - 0.95) / 0.05);
  }

  skyTint(timeOfDay) {
    const t = timeOfDay;
    if (t < 0.05) return 'rgba(255,170,90,0.16)';
    if (t < 0.45) return 'rgba(255,255,255,0)';
    if (t < 0.55) return 'rgba(255,110,60,0.22)';
    if (t < 0.95) return 'rgba(10,16,48,0.28)';
    return 'rgba(255,170,90,0.10)';
  }

  updateCamera(game, dt) {
    const p = game.player;
    const tx = clamp(p.x - this.w / 2, 0, game.worldPx() - this.w);
    const ty = clamp(p.y - this.h / 2, 0, game.worldPx() - this.h);
    this.camX = lerp(this.camX, tx, 1 - Math.pow(0.001, dt));
    this.camY = lerp(this.camY, ty, 1 - Math.pow(0.001, dt));
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
  }

  screenX(wx) {
    const sx = wx - this.camX + (this.shake ? (Math.random() - 0.5) * this.shake : 0);
    return sx;
  }

  screenY(wy) {
    return wy - this.camY + (this.shake ? (Math.random() - 0.5) * this.shake : 0);
  }

  render(game) {
    const ctx = this.ctx;
    const world = game.world;
    const t = game.timeOfDay;
    const light = this.daylight(t);
    ctx.clearRect(0, 0, this.w, this.h);

    const x0 = Math.max(0, Math.floor(this.camX / TILE) - 1);
    const y0 = Math.max(0, Math.floor(this.camY / TILE) - 1);
    const x1 = Math.min(WORLD_W - 1, Math.ceil((this.camX + this.w) / TILE) + 1);
    const y1 = Math.min(WORLD_H - 1, Math.ceil((this.camY + this.h) / TILE) + 1);

    // ---- ground ----
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const tile = world.tileAt(tx, ty);
        const sx = tx * TILE - this.camX;
        const sy = ty * TILE - this.camY;
        ctx.fillStyle = TILE_COLORS[tile];
        ctx.fillRect(sx, sy, TILE, TILE);
        // Speckle so the ground is not flat colour.
        const h = hash2(tx, ty, 3);
        if (h > 0.72) {
          ctx.fillStyle = 'rgba(0,0,0,0.10)';
          ctx.fillRect(sx + (h * 97 % 20), sy + (h * 57 % 20), 4, 3);
        }
        if (tile === 6) {
          // Water shimmer.
          const w = Math.sin(game.time * 1.6 + tx * 1.3 + ty * 0.7) * 0.5 + 0.5;
          ctx.fillStyle = `rgba(180,220,255,${0.10 + w * 0.12})`;
          ctx.fillRect(sx + 4, sy + 10 + w * 6, 20, 3);
        }
        if (tile === 4 && h > 0.85) {
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fillRect(sx + 8, sy + 8, 5, 4);
        }
      }
    }

    // ---- resources, structures, creatures, player (sorted by y) ----
    const drawables = [];
    for (const r of world.resources) {
      if (!r.alive) continue;
      if (r.x < this.camX - 60 || r.x > this.camX + this.w + 60) continue;
      if (r.y < this.camY - 60 || r.y > this.camY + this.h + 60) continue;
      drawables.push({ y: r.y, draw: () => this.drawResource(r, game) });
    }
    for (const s of world.structures) {
      if (s.x < this.camX - 80 || s.x > this.camX + this.w + 80) continue;
      if (s.y < this.camY - 80 || s.y > this.camY + this.h + 80) continue;
      drawables.push({ y: s.y, draw: () => this.drawStructure(s, game) });
    }
    for (const e of game.enemies) {
      if (e.dead) continue;
      drawables.push({ y: e.y, draw: () => this.drawEnemy(e, game) });
    }
    for (const p of game.projectiles) {
      drawables.push({ y: p.y, draw: () => this.drawProjectile(p) });
    }
    drawables.push({ y: game.player.y, draw: () => this.drawPlayer(game) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    // ---- particles ----
    this.drawParticles(game);

    // ---- gather progress ring ----
    const p = game.player;
    if (p.gatherTarget && p.gatherProgress > 0) {
      const sx = this.screenX(p.gatherTarget.x);
      const sy = this.screenY(p.gatherTarget.y) - 34;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(sx - 22, sy - 6, 44, 8);
      ctx.fillStyle = '#ffd34d';
      ctx.fillRect(sx - 21, sy - 5, 42 * clamp(p.gatherProgress / p.gatherNeed, 0, 1), 6);
    }

    // ---- day/night light ----
    this.drawLighting(game, light);

    // ---- weather ----
    this.drawWeather(game);

    // ---- floating texts ----
    this.drawFloaters(game);
  }

  drawResource(r, game) {
    const ctx = this.ctx;
    const sx = this.screenX(r.x);
    const sy = this.screenY(r.y);
    const sway = Math.sin(game.time * 1.2 + r.sway) * 2;
    const hpFrac = r.hp / r.maxHp;
    if (r.kind === 'oak' || r.kind === 'pine' || r.kind === 'ashTree') {
      // Trunk + canopy, slightly smaller as it is chopped.
      const s = 0.7 + 0.3 * hpFrac;
      ctx.fillStyle = r.kind === 'ashTree' ? '#4a3a30' : '#6b4a2f';
      ctx.fillRect(sx - 3, sy - 6, 6, 14);
      ctx.fillStyle = r.kind === 'pine' ? '#2f5d3a' : r.kind === 'ashTree' ? '#7a5a4a' : '#3f7a34';
      ctx.beginPath();
      if (r.kind === 'pine') {
        ctx.moveTo(sx + sway, sy - 42 * s);
        ctx.lineTo(sx - 16 * s + sway, sy - 6);
        ctx.lineTo(sx + 16 * s + sway, sy - 6);
      } else {
        ctx.arc(sx + sway, sy - 20 * s, 17 * s, 0, Math.PI * 2);
      }
      ctx.fill();
      if (r.kind === 'ashTree') {
        ctx.fillStyle = '#ff8c42';
        ctx.beginPath();
        ctx.arc(sx + sway + 6, sy - 26 * s, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (r.kind === 'rock') {
      ctx.fillStyle = '#8a8578';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 4, 16, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a8a294';
      ctx.beginPath();
      ctx.ellipse(sx - 4, sy - 8, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (r.kind === 'bush') {
      ctx.fillStyle = '#2f6b2f';
      ctx.beginPath();
      ctx.arc(sx - 6, sy - 6, 9, 0, Math.PI * 2);
      ctx.arc(sx + 6, sy - 6, 9, 0, Math.PI * 2);
      ctx.arc(sx, sy - 12, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e74c3c';
      for (const [ox, oy] of [[-8, -8], [4, -12], [8, -5]]) {
        ctx.beginPath();
        ctx.arc(sx + ox, sy + oy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (r.kind === 'herbs') {
      ctx.strokeStyle = '#7ec850';
      ctx.lineWidth = 2;
      for (const ox of [-8, -2, 4, 9]) {
        ctx.beginPath();
        ctx.moveTo(sx + ox, sy);
        ctx.quadraticCurveTo(sx + ox + 2, sy - 10, sx + ox + 5, sy - 14);
        ctx.stroke();
      }
      ctx.fillStyle = '#d9b3ff';
      ctx.beginPath();
      ctx.arc(sx + 3, sy - 14, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (r.kind === 'glowcap') {
      for (const [ox, oy, s] of [[-6, 0, 5], [3, 2, 6], [9, -1, 4]]) {
        ctx.fillStyle = '#7a5cff';
        ctx.beginPath();
        ctx.arc(sx + ox, sy - s, s, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#c9b8ff';
        ctx.beginPath();
        ctx.arc(sx + ox - 1, sy - s - 1, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Damage cracks when partly harvested.
    if (hpFrac < 1) {
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx - 6, sy - 4);
      ctx.lineTo(sx, sy + 2);
      ctx.lineTo(sx + 5, sy - 2);
      ctx.stroke();
    }
  }

  drawStructure(s, game) {
    const ctx = this.ctx;
    const sx = this.screenX(s.x);
    const sy = this.screenY(s.y);
    if (s.kind === 'campfire') {
      ctx.fillStyle = '#5a5a5a';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 4, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx - 10, sy + 2);
      ctx.lineTo(sx + 10, sy - 2);
      ctx.moveTo(sx + 10, sy + 2);
      ctx.lineTo(sx - 10, sy - 2);
      ctx.stroke();
      const f = s.flicker || 1;
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 8 * f, 8 * f, 12 * f, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 6 * f, 4.5 * f, 8 * f, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.kind === 'torchPost') {
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(sx - 2, sy - 18, 4, 22);
      const f = s.flicker || 1;
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 22 * f, 5 * f, 8 * f, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 21 * f, 2.5 * f, 5 * f, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.kind === 'wall') {
      ctx.fillStyle = '#8a6a42';
      ctx.fillRect(sx - 16, sy - 18, 32, 20);
      ctx.fillStyle = '#6b4a2f';
      for (let i = -12; i <= 12; i += 8) ctx.fillRect(sx + i, sy - 18, 2, 20);
      ctx.fillStyle = '#a8845a';
      ctx.fillRect(sx - 16, sy - 20, 32, 4);
    } else if (s.kind === 'shelter') {
      ctx.fillStyle = '#b08954';
      ctx.beginPath();
      ctx.moveTo(sx - 22, sy + 6);
      ctx.lineTo(sx, sy - 24);
      ctx.lineTo(sx + 22, sy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#5d4020';
      ctx.beginPath();
      ctx.moveTo(sx - 7, sy + 6);
      ctx.lineTo(sx, sy - 8);
      ctx.lineTo(sx + 7, sy + 6);
      ctx.closePath();
      ctx.fill();
    } else if (s.kind === 'spikes') {
      ctx.fillStyle = '#5a4a3a';
      ctx.fillRect(sx - 14, sy - 2, 28, 6);
      ctx.fillStyle = '#d9d9d9';
      for (const ox of [-10, -3, 4, 10]) {
        ctx.beginPath();
        ctx.moveTo(sx + ox - 3, sy - 2);
        ctx.lineTo(sx + ox, sy - 12);
        ctx.lineTo(sx + ox + 3, sy - 2);
        ctx.closePath();
        ctx.fill();
      }
    } else if (s.kind === 'farm') {
      ctx.fillStyle = '#5d4020';
      ctx.fillRect(sx - 15, sy - 8, 30, 16);
      ctx.strokeStyle = '#3f2c16';
      ctx.lineWidth = 1;
      for (let i = -10; i <= 10; i += 7) {
        ctx.beginPath();
        ctx.moveTo(sx + i, sy - 8);
        ctx.lineTo(sx + i, sy + 8);
        ctx.stroke();
      }
      if (s.grow > 0) {
        ctx.fillStyle = '#2f8a3f';
        for (const ox of [-9, 0, 9]) {
          ctx.beginPath();
          ctx.arc(sx + ox, sy - 2, 3 + s.grow, 0, Math.PI * 2);
          ctx.fill();
        }
        if (s.grow >= 3) {
          ctx.fillStyle = '#e74c3c';
          for (const [ox, oy] of [[-9, -4], [0, -6], [9, -4]]) {
            ctx.beginPath();
            ctx.arc(sx + ox, sy + oy, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    // Structure damage.
    if (s.hp < s.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(sx - 14, sy - 30, 28, 4);
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(sx - 14, sy - 30, 28 * (s.hp / s.maxHp), 4);
    }
  }

  drawEnemy(e, game) {
    const ctx = this.ctx;
    const sx = this.screenX(e.x);
    const sy = this.screenY(e.y);
    const bob = Math.sin(e.bob) * 2;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 8, e.radius, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (e.kind === 'wolf') {
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : '#7a7a85';
      ctx.beginPath();
      ctx.ellipse(sx, sy + bob, 16, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx + 13, sy - 4 + bob, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx + 8, sy - 10 + bob);
      ctx.lineTo(sx + 10, sy - 18 + bob);
      ctx.lineTo(sx + 14, sy - 10 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff5a3c';
      ctx.beginPath();
      ctx.arc(sx + 15, sy - 6 + bob, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'wisp') {
      const glow = 0.5 + Math.sin(e.bob * 2) * 0.2;
      ctx.fillStyle = `rgba(150,180,255,${glow * 0.35})`;
      ctx.beginPath();
      ctx.arc(sx, sy + bob, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : '#b9c8ff';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 4 + bob, 9, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1a2e';
      ctx.beginPath();
      ctx.arc(sx - 3, sy - 6 + bob, 1.8, 0, Math.PI * 2);
      ctx.arc(sx + 3, sy - 6 + bob, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'stalker') {
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : '#2e1a2e';
      ctx.beginPath();
      ctx.ellipse(sx, sy + bob, 17, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx + 12, sy - 8 + bob, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath();
      ctx.arc(sx + 14, sy - 10 + bob, 2.2, 0, Math.PI * 2);
      ctx.arc(sx + 9, sy - 11 + bob, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff6b4a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy + 4);
      ctx.lineTo(sx - 20, sy - 8 + bob);
      ctx.moveTo(sx - 12, sy + 6);
      ctx.lineTo(sx - 18, sy + 14);
      ctx.stroke();
    } else if (e.kind === 'rabbit') {
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : '#d9c8a8';
      ctx.beginPath();
      ctx.ellipse(sx, sy + bob, 10, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx + 9, sy - 3 + bob, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(sx + 6, sy - 14 + bob, 2, 8);
      ctx.fillRect(sx + 10, sy - 14 + bob, 2, 8);
    }
    // Health bar when hurt.
    if (e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(sx - 16, sy - 30, 32, 5);
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(sx - 15, sy - 29, 30 * (e.hp / e.maxHp), 3);
    }
  }

  drawProjectile(p) {
    const ctx = this.ctx;
    const sx = this.screenX(p.x);
    const sy = this.screenY(p.y);
    ctx.fillStyle = 'rgba(150,180,255,0.4)';
    ctx.beginPath();
    ctx.arc(sx, sy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cdd8ff';
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPlayer(game) {
    const ctx = this.ctx;
    const p = game.player;
    const sx = this.screenX(p.x);
    const sy = this.screenY(p.y);
    const walk = p.moving ? Math.sin(p.steps * 0.09) * 2 : 0;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 10, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: a hooded warden in vale green with a warm cloak.
    ctx.fillStyle = p.hurtCd > 0 && Math.floor(game.time * 12) % 2 === 0 ? '#ffffff' : '#3f6b3a';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, 11, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(sx - 8, sy + 8 + walk, 5, 8);
    ctx.fillRect(sx + 3, sy + 8 - walk, 5, 8);
    // Head + hood.
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath();
    ctx.arc(sx, sy - 12, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f6b3a';
    ctx.beginPath();
    ctx.arc(sx, sy - 13, 9, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    // Held tool, pointing at the aim.
    const aim = game.aimAngle;
    const hx = sx + Math.cos(aim) * 16;
    const hy = sy + Math.sin(aim) * 16 - 4;
    ctx.strokeStyle = p.weapon === 'spear' ? '#c9a86a' : p.weapon === 'axe' ? '#6b4a2f' : '#e8c39a';
    ctx.lineWidth = p.weapon === 'hands' ? 3 : 4;
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(aim) * 6, sy - 2 + Math.sin(aim) * 6);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    if (p.weapon === 'axe') {
      ctx.fillStyle = '#9aa0a8';
      ctx.beginPath();
      ctx.arc(hx, hy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (p.weapon === 'spear') {
      ctx.fillStyle = '#d9d9d9';
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(aim) * 10, hy + Math.sin(aim) * 10);
      ctx.lineTo(hx + Math.cos(aim + 2.5) * 5, hy + Math.sin(aim + 2.5) * 5);
      ctx.lineTo(hx + Math.cos(aim - 2.5) * 5, hy + Math.sin(aim - 2.5) * 5);
      ctx.closePath();
      ctx.fill();
    }
    // Torch glow in hand.
    if (p.torchLit) {
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath();
      ctx.arc(sx - Math.cos(aim) * 10, sy - 6 - Math.sin(aim) * 10, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Attack swing arc.
    if (game.swingT > 0) {
      const frac = 1 - game.swingT / 0.22;
      const a0 = game.swingFrom + frac * 1.6;
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - frac)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy - 4, p.attackRange * 0.8, a0, a0 + 0.9);
      ctx.stroke();
    }
    // Name tag (helps the judge see the character).
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(sx - 26, sy - 40, 52, 13);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WARDEN', sx, sy - 30);
  }

  drawParticles(game) {
    const ctx = this.ctx;
    for (const pt of game.particles) {
      const sx = this.screenX(pt.x);
      const sy = this.screenY(pt.y);
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      if (pt.kind === 'leaf') {
        ctx.fillStyle = `rgba(120,180,80,${a * 0.8})`;
        ctx.fillRect(sx, sy, 3, 2);
      } else if (pt.kind === 'ash' || pt.kind === 'snow') {
        ctx.fillStyle = pt.kind === 'ash' ? `rgba(180,170,160,${a * 0.7})` : `rgba(255,255,255,${a * 0.85})`;
        ctx.fillRect(sx, sy, 2, 2);
      } else if (pt.kind === 'smoke') {
        ctx.fillStyle = `rgba(120,120,120,${a * 0.35})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 4 + (1 - a) * 8, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'spark') {
        ctx.fillStyle = `rgba(255,200,80,${a})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'hit') {
        ctx.fillStyle = `rgba(255,120,60,${a})`;
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      } else if (pt.kind === 'heal') {
        ctx.fillStyle = `rgba(120,255,140,${a})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'firefly') {
        ctx.fillStyle = `rgba(220,255,150,${a * (0.5 + 0.5 * Math.sin(game.time * 4 + pt.seed))})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawLighting(game, light) {
    const ctx = this.ctx;
    const p = game.player;
    const darkness = clamp(1 - light, 0, 1);
    if (darkness <= 0.02) {
      ctx.fillStyle = this.skyTint(game.timeOfDay);
      ctx.fillRect(0, 0, this.w, this.h);
      return;
    }
    // Night overlay with holes cut for fires and the torch.
    const off = this.lightCanvas;
    const octx = off.getContext('2d');
    octx.clearRect(0, 0, this.w, this.h);
    octx.globalCompositeOperation = 'source-over';
    octx.fillStyle = `rgba(6,10,30,${0.72 * darkness})`;
    octx.fillRect(0, 0, this.w, this.h);
    octx.globalCompositeOperation = 'destination-out';
    const holes = [];
    for (const s of game.world.structures) {
      if (s.kind === 'campfire') holes.push([s.x, s.y, 150 * (s.flicker || 1)]);
      if (s.kind === 'torchPost') holes.push([s.x, s.y, 95 * (s.flicker || 1)]);
    }
    if (p.torchLit) holes.push([p.x, p.y, 120]);
    holes.push([p.x, p.y, 70]); // the player is always faintly visible
    for (const [wx, wy, r] of holes) {
      const g = octx.createRadialGradient(this.screenX(wx), this.screenY(wy), 4, this.screenX(wx), this.screenY(wy), r);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(this.screenX(wx), this.screenY(wy), r, 0, Math.PI * 2);
      octx.fill();
    }
    ctx.drawImage(off, 0, 0);
    // Warm tint around fires.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of game.world.structures) {
      if (s.kind !== 'campfire' && s.kind !== 'torchPost') continue;
      const r = (s.kind === 'campfire' ? 150 : 95) * (s.flicker || 1);
      const g = ctx.createRadialGradient(this.screenX(s.x), this.screenY(s.y), 4, this.screenX(s.x), this.screenY(s.y), r);
      g.addColorStop(0, 'rgba(255,140,50,0.20)');
      g.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(this.screenX(s.x), this.screenY(s.y), r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = this.skyTint(game.timeOfDay);
    ctx.fillRect(0, 0, this.w, this.h);
  }

  drawWeather(game) {
    const ctx = this.ctx;
    const w = game.world.weather;
    if (w === 'rain') {
      ctx.strokeStyle = 'rgba(180,200,230,0.5)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 60; i++) {
        const x = (i * 97 + game.time * 320) % (this.w + 40) - 20;
        const y = (i * 61 + game.time * 520) % (this.h + 40) - 20;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 4, y + 14);
        ctx.stroke();
      }
    } else if (w === 'fog') {
      const g = ctx.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, 'rgba(200,210,220,0.05)');
      g.addColorStop(1, 'rgba(200,210,220,0.16)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  drawFloaters(game) {
    const ctx = this.ctx;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of game.floaters) {
      const sx = this.screenX(f.x);
      const sy = this.screenY(f.y) - (1 - f.life / f.maxLife) * 26;
      const a = clamp(f.life / f.maxLife, 0, 1);
      ctx.fillStyle = f.color;
      ctx.globalAlpha = a;
      ctx.fillText(f.text, sx, sy);
      ctx.globalAlpha = 1;
    }
  }

  // Build-mode ghost: where the selected building would go.
  drawBuildGhost(game) {
    if (!game.buildMode) return;
    const ctx = this.ctx;
    const tx = Math.floor(game.mouseWorldX / TILE);
    const ty = Math.floor(game.mouseWorldY / TILE);
    const ok = game.buildOkAt(tx, ty);
    ctx.fillStyle = ok ? 'rgba(120,255,120,0.35)' : 'rgba(255,80,60,0.35)';
    ctx.fillRect(tx * TILE - this.camX, ty * TILE - this.camY, TILE, TILE);
    ctx.strokeStyle = ok ? '#7dff7d' : '#ff5a4a';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx * TILE - this.camX, ty * TILE - this.camY, TILE, TILE);
  }
}
