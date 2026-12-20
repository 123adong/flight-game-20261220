// hud.js — everything drawn over the 3D view: speed/altitude tapes,
// compass ribbon, artificial horizon, minimap, warnings, guidance,
// coach hints, and the title / help / pause / results / crash screens.
// Buttons are returned as hit-boxes for main.js to wire to the mouse.

import { ROUTES, DIFFICULTIES, SKIES, medalFor } from './routes.js';
import { RUNWAY, groundAt } from './world.js';
import { clamp, wrapDeg } from './flight.js';

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const INK = '#eaf4fb', DIM = '#9fc3d8', AMBER = '#ffb347', CYAN = '#5fe3f0';
const PANEL = 'rgba(10,20,34,0.62)', EDGE = 'rgba(140,200,230,0.35)';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PANEL;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}

// ---- in-flight HUD -----------------------------------------------------------
function speedTape(ctx, x, y, h, knots) {
  panel(ctx, x, y, 74, h);
  const mid = y + h / 2, pxPerKt = 2.6;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, 74, h, 10); ctx.clip();
  for (let kt = 0; kt <= 200; kt += 10) {
    const ty = mid - (kt - knots) * pxPerKt;
    if (ty < y + 6 || ty > y + h - 24) continue;
    const major = kt % 20 === 0;
    ctx.strokeStyle = kt < 47 ? '#ff7a6b' : DIM;
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + (major ? 34 : 44), ty); ctx.lineTo(x + 58, ty); ctx.stroke();
    if (major) text(ctx, String(kt), x + 30, ty + 5, 14, kt < 47 ? '#ff9a8a' : INK, 'right');
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(x + 74, mid - 9); ctx.lineTo(x + 60, mid); ctx.lineTo(x + 74, mid + 9);
  ctx.closePath(); ctx.fill();
  panel(ctx, x - 2, mid - 17, 62, 34, 7);
  text(ctx, String(Math.round(knots)), x + 52, mid + 8, 23, '#ffffff', 'right', 800);
  text(ctx, 'KNOTS', x + 37, y + h - 9, 11, DIM, 'center', 700);
}

function altTape(ctx, x, y, h, feet, aglFt) {
  panel(ctx, x, y, 84, h);
  const mid = y + h / 2, pxPerFt = 0.16;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, 84, h, 10); ctx.clip();
  const lo = Math.floor((feet - h / pxPerFt / 2) / 100) * 100;
  for (let ft = lo; ft < feet + h / pxPerFt / 2 + 100; ft += 100) {
    if (ft < 0) continue;
    const ty = mid - (ft - feet) * pxPerFt;
    const major = ft % 500 === 0;
    ctx.strokeStyle = DIM; ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 14, ty); ctx.lineTo(x + (major ? 38 : 28), ty); ctx.stroke();
    if (major) text(ctx, String(ft), x + 42, ty + 5, 14, INK, 'left');
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(x, mid - 9); ctx.lineTo(x + 14, mid); ctx.lineTo(x, mid + 9);
  ctx.closePath(); ctx.fill();
  panel(ctx, x + 16, mid - 17, 70, 34, 7);
  text(ctx, String(Math.round(feet)), x + 80, mid + 8, 22, '#ffffff', 'right', 800);
  if (aglFt < 700) {
    text(ctx, 'AGL ' + Math.max(0, Math.round(aglFt)) + ' FT', x + 42, y + h - 9, 12,
         aglFt < 260 ? '#ff9a8a' : AMBER, 'center', 800);
  } else {
    text(ctx, 'ALT FT', x + 42, y + h - 9, 11, DIM, 'center', 700);
  }
}

