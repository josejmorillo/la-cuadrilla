// Ronda de música (lógica pura, compartida por pantalla y móvil): canción, instrumentos, partitura,
// reloj común y puntuación. Sin DOM ni audio.
//
// Tiempo: todo se mide en ms desde `startAt` (hora común = reloj del servidor de Firebase). Cada jugador
// tiene un desfase fijo (altavoz HDMI, pantalla táctil, reloj, reflejos) que se mide en el calentamiento
// ("tocad todos en cada golpe") y se descuenta antes de puntuar.

// Melodía: "Campana sobre campana" (tradicional, dominio público). [pulso, nota, duración en pulsos]
const MELODY_TXT =
  '0 G4 1|1 G4 .5|1.5 G4 .5|2 G4 1|3 F#4 .5|3.5 G4 .5|4 A4 1.5|5.5 F#4 .5|6 D4 2|' +
  '8 A4 1|9 A4 .5|9.5 B4 .5|10 C5 1|11 B4 .5|11.5 A4 .5|12 B4 1.5|13.5 A4 .5|14 G4 2|' +
  '16 G4 1|17 G4 .5|17.5 G4 .5|18 G4 1|19 F#4 .5|19.5 G4 .5|20 A4 1.5|21.5 F#4 .5|22 D4 2|' +
  '24 A4 1|25 A4 .5|25.5 B4 .5|26 C5 1|27 B4 .5|27.5 A4 .5|28 G4 1.5|29.5 B4 .5|' +
  '30 D5 1.5|31.5 D5 .5|32 E5 .5|32.5 D5 .5|33 C5 .5|33.5 E5 .5|34 D5 1.5|35.5 D5 .5|' +
  '36 E5 .5|36.5 D5 .5|37 E5 .5|37.5 F#5 .5|38 G5 .5|38.5 D5 .5|39 B4 .5|39.5 E5 .5|' +
  '40 D5 .5|40.5 C5 .5|41 B4 .5|41.5 A4 .5|42 G4 2.5';

const SEMI = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const midi = (name) => { const m = name.match(/^([A-G]#?)(\d)$/); return 12 * (Number(m[2]) + 1) + SEMI[m[1]]; };
export const freq = (m) => 440 * 2 ** ((m - 69) / 12);

const MELODY = MELODY_TXT.split('|').map((s) => { const [b, n, d] = s.split(' '); return [Number(b), midi(n), Number(d)]; });

// Acordes por medio compás (2 pulsos): [bajo, notas del acorde]
export const CHORD_NOTES = { G: [43, [59, 62, 67]], D: [38, [57, 62, 66]], C: [36, [55, 60, 64]] };
const CHORDS = 'G G D D D D G G G G D D D D G G C G D G D G'.split(' ');

export const SONG_FULL = {
  title: 'Campana sobre campana',
  bpm: 104,
  countIn: 4, // "3, 2, 1…" sin tocar
  warm: 12, // calentamiento: todos en cada golpe (no puntúa: sirve para calibrar)
  end: 44, // pulsos de canción
  bStart: 28, // a partir de aquí, ritmo "doble" (estribillo)
  tutti: [6, 22, 42], // ¡TODOS! a la vez
  replayFrom: 16,
  lyrics: [
    [0, 8, 'Campana sobre campana, y sobre campana una'],
    [8, 16, 'asómate a la ventana, verás al Niño en la cuna'],
    [16, 24, 'Campana sobre campana, y sobre campana dos'],
    [24, 29.5, 'asómate a esa ventana, porque está naciendo Dios'],
    [29.5, 45, 'Belén, campanas de Belén, que los ángeles tocan… ¿qué nuevas me traéis?'],
  ],
  melody: MELODY,
  chords: CHORDS,
};

// Versión corta para tests (?fast): 4 compases, estribillo "doble" desde el compás 3.
export const SONG_SHORT = {
  ...SONG_FULL, end: 16, bStart: 8, tutti: [6, 14], replayFrom: 8,
  melody: MELODY.filter(([b]) => b < 16), chords: CHORDS.slice(0, 8),
};

// Nivel difícil: más rápida (120 ppm), el estribillo "doble" desde la segunda estrofa, más ¡TODOS! y ventanas
// de tiempo más estrechas. Cada instrumento toca su patrón difícil (H en INSTRUMENTS: síncopas y redobles).
export const WIN_HARD = { perfect: 38, good: 75, ok: 125 };
export const SONG_HARD = { ...SONG_FULL, bpm: 120, bStart: 16, tutti: [6, 14, 22, 30, 38, 42], hard: true, win: WIN_HARD };
const SHORT_HARD = { ...SONG_SHORT, bpm: 120, bStart: 4, hard: true, win: WIN_HARD };

export const songFor = (fast, level = 'normal') => (level === 'hard' ? (fast ? SHORT_HARD : SONG_HARD) : fast ? SONG_SHORT : SONG_FULL);

// Instrumentos. A = estrofa, B = estribillo (más difícil). at = pulsos dentro del compás de 4; every = cada N compases.
export const INSTRUMENTS = [
  { id: 'zambomba', name: 'Zambomba', art: 'la', emoji: '🥁', A: { at: [0, 2] }, B: { at: [0, 1, 2, 3] }, descA: 'en el 1 y el 3', descB: 'en cada golpe', H: { A: { at: [0, 1, 2, 3] }, B: { at: [0, 1, 1.5, 2, 3, 3.5] }, descA: 'en cada golpe', descB: 'galope: 1, 2-y, 3, 4-y' } },
  { id: 'pandereta', name: 'Pandereta', art: 'la', emoji: '🪘', A: { at: [0, 1, 2, 3] }, B: { at: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] }, descA: 'en cada golpe', descB: 'el doble de rápido', H: { A: { at: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] }, B: { at: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.25, 3.5] }, descA: 'el doble de rápido', descB: 'doble y redoble al final' } },
  { id: 'botella', name: 'Botella de anís', art: 'la', emoji: '🍾', A: { at: [1, 3] }, B: { at: [0.5, 1.5, 2.5, 3.5] }, descA: 'en el 2 y el 4', descB: 'a contratiempo, entre golpe y golpe', H: { A: { at: [0.5, 1.5, 2.5, 3.5] }, B: { at: [0.5, 1.5, 1.75, 2.5, 3.5] }, descA: 'a contratiempo', descB: 'contratiempo con rebote' } },
  { id: 'triangulo', name: 'Triángulo', art: 'el', emoji: '🔺', A: { at: [0], every: 2 }, B: { at: [0] }, descA: 'una vez cada 2 compases', descB: 'una vez por compás', H: { A: { at: [0] }, B: { at: [0, 1.5, 3] }, descA: 'una vez por compás', descB: '1, 2-y, 4' } },
  { id: 'castanuelas', name: 'Castañuelas', art: 'las', emoji: '💃', A: { at: [3, 3.5] }, B: { at: [2, 2.5, 3] }, descA: 'ta-ta al final del compás', descB: 'ta-ta-ta', H: { A: { at: [2, 2.5, 3] }, B: { at: [1, 1.5, 2, 2.5, 3, 3.5] }, descA: 'ta-ta-ta', descB: 'ta-ta-ta-ta-ta-ta' } },
  { id: 'cascabeles', name: 'Cascabeles', art: 'los', emoji: '🔔', A: { at: [2] }, B: { at: [0, 2] }, descA: 'en el 3', descB: 'en el 1 y el 3', H: { A: { at: [0, 2] }, B: { at: [0, 1.5, 2, 3.5] }, descA: 'en el 1 y el 3', descB: '1, 2-y, 3, 4-y' } },
];
export const instById = (id) => INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0];

