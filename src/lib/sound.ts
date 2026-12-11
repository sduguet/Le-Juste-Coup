/** Tiny WebAudio synth: no audio files to download. */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(v: boolean) { enabled = v; }

/** Must be called from a user gesture (iOS unlock). */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* no audio */ }
}

if (typeof window !== 'undefined') {
  const unlock = () => unlockAudio();
  window.addEventListener('pointerup', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx?.state === 'suspended') void ctx.resume();
  });
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.18, slideTo?: number) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function knock(start: number, gain: number, freq: number) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const len = Math.floor(ctx.sampleRate * 0.06);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

export type Sfx = 'move' | 'capture' | 'check' | 'correct' | 'wrong' | 'solved' | 'lifeLost' | 'record' | 'gameOver' | 'click';

export function play(s: Sfx) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  switch (s) {
    case 'move': knock(0, 1.6, 1800); tone(220, 0, 0.05, 'triangle', 0.05); break;
    case 'capture': knock(0, 2.2, 1200); knock(0.035, 1.2, 2400); break;
    case 'check': knock(0, 1.6, 1800); tone(880, 0.02, 0.12, 'triangle', 0.06); break;
    case 'correct': tone(660, 0, 0.12, 'sine', 0.12); tone(990, 0.07, 0.18, 'sine', 0.1); break;
    case 'solved': tone(523, 0, 0.12, 'triangle', 0.12); tone(659, 0.08, 0.12, 'triangle', 0.12); tone(784, 0.16, 0.25, 'triangle', 0.12); break;
    case 'wrong': tone(330, 0, 0.22, 'sawtooth', 0.06, 180); break;
    case 'lifeLost': tone(200, 0, 0.35, 'square', 0.05, 90); knock(0, 2, 300); break;
    case 'gameOver': tone(392, 0, 0.2, 'triangle', 0.1); tone(330, 0.18, 0.2, 'triangle', 0.1); tone(262, 0.36, 0.45, 'triangle', 0.1); break;
    case 'record': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.09)); break;
    case 'click': tone(1200, 0, 0.03, 'sine', 0.04); break;
  }
}

export function vibrate(pattern: number | number[]) {
  if ('vibrate' in navigator) try { navigator.vibrate(pattern); } catch { /* ignore */ }
}
