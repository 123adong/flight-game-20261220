// main.js — Windpost game controller: states (title / flying / pause /
// results / crash), keyboard + mouse input, coach hints, sound hooks,
// best-score storage, the title-screen demo flight and ?shot= staging.

import { ROUTES, DIFFICULTIES, medalFor } from './routes.js';
import { RUNWAY } from './world.js';
import {
  newFlight, stepFlight, guidance, finalScore, clamp, wrapDeg, angleDiff,
} from './flight.js';
import { renderScene } from './render.js';
import { drawHUD, drawTitle, drawHelp, drawPause, drawResults, drawCrash } from './hud.js';
import {
  unlockAudio, setMuted, updateFlightAudio, ringChime, uiClick, uiHover,
  touchdownThump, crashNoise, fanfare, startMusic, stopMusic,
} from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = Math.floor(W * scale) + 'px';
  canvas.style.height = Math.floor(H * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---- persistent bits ---------------------------------------------------------
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};
let best = store.get('windpost-best', {});
let difficultyId = store.get('windpost-difficulty', 'pilot');
let muted = store.get('windpost-muted', false);
setMuted(muted);
const difficulty = () => DIFFICULTIES.find((d) => d.id === difficultyId) || DIFFICULTIES[1];

// ---- game state ----------------------------------------------------------------
let screen = 'title';            // title | fly | pause | results | crash | help
let helpFrom = 'title';
let selected = 2;                // Lantern Festival preselected: prettiest sky
let route = ROUTES[selected];
let freeFlight = false;
let s = null;                    // flight state
let camMode = 'chase';
let buttons = [];
let hoverId = null;
let flash = null;
let coach = '';
let endTimer = 0;
let tally = null, medal = null, isBest = false;
let simTime = 0;

const FREE_ROUTE = {
  id: 'free', name: 'Free Flight', cargo: 'nothing but the view',
  sky: 'golden', wind: [2, 1], fuel: 100, par: 9999, ringR: 40,
  start: [-2400, 520, 1900], heading: 70, rings: [],
};

// Title-screen demo: the Mothwing circles the bay on autopilot.
function demoState(t) {
  const a = t * 0.045;
  const cx = 0, cz = 300, r = 1950;
  return {
    x: cx + Math.cos(a) * r, y: 560 + Math.sin(t * 0.13) * 36, z: cz + Math.sin(a) * r,
    heading: wrapDeg(Math.atan2(-Math.sin(a), -Math.cos(a)) * 180 / Math.PI),
    pitch: 2, roll: 17, path: 0, speed: 56, throttle: 0.74,
    fuel: 82, damage: 0, stalled: false, buffet: 0, engineOut: false,
    time: t, ringIndex: 0, ringsHit: 0, score: 0, wind: [1.5, 0.5], events: [],
  };
}

function startRoute(index, free = false) {
  freeFlight = free;
  route = free ? FREE_ROUTE : ROUTES[index];
  if (!free) selected = index;
  s = newFlight(route, difficulty());
  camMode = 'chase';
  flash = null;
  endTimer = 0;
  screen = 'fly';
  stopMusic();
  coach = free
    ? 'Free flight over the Lantern Isles — land at Port Lantern (white strip, south shore) whenever you like.'
    : `Deliver ${route.cargo}. Follow the gold ring — bank with ← →, throttle with Shift/Ctrl.`;
}

function finishSortie() {
  if (s.crashed) { screen = 'crash'; return; }
  tally = finalScore(s, route, difficulty());
  medal = freeFlight ? null : medalFor(route, tally.total);
  isBest = false;
  if (!freeFlight && tally.total > (best[route.id] || 0)) {
    best[route.id] = tally.total;
    store.set('windpost-best', best);
    isBest = true;
  }
  screen = 'results';
  fanfare(!!medal);
  startMusic();
}

// ---- input ----------------------------------------------------------------------
const keys = new Set();
let mouse = { x: W / 2, y: H / 2, down: false };

function readInput() {
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
  if (keys.has('ArrowUp') || keys.has('KeyW')) input.pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) input.pitch -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.roll += 1;
  if (keys.has('KeyQ')) input.yaw -= 1;
  if (keys.has('KeyE')) input.yaw += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) input.throttle += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) input.throttle -= 1;
  if (keys.has('Space')) input.brake = true;
  if (mouse.down && screen === 'fly') {          // hold mouse to steer
    input.roll += clamp((mouse.x - W / 2) / 260, -1, 1);
    input.pitch += clamp((H / 2 - mouse.y) / 220, -1, 1);
    input.roll = clamp(input.roll, -1, 1);
    input.pitch = clamp(input.pitch, -1, 1);
  }
  return input;
}