function compass(ctx, w, heading, guide) {
  const cw = 460, x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 46);
  const pxPerDeg = 3.4;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, cw, 46, 10); ctx.clip();
  for (let d = -80; d <= 80; d += 5) {
    const deg = wrapDeg(Math.round((heading + d) / 5) * 5);
    const tx = w / 2 + (deg === wrapDeg(heading) ? 0 : 0) +
      ((wrapDeg(deg - heading + 180) - 180) * pxPerDeg);
    if (tx < x + 6 || tx > x + cw - 6) continue;
    const card = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    if (card) text(ctx, card, tx, y + 30, 17, card.length === 1 ? '#ffffff' : DIM, 'center', 800);
    else if (deg % 30 === 0) text(ctx, String(deg / 10).padStart(2, '0'), tx, y + 30, 13, DIM, 'center');
    else {
      ctx.strokeStyle = DIM; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(tx, y + 26); ctx.lineTo(tx, y + 36); ctx.stroke();
    }
  }
  if (guide) {   // gold bug marking the way to the next ring / strip
    const tx = w / 2 + clamp(guide.turn, -64, 64) * pxPerDeg;
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath();
    ctx.moveTo(tx, y + 40); ctx.lineTo(tx - 7, y + 28); ctx.lineTo(tx + 7, y + 28);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 2); ctx.lineTo(w / 2 + 8, y + 2); ctx.lineTo(w / 2, y + 14);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 34, y + 48, 68, 30, 7);
  text(ctx, String(Math.round(wrapDeg(heading))).padStart(3, '0') + '°',
       w / 2, y + 70, 19, '#ffffff', 'center', 800);
}

function horizon(ctx, x, y, r, s) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-s.roll * Math.PI / 180);
  const off = clamp(s.path, -32, 32) * r * 0.024;
  const skyG = ctx.createLinearGradient(0, -r, 0, off);
  skyG.addColorStop(0, '#2f6fb4'); skyG.addColorStop(1, '#7fc4e8');
  ctx.fillStyle = skyG; ctx.fillRect(-r * 1.5, -r * 1.5 + off, r * 3, r * 1.5);
  const gndG = ctx.createLinearGradient(0, off, 0, r);
  gndG.addColorStop(0, '#9a6a3c'); gndG.addColorStop(1, '#5f4023');
  ctx.fillStyle = gndG; ctx.fillRect(-r * 1.5, off, r * 3, r * 1.5);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 1.5, off - 1.2, r * 3, 2.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = off - deg * r * 0.024, lw = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-lw, ly); ctx.lineTo(lw, ly); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x, y + 6);
  ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.62, y);
  ctx.stroke();
}

function bar(ctx, x, y, w, frac, colour, label, value) {
  text(ctx, label, x, y - 4, 11, DIM, 'left', 700);
  text(ctx, value, x + w, y - 4, 11, INK, 'right', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 9, 4); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(4, w * clamp(frac, 0, 1)), 9, 4); ctx.fill();
}

function minimap(ctx, x, y, size, s, route) {
  panel(ctx, x, y, size, size + 24);
  const scale = size / 11500;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 8); ctx.clip();
  ctx.fillStyle = '#17456b'; ctx.fillRect(x, y, size, size);
  // Land blobs sampled once from the real heightfield, then cached.
  for (const cell of minimapLand()) {
    ctx.fillStyle = cell.colour;
    ctx.fillRect(mx(cell.x) - 2.4, mz(cell.z) - 2.4, 5, 5);
  }
  // Route line + rings.
  if (route) {
    ctx.strokeStyle = 'rgba(95,227,240,0.75)'; ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(mx(route.start[0]), mz(route.start[2]));
    for (const r of route.rings) ctx.lineTo(mx(r[0]), mz(r[2]));
    ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.z));
    ctx.stroke(); ctx.setLineDash([]);
    route.rings.forEach((r, i) => {
      ctx.fillStyle = i < s.ringIndex ? '#57dc8c' : i === s.ringIndex ? '#ffd75e' : CYAN;
      ctx.beginPath(); ctx.arc(mx(r[0]), mz(r[2]), i === s.ringIndex ? 5 : 3.4, 0, 7); ctx.fill();
    });
  }
  ctx.save();
  ctx.translate(mx(RUNWAY.x), mz(RUNWAY.z));
  ctx.rotate(RUNWAY.heading * Math.PI / 180);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-1.6, -8, 3.2, 16);
  ctx.restore();
  // Own ship: a little arrow on heading.
  ctx.save();
  ctx.translate(mx(s.x), mz(s.z));
  ctx.rotate(s.heading * Math.PI / 180);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.4, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.4, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'LANTERN ISLES', x + size / 2, y + size + 17, 11, DIM, 'center', 700);
}

