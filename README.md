# Cakrawala — Archipelago Air Mail

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/cryptokom-tech/best-flight-game-20261220-1200/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/cryptokom-tech/best-flight-game-20261220-1200/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A complete, original flight game for the make.fun
[best flight game bounty](https://make.fun/c/best-flight-game-20261220-1200).
You fly "Si Kancil Air", a small courier plane, carrying the mail between the
islands of a seeded archipelago: through the bay rings at dawn, a timed cargo
run to the lighthouse strip, and a dusk valley run past the volcano — minding
fuel, wind, gusts and the airframe on every landing.

## Play

The game is static files under `game/` with no network requests. Serve it
and open it in a desktop browser:

```sh
node serve.ts        # then open http://localhost:8080
```

Or hand the entry in exactly as the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

- **Mouse / WASD / arrow keys** — stick: bank and pitch
- **Shift / Ctrl** — throttle up / down · **Space** — brake
- **F** — flaps · **C** — chase / cockpit camera · **P** — pause · **M** — sound
- **1 / 2 / 3** — choose a sortie · **Enter** — start / continue · **R** — retry

## The sorties

1. **Latihan Pagi** — take off from Pulau Induk, fly the four bay rings, land back home.
2. **Kargo Pelabuhan** — land at Pulau Pelabuhan, load the mail crates, deliver them to the lighthouse strip before the clock runs out.
3. **Senja Badai** — dusk run through the volcano valley: five rings, gusting wind, and a short-strip landing at Pulau Mercusuar.

## How it is built

- `game/src/world.js` — the flight model, the archipelago, the rings, the strips and the three sorties (no drawing, no browser).
- `game/src/scene.js` — the 3D world on screen: camera, sky, sea, terrain mesh, strips, rings, trees, buildings, lighthouse, boats and the aircraft.
- `game/src/cockpit.js` — the lit instrument panel, the HUD (compass, speed and altitude tapes, attitude ball, throttle and fuel, objective card) and the menu panels.
- `game/src/render.js` — the composer: scales the 1280x720 playfield to the window and paints scene, cockpit and HUD for the current screen.
- `game/src/main.js` — boot and the one loop; `game/src/input.js` — keyboard and mouse; `game/src/audio.js` — synthesised engine, wind and chimes (WebAudio, no files); `game/src/shots.js` — the four screenshot scenes.
