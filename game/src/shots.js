// The screenshot scenes behind ?shot=start|play|siege|end. Each one plays the real rules
// forward from a fresh world, steered by an autopilot, so the frame is what a real game
// looks like and the same seed always gives the same frame.
//
// The pilot kites away from nearby husks, keeps to open water, dives on cores when the way
// is clear, and aims with a little lead at the nearest foe. The end scene's pilot does none
// of that — it holds the centre and never fires, and the siege takes it, as it takes any
// keeper who stops moving.

import { FIELD, STEP } from './config.js';
import { EVENT_OVER, KIND_WARDEN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 27;
const SIEGE_LIMIT_SECONDS = 300;
const END_LIMIT_SECONDS = 600;

function nearestFoe(state) {
  const player = state.player;
  let best = null;
  let bestD2 = Infinity;
  for (const foe of state.foes) {
    if (!foe.active || foe.spawnT > 0) continue;
    const dx = foe.x - player.x;
    const dy = foe.y - player.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = foe;
    }
  }
  return best;
}

function autopilot(state) {
  const player = state.player;
  let mx = 0;
  let my = 0;
  // Flee everything close, weighted by closeness; wardens push hardest.
  for (const foe of state.foes) {
    if (!foe.active || foe.spawnT > 0) continue;
    const dx = player.x - foe.x;
    const dy = player.y - foe.y;
    const dist = Math.max(24, Math.hypot(dx, dy));
    const reach = foe.kind === KIND_WARDEN ? 300 : 215;
    if (dist < reach) {
      const w = ((reach - dist) / reach) * 2.4;
      mx += (dx / dist) * w;
      my += (dy / dist) * w;
    }
  }
  // Walls push back toward the middle.
  const margin = 130;
  if (player.x < margin) mx += (margin - player.x) / margin;
  if (player.x > FIELD.width - margin) mx -= (player.x - (FIELD.width - margin)) / margin;
  if (player.y < margin) my += (margin - player.y) / margin;
  if (player.y > FIELD.height - margin) my -= (player.y - (FIELD.height - margin)) / margin;
  // A core is worth a detour when nothing is breathing down the ship's neck.
  let core = null;
  let coreD2 = Infinity;
  for (const c of state.cores) {
    if (!c.active) continue;
    const dx = c.x - player.x;
    const dy = c.y - player.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < coreD2) {
      coreD2 = d2;
      core = c;
    }
  }
  const foe = nearestFoe(state);
  const foeDist = foe === null ? Infinity : Math.hypot(foe.x - player.x, foe.y - player.y);
  if (core !== null && coreD2 < 320 * 320 && foeDist > 170) {
    mx += (core.x - player.x) / Math.max(1, Math.sqrt(coreD2));
    my += (core.y - player.y) / Math.max(1, Math.sqrt(coreD2));
  } else if (foe !== null && foeDist > 330) {
    // Keep a firing distance: drift toward the prey when it is far and nothing is close.
    mx += ((foe.x - player.x) / foeDist) * 0.4;
    my += ((foe.y - player.y) / foeDist) * 0.4;
  }
  // Aim with lead at the nearest foe; fire whenever one is in range.
  let aimX = player.x + Math.cos(player.angle) * 100;
  let aimY = player.y + Math.sin(player.angle) * 100;
  let fire = false;
  if (foe !== null) {
    const lead = Math.min(0.45, foeDist / 780);
    aimX = foe.x + foe.vx * lead;
    aimY = foe.y + foe.vy * lead;
    fire = foeDist < 760;
  }
  return { mx, my, aimX, aimY, fire };
}

function passivePilot(state) {
  const player = state.player;
  return {
    mx: Math.sign(FIELD.width / 2 - player.x) * 0.2,
    my: Math.sign(FIELD.height / 2 - player.y) * 0.2,
    aimX: player.x,
    aimY: 0,
    fire: false,
  };
}

/**
 * Set `world` to the named scene (start, play, siege or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'siege' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, null, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'end') {
    // The end scene's keeper plays in earnest until the run has something on the board —
    // a wave or two, a real score — and only then stops firing and holds the centre,
    // so the game-over screen it lands on is one a player would recognise as their own.
    let faded = false;
    for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
      const s = world.state;
      if (!faded && s.wave >= 2 && s.score >= 1000) faded = true;
      const control = faded ? passivePilot(s) : autopilot(s);
      if (world.step(STEP, control, false) & EVENT_OVER) break;
    }
    return { screen: SCREEN_OVER, best: world.state.score };
  }
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      if (world.step(STEP, autopilot(world.state), false) & EVENT_OVER) break;
    }
    // Do not freeze on a lull, or in a corner: play on until the fight is busy, the ship
    // is in the middle of the arena where a screenshot reads well, and no nova flash is
    // washing the frame white.
    for (let i = 0; i < 12 / STEP && !world.state.over; i += 1) {
      const s = world.state;
      const foes = s.foes.reduce((n, f) => n + (f.active ? 1 : 0), 0);
      const bolts = s.bullets.reduce((n, b) => n + (b.active ? 1 : 0), 0);
      const central = s.player.x > 320 && s.player.x < 960 && s.player.y > 190 && s.player.y < 550;
      if (foes >= 4 && bolts >= 3 && central && s.flashT <= 0.05) break;
      if (world.step(STEP, autopilot(s), false) & EVENT_OVER) break;
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  // siege: play on until a warden fight is properly joined — the boss alive and already
  // scarred, an escort around it, the ship in open water, and no nova flash washing the
  // frame white. If the pilot breaks a warden before such a moment comes, play on to the
  // next warden wave and try again there.
  let wardenWindowEnd = -1;
  let wardenWasPresent = false;
  const steps = SIEGE_LIMIT_SECONDS / STEP;
  for (let i = 0; i < steps; i += 1) {
    if (world.step(STEP, autopilot(world.state), false) & EVENT_OVER) break;
    const s = world.state;
    const warden = s.foes.find((f) => f.active && f.kind === KIND_WARDEN && f.spawnT <= 0);
    if (warden === undefined) {
      wardenWasPresent = false;
      continue;
    }
    if (!wardenWasPresent) wardenWindowEnd = s.time + 22;
    wardenWasPresent = true;
    const foes = s.foes.reduce((n, f) => n + (f.active ? 1 : 0), 0);
    const joined = warden.hp <= warden.maxHp * 0.9 && foes >= 5 && s.flashT <= 0.05;
    const central = s.player.x > 200 && s.player.x < 1080 && s.player.y > 140 && s.player.y < 620;
    if ((joined && central) || s.time > wardenWindowEnd) break;
  }
  return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
