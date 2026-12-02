// VOID BLOOM's renderer: one canvas, a fixed 1280x720 field letterboxed into the window.
// The backdrop (nebula washes and two star layers) is painted once into an offscreen canvas;
// each frame then draws cores, foes, bolts, the ship, particles and texts, the HUD, and
// whichever screen overlay is up. Glow is shadowBlur on the few shapes that earn it.

import { COMBO, FIELD, FONT, PALETTE, PLAYER } from './config.js';
import { CORE_NOVA, CORE_SHIELD, CORE_WEAPON, KIND_BULWARK, KIND_SHARD, KIND_WARDEN, KIND_WEAVER } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;

/** Deterministic starfield: a tiny LCG so the sky is the same in every render. */
function makeStars(count, seed) {
  let s = seed >>> 0;
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const x = (s / 4294967296) * FIELD.width;
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const y = (s / 4294967296) * FIELD.height;
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    stars.push({ x, y, r: 0.6 + (s / 4294967296) * 1.5, tw: (s % 628) / 100 });
  }
  return stars;
}

function paintBackdrop() {
  const off = document.createElement('canvas');
  off.width = FIELD.width;
  off.height = FIELD.height;
  const g = off.getContext('2d');
  g.fillStyle = PALETTE.backdrop;
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  const washes = [
    { x: 240, y: 130, r: 430, c: PALETTE.nebulaA },
    { x: 1060, y: 560, r: 470, c: PALETTE.nebulaB },
    { x: 1020, y: 110, r: 330, c: PALETTE.nebulaC },
    { x: 420, y: 640, r: 360, c: PALETTE.nebulaB },
    { x: 660, y: 330, r: 300, c: PALETTE.nebulaA },
  ];
  for (const w of washes) {
    const grad = g.createRadialGradient(w.x, w.y, 0, w.x, w.y, w.r);
    grad.addColorStop(0, w.c);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.55;
    g.fillStyle = grad;
    g.fillRect(w.x - w.r, w.y - w.r, w.r * 2, w.r * 2);
  }
  g.globalAlpha = 1;
  // A faint grid, the arena's floor.
  g.strokeStyle = 'rgba(110, 140, 255, 0.055)';
  g.lineWidth = 1;
  for (let x = 80; x < FIELD.width; x += 80) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, FIELD.height);
    g.stroke();
  }
  for (let y = 80; y < FIELD.height; y += 80) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(FIELD.width, y);
    g.stroke();
  }
  // Vignette.
  const vig = g.createRadialGradient(640, 360, 320, 640, 360, 860);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vig;
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  return off;
}

