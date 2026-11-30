// Embervale — main.js
// One job: the game itself — the loop, the states (title / playing /
// paused / over / win), the actions (attack, gather, craft, build), the
// day-night clock, and the HUD wiring. Everything else lives in its own
// file; this file only conducts them.

import { TILE, WORLD_W, WORLD_H, WORLD_PX, DAY_SECONDS, WIN_DAY, ITEMS, RECIPES, BUILDINGS, BIOMES, WEATHER, CONTROLS } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Enemy, SpawnDirector } from './enemies.js';
import { craft, craftBlocked, placeBuilding, buildBlocked } from './crafting.js';
import { QuestLog, levelProgress } from './quests.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { clamp } from './random.js';

const $ = (id) => document.getElementById(id);

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.world = new World(20261130);
    const spawn = this.world.spawnPoint();
    this.player = new Player(this.world, spawn.x, spawn.y);
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.audio = createAudio();
    this.quests = new QuestLog();
    this.director = new SpawnDirector(this.world);
    this.enemies = [];
    this.projectiles = [];
    this.particles = [];
    this.floaters = [];
    this.state = 'title';
    this.day = 1;
    this.timeOfDay = 0.08; // morning of day 1
    this.time = 0;
    this.aimAngle = 0;
    this.swingT = 0;
    this.swingFrom = 0;
    this.buildMode = false;
    this.buildSelected = 'campfire';
    this.craftOpen = false;
    this.mouseWorldX = spawn.x;
    this.mouseWorldY = spawn.y;
    this.frozen = false; // screenshot mode: render but do not advance
    this.last = 0;
    this.toastTimer = 0;
    this.dayAnnounced = 1;
    this.director.seedMorning(this);
    this.buildHud();
    this.bindButtons();
    this.updateHud();
  }

  worldPx() {
    return WORLD_PX;
  }

  isNight() {
    return this.timeOfDay > 0.55 && this.timeOfDay < 0.95;
  }

  currentBiome() {
    return this.world.biomeAt(Math.floor(this.player.x / TILE), Math.floor(this.player.y / TILE));
  }

  // ---- loop ----
  start() {
    const loop = (ts) => {
      const dt = Math.min(0.05, (ts - this.last) / 1000 || 0.016);
      this.last = ts;
      // Pause toggling must work while paused too, so it lives outside update().
      if (this.input.consumePressed('Escape') || this.input.consumePressed('KeyP')) {
        if (this.state === 'playing' || this.state === 'paused') this.togglePause();
      }
      if (!this.frozen && this.state === 'playing') this.update(dt);
      this.renderer.updateCamera(this, dt);
      this.renderer.render(this);
      this.renderer.drawBuildGhost(this);
      if (this.state === 'playing') this.updateHud();
      this.input.endFrame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  update(dt) {
    this.time += dt;
    // Day clock.
    this.timeOfDay += dt / DAY_SECONDS;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= 1;
      this.day++;
      this.onDawn();
    }
    const biome = this.currentBiome();
    const night = this.isNight();
    this.player.update(dt, this.input, this.timeOfDay, biome);
    this.world.update(dt);
    this.director.update(dt, this);
    for (const e of this.enemies) if (!e.dead) e.update(dt, this);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.updateFloaters(dt);
    this.updateAmbient(dt, biome, night);
    this.swingT = Math.max(0, this.swingT - dt);

    // Aim follows the mouse.
    const mx = this.input.mouseX;
    const my = this.input.mouseY;
    this.mouseWorldX = mx + this.renderer.camX;
    this.mouseWorldY = my + this.renderer.camY;
    this.aimAngle = Math.atan2(this.mouseWorldY - this.player.y, this.mouseWorldX - this.player.x);

    // Actions.
    if (this.input.mouseClicked) this.onClick();
    if (this.input.keys.has('KeyE') || this.input.mouseDown) this.tryGather(dt);
    else {
      this.player.gatherTarget = null;
      this.player.gatherProgress = 0;
    }

    // Keys.
    if (this.input.consumePressed('KeyC')) this.toggleCraft();
    if (this.input.consumePressed('KeyB')) this.toggleBuild();
    if (this.input.consumePressed('KeyM')) this.toggleMute();
    for (let i = 0; i < 7; i++) {
      if (this.input.consumePressed(`Digit${i + 1}`)) {
        if (this.player.selected === i) this.useHotbar();
        else this.player.selected = i;
        this.audio.sfx('click');
      }
    }
    // Close menus with the same key or on movement.
    if (this.craftOpen && (this.input.up || this.input.down || this.input.left || this.input.right)) {
      // keep open while reading; movement does not close it
    }

    // Quests + win/lose.
    this.quests.bankItems(this.player);
    const done = this.quests.check(this);
    for (const q of done) {
      this.toast(`Quest complete: ${q.title} (+${q.xp} XP)`, 'good');
      this.audio.sfx('quest');
      this.addFloater(this.player.x, this.player.y - 30, `+${q.xp} XP`, '#ffd34d');
    }
    if (this.player.dead && this.state === 'playing') this.gameOver();
    if (this.day >= WIN_DAY && this.timeOfDay < 0.1 && this.state === 'playing') this.winGame();

    // Music mood follows danger and night.
    const danger = this.enemies.some((e) => !e.dead && !e.def.prey && Math.hypot(e.x - this.player.x, e.y - this.player.y) < 300);
    this.audio.setMood(danger ? 'danger' : night ? 'night' : 'day');
  }

  onDawn() {
    this.audio.sfx('day');
    this.toast(`Day ${this.day} — the vale wakes.`, 'info');
    this.player.heal(6);
    if (this.day >= WIN_DAY) this.winGame();
  }

  // ---- actions ----
  onClick() {
    const p = this.player;
    if (p.dead) return;
    if (this.buildMode) {
      const tx = Math.floor(this.mouseWorldX / TILE);
      const ty = Math.floor(this.mouseWorldY / TILE);
      const res = placeBuilding(this.buildSelected, p, this.world, tx, ty);
      if (res.ok) {
        this.audio.sfx('build');
        this.addParticles(res.structure.x, res.structure.y, 'spark', 10);
        this.toast(`${BUILDINGS[this.buildSelected].name} built.`, 'good');
        this.quests.check(this);
      } else {
        this.toast(res.reason, 'warn');
        this.audio.sfx('error');
      }
      return;
    }
    // Attack: nearest enemy inside the swing arc.
    if (p.attackCd > 0) return;
    p.attackCd = 0.38;
    this.swingT = 0.22;
    this.swingFrom = this.aimAngle - 0.9;
    this.audio.sfx('hit');
    let hitAny = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > p.attackRange + e.radius) continue;
      const a = Math.atan2(e.y - p.y, e.x - p.x);
      let diff = Math.abs(a - this.aimAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < 1.1) {
        e.hurt(p.damage, this);
        this.addParticles(e.x, e.y, 'hit', 8);
        this.addFloater(e.x, e.y - 20, `-${p.damage}`, '#ff8c6a');
        this.renderer.shake = 4;
        hitAny = true;
      }
    }
    if (!hitAny) {
      // No enemy in the arc: try the resource under the cursor.
      const res = this.world.nearestResource(this.mouseWorldX, this.mouseWorldY, 60);
      if (res && Math.hypot(res.x - p.x, res.y - p.y) < 90) {
        p.gatherTarget = res;
        p.gatherProgress = 0;
        p.gatherNeed = 0.85;
      }
    }
  }

  tryGather(dt) {
    const p = this.player;
    if (p.dead) return;
    let target = p.gatherTarget;
    if (!target || !target.alive) {
      target = this.world.nearestResource(p.x, p.y, 90);
      if (!target) {
        p.gatherTarget = null;
        p.gatherProgress = 0;
        return;
      }
    }
    const d = Math.hypot(target.x - p.x, target.y - p.y);
    if (d > 95) {
      p.gatherTarget = null;
      p.gatherProgress = 0;
      return;
    }
    p.gatherTarget = target;
    const def = { oak: 0.85, pine: 0.85, ashTree: 0.85, rock: 1.0, bush: 0.6, herbs: 0.6, glowcap: 0.6 }[target.kind];
    p.gatherNeed = def / p.gatherSpeed;
    p.gatherProgress += dt;
    if (Math.floor(p.gatherProgress * 6) !== Math.floor((p.gatherProgress - dt) * 6)) {
      this.audio.sfx(target.kind === 'rock' ? 'mine' : 'chop');
      this.addParticles(target.x, target.y - 10, 'leaf', 3);
    }
    if (p.gatherProgress >= p.gatherNeed) {
      p.gatherProgress = 0;
      const yields = this.world.hitResource(target, 1);
      if (yields) {
        for (const [id, n] of Object.entries(yields)) {
          p.addItem(id, n);
          this.addFloater(target.x, target.y - 24, `+${n} ${ITEMS[id].name}`, '#ffe9b0');
        }
        this.audio.sfx('pickup');
        const leveled = p.gainXp(6);
        if (leveled) this.onLevelUp();
        this.quests.check(this);
      }
      p.gatherTarget = null;
    }
  }

  onLevelUp() {
    this.toast(`Level ${this.player.level}! New recipes unlocked.`, 'good');
    this.audio.sfx('levelup');
    this.addParticles(this.player.x, this.player.y, 'heal', 14);
  }

  useHotbar() {
    const r = this.player.useSelected();
    if (r === 'eat') {
      this.audio.sfx('eat');
      this.addParticles(this.player.x, this.player.y, 'heal', 6);
    } else if (r === 'bandage') {
      this.audio.sfx('heal');
      this.addParticles(this.player.x, this.player.y, 'heal', 10);
    } else if (r === 'torch_on' || r === 'torch_off') {
      this.audio.sfx('fire');
    } else if (r === 'error') {
      this.audio.sfx('error');
      this.toast('No torch in your pack.', 'warn');
    }
    this.updateHud();
  }

  // ---- combat helpers used by enemies ----
  spawnProjectile(x, y, tx, ty, kind) {
    const a = Math.atan2(ty - y, tx - x);
    this.projectiles.push({ x, y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, kind, life: 2.2 });
    this.audio.sfx('wisp');
  }

  updateProjectiles(dt) {
    const p = this.player;
    for (const pr of this.projectiles) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      if (Math.hypot(pr.x - p.x, pr.y - p.y) < p.radius + 6 && !p.dead) {
        pr.life = 0;
        if (p.hurt(6)) this.onPlayerHurt(null);
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);
  }

  onPlayerHurt(enemy) {
    this.audio.sfx('hurt');
    this.renderer.shake = 7;
    this.addParticles(this.player.x, this.player.y, 'hit', 6);
    if (enemy && enemy.kind === 'wolf') this.audio.sfx('wolf');
  }

  onEnemyKilled(e) {
    const p = this.player;
    p.kills++;
    for (const [id, n] of Object.entries(e.def.drops)) p.addItem(id, n);
    this.addFloater(e.x, e.y - 20, `+${e.def.xp} XP`, '#ffd34d');
    const leveled = p.gainXp(e.def.xp);
    if (leveled) this.onLevelUp();
    this.addParticles(e.x, e.y, 'spark', 12);
    this.quests.check(this);
  }

  // ---- particles / floaters / toasts ----
  addParticles(x, y, kind, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 60;
      this.particles.push({
        x, y, kind,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
        life: 0.5 + Math.random() * 0.5, maxLife: 1,
        seed: Math.random() * 10,
      });
    }
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }

  addFloater(x, y, text, color) {
    this.floaters.push({ x, y, text, color: color || '#fff', life: 1.2, maxLife: 1.2 });
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 30 * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
  }

  updateFloaters(dt) {
    for (const f of this.floaters) f.life -= dt;
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  updateAmbient(dt, biome, night) {
    // Campfire smoke and sparks.
    for (const s of this.world.structures) {
      if (s.kind === 'campfire' && Math.random() < dt * 6) {
        this.particles.push({ x: s.x + (Math.random() - 0.5) * 8, y: s.y - 10, kind: 'smoke', vx: 4, vy: -28, life: 1.4, maxLife: 1.4, seed: 0 });
      }
      if (s.kind === 'campfire' && Math.random() < dt * 3) {
        this.particles.push({ x: s.x, y: s.y - 8, kind: 'spark', vx: (Math.random() - 0.5) * 30, vy: -50, life: 0.5, maxLife: 0.5, seed: 0 });
      }
    }
    // Weather particles near the camera.
    const w = this.world.weather;
    const cx = this.renderer.camX;
    const cy = this.renderer.camY;
    if (w === 'ashfall' || w === 'snow' || (biome === 'frost' && w === 'clear' && Math.random() < 0.3)) {
      if (Math.random() < dt * 22) {
        this.particles.push({ x: cx + Math.random() * 1280, y: cy - 10, kind: w === 'snow' ? 'snow' : 'ash', vx: -12, vy: 40 + Math.random() * 30, life: 3, maxLife: 3, seed: 0 });
      }
    }
    if (biome === 'meadow' && Math.random() < dt * 2) {
      this.particles.push({ x: cx + Math.random() * 1280, y: cy + Math.random() * 800, kind: 'leaf', vx: -14, vy: 10, life: 2.5, maxLife: 2.5, seed: 0 });
    }
    if (night && Math.random() < dt * 4) {
      this.particles.push({ x: cx + Math.random() * 1280, y: cy + Math.random() * 800, kind: 'firefly', vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 12, life: 2, maxLife: 2, seed: Math.random() * 10 });
    }
  }

  buildOkAt(tx, ty) {
    return buildBlocked(this.buildSelected, this.player, this.world, tx, ty) === null;
  }

  // ---- menus ----
  toggleCraft() {
    this.craftOpen = !this.craftOpen;
    this.buildMode = false;
    $('craftPanel').classList.toggle('open', this.craftOpen);
    $('buildPanel').classList.remove('open');
    this.audio.sfx('click');
    if (this.craftOpen) this.renderCraftPanel();
  }

  toggleBuild() {
    this.buildMode = !this.buildMode;
    this.craftOpen = false;
    $('buildPanel').classList.toggle('open', this.buildMode);
    $('craftPanel').classList.remove('open');
    this.audio.sfx('click');
    if (this.buildMode) this.renderBuildPanel();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      $('pauseScreen').classList.add('open');
    } else if (this.state === 'paused') {
      this.state = 'playing';
      $('pauseScreen').classList.remove('open');
    }
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    $('muteBtn').textContent = muted ? '🔇 Muted' : '🔊 Sound';
  }

  renderCraftPanel() {
    const nearFire = !!this.world.nearestFire(this.player.x, this.player.y, 200);
    const el = $('craftList');
    el.innerHTML = '';
    for (const [id, r] of Object.entries(RECIPES)) {
      const blocked = craftBlocked(id, this.player, nearFire);
      const row = document.createElement('div');
      row.className = 'recipe' + (blocked ? ' blocked' : '');
      row.innerHTML = `<span class="ricon">${r.icon}</span><span class="rname">${r.name}</span><span class="rcost">${Object.entries(r.cost).map(([i, n]) => `${n} ${ITEMS[i].name}`).join(' + ')}</span><span class="rdesc">${r.desc}${r.needsFire ? ' (at campfire)' : ''}${r.needsLevel ? ` (lvl ${r.needsLevel})` : ''}</span>`;
      if (!blocked) {
        row.addEventListener('click', () => {
          const res = craft(id, this.player, nearFire);
          if (res.ok) {
            this.audio.sfx('craft');
            this.toast(`Crafted ${r.name}.`, 'good');
            this.quests.check(this);
            this.renderCraftPanel();
            this.updateHud();
          }
        });
      } else {
        row.title = blocked;
      }
      el.appendChild(row);
    }
  }

  renderBuildPanel() {
    const el = $('buildList');
    el.innerHTML = '';
    for (const [id, b] of Object.entries(BUILDINGS)) {
      const blocked = b.needsLevel && this.player.level < b.needsLevel
        ? `Needs level ${b.needsLevel}.`
        : !this.player.has(b.cost) ? 'Not enough resources.' : null;
      const row = document.createElement('div');
      row.className = 'recipe' + (blocked ? ' blocked' : '') + (this.buildSelected === id ? ' selected' : '');
      row.innerHTML = `<span class="ricon">${b.icon}</span><span class="rname">${b.name}</span><span class="rcost">${Object.entries(b.cost).map(([i, n]) => `${n} ${ITEMS[i].name}`).join(' + ')}</span><span class="rdesc">${b.desc}</span>`;
      if (!blocked) {
        row.addEventListener('click', () => {
          this.buildSelected = id;
          this.renderBuildPanel();
          this.audio.sfx('click');
        });
      } else {
        row.title = blocked;
      }
      el.appendChild(row);
    }
  }

  // ---- HUD ----
  buildHud() {
    const hotbar = $('hotbar');
    hotbar.innerHTML = '';
    this.player.hotbar.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.id = `slot${i}`;
      slot.innerHTML = `<span class="key">${i + 1}</span><span class="glyph">${ITEMS[id].glyph}</span><span class="count"></span><span class="sname">${ITEMS[id].name}</span>`;
      slot.addEventListener('click', () => {
        this.player.selected = i;
        this.useHotbar();
      });
      hotbar.appendChild(slot);
    });
    const help = $('helpList');
    if (help) {
      help.innerHTML = CONTROLS.map(([k, v]) => `<div><b>${k}</b> — ${v}</div>`).join('');
    }
  }

  updateHud() {
    const p = this.player;
    const setBar = (id, frac) => {
      const el = $(id);
      if (el) el.style.width = `${clamp(frac * 100, 0, 100)}%`;
    };
    setBar('hpBar', p.health / 100);
    setBar('hungerBar', p.hunger / 100);
    setBar('warmthBar', p.warmth / 100);
    setBar('stamBar', p.stamina / 100);
    $('hpText').textContent = `${Math.ceil(p.health)} / 100`;
    $('hungerText').textContent = `${Math.ceil(p.hunger)} / 100`;
    $('warmthText').textContent = `${Math.ceil(p.warmth)} / 100`;
    $('levelText').textContent = `Level ${p.level} · ${p.xp} / ${levelProgress(p).need} XP`;
    setBar('xpBar', levelProgress(p).pct);
    $('dayText').textContent = `Day ${this.day} / ${WIN_DAY}`;
    $('weatherText').textContent = WEATHER[this.world.weather].name;
    const biome = this.currentBiome();
    $('biomeText').textContent = BIOMES[biome].name;
    // Clock: sun/moon dial.
    this.drawClock();
    // Hotbar counts.
    p.hotbar.forEach((id, i) => {
      const slot = $(`slot${i}`);
      if (!slot) return;
      slot.classList.toggle('selected', p.selected === i);
      const c = slot.querySelector('.count');
      const n = p.count(id);
      c.textContent = n > 0 ? n : '';
      slot.classList.toggle('empty', n <= 0 && id !== 'axe' && id !== 'spear');
    });
    // Quests.
    const ql = $('questList');
    const cur = this.quests.current;
    if (cur) {
      const [have, need] = this.quests.progressOf(cur, this);
      const next = this.quests.quests[this.quests.index + 1];
      ql.innerHTML = `<div class="qcur">⚔️ ${cur.title} <b>${have}/${need}</b></div><div class="qdesc">${cur.desc}</div>` +
        (next ? `<div class="qnext">Next: ${next.title}</div>` : '') +
        `<div class="qdone">✓ ${this.quests.completed} / ${this.quests.quests.length} quests done</div>`;
    } else {
      ql.innerHTML = `<div class="qcur">🏆 All quests complete!</div><div class="qdesc">Survive to dawn of day ${WIN_DAY}.</div>`;
    }
    // Prompt: what E / click would do right now.
    const res = this.world.nearestResource(p.x, p.y, 90);
    const prompt = $('prompt');
    if (this.buildMode) {
      prompt.textContent = `Placing ${BUILDINGS[this.buildSelected].name} — click a tile, B to close`;
      prompt.classList.add('show');
    } else if (res) {
      prompt.textContent = `Hold E / click — ${RESOURCES_NAME(res.kind)} (${Math.ceil(res.hp)} hits left)`;
      prompt.classList.add('show');
    } else {
      prompt.classList.remove('show');
    }
    // Minimap.
    this.drawMinimap();
    // Low-stat warnings.
    $('warnBanner').classList.toggle('show', p.hunger < 25 || p.warmth < 25 || p.health < 30);
    $('warnBanner').textContent = p.health < 30 ? '⚠️ Low health — eat or bandage!' : p.hunger < 25 ? '⚠️ Starving — eat something!' : '⚠️ Freezing — find fire!';
  }

  drawClock() {
    const c = $('clockCanvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 26, 0, Math.PI * 2);
    ctx.fill();
    // Sky colour inside the dial follows the phase of the day.
    const t = this.timeOfDay;
    ctx.fillStyle = t < 0.05 ? '#ff9a5c' : t < 0.45 ? '#7ec8e8' : t < 0.55 ? '#ff7a4a' : t < 0.95 ? '#1a2440' : '#ff9a5c';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 26, 0, Math.PI * 2);
    ctx.stroke();
    // Sun / moon position on the dial.
    const a = this.timeOfDay * Math.PI * 2 - Math.PI / 2;
    const x = w / 2 + Math.cos(a) * 14;
    const y = h / 2 + Math.sin(a) * 14;
    const night = this.isNight();
    ctx.fillStyle = night ? '#dfe6ff' : '#ffd34d';
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    if (night) {
      ctx.fillStyle = 'rgba(6,10,30,0.8)';
      ctx.beginPath();
      ctx.arc(x + 2.5, y - 1, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(night ? 'NIGHT' : 'DAY', w / 2, h - 4);
  }

  drawMinimap() {
    const c = $('minimap');
    if (!c) return;
    const ctx = c.getContext('2d');
    const s = c.width / WORLD_PX;
    const world = this.world;
    const BIOME_COL = ['#5d8a4a', '#8a5a3a', '#7d9bb5', '#3f6d8a'];
    for (let ty = 0; ty < WORLD_H; ty++) {
      for (let tx = 0; tx < WORLD_W; tx++) {
        ctx.fillStyle = BIOME_COL[world.biomeMap[ty * WORLD_W + tx]];
        ctx.fillRect(tx * TILE * s, ty * TILE * s, TILE * s + 0.6, TILE * s + 0.6);
      }
    }
    // Fires.
    ctx.fillStyle = '#ff8c42';
    for (const st of world.structures) {
      if (st.kind === 'campfire' || st.kind === 'torchPost') ctx.fillRect(st.x * s - 2, st.y * s - 2, 4, 4);
    }
    // Enemies as red dots.
    ctx.fillStyle = '#ff5a4a';
    for (const e of this.enemies) {
      if (!e.dead) ctx.fillRect(e.x * s - 1, e.y * s - 1, 3, 3);
    }
    // Player as a white dot with a ring.
    const p = this.player;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x * s, p.y * s, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  toast(text, kind) {
    const box = $('toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast ${kind || 'info'}`;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 5000);
  }

  // ---- states ----
  startGame() {
    this.audio.init();
    this.audio.setMood('day');
    this.state = 'playing';
    $('titleScreen').classList.remove('open');
    $('overScreen').classList.remove('open');
    $('winScreen').classList.remove('open');
    $('hud').classList.add('show');
    this.toast('Welcome to Embervale. Gather wood before dark.', 'info');
  }

  gameOver() {
    this.state = 'over';
    this.audio.sfx('death');
    this.audio.setMood('title');
    $('overStats').textContent = `You survived ${this.day} day${this.day === 1 ? '' : 's'} · Level ${this.player.level} · ${this.player.kills} creatures defeated · ${this.quests.completed} quests done`;
    $('overScreen').classList.add('open');
  }

  winGame() {
    this.state = 'win';
    this.audio.sfx('levelup');
    $('winStats').textContent = `Five dawns in Embervale · Level ${this.player.level} · ${this.player.kills} creatures defeated · ${this.quests.completed} / ${this.quests.quests.length} quests done`;
    $('winScreen').classList.add('open');
  }

  bindButtons() {
    $('startBtn').addEventListener('click', () => this.startGame());
    $('howBtn').addEventListener('click', () => {
      $('howPanel').classList.toggle('open');
    });
    $('resumeBtn').addEventListener('click', () => this.togglePause());
    $('restartBtn').addEventListener('click', () => window.location.reload());
    $('againBtn').addEventListener('click', () => window.location.reload());
    $('winAgainBtn').addEventListener('click', () => window.location.reload());
    $('muteBtn').addEventListener('click', () => this.toggleMute());
    $('craftClose').addEventListener('click', () => this.toggleCraft());
    $('buildClose').addEventListener('click', () => this.toggleBuild());
    $('craftBtn').addEventListener('click', () => this.toggleCraft());
    $('buildBtn').addEventListener('click', () => this.toggleBuild());
    // Hotbar use on click is bound per slot in buildHud.
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && this.state === 'title') this.startGame();
    });
  }
}

function RESOURCES_NAME(kind) {
  return { oak: 'Vale Oak', pine: 'Frost Pine', ashTree: 'Ashwood', rock: 'Boulder', bush: 'Berry Bush', herbs: 'Moonherb Patch', glowcap: 'Glowcap Cluster' }[kind] || kind;
}

// Boot: wire the canvas, honour ?shot= for staged screenshots, and go.
const canvas = $('game');
const game = new Game(canvas);
window.__game = game;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  game.state = 'playing';
  $('titleScreen').classList.remove('open');
  $('hud').classList.add('show');
  const note = stageShot(game, shot);
  if (note) document.title = `Embervale — ${note}`;
  game.renderer.updateCamera(game, 1);
  game.updateHud();
  if (params.get('still') === '1') {
    game.frozen = true;
    game.audio.setMood('title');
  }
}
game.start();
