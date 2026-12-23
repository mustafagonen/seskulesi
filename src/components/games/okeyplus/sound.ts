/** 101 masası sesleri: Web Audio ile üretilir, dosya gerekmez. Kısık ve kısa tutulur. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

if (typeof window !== 'undefined') {
  try { muted = localStorage.getItem('ok-muted') === '1'; } catch { /* yoksay */ }
}

function ac() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

export function isMuted() { return muted; }
export function setMuted(v: boolean) {
  muted = v;
  try { localStorage.setItem('ok-muted', v ? '1' : '0'); } catch { /* yoksay */ }
  if (master && ctx) master.gain.setTargetAtTime(v ? 0 : 0.55, ctx.currentTime, 0.02);
}

/** Taşın keçeye/ıstakaya vurma sesi: kısa, tok bir tık. */
function clack(at = 0, pitch = 1, vol = 0.5) {
  const c = ac();
  if (!c || !master || muted) return;
  const t = c.currentTime + at;
  const len = Math.floor(c.sampleRate * 0.05);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1900 * pitch;
  f.Q.value = 1.4;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + 0.08);
}

function tone(freq: number, dur: number, at = 0, vol = 0.18, type: OscillatorType = 'sine') {
  const c = ac();
  if (!c || !master || muted) return;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  unlock() { ac(); },
  /** Taş atıldı. */
  drop(at = 0) { clack(at, 1, 0.55); },
  /** Taş çekildi. */
  draw(at = 0) { clack(at, 1.35, 0.32); },
  /** Istakada taş yer değiştirdi. */
  slide() { clack(0, 1.7, 0.18); },
  /** Sıra sana geldi. */
  turn() { tone(880, 0.16, 0, 0.12); tone(1320, 0.22, 0.09, 0.1); },
  /** El açıldı: kısa yükselen akor. */
  open() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, i * 0.07, 0.12, 'triangle')); },
  /** Pere işlendi. */
  attach() { clack(0, 1.15, 0.45); tone(1175, 0.12, 0.02, 0.06); },
  /** Ceza. */
  fine() { tone(220, 0.28, 0, 0.16, 'sawtooth'); tone(165, 0.32, 0.12, 0.14, 'sawtooth'); },
  /** El bitti. */
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, i * 0.09, 0.12, 'triangle')); },
  /** Süre azalıyor. */
  tick() { tone(1400, 0.05, 0, 0.06, 'square'); },
};
