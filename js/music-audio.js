// Sonido de la ronda de música: instrumentos de villancico, melodía (celesta), bajo "oom-pah" y claqueta.
// Usa muestras grabadas de assets/music/ (ver CREDITS.md; se generan con tools/build-music-samples.sh) y,
// mientras no han cargado o si fallan, el sintetizado de siempre. Se usa en la pantalla y en los móviles.
//
// Latencia: las muestras se descargan y decodifican de antemano (en memoria); un golpe es un
// AudioBufferSourceNode que arranca en el mismo instante que antes el oscilador. Al decodificar se mide
// dónde empieza de verdad el sonido (relleno del mp3) y se arranca desde ahí.
import { freq, beatAt, CHORD_NOTES, INSTRUMENTS, SONG_FULL } from './music-core.js';

const BASE = new URL('../assets/music/', import.meta.url);
// Volumen de cada muestra (están normalizadas a 0 dB) para que empasten entre sí y con la canción.
const GAIN = { zambomba: 0.8, pandereta: 0.55, botella: 0.6, triangulo: 0.45, castanuelas: 0.6, cascabeles: 0.45 };
const MEL = 0.42; const BASS = 0.55; const CHORD = 0.16;

// Notas MIDI que usa la canción (para precargar solo esas).
function songNotes() {
  const mel = new Set(SONG_FULL.melody.map(([, m]) => m));
  const bas = new Set(); const chd = new Set();
  for (const [b, c] of Object.values(CHORD_NOTES)) { bas.add(b); c.forEach((m) => chd.add(m)); }
  return [...[...mel].map((m) => `song/mel${m}`), ...[...bas].map((m) => `song/bas${m}`), ...[...chd].map((m) => `song/chd${m}`)];
}

