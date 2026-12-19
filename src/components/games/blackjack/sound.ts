/** Kumarhane sesleri: tamamen Web Audio ile üretilir, ses dosyası gerekmez. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let noise: AudioBuffer | null = null;
let ambient: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

function loadMuted() {
  try { muted = localStorage.getItem('bj-muted') === '1'; } catch { /* yoksay */ }
}
if (typeof window !== 'undefined') loadMuted();

function ac() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function unlockAudio() { ac(); }
export function isMuted() { return muted; }
export function setMuted(v: boolean) {
  muted = v;
  try { localStorage.setItem('bj-muted', v ? '1' : '0'); } catch { /* yoksay */ }
  if (master && ctx) master.gain.setTargetAtTime(v ? 0 : 0.9, ctx.currentTime, 0.02);
}

function burst(freq: number, q: number, dur: number, vol: number, at = 0, type: BiquadFilterType = 'bandpass') {
  const c = ac();
  if (!c || !master || !noise || muted) return;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.5;
  const f = c.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain();
  const t = c.currentTime + at;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 1.2, dur + 0.05);
}

function tone(freq: number, dur: number, vol: number, at = 0, type: OscillatorType = 'sine', slideTo?: number) {
  const c = ac();
  if (!c || !master || muted) return;
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  /** Kart kayması. */
  card(at = 0) { burst(2600, 0.7, 0.11, 0.35, at); burst(900, 0.6, 0.07, 0.18, at + 0.02); },
  flip(at = 0) { burst(3400, 1.2, 0.07, 0.3, at); burst(1200, 0.8, 0.05, 0.15, at + 0.04); },
  /** Fiş tıkırtısı. */
  chip(at = 0) {
    tone(2300 + Math.random() * 400, 0.06, 0.18, at, 'triangle');
    tone(1500 + Math.random() * 300, 0.09, 0.12, at + 0.012, 'sine');
    burst(5200, 2, 0.04, 0.22, at, 'highpass');
  },
  chips() { for (let i = 0; i < 5; i++) sfx.chip(i * 0.055); },
  shuffle() { for (let i = 0; i < 12; i++) burst(1800 + (i % 3) * 500, 0.5, 0.09, 0.22, i * 0.07); },
  turn() { tone(880, 0.12, 0.14, 0, 'sine'); tone(1320, 0.18, 0.1, 0.09, 'sine'); },
  tick() { tone(1000, 0.04, 0.08, 0, 'square'); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 0.16, i * 0.09, 'triangle')); sfx.chips(); },
  blackjack() {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { tone(f, 0.5, 0.16, i * 0.08, 'triangle'); tone(f * 2, 0.3, 0.05, i * 0.08, 'sine'); });
    for (let i = 0; i < 8; i++) sfx.chip(0.4 + i * 0.06);
  },
  lose() { tone(220, 0.5, 0.18, 0, 'sawtooth', 110); tone(165, 0.5, 0.12, 0.05, 'sine', 82); },
  bust() { tone(300, 0.35, 0.2, 0, 'square', 90); burst(300, 0.5, 0.3, 0.3, 0, 'lowpass'); },
  push() { tone(440, 0.18, 0.12, 0, 'sine'); tone(440, 0.18, 0.12, 0.2, 'sine'); },
};

/** Kumarhane uğultusu: kısık kahverengi gürültü. */
export function startAmbient() {
  const c = ac();
  if (!c || !master || !noise || ambient) return;
  const src = c.createBufferSource();
  src.buffer = noise; src.loop = true; src.playbackRate.value = 0.35;
  const f = c.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 520;
  const g = c.createGain();
  g.gain.value = 0.05;
  src.connect(f); f.connect(g); g.connect(master);
  src.start();
  ambient = { src, gain: g };
}
export function stopAmbient() {
  if (!ambient) return;
  try { ambient.src.stop(); } catch { /* yoksay */ }
  ambient = null;
}
