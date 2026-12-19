// Campanas sintetizadas con WebAudio (sin ficheros): parciales inarmónicos de campana con caída exponencial
// y un golpe metálico al principio. Sirve para la pantalla y para el móvil.
import { BELLS } from './bells-core.js?v=20261219d';

// Parciales de campana de mano: [proporción, volumen, duración relativa]
const PARTIALS = [[1, 1, 1], [2.0, 0.55, 0.7], [2.76, 0.35, 0.5], [5.4, 0.18, 0.3], [8.93, 0.08, 0.18]];

export function createBellAudio({ volume = 0.5 } = {}) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);

  const resume = () => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };

  // Toca la campana i dentro de `inSec` segundos.
  function ring(i, inSec = 0, gain = 1) {
    resume();
    const b = BELLS[i];
    if (!b) return;
    const t = ctx.currentTime + Math.max(0, inSec) + 0.005;
    const dur = 1.6;
    const out = ctx.createGain();
    out.gain.value = 0.32 * gain;
    out.connect(master);
    for (const [r, v, d] of PARTIALS) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = b.f * r;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur * d);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur * d + 0.05);
    }
    // golpe del badajo: ruido muy corto y agudo
    const n = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let k = 0; k < ch.length; k++) ch[k] = (Math.random() * 2 - 1) * (1 - k / ch.length);
    n.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const ng = ctx.createGain();
    ng.gain.value = 0.25;
    n.connect(hp).connect(ng).connect(out);
    n.start(t);
  }

  // Campana rota: zumbido grave y desafinado (fallo)
  function clunk() {
    resume();
    const t = ctx.currentTime + 0.005;
    for (const f of [110, 116.5]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.5);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.6);
    }
  }

  return { ctx, ring, clunk, resume, setVolume: (v) => { master.gain.value = v; } };
}
