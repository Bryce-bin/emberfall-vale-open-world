// Ambient sound and music, synthesized live with WebAudio oscillators —
// no audio files, nothing loaded. Starts on the first user gesture; M mutes.

let ctx = null, master = null, muted = false, chordTimer = 0, chordStep = 0;

// A slow folk progression in D: D – Bm – G – A, plucked notes over a pad.
const CHORDS = [
  [146.83, 220.0, 293.66, 369.99],
  [123.47, 185.0, 246.94, 293.66],
  [98.0, 196.0, 246.94, 293.66],
  [110.0, 220.0, 277.18, 329.63],
];

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startWind();
  } catch (e) { /* audio is optional decoration */ }
}

function startWind() {
  // Filtered noise = soft wind through the pines
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = last * 0.98 + (Math.random() * 2 - 1) * 0.02; data[i] = last * 3; }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  const gain = ctx.createGain(); gain.gain.value = 0.16;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.07;
  lfo.connect(lfoGain); lfoGain.connect(gain.gain);
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(); lfo.start();
}

function tone(freq, at, dur, vol, type = 'sine') {
  if (!ctx || muted) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(vol, at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(at); osc.stop(at + dur + 0.05);
}

// Called every frame; schedules the next chord when one is due.
export function updateMusic(dt, isDay) {
  if (!ctx || muted) return;
  chordTimer -= dt;
  if (chordTimer > 0) return;
  chordTimer = 4.2;
  const chord = CHORDS[chordStep++ % CHORDS.length];
  const t = ctx.currentTime + 0.05;
  tone(chord[0], t, 4.4, 0.10, 'triangle');            // pad root
  tone(chord[1], t, 4.4, 0.05, 'sine');
  chord.forEach((f, i) => tone(f * 2, t + i * 0.55, 1.6, 0.045, 'triangle')); // plucks
  if (isDay && Math.random() < 0.6) {                  // a distant bird
    const base = 2400 + Math.random() * 900;
    tone(base, t + 1.2, 0.14, 0.018);
    tone(base * 1.18, t + 1.38, 0.12, 0.015);
  }
}

export function playChime(kind) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + 0.02;
  if (kind === 'shard') { tone(1318.5, t, 0.5, 0.09); tone(1975.5, t + 0.09, 0.7, 0.07); }
  else if (kind === 'bell') { tone(392, t, 2.4, 0.14, 'triangle'); tone(587.3, t, 1.8, 0.06); tone(392, t + 0.9, 2.2, 0.1, 'triangle'); }
  else if (kind === 'fanfare') [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.16, 1.1, 0.09, 'triangle'));
  else if (kind === 'splash') tone(180, t, 0.35, 0.05, 'sine');
  else tone(880, t, 0.25, 0.05);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;
