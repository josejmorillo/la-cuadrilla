// Banda sonora de los créditos: "Campana sobre campana" en versión épica, sintetizada en el navegador
// (WebAudio, sin ficheros): cuerdas sostenidas, metales con la melodía (doblada a la octava), bajo, timbales,
// cascabeles, platos y reverb. Cada vuelta sube un tono (modulación de final de peli); al llegar al FIN,
// acorde final con redoble de timbal y platillazo.
//   const m = startCreditsMusic(); …; await m.finale(); (o m.stop())
import { freq, CHORD_NOTES, SONG_FULL } from './music-core.js';

const BPM = 92;
const SPB = 60 / BPM;
const PASS = SONG_FULL.end * SPB; // segundos por vuelta
const STEPS = [0, 2, 4, 5]; // transporte de cada vuelta (semitonos): la última se repite

export function startCreditsMusic() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return { finale: async () => {}, stop() {} };
  const ac = new AC();
  ac.resume?.();
  const master = ac.createGain();
  master.gain.value = 0.0001;
  master.gain.exponentialRampToValueAtTime(0.85, ac.currentTime + 1.5);
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  master.connect(comp).connect(ac.destination);
  // reverb de sala grande: respuesta al impulso de ruido que decae (2,8 s)
  const verb = ac.createConvolver();
  const len = Math.floor(ac.sampleRate * 2.8);
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
  }
  verb.buffer = ir;
  const wet = ac.createGain();
  wet.gain.value = 0.38;
  verb.connect(wet).connect(master);
  const bus = ac.createGain(); // seco + envío a la reverb
  bus.connect(master);
  bus.connect(verb);
  const noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // ---------- instrumentos ----------
  const adsr = (t, peak, a, hold, r) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    g.connect(bus);
    return g;
  };
  const voice = (t, f, type, detune, dest, end) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(end);
    return o;
  };
  // cuerdas: sierras desafinadas entre sí, filtradas y con ataque lento
  function strings(t, notes, dur, vol = 0.05) {
    const g = adsr(t, vol, 0.35, Math.max(0.05, dur - 0.35), 0.9);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.connect(g);
    for (const m of notes) for (const dt of [-9, 0, 8]) voice(t, freq(m), 'sawtooth', dt, lp, t + dur + 1.3);
  }
  // metales: sierra + cuadrada con vibrato y filtro que se abre al atacar
  function brass(t, m, dur, vol = 0.13) {
    const g = adsr(t, vol, 0.05, Math.max(0.05, dur * 0.85), 0.35);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 0.08);
    lp.frequency.exponentialRampToValueAtTime(1500, t + 0.4);
    lp.connect(g);
    const vib = ac.createOscillator();
    vib.frequency.value = 5.5;
    const vg = ac.createGain();
    vg.gain.value = 6;
    vib.connect(vg);
    const end = t + dur + 0.5;
    for (const [type, dt] of [['sawtooth', -5], ['sawtooth', 5], ['square', 0]]) vg.connect(voice(t, freq(m), type, dt, lp, end).detune);
    vib.start(t);
    vib.stop(end);
  }
  function bass(t, m, dur) {
    const g = adsr(t, 0.32, 0.02, Math.max(0.05, dur - 0.1), 0.3);
    voice(t, freq(m), 'triangle', 0, g, t + dur + 0.4);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    lp.connect(g);
    voice(t, freq(m), 'sawtooth', 0, lp, t + dur + 0.4);
  }
  function timpani(t, m = 31, vol = 0.7) {
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq(m) * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(freq(m), t + 0.08);
    o.connect(adsr(t, vol, 0.005, 0.05, 1.1));
    o.start(t);
    o.stop(t + 1.3);
    noiseHit(t, { vol: vol * 0.3, decay: 0.12, type: 'lowpass', f: 300 });
  }
  function noiseHit(t, { vol, decay, type = 'highpass', f = 7000, q = 0.7 }) {
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    src.connect(fl).connect(adsr(t, vol, 0.003, 0, decay));
    src.start(t, Math.random(), decay + 0.1);
  }
  const bells = (t, vol = 0.05) => { for (let k = 0; k < 5; k++) noiseHit(t + k * 0.025, { vol: vol * (1 - k * 0.15), decay: 0.06, f: 8500 }); };
  const crash = (t, vol = 0.22) => noiseHit(t, { vol, decay: 2.4, f: 5000 });

  // ---------- una vuelta de la canción, transportada tr semitonos ----------
  function pass(t0, tr, k) {
    const full = k > 0; // la primera, algo más contenida
    crash(t0, full ? 0.25 : 0.15);
    for (const [b, m, d] of SONG_FULL.melody) {
      const t = t0 + b * SPB;
      brass(t, m + tr, d * SPB, full ? 0.12 : 0.1);
      if (full) brass(t, m + tr + 12, d * SPB, 0.05); // doblada a la octava
    }
    SONG_FULL.chords.forEach((name, i) => {
      const t = t0 + i * 2 * SPB;
      const [bs, ch] = CHORD_NOTES[name];
      strings(t, [...ch.map((m) => m + tr), ch[0] + tr + 12], 2 * SPB, full ? 0.04 : 0.032);
      bass(t, bs + tr, SPB * 0.9);
      bass(t + SPB, bs + tr + 7, SPB * 0.9);
      if (i % 2 === 0) timpani(t, bs + tr - 12); // afinado al bajo del acorde
    });
    for (let b = 0; b < SONG_FULL.end; b++) bells(t0 + b * SPB, full ? 0.05 : 0.035);
    // redoble de timbal al final de la vuelta, hacia la siguiente
    for (let i = 0; i < 8; i++) timpani(t0 + (SONG_FULL.end - 2) * SPB + i * SPB / 4, 31, 0.25 + i * 0.05);
  }

  // Programador: va dejando programada la vuelta siguiente un poco antes de que acabe la actual.
  let next = ac.currentTime + 0.3;
  let k = 0;
  let live = true;
  const schedule = () => {
    if (!live) return;
    while (next < ac.currentTime + 4) {
      pass(next, STEPS[Math.min(k, STEPS.length - 1)], k);
      next += PASS;
      k++;
    }
  };
  schedule();
  const timer = setInterval(schedule, 1000);

  const fadeOut = (secs) => {
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ac.currentTime);
    master.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + secs);
    setTimeout(() => ac.close(), secs * 1000 + 300);
  };
  return {
    // Gran final: corta la vuelta en curso y suena el acorde final (I mayor del tono actual) con redoble y platillazo.
    async finale() {
      if (!live) return;
      live = false;
      clearInterval(timer);
      const tr = STEPS[Math.min(Math.max(0, k - 1), STEPS.length - 1)];
      // silencia lo programado y suena el final por un bus nuevo
      const now = ac.currentTime;
      bus.gain.setTargetAtTime(0, now, 0.08);
      const fin = ac.createGain();
      fin.connect(master);
      fin.connect(verb);
      const t = now + 0.15;
      // redoble (1,2 s) → acorde
      const roll = ac.createGain();
      roll.connect(fin);
      for (let i = 0; i < 16; i++) {
        const o = ac.createOscillator();
        o.frequency.setValueAtTime(freq(31 + tr) * 1.4, t + i * 0.075);
        o.frequency.exponentialRampToValueAtTime(freq(31 + tr), t + i * 0.075 + 0.06);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t + i * 0.075);
        g.gain.exponentialRampToValueAtTime(0.15 + i * 0.03, t + i * 0.075 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.075 + 0.3);
        o.connect(g).connect(roll);
        o.start(t + i * 0.075);
        o.stop(t + i * 0.075 + 0.35);
      }
      const hitT = t + 1.2;
      const [bs, ch] = CHORD_NOTES.G;
      const chord = [bs + tr, bs + tr + 12, ...ch.map((m) => m + tr), ch[2] + tr + 12, ch[1] + tr + 12];
      for (const m of chord) {
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, hitT);
        g.gain.exponentialRampToValueAtTime(0.06, hitT + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, hitT + 5);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        lp.connect(g).connect(fin);
        for (const dt of [-8, 0, 7]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq(m); o.detune.value = dt; o.connect(lp); o.start(hitT); o.stop(hitT + 5.2); }
      }
      // platillazo y golpe de timbal del acorde
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4500;
      const cg = ac.createGain();
      cg.gain.setValueAtTime(0.0001, hitT);
      cg.gain.exponentialRampToValueAtTime(0.3, hitT + 0.005);
      cg.gain.exponentialRampToValueAtTime(0.0001, hitT + 3);
      src.connect(hp).connect(cg).connect(fin);
      src.start(hitT);
      src.stop(hitT + 3.1);
      const tim = ac.createOscillator();
      tim.frequency.setValueAtTime(freq(31 + tr) * 1.5, hitT);
      tim.frequency.exponentialRampToValueAtTime(freq(31 + tr), hitT + 0.08);
      const tg = ac.createGain();
      tg.gain.setValueAtTime(0.0001, hitT);
      tg.gain.exponentialRampToValueAtTime(0.9, hitT + 0.005);
      tg.gain.exponentialRampToValueAtTime(0.0001, hitT + 1.6);
      tim.connect(tg).connect(fin);
      tim.start(hitT);
      tim.stop(hitT + 1.7);
      await new Promise((r) => setTimeout(r, 1200));
    },
    // Fundido y fin (al salir de los créditos).
    stop(secs = 2.5) {
      live = false;
      clearInterval(timer);
      fadeOut(secs);
    },
  };
}
