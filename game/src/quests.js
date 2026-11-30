// Embervale — quests.js
// One job: the mission chain and levelling — what the player is asked to
// do, how progress is counted, and what completing a quest pays.

import { QUESTS, xpForLevel } from './config.js';

export class QuestLog {
  constructor() {
    this.quests = QUESTS.map((q) => ({ ...q, done: false, progress: 0 }));
    this.index = 0; // current quest
    this.completed = 0;
  }

  get current() {
    return this.quests[this.index] || null;
  }

  // Progress snapshot for the HUD: [doneCount, totalCount].
  progressOf(q, game) {
    const p = game.player;
    const g = q.goal;
    if (g.item) return [Math.min(p.count(g.item) + (q._banked || 0), g.count), g.count];
    if (g.craft) return [p.crafted[g.craft] ? 1 : 0, 1];
    if (g.build) return [p.built[g.build] ? 1 : 0, 1];
    if (g.cook) return [Math.min(p.cooked, g.cook), g.cook];
    if (g.kills) return [Math.min(p.kills, g.kills), g.kills];
    if (g.biome) return [p.visitedBiomes.has(g.biome) ? 1 : 0, 1];
    if (g.day) return [Math.min(game.day, g.day), g.day];
    return [0, 1];
  }

  // Returns the quests completed by this event (usually 0 or 1).
  check(game) {
    const finished = [];
    while (this.index < this.quests.length) {
      const q = this.quests[this.index];
      const [have, need] = this.progressOf(q, game);
      if (have < need) break;
      q.done = true;
      q.progress = need;
      finished.push(q);
      this.completed++;
      game.player.gainXp(q.xp);
      this.index++;
    }
    return finished;
  }

  // Bank gathered counts so a quest can be completed even after the
  // player spends the items (e.g. wood used to build a campfire).
  bankItems(player) {
    for (const q of this.quests) {
      if (q.done || !q.goal.item) continue;
      q._banked = Math.max(q._banked || 0, player.count(q.goal.item));
    }
  }
}

export function levelProgress(player) {
  const need = xpForLevel(player.level);
  return { xp: player.xp, need, pct: Math.min(1, player.xp / need) };
}
