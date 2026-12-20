// audio.js — every sound is synthesized with WebAudio: the Mothwing's
// little radial engine, slipstream wind, ring chimes, stall horn,
// touchdown thump and a gentle harbour-music pad. No audio files.

let ctx = null, master = null, engine = null, wind = null, musicTimer = null;
export let muted = false;

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.85;
  master.connect(ctx.destination);
  startEngine();
  startWind();
  return true;
}

export function unlockAudio() { ensure(); }

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.85;
  return muted;
}

// Engine: two detuned saws through a lowpass, pitch following throttle,
// plus a puttering amplitude wobble so it sounds like a small radial.
function startEngine() {
  const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
  const osc2 = ctx.createOscillator(); osc2.type = 'square';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2.2;
  const gain = ctx.createGain(); gain.gain.value = 0;
  const wobble = ctx.createOscillator(); wobble.frequency.value = 11;
  const wobbleGain = ctx.createGain(); wobbleGain.gain.value = 0.012;
  wobble.connect(wobbleGain); wobbleGain.connect(gain.gain);
  osc1.connect(filter); osc2.connect(filter);
  filter.connect(gain); gain.connect(master);
  osc1.start(); osc2.start(); wobble.start();
  engine = { osc1, osc2, filter, gain, wobble };
}

// Wind: looped filtered noise, gain and brightness following airspeed.
function startWind() {
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {           // pinkish noise
    const white = Math.random() * 2 - 1;
    last = last * 0.94 + white * 0.06;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = 700; filter.Q.value = 0.55;
  const gain = ctx.createGain(); gain.gain.value = 0;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start();
  wind = { filter, gain };
}

// Called every frame while flying; silent on menus.
export function updateFlightAudio(throttle, speed, stalled, flying) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  const rpm = flying ? 34 + throttle * 74 + speed * 0.12 : 0;
  engine.osc1.frequency.setTargetAtTime(rpm, t, 0.09);
  engine.osc2.frequency.setTargetAtTime(rpm * 1.5 + 2, t, 0.09);
  engine.wobble.frequency.setTargetAtTime(7 + throttle * 13, t, 0.1);
  engine.filter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
  engine.gain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0, t, 0.12);
  wind.gain.gain.setTargetAtTime(flying ? Math.min(0.16, speed * 0.0016) : 0, t, 0.15);
  wind.filter.frequency.setTargetAtTime(420 + speed * 11, t, 0.15);
  if (stalled && flying) stallHorn();
}

let lastHorn = 0;
function stallHorn() {
  const now = performance.now();
  if (now - lastHorn < 620) return;
  lastHorn = now;
  tone(392, 0.34, 'square', 0.045, 370);
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (!ensure()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(); osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

export function ringChime(centre) {
  // A little major arpeggio; dead-centre rings ring higher and longer.
  const base = centre > 0.72 ? 880 : 659;
  tone(base, 0.5, 'sine', 0.14);
  tone(base * 1.25, 0.55, 'sine', 0.12, null, 0.07);
  tone(base * 1.5, 0.8, 'sine', 0.13, null, 0.14);
  if (centre > 0.72) tone(base * 2, 1.0, 'triangle', 0.1, null, 0.22);
}

export function uiClick() { tone(740, 0.07, 'triangle', 0.07, 620); }
export function uiHover() { tone(980, 0.04, 'sine', 0.025); }

export function touchdownThump(firm) {
  tone(firm ? 68 : 92, 0.42, 'sine', 0.3, 40);
  tone(180, 0.18, 'triangle', 0.08, 90);
}

export function crashNoise() {
  if (!ensure()) return;
  const len = ctx.sampleRate * 0.7;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
  }
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1600, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.65);
  const gain = ctx.createGain(); gain.gain.value = 0.5;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start();
  tone(55, 0.8, 'sine', 0.32, 32);
}

export function fanfare(medal) {
  const notes = medal ? [523, 659, 784, 1047] : [523, 659, 784];
  notes.forEach((n, i) => tone(n, 0.7, 'triangle', 0.13, null, i * 0.13));
}

// Harbour music: a slow, sparse pad in C major pentatonic under menus
// and results. Starts on first user gesture, stops while flying.
const PAD_CHORDS = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
let padStep = 0;
export function startMusic() {
  if (!ensure() || musicTimer) return;
  const play = () => {
    const chord = PAD_CHORDS[padStep++ % PAD_CHORDS.length];
    chord.forEach((f) => tone(f, 3.6, 'triangle', 0.028));
    tone(chord[0] * 2, 2.4, 'sine', 0.016, null, 0.4);
  };
  play();
  musicTimer = setInterval(play, 3400);
}
export function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}