let landCache = null;
function minimapLand() {
  if (landCache) return landCache;
  landCache = [];
  for (let j = 0; j < 46; j++) {
    for (let i = 0; i < 46; i++) {
      const wx = -5750 + i * 250, wz = -5750 + j * 250;
      const hgt = groundAt(wx, wz);
      if (hgt <= 0) continue;
      landCache.push({ x: wx, z: wz,
        colour: hgt > 320 ? '#8d9299' : hgt > 120 ? '#4d8a5a' : '#6fae6d' });
    }
  }
  return landCache;
}

export function drawHUD(ctx, w, h, view) {
  const { s, route, guide, coach, flash, muted, camMode } = view;
  const knots = s.speed * 1.944;
  const feet = s.y * 3.281;
  const aglFt = (s.y - Math.max(0, groundAt(s.x, s.z))) * 3.281;

  compass(ctx, w, s.heading, guide);
  speedTape(ctx, 18, h / 2 - 150, 300, knots);
  altTape(ctx, w - 102, h / 2 - 150, 300, feet, aglFt);

  // Score block, top-left.
  panel(ctx, 18, 14, 238, route ? 104 : 76);
  text(ctx, route ? route.name.toUpperCase() : 'FREE FLIGHT', 34, 40, 15, AMBER, 'left', 800);
  text(ctx, 'SCORE ' + s.score.toLocaleString('en-US'), 34, 68, 21, '#ffffff', 'left', 800);
  if (route) {
    text(ctx, `Rings ${s.ringsHit}/${route.rings.length}   ·   ${fmtTime(s.time)} / par ${fmtTime(route.par)}`,
         34, 94, 14, DIM);
  } else {
    text(ctx, fmtTime(s.time) + ' aloft — land at Port Lantern when ready', 34, 94 - 26 + 26, 13, DIM);
  }

  // Guidance block, top-right.
  if (guide) {
    panel(ctx, w - 256, 14, 238, 104);
    text(ctx, guide.label.toUpperCase(), w - 34, 40, 15, '#ffd75e', 'right', 800);
    const distTxt = guide.dist > 950
      ? (guide.dist / 1000).toFixed(1) + ' km' : Math.round(guide.dist) + ' m';
    text(ctx, distTxt + (Math.abs(guide.turn) > 8
      ? (guide.turn > 0 ? '  ·  turn right ' : '  ·  turn left ') + Math.round(Math.abs(guide.turn)) + '°'
      : '  ·  straight ahead'), w - 34, 68, 16, INK, 'right', 700);
    text(ctx, (guide.heightGap > 25 ? 'climb ' + Math.round(guide.heightGap) + ' m'
      : guide.heightGap < -25 ? 'descend ' + Math.round(-guide.heightGap) + ' m'
      : 'height is good') + '   ·   wind ' +
      Math.round(Math.hypot(s.wind[0], s.wind[1]) * 1.944) + ' kt',
      w - 34, 94, 13.5, DIM, 'right');
  }

  // Centre reticle + velocity marker.
  const cx = w / 2, cy = h / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 15, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  const vx = cx + clamp(-guide?.turn || 0, -1, 1) * 0;   // (kept centred; arrow below guides)
  void vx;
  // Off-screen / far target arrow around the reticle.
  if (guide && Math.abs(guide.turn) > 14) {
    const a = (guide.turn > 0 ? 0 : Math.PI) + clamp(guide.heightGap, -300, 300) * -0.0006;
    const ax = cx + Math.cos(a) * 86, ay = cy + Math.sin(a) * 86;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(guide.turn > 0 ? 0 : Math.PI);
    ctx.fillStyle = 'rgba(255,215,94,0.92)';
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-3, 0); ctx.lineTo(-8, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Bottom-left: horizon + engine bars (hidden in cockpit, panel shows them).
  if (camMode !== 'cockpit') {
    panel(ctx, 18, h - 196, 252, 178);
    horizon(ctx, 92, h - 108, 58, s);
    const vs = Math.sin(s.path * Math.PI / 180) * s.speed;
    text(ctx, (vs >= 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(vs * 196.85)) + ' ft/min',
         92, h - 30, 13, vs < -6 ? '#ff9a8a' : DIM, 'center', 700);
    bar(ctx, 166, h - 158, 88, s.throttle, AMBER, 'THR', Math.round(s.throttle * 100) + '%');
    bar(ctx, 166, h - 116, 88, s.fuel / 100, s.fuel < 18 ? '#ff5a4e' : '#57dc8c',
        'FUEL', Math.round(s.fuel) + '%');
    bar(ctx, 166, h - 74, 88, 1 - s.damage / 100, s.damage > 55 ? '#ff5a4e' : CYAN,
        'HULL', Math.round(100 - s.damage) + '%');
  }

  minimap(ctx, w - 212, h - 240, 194, s, route);

  // Warnings, centre-top under the compass.
  const warnings = [];
  if (s.stalled) warnings.push(['STALL — nose down, add power', '#ff5a4e']);
  else if (aglFt < 240 && Math.sin(s.path * Math.PI / 180) * s.speed < -4.5)
    warnings.push(['TERRAIN — pull up', '#ff5a4e']);
  if (s.engineOut) warnings.push(['ENGINE OUT — glide for the strip', '#ff5a4e']);
  else if (s.fuel < 15) warnings.push(['LOW FUEL', AMBER]);
  if (s.damage > 60) warnings.push(['AIRFRAME DAMAGED', AMBER]);
  warnings.forEach(([msg, colour], i) => {
    const blink = colour === '#ff5a4e' && Math.floor(performance.now() / 380) % 2 === 0;
    panel(ctx, w / 2 - 190, 128 + i * 40, 380, 34, 8);
    text(ctx, (blink ? '⚠ ' : '') + msg, w / 2, 151 + i * 40, 16, colour, 'center', 800);
  });

  // Ring flash + coach hint.
  if (flash && flash.until > performance.now()) {
    const a = clamp((flash.until - performance.now()) / 900, 0, 1);
    ctx.globalAlpha = a;
    text(ctx, flash.text, w / 2, h * 0.2, 34, '#ffd75e', 'center', 800);
    if (flash.sub) text(ctx, flash.sub, w / 2, h * 0.2 + 30, 17, INK, 'center', 700);
    ctx.globalAlpha = 1;
  }
  if (coach) {
    panel(ctx, w / 2 - 330, h - 58, 660, 40, 10);
    text(ctx, coach, w / 2, h - 32, 16.5, INK, 'center', 600);
  }
  text(ctx, (muted ? 'M sound off · ' : '') + 'H help · C camera · Esc pause',
       w - 18, h - 8, 11.5, 'rgba(190,220,240,0.75)', 'right');
}

// ---- menu screens --------------------------------------------------------------
function button(ctx, buttons, id, x, y, w, h, label, opts = {}) {
  const hover = opts.hoverId === id;
  ctx.fillStyle = opts.primary
    ? (hover ? '#ff8a4d' : '#e4572e')
    : (hover ? 'rgba(70,130,170,0.85)' : 'rgba(16,34,54,0.82)');
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 11); ctx.fill();
  ctx.strokeStyle = hover ? '#ffd98a' : EDGE; ctx.lineWidth = hover ? 2.2 : 1.3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 11); ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + (opts.size || 18) * 0.36,
       opts.size || 18, '#ffffff', 'center', 800);
  buttons.push({ id, x, y, w, h });
}

