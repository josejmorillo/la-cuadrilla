// Chistes de "La Carrera de las Campanas". Plantillas: {name}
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
    '[excited] ¡La carrera de las campanas! Escuchad el patrón y repetidlo en el móvil. [laughs] El que falla se queda atrás, y a la segunda, se estrella.',
  ],
  // pierde una vida y se queda atrás
  lost: [
    '{name}, alias Dori, se ha quedado atrás. Pero no sufráis, que no se acordará.',
    '{name} se queda atrás. Tranquilos, es lo que hace en todas las cenas: quedarse atrás cuando llega la cuenta.',
    '[sarcastic] {name} ha fallado. Normal, si no se acuerda ni del cumpleaños de su madre.',
    '{name} pierde una vida. Le queda una… como neuronas después del cava.',
    '[laughs] {name}, eso no era el patrón, era tu número de la lotería. Y tampoco toca.',
    '{name} tiene la memoria de un pez… y el oído de una tapia.',
    '¡{name} tropieza! Que alguien le apunte el patrón en la servilleta.',
    '[sighs] {name} falla. La última vez que acertó algo fue al elegir pareja… y hay dudas.',
    '{name} se queda atrás. Como en el grupo de WhatsApp: siempre tres mensajes por detrás.',
    '[sarcastic] {name}, si quieres te lo tarareo despacito y con dibujitos.',
    '{name} se ha quedado atrás pensando en el turrón. Normal, es lo único que no se le olvida.',
  ],
  lostMany: [
    '[laughs] ¡Atasco en la carretera! Si la memoria fuera turrón, pasabais hambre.',
    '[sarcastic] Varios fallos a la vez. Qué compenetración. Para lo malo, siempre juntos.',
    'Medio grupo se queda atrás. Luego bien que os acordáis de quién os debe dinero.',
    '¡Fallo en cadena! Esto parece la cola de devoluciones del día veintiséis.',
    '[laughs] Cuántas vidas perdidas. Esto parece la sobremesa a las cinco de la mañana.',
  ],
  // se estrella (sin vidas)
  one: [
    '[laughs] {name} se ha estrellado. ¡Ni el campanero de Notre Dame!',
    '¡Adiós, {name}! Las campanas doblan por ti.',
    '{name} fuera. Dos vidas y las dos tiradas, como las uvas de Nochevieja.',
    '{name} se estrella. Tranquilo, en la próxima cena te dejamos tocar la pandereta.',
    '[sarcastic] {name} eliminado. Tiene más memoria el táper de la abuela.',
    'Y {name} a la cuneta. Ni con dos vidas… ni con tres te salvabas.',
    '[sighs] {name} se estrella. Que alguien llame a la grúa… y a un otorrino.',
  ],
  many: [
    '[laughs] ¡Choque en cadena! Esto parece la Puerta del Sol en Nochevieja.',
    '[shouts] ¡Accidente múltiple! Que venga la ambulancia… y el afinador.',
    '[sarcastic] Varios se estrellan a la vez. Al menos en algo vais en equipo.',
    '¡Cuneta llena! Ya podéis montar vuestro propio villancico: el de los peces en el río.',
  ],
  // un crack
  star: [
    'Guau {name}, ¡memoria de elefante!',
    '[sarcastic] {name} no falla ni una. Sospechoso… ¿llevas chuleta?',
    '{name}, tanta memoria y luego no te acuerdas de traer el postre.',
    '{name}: memoria de elefante… y tripa de elefante después de la cena.',
    '[excited] ¡{name} va como un tiro! Que le hagan control antidopaje… de polvorones.',
    '{name} lo clava. [sarcastic] Seguro que de pequeño era el pesado de la flauta.',
  ],
  allOut: [
    '[laughs] ¡Se han estrellado todos! El villancico más corto de la historia.',
    '¡Nadie llega! [sighs] Las campanas se quedan sin público y yo sin ganas de vivir.',
  ],
  winOne: [
    '[excited] ¡{name} llega el primero! Tiene más oído que Raphael.',
    '[excited] ¡{name} campeón de las campanas! Que le pongan en el campanario… y que no baje.',
    '{name} gana. Con esa memoria, que se encargue de acordarse de la próxima cena.',
  ],
  winMany: [
    '[excited] ¡Empate en cabeza! Esto es un coro, no una carrera.',
    '[excited] ¡Varios en cabeza! Os contrato para la misa del gallo.',
  ],
  lastOne: [
    '{name} sobrevive en solitario. [sarcastic] Qué soledad tan musical.',
  ],
};

// Epitafios (solo escritos) para el cartel de cada estrellado
const RIP = ['Confundió el do con el re', 'Se le cruzó el polvorón', 'Tenía el móvil al revés', 'Oído de tapia', 'Le pudo el cava',
  'Campana de palo', 'Tocó la de la vecina', 'Dedos de mantequilla', 'Se lo sabía, dice', 'Estaba mirando el turrón',
  'Culpa al wifi', 'Iba a su ritmo', 'Pensaba en la sobremesa', 'Le picaba la nariz', 'Memoria de pez', 'Alias Dori',
  'Ni con chuleta', 'Tocaba de oído… ajeno', 'Dos vidas, cero neuronas'];
let ripLeft = [];
export function epitaph() {
  if (!ripLeft.length) ripLeft = [...RIP].sort(() => Math.random() - 0.5);
  return ripLeft.pop();
}

export const voiceTemplates = () => Object.values(T).flat();
export const bellsTutorial = () => T.tutorial.map(voiced);
// names: los que se acaban de estrellar; alive: cuántos siguen
export function crashJoke(names, alive) {
  if (!alive) return pick('allOut');
  if (names.length === 1) return pick('one', { name: names[0] });
  return pick('many');
}
export const lostJoke = (names) => (names.length === 1 ? pick('lost', { name: names[0] }) : pick('lostMany'));
export const starJoke = (name) => pick('star', { name });
export const winJoke = (names) => (names.length === 1 ? pick('winOne', { name: names[0] }) : pick('winMany'));
export const lastOneJoke = (name) => pick('lastOne', { name });