export const beatMs = (song) => 60000 / song.bpm;
// ms desde startAt de un pulso de canción (los pulsos del calentamiento y la cuenta son negativos)
export const beatAt = (song, b) => (b + song.warm + song.countIn) * beatMs(song);
export const songEndMs = (song) => beatAt(song, song.end);

// Partitura de un instrumento: [{ b, t, warm?, all? }] ordenada por tiempo.
export function buildChart(song, instId) {
  const inst = instById(instId);
  const notes = [];
  for (let b = -song.warm; b < 0; b++) notes.push({ b, warm: true });
  const bars = Math.ceil(song.end / 4);
  for (let bar = 0; bar < bars; bar++) {
    const set = song.hard && inst.H ? inst.H : inst;
    const sec = bar * 4 >= song.bStart ? set.B : set.A;
    if (bar % (sec.every || 1)) continue;
    for (const x of sec.at) notes.push({ b: bar * 4 + x });
  }
  const last = song.tutti[song.tutti.length - 1];
  const free = notes.filter((n) => n.warm || (n.b < last - 1.25 && !song.tutti.some((t) => n.b > t - 0.3 && n.b < t + 2)));
  song.tutti.forEach((t) => free.push({ b: t, all: true }));
  const chart = free.sort((a, b) => a.b - b.b).map((n) => ({ ...n, t: Math.round(beatAt(song, n.b)) }));
  chart.win = song.win || WIN; // ventanas de tiempo del nivel (judge/judgeTap las leen de la partitura)
  return chart;
}

// Reparte instrumentos entre los miembros (al azar; si hay más de 6, se repiten).
export function assignParts(ids) {
  const pool = [...INSTRUMENTS].sort(() => Math.random() - 0.5);
  return Object.fromEntries(ids.map((id, k) => [id, pool[k % pool.length].id]));
}

// Reloj común: Firebase da el desfase con su servidor; en modo local todas las pestañas comparten reloj.
export function createClock(net) {
  let off = 0;
  const unsub = net.mode === 'firebase' ? net.onValue('.info/serverTimeOffset', (v) => { off = Number(v) || 0; }) : null;
  return { now: () => performance.timeOrigin + performance.now() + off, stop: () => unsub?.() };
}