function wrapText(ctx, str, x, y, maxW, size, colour, lineH, align = 'left') {
  ctx.font = `600 ${size}px ${FONT}`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, colour, align);
      line = word; yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, colour, align);
  return yy;
}

// Title screen over the live demo flight: logo, route cards, difficulty.
export function drawTitle(ctx, w, h, view) {
  const { selected, difficulty, best, hoverId } = view;
  const buttons = [];
  const shadeG = ctx.createLinearGradient(0, 0, 0, h);
  shadeG.addColorStop(0, 'rgba(8,16,30,0.42)');
  shadeG.addColorStop(0.55, 'rgba(8,16,30,0.08)');
  shadeG.addColorStop(1, 'rgba(8,16,30,0.55)');
  ctx.fillStyle = shadeG; ctx.fillRect(0, 0, w, h);

  text(ctx, '✈  WINDPOST', w / 2, 86, 64, '#ffffff', 'center', 800);
  text(ctx, 'L A N T E R N   I S L E S   C O U R I E R', w / 2, 122, 19, '#ffd98a', 'center', 700);
  text(ctx, 'Fly the mail through the sky-rings of the archipelago, then land her home at Port Lantern.',
       w / 2, 150, 16.5, INK, 'center', 600);

  // Route cards, 3 x 2.
  const cardW = 372, cardH = 148, gap = 18;
  const startX = w / 2 - (cardW * 3 + gap * 2) / 2, startY = 176;
  ROUTES.forEach((route, i) => {
    const x = startX + (i % 3) * (cardW + gap);
    const y = startY + Math.floor(i / 3) * (cardH + gap);
    const isSel = i === selected;
    ctx.fillStyle = isSel ? 'rgba(24,52,80,0.92)' : 'rgba(10,22,38,0.78)';
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 13); ctx.fill();
    ctx.strokeStyle = isSel ? '#ffd75e' : (hoverId === 'route' + i ? '#8fd0ea' : EDGE);
    ctx.lineWidth = isSel ? 2.6 : 1.3;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 13); ctx.stroke();
    text(ctx, (i + 1) + '. ' + route.name, x + 18, y + 32, 21, '#ffffff', 'left', 800);
    text(ctx, SKIES[route.sky].label, x + cardW - 18, y + 32, 13.5, AMBER, 'right', 700);
    text(ctx, 'Cargo: ' + route.cargo, x + 18, y + 56, 13.5, CYAN, 'left', 600);
    wrapText(ctx, route.brief, x + 18, y + 78, cardW - 36, 13, DIM, 17);
    const windKt = Math.round(Math.hypot(route.wind[0], route.wind[1]) * 1.944);
    text(ctx, `${route.rings.length} rings · par ${fmtTime(route.par)} · wind ${windKt} kt`,
         x + 18, y + cardH - 14, 13, INK, 'left', 700);
    const b = best[route.id];
    if (b) {
      const medal = medalFor(route, b);
      text(ctx, (medal ? '● ' + medal.name + '  ' : '') + 'best ' + b.toLocaleString('en-US'),
           x + cardW - 18, y + cardH - 14, 13, medal ? medal.colour : DIM, 'right', 800);
    }
    buttons.push({ id: 'route' + i, x, y, w: cardW, h: cardH });
  });

  // Difficulty + actions row.
  const rowY = startY + (cardH + gap) * 2 + 8;
  text(ctx, 'GRADE', startX + 2, rowY + 6, 12, DIM, 'left', 800);
  DIFFICULTIES.forEach((d, i) => {
    const x = startX + i * 150;
    const isSel = d.id === difficulty;
    ctx.fillStyle = isSel ? '#e4572e' : 'rgba(16,34,54,0.85)';
    ctx.beginPath(); ctx.roundRect(x, rowY + 14, 138, 44, 10); ctx.fill();
    ctx.strokeStyle = isSel ? '#ffd98a' : EDGE; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(x, rowY + 14, 138, 44, 10); ctx.stroke();
    text(ctx, d.name, x + 69, rowY + 43, 18, '#ffffff', 'center', 800);
    buttons.push({ id: 'diff' + i, x, y: rowY + 14, w: 138, h: 44 });
  });
  const diff = DIFFICULTIES.find((d) => d.id === difficulty);
  text(ctx, diff.note + ' · score ×' + diff.scoreMult, startX + 2, rowY + 82, 13.5, DIM);

  button(ctx, buttons, 'fly', w / 2 + 120, rowY + 10, 252, 58,
         '▶  FLY ' + ROUTES[selected].name.toUpperCase(),
         { primary: true, hoverId, size: 18 });
  button(ctx, buttons, 'free', w / 2 + 388, rowY + 10, 190, 58, 'Free Flight', { hoverId, size: 17 });
  button(ctx, buttons, 'help', w / 2 + 120, rowY + 78, 252, 42, 'How to fly (H)', { hoverId, size: 15 });
  button(ctx, buttons, 'sound', w / 2 + 388, rowY + 78, 190, 42,
         view.muted ? 'Sound: off (M)' : 'Sound: on (M)', { hoverId, size: 15 });
  text(ctx, 'Arrows / WASD fly · Shift/Ctrl throttle · Space brake · C camera · H help · M mute',
       w / 2, h - 16, 13.5, 'rgba(220,240,250,0.9)', 'center', 600);
  return buttons;
}

