// render.js — draws the Lantern Isles and the Mothwing with a hand-rolled
// 3D projection onto canvas 2D: gradient sky and sun, a flat-shaded
// low-poly terrain mesh with fog, glittering sea, villages, boats,
// balloons, sky-rings, a polygon-built mail plane and a lit cockpit.
// No libraries, no image assets — every pixel is computed here.

import { SKIES } from './routes.js';
import {
  GRID_N, GRID_STEP, WORLD, RUNWAY, TREES, HOUSES, BOATS, BALLOONS,
  LIGHTHOUSE, CLOUDS, FLOCKS, groundAt, gridNode, rng,
} from './world.js';
import { clamp, forwardVec } from './flight.js';

const DEG = Math.PI / 180;

// ---- small vector helpers -------------------------------------------------
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x,
});
const norm = (a) => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

// Camera basis from heading/pitch/roll (degrees). Roll banks the horizon.
export function basisFrom(heading, pitch, roll) {
  const fwd = forwardVec(heading, pitch);
  let right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  if (Math.abs(fwd.y) > 0.98) right = { x: 1, y: 0, z: 0 };
  const up0 = cross(right, fwd);
  const c = Math.cos(roll * DEG), s = Math.sin(roll * DEG);
  const rightR = { x: right.x * c - up0.x * s, y: right.y * c - up0.y * s, z: right.z * c - up0.z * s };
  const upR = { x: right.x * s + up0.x * c, y: right.y * s + up0.y * c, z: right.z * s + up0.z * c };
  return { fwd, right: rightR, up: upR };
}

// Chase camera floats behind and above the Mothwing, banking with her
// at half strength; cockpit sits at the pilot's eyes, banking fully.
export function makeCamera(s, mode, time) {
  if (mode === 'cockpit') {
    const b = basisFrom(s.heading, s.pitch, s.roll);
    const pos = {
      x: s.x + b.up.x * 0.62 - b.fwd.x * 0.1,
      y: s.y + b.up.y * 0.62 - b.fwd.y * 0.1,
      z: s.z + b.up.z * 0.62 - b.fwd.z * 0.1,
    };
    return { pos, ...b };
  }
  const back = 13, lift = 3.7;
  const fb = basisFrom(s.heading, s.path * 0.55, 0);
  const buffet = s.buffet * Math.sin(time * 47) * 0.14;
  const pos = {
    x: s.x - fb.fwd.x * back + fb.right.x * 1.05 + buffet,
    y: s.y - fb.fwd.y * back + lift + s.buffet * Math.cos(time * 39) * 0.1,
    z: s.z - fb.fwd.z * back + fb.right.z * 1.05,
  };
  const look = { x: s.x + fb.fwd.x * 22, y: s.y + fb.fwd.y * 22 + 1.0, z: s.z + fb.fwd.z * 22 };
  const fwd = norm(sub(look, pos));
  let right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const up0 = cross(right, fwd);
  const roll = s.roll * 0.52, c = Math.cos(roll * DEG), sn = Math.sin(roll * DEG);
  right = { x: right.x * c - up0.x * sn, y: right.y * c - up0.y * sn, z: right.z * c - up0.z * sn };
  const up = { x: cross(right, fwd).x, y: cross(right, fwd).y, z: cross(right, fwd).z };
  return { pos, fwd, right, up };
}

export function projector(cam, w, h) {
  const f = (h / 2) / Math.tan(31 * DEG);
  const project = (p) => {
    const d = sub(p, cam.pos);
    const cz = dot(d, cam.fwd);
    if (cz < 1.2) return null;
    return {
      x: w / 2 + (f * dot(d, cam.right)) / cz,
      y: h / 2 - (f * dot(d, cam.up)) / cz,
      z: cz, f,
    };
  };
  // Clamped variant for ground polygons that pass under the camera:
  // fills the near-plane hole instead of dropping the whole quad.
  project.near = (p) => {
    const d = sub(p, cam.pos);
    const cz = Math.max(6, dot(d, cam.fwd));
    return {
      x: w / 2 + (f * dot(d, cam.right)) / cz,
      y: h / 2 - (f * dot(d, cam.up)) / cz,
      z: cz, f,
    };
  };
  return project;
}

function sunDir(sky) {
  return forwardVec(sky.sunAz, sky.sunEl);
}

