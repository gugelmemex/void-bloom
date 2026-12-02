// VOID BLOOM's simulation: one ship, pooled bolts, foes, particles, cores and floating texts,
// advanced in fixed steps and owing nothing to the renderer or the clock. The step returns a
// bitmask of events so the shell can play sounds without the world knowing sound exists.
//
// The siege runs in waves. Each wave asks for a number of kills; foes stream in from the
// arena's edge until the wave's budget is spent, and every fourth wave is led by a warden.
// Kills chained inside the combo window raise the score multiplier; cores dropped by broken
// foes raise the gun, grant a shield, or detonate as a nova.

import { COMBO, CORE, EXTRA_LIFE_AT, FIELD, FOE, GUN, LIVES, PLAYER, POOLS, WAVE } from './config.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_KILL = 4;
export const EVENT_SHOOT = 8;
export const EVENT_CORE = 16;
export const EVENT_WAVE = 32;
export const EVENT_BIGBOOM = 64;
export const EVENT_LIFE = 128;
export const EVENT_FOEHIT = 256;

export const KIND_SHARD = 'shard';
export const KIND_WEAVER = 'weaver';
export const KIND_BULWARK = 'bulwark';
export const KIND_WARDEN = 'warden';

export const CORE_WEAPON = 'weapon';
export const CORE_SHIELD = 'shield';
export const CORE_NOVA = 'nova';

const TAU = Math.PI * 2;

function makePool(size, make) {
  const pool = [];
  for (let i = 0; i < size; i += 1) pool.push(make());
  return pool;
}

function take(pool) {
  for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
  return null;
}