export function drawHelp(ctx, w, h, hoverId) {
  const buttons = [];
  ctx.fillStyle = 'rgba(6,12,22,0.72)'; ctx.fillRect(0, 0, w, h);
  const bw = 780, bh = 560, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 16);
  text(ctx, 'HOW TO FLY THE MOTHWING', w / 2, y + 52, 27, '#ffffff', 'center', 800);
  const rows = [
    ['↑ / W  ·  ↓ / S', 'Climb / descend (nose up / down)'],
    ['← →  or  A / D', 'Bank left / right — bank is how she turns'],
    ['Q / E', 'Rudder, for lining up the strip'],
    ['Shift / Ctrl  (or + / −)', 'Throttle up / down — watch the fuel gauge'],
    ['Mouse', 'Move to steer gently, wheel for throttle, click menus'],
    ['Space', 'Air brake — handy on final approach'],
    ['C', 'Chase view ⇄ cockpit with lit instruments'],
    ['R  ·  Esc  ·  M', 'Restart route · pause · mute'],
  ];
  rows.forEach(([keys, what], i) => {
    const ry = y + 100 + i * 36;
    text(ctx, keys, x + 52, ry, 16.5, '#ffd98a', 'left', 800);
    text(ctx, what, x + 330, ry, 16, INK, 'left', 600);
  });
  const tips = [
    'Thread each gold ring in order — dead centre pays up to +500.',
    'Slow + steep = stall: the horn sounds, the nose drops. Dive to recover.',
    'Fuel is finite and wind is real: the compass gold bug points at your goal.',
    'Land on the Port Lantern strip, aligned and gentle, for the big bonus.',
    'Hard arrivals bend the airframe; three bad bounces end the sortie.',
  ];
  tips.forEach((tip, i) => text(ctx, '•  ' + tip, x + 52, y + 408 + i * 27, 15, DIM));
  button(ctx, buttons, 'close', w / 2 - 110, y + bh - 66, 220, 48, 'Back to the sky',
         { primary: true, hoverId, size: 17 });
  return buttons;
}

