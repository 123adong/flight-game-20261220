// routes.js — the six Windpost mail routes over the Lantern Isles,
// difficulty grades, cargo manifests and medal thresholds.
// Every name, place and parcel here is original to this game.

// Sky palettes per time of day: gradient stops, sun, fog and light tint.
// render.js and hud.js read these; nothing else hard-codes sky colours.
export const SKIES = {
  dawn: {
    label: 'Dawn', sunAz: 96, sunEl: 9,
    sky: ['#2e4a7a', '#7d7fb8', '#e8a37c', '#ffd9a0'],
    fog: [232, 178, 140], sun: '#fff0c8', glow: 'rgba(255,190,110,',
    water: ['#3d6f96', '#7fb0c4'], cloud: '#f6c9b8', cloudShade: '#8d86b8',
    ambient: 0.62, stars: 0.15,
  },
  noon: {
    label: 'Midday', sunAz: 178, sunEl: 58,
    sky: ['#2f7fd0', '#5fb2e8', '#a8dcf2', '#e8f7ee'],
    fog: [178, 222, 240], sun: '#fffbe8', glow: 'rgba(255,250,210,',
    water: ['#1e6f9e', '#4fb3c9'], cloud: '#ffffff', cloudShade: '#bcd9ea',
    ambient: 0.92, stars: 0,
  },
  golden: {
    label: 'Golden hour', sunAz: 262, sunEl: 13,
    sky: ['#3a4a8c', '#8c6bb0', '#e87f5f', '#ffc46b'],
    fog: [240, 178, 128], sun: '#ffe9b0', glow: 'rgba(255,170,80,',
    water: ['#2e5f8a', '#e8a56b'], cloud: '#ffd9b0', cloudShade: '#9678b8',
    ambient: 0.7, stars: 0.05,
  },
  dusk: {
    label: 'Dusk', sunAz: 284, sunEl: 3,
    sky: ['#141c3f', '#3c3468', '#8c4a6b', '#e88a5f'],
    fog: [120, 92, 120], sun: '#ffb37c', glow: 'rgba(255,140,90,',
    water: ['#1c3a5e', '#7a5a7e'], cloud: '#c98aa0', cloudShade: '#4a4478',
    ambient: 0.48, stars: 0.75,
  },
};

// A route: start pose, a chain of sky-rings (x, y, z in metres, world
// centre is 0,0; +x east, +z south), then the home strip at Port Lantern
// for the landing. wind is [east, south] m/s; par is seconds.
export const ROUTES = [
  {
    id: 'first-post', name: 'First Post', cargo: 'a sack of birthday letters',
    brief: 'An easy morning round over the home bay. Learn the Mothwing, thread five wide rings, and bring her home to Port Lantern.',
    sky: 'dawn', wind: [1.5, 0.5], fuel: 100, par: 150, ringR: 46,
    start: [-2600, 420, 1500], heading: 55,
    rings: [[-1900, 430, 950], [-1200, 470, 420], [-520, 430, -80],
            [180, 480, -420], [820, 440, -260]],
  },
  {
    id: 'harbour-run', name: 'Harbour Run', cargo: 'fresh charts for the ferry crews',
    brief: 'Midday over the working harbour: low rings between the headlands, boats below, and a crosswind waiting on final.',
    sky: 'noon', wind: [4, -2], fuel: 92, par: 165, ringR: 40,
    start: [2900, 380, 2100], heading: 318,
    rings: [[2250, 330, 1550], [1600, 290, 1050], [980, 350, 620],
            [420, 300, 180], [-160, 380, -160], [-760, 340, -520]],
  },
  {
    id: 'lantern-festival', name: 'Lantern Festival', cargo: 'paper lanterns for the dusk parade',
    brief: 'Golden hour, and the whole archipelago is lighting up. Seven rings in a lazy S — keep the lanterns uncrushed.',
    sky: 'golden', wind: [-2.5, 1.5], fuel: 88, par: 185, ringR: 38,
    start: [-3200, 520, -1900], heading: 96,
    rings: [[-2450, 500, -1450], [-1750, 560, -900], [-1050, 480, -1150],
            [-380, 540, -650], [320, 470, -900], [980, 530, -480],
            [1600, 460, -120]],
  },
  {
    id: 'medicine-dash', name: 'Medicine Dash', cargo: 'fever medicine for Gull Rock clinic',
    brief: 'A clinic is waiting and the light is going. Fast, low and precise — every second under par is worth real points.',
    sky: 'dusk', wind: [5.5, 2.5], fuel: 78, par: 150, ringR: 34,
    start: [3400, 460, -2400], heading: 235,
    rings: [[2700, 400, -1850], [2050, 340, -1350], [1420, 420, -900],
            [820, 330, -520], [260, 400, -180], [-340, 350, 140],
            [-920, 420, 420]],
  },
  {
    id: 'ridge-weaver', name: 'Ridge Weaver', cargo: 'a surveyor’s brass theodolite',
    brief: 'Thread the high ridges of the north island. Rings hug the rock, the wind spills over the crests, and the strip is far below.',
    sky: 'noon', wind: [-6, -3], fuel: 84, par: 200, ringR: 33,
    start: [-1500, 950, -3600], heading: 140,
    rings: [[-1050, 900, -2950], [-520, 820, -2400], [60, 920, -2050],
            [640, 840, -2350], [1180, 760, -1900], [1650, 680, -1350],
            [2050, 600, -800], [2350, 540, -250]],
  },
  {
    id: 'night-mail', name: 'Night Mail', cargo: 'the last post of the season',
    brief: 'Dusk deepening to night, a thin fuel gauge and nine rings by beacon-light. The full courier’s exam — good luck, pilot.',
    sky: 'dusk', wind: [3, 5], fuel: 66, par: 230, ringR: 30,
    start: [3600, 620, 2600], heading: 292,
    rings: [[2900, 560, 2050], [2220, 640, 1500], [1580, 540, 1020],
            [980, 620, 560], [420, 520, 160], [-180, 600, -220],
            [-760, 510, -560], [-1320, 580, -900], [-1850, 520, -1250]],
  },
];

export const DIFFICULTIES = [
  { id: 'cadet', name: 'Cadet', ringScale: 1.35, windScale: 0.5,
    fuelScale: 1.3, scoreMult: 0.8, stall: 0.85,
    note: 'Wide rings, gentle wind, full tanks' },
  { id: 'pilot', name: 'Pilot', ringScale: 1.0, windScale: 1.0,
    fuelScale: 1.0, scoreMult: 1.0, stall: 1.0,
    note: 'The route as the chart drew it' },
  { id: 'ace', name: 'Ace', ringScale: 0.78, windScale: 1.5,
    fuelScale: 0.85, scoreMult: 1.5, stall: 1.12,
    note: 'Tight rings, hard wind, thin fuel' },
];

// Medal cut-offs as a share of a route's rough maximum score.
export const MEDALS = [
  { name: 'Gold', share: 0.82, colour: '#ffd75e' },
  { name: 'Silver', share: 0.62, colour: '#dfe8f2' },
  { name: 'Bronze', share: 0.42, colour: '#e09a5f' },
];

export function routeMaxScore(route) {
  return route.rings.length * 1500 + 2500 + 1500;
}

export function medalFor(route, score) {
  const share = score / routeMaxScore(route);
  for (const m of MEDALS) if (share >= m.share) return m;
  return null;
}