function polygon(g, x, y, radius, sides, angle) {
  g.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const a = angle + (i / sides) * TAU;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const backdrop = paintBackdrop();
  const starsFar = makeStars(90, 1234567);
  const starsNear = makeStars(46, 7654321);
  /** The ship's last few positions, newest last: a short comet trail drawn under it. */
  const trail = [];
  let view = { scale: 1, ox: 0, oy: 0, dpr: 1 };

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view = {
      scale,
      dpr,
      ox: (canvas.width - FIELD.width * scale) / 2,
      oy: (canvas.height - FIELD.height * scale) / 2,
    };
  }
  window.addEventListener('resize', resize);
  resize();

  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    return { x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale };
  }

  // ---- pieces ---------------------------------------------------------------

  function drawSky(state) {
    ctx.drawImage(backdrop, 0, 0);
    for (const layer of [{ stars: starsFar, speed: 3, alpha: 0.5 }, { stars: starsNear, speed: 7, alpha: 0.85 }]) {
      ctx.fillStyle = PALETTE.star;
      for (const star of layer.stars) {
        const y = (star.y + state.time * layer.speed) % FIELD.height;
        ctx.globalAlpha = layer.alpha * (0.65 + 0.35 * Math.sin(state.time * 1.7 + star.tw));
        ctx.beginPath();
        ctx.arc(star.x, y, star.r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawCore(core, time) {
    const pulse = 1 + Math.sin(time * 5 + core.x) * 0.12;
    const blink = core.life < 2.5 && Math.sin(time * 16) > 0.2;
    ctx.save();
    ctx.translate(core.x, core.y);
    ctx.scale(pulse, pulse);
    ctx.globalAlpha = blink ? 0.25 : 1;
    const colour = core.kind === CORE_WEAPON ? '#a5fff2' : core.kind === CORE_SHIELD ? PALETTE.shield : '#ffe45e';
    ctx.shadowColor = colour;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, core.radius ?? 11, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(core.kind === CORE_WEAPON ? 'W' : core.kind === CORE_SHIELD ? 'S' : 'N', 0, 1);
    ctx.restore();
  }

  function drawFoe(foe, time) {
    const spec = { shard: '#ff5470', weaver: '#ffb84d', bulwark: '#c792ff', warden: '#ff3860' }[foe.kind];
    ctx.save();
    ctx.translate(foe.x, foe.y);
    if (foe.spawnT > 0) {
      const p = 1 - foe.spawnT / 0.55;
      ctx.globalAlpha = p * 0.8;
      ctx.strokeStyle = spec;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, foe.radius + (1 - p) * 26, 0, TAU);
      ctx.stroke();
      ctx.scale(0.5 + p * 0.5, 0.5 + p * 0.5);
    }
    const flash = foe.flashT > 0;
    ctx.shadowColor = spec;
    ctx.shadowBlur = foe.kind === KIND_WARDEN ? 30 : 15;
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(8, 8, 22, 0.9)';
    ctx.strokeStyle = flash ? '#ffffff' : spec;
    ctx.lineWidth = foe.kind === KIND_WARDEN ? 4 : 2.6;
    const sides = foe.kind === KIND_SHARD ? 3 : foe.kind === KIND_WEAVER ? 4 : foe.kind === KIND_BULWARK ? 6 : 8;
    polygon(ctx, 0, 0, foe.radius, sides, foe.angle);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Inner detail: a counter-rotating heart that shrinks as the foe is worn down.
    const frac = Math.max(0.12, foe.hp / foe.maxHp);
    ctx.strokeStyle = flash ? '#fff' : spec;
    ctx.globalAlpha *= 0.9;
    ctx.lineWidth = 2;
    polygon(ctx, 0, 0, foe.radius * 0.55 * frac + 3, sides, -foe.angle * 1.4);
    ctx.stroke();
    ctx.fillStyle = spec;
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, TAU);
    ctx.fill();
    ctx.restore();
    // The warden wears its health openly.
    if (foe.kind === KIND_WARDEN && foe.spawnT <= 0) {
      const w = 130;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 8, 20, 0.8)';
      ctx.fillRect(foe.x - w / 2, foe.y - foe.radius - 24, w, 8);
      ctx.fillStyle = '#ff3860';
      ctx.fillRect(foe.x - w / 2 + 1, foe.y - foe.radius - 23, (w - 2) * Math.max(0, foe.hp / foe.maxHp), 6);
      ctx.restore();
    }
  }

  function drawTrail(state) {
    const player = state.player;
    if (player.alive && !state.over && Math.hypot(player.vx, player.vy) > 60) {
      trail.push({ x: player.x, y: player.y, t: state.time });
    }
    while (trail.length > 0 && state.time - trail[0].t > 0.26) trail.shift();
    if (trail.length > 26) trail.splice(0, trail.length - 26);
    ctx.save();
    for (const point of trail) {
      const age = (state.time - point.t) / 0.26;
      ctx.globalAlpha = (1 - age) * 0.34;
      ctx.fillStyle = PALETTE.player;
      ctx.beginPath();
      ctx.arc(point.x, point.y, PLAYER.radius * (1 - age) * 0.8 + 1, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer(state) {
    const player = state.player;
    if (!player.alive || state.over) return;
    if (player.invulnT > 0 && player.respawnT <= 0 && Math.sin(state.time * 26) > 0.35) {
      // Blink while invulnerable: skip the body on the off-beats, keep the shield ring.
    } else {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.shadowColor = PALETTE.player;
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#0b2b33';
      ctx.strokeStyle = PALETTE.player;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(-13, -12);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-13, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = PALETTE.playerCore;
      ctx.beginPath();
      ctx.arc(3, 0, 4.4, 0, TAU);
      ctx.fill();
      // Engine glow, stronger the faster the ship moves.
      const speed = Math.hypot(player.vx, player.vy);
      ctx.fillStyle = `rgba(87, 247, 255, ${0.25 + Math.min(0.55, speed / 700)})`;
      ctx.beginPath();
      ctx.moveTo(-13, -5);
      ctx.lineTo(-13 - 8 - speed * 0.02 - Math.sin(state.time * 31) * 2, 0);
      ctx.lineTo(-13, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (player.shieldT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.55 + Math.sin(state.time * 6) * 0.18;
      ctx.strokeStyle = PALETTE.shield;
      ctx.shadowColor = PALETTE.shield;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER.radius + 11, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (player.respawnT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = PALETTE.player;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER.radius + 8, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const frac = Math.max(0, p.life / p.maxLife);
      ctx.save();
      if (p.kind === 'ring') {
        ctx.globalAlpha = frac * 0.8;
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = 3 * frac + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'petal') {
        ctx.globalAlpha = 0.5 * Math.min(1, frac * 2);
        ctx.fillStyle = p.colour;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.size * 3 + state.time);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = frac;
        ctx.fillStyle = p.colour;
        if (p.kind === 'glow') {
          ctx.shadowColor = p.colour;
          ctx.shadowBlur = 8;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.kind === 'glow' ? 1 : frac * 0.8 + 0.3), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawTexts(state) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of state.texts) {
      if (!t.active) continue;
      ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.6);
      ctx.font = `700 ${t.size}px ${FONT}`;
      ctx.fillStyle = t.colour;
      ctx.shadowColor = t.colour;
      ctx.shadowBlur = 10;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  // ---- HUD & screens -----------------------------------------------------------

  function drawHud(state, best) {
    ctx.save();
    // Score, top centre.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('S C O R E', FIELD.width / 2, 24);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 34px ${FONT}`;
    ctx.shadowColor = PALETTE.player;
    ctx.shadowBlur = 12;
    ctx.fillText(String(state.score).padStart(6, '0'), FIELD.width / 2, 54);
    ctx.shadowBlur = 0;
    // Combo, under the score.
    const combo = state.combo;
    if (combo.chain > 1) {
      ctx.fillStyle = PALETTE.combo;
      ctx.font = `800 19px ${FONT}`;
      ctx.fillText(`×${combo.mult}  CHAIN ${combo.chain}`, FIELD.width / 2, 84);
      const w = 110;
      ctx.fillStyle = 'rgba(255, 228, 94, 0.25)';
      ctx.fillRect(FIELD.width / 2 - w / 2, 94, w, 4);
      ctx.fillStyle = PALETTE.combo;
      ctx.fillRect(FIELD.width / 2 - w / 2, 94, w * Math.max(0, combo.timer / COMBO.window), 4);
    }
    // Lives, top-left corner, as little ships.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('LIVES', 26, 24);
    for (let i = 0; i < state.lives; i += 1) {
      const x = 34 + i * 26;
      const y = 48;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = PALETTE.player;
      ctx.shadowColor = PALETTE.player;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Weapon tier pips under the lives.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText(`GUN TIER ${state.player.tier}`, 26, 78);
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i < state.player.tier ? '#a5fff2' : 'rgba(165, 255, 242, 0.18)';
      ctx.fillRect(26 + i * 16, 86, 11, 5);
    }
    // Wave and best, top-right corner.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('WAVE', FIELD.width - 26, 24);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(String(Math.max(1, state.wave)).padStart(2, '0'), FIELD.width - 26, 52);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, FIELD.width - 26, 76);
    if (state.phase === 'siege') {
      ctx.fillText(`HUSKS ${state.waveKills}/${state.waveTarget}`, FIELD.width - 26, 94);
    }
    ctx.restore();
  }

  function drawBanner(state) {
    if (state.banner.t <= 0) return;
    const p = Math.min(1, (2.4 - state.banner.t) / 0.3);
    const fade = Math.min(1, state.banner.t / 0.7) * p;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 54px ${FONT}`;
    ctx.shadowColor = '#ff3860';
    ctx.shadowBlur = 26;
    ctx.fillText(state.banner.text, FIELD.width / 2, 250);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.combo;
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(state.banner.sub, FIELD.width / 2, 288);
    ctx.restore();
  }

  function drawBloomLogo(time) {
    const cx = FIELD.width / 2;
    const cy = 218;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU + time * 0.25;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 143, 178, 0.85)' : 'rgba(87, 247, 255, 0.8)';
      ctx.shadowColor = i % 2 === 0 ? '#ff8fb2' : PALETTE.player;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.ellipse(34, 0, 26, 11, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#fff7cc';
    ctx.shadowColor = PALETTE.combo;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(0, 0, 13 + Math.sin(time * 2.2) * 1.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawTitle(state, best) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 4, 12, 0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    drawBloomLogo(state.time);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 92px ${FONT}`;
    ctx.shadowColor = '#ff8fb2';
    ctx.shadowBlur = 34;
    ctx.fillText('VOID BLOOM', FIELD.width / 2, 356);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.combo;
    ctx.font = `700 21px ${FONT}`;
    ctx.fillText('THE VOID IS HUNGRY · STAY LIT', FIELD.width / 2, 396);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `400 19px ${FONT}`;
    ctx.fillText('Pilot the last bloom through the husk siege. Chain kills to raise your multiplier,', FIELD.width / 2, 452);
    ctx.fillText('catch cores to grow your gun, and break the Warden every fourth wave.', FIELD.width / 2, 478);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText('MOVE  WASD / ARROWS        AIM  MOUSE        FIRE  HOLD CLICK / SPACE', FIELD.width / 2, 528);
    ctx.fillText('PAUSE  P        MUTE  M', FIELD.width / 2, 554);
    const pulse = 0.72 + Math.sin(state.time * 3.4) * 0.28;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#7dff9a';
    ctx.font = `800 25px ${FONT}`;
    ctx.shadowColor = '#7dff9a';
    ctx.shadowBlur = 16;
    ctx.fillText('CLICK OR PRESS ENTER TO BLOOM', FIELD.width / 2, 612);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 16px ${FONT}`;
      ctx.fillText(`BEST ${best}`, FIELD.width / 2, 652);
    }
    ctx.restore();
  }

  function drawOver(state, best) {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 2, 8, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8fa5';
    ctx.font = `900 68px ${FONT}`;
    ctx.shadowColor = '#ff3860';
    ctx.shadowBlur = 30;
    ctx.fillText('THE BLOOM FALLS', FIELD.width / 2, 268);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('F I N A L   S C O R E', FIELD.width / 2, 330);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 56px ${FONT}`;
    ctx.fillText(String(state.score).padStart(6, '0'), FIELD.width / 2, 382);
    if (state.score >= best && state.score > 0) {
      ctx.fillStyle = PALETTE.combo;
      ctx.font = `800 21px ${FONT}`;
      ctx.fillText('★ NEW BEST ★', FIELD.width / 2, 424);
    } else {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(`BEST ${best}`, FIELD.width / 2, 424);
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(`You held the void for ${state.wave} ${state.wave === 1 ? 'wave' : 'waves'}`, FIELD.width / 2, 470);
    const pulse = 0.72 + Math.sin(state.time * 3.4) * 0.28;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#7dff9a';
    ctx.font = `800 23px ${FONT}`;
    ctx.fillText('CLICK OR PRESS ENTER TO BLOOM AGAIN', FIELD.width / 2, 540);
    ctx.restore();
  }

  function drawPaused(state) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 4, 12, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 46px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, 340);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText('P or ESC to resume', FIELD.width / 2, 380);
    ctx.restore();
  }

  // ---- the frame ---------------------------------------------------------------

  function draw(state, screen, best) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
    // Arena bounds clip.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, FIELD.width, FIELD.height);
    ctx.clip();
    if (state.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }
    drawSky(state);
    for (const core of state.cores) if (core.active) drawCore(core, state.time);
    for (const foe of state.foes) if (foe.active) drawFoe(foe, state.time);
    // Bolts.
    ctx.save();
    ctx.fillStyle = PALETTE.bullet;
    ctx.shadowColor = PALETTE.bullet;
    ctx.shadowBlur = 10;
    for (const b of state.bullets) {
      if (!b.active) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillRect(-7, -2.2, 14, 4.4);
      ctx.restore();
    }
    ctx.restore();
    if (screen !== SCREEN_TITLE) {
      drawTrail(state);
      drawPlayer(state);
    }
    drawParticles(state);
    drawTexts(state);
    if (state.flashT > 0) {
      ctx.fillStyle = `rgba(220, 255, 250, ${Math.min(0.5, state.flashT)})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    // One life left: the arena's edge pulses red, a quiet alarm under everything else.
    if (screen === SCREEN_PLAY && state.lives === 1 && !state.over) {
      const alarm = 0.10 + 0.07 * Math.sin(state.time * 5);
      const grad = ctx.createRadialGradient(640, 360, 300, 640, 360, 780);
      grad.addColorStop(0, 'rgba(255, 40, 70, 0)');
      grad.addColorStop(1, `rgba(255, 40, 70, ${alarm})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    ctx.restore();
    // Arena frame.
    ctx.strokeStyle = 'rgba(120, 150, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, FIELD.width - 2, FIELD.height - 2);

    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
    } else {
      drawHud(state, best);
      drawBanner(state);
      if (screen === SCREEN_OVER) drawOver(state, best);
      if (screen === SCREEN_PAUSED) drawPaused(state);
    }
  }

  return { draw, toField, resize };
}