// ---------- puntuación ----------
export const WIN = { perfect: 45, good: 90, ok: 150 };
const GRADE = { perfect: 1, good: 0.7, ok: 0.35 };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

function nearestDiffs(notes, taps, win) {
  const out = [];
  for (const n of notes) {
    let best = null;
    for (const t of taps) if (Math.abs(t - n.t) <= win && (best === null || Math.abs(t - n.t) < Math.abs(best))) best = t - n.t;
    if (best !== null) out.push(best);
  }
  return out;
}

// Desfase fijo del jugador: mediana de (toque − golpe) en el calentamiento; si no tocó, se estima con la canción.
export function calibrate(chart, taps) {
  let d = nearestDiffs(chart.filter((n) => n.warm), taps, 320);
  if (d.length < 3) d = nearestDiffs(chart.filter((n) => !n.warm), taps, 250);
  if (d.length < 3) return 0;
  return Math.max(-300, Math.min(300, Math.round(median(d))));
}

// taps: ms desde startAt (sin corregir). Devuelve estadísticas de la canción (el calentamiento no puntúa).
export function judge(chart, taps, calib = calibrate(chart, taps)) {
  const W = chart.win || WIN;
  const notes = chart.filter((n) => !n.warm);
  const songFrom = notes.length ? notes[0].t - 400 : 0;
  const adj = taps.map((t) => t - calib).filter((t) => t >= songFrom);
  // emparejar nota↔toque por menor error (greedy)
  const pairs = [];
  notes.forEach((n, i) => adj.forEach((t, j) => { if (Math.abs(t - n.t) <= W.ok) pairs.push([Math.abs(t - n.t), i, j, t - n.t]); }));
  pairs.sort((a, b) => a[0] - b[0]);
  const noteErr = new Array(notes.length).fill(null);
  const used = new Set();
  for (const [, i, j, e] of pairs) if (noteErr[i] === null && !used.has(j)) { noteErr[i] = e; used.add(j); }
  let sum = 0; let perfect = 0; let good = 0; let ok = 0; let miss = 0; let errSum = 0; let hit = 0;
  noteErr.forEach((e) => {
    if (e === null) { miss++; return; }
    const a = Math.abs(e);
    hit++; errSum += e;
    if (a <= W.perfect) { perfect++; sum += GRADE.perfect; } else if (a <= W.good) { good++; sum += GRADE.good; } else { ok++; sum += GRADE.ok; }
  });
  const extras = adj.length - used.size;
  const acc = notes.length ? Math.max(0, (sum - 0.35 * Math.max(0, extras - 2)) / notes.length) : 0;
  const tutti = {};
  notes.forEach((n, i) => { if (n.all) tutti[n.b] = noteErr[i]; });
  return {
    acc: Math.round(acc * 1000) / 1000, perfect, good, ok, miss, extras, taps: adj.length, notes: notes.length,
    calib, meanErr: hit ? Math.round(errSum / hit) : 0, tutti,
  };
}

// Puntos del equipo: precisión media (hasta 2400) + 200 por cada ¡TODOS! en el que todos aciertan (±90 ms).
export function teamPoints(statsList, song) {
  if (!statsList.length) return { pts: 0, avg: 0, tuttiOk: 0 };
  const avg = statsList.reduce((a, s) => a + s.acc, 0) / statsList.length;
  const tuttiOk = song.tutti.filter((b) => statsList.every((s) => s.tutti[b] != null && Math.abs(s.tutti[b]) <= (song.win || WIN).good)).length;
  return { pts: Math.round(2400 * avg) + 200 * tuttiOk, avg, tuttiOk };
}

// Juicio de un toque ya corregido (t − calib) contra la nota más cercana de la canción.
// grade: p (perfecto) · g (bien) · o (cerca) · x (fuera)
export function judgeTap(chart, t) {
  let best = null;
  for (const n of chart) if (!n.warm && (best === null || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n;
  const err = best ? t - best.t : Infinity;
  const a = Math.abs(err);
  const W = chart.win || WIN;
  return { err, note: best, grade: a <= W.perfect ? 'p' : a <= W.good ? 'g' : a <= W.ok ? 'o' : 'x' };
}

// Puntos de cada músico según su precisión (mismas franjas que el veredicto) · cada ¡TODOS! logrado, +5 a cada uno.
export const playerPoints = (acc) => (acc >= 0.85 ? 30 : acc >= 0.65 ? 20 : acc >= 0.4 ? 10 : acc >= 0.2 ? 0 : -5);
export const verdict = (acc) => (acc >= 0.85 ? 'Virtuoso' : acc >= 0.65 ? 'Afinado' : acc >= 0.4 ? 'Pasable' : acc >= 0.2 ? 'Ruido' : 'Delito');