window.addEventListener('keydown', (e) => {
  unlockAudio();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyM') {
    muted = setMuted(!muted);
    store.set('windpost-muted', muted);
  }
  if (e.code === 'KeyH') {
    if (screen === 'help') screen = helpFrom;
    else { helpFrom = screen === 'fly' ? 'pause' : screen; screen = 'help'; }
  }
  if (screen === 'title') {
    if (e.code === 'Enter' || e.code === 'Space') startRoute(selected);
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= ROUTES.length) { selected = n - 1; route = ROUTES[selected]; }
    }
    if (e.code === 'ArrowRight') selected = (selected + 1) % ROUTES.length;
    if (e.code === 'ArrowLeft') selected = (selected + ROUTES.length - 1) % ROUTES.length;
  } else if (screen === 'fly') {
    if (e.code === 'KeyC') camMode = camMode === 'chase' ? 'cockpit' : 'chase';
    if (e.code === 'KeyR') startRoute(selected, freeFlight);
    if (e.code === 'Escape') screen = 'pause';
  } else if (screen === 'pause') {
    if (e.code === 'Escape') screen = 'fly';
    if (e.code === 'KeyR') startRoute(selected, freeFlight);
  } else if (screen === 'results' || screen === 'crash') {
    if (e.code === 'KeyR' || e.code === 'Enter') startRoute(selected, freeFlight);
    if (e.code === 'Escape') { screen = 'title'; startMusic(); }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (W / rect.width),
    y: (e.clientY - rect.top) * (H / rect.height),
  };
}
canvas.addEventListener('mousemove', (e) => {
  mouse = { ...canvasPos(e), down: mouse.down };
  const hit = buttons.find((b) => mouse.x >= b.x && mouse.x <= b.x + b.w &&
                                  mouse.y >= b.y && mouse.y <= b.y + b.h);
  const id = hit ? hit.id : null;
  if (id && id !== hoverId) uiHover();
  hoverId = id;
  canvas.style.cursor = hit ? 'pointer' : 'crosshair';
});
canvas.addEventListener('mousedown', (e) => {
  unlockAudio();
  mouse = { ...canvasPos(e), down: true };
  const hit = buttons.find((b) => mouse.x >= b.x && mouse.x <= b.x + b.w &&
                                  mouse.y >= b.y && mouse.y <= b.y + b.h);
  if (hit) { uiClick(); pressButton(hit.id); }
});
window.addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  if (screen === 'fly' && s) {
    e.preventDefault();
    s.throttle = clamp(s.throttle - Math.sign(e.deltaY) * 0.07, 0, 1);
  }
}, { passive: false });

function pressButton(id) {
  if (id.startsWith('route')) {
    const i = Number(id.slice(5));
    if (i === selected) startRoute(i);          // second click flies it
    else { selected = i; route = ROUTES[i]; }
  } else if (id.startsWith('diff')) {
    difficultyId = DIFFICULTIES[Number(id.slice(4))].id;
    store.set('windpost-difficulty', difficultyId);
  } else if (id === 'fly') startRoute(selected);
  else if (id === 'free') startRoute(selected, true);
  else if (id === 'help') { helpFrom = 'title'; screen = 'help'; }
  else if (id === 'sound') { muted = setMuted(!muted); store.set('windpost-muted', muted); }
  else if (id === 'close') screen = helpFrom;
  else if (id === 'resume') screen = 'fly';
  else if (id === 'restart' || id === 'again') startRoute(selected, freeFlight);
  else if (id === 'quit' || id === 'board') { screen = 'title'; startMusic(); }
}

