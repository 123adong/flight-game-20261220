// flight.js — the Mothwing's flight model: throttle, pitch, banked
// turns, stall, wind, fuel, damage, ring threading and landing
// judgement. Pure maths over world.js, so it can be flown headlessly.

import { groundAt, runwayLocal, RUNWAY } from './world.js';

export const PLANE = {
  name: 'Mothwing',
  stallSpeed: 24,        // m/s at 1g
  maxSpeed: 92,          // m/s, about 180 knots flat out
  cruise: 58,
  maxBank: 68,           // degrees
  fuelBurn: 0.16,        // % per second at full throttle
};

const DEG = Math.PI / 180;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function wrapDeg(d) {
  d %= 360;
  return d < 0 ? d + 360 : d;
}
export function angleDiff(a, b) {          // smallest signed a-b, degrees
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

// Forward unit vector for a heading/pitch pair (+x east, +z south).
export function forwardVec(heading, pitch) {
  const h = heading * DEG, p = pitch * DEG;
  return {
    x: Math.sin(h) * Math.cos(p),
    y: Math.sin(p),
    z: -Math.cos(h) * Math.cos(p),
  };
}

export function newFlight(route, difficulty) {
  return {
    x: route.start[0], y: route.start[1], z: route.start[2],
    heading: route.heading, pitch: 0, roll: 0, path: 0,   // path = flight-path angle
    speed: PLANE.cruise, throttle: 0.72,
    fuel: Math.min(100, route.fuel * difficulty.fuelScale),
    damage: 0, stalled: false, buffet: 0, engineOut: false,
    time: 0, ringIndex: 0, ringsHit: 0, centreBonus: 0,
    landed: false, crashed: false, crashReason: '', landingGrade: '',
    rollout: 0, score: 0, events: [],
    wind: [route.wind[0] * difficulty.windScale,
           route.wind[1] * difficulty.windScale],
    gustPhase: 0,
  };
}

// One physics step. input: {pitch, roll, yaw, throttle, brake} each
// -1..1 (throttle is a delta command), route/difficulty for context.
// Returns the state; notable moments land in state.events for audio/HUD.
export function stepFlight(s, input, route, difficulty, dt) {
  s.events.length = 0;
  if (s.crashed || s.landed) return s;
  s.time += dt;
  s.gustPhase += dt;

  // --- controls ---------------------------------------------------------
  s.throttle = clamp(s.throttle + input.throttle * dt * 0.55, 0, 1);
  if (s.fuel <= 0) { s.fuel = 0; s.engineOut = true; }
  const power = s.engineOut ? 0 : s.throttle;

  const authority = clamp(s.speed / 46, 0.35, 1.15);   // controls bite with airflow
  const targetRoll = input.roll * PLANE.maxBank;
  const rollRate = (input.roll === 0 ? 55 : 95) * authority;
  s.roll += clamp(targetRoll - s.roll, -rollRate * dt, rollRate * dt);

  const pitchRate = 34 * authority;
  s.pitch = clamp(s.pitch + input.pitch * pitchRate * dt, -52, 44);
  if (input.pitch === 0) s.pitch = lerp(s.pitch, s.path, dt * 0.7);

  // Coordinated turn from bank, plus a whisper of rudder.
  const load = 1 / Math.max(0.35, Math.cos(s.roll * DEG));
  const turnRate = (9.81 * Math.tan(s.roll * DEG)) / Math.max(18, s.speed) / DEG;
  s.heading = wrapDeg(s.heading + (turnRate + input.yaw * 7 * authority) * dt);

  // --- energy: thrust vs drag vs gravity --------------------------------
  const thrust = power * 11.5;
  const drag = 0.00155 * s.speed * s.speed + (input.brake ? 3.2 : 0)
             + Math.abs(s.roll) * 0.012;
  s.speed = clamp(s.speed + (thrust - drag - 9.81 * Math.sin(s.path * DEG)) * dt,
                  6, PLANE.maxSpeed + 14);

  // Flight path chases the nose; lift fades below the stall.
  const stallAt = PLANE.stallSpeed * difficulty.stall * Math.sqrt(load);
  const lift = clamp((s.speed - stallAt * 0.72) / (stallAt * 0.5), 0, 1);
  s.stalled = s.speed < stallAt;
  s.buffet = s.stalled ? Math.min(1, s.buffet + dt * 3) : Math.max(0, s.buffet - dt * 2);
  const pathTarget = s.pitch * lift - (1 - lift) * 26;
  s.path = lerp(s.path, pathTarget, dt * (0.55 + authority * 0.8));
  if (s.stalled) s.pitch = lerp(s.pitch, -14, dt * 0.9);   // nose drops, as it should

  // --- move, with wind and gusts -----------------------------------------
  const gust = Math.sin(s.gustPhase * 0.7) * 0.6 + Math.sin(s.gustPhase * 1.9) * 0.35;
  const fwd = forwardVec(s.heading, s.path);
  s.x += (fwd.x * s.speed + s.wind[0] + gust * 0.4) * dt;
  s.z += (fwd.z * s.speed + s.wind[1]) * dt;
  s.y += fwd.y * s.speed * dt;
  s.y = Math.min(s.y, 2400);

  // Fuel burn and engine note follow the throttle.
  if (!s.engineOut) s.fuel = Math.max(0, s.fuel - power * PLANE.fuelBurn * dt * 2.2);

  // --- rings --------------------------------------------------------------
  const ring = route.rings[s.ringIndex];
  if (ring) {
    const dx = s.x - ring[0], dy = s.y - ring[1], dz = s.z - ring[2];
    const dist = Math.hypot(dx, dy, dz);
    const radius = route.ringR * difficulty.ringScale;
    if (dist < radius) {
      const centre = 1 - dist / radius;
      const gained = 1000 + Math.round(500 * centre);
      s.score += gained;
      s.centreBonus += Math.round(500 * centre);
      s.ringsHit += 1;
      s.ringIndex += 1;
      s.events.push({ type: 'ring', gained, centre, left: route.rings.length - s.ringIndex });
    }
  }

  // --- ground -------------------------------------------------------------
  const ground = Math.max(0, groundAt(s.x, s.z));
  const agl = s.y - ground;
  s.agl = agl;
  if (agl <= 1.6) {
    judgeTouchdown(s, route, difficulty, ground);
  }
  return s;
}

// Touchdown: on the strip, aligned, gentle = a landing to grade;
// anything else is damage, a ditching, or the end of the sortie.
export function judgeTouchdown(s, route, difficulty, ground) {
  const loc = runwayLocal(s.x, s.z);
  const sink = -Math.sin(s.path * DEG) * s.speed;      // m/s downward
  const aligned = Math.min(Math.abs(angleDiff(s.heading, RUNWAY.heading)),
                           Math.abs(angleDiff(s.heading, RUNWAY.heading + 180)));
  if (ground <= 0.5) {
    s.crashed = true;
    s.crashReason = 'You ditched in the bay. The letters are soggy, but the fishing boats saw you down safe.';
    s.events.push({ type: 'crash' });
    return s;
  }
  if (!loc.on) {
    if (sink < 3.2 && s.speed < 34 && Math.abs(s.roll) < 14 && ground < 90) {
      s.damage += 34;
      s.y = ground + 6; s.path = Math.max(s.path, 4); s.speed *= 0.82;
      s.events.push({ type: 'bounce', damage: s.damage });
      if (s.damage >= 100) {
        s.crashed = true;
        s.crashReason = 'One bounce too many off the hillside — the Mothwing folds a gear leg and stops in the bracken.';
        s.events.push({ type: 'crash' });
      }
    } else {
      s.crashed = true;
      s.crashReason = sink >= 3.2
        ? 'You arrived at the hillside far too fast downwards. The cargo survived; the undercarriage did not.'
        : 'Rough ground at flying speed. The Mothwing noses over in a shower of turf.';
      s.events.push({ type: 'crash' });
    }
    return s;
  }
  // On the strip: grade by sink, alignment, bank and speed.
  if (sink > 6.5 || Math.abs(s.roll) > 26 || aligned > 34) {
    s.crashed = true;
    s.crashReason = sink > 6.5
      ? 'An arrival more than a landing — the strip crew winced in unison.'
      : 'Sideways on the strip at speed. She ground-loops into the windsock.';
    s.events.push({ type: 'crash' });
    return s;
  }
  s.landed = true;
  s.y = RUNWAY.elev + 1.6;
  const quality = 1 - clamp(sink / 6.5, 0, 1) * 0.55
                    - clamp(aligned / 34, 0, 1) * 0.3
                    - clamp(Math.abs(s.roll) / 26, 0, 1) * 0.15;
  s.landingGrade = quality > 0.86 ? 'Greased it' : quality > 0.68 ? 'Firm and fair'
                 : quality > 0.5 ? 'A thump, but down' : 'Down, somehow';
  s.landingScore = Math.round(600 + 1400 * quality);
  s.score += s.landingScore;
  s.events.push({ type: 'landed', grade: s.landingGrade });
  return s;
}

// Final tally once landed: time vs par, fuel left, damage, difficulty.
export function finalScore(s, route, difficulty) {
  const timeBonus = Math.max(0, Math.round((route.par - s.time) * 14));
  const fuelBonus = Math.round(s.fuel * 9);
  const damagePenalty = Math.round(s.damage * 11);
  const subtotal = s.score + timeBonus + fuelBonus - damagePenalty;
  return {
    rings: s.score - (s.landingScore || 0),
    landing: s.landingScore || 0,
    timeBonus, fuelBonus, damagePenalty,
    total: Math.max(0, Math.round(subtotal * difficulty.scoreMult)),
  };
}

// Guidance to the next ring (or the strip): bearing, distance, height gap.
export function guidance(s, route) {
  const ring = route.rings[s.ringIndex];
  const target = ring
    ? { x: ring[0], y: ring[1], z: ring[2], label: 'Ring ' + (s.ringIndex + 1) }
    : { x: RUNWAY.x, y: RUNWAY.elev + 30, z: RUNWAY.z, label: 'Port Lantern strip' };
  const dx = target.x - s.x, dz = target.z - s.z;
  const bearing = wrapDeg(Math.atan2(dx, -dz) / DEG);
  return {
    ...target,
    bearing,
    turn: angleDiff(bearing, s.heading),
    dist: Math.hypot(dx, dz),
    heightGap: target.y - s.y,
  };
}
