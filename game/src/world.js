// world.js — the Lantern Isles: a seeded heightfield archipelago with
// bays, ridges, villages, boats, balloons and the Port Lantern strip.
// Pure data + maths (no canvas), so flight.js and tests can share it.

export const WORLD = 15000;          // metres across, centred on 0,0
export const SEA = 0;                // water level

// The home strip: a grass-and-gravel runway on the south shore of the
// main island, heading 090/270. Landing judgement reads this rectangle.
export const RUNWAY = {
  x: 1400, z: 900, heading: 35, length: 700, width: 58, elev: 14,
  name: 'Port Lantern · 04',
};

// Island seeds: centre, radius, peak height, ruggedness. The main island
// (first) carries the runway and the town; the rest are scenery + hazards.
const ISLANDS = [
  { x: 900,   z: 500,   r: 2300, h: 330, rough: 0.55 },
  { x: -2100, z: -600,  r: 1900, h: 520, rough: 0.8 },
  { x: 600,   z: -2700, r: 2100, h: 760, rough: 1.0 },
  { x: -3400, z: 1900,  r: 1500, h: 380, rough: 0.7 },
  { x: 3600,  z: -1500, r: 1600, h: 460, rough: 0.75 },
  { x: 3100,  z: 2700,  r: 1400, h: 300, rough: 0.6 },
  { x: -900,  z: 3300,  r: 1700, h: 350, rough: 0.65 },
  { x: -4200, z: -2600, r: 1300, h: 560, rough: 0.9 },
  { x: 4700,  z: 600,   r: 1100, h: 260, rough: 0.55 },
  { x: -1200, z: -4300, r: 1200, h: 640, rough: 0.95 },
  { x: 2400,  z: -4300, r: 1000, h: 420, rough: 0.8 },
  { x: -5000, z: 400,   r: 900,  h: 300, rough: 0.7 },
];

// Deterministic RNG (mulberry32) so every pilot flies the same isles.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Value-noise fbm over a hashed lattice — the island texture.
function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x, z) {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.13 + 7, z * 2.13 + 3) * 0.28
       + vnoise(x * 4.7 + 13, z * 4.7 + 9) * 0.17;
}

// Analytic terrain height (metres). Islands are gaussian domes carved by
// fbm; the runway apron is flattened; the seabed falls away offshore.
export function terrainHeight(x, z) {
  let h = -26;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 > 4) continue;
    const dome = Math.exp(-d2 * 1.9);
    const carve = 0.45 + isl.rough * fbm(x / 620 + isl.x * 0.001, z / 620);
    h = Math.max(h, isl.h * dome * carve - 14);
  }
  // Flatten the Port Lantern apron so the strip sits on honest ground.
  const rRad = (RUNWAY.heading * Math.PI) / 180;
  const rdx = x - RUNWAY.x, rdz = z - RUNWAY.z;
  const rx = (rdx * Math.sin(rRad) - rdz * Math.cos(rRad)) / 1180;
  const rz = (rdx * Math.cos(rRad) + rdz * Math.sin(rRad)) / 540;
  const rd = rx * rx + rz * rz;
  if (rd < 1) {
    const t = Math.min(1, Math.max(0, (rd - 0.3) / 0.7));
    const blend = t * t * (3 - 2 * t);
    h = RUNWAY.elev * (1 - blend) + h * blend;
  }
  return h;
}

// Precomputed grid for fast bilinear sampling + the render mesh.
export const GRID_N = 241;
export const GRID_STEP = WORLD / (GRID_N - 1);
const grid = new Float32Array(GRID_N * GRID_N);
for (let j = 0; j < GRID_N; j++) {
  for (let i = 0; i < GRID_N; i++) {
    grid[j * GRID_N + i] = terrainHeight(
      -WORLD / 2 + i * GRID_STEP, -WORLD / 2 + j * GRID_STEP);
  }
}

