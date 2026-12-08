// Chistes y premios irónicos de la ronda de música. Plantillas: {name} {inst} {taps} {notes} {pct} {team} {ms}
import { instById } from './music-core.js';
import { voiced } from './voice.js';

const used = new Map();
function pick(cat, list, vars = {}) {
  const u = used.get(cat) || new Set();
  let free = list.filter((_, k) => !u.has(k));
  if (!free.length) { u.clear(); free = list; }
  const s = free[Math.floor(Math.random() * free.length)];
  u.add(list.indexOf(s));
  used.set(cat, u);
  return voiced(s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''));
}

const T = {
  best: [
    '{name} con {inst}: el metrónomo humano. Sospechamos que ha ensayado en la ducha.',
    '{name} ha clavado el {pct}%. La Escolanía de Montserrat ya ha pedido su teléfono.',
    '{name}, {pct}% de precisión. Lo único que ha estado a la altura de este equipo.',
    '{name} ha tocado {inst} como si su herencia dependiera de ello. [laughs]',
  ],
  worst: [
    '{name} con {inst}: {pct}%. No ha tocado un villancico, ha presentado una denuncia por ruido.',
    'A {name} le dimos {inst}. [sighs] Error nuestro. Pedimos disculpas a los vecinos.',
    '{name}: {pct}%. [sarcastic] Hay lavadoras centrifugando con más ritmo.',
    '{name} ha seguido su propio compás. Uno que solo existe en su cabeza.',
  ],
  worstGood: [
    '{name}: {pct}%. El peor de un equipo bueno… que es como ser el feo de una boyband.',
    '{name} ha sacado un {pct}%. En otro equipo sería una estrella. Aquí, el último. La vida es injusta.',
    '{name}, {pct}%. Bien… pero alguien tenía que ser el último. Te ha tocado. Como el pavo del amigo invisible.',
  ],
  spam: [
    '{name} tocó {taps} veces. Le tocaban {notes}. Eso no es música, es una pelea con el móvil.',
    '{name} ha aporreado {inst} {taps} veces. La partitura pedía {notes}. Ni Ringo en un mal día.',
  ],
  sleepy: [
    '{name} tocó {taps} de {notes}. Lo suyo ha sido playback… sin el play.',
    '{name} ha tenido {inst} en la mano todo el rato. De adorno, al parecer.',
  ],
  early: [
    '{name} se adelanta a la música todo el rato. Ansiedad navideña de manual.',
    '{name} siempre llega antes que la música. Como a la cola de las gambas en el súper.',
  ],
  late: [
    '{name} va siempre por detrás. Como a las comidas familiares: tarde, pero llega.',
    '{name} toca cuando ya ha pasado el golpe. Tiene el ritmo del AVE de los domingos.',
  ],
  team: [
    [0.8, '¡{team} suenan a coro de catedral! Bueno… de parroquia de barrio. Pero con calefacción.'],
    [0.6, '{team} han sonado a villancico. Con fe y un par de copas, incluso a uno bonito.'],
    [0.4, '{team} han sonado como una charanga a las 6 de la mañana: con ganas, sin rumbo.'],
    [0.2, 'Lo de {team} no era un villancico, era la prueba de sonido de una obra.'],
    [0, '{team}: los Reyes Magos han devuelto el disco. [laughs] Y los camellos han pedido el traslado.'],
  ],
  replay: [
    'Y ahora, con todos ustedes… lo que ha sonado de verdad.',
    'Escuchemos la grabación. [mischievously] Que el jurado no aparte la cara.',
    'Repetición de la jugada. [whispers] Si hay niños en la sala, que se tapen los oídos.',
  ],
};

const vars = (s) => ({ name: s.name, inst: `${instById(s.inst).art} ${instById(s.inst).name.toLowerCase()}`, taps: s.taps, notes: s.notes, pct: Math.round(s.acc * 100), ms: Math.abs(s.meanErr) });