export function drawPause(ctx, w, h, hoverId) {
  const buttons = [];
  ctx.fillStyle = 'rgba(6,12,22,0.6)'; ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 230, h / 2 - 190, 460, 380, 16);
  text(ctx, 'PAUSED', w / 2, h / 2 - 118, 34, '#ffffff', 'center', 800);
  text(ctx, 'The Mothwing holds her circle over the bay.', w / 2, h / 2 - 84, 15, DIM, 'center');
  button(ctx, buttons, 'resume', w / 2 - 150, h / 2 - 52, 300, 52, 'Resume flight',
         { primary: true, hoverId });
  button(ctx, buttons, 'restart', w / 2 - 150, h / 2 + 14, 300, 52, 'Restart route', { hoverId });
  button(ctx, buttons, 'quit', w / 2 - 150, h / 2 + 80, 300, 52, 'Back to route board', { hoverId });
  return buttons;
}

export function drawResults(ctx, w, h, view) {
  const { route, s, tally, medal, isBest, hoverId } = view;
  const buttons = [];
  ctx.fillStyle = 'rgba(6,12,22,0.45)'; ctx.fillRect(0, 0, w, h);
  const bw = 620, bh = 540, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 16);
  text(ctx, '✉  DELIVERED', w / 2, y + 58, 36, '#ffffff', 'center', 800);
  text(ctx, `${route.name} — ${route.cargo}, safe and dry.`, w / 2, y + 90, 15.5, DIM, 'center');
  if (medal) {
    ctx.fillStyle = medal.colour;
    ctx.beginPath(); ctx.arc(w / 2, y + 142, 30, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(30,24,10,0.85)';
    ctx.font = `800 30px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('✈', w / 2, y + 153);
    text(ctx, medal.name.toUpperCase() + ' MEDAL', w / 2, y + 198, 18, medal.colour, 'center', 800);
  }
  const rows = [
    [`Rings ${s.ringsHit}/${route.rings.length} (centre bonus +${s.centreBonus})`, tally.rings],
    [`Landing — ${s.landingGrade}`, tally.landing],
    [`Time ${fmtTime(s.time)} vs par ${fmtTime(route.par)}`, tally.timeBonus],
    [`Fuel remaining ${Math.round(s.fuel)}%`, tally.fuelBonus],
    [`Airframe damage ${Math.round(s.damage)}%`, -tally.damagePenalty],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 240 + i * 34;
    text(ctx, label, x + 56, ry, 16.5, INK);
    text(ctx, (value >= 0 ? '+' : '') + value.toLocaleString('en-US'),
         x + bw - 56, ry, 16.5, value >= 0 ? '#7fe8a8' : '#ff9a8a', 'right', 800);
  });
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x + 56, y + 416); ctx.lineTo(x + bw - 56, y + 416); ctx.stroke();
  text(ctx, 'TOTAL', x + 56, y + 452, 20, DIM, 'left', 800);
  text(ctx, tally.total.toLocaleString('en-US') + (isBest ? '   ★ new best' : ''),
       x + bw - 56, y + 454, 27, '#ffd75e', 'right', 800);
  button(ctx, buttons, 'again', w / 2 - 252, y + bh - 72, 240, 52, 'Fly it again',
         { primary: true, hoverId });
  button(ctx, buttons, 'board', w / 2 + 12, y + bh - 72, 240, 52, 'Route board', { hoverId });
  return buttons;
}

export function drawCrash(ctx, w, h, view) {
  const { s, hoverId } = view;
  const buttons = [];
  ctx.fillStyle = 'rgba(20,8,8,0.5)'; ctx.fillRect(0, 0, w, h);
  const bw = 620, bh = 400, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 16);
  text(ctx, 'SORTIE OVER', w / 2, y + 62, 34, '#ffb3a0', 'center', 800);
  wrapText(ctx, s.crashReason, w / 2, y + 108, bw - 110, 16.5, INK, 24, 'center');
  text(ctx, `Rings threaded: ${s.ringsHit}   ·   time aloft ${fmtTime(s.time)}   ·   score ${s.score.toLocaleString('en-US')}`,
       w / 2, y + 196, 15.5, DIM, 'center', 700);
  text(ctx, 'The harbour crew will fish out the mail. The Mothwing will fly again.',
       w / 2, y + 230, 14.5, DIM, 'center');
  button(ctx, buttons, 'again', w / 2 - 252, y + bh - 84, 240, 54, 'Try again',
         { primary: true, hoverId });
  button(ctx, buttons, 'board', w / 2 + 12, y + bh - 84, 240, 54, 'Route board', { hoverId });
  return buttons;
}