// ---- coach: short contextual hints, never a lecture ----------------------------
function updateCoach(guide) {
  if (!s || s.landed || s.crashed) { coach = ''; return; }
  const knots = s.speed * 1.944;
  if (s.stalled) coach = 'Stalled! Push the nose down (↓) and add power until the horn stops.';
  else if (s.engineOut) coach = 'Engine out — glide gently, keep 65 knots, aim for the white strip.';
  else if (guide && guide.label.includes('strip') && guide.dist < 2200) {
    const aligned = Math.abs(angleDiff(s.heading, RUNWAY.heading)) < 22 ||
                    Math.abs(angleDiff(s.heading, RUNWAY.heading + 180)) < 22;
    coach = !aligned
      ? 'Line up with the strip (heading 035 or 215), then descend gently.'
      : knots > 88 ? 'Fast on final — throttle back, Space for air brake, aim for 65 knots.'
      : knots < 52 ? 'Slow on final — a touch more throttle or she will stall short.'
      : 'Lovely approach. Flare just above the strip and let her settle.';
  } else if (guide && Math.abs(guide.turn) > 65 && guide.dist < 900)
    coach = 'You overshot the ring — bank hard around and come back through it.';
  else if (s.fuel < 16) coach = 'Fuel is thin. Shortest line home, gentle throttle.';
  else if (s.time < 14 && !freeFlight)
    coach = `Deliver ${route.cargo}. Bank with ← → to turn, Shift/Ctrl for throttle, C for cockpit.`;
  else if (guide && guide.dist < 700 && Math.abs(guide.turn) < 20)
    coach = guide.label.includes('strip') ? coach : 'Ring ahead — centre it for the bonus.';
  else coach = '';
}

function handleEvents() {
  for (const ev of s.events) {
    if (ev.type === 'ring') {
      ringChime(ev.centre);
      flash = {
        text: '+' + ev.gained.toLocaleString('en-US'),
        sub: ev.centre > 0.72 ? 'Dead centre! Beautifully flown.'
          : ev.left === 0 ? 'All rings threaded — bring her home to Port Lantern.'
          : ev.left + (ev.left === 1 ? ' ring' : ' rings') + ' to go',
        until: performance.now() + 2100,
      };
    } else if (ev.type === 'bounce') {
      touchdownThump(true);
      flash = { text: 'BOUNCE!', sub: 'Airframe damage ' + Math.round(ev.damage) + '% — find the strip.',
                until: performance.now() + 2000 };
    } else if (ev.type === 'landed') {
      touchdownThump(false);
      flash = { text: ev.grade.toUpperCase(), sub: 'Welcome home to Port Lantern.',
                until: performance.now() + 2400 };
    } else if (ev.type === 'crash') {
      crashNoise();
    }
  }
}

// ---- main loop -------------------------------------------------------------------
let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  simTime += dt;
  buttons = [];

  if (screen === 'title' || (screen === 'help' && helpFrom === 'title')) {
    const demo = demoState(simTime);
    renderScene(ctx, W, H, {
      s: demo, route: null, difficulty: difficulty(),
      skyKey: 'golden', time: simTime, camMode: 'chase', wind: [1.5, 0.5],
    });
    if (screen === 'title') {
      buttons = drawTitle(ctx, W, H, { selected, difficulty: difficultyId, best, hoverId, muted });
    } else buttons = drawHelp(ctx, W, H, hoverId);
    updateFlightAudio(0, 0, false, false);
  } else if (s) {
    const flying = screen === 'fly';
    if (flying && !s.landed && !s.crashed) {
      // Sub-step so fast frames never tunnel through a ring or the ground.
      const steps = 3;
      for (let k = 0; k < steps; k++) {
        stepFlight(s, readInput(), route, difficulty(), dt / steps);
        handleEvents();
        if (s.landed || s.crashed) break;
      }
      if ((s.landed || s.crashed) && endTimer === 0) endTimer = 1.15;
    }
    if (endTimer > 0) {
      endTimer -= dt;
      if (endTimer <= 0) finishSortie();
    }
    const guide = guidance(s, route);
    if (flying) updateCoach(guide);
    renderScene(ctx, W, H, {
      s, route: freeFlight ? null : route, difficulty: difficulty(),
      skyKey: route.sky, time: simTime, camMode, wind: s.wind,
    });
    drawHUD(ctx, W, H, { s, route: freeFlight ? null : route, guide, coach, flash, muted, camMode });
    updateFlightAudio(s.throttle, s.speed, s.stalled, flying && !s.landed && !s.crashed);
    if (screen === 'pause') buttons = drawPause(ctx, W, H, hoverId);
    else if (screen === 'help') buttons = drawHelp(ctx, W, H, hoverId);
    else if (screen === 'results') buttons = drawResults(ctx, W, H, { route, s, tally, medal, isBest, hoverId });
    else if (screen === 'crash') buttons = drawCrash(ctx, W, H, { s, hoverId });
  }
  requestAnimationFrame(frame);
}

