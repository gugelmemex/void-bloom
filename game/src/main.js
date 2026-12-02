// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, play, paused and game over. On the title screen
// the world runs ambient — a harmless drifting siege behind the logo.
//
// ?seed=N fixes the siege's pattern. ?shot=start|play|siege|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_BIGBOOM, EVENT_CORE, EVENT_FOEHIT, EVENT_HIT, EVENT_KILL, EVENT_LIFE,
  EVENT_OVER, EVENT_SHOOT, EVENT_WAVE,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toField);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastBlipAt = 0;

  world.reset();

  function announce(text) {
    if (status !== null) status.textContent = text;
  }
  announce('Void Bloom. Press Enter or click to play.');

  function startRun() {
    world.reset();
    screen = SCREEN_PLAY;
    announce('The siege begins. Wave 1.');
  }

  function playEvents(events) {
    if (events & EVENT_SHOOT) audio.shot();
    const now = performance.now();
    if ((events & EVENT_FOEHIT) && now - lastBlipAt > 70) {
      audio.hit();
      lastBlipAt = now;
    }
    if ((events & EVENT_KILL) && now - lastBlipAt > 70) {
      audio.explosion(false);
      lastBlipAt = now;
    }
    if (events & EVENT_BIGBOOM) audio.explosion(true);
    if (events & EVENT_CORE) audio.power();
    if (events & EVENT_LIFE) audio.power();
    if (events & EVENT_WAVE) audio.wave();
    if (events & EVENT_HIT) audio.hurt();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > MAX_FRAME) elapsed = MAX_FRAME;
    accumulator += elapsed;

    if (input.take(ACTION_MUTE)) {
      announce(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (input.take(ACTION_CONFIRM)) {
        audio.unlock();
        startRun();
      }
    } else if (input.take(ACTION_PAUSE)) {
      screen = screen === SCREEN_PAUSED ? SCREEN_PLAY : SCREEN_PAUSED;
      announce(screen === SCREEN_PAUSED ? 'Paused.' : 'Resumed.');
    }

    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (screen === SCREEN_TITLE) {
        world.step(STEP, null, true);
      } else if (screen === SCREEN_PLAY) {
        const move = input.move();
        const player = world.state.player;
        const pointer = input.pointer;
        const control = {
          mx: move.x,
          my: move.y,
          aimX: pointer.seen ? pointer.x : player.x + Math.cos(player.angle) * 140,
          aimY: pointer.seen ? pointer.y : player.y + Math.sin(player.angle) * 140,
          fire: input.firing(),
        };
        const events = world.step(STEP, control, false);
        playEvents(events);
        if (events & EVENT_OVER) {
          if (world.state.score > best) {
            best = world.state.score;
            saveBest(best);
          }
          screen = SCREEN_OVER;
          audio.over();
          announce(`Game over. Final score ${world.state.score}. Press Enter to bloom again.`);
        }
      } else if (screen === SCREEN_OVER) {
        world.step(STEP, null, false);
      }
    }
    renderer.draw(world.state, screen, best);
  }
  requestAnimationFrame(frame);
}

if (shot !== null) runShot(shot);
else runGame();
