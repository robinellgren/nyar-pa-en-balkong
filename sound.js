let ctx, out, muted = localStorage.getItem('kuppen-ljud') === 'av'
function start() {
  if (ctx) return ctx.state === 'suspended' && ctx.resume()
  ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.32; out.connect(ctx.destination)
}
addEventListener('pointerdown', start, true); addEventListener('keydown', start, true)
export const isMuted = () => muted
export function toggleMute() { muted = !muted; localStorage.setItem('kuppen-ljud', muted ? 'av' : 'på'); if (out) out.gain.value = muted ? 0 : 0.32 }
function note(f, at, len, type = 'triangle', vol = 0.6, to) {
  if (!ctx) return
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + len)
  o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02)
}
function noise(at, len, freq, vol = 0.8, q = 1) {
  if (!ctx) return
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol
  s.connect(f).connect(g).connect(out); s.start(ctx.currentTime + at)
}
const seq = (ns, gap, len, type, vol) => ns.forEach((n, i) => note(n, i * gap, len, type, vol))
export const sfx = {
  click: () => note(620, 0, 0.06, 'square', 0.15),
  hop: i => note(330 * 1.06 ** (i % 12), 0, 0.12, 'triangle', 0.5, 520 * 1.06 ** (i % 12)),
  hit: () => { note(180, 0, 0.12, 'square', 0.4, 700); note(1046, 0.1, 0.25, 'triangle', 0.5) },
  coin: () => seq([988, 1319], 0.08, 0.3, 'square', 0.22),
  lose: () => seq([392, 330, 262], 0.13, 0.25, 'sawtooth', 0.25),
  win: () => seq([523, 659, 784, 1047, 784, 1047], 0.11, 0.3, 'square', 0.25),
  big: () => { seq([523, 523, 523, 698, 880, 784, 880, 1047], 0.14, 0.4, 'square', 0.25); seq([262, 262, 262, 349, 440, 392, 440, 523], 0.14, 0.4, 'triangle', 0.5) },
  tick: () => note(880, 0, 0.05, 'square', 0.2),
  pop: () => { noise(0, 0.25, 900, 1.5, 0.6); note(300, 0, 0.18, 'sine', 0.9, 1400) },
  bang: () => { noise(0, 0.9, 160, 2.6, 0.5); noise(0.05, 0.7, 2400, 0.5, 0.4) },
  sneak: () => seq([196, 185, 175, 165], 0.16, 0.2, 'triangle', 0.6),
  alarm: () => seq([880, 1175, 880, 1175], 0.09, 0.1, 'square', 0.4),
  disco: () => { for (let i = 0; i < 16; i++) { note(i % 2 ? 110 : 55, i * 0.24, 0.16, 'sawtooth', 0.4); noise(i * 0.24 + 0.12, 0.05, 6000, 0.35); note([440, 523, 659, 784][(i * 3) % 4], i * 0.24, 0.12, 'square', 0.14) } },
  crash: () => { for (let i = 0; i < 9; i++) noise(i * 0.07, 0.25, 3000 + Math.random() * 4000, 0.9, 6) },
  card: () => noise(0, 0.12, 3200, 0.5),
}
