// Tiny WebAudio sound kit. Everything is synthesised; no files.
let ctx = null, muted = false, master = null;
export const isMuted = () => muted;
export function setMuted(m) { muted = !!m; if (master) master.gain.value = muted ? 0 : 0.6; }
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* ignore */ }
}
function ok() { return ctx && !muted && ctx.state === 'running'; }
function noiseBuf(d) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * d), ctx.sampleRate), a = b.getChannelData(0);
  for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  return b;
}
function tone(f, t0, d, type = 'sine', vol = 0.3, f2 = null) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + d + 0.02);
}
function burst(t0, d, freq, vol, type = 'lowpass') {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf(d); f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  s.connect(f); f.connect(g); g.connect(master); s.start(t0);
}
export const sfx = {
  stamp() { if (!ok()) return; const t = ctx.currentTime; tone(150, t, 0.18, 'sine', 0.7, 50); burst(t, 0.12, 900, 0.5); tone(880, t + 0.08, 0.25, 'triangle', 0.12); },
  flip() { if (!ok()) return; const t = ctx.currentTime; burst(t, 0.22, 2500, 0.18, 'bandpass'); },
  coin() { if (!ok()) return; const t = ctx.currentTime; tone(1320, t, 0.08, 'square', 0.04); tone(1760, t + 0.06, 0.12, 'square', 0.04); },
  buy() { if (!ok()) return; const t = ctx.currentTime; tone(520, t, 0.1, 'triangle', 0.2); tone(780, t + 0.08, 0.16, 'triangle', 0.2); },
  region() { if (!ok()) return; const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.12, 0.4, 'triangle', 0.25)); },
  click() { if (!ok()) return; tone(600, ctx.currentTime, 0.05, 'sine', 0.12); },
};
