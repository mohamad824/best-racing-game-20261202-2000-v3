# Tropic Kart Clash

A 3D kart racing game for the browser: **16 racers, 6 circuits, items,
3-tier drift boost, and a 6-race championship cup.** Built with Three.js
(vendored under `game/vendor/`), plain static files, no network requests.

You race as Kiko the quokka against fifteen original animal rivals —
aggressive, smooth and drifting personalities — in open karts with visible,
animated drivers. Pick one of 8 karts in the garage (speed / accel / grip /
drift stats, paint colours), then race circuits with banked corners,
elevation, a river bridge, a rock tunnel, a rain-soaked mangrove, a bright
torch-lit night track with headlights, and two shortcuts.

## How to play

- **Drive:** W A S D or arrow keys (mouse: hold and move to steer)
- **Drift:** hold SHIFT while steering, release for a boost — longer drifts
  charge blue, orange, then violet boosts
- **Item:** SPACE (or click) — mango boost, shield bubble, peel trap,
  homing coconut. Items come from the `?` crates on the road
- **Slipstream:** sit behind a rival to charge a draft boost
- Brake before tight corners: arriving too hot washes the kart wide.
- **ESC** pauses, **Q** quits to the title.

Modes: Quick Race on any circuit, or the Championship Cup — all six
circuits in order, points 25-18-15-12-10-8-6-4-2-1, standings after every
race, a podium ceremony with confetti, and photo-finish calls.

## Source layout

- `game/src/tracks.js` — the six circuits and racing-line math
- `game/src/trackBuilder.js` — road ribbon, trees, banners, crowd, themes
- `game/src/karts.js` — 8 karts, 16 drivers, kart + driver meshes
- `game/src/race.js` — simulation: physics, AI, items, laps, positions
- `game/src/items.js` — crates, roulette odds, peel and coconut hazards
- `game/src/hud.js` — position tower, minimap, speedometer, drift meter
- `game/src/screens.js` — garage, circuit select, results, standings
- `game/src/particles.js` — smoke, flames, rain, skid marks, confetti
- `game/src/main.js` — boot, camera, cup flow, podium, screenshot staging

## Run it

`node serve.ts`, then open the local address it prints. Hand in with
`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/mohamad824/best-racing-game-20261202-2000-v3/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/mohamad824/best-racing-game-20261202-2000-v3/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Built for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000).
