# Windpost — Lantern Isles Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![Rank](https://make.fun/badge/best-flight-game-20261219-1200/123adong/flight-game-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard)
[![Reward](https://make.fun/badge/best-flight-game-20261219-1200/123adong/flight-game-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

You fly the **Mothwing**, a little cream-and-coral mail plane, on the
Windpost rounds of the Lantern Isles: thread the glowing sky-rings over
a low-poly archipelago of bays, ridges, villages and sailboats, mind
your fuel and the crosswind, then bring her home to the Port Lantern
strip for the landing bonus. Birthday letters, fever medicine, festival
lanterns — the post must get through, at dawn, midday, golden hour and
dusk.

## Play

Open `game/index.html` in a desktop browser (fully offline, no build
step), or run `node serve.ts` and open the printed address.

- **↑ / W · ↓ / S** climb / descend · **← → / A D** bank to turn ·
  **Q / E** rudder
- **Shift / Ctrl** (or **+ / −**, mouse wheel) throttle · **Space** air brake
- **Mouse** hold to steer gently, click menus · **C** chase ⇄ cockpit
  camera · **H** help · **R** restart · **Esc** pause · **M** mute

## What's inside

- **6 cargo routes** — First Post, Harbour Run, Lantern Festival,
  Medicine Dash, Ridge Weaver and Night Mail — each with its own cargo,
  time of day, wind, fuel load, par time and 5–9 sky-rings, plus a
  **Free Flight** sandbox and 3 pilot grades (Cadet / Pilot / Ace) that
  change ring size, wind, fuel and score multiplier.
- **A real flight model:** throttle against drag and gravity, banked
  coordinated turns, control authority that fades with airspeed, a
  stall with buffet, horn and nose-drop, gusts, finite fuel with a
  dead-engine glide, airframe damage from bounces, and graded landings
  ("Greased it" to "Down, somehow") judged on sink rate, alignment and
  bank. Ditch in the bay, nose over on a hillside, or grease it onto
  the strip — the sortie report says what happened.
- **Scoring with decisions:** 1,000 per ring plus up to +500 for a
  dead-centre thread, landing grade up to +2,000, time-under-par and
  fuel-remaining bonuses, damage penalties, gold/silver/bronze medals
  and per-route best scores in localStorage.
- **A hand-rolled 3D world on canvas 2D** (no libraries, no assets):
  flat-shaded low-poly terrain mesh with fog and patchwork fields,
  glittering sea with sun-path sparkle, gradient skies with sun and
  stars, drifting cloud puffs, pine forests, four villages with
  dusk-lit windows, sailboats, hot-air balloons, bird flocks, a
  lighthouse with a sweeping beam, and a marked runway with threshold
  bars, edge lights, PAPI lights and a streaming windsock.
- **The Mothwing herself** is built from shaded polygons — octagonal
  fuselage, glossy canopy, dihedral wing with coral/cream/teal livery,
  struts, spatted gear, spinning prop disc, navigation lights, tail
  strobe and wingtip vapour in hard turns — seen from a banking chase
  camera or a **cockpit with six lit gauges** (knots, altimeter,
  horizon, heading, climb, fuel), cowling and yoke.
- **A full instrument HUD:** speed and altitude tapes with AGL readout,
  compass ribbon with a gold guidance bug, artificial horizon,
  throttle/fuel/hull bars, archipelago minimap with the route line,
  stall/terrain/fuel warnings, ring-score flashes and a coach who
  hints contextually ("Fast on final — throttle back…").
- **Synthesized sound only:** a puttering radial engine and slipstream
  wind that follow throttle and airspeed, ring chimes that ring higher
  for dead-centre threads, stall horn, touchdown thump, crash noise
  and a gentle harbour-music pad on the menus. All mutable with **M**.

Every name, place, parcel and pixel is original to this game. No
libraries, no network requests, no external assets.

## Layout

- `game/` — the static game (`index.html` + `src/` ES modules:
  `routes.js` routes/grades/skies, `world.js` heightfield archipelago,
  `flight.js` flight model and landing judgement, `render.js` 3D
  projection and scenery, `hud.js` instruments and screens,
  `audio.js` WebAudio synthesis, `main.js` controller and staging).
- `main.ts` — copies `game/` + `screenshots/` to `/output` (or
  `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` via
  `vendor/makefun-game.ts`.
- `serve.ts` — tiny local static server for `game/`.
- `screenshots/` — four real renders (`?shot=flight|title|rings|landing`
  staging): dawn ring-threading in chase view, the route board, dusk
  cockpit instruments, and final approach to Port Lantern.