export function groundAt(x, z) {
  const gx = Math.min(GRID_N - 1.001, Math.max(0, (x + WORLD / 2) / GRID_STEP));
  const gz = Math.min(GRID_N - 1.001, Math.max(0, (z + WORLD / 2) / GRID_STEP));
  const i = Math.floor(gx), j = Math.floor(gz);
  const fx = gx - i, fz = gz - j, n = GRID_N;
  const a = grid[j * n + i], b = grid[j * n + i + 1];
  const c = grid[(j + 1) * n + i], d = grid[(j + 1) * n + i + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function gridNode(i, j) {
  return {
    x: -WORLD / 2 + i * GRID_STEP,
    z: -WORLD / 2 + j * GRID_STEP,
    y: grid[j * GRID_N + i],
  };
}

// Is (x,z) on the runway rectangle? Returns along/across offsets too.
export function runwayLocal(x, z) {
  const rad = (RUNWAY.heading * Math.PI) / 180;
  const fx = Math.sin(rad), fz = -Math.cos(rad);   // along-strip unit
  const dx = x - RUNWAY.x, dz = z - RUNWAY.z;
  const along = dx * fx + dz * fz;
  const across = dx * -fz + dz * fx;
  return {
    along, across,
    on: Math.abs(along) <= RUNWAY.length / 2 &&
        Math.abs(across) <= RUNWAY.width / 2,
  };
}

// ---- Set dressing, placed once from the seed ---------------------------

function scatter(count, seed, accept) {
  const rand = rng(seed), out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const x = (rand() - 0.5) * (WORLD - 1200);
    const z = (rand() - 0.5) * (WORLD - 1200);
    const y = groundAt(x, z);
    const item = accept(x, z, y, rand);
    if (item) out.push(item);
  }
  return out;
}

// Pine trees on gentle green slopes (billboarded by the renderer).
export const TREES = scatter(2300, 101, (x, z, y, rand) => {
  if (y < 6 || y > 300) return null;
  if (Math.abs(groundAt(x + 40, z) - y) > 16) return null;
  if (runwayLocal(x, z).on) return null;
  return { x, z, y, s: 0.75 + rand() * 0.9, tone: rand() };
});

// Three villages of little houses with lit windows at dusk.
const VILLAGES = [
  { x: 1050, z: 950, n: 34, name: 'Port Lantern' },
  { x: -1950, z: -250, n: 22, name: 'Gull Rock' },
  { x: 3350, z: -1250, n: 18, name: 'Saltmarsh' },
  { x: -3250, z: 2150, n: 16, name: 'Ember Cove' },
];
export const HOUSES = [];
{
  const rand = rng(202);
  for (const v of VILLAGES) {
    for (let k = 0; k < v.n; k++) {
      const a = rand() * Math.PI * 2, d = 40 + rand() * 330;
      const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
      const y = groundAt(x, z);
      if (y < 3 || y > 180) continue;
      HOUSES.push({
        x, z, y, w: 11 + rand() * 9, d: 10 + rand() * 8,
        h: 7 + rand() * 5, rot: rand() * Math.PI,
        wall: ['#f2e3c8', '#e8cfae', '#dfe8dd', '#f0d4c0'][k % 4],
        roof: ['#b5523c', '#8c4a3a', '#5f7a72', '#a8643c'][k % 4],
      });
    }
  }
}

// Sailboats working the channels; renderer animates them slowly.
export const BOATS = scatter(26, 303, (x, z, y, rand) => {
  if (y > -6) return null;
  return { x, z, heading: rand() * 360, speed: 3 + rand() * 4,
           sail: ['#ffffff', '#ffd9a0', '#ffb3a0', '#bfe3f2'][Math.floor(rand() * 4)] };
});

// Hot-air balloons drifting over the bay — pure joy, mild hazard-free.
export const BALLOONS = scatter(7, 404, (x, z, y, rand) => ({
  x, z, y: 380 + rand() * 320, drift: rand() * Math.PI * 2,
  hue: [8, 36, 160, 205, 275, 330, 95][Math.floor(rand() * 7)],
}));

// The Gull Rock lighthouse, beam sweeping at dusk.
export const LIGHTHOUSE = { x: -2680, z: 320 };
LIGHTHOUSE.y = Math.max(4, groundAt(LIGHTHOUSE.x, LIGHTHOUSE.z));

// Cloud puffs: positions in a tile that wraps around the camera.
export const CLOUDS = (() => {
  const rand = rng(505), out = [];
  for (let i = 0; i < 72; i++) {
    out.push({
      x: (rand() - 0.5) * 9000, z: (rand() - 0.5) * 9000,
      y: 820 + rand() * 460, s: 80 + rand() * 170, puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return out;
})();

// Bird flocks: anchor points the renderer orbits with flapping wings.
export const FLOCKS = scatter(6, 606, (x, z, y, rand) => ({
  x, z, y: Math.max(120, y + 90 + rand() * 160),
  r: 160 + rand() * 220, phase: rand() * Math.PI * 2, n: 7 + Math.floor(rand() * 6),
}));