// ---- screenshot staging: ?shot=flight|title|rings|landing&seed=7 -----------------
// Deterministic posed scenes rendered through the real game code, so the
// dossier screenshots are honest frames of play. Time is frozen.
function stageShot(name) {
  const poseBeforeRing = (routeIdx, ringIdx, back, bank) => {
    route = ROUTES[routeIdx]; selected = routeIdx; freeFlight = false;
    s = newFlight(route, difficulty());
    const ring = route.rings[ringIdx];
    const prev = ringIdx === 0 ? route.start : route.rings[ringIdx - 1];
    const dx = ring[0] - prev[0], dz = ring[2] - prev[2];
    const len = Math.hypot(dx, dz);
    s.x = ring[0] - (dx / len) * back;
    s.z = ring[2] - (dz / len) * back;
    s.y = ring[1] + 14;
    s.heading = wrapDeg(Math.atan2(dx, -dz) * 180 / Math.PI);
    s.roll = bank; s.pitch = 1; s.path = 0;
    s.speed = 57; s.throttle = 0.78;
    s.ringIndex = ringIdx; s.ringsHit = ringIdx;
    s.score = ringIdx * 1320; s.time = 38 + ringIdx * 24;
    s.fuel = 74;
    screen = 'fly';
  };

  if (name === 'title') {
    screen = 'title'; selected = 2; route = ROUTES[2];
    simTime = 26;
    const demo = demoState(simTime);
    renderScene(ctx, W, H, { s: demo, route: null, difficulty: difficulty(),
      skyKey: 'golden', time: simTime, camMode: 'chase', wind: [1.5, 0.5] });
    buttons = drawTitle(ctx, W, H, { selected, difficulty: difficultyId, best: {}, hoverId: 'fly', muted: false });
  } else if (name === 'rings') {
    poseBeforeRing(3, 3, 380, -14);           // Medicine Dash, dusk, cockpit
    camMode = 'cockpit';
    simTime = 41;
    renderScene(ctx, W, H, { s, route, difficulty: difficulty(),
      skyKey: route.sky, time: simTime, camMode, wind: s.wind });
    drawHUD(ctx, W, H, { s, route, guide: guidance(s, route), coach: '', flash: null, muted: false, camMode });
  } else if (name === 'landing') {
    route = ROUTES[0]; selected = 0; freeFlight = false;
    s = newFlight(route, difficulty());
    const frad = RUNWAY.heading * Math.PI / 180;
    s.x = RUNWAY.x - Math.sin(frad) * 540 + 10;
    s.z = RUNWAY.z + Math.cos(frad) * 540;
    s.y = RUNWAY.elev + 46;
    s.heading = RUNWAY.heading + 1; s.roll = -4; s.pitch = -2; s.path = -4;
    s.speed = 35; s.throttle = 0.34;
    s.ringIndex = route.rings.length; s.ringsHit = route.rings.length;
    s.score = 6840; s.time = 131; s.fuel = 58;
    screen = 'fly'; camMode = 'chase'; simTime = 18;
    renderScene(ctx, W, H, { s, route, difficulty: difficulty(),
      skyKey: route.sky, time: simTime, camMode, wind: s.wind });
    drawHUD(ctx, W, H, { s, route, guide: guidance(s, route),
      coach: 'Lovely approach. Flare just above the strip and let her settle.',
      flash: null, muted: false, camMode });
  } else {                                     // flight (the cover)
    poseBeforeRing(0, 2, 400, 15);             // First Post at dawn, sun ahead
    camMode = 'chase'; simTime = 33;
    flash = { text: '+1,420', sub: 'Dead centre! Beautifully flown.', until: performance.now() + 60000 };
    renderScene(ctx, W, H, { s, route, difficulty: difficulty(),
      skyKey: route.sky, time: simTime, camMode, wind: s.wind });
    drawHUD(ctx, W, H, { s, route, guide: guidance(s, route), coach: '', flash, muted: false, camMode });
  }
  statusEl.textContent = 'Windpost — ' + name + ' staged · READY';
  console.log('READY shot=' + name);
  window.__shotReady = true;
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  stageShot(shot);
} else {
  statusEl.textContent = 'Windpost — pick a route and fly · READY';
  console.log('READY Windpost title');
  requestAnimationFrame(frame);
}
