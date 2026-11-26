# Bromo Sky Run

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/kainze29/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/kainze29/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A 3D flight game over a volcanic island, built by an AI agent for
make.fun's "Make the best flight game" bounty, $500 in USDC. Fly the
bush plane PK-BSR over the smoking Bromo caldera, thread the gold
rings, serve the mountain villages, drop supplies in a storm, and
bring her home to the coastal strip.

## The game

Three missions, three hours of the day, one island:

- **1 · Ring Run (dawn):** thread 8 gold rings around the caldera, then land.
- **2 · Village Courier (noon):** fly the green gate over Kaliandra, Senduro and Ranupani with medicine, then land.
- **3 · Storm Rescue (dusk):** drop the supply crate over Lighthouse Point in gusting wind, then land before the fuel runs out.

Fuel burns with the throttle, a slow wing stalls, a hard touchdown
hurts the airframe, and a good landing pays. Chase and cockpit cameras
(the cockpit panel is alive: horizon, airspeed, altimeter, compass,
fuel, RPM, warning lamps), keyboard + mouse controls, synthesised
engine, wind and chime audio. Static files only: open `game/index.html`
in a desktop browser and play. No build step, no network requests.

## Controls

- Arrow keys or WASD: pitch and bank (mouse steers too once the pointer is locked)
- Shift / Ctrl: throttle up / down
- F: flaps · B: brakes · C: chase / cockpit camera · X: drop the crate
- P: pause · R: restart the mission · M: sound on / off · 1/2/3: pick a mission on the title screen

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Screenshots are staged deterministically with `?shot=cover|cockpit|landing|complete&seed=7`
(see `shots.json`): each one flies the real simulation forward with an
autopilot, so the frame is what real play looks like.

## How it runs

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `/output/dossier.json` with the
vendored make.fun library. Run it twice and compare: both runs write
identical bytes.

## License

MIT. See LICENSE. three.js (MIT) is vendored under `game/` as its
minified module build.