// song: true en la pantalla (canción + repetición); los móviles solo cargan la percusión.
export function createMusicAudio({ song = false } = {}) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  const out = ac.createGain();
  out.gain.value = 0.9;
  out.connect(ac.destination);
  const noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const resume = () => { if (ac.state !== 'running') ac.resume(); };

  // ---------- muestras ----------
  const samples = {}; // nombre → { buf, off }
  async function load(name) {
    try {
      const res = await fetch(new URL(`${name}.mp3`, BASE));
      if (!res.ok) return;
      const raw = await res.arrayBuffer();
      const buf = await new Promise((ok, ko) => ac.decodeAudioData(raw, ok, ko)); // forma con callbacks: Safari antiguo
      const d = buf.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      let i = 0;
      while (i < d.length && Math.abs(d[i]) < peak * 0.03) i++;
      samples[name] = { buf, off: Math.max(0, i - 16) / buf.sampleRate };
    } catch { /* sin muestra: se usa el sintetizado */ }
  }
  const names = [...INSTRUMENTS.map((x) => x.id), ...(song ? songNotes() : [])];
  const loaded = Promise.all(names.map(load));
  // Reproduce una muestra; false si no está (para caer al sintetizado).
  function sample(dest, name, t, vol) {
    const s = samples[name];
    if (!s) return false;
    const src = ac.createBufferSource();
    src.buffer = s.buf;
    const g = ac.createGain();
    g.gain.value = vol;
    src.connect(g).connect(dest);
    src.start(t, s.off);
    return true;
  }

  function env(dest, t, vol, attack, decay) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }
  function osc(dest, t, f, type, vol, attack, decay) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(env(dest, t, vol, attack, decay));
    o.start(t);
    o.stop(t + attack + decay + 0.05);
    return o;
  }
  function noise(dest, t, { vol = 0.3, decay = 0.08, type = 'bandpass', f = 2000, q = 1 } = {}) {
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    src.connect(fl).connect(env(dest, t, vol, 0.002, decay));
    src.start(t, Math.random() * 0.8, decay + 0.05);
  }

  const INST = {
    zambomba(d, t, v) { // "rrrum" grave y rasposo
      const s = ac.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(70, t); s.frequency.linearRampToValueAtTime(58, t + 0.35);
      const lfo = ac.createOscillator(); lfo.frequency.value = 28; const lg = ac.createGain(); lg.gain.value = 9; lfo.connect(lg).connect(s.frequency);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 6;
      s.connect(lp).connect(env(d, t, 0.55 * v, 0.02, 0.38));
      s.start(t); lfo.start(t); s.stop(t + 0.45); lfo.stop(t + 0.45);
    },
    pandereta(d, t, v) {
      [0, 0.022, 0.045].forEach((w, k) => noise(d, t + w, { vol: (0.32 - k * 0.08) * v, decay: 0.09, type: 'highpass', f: 6500 }));
      osc(d, t, 190, 'sine', 0.25 * v, 0.002, 0.06);
    },
    botella(d, t, v) { // cuchara rascando la botella de anís
      for (let k = 0; k < 6; k++) noise(d, t + k * 0.018, { vol: 0.22 * v, decay: 0.022, f: 3400 + k * 150, q: 5 });
      osc(d, t, 1250, 'triangle', 0.05 * v, 0.002, 0.12);
    },
    triangulo(d, t, v) { [2093, 5420, 8130].forEach((f, k) => osc(d, t, f, 'sine', [0.16, 0.06, 0.03][k] * v, 0.002, 1.3)); },
    castanuelas(d, t, v) { [0, 0.032].forEach((w) => { noise(d, t + w, { vol: 0.45 * v, decay: 0.025, f: 2300, q: 3 }); osc(d, t + w, 1700, 'square', 0.04 * v, 0.001, 0.02); }); },
    cascabeles(d, t, v) { for (let k = 0; k < 7; k++) noise(d, t + k * 0.03 + Math.random() * 0.012, { vol: (0.2 - k * 0.02) * v, decay: 0.05, type: 'highpass', f: 8000 }); },
  };

  // Golpe de un instrumento ahora (when = 0) o en un instante absoluto del AudioContext.
  function hit(id, when = 0, vol = 1, dest = out) {
    const t = when || ac.currentTime;
    const key = INST[id] ? id : 'pandereta';
    if (!sample(dest, key, t, (GAIN[key] ?? 0.6) * vol)) return INST[key](dest, t, vol);
    if (key === 'castanuelas') sample(dest, key, t + 0.032, GAIN[key] * 0.7 * vol); // "ria": doble golpe
    if (key === 'zambomba') INST.zambomba(dest, t, 0.45 * vol); // la tumba da el golpe; el "rrrum" lo pone el sinte
  }

  function bell(d, t, m, dur, vol) { // melodía: celesta (o caja de música sintetizada)
    if (sample(d, `song/mel${m}`, t, vol * (MEL / 0.22))) return;
    const f = freq(m);
    osc(d, t, f, 'sine', vol, 0.005, Math.max(0.4, dur * 1.3));
    osc(d, t, f * 2, 'sine', vol * 0.25, 0.003, 0.5);
    osc(d, t, f * 3.01, 'sine', vol * 0.08, 0.002, 0.25);
  }
  const click = (d, t, accent, vol = 1) => { osc(d, t, accent ? 1600 : 1100, 'sine', 0.22 * vol, 0.001, 0.05); noise(d, t, { vol: 0.08 * vol, decay: 0.02, f: 4000 }); };

  // Programa la canción. startInMs: ms desde ahora hasta startAt. fromBeat: pulso desde el que suena.
  // taps: { instId: [ms desde startAt corregidos] } para la repetición "así habéis sonado".
  function playSong(song, startInMs, { fromBeat = -song.warm - song.countIn, melody = 1, taps = null } = {}) {
    resume();
    const g = ac.createGain();
    g.connect(out);
    const t0 = ac.currentTime + startInMs / 1000;
    const shift = beatAt(song, fromBeat); // ms de la partitura que se saltan
    const at = (ms) => t0 + (ms - shift) / 1000;
    const spb = 60 / song.bpm;
    const first = -song.warm - song.countIn;
    for (let b = Math.max(first, Math.ceil(fromBeat)); b < 0; b++) click(g, at(beatAt(song, b)), (b - first) % 4 === 0, b < -song.warm ? 1 : 0.8);
    for (const [b, m, dur] of song.melody) if (b >= fromBeat) bell(g, at(beatAt(song, b)), m, dur * spb, 0.22 * melody);
    song.chords.forEach((name, k) => {
      const b = k * 2;
      if (b < fromBeat) return;
      const [bass, chord] = CHORD_NOTES[name];
      const tb = at(beatAt(song, b));
      if (!sample(g, `song/bas${bass}`, tb, BASS)) osc(g, tb, freq(bass), 'triangle', 0.32, 0.01, spb * 0.9);
      chord.forEach((m) => { if (!sample(g, `song/chd${m}`, tb + spb, CHORD)) osc(g, tb + spb, freq(m), 'square', 0.025, 0.005, spb * 0.4); });
    });
    for (let b = Math.max(0, Math.ceil(fromBeat)); b < song.end; b++) noise(g, at(beatAt(song, b)), { vol: 0.05, decay: 0.03, type: 'highpass', f: 7000 });
    if (taps) for (const [id, list] of Object.entries(taps)) for (const ms of list) if (ms >= shift - 50) hit(id, Math.max(ac.currentTime, at(ms)), 0.9, g);
    return { stop: () => { try { g.gain.setTargetAtTime(0, ac.currentTime, 0.05); setTimeout(() => g.disconnect(), 300); } catch { /* ya parado */ } } };
  }

  const info = () => Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, Math.round(v.off * 1000)])); // ms de relleno saltado (tests)
  return { ac, resume, hit, playSong, loaded, info, close: () => ac.close() };
}
