// Chistes de "La Carrera de las Campanas". Plantillas: {name} {h} {n}
// Los dichos van con voz (voicedTpl); los epitafios de los estrellados solo se escriben en la pantalla.
import { voiced, voicedTpl } from './voice.js';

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

const T = {
  tutorial: [
    '[excited] ¡La carrera de las campanas! Escuchad el patrón y repetidlo en el móvil. [laughs] El que falla, se estrella.',
  ],
  one: [
    '[laughs] {name} se ha estrellado. ¡Ni el campanero de Notre Dame!',
    '¡Pum! {name} fuera. Tiene el oído de una zambomba.',
    '{name} ha tocado otra campana. [sarcastic] La de la iglesia de al lado.',
    '[sighs] {name} se queda en la cuneta. Que alguien le pase un polvorón.',
    '{name} se estrella. [laughs] Eso no era un villancico, era una alarma.',
    '¡Adiós, {name}! Las campanas doblan por ti.',
  ],
  many: [
    '[laughs] ¡Choque en cadena! Esto parece la Puerta del Sol en Nochevieja.',
    '¡Menudo atasco de campanas! Grúa para todos.',
    '[shouts] ¡Accidente múltiple! Que venga la ambulancia… y el afinador.',
    '[sarcastic] Varios se estrellan a la vez. Al menos van en equipo.',
  ],
  none: [
    'Nadie se estrella. [sarcastic] Sospechoso… ¿habéis ensayado en casa?',
    '¡Todos siguen! De momento. [laughs]',
    'Ni un accidente. Esto se va a poner feo.',
  ],
  allOut: [
    '[laughs] ¡Se han estrellado todos! El villancico más corto de la historia.',
    '¡Nadie llega! [sighs] Las campanas se quedan sin público.',
  ],
  winOne: [
    '[excited] ¡{name} llega a la meta! Tiene más oído que Raphael.',
    '[excited] ¡{name} campeón de las campanas! Que le pongan en el campanario.',
  ],
  winMany: [
    '[excited] ¡Varios llegan a la meta! Esto es un coro, no una carrera.',
    '[excited] ¡Meta! Os contrato para la misa del gallo.',
  ],
  lastOne: [
    '{name} sobrevive en solitario. [sarcastic] Qué soledad tan musical.',
  ],
};

// Epitafios (solo escritos) para el cartel de cada estrellado
const RIP = ['Confundió el do con el re', 'Se le cruzó el polvorón', 'Tenía el móvil al revés', 'Oído de tapia', 'Le pudo el cava',
  'Campana de palo', 'Tocó la de la vecina', 'Dedos de mantequilla', 'Se lo sabía, dice', 'Estaba mirando el turrón',
  'Culpa al wifi', 'Iba a su ritmo', 'Pensaba en la sobremesa', 'Le picaba la nariz'];
let ripLeft = [];
export function epitaph() {
  if (!ripLeft.length) ripLeft = [...RIP].sort(() => Math.random() - 0.5);
  return ripLeft.pop();
}

export const voiceTemplates = () => Object.values(T).flat();
export const bellsTutorial = () => T.tutorial.map(voiced);
// names: nombres de los que se acaban de estrellar en este hito; alive: los que siguen
export function crashJoke(names, alive) {
  if (!alive) return pick('allOut');
  if (!names.length) return pick('none');
  if (names.length === 1) return pick('one', { name: names[0] });
  return pick('many');
}
export const winJoke = (names) => (names.length === 1 ? pick('winOne', { name: names[0] }) : pick('winMany'));
export const lastOneJoke = (name) => pick('lastOne', { name });
