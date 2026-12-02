// VOID BLOOM — every tuning number and colour in one place. The arena is a fixed 1280x720
// logical field; the renderer scales it to the window, so no rule below depends on screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 14,
  speed: 348,
  accel: 2600,
  drag: 6.5,
  /** Seconds of blink-invulnerability after losing a life. */
  invulnerable: 2.2,
  /** Seconds between respawn and control returning. */
  respawnDelay: 0.9,
};

export const LIVES = 3;

/** Score that earns one extra life, and the next after that (each threshold doubles). */
export const EXTRA_LIFE_AT = 20000;

export const GUN = {
  /** Shots per second at every weapon tier. */
  rate: 7.5,
  bulletSpeed: 780,
  bulletLife: 0.85,
  bulletRadius: 4,
  /** The highest weapon tier a core can raise the gun to. */
  maxTier: 4,
};

export const FOE = {
  shard: { radius: 15, hp: 1, speed: 74, points: 50, colour: '#ff5470' },
  weaver: { radius: 13, hp: 2, speed: 118, points: 90, colour: '#ffb84d' },
  bulwark: { radius: 27, hp: 7, speed: 40, points: 150, colour: '#c792ff' },
  warden: { radius: 54, hp: 70, speed: 26, points: 1500, colour: '#ff3860' },
};

/** Waves: how the siege grows. Wave n asks for `base + perWave * n` kills before it breaks. */
export const WAVE = {
  baseKills: 7,
  killsPerWave: 3,
  /** Seconds of calm between one wave breaking and the next arriving. */
  intermission: 2.6,
  /** A warden leads every Nth wave. */
  wardenEvery: 4,
  /** Foes alive at once, before the wave's own pressure is added. */
  maxAlive: 9,
  maxAlivePerWave: 0.8,
  aliveCap: 22,
};

/** Combo: kills chained inside the window raise the score multiplier, one step per rung. */
export const COMBO = {
  window: 2.6,
  rung: 7,
  maxMultiplier: 8,
};

/** Power cores: what falls out of a broken foe, and how often. */
export const CORE = {
  dropChance: 0.13,
  radius: 11,
  life: 9,
  magnetRadius: 120,
  magnetSpeed: 320,
  fallSpeed: 46,
  /** Seconds a shield core protects the ship. */
  shieldSeconds: 8,
};

/** How many of each pooled thing can exist at once; pools are allocated once, at boot. */
export const POOLS = { bullets: 240, foes: 96, particles: 900, cores: 24, texts: 32 };

export const PALETTE = {
  backdrop: '#05060f',
  nebulaA: '#16235c',
  nebulaB: '#3c1050',
  nebulaC: '#073a4a',
  star: '#aebaff',
  player: '#57f7ff',
  playerCore: '#eaffff',
  bullet: '#a5fff2',
  shield: '#6ee7ff',
  text: '#eef4ff',
  muted: '#8b93b8',
  combo: '#ffe45e',
  danger: '#ff5470',
  panel: 'rgba(10, 14, 34, 0.72)',
};

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'void-bloom.best';
