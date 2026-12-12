// MÍMICA — comentarios del presentador tras cada mímica (mismo patrón que turnJokes del dibujo).
// {n} = mimo, {team} = equipo, {k} = palabras sacadas, {m} = palabras totales, {g} = adivinador, {s} = tiempo, {f} = fallos
import { sayMs } from './common.js';
import { voicedTpl } from './voice.js';

const T = {
  intro: ['Mímica de {n}, de {team}. Sin hablar, ¿eh?'],
  turnAll: [
    'Pleno con la mímica de {n}. [amazed] Que le den un Goya.',
    '{team} lo han sacado todo. O se conocen demasiado, o {n} ha hablado bajito.',
    'Todo acertado. [laughs] Marcel Marceau acaba de revolverse en la tumba, de envidia.',
  ],
  turnSome: [
    '{k} de {m}. {n} ha hecho lo que ha podido. Y lo que ha podido es poco.',
    'Medio equipo lo ha pillado. La otra mitad pensaba que {n} estaba bailando.',
    '{k} palabras de {m}. [sarcastic] Hay talento. Escondido, pero hay.',
  ],
  turnNone: [
    'Nadie ha entendido a {n}. [laughs] Parecía un pulpo en un garaje.',
    'Cero. {n} hacía mímica y {team} veían un ataque de tos.',
    'Ni una palabra. O {n} actúa fatal, o {team} no levantan la vista del móvil.',
    '[sighs] {n} lo ha dado todo. Y todo no era nada.',
  ],
  turnPass: [
    '{n} se ha rendido. Hasta el cuerpo ha dicho basta.',
    '{n} tira la toalla. Y la toalla tampoco sabía qué hacía.',
  ],
  turnFast: [
    '{g} ha sacado la primera en {s}. [suspicious] ¿Habíais ensayado?',
    '¡{g}, primera palabra en {s}! Lee los gestos como lee el menú.',
  ],
  turnSpam: [
    '{g} ha fallado {f} veces. [sarcastic] Escribe más rápido de lo que piensa.',
    '{g}: {f} fallos. {g} lo intenta todo menos mirar al mimo.',
  ],
};

const used = new Map();
function pick(cat, vars = {}) {
  const list = T[cat];
  const u = used.get(cat) || new Set();
  let free = list.filter((_, k) => !u.has(k));
  if (!free.length) { u.clear(); free = list; }
  const s = free[Math.floor(Math.random() * free.length)];
  u.add(list.indexOf(s));
  used.set(cat, u);
  return voicedTpl(s, vars);
}

export const mimeIntro = (n, team) => pick('intro', { n, team });

// r = { mimeName, team, ok (palabras sacadas), of (palabras), pass, fastest: {n, ms}, spammer: {n, f} }
export function mimeTurnJokes(r) {
  const vars = { n: r.mimeName, team: r.team, k: r.ok, m: r.of };
  if (r.spammer?.f >= 3 && Math.random() < 0.4) return [pick('turnSpam', { g: r.spammer.n, f: r.spammer.f })];
  if (r.fastest && r.ok && Math.random() < 0.3) return [pick('turnFast', { g: r.fastest.n, s: sayMs(r.fastest.ms) })];
  return [pick(r.pass && r.ok < r.of ? 'turnPass' : r.ok === r.of && r.of ? 'turnAll' : r.ok ? 'turnSome' : 'turnNone', vars)];
}

// Plantillas que se dicen (para precalentar la voz pro)
export const mimeVoice = () => Object.values(T).flat();
