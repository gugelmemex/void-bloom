// Keyboard and mouse, read as one snapshot per frame: a movement vector from WASD or the
// arrow keys, the pointer's position in field coordinates, whether fire is held, and the
// one-shot actions (confirm, pause, mute) as edges the main loop consumes once.

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';

const KEY_TO_ACTION = new Map([
  ['Enter', ACTION_CONFIRM],
  [' ', ACTION_CONFIRM],
  ['KeyP', ACTION_PAUSE],
  ['Escape', ACTION_PAUSE],
  ['KeyM', ACTION_MUTE],
]);

export function createInput(canvas, toField) {
  const keys = new Set();
  const pressed = new Set();
  const pointer = { x: 0, y: 0, down: false, seen: false };

  window.addEventListener('keydown', (event) => {
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
    if (!event.repeat) {
      keys.add(event.code);
      const action = KEY_TO_ACTION.get(event.code);
      if (action !== undefined) pressed.add(action);
    }
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    keys.clear();
    pointer.down = false;
  });

  function trackPointer(event) {
    const point = toField(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.seen = true;
  }
  canvas.addEventListener('pointermove', trackPointer);
  canvas.addEventListener('pointerdown', (event) => {
    trackPointer(event);
    pointer.down = true;
    pressed.add(ACTION_CONFIRM);
  });
  window.addEventListener('pointerup', () => {
    pointer.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** The held movement direction: x and y each in {-1, 0, 1}, not normalised. */
    move() {
      const x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const y = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
      return { x, y };
    },
    /** Fire is the mouse button or Space, held. */
    firing() {
      return pointer.down || keys.has('Space');
    },
    pointer,
    /** True once per physical press of the action's key; reading it consumes the press. */
    take(action) {
      if (!pressed.has(action)) return false;
      pressed.delete(action);
      return true;
    },
  };
}