export function createWorld(random) {
  const state = {
    time: 0,
    score: 0,
    lives: LIVES,
    wave: 0,
    phase: 'intermission',
    phaseT: 1.2,
    waveKills: 0,
    waveTarget: 0,
    waveSpawned: 0,
    waveBudget: 0,
    spawnT: 0,
    nextLifeAt: EXTRA_LIFE_AT,
    combo: { chain: 0, timer: 0, mult: 1 },
    player: {
      x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0, angle: -Math.PI / 2,
      alive: true, invulnT: 0, respawnT: 0, shieldT: 0, tier: 1, fireT: 0,
    },
    banner: { text: '', sub: '', t: 0 },
    shake: 0,
    flashT: 0,
    over: false,
    bullets: makePool(POOLS.bullets, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, pierce: 0 })),
    foes: makePool(POOLS.foes, () => ({
      active: false, kind: KIND_SHARD, x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1, radius: 15,
      angle: 0, spin: 0, t: 0, phase: 0, flashT: 0, spawnT: 0, spawnShardT: 0,
    })),
    particles: makePool(POOLS.particles, () => ({
      active: false, kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, colour: '#fff', drag: 0,
    })),
    cores: makePool(POOLS.cores, () => ({ active: false, kind: CORE_WEAPON, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0 })),
    texts: makePool(POOLS.texts, () => ({ active: false, x: 0, y: 0, life: 0, maxLife: 1, text: '', colour: '#fff', size: 20 })),
  };

  // ---- particles & texts -------------------------------------------------

  function burst(x, y, colour, count, speed, size, kind = 'spark', life = 0.6) {
    for (let i = 0; i < count; i += 1) {
      const p = take(state.particles);
      if (p === null) return;
      const a = random.next() * TAU;
      const v = speed * (0.25 + random.next() * 0.95);
      p.active = true;
      p.kind = kind;
      p.x = x; p.y = y;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
      p.maxLife = life * (0.6 + random.next() * 0.7);
      p.life = p.maxLife;
      p.size = size * (0.6 + random.next() * 0.9);
      p.colour = colour;
      p.drag = 2.6;
    }
  }

  function ring(x, y, colour) {
    const p = take(state.particles);
    if (p === null) return;
    p.active = true;
    p.kind = 'ring';
    p.x = x; p.y = y;
    p.vx = 0; p.vy = 0;
    p.maxLife = 0.45;
    p.life = p.maxLife;
    p.size = 10;
    p.colour = colour;
    p.drag = 0;
  }

  function floatText(x, y, text, colour, size = 20) {
    const t = take(state.texts);
    if (t === null) return;
    t.active = true;
    t.x = x; t.y = y;
    t.maxLife = 1.1;
    t.life = t.maxLife;
    t.text = text;
    t.colour = colour;
    t.size = size;
  }

  // ---- foes ---------------------------------------------------------------

  function spawnFoe(kind, x, y) {
    const foe = take(state.foes);
    if (foe === null) return null;
    const spec = FOE[kind];
    const wardenIndex = Math.max(1, Math.round(state.wave / WAVE.wardenEvery));
    foe.active = true;
    foe.kind = kind;
    foe.x = x; foe.y = y;
    foe.vx = 0; foe.vy = 0;
    foe.maxHp = kind === KIND_WARDEN
      ? spec.hp + (wardenIndex - 1) * 30
      : kind === KIND_BULWARK ? spec.hp + Math.floor(state.wave / 3) : spec.hp;
    foe.hp = foe.maxHp;
    foe.radius = spec.radius;
    foe.angle = random.next() * TAU;
    foe.spin = random.range(-1.4, 1.4);
    foe.t = 0;
    foe.phase = random.next() * TAU;
    foe.flashT = 0;
    foe.spawnT = 0.55;
    foe.spawnShardT = 2.2;
    return foe;
  }

  function edgePoint() {
    const side = random.int(0, 3);
    if (side === 0) return { x: random.range(30, FIELD.width - 30), y: -30 };
    if (side === 1) return { x: random.range(30, FIELD.width - 30), y: FIELD.height + 30 };
    if (side === 2) return { x: -30, y: random.range(30, FIELD.height - 30) };
    return { x: FIELD.width + 30, y: random.range(30, FIELD.height - 30) };
  }

  function pickKind() {
    const w = state.wave;
    const roll = random.next();
    if (w >= 3 && roll < 0.10 + w * 0.008) return KIND_BULWARK;
    if (w >= 2 && roll < 0.42) return KIND_WEAVER;
    return KIND_SHARD;
  }

  function startWave() {
    state.wave += 1;
    state.phase = 'siege';
    state.waveKills = 0;
    state.waveSpawned = 0;
    state.waveTarget = WAVE.baseKills + WAVE.killsPerWave * state.wave;
    state.waveBudget = state.waveTarget + 6;
    state.spawnT = 0.4;
    const wardenWave = state.wave % WAVE.wardenEvery === 0;
    if (wardenWave) {
      const at = edgePoint();
      spawnFoe(KIND_WARDEN, at.x, at.y);
      state.waveSpawned += 1;
    }
    state.banner = {
      text: `WAVE ${state.wave}`,
      sub: wardenWave ? 'THE WARDEN APPROACHES' : random.pick(['THE VOID STIRS', 'HOLD THE BLOOM', 'THEY COME IN DRIFTS', 'STAY LIT', 'NO MERCY FOR HUSKS']),
      t: 2.4,
    };
  }

  function dropCore(x, y, forcedKind) {
    const core = take(state.cores);
    if (core === null) return;
    core.active = true;
    core.kind = forcedKind ?? (random.next() < 0.45 ? CORE_WEAPON : random.next() < 0.55 ? CORE_SHIELD : CORE_NOVA);
    core.x = x; core.y = y;
    core.vx = random.range(-30, 30);
    core.vy = random.range(-16, 30);
    core.t = 0;
    core.life = CORE.life;
  }

  function killFoe(foe, events) {
    foe.active = false;
    const spec = FOE[foe.kind];
    state.combo.chain += 1;
    state.combo.timer = COMBO.window;
    state.combo.mult = Math.min(COMBO.maxMultiplier, 1 + Math.floor(state.combo.chain / COMBO.rung));
    const gained = spec.points * state.combo.mult;
    state.score += gained;
    if (state.phase === 'siege') state.waveKills += 1;
    const big = foe.kind === KIND_BULWARK || foe.kind === KIND_WARDEN;
    burst(foe.x, foe.y, spec.colour, foe.kind === KIND_WARDEN ? 90 : foe.kind === KIND_BULWARK ? 34 : 16, foe.kind === KIND_WARDEN ? 460 : 320, foe.kind === KIND_SHARD ? 3 : 4, 'spark', 0.7);
    burst(foe.x, foe.y, '#ffffff', 5, 200, 2.4, 'glow', 0.35);
    if (foe.kind === KIND_WARDEN) {
      ring(foe.x, foe.y, spec.colour);
      state.shake = Math.max(state.shake, 16);
      state.flashT = 0.35;
      dropCore(foe.x - 26, foe.y, CORE_WEAPON);
      dropCore(foe.x + 26, foe.y, CORE_SHIELD);
      dropCore(foe.x, foe.y + 24, CORE_NOVA);
      floatText(foe.x, foe.y - 40, `WARDEN DOWN +${gained}`, '#ffe45e', 30);
      events |= EVENT_BIGBOOM;
    } else {
      if (foe.kind === KIND_BULWARK) {
        for (let i = 0; i < 2; i += 1) {
          const child = spawnFoe(KIND_SHARD, foe.x + random.range(-18, 18), foe.y + random.range(-18, 18));
          if (child !== null) child.spawnT = 0.15;
        }
        state.shake = Math.max(state.shake, 6);
      }
      if (state.combo.mult >= 3 || big) floatText(foe.x, foe.y - 12, `+${gained}`, state.combo.mult >= 3 ? '#ffe45e' : '#cfe9ff', big ? 24 : 19);
      if (random.chance(CORE.dropChance)) dropCore(foe.x, foe.y);
      events |= EVENT_KILL;
    }
    if (state.score >= state.nextLifeAt) {
      state.lives += 1;
      state.nextLifeAt *= 2;
      floatText(state.player.x, state.player.y - 34, 'EXTRA LIFE', '#7dff9a', 26);
      events |= EVENT_LIFE;
    }
    return events;
  }

  function nova(x, y, events) {
    state.flashT = 0.4;
    state.shake = Math.max(state.shake, 13);
    ring(x, y, '#a5fff2');
    ring(x, y, '#ffe45e');
    const victims = state.foes.filter((f) => f.active && f.kind !== KIND_WARDEN);
    for (const foe of victims) events = killFoe(foe, events);
    for (const foe of state.foes) {
      if (foe.active && foe.kind === KIND_WARDEN) {
        foe.hp -= 25;
        foe.flashT = 0.12;
        if (foe.hp <= 0) events = killFoe(foe, events);
      }
    }
    return events | EVENT_BIGBOOM;
  }

  // ---- player ---------------------------------------------------------------

  function hurtPlayer(events) {
    const player = state.player;
    state.lives -= 1;
    state.combo.chain = 0;
    state.combo.mult = 1;
    state.combo.timer = 0;
    player.tier = Math.max(1, player.tier - 1);
    burst(player.x, player.y, '#57f7ff', 42, 380, 4, 'spark', 0.8);
    ring(player.x, player.y, '#57f7ff');
    state.shake = Math.max(state.shake, 14);
    events |= EVENT_HIT;
    if (state.lives <= 0) {
      player.alive = false;
      state.over = true;
      events |= EVENT_OVER;
    } else {
      player.x = FIELD.width / 2;
      player.y = FIELD.height / 2;
      player.vx = 0; player.vy = 0;
      player.invulnT = PLAYER.invulnerable;
      player.respawnT = PLAYER.respawnDelay;
    }
    return events;
  }

  function fireBolts(events) {
    const player = state.player;
    const patterns = {
      1: [{ a: 0, o: 0 }],
      2: [{ a: 0, o: -8 }, { a: 0, o: 8 }],
      3: [{ a: -0.11, o: 0 }, { a: 0, o: 0 }, { a: 0.11, o: 0 }],
      4: [{ a: -0.15, o: 0 }, { a: -0.05, o: 0 }, { a: 0.05, o: 0 }, { a: 0.15, o: 0 }],
    };
    const px = -Math.sin(player.angle);
    const py = Math.cos(player.angle);
    for (const bolt of patterns[player.tier]) {
      const b = take(state.bullets);
      if (b === null) break;
      const a = player.angle + bolt.a;
      b.active = true;
      b.x = player.x + Math.cos(player.angle) * 18 + px * bolt.o;
      b.y = player.y + Math.sin(player.angle) * 18 + py * bolt.o;
      b.vx = Math.cos(a) * GUN.bulletSpeed;
      b.vy = Math.sin(a) * GUN.bulletSpeed;
      b.life = GUN.bulletLife;
      b.pierce = player.tier >= 4 ? 1 : 0;
    }
    burst(player.x + Math.cos(player.angle) * 22, player.y + Math.sin(player.angle) * 22, '#a5fff2', 2, 90, 2, 'glow', 0.16);
    return events | EVENT_SHOOT;
  }

  // ---- the step ---------------------------------------------------------------

  function step(dt, control, ambient = false) {
    let events = 0;
    state.time += dt;
    const player = state.player;
    if (state.banner.t > 0) state.banner.t -= dt;
    if (state.flashT > 0) state.flashT -= dt * 1.6;
    state.shake = Math.max(0, state.shake - dt * 34);

    // Combo clock.
    if (state.combo.timer > 0) {
      state.combo.timer -= dt;
      if (state.combo.timer <= 0) {
        state.combo.chain = 0;
        state.combo.mult = 1;
      }
    }

    // Waves.
    if (!ambient && !state.over) {
      if (state.phase === 'intermission') {
        state.phaseT -= dt;
        if (state.phaseT <= 0) {
          startWave();
          events |= EVENT_WAVE;
        }
      } else if (state.waveKills >= state.waveTarget) {
        state.phase = 'intermission';
        state.phaseT = WAVE.intermission;
        floatText(FIELD.width / 2, 150, `WAVE ${state.wave} BROKEN`, '#7dff9a', 30);
      } else if (state.waveSpawned < state.waveBudget) {
        state.spawnT -= dt;
        const alive = state.foes.reduce((n, f) => n + (f.active ? 1 : 0), 0);
        const cap = Math.min(WAVE.aliveCap, WAVE.maxAlive + state.wave * WAVE.maxAlivePerWave);
        if (state.spawnT <= 0 && alive < cap) {
          const at = edgePoint();
          spawnFoe(pickKind(), at.x, at.y);
          state.waveSpawned += 1;
          state.spawnT = Math.max(0.36, 1.05 - state.wave * 0.055) * random.range(0.7, 1.25);
        }
      }
    }
    if (ambient) {
      // The title screen's drifting siege: a slow, harmless rain of husks and petals.
      if (random.chance(dt * 0.7)) {
        const at = edgePoint();
        const foe = spawnFoe(random.pick([KIND_SHARD, KIND_WEAVER, KIND_BULWARK]), at.x, at.y);
        if (foe !== null) foe.spawnT = 0;
      }
      if (random.chance(dt * 2.2)) {
        const p = take(state.particles);
        if (p !== null) {
          p.active = true;
          p.kind = 'petal';
          p.x = random.range(0, FIELD.width);
          p.y = -12;
          p.vx = random.range(-16, 16);
          p.vy = random.range(22, 52);
          p.maxLife = 16;
          p.life = p.maxLife;
          p.size = random.range(3, 6.5);
          p.colour = random.pick(['#ff8fb2', '#57f7ff', '#ffe45e', '#c792ff']);
          p.drag = 0;
        }
      }
    }

    // Player.
    if (player.respawnT > 0) player.respawnT -= dt;
    if (player.invulnT > 0) player.invulnT -= dt;
    if (player.shieldT > 0) player.shieldT -= dt;
    if (!ambient && player.alive && control !== null) {
      const len = Math.hypot(control.mx, control.my);
      const nx = len > 0 ? control.mx / len : 0;
      const ny = len > 0 ? control.my / len : 0;
      player.vx += (nx * PLAYER.accel - player.vx * PLAYER.drag) * dt;
      player.vy += (ny * PLAYER.accel - player.vy * PLAYER.drag) * dt;
      const speed = Math.hypot(player.vx, player.vy);
      const maxSpeed = PLAYER.speed * 1.12;
      if (speed > maxSpeed) {
        player.vx = (player.vx / speed) * maxSpeed;
        player.vy = (player.vy / speed) * maxSpeed;
      }
      player.x = Math.min(FIELD.width - PLAYER.radius, Math.max(PLAYER.radius, player.x + player.vx * dt));
      player.y = Math.min(FIELD.height - PLAYER.radius, Math.max(PLAYER.radius, player.y + player.vy * dt));
      player.angle = Math.atan2(control.aimY - player.y, control.aimX - player.x);
      player.fireT -= dt;
      if (control.fire && player.respawnT <= 0) {
        while (player.fireT <= 0) {
          events = fireBolts(events);
          player.fireT += 1 / GUN.rate;
        }
      } else if (player.fireT < 0) player.fireT = 0;
    }

    // Foes.
    const speedScale = Math.min(1.6, 1 + state.wave * 0.045);
    for (const foe of state.foes) {
      if (!foe.active) continue;
      foe.t += dt;
      if (foe.flashT > 0) foe.flashT -= dt;
      if (foe.spawnT > 0) {
        foe.spawnT -= dt;
        continue;
      }
      const spec = FOE[foe.kind];
      const dx = player.x - foe.x;
      const dy = player.y - foe.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / dist;
      const uy = dy / dist;
      let vx = ux * spec.speed * speedScale;
      let vy = uy * spec.speed * speedScale;
      if (foe.kind === KIND_WEAVER) {
        const s = Math.sin(foe.t * 5.1 + foe.phase) * 150;
        vx += -uy * s;
        vy += ux * s;
      } else if (foe.kind === KIND_SHARD) {
        const s = Math.sin(foe.t * 3.1 + foe.phase) * 22;
        vx += -uy * s;
        vy += ux * s;
      }
      foe.vx = vx;
      foe.vy = vy;
      foe.x += vx * dt;
      foe.y += vy * dt;
      foe.angle += foe.spin * dt;
      if (foe.kind === KIND_WARDEN) {
        foe.spawnShardT -= dt;
        const shards = state.foes.reduce((n, f) => n + (f.active && f.kind === KIND_SHARD ? 1 : 0), 0);
        if (foe.spawnShardT <= 0 && shards < 6 && !ambient) {
          foe.spawnShardT = 2.3;
          const child = spawnFoe(KIND_SHARD, foe.x + random.range(-40, 40), foe.y + random.range(-40, 40));
          if (child !== null) child.spawnT = 0.3;
        }
      }
      // Contact.
      if (!ambient && player.alive && player.respawnT <= 0 && dist < foe.radius + PLAYER.radius - 2) {
        if (player.shieldT > 0) {
          events = killFoe(foe, events);
        } else if (player.invulnT <= 0) {
          foe.active = false;
          events = hurtPlayer(events);
        }
      }
    }
    // Gentle separation so foes do not stack into one blob.
    const actives = state.foes.filter((f) => f.active && f.spawnT <= 0);
    for (let i = 0; i < actives.length; i += 1) {
      for (let j = i + 1; j < actives.length; j += 1) {
        const a = actives[i];
        const b = actives[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const rr = a.radius + b.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < rr * rr) {
          const d = Math.sqrt(d2);
          const push = ((rr - d) / d) * 14 * dt;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }

    // Bullets.
    for (const b of state.bullets) {
      if (!b.active) continue;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) {
        b.active = false;
        continue;
      }
      if (ambient) continue;
      for (const foe of state.foes) {
        if (!foe.active || foe.spawnT > 0) continue;
        const dx = foe.x - b.x;
        const dy = foe.y - b.y;
        const rr = foe.radius + GUN.bulletRadius;
        if (dx * dx + dy * dy < rr * rr) {
          foe.hp -= 1;
          foe.flashT = 0.09;
          burst(b.x, b.y, FOE[foe.kind].colour, 3, 150, 2.2, 'glow', 0.25);
          events |= EVENT_FOEHIT;
          if (foe.hp <= 0) events = killFoe(foe, events);
          if (b.pierce > 0) b.pierce -= 1;
          else {
            b.active = false;
            break;
          }
        }
      }
    }

    // Cores.
    for (const core of state.cores) {
      if (!core.active) continue;
      core.t += dt;
      core.life -= dt;
      if (core.life <= 0) {
        core.active = false;
        continue;
      }
      if (!ambient && player.alive) {
        const dx = player.x - core.x;
        const dy = player.y - core.y;
        const dist = Math.hypot(dx, dy);
        if (dist < CORE.magnetRadius) {
          core.vx += (dx / Math.max(1, dist)) * CORE.magnetSpeed * dt * 4;
          core.vy += (dy / Math.max(1, dist)) * CORE.magnetSpeed * dt * 4;
        }
        if (dist < PLAYER.radius + CORE.radius + 5) {
          core.active = false;
          events |= EVENT_CORE;
          if (core.kind === CORE_WEAPON) {
            if (player.tier < GUN.maxTier) {
              player.tier += 1;
              floatText(player.x, player.y - 30, `GUN TIER ${player.tier}`, '#a5fff2', 24);
            } else {
              state.score += 250 * state.combo.mult;
              floatText(player.x, player.y - 30, `GUN MAX +${250 * state.combo.mult}`, '#a5fff2', 22);
            }
          } else if (core.kind === CORE_SHIELD) {
            player.shieldT = CORE.shieldSeconds;
            floatText(player.x, player.y - 30, 'SHIELD UP', '#6ee7ff', 24);
          } else {
            floatText(player.x, player.y - 30, 'NOVA!', '#ffe45e', 28);
            events = nova(player.x, player.y, events);
          }
          continue;
        }
      }
      core.vx *= 1 - 1.6 * dt;
      core.vy = core.vy * (1 - 1.6 * dt) + CORE.fallSpeed * dt;
      core.x += core.vx * dt;
      core.y += core.vy * dt;
    }

    // Particles & texts.
    for (const p of state.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.drag > 0) {
        const d = Math.max(0, 1 - p.drag * dt);
        p.vx *= d;
        p.vy *= d;
      }
      if (p.kind === 'ring') p.size += 620 * dt;
      if (p.kind === 'petal') {
        p.x += Math.sin(state.time * 1.4 + p.size * 7) * 12 * dt;
        if (p.y > FIELD.height + 16) p.active = false;
      }
    }
    for (const t of state.texts) {
      if (!t.active) continue;
      t.life -= dt;
      t.y -= 44 * dt;
      if (t.life <= 0) t.active = false;
    }

    return events;
  }

  function reset() {
    state.time = 0;
    state.score = 0;
    state.lives = LIVES;
    state.wave = 0;
    state.phase = 'intermission';
    state.phaseT = 1.4;
    state.waveKills = 0;
    state.waveTarget = 0;
    state.waveSpawned = 0;
    state.waveBudget = 0;
    state.spawnT = 0;
    state.nextLifeAt = EXTRA_LIFE_AT;
    state.combo.chain = 0;
    state.combo.timer = 0;
    state.combo.mult = 1;
    state.banner = { text: '', sub: '', t: 0 };
    state.shake = 0;
    state.flashT = 0;
    state.over = false;
    const player = state.player;
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = -Math.PI / 2;
    player.alive = true;
    player.invulnT = 0;
    player.respawnT = 0;
    player.shieldT = 0;
    player.tier = 1;
    player.fireT = 0;
    for (const list of [state.bullets, state.foes, state.particles, state.cores, state.texts]) {
      for (const item of list) item.active = false;
    }
  }

  return { state, reset, step };
}
