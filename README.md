# VOID BLOOM

**The void is hungry. Stay lit.**

Void Bloom is an original neon arcade siege for the desktop browser. You pilot the last
Bloom — a small, bright ship with a flower's heart — against waves of geometric husks that
drift in from the dark to consume it. Break them, chain your kills, grow your gun, and hold
the void for as many waves as you can.

![Void Bloom — the wave-4 Warden fight](screenshots/1-cover.jpg)

## How to play

| Action | Keys |
| --- | --- |
| Move | `W A S D` or arrow keys |
| Aim | Mouse |
| Fire | Hold left mouse button or `Space` |
| Pause | `P` or `Esc` |
| Mute | `M` |
| Start / restart | `Enter` or click |

- **Waves.** Each wave asks for a number of husk kills, shown at the top right. Husks stream
  in faster and tougher as the waves climb, and every **fourth wave is led by a Warden** — a
  great rotating octagon that sheds shards and wears its health bar openly.
- **The husks.** Pink **shards** hunt you in straight drifts. Amber **weavers** snake as
  they come. Violet **bulwarks** are slow and thick-hided, and split into shards when they
  break.
- **Combo.** Kills chained within a few seconds of each other raise your score multiplier,
  one step per seven-chain, up to **×8**. Let the chain lapse and the multiplier falls.
- **Cores.** Broken husks drop glowing cores. Fly into one to collect it:
  - **W** — raise your gun a tier: single bolt, twin bolts, trine spread, then a piercing
    quad spread. Getting hit costs you a tier.
  - **S** — a shield that destroys anything that touches you, for eight seconds.
  - **N** — a nova: every small husk on the field blooms at once.
- **Lives.** You have three ships, counted as icons in the top-left corner. Every 20,000
  points earns another (the threshold doubles each time).
- **Game over** shows your final score, your best, and how many waves you held.

Everything is drawn and sounded by the game's own code: the art is canvas vector work over a
painted nebula, and the sound is synthesised WebAudio — no image or audio files, no network
requests, nothing to install.

## Run it

Any static file server will do; the kit's own is the simplest:

```sh
node serve.ts          # then open http://localhost:8080
```

Requires Node.js 22.18 or later (only for the server — the game itself is plain HTML and
JavaScript ES modules under `game/`).

## Layout

- `main.ts` — the entry program: copies `game/` and `screenshots/` to the output directory
  and writes the `dossier.json` summary with the vendored make.fun library.
- `game/` — the playable game. `game/src/` holds its modules: `world.js` (the simulation),
  `render.js` (canvas renderer and screens), `input.js`, `audio.js` (synth sound),
  `shots.js` (the staged scenes behind the screenshots), `config.js` (all tuning), and
  `random.js` (the seeded random source that makes runs reproducible).
- `screenshots/` — four real renders of the game's own code, staged by `shots.json`
  (`?shot=...&seed=...` scenes played forward by an autopilot): the Warden fight (cover),
  the title screen, mid-siege play, and the game-over screen.
- `vendor/makefun-game.ts` — the make.fun dossier library, copied from the competition kit
  unchanged.

## License

MIT — see `LICENSE`.
