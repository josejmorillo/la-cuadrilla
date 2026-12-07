// Efectos de sonido sintetizados con WebAudio (sin ficheros). Requiere un clic previo (unlockAudio).
let ctx;

export function unlockAudio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, dur, { type = 'square', vol = 0.15, when = 0, slide = null } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur, { vol = 0.2, when = 0, freq = 1200, sweepTo = null } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

export const sfx = {
  pop: () => tone(500, 0.1, { type: 'sine', vol: 0.25, slide: 1400 }),
  tick: () => tone(1100, 0.05, { vol: 0.07 }),
  tickHard: () => { tone(1500, 0.08, { vol: 0.12 }); tone(750, 0.08, { type: 'triangle', vol: 0.12 }); },
  whoosh: () => noise(0.45, { vol: 0.35, freq: 300, sweepTo: 5000 }),
  go: () => [523, 659, 784].forEach((f, i) => tone(f, 0.16, { when: i * 0.06, type: 'triangle', vol: 0.22 })),
  correct: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { when: i * 0.09, type: 'triangle', vol: 0.22 })),
  wrong: () => { tone(200, 0.6, { type: 'sawtooth', vol: 0.14, slide: 80 }); tone(207, 0.6, { type: 'sawtooth', vol: 0.1, slide: 82 }); },
  drumroll: (dur = 1.6) => { for (let t = 0; t < dur; t += 0.045) noise(0.05, { when: t, vol: 0.06 + 0.14 * (t / dur), freq: 250 }); },
  fanfare: () => {
    [[523, 0], [523, 0.14], [523, 0.28], [659, 0.42], [784, 0.7], [659, 0.92], [784, 1.06], [1047, 1.3]].forEach(([f, w], i, a) => {
      const dur = i === a.length - 1 ? 1.1 : 0.28;
      tone(f, dur, { when: w, type: 'sawtooth', vol: 0.08 });
      tone(f / 2, dur, { when: w, type: 'triangle', vol: 0.14 });
    });
  },
};

export function speak(text, enabled = true) {
  if (!enabled || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find((v) => v.lang === 'es-ES' && /google/i.test(v.name)) || voices.find((v) => v.lang?.startsWith('es')) || null;
  u.lang = 'es-ES';
  u.rate = 1.05;
  u.pitch = 1.05;
  speechSynthesis.speak(u);
}