// Premios del equipo: mejor, peor y un "especial" (aporreador, dormido, ansioso, tardón) si lo hay.
// stats: [{ pid, name, inst, acc, taps, notes, extras, meanErr, miss }]
export function musicAwards(stats) {
  const out = [];
  if (!stats.length) return out;
  const byAcc = [...stats].sort((a, b) => b.acc - a.acc || a.extras - b.extras);
  const best = byAcc[0];
  if (best.acc >= 0.25) out.push({ pid: best.pid, icon: '🎖️', title: 'Metrónomo humano', line: pick('best', T.best, vars(best)) });
  const worst = byAcc[byAcc.length - 1];
  if (stats.length > 1 && worst !== best) {
    out.push(worst.acc >= 0.7
      ? { pid: worst.pid, icon: '🥉', title: 'El último (con dignidad)', line: pick('worstGood', T.worstGood, vars(worst)) }
      : { pid: worst.pid, icon: '🚨', title: 'Desafinado oficial', line: pick('worst', T.worst, vars(worst)) });
  }
  const given = new Set(out.map((a) => a.pid));
  const special = [
    [(s) => s.extras >= 6 && s.taps > s.notes * 1.4, '🥁', 'Aporreador', 'spam'],
    [(s) => s.taps < s.notes * 0.35, '💤', 'Playback', 'sleepy'],
    [(s) => s.meanErr <= -35, '😰', 'Ansioso', 'early'],
    [(s) => s.meanErr >= 35, '🐌', 'Siempre tarde', 'late'],
  ];
  for (const [test, icon, title, cat] of special) {
    const s = stats.find((x) => !given.has(x.pid) && test(x));
    if (s) { out.push({ pid: s.pid, icon, title, line: pick(cat, T[cat], vars(s)) }); break; }
  }
  // Si el peor también es un aporreador / dormido, se dice mejor eso (más concreto y más gracioso).
  const w = out.find((a) => a.title === 'Desafinado oficial' || a.icon === '🥉');
  if (w) {
    const s = stats.find((x) => x.pid === w.pid);
    if (s.extras >= 6 && s.taps > s.notes * 1.4) Object.assign(w, { icon: '🥁', title: 'Aporreador oficial', line: pick('spam', T.spam, vars(s)) });
    else if (s.taps < s.notes * 0.35) Object.assign(w, { icon: '💤', title: 'Playback', line: pick('sleepy', T.sleepy, vars(s)) });
  }
  return out;
}

export function musicTeamJoke(team, avg) {
  const [, s] = T.team.find(([min]) => avg >= min);
  return voiced(s.replace('{team}', team));
}

export const voiceTemplates = () => [...Object.values(T).flat(2), ...TUTORIAL.map((s) => s.text)].filter((s) => typeof s === 'string');

export const replayJoke = () => pick('replay', T.replay);

// Rótulo al tocar: elogio si está centrado, insulto cariñoso si está lejos.
const TAP = {
  p: ['¡PERFECTO!', '¡CLAVADO!', '¡MOZART!', '¡FINO!'],
  g: ['¡BIEN!', '¡Muy bien!', '¡Aceptable!'],
  o: ['Casi…', 'Por los pelos', 'Meh', 'Regulín'],
  x: ['¡Patético!', '¡De pena!', '¡Ve a Gaes!', '¡Abuelo!', '¡Pésimo!', '¡Qué vergüenza!', '¡Qué triste!', 'Que Dios te conserve la vista',
    '¿Eso era a propósito?', '¡Ni de casualidad!', '¡Ay, mi madre!', 'Tu abuela lo haría mejor', '¡Socorro!', '¿Seguro que oyes?'],
};
export const tapLabel = (grade) => pick(`tap-${grade}`, TAP[grade] || TAP.x);

// Explicación de la ronda (una vez, antes del primer equipo). act = qué enseña la demo en ese paso.
export const TUTORIAL = [
  { act: 'notes', text: 'A ver, Mozarts. Este juego es para mancos… pero os lo explico, que no tengo mucha fe en vuestro oído.' },
  { act: 'notes', text: 'Cada uno tendrá un instrumento en el móvil. Cuando la bola llegue al aro dorado: ¡tocáis! Ni antes, ni después.' },
  { act: 'perfect', text: 'Cuanto más centrada en el aro, más puntos. Mirad: esto es un perfecto.' },
  { act: 'bad', text: voiced('Y esto… [sarcastic] es lo que vais a hacer vosotros.') },
  { act: 'star', text: 'Las estrellas son para todo el equipo a la vez. Si falla uno, falla el equipo. Como en la vida.' },
  { act: 'notes', text: 'Primero, doce golpes de calentamiento todos juntos: no puntúan, sirven para afinar vuestros móviles. Luego, cada uno lo suyo.' },
  { act: 'notes', text: voiced('Subid el volumen y quitad el modo silencio. Suerte. [mischievously] La vais a necesitar.') },
];