function mixColour(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

// ---- sky, sun, stars -------------------------------------------------------
const STARS = (() => {
  const rand = rng(909), out = [];
  for (let i = 0; i < 220; i++) out.push([rand(), rand() * 0.55, 0.4 + rand() * 1.3]);
  return out;
})();

function drawSky(ctx, w, h, sky, cam, project, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky.sky[0]);
  grad.addColorStop(0.45, sky.sky[1]);
  grad.addColorStop(0.72, sky.sky[2]);
  grad.addColorStop(1, sky.sky[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (sky.stars > 0) {
    ctx.fillStyle = '#ffffff';
    for (const [sx, sy, r] of STARS) {
      ctx.globalAlpha = sky.stars * (0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + sx * 40)));
      ctx.beginPath(); ctx.arc(sx * w, sy * h, r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const sd = sunDir(sky);
  const sp = project({
    x: cam.pos.x + sd.x * 9000, y: cam.pos.y + sd.y * 9000, z: cam.pos.z + sd.z * 9000,
  });
  if (sp && sp.x > -300 && sp.x < w + 300 && sp.y > -300 && sp.y < h + 200) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, 340);
    glow.addColorStop(0, sky.glow + '0.85)');
    glow.addColorStop(0.25, sky.glow + '0.38)');
    glow.addColorStop(1, sky.glow + '0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - 340, sp.y - 340, 680, 680);
    ctx.fillStyle = sky.sun;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 30, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 44, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ---- sea -------------------------------------------------------------------
const SPARKLES = (() => {
  const rand = rng(707), out = [];
  let guard = 9000;
  while (out.length < 900 && guard-- > 0) {
    const x = (rand() - 0.5) * 11000, z = (rand() - 0.5) * 11000;
    if (groundAt(x, z) < -3) out.push({ x, z, seed: rand() * 20 });
  }
  return out;
})();

function drawSea(ctx, w, h, sky, cam, project, time) {
  const corners = [[-9500, -9500], [9500, -9500], [9500, 9500], [-9500, 9500]]
    .map(([dx, dz]) => project({ x: cam.pos.x + dx, y: 0, z: cam.pos.z + dz }))
    .filter(Boolean);
  const grad = ctx.createLinearGradient(0, h * 0.34, 0, h);
  grad.addColorStop(0, sky.water[1]);
  grad.addColorStop(1, sky.water[0]);
  ctx.fillStyle = grad;
  if (corners.length >= 3) {
    ctx.beginPath();
    corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillRect(0, h * 0.4, w, h * 0.6);
  }
  // Sun glitter + wave sparkle on the water near the camera.
  const sd = sunDir(sky);
  ctx.fillStyle = '#ffffff';
  for (const s of SPARKLES) {
    const dx = s.x - cam.pos.x, dz = s.z - cam.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 3400 || dist < 60) continue;
    const p = project({ x: s.x, y: 0.4, z: s.z });
    if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
    const align = Math.max(0, (dx / dist) * sd.x + (dz / dist) * sd.z);
    const tw = 0.5 + 0.5 * Math.sin(time * 2.6 + s.seed * 7);
    ctx.globalAlpha = (0.05 + 0.5 * Math.pow(align, 6)) * tw * clamp(1 - dist / 3400, 0, 1);
    const r = 1 + 2.4 * Math.pow(align, 4) * (p.f / Math.max(60, p.z)) * 8;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 2.2, r * 0.55, 0, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---- terrain mesh ------------------------------------------------------------
function terrainColour(hgt, slope, jitter) {
  // Low-poly island palette: sand, meadow, forest, rock, snowcap.
  let c;
  if (hgt < 1.5) c = [222, 199, 148];
  else if (hgt < 9) c = [214, 190, 132];
  else if (hgt < 70) c = [116, 184, 96];
  else if (hgt < 170) c = [82, 156, 88];
  else if (hgt < 300) c = [64, 128, 84];
  else if (hgt < 470) c = [112, 106, 96];
  else if (hgt < 620) c = [138, 132, 128];
  else c = [238, 242, 246];
  if (slope > 0.62 && hgt > 24) c = mixColour(c, [118, 104, 92], clamp((slope - 0.62) * 2.2, 0, 0.85));
  if (hgt >= 9 && hgt < 48 && slope < 0.3) {
    // Patchwork fields on the flat coastal farmland.
    const fields = [[126, 186, 92], [168, 196, 96], [214, 190, 110], [96, 168, 88]];
    c = fields[Math.floor(jitter * 4) % 4];
  }
  const j = 0.92 + jitter * 0.16;
  return [c[0] * j, c[1] * j, c[2] * j];
}

function drawTerrain(ctx, w, h, sky, cam, project) {
  const sd = sunDir(sky);
  const quads = [];
  const passes = [
    { step: 1, r0: 0, r1: 1250 },
    { step: 2, r0: 1150, r1: 2950 },
    { step: 4, r0: 2850, r1: 6400 },
  ];
  for (const pass of passes) {
    const st = pass.step;
    const iLo = Math.max(0, Math.floor((cam.pos.x - pass.r1 + WORLD / 2) / GRID_STEP / st) * st);
    const iHi = Math.min(GRID_N - st, Math.ceil((cam.pos.x + pass.r1 + WORLD / 2) / GRID_STEP / st) * st);
    const jLo = Math.max(0, Math.floor((cam.pos.z - pass.r1 + WORLD / 2) / GRID_STEP / st) * st);
    const jHi = Math.min(GRID_N - st, Math.ceil((cam.pos.z + pass.r1 + WORLD / 2) / GRID_STEP / st) * st);
    for (let j = jLo; j < jHi; j += st) {
      for (let i = iLo; i < iHi; i += st) {
        const cx = -WORLD / 2 + (i + st / 2) * GRID_STEP;
        const cz = -WORLD / 2 + (j + st / 2) * GRID_STEP;
        const dx = cx - cam.pos.x, dz = cz - cam.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < pass.r0 || dist > pass.r1) continue;
        const a = gridNode(i, j), b = gridNode(i + st, j);
        const c = gridNode(i + st, j + st), d = gridNode(i, j + st);
        const avgH = (a.y + b.y + c.y + d.y) / 4;
        if (avgH < -4) continue;                       // seabed: sea covers it
        const pa = project.near(a), pb = project.near(b), pc = project.near(c), pd = project.near(d);
        const minX = Math.min(pa.x, pb.x, pc.x, pd.x), maxX = Math.max(pa.x, pb.x, pc.x, pd.x);
        const minY = Math.min(pa.y, pb.y, pc.y, pd.y), maxY = Math.max(pa.y, pb.y, pc.y, pd.y);
        if (maxX < -60 || minX > w + 60 || maxY < -60 || minY > h + 60) continue;
        let n = norm(cross(sub(b, a), sub(d, a)));
        if (n.y < 0) n = { x: -n.x, y: -n.y, z: -n.z };
        const slope = 1 - n.y;
        const jitter = ((i * 73856093) ^ (j * 19349663)) % 100 / 100;
        let col = terrainColour(Math.max(avgH, 0.4), slope, Math.abs(jitter));
        const light = sky.ambient + (1 - sky.ambient) * Math.max(0, dot(n, sd)) * 1.15;
        col = [col[0] * light, col[1] * light, col[2] * light];
        const fogT = 1 - Math.exp(-dist / 6400);
        col = mixColour(col, sky.fog, fogT * 0.58);
        quads.push({ depth: (pa.z + pc.z) / 2, pts: [pa, pb, pc, pd], col });
      }
    }
  }
  quads.sort((p, q) => q.depth - p.depth);
  for (const q of quads) {
    ctx.fillStyle = rgb(q.col);
    ctx.beginPath();
    ctx.moveTo(q.pts[0].x, q.pts[0].y);
    ctx.lineTo(q.pts[1].x, q.pts[1].y);
    ctx.lineTo(q.pts[2].x, q.pts[2].y);
    ctx.lineTo(q.pts[3].x, q.pts[3].y);
    ctx.closePath(); ctx.fill();
  }
}

// ---- set dressing: trees, houses, boats, balloons, lighthouse, strip ------
function poly(ctx, pts, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
}

function drawRunway(ctx, sky, project, time, wind) {
  const rad = RUNWAY.heading * DEG;
  const fx = Math.sin(rad), fz = -Math.cos(rad);
  const rx = -fz, rz = fx;
  const P = (along, across, up = 0) => project({
    x: RUNWAY.x + fx * along + rx * across,
    y: RUNWAY.elev + up,
    z: RUNWAY.z + fz * along + rz * across,
  });
  const L = RUNWAY.length / 2, Wd = RUNWAY.width / 2;
  const corners = [P(-L, -Wd), P(L, -Wd), P(L, Wd), P(-L, Wd)];
  if (corners.some((p) => !p)) return;
  poly(ctx, corners, '#3c4148');
  // Apron + taxiway blob beside the strip.
  const apron = [P(-60, Wd), P(190, Wd), P(190, Wd + 90), P(-60, Wd + 90)];
  if (apron.every(Boolean)) poly(ctx, apron, '#565d63');
  // Threshold piano keys, centreline dashes, touchdown marks.
  ctx.fillStyle = '#f4f6f8';
  for (const end of [-1, 1]) {
    for (let k = -2; k <= 2; k++) {
      const bar = [P(end * (L - 26), k * 7 - 2), P(end * (L - 6), k * 7 - 2),
                   P(end * (L - 6), k * 7 + 2), P(end * (L - 26), k * 7 + 2)];
      if (bar.every(Boolean)) poly(ctx, bar, '#f4f6f8');
    }
  }
  for (let a = -L + 60; a < L - 40; a += 56) {
    const dash = [P(a, -1.1), P(a + 30, -1.1), P(a + 30, 1.1), P(a, 1.1)];
    if (dash.every(Boolean)) poly(ctx, dash, 'rgba(244,246,248,0.92)');
  }
  // Edge lights, glowing harder as the light fades.
  const glow = 0.35 + (1 - sky.ambient);
  for (let a = -L; a <= L; a += 62) {
    for (const side of [-1, 1]) {
      const p = P(a, side * (Wd + 3), 1.2);
      if (!p) continue;
      const r = clamp(160 / p.z, 0.8, 3.4);
      ctx.fillStyle = `rgba(255,214,120,${glow})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.1, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    }
  }
  // PAPI lights beside the 09 threshold: white above glide, red below.
  for (let k = 0; k < 4; k++) {
    const p = P(-L + 90, -Wd - 14 - k * 7, 1.4);
    if (!p) continue;
    ctx.fillStyle = k < 2 ? '#ff5a4e' : '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(190 / p.z, 1, 4), 0, 7); ctx.fill();
  }
  // Windsock, streaming with the route wind.
  const base = P(-L + 40, Wd + 26, 0), top = P(-L + 40, Wd + 26, 13);
  if (base && top) {
    ctx.strokeStyle = '#d8dee6'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const wob = Math.sin(time * 3.1) * 2.2;
    const tip = P(-L + 40 + wind[0] * 2.4, Wd + 26 + wind[1] * 2.4, 12 + wob * 0.3);
    if (tip) {
      ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = clamp(320 / top.z, 1.5, 6);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    }
  }
}

function boxFaces(cx, cy, cz, w, h, d, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const corner = (lx, ly, lz) => ({
    x: cx + lx * c - lz * s, y: cy + ly, z: cz + lx * s + lz * c,
  });
  const v = [
    corner(-w/2, 0, -d/2), corner(w/2, 0, -d/2), corner(w/2, 0, d/2), corner(-w/2, 0, d/2),
    corner(-w/2, h, -d/2), corner(w/2, h, -d/2), corner(w/2, h, d/2), corner(-w/2, h, d/2),
  ];
  return { v, faces: [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]] };
}

function drawProps(ctx, w, h, sky, cam, project, time, wind) {
  const items = [];
  const near = (x, z, max) => Math.hypot(x - cam.pos.x, z - cam.pos.z) < max;

  for (const t of TREES) {
    if (!near(t.x, t.z, 2600)) continue;
    const p = project({ x: t.x, y: t.y, z: t.z });
    if (p) items.push({ depth: p.z, draw: () => {
      const s = (15 * t.s * p.f) / p.z;
      if (s < 2) return;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(p.x - s * 0.05, p.y - s * 0.34, s * 0.1, s * 0.34);
      const greens = ['#2e6b3e', '#35784a', '#27603a', '#3f8a52'];
      ctx.fillStyle = greens[Math.floor(t.tone * 4) % 4];
      for (let layer = 0; layer < 3; layer++) {
        const lw = s * (0.62 - layer * 0.15), ly = p.y - s * (0.3 + layer * 0.34);
        ctx.beginPath();
        ctx.moveTo(p.x - lw / 2, ly); ctx.lineTo(p.x + lw / 2, ly);
        ctx.lineTo(p.x, ly - s * 0.52); ctx.closePath(); ctx.fill();
      }
    }});
  }

  for (const house of HOUSES) {
    if (!near(house.x, house.z, 3200)) continue;
    const p = project({ x: house.x, y: house.y, z: house.z });
    if (!p) continue;
    items.push({ depth: p.z, draw: () => {
      const { v, faces } = boxFaces(house.x, house.y, house.z, house.w, house.h, house.d, house.rot);
      const pv = v.map(project);
      if (pv.some((q) => !q)) return;
      const shades = [0.82, 0.68, 0.9, 0.6, 1];
      faces.map((face, fi) => ({ face, fi,
        depth: face.reduce((sum, i) => sum + pv[i].z, 0) / face.length }))
        .sort((a, b) => b.depth - a.depth)
        .forEach(({ face, fi }) => {
          const pts = face.map((i) => pv[i]);
          poly(ctx, pts, fi === 4 ? house.roof : shade(house.wall, shades[fi] * (0.45 + sky.ambient * 0.55)));
        });
      // Pitched roof ridge.
      const ridgeY = house.y + house.h + house.d * 0.32;
      const r1 = project({ x: house.x - Math.cos(house.rot) * house.w / 2, y: ridgeY, z: house.z - Math.sin(house.rot) * house.w / 2 });
      const r2 = project({ x: house.x + Math.cos(house.rot) * house.w / 2, y: ridgeY, z: house.z + Math.sin(house.rot) * house.w / 2 });
      if (r1 && r2) {
        poly(ctx, [pv[4], pv[5], r2, r1], shade(house.roof, 1.08));
        poly(ctx, [pv[7], pv[6], r2, r1], shade(house.roof, 0.72));
      }
      if (sky.ambient < 0.75) {           // windows light up at dusk
        ctx.fillStyle = 'rgba(255,205,110,0.95)';
        const s = clamp(260 / p.z, 0.7, 3);
        ctx.fillRect(p.x - s * 2.2, p.y - s * 3.4, s, s * 1.3);
        ctx.fillRect(p.x + s * 1.4, p.y - s * 3.4, s, s * 1.3);
      }
    }});
  }

  for (const boat of BOATS) {
    const bx = boat.x + Math.sin(boat.heading * DEG) * ((time * boat.speed) % 900 - 450);
    const bz = boat.z - Math.cos(boat.heading * DEG) * ((time * boat.speed) % 900 - 450);
    if (!near(bx, bz, 3800)) continue;
    const p = project({ x: bx, y: 0, z: bz });
    if (!p) continue;
    items.push({ depth: p.z, draw: () => {
      const s = (26 * p.f) / p.z;
      if (s < 2.5) return;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath(); ctx.moveTo(p.x - s * 1.5, p.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      poly(ctx, [{x:p.x-s*0.7,y:p.y},{x:p.x+s*0.7,y:p.y},{x:p.x+s*0.45,y:p.y+s*0.22},{x:p.x-s*0.45,y:p.y+s*0.22}], '#7a4a34');
      poly(ctx, [{x:p.x,y:p.y-s*1.25},{x:p.x,y:p.y-s*0.1},{x:p.x+s*0.62,y:p.y-s*0.1}], boat.sail);
      poly(ctx, [{x:p.x-s*0.06,y:p.y-s*1.1},{x:p.x-s*0.06,y:p.y-s*0.12},{x:p.x-s*0.5,y:p.y-s*0.12}], shade(boat.sail, 0.88));
    }});
  }

  for (const b of BALLOONS) {
    const bx = b.x + Math.sin(time * 0.02 + b.drift) * 240;
    const bz = b.z + Math.cos(time * 0.016 + b.drift) * 240;
    const by = b.y + Math.sin(time * 0.11 + b.drift * 3) * 16;
    if (!near(bx, bz, 6500)) continue;
    const p = project({ x: bx, y: by, z: bz });
    if (!p) continue;
    items.push({ depth: p.z, draw: () => {
      const r = (30 * p.f) / p.z;
      if (r < 2) return;
      for (let stripe = -2; stripe <= 2; stripe++) {
        ctx.fillStyle = `hsl(${b.hue + stripe * 14},72%,${52 + stripe * 5}%)`;
        ctx.beginPath();
        ctx.ellipse(p.x + stripe * r * 0.34, p.y, r * 0.36, r, 0, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(p.x - r * 0.22, p.y + r * 1.18, r * 0.44, r * 0.34);
      ctx.strokeStyle = 'rgba(60,40,25,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.5, p.y + r * 0.8); ctx.lineTo(p.x - r * 0.2, p.y + r * 1.18);
      ctx.moveTo(p.x + r * 0.5, p.y + r * 0.8); ctx.lineTo(p.x + r * 0.2, p.y + r * 1.18);
      ctx.stroke();
    }});
  }

  // Lighthouse with a sweeping beam when the light is low.
  if (near(LIGHTHOUSE.x, LIGHTHOUSE.z, 6000)) {
    const p = project({ x: LIGHTHOUSE.x, y: LIGHTHOUSE.y, z: LIGHTHOUSE.z });
    if (p) items.push({ depth: p.z, draw: () => {
      const s = (64 * p.f) / p.z;
      if (s < 3) return;
      for (let band = 0; band < 5; band++) {
        const bw = s * (0.3 - band * 0.028), by = p.y - band * s * 0.19;
        ctx.fillStyle = band % 2 ? '#f2ede2' : '#c94f42';
        ctx.beginPath();
        ctx.moveTo(p.x - bw / 2, by); ctx.lineTo(p.x + bw / 2, by);
        ctx.lineTo(p.x + bw * 0.44, by - s * 0.19); ctx.lineTo(p.x - bw * 0.44, by - s * 0.19);
        ctx.closePath(); ctx.fill();
      }
      const lampY = p.y - s * 1.02;
      ctx.fillStyle = '#2c3440';
      ctx.fillRect(p.x - s * 0.13, lampY - s * 0.1, s * 0.26, s * 0.14);
      if (sky.ambient < 0.8) {
        const ang = time * 0.45;
        ctx.fillStyle = 'rgba(255,236,170,0.16)';
        ctx.beginPath();
        ctx.moveTo(p.x, lampY);
        ctx.lineTo(p.x + Math.cos(ang) * s * 9, lampY + Math.sin(ang) * s * 1.6 - s * 0.5);
        ctx.lineTo(p.x + Math.cos(ang) * s * 9, lampY + Math.sin(ang) * s * 1.6 + s * 0.9);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffeeb0';
        ctx.beginPath(); ctx.arc(p.x, lampY, Math.max(1.6, s * 0.07), 0, 7); ctx.fill();
      }
    }});
  }

  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) item.draw();

  // Birds: little flapping chevrons orbiting their anchor.
  ctx.strokeStyle = 'rgba(30,40,55,0.75)';
  for (const flock of FLOCKS) {
    for (let k = 0; k < flock.n; k++) {
      const a = time * 0.07 + flock.phase + k * 0.16;
      const bx = flock.x + Math.cos(a) * flock.r + k * 9;
      const bz = flock.z + Math.sin(a) * flock.r + k * 5;
      const p = project({ x: bx, y: flock.y + Math.sin(time + k) * 4, z: bz });
      if (!p || p.z > 2600) continue;
      const s = clamp(340 / p.z, 1.2, 7);
      const flap = Math.sin(time * 7 + k * 1.7) * s * 0.55;
      ctx.lineWidth = Math.max(1, s * 0.22);
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y - flap);
      ctx.quadraticCurveTo(p.x - s * 0.3, p.y + s * 0.3, p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 0.3, p.x + s, p.y - flap);
      ctx.stroke();
    }
  }
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255);
  const g = clamp(((n >> 8) & 255) * f, 0, 255);
  const b = clamp((n & 255) * f, 0, 255);
  return `rgb(${r|0},${g|0},${b|0})`;
}

// Clouds wrap in a 9 km tile around the camera so the sky never empties.
function drawClouds(ctx, sky, cam, project, time) {
  const drawn = [];
  for (const c of CLOUDS) {
    let dx = c.x - cam.pos.x, dz = c.z - cam.pos.z;
    dx -= Math.round(dx / 9000) * 9000;
    dz -= Math.round(dz / 9000) * 9000;
    const p = project({ x: cam.pos.x + dx, y: c.y, z: cam.pos.z + dz });
    if (!p || p.z > 8200) continue;
    drawn.push({ c, p });
  }
  drawn.sort((a, b) => b.p.z - a.p.z);
  for (const { c, p } of drawn) {
    const s = (c.s * p.f) / p.z;
    if (s < 6) continue;
    const alpha = clamp(0.85 - p.z / 9000, 0.1, 0.62) * clamp((p.z - 520) / 950, 0, 1);
    for (let k = 0; k < c.puffs; k++) {
      const off = (k - (c.puffs - 1) / 2) * s * 0.42;
      const lift = Math.sin(c.seed + k * 2.1) * s * 0.1;
      const r = s * (0.34 - Math.abs(k - (c.puffs - 1) / 2) * 0.045);
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = sky.cloudShade;
      ctx.beginPath(); ctx.ellipse(p.x + off, p.y - lift + r * 0.3, r * 1.18, r * 0.72, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sky.cloud;
      ctx.beginPath(); ctx.ellipse(p.x + off, p.y - lift, r * 1.18, r * 0.78, 0, 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ---- sky-rings ---------------------------------------------------------------
function drawRings(ctx, route, difficulty, s, project, time) {
  const radius = route.ringR * difficulty.ringScale;
  const from = Math.max(0, s.ringIndex - 1);
  const to = Math.min(route.rings.length - 1, s.ringIndex + 3);
  for (let idx = to; idx >= from; idx--) {
    const ring = route.rings[idx];
    const prev = idx === 0 ? route.start : route.rings[idx - 1];
    const next = idx === route.rings.length - 1
      ? [RUNWAY.x, RUNWAY.elev + 60, RUNWAY.z] : route.rings[idx + 1];
    const axis = norm({ x: next[0] - prev[0], y: next[1] - prev[1], z: next[2] - prev[2] });
    let u = norm(cross(axis, { x: 0, y: 1, z: 0 }));
    if (Math.hypot(u.x, u.y, u.z) < 0.1) u = { x: 1, y: 0, z: 0 };
    const v = cross(u, axis);
    const isNext = idx === s.ringIndex;
    const passed = idx < s.ringIndex;
    const pulse = isNext ? 1 + Math.sin(time * 3.4) * 0.035 : 1;
    const R = radius * pulse;
    const centre = { x: ring[0], y: ring[1], z: ring[2] };
    const pc = project(centre);
    if (!pc) continue;

    // Beacon pillar so the next ring reads from kilometres away.
    if (isNext) {
      const groundY = Math.max(0, groundAt(ring[0], ring[2]));
      const pb = project({ x: ring[0], y: groundY, z: ring[2] });
      if (pb) {
        const grad = ctx.createLinearGradient(0, pc.y, 0, pb.y);
        grad.addColorStop(0, 'rgba(255,205,80,0.34)');
        grad.addColorStop(1, 'rgba(255,205,80,0)');
        ctx.fillStyle = grad;
        const bw = clamp(9000 / pc.z, 2, 26);
        ctx.fillRect(pc.x - bw / 2, pc.y, bw, pb.y - pc.y);
      }
    }

    const outer = [], inner = [];
    const SEG = 44;
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      const dir = {
        x: u.x * Math.cos(a) + v.x * Math.sin(a),
        y: u.y * Math.cos(a) + v.y * Math.sin(a),
        z: u.z * Math.cos(a) + v.z * Math.sin(a),
      };
      outer.push(project({ x: centre.x + dir.x * R, y: centre.y + dir.y * R, z: centre.z + dir.z * R }));
      inner.push(project({ x: centre.x + dir.x * R * 0.84, y: centre.y + dir.y * R * 0.84, z: centre.z + dir.z * R * 0.84 }));
    }
    if (outer.some((p) => !p) || inner.some((p) => !p)) continue;

    const colour = passed ? '90,220,140' : isNext ? '255,196,64' : '64,205,220';
    // Glow pass, then the band itself.
    ctx.beginPath();
    outer.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    inner.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = `rgba(${colour},${passed ? 0.25 : 0.16})`;
    ctx.fill('evenodd');
    ctx.save();
    ctx.shadowColor = `rgba(${colour},0.9)`;
    ctx.shadowBlur = isNext ? 14 : 7;
    ctx.strokeStyle = `rgba(${colour},${passed ? 0.5 : 0.95})`;
    ctx.lineWidth = clamp(3400 / pc.z, 1.4, 6);
    ctx.beginPath();
    outer.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = clamp(1800 / pc.z, 0.8, 3);
    ctx.beginPath();
    inner.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.stroke();
    ctx.restore();

    // Rotating chevrons on the next ring say "through here".
    if (isNext && pc.z < 2400) {
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      for (let k = 0; k < 6; k++) {
        const pt = outer[(k * 7 + Math.floor(time * 5)) % outer.length];
        const cs = clamp(2400 / pc.z, 1.8, 6);
        ctx.beginPath(); ctx.arc(pt.x, pt.y, cs, 0, 7); ctx.fill();
      }
      const label = 'RING ' + (idx + 1);
      ctx.font = `700 ${clamp(15000 / pc.z, 11, 21)}px "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,26,38,0.55)';
      const tw = ctx.measureText(label).width + 18;
      const ly = pc.y - clamp(56000 / pc.z, 16, 150);
      ctx.beginPath(); ctx.roundRect(pc.x - tw / 2, ly - 13, tw, 24, 7); ctx.fill();
      ctx.fillStyle = '#ffe2a0';
      ctx.fillText(label, pc.x, ly + 4);
    }
  }
}

// ---- the Mothwing herself ----------------------------------------------------
// Local axes: x right, y up, z toward the tail (nose at z = -2.6).
// Cream fuselage, teal belly, coral wing with a cream stripe, roundel fin.
function planePolygons(s, time) {
  const polys = [];
  const add = (pts, colour, flat = false) => polys.push({ pts, colour, flat });

  // Fuselage: octagonal sections from spinner to tailpost.
  const sections = [
    { z: -2.55, r: 0.30 }, { z: -2.1, r: 0.52 }, { z: -1.1, r: 0.60 },
    { z: 0.1, r: 0.62 }, { z: 1.3, r: 0.48 }, { z: 2.4, r: 0.28 }, { z: 3.15, r: 0.10 },
  ];
  const ringPt = (sec, k) => {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    return [Math.cos(a) * sec.r, Math.sin(a) * sec.r * 0.94 + 0.06, sec.z];
  };
  for (let i = 0; i < sections.length - 1; i++) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const top = Math.sin(a + Math.PI / 8) > 0.25;
      const belly = Math.sin(a + Math.PI / 8) < -0.45;
      const colour = belly ? '#17707e' : top ? '#f6ecd8' : '#e9dcc0';
      add([ringPt(sections[i], k), ringPt(sections[i], k + 1),
           ringPt(sections[i + 1], k + 1), ringPt(sections[i + 1], k)], colour);
    }
  }
  // Coral cheatline along the flank.
  for (const side of [-1, 1]) {
    add([[side * 0.60, 0.10, -1.5], [side * 0.62, 0.10, 0.4],
         [side * 0.40, 0.08, 1.9], [side * 0.20, 0.06, 2.7]], '#e4572e', true);
  }
  // Canopy: glossy dark glass with a sky streak.
  const canopy = [
    [-0.34, 0.52, -0.85], [0.34, 0.52, -0.85], [0.40, 0.78, -0.25],
    [0.36, 0.80, 0.55], [-0.36, 0.80, 0.55], [-0.40, 0.78, -0.25],
  ];
  add([canopy[0], canopy[1], canopy[2], canopy[5]], '#274b63', true);
  add([canopy[5], canopy[2], canopy[3], canopy[4]], '#1d3d54', true);
  add([canopy[1], canopy[0], canopy[4], canopy[3]], '#16303f', true);
  add([[-0.20, 0.79, -0.30], [-0.02, 0.81, -0.30], [-0.02, 0.81, 0.45], [-0.20, 0.79, 0.45]],
      'rgba(190,230,250,0.75)', true);

  // High wing with dihedral, coral top, cream stripe, teal tips.
  const wing = (side) => {
    const root = [side * 0.3, 0.86, -0.72], tip = [side * 5.6, 1.28, -0.55];
    const rootB = [side * 0.3, 0.86, 0.95], tipB = [side * 5.6, 1.28, 0.62];
    const mid = [side * 3.4, 1.10, -0.64], midB = [side * 3.4, 1.10, 0.78];
    const stripe = [side * 4.35, 1.18, -0.60], stripeB = [side * 4.35, 1.18, 0.71];
    add([root, mid, midB, rootB], '#e4572e');
    add([mid, stripe, stripeB, midB], '#f6ecd8');
    add([stripe, tip, tipB, stripeB], '#17707e');
    add([rootB, midB, [midB[0], midB[1] - 0.13, midB[2]], [rootB[0], rootB[1] - 0.13, rootB[2]]], '#b53f20');
    // Lift struts down to the fuselage.
    add([[side * 0.42, -0.28, -0.35], [side * 0.50, -0.28, -0.18],
         [side * 2.5, 1.0, -0.42], [side * 2.5, 1.0, -0.58]], '#8c97a3', true);
    add([[side * 0.42, -0.28, 0.55], [side * 0.50, -0.28, 0.70],
         [side * 2.5, 1.0, 0.55], [side * 2.5, 1.0, 0.40]], '#8c97a3', true);
  };
  wing(-1); wing(1);

  // Tail feathers with a roundel on the fin.
  add([[-1.85, 0.30, 2.55], [1.85, 0.30, 2.55], [1.65, 0.30, 3.25], [-1.65, 0.30, 3.25]], '#e4572e');
  add([[0, 0.28, 2.15], [0, 1.45, 2.75], [0, 1.42, 3.28], [0, 0.28, 3.28]], '#17707e', true);
  add([[0.03, 0.72, 2.62], [0.03, 1.22, 2.82], [0.03, 1.20, 3.16], [0.03, 0.72, 3.16]], '#f6ecd8', true);
  add([[-0.03, 0.72, 2.62], [-0.03, 1.22, 2.82], [-0.03, 1.20, 3.16], [-0.03, 0.72, 3.16]], '#f6ecd8', true);

  // Fixed gear with spatted wheels.
  for (const side of [-1, 1]) {
    add([[side * 0.35, -0.35, -0.55], [side * 0.85, -1.28, -0.45],
         [side * 0.92, -1.28, -0.30], [side * 0.45, -0.35, -0.35]], '#6e7a86', true);
    add([[side * 0.80, -1.05, -0.78], [side * 0.98, -1.05, -0.78],
         [side * 0.98, -1.52, -0.05], [side * 0.80, -1.52, -0.05]], '#e4572e', true);
  }
  add([[-0.05, -0.05, 3.0], [0.05, -0.05, 3.0], [0.05, -0.42, 3.3], [-0.05, -0.42, 3.3]], '#6e7a86', true);
  return polys;
}

function drawPlane(ctx, s, sky, project, time) {
  const b = basisFrom(s.heading, s.pitch, s.roll);
  const toWorld = ([lx, ly, lz]) => ({
    x: s.x + b.right.x * lx + b.up.x * ly - b.fwd.x * lz,
    y: s.y + b.right.y * lx + b.up.y * ly - b.fwd.y * lz,
    z: s.z + b.right.z * lx + b.up.z * ly - b.fwd.z * lz,
  });
  const sd = sunDir(sky);
  const drawn = [];
  for (const p of planePolygons(s, time)) {
    const world = p.pts.map(toWorld);
    const screen = world.map(project);
    if (screen.some((q) => !q)) continue;
    let colour = p.colour;
    if (!p.flat && colour.startsWith('#')) {
      let n = norm(cross(sub(world[1], world[0]), sub(world[2], world[0])));
      const light = 0.42 + sky.ambient * 0.5 + Math.max(0, dot(n, sd)) * 0.55;
      colour = shade(colour, clamp(light, 0.35, 1.35));
    }
    drawn.push({ depth: screen.reduce((sum, q) => sum + q.z, 0) / screen.length, screen, colour });
  }
  drawn.sort((a, c) => c.depth - a.depth);
  for (const d of drawn) poly(ctx, d.screen, d.colour);

  // Propeller: translucent disc, two blurred blades, coral spinner.
  const hub = project(toWorld([0, 0.06, -2.72]));
  if (hub) {
    const r = (1.32 * hub.f) / hub.z;
    ctx.fillStyle = 'rgba(220,232,240,0.13)';
    ctx.beginPath(); ctx.ellipse(hub.x, hub.y, r, r * 0.96, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(240,248,255,0.35)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(hub.x, hub.y, r, r * 0.96, 0, 0, 7); ctx.stroke();
    const spin = time * (6 + s.throttle * 46);
    ctx.strokeStyle = 'rgba(52,44,38,0.55)';
    ctx.lineWidth = Math.max(2, r * 0.13);
    ctx.beginPath();
    ctx.moveTo(hub.x - Math.cos(spin) * r, hub.y - Math.sin(spin) * r * 0.96);
    ctx.lineTo(hub.x + Math.cos(spin) * r, hub.y + Math.sin(spin) * r * 0.96);
    ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(hub.x, hub.y, Math.max(2.4, r * 0.16), 0, 7); ctx.fill();
  }

  // Navigation lights + tail strobe.
  const lightAt = (local, colour, on = true) => {
    if (!on) return;
    const p = project(toWorld(local));
    if (!p) return;
    ctx.fillStyle = colour;
    ctx.shadowColor = colour; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
  };
  lightAt([-5.6, 1.28, 0.05], '#ff4a4a');
  lightAt([5.6, 1.28, 0.05], '#3aff7a');
  lightAt([0, 0.35, 3.3], '#ffffff', (time % 1.4) < 0.09);

  // Wingtip vapour when she is working hard in a turn.
  if (Math.abs(s.roll) > 34 && s.speed > 44) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2.4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const back = k * 2.6;
        const p = project({
          x: s.x + b.right.x * side * 5.6 - b.fwd.x * back,
          y: s.y + b.right.y * side * 5.6 - b.fwd.y * back + k * 0.16,
          z: s.z + b.right.z * side * 5.6 - b.fwd.z * back,
        });
        if (!p) break;
        if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }
}

// ---- cockpit overlay: cowling, prop arc, lit instrument panel --------------
function gauge(ctx, x, y, r, label, drawFace) {
  ctx.fillStyle = '#141a24';
  ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3d4a5c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.stroke();
  const face = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
  face.addColorStop(0, '#232f42'); face.addColorStop(1, '#0d1320');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  drawFace(x, y, r);
  ctx.fillStyle = '#ffd98a';
  ctx.font = `600 ${Math.max(9, r * 0.3)}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.72);
}

function needle(ctx, x, y, r, frac, colour = '#ffb347') {
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = colour; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * r * 0.18, y - Math.sin(a) * r * 0.18);
  ctx.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = '#e8eef6';
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
}

function ticks(ctx, x, y, r, n, colour = '#9fb6cc') {
  ctx.strokeStyle = colour; ctx.lineWidth = 1.6;
  for (let k = 0; k <= n; k++) {
    const a = Math.PI * 0.75 + (k / n) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
}

export function drawCockpit(ctx, w, h, s, time) {
  // Engine cowling + spinning prop arc ahead of the windscreen.
  const cx = w / 2;
  ctx.fillStyle = 'rgba(228,87,46,0.96)';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.905, w * 0.108, h * 0.115, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(246,236,216,0.96)';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.895, w * 0.08, h * 0.088, 0, Math.PI, 0);
  ctx.fill();
  const spin = time * (6 + s.throttle * 46);
  ctx.strokeStyle = 'rgba(40,34,30,0.4)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(spin) * w * 0.115, h * 0.78 - Math.sin(spin) * h * 0.14);
  ctx.lineTo(cx + Math.cos(spin) * w * 0.115, h * 0.78 + Math.sin(spin) * h * 0.14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(230,240,248,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(cx, h * 0.78, w * 0.12, h * 0.145, 0, 0, 7); ctx.stroke();

  // Panel with six lit gauges.
  const panelY = h - 148;
  const grad = ctx.createLinearGradient(0, panelY, 0, h);
  grad.addColorStop(0, '#2a3444'); grad.addColorStop(1, '#131a26');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, panelY + 34);
  ctx.quadraticCurveTo(w / 2, panelY - 26, w, panelY + 34);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 34);
  ctx.quadraticCurveTo(w / 2, panelY - 26, w, panelY + 34);
  ctx.stroke();

  const gy = panelY + 66, gr = 42;
  const knots = s.speed * 1.944;
  gauge(ctx, cx - 330, gy, gr, 'KNOTS', (x, y, r) => { ticks(ctx, x, y, r, 9); needle(ctx, x, y, r, knots / 180); });
  gauge(ctx, cx - 198, gy, gr, 'ALT FT', (x, y, r) => {
    ticks(ctx, x, y, r, 10);
    needle(ctx, x, y, r, (s.y * 3.281 % 1000) / 1000);
    needle(ctx, x, y, r * 0.62, (s.y * 3.281) / 10000, '#7fd8e8');
  });
  gauge(ctx, cx - 66, gy, gr, 'HORIZON', (x, y, r) => {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r - 2, 0, 7); ctx.clip();
    ctx.translate(x, y); ctx.rotate(-s.roll * DEG);
    const off = clamp(s.path, -30, 30) * r * 0.022;
    ctx.fillStyle = '#3f7fbf'; ctx.fillRect(-r, -r + off, r * 2, r - off);
    ctx.fillStyle = '#8a5a34'; ctx.fillRect(-r, off, r * 2, r);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-r, off - 1, r * 2, 2);
    ctx.restore();
    ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.55, y); ctx.lineTo(x - r * 0.18, y); ctx.lineTo(x, y + 5);
    ctx.lineTo(x + r * 0.18, y); ctx.lineTo(x + r * 0.55, y);
    ctx.stroke();
  });
  gauge(ctx, cx + 66, gy, gr, 'HEADING', (x, y, r) => {
    ctx.fillStyle = '#cfe2f2';
    ctx.font = `700 ${r * 0.34}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    const card = ['N', 'E', 'S', 'W'];
    for (let k = 0; k < 4; k++) {
      const a = (k * 90 - s.heading) * DEG - Math.PI / 2;
      ctx.fillText(card[k], x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68 + 5);
    }
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.9); ctx.lineTo(x - 6, y - r * 0.68); ctx.lineTo(x + 6, y - r * 0.68);
    ctx.closePath(); ctx.fill();
  });
  gauge(ctx, cx + 198, gy, gr, 'CLIMB', (x, y, r) => {
    ticks(ctx, x, y, r, 8);
    const vs = Math.sin(s.path * DEG) * s.speed;
    needle(ctx, x, y, r, 0.5 + clamp(vs / 18, -0.5, 0.5), '#7fe8a8');
  });
  gauge(ctx, cx + 330, gy, gr, 'FUEL', (x, y, r) => {
    ticks(ctx, x, y, r, 4, s.fuel < 18 ? '#ff7a6b' : '#9fb6cc');
    needle(ctx, x, y, r, s.fuel / 100, s.fuel < 18 ? '#ff5a4e' : '#ffb347');
  });

  // Yoke + throttle quadrant silhouettes.
  ctx.strokeStyle = '#0d1119'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 128, h - 4); ctx.quadraticCurveTo(cx - 132, h - 52, cx - 96, h - 58);
  ctx.moveTo(cx + 128, h - 4); ctx.quadraticCurveTo(cx + 132, h - 52, cx + 96, h - 58);
  ctx.stroke();
  ctx.fillStyle = '#0d1119';
  ctx.beginPath(); ctx.roundRect(cx - 40, h - 34, 80, 24, 9); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MOTHWING', cx, h - 17);

  // Canopy frame pillars.
  ctx.strokeStyle = 'rgba(16,22,32,0.92)'; ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(-6, h); ctx.quadraticCurveTo(w * 0.07, h * 0.42, w * 0.2, -8);
  ctx.moveTo(w + 6, h); ctx.quadraticCurveTo(w * 0.93, h * 0.42, w * 0.8, -8);
  ctx.stroke();
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(w * 0.2, -4); ctx.quadraticCurveTo(w / 2, h * 0.045, w * 0.8, -4);
  ctx.stroke();
}

// ---- scene orchestration -----------------------------------------------------
// scene: { s, route, difficulty, skyKey, time, camMode, wind }
export function renderScene(ctx, w, h, scene) {
  const sky = SKIES[scene.skyKey];
  const cam = makeCamera(scene.s, scene.camMode, scene.time);
  const project = projector(cam, w, h);
  drawSky(ctx, w, h, sky, cam, project, scene.time);
  drawSea(ctx, w, h, sky, cam, project, scene.time);
  drawTerrain(ctx, w, h, sky, cam, project);
  drawRunway(ctx, sky, project, scene.time, scene.wind || [0, 0]);
  drawProps(ctx, w, h, sky, cam, project, scene.time, scene.wind || [0, 0]);
  drawClouds(ctx, sky, cam, project, scene.time);
  if (scene.route) drawRings(ctx, scene.route, scene.difficulty, scene.s, project, scene.time);
  if (scene.camMode !== 'cockpit') drawPlane(ctx, scene.s, sky, project, scene.time);
  else drawCockpit(ctx, w, h, scene.s, scene.time);
  return { cam, project };
}
