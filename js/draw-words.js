// Frases de la ronda de dibujo y validación de respuestas (estilo ahorcado).
// Cada frase tiene EXACTAMENTE 3 palabras que cuentan; artículos, preposiciones y conjunciones
// se muestran tal cual y no hay que escribirlas. Se ignoran mayúsculas, tildes y signos.

export const STOP = new Set(['el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a',
  'en', 'con', 'y', 'e', 'o', 'u', 'por', 'para', 'sin', 'sobre', 'su', 'sus']);

export const WORDS_PER_PHRASE = 3;

// {persona} se cambia al azar por el nombre de un jugador de la partida (fillPersona)
export const DRAW_PHRASES = [
  // Papá Noel
  'Papá Noel en calzoncillos',
  'Papá Noel atascado',
  'Papá Noel sin barba',
  'Papá Noel sin trineo',
  'Papá Noel en patines',
  'Papá Noel en bikini',
  'Papá Noel en chanclas',
  'Papá Noel en paro',
  'Papá Noel con ciática',
  // Reyes Magos y belén
  'Rey Mago en camello',
  'Rey Mago sin corona',
  'Los Reyes Magos perdidos',
  'Baltasar montando en patinete',
  'Melchor roncando en el camello',
  'Gaspar repartiendo carbón',
  'El camello escupiendo al rey',
  'Un camello con gafas de sol',
  'Un camello mal aparcado',
  'El pastor contando ovejas',
  'El pastor del belén dormido',
  'El pastor del belén en huelga',
  'El caganer en primera fila',
  'Un ángel tocando la trompeta',
  'Un burro tirando del trineo',
  // Renos, elfos y duendes
  'Un reno comiendo polvorones',
  'Un reno comiendo salchichas',
  'Un reno volando borracho',
  'Un reno escapándose del trineo',
  'Un reno estornudando purpurina',
  'Un reno jugando a la petanca',
  'Un reno con la nariz roja',
  'Un reno con barriga cervecera',
  'Un reno pidiendo vacaciones',
  'Un elfo haciendo abdominales',
  'Un elfo levantando pesas',
  'Un elfo robando caramelos',
  'Un elfo pidiendo un aumento',
  'Un elfo gritando enfadado',
  'Un elfo dormido en el váter',
  'Un duende escondiendo los regalos',
  // La familia
  '{persona} friendo croquetas',
  '{persona} bailando sevillanas',
  '{persona} haciendo twerking',
  '{persona} ganando al bingo',
  '{persona} jugando a la Play',
  '{persona} quemando los mantecados',
  '{persona} abriendo los regalos',
  '{persona} cortando el jamón',
  '{persona} roncando en el sofá',
  '{persona} recibiendo calcetines',
  '{persona} resbalándose en el hielo',
  '{persona} cantando rancheras',
  '{persona} contando chistes',
  '{persona} bailando reguetón',
  '{persona} durmiéndose en misa',
  '{persona} atragantándose con las uvas',
  '{persona} bebiendo champán',
  '{persona} durmiendo en la mesa',
  '{persona} ligando en Nochevieja',
  '{persona} disfrazándose de reno',
  '{persona} ganando la lotería',
  '{persona} bailando la conga',
  'La familia cantando karaoke',
  '{persona} espiando los regalos',
  '{persona} robando bombones',
  '{persona} tocando la zambomba',
  '{persona} rompiendo los adornos',
  // Comida
  'El pavo huyendo del cocinero',
  'El pavo quemándose en el horno',
  'Un pavo tomando el sol',
  'Un langostino saltando de la sartén',
  'Un langostino bailando sevillanas',
  'Un turrón huyendo de {persona}',
  'Un cordero asado sonriendo',
  'Un mazapán haciendo yoga',
  'Un fantasma comiendo turrón',
  'Una copa de cava rota',
  'Un mantel manchado de vino',
  // Animales y otros personajes
  'El gato tirando el árbol',
  'El gato jugando con el espumillón',
  'El perro robando el turrón',
  'Un perro con cuernos de reno',
  'Un pingüino con bufanda roja',
  'Una vaca cantando villancicos',
  'Un dinosaurio con gorro navideño',
  'Un robot repartiendo regalos',
  'Un muñeco de nieve derritiéndose',
  'Un muñeco de nieve en la playa',
  // Decoración y escenas
  'El árbol cayendo sobre {persona}',
  'Un árbol de Navidad torcido',
  'Un árbol de Navidad ardiendo',
  'La estrella cayéndose del árbol',
  'Una bola rodando por las escaleras',
  'Una bola de nieve gigante',
  'Una estrella fugaz cayendo',
  'Una chimenea echando humo',
  'Un calcetín lleno de carbón',
  'Un regalo con una bomba dentro',
  'Un ladrillo envuelto para regalo',
  'Un jersey navideño horrible',
  'Un trineo bajando la montaña',
  'Un trineo con motor de cohete',
  'Un esquiador perdiendo el equilibrio',
  // Cuesta de enero
  'Una discusión política en la cena',
  'Una tarjeta de crédito llorando',
  'Una cartera vacía en enero',
  'Un décimo de lotería arrugado',
  'La dieta empieza en enero',
  'Un gimnasio vacío en diciembre',
  'El botón del pantalón saltando',
];

// minúsculas, sin tildes ni signos ("Papá" → "papa", "muñeco" → "muneco")
export const key = (w) => String(w ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

// "Papá Noel en calzonas" → [{ w:'Papá', k:'papa', stop:false, i:0 }, …, { w:'en', stop:true }, …]
// i = índice entre las palabras que cuentan.
export function parsePhrase(text) {
  let i = 0;
  return String(text).trim().split(/\s+/).filter((w) => key(w)).map((w) => {
    const k = key(w);
    const stop = STOP.has(k);
    return stop ? { w, k, stop } : { w: w.replace(/[^\p{L}\p{N}]/gu, ''), k, stop, i: i++ };
  });
}

// "{persona} friendo croquetas" → "Paula friendo croquetas": un jugador al azar con nombre de una sola
// palabra (para que sigan siendo 3). Sin nombres válidos, un familiar genérico ("El cuñado" = 1 palabra).
export const PERSONA = '{persona}';
const FAMILIARES = ['La abuela', 'El abuelo', 'El cuñado', 'La cuñada', 'El tío', 'La tía', 'El primo', 'La prima'];
export function fillPersona(text, names = []) {
  if (!String(text).includes(PERSONA)) return text;
  const ok = [...new Set(names.map((n) => String(n ?? '').trim()))]
    .filter((n) => /^[\p{L}][\p{L}'-]*$/u.test(n) && !STOP.has(key(n)) && key(n));
  const pool = ok.length ? ok : FAMILIARES;
  const who = pool[Math.floor(Math.random() * pool.length)];
  return String(text).replace(PERSONA, who);
}

export const contentKeys = (text) => parsePhrase(text).filter((t) => !t.stop).map((t) => t.k);
export const isValidPhrase = (text) => contentKeys(text).length === WORDS_PER_PHRASE;

// Compara un intento con las palabras del equipo. found[j] = la palabra j ya está acertada (por quien sea).
// got = índices nuevos acertados; dup = ha escrito alguna que ya estaba (no cuenta como fallo: puede que
// aún no le hubiera llegado el aviso). Fallo = ni got ni dup. El orden y las palabras de unión dan igual.
export function classifyGuess(guess, keys, found = []) {
  const got = new Set();
  let dup = false;
  for (const k of String(guess).split(/\s+/).map(key).filter((x) => x && !STOP.has(x))) {
    const idx = keys.findIndex((t, j) => t === k && !found[j] && !got.has(j));
    if (idx >= 0) got.add(idx);
    else if (keys.some((t, j) => t === k && found[j])) dup = true;
  }
  return { got: [...got], dup };
}
export const checkGuess = (guess, keys, found = []) => classifyGuess(guess, keys, found).got;

// Puntos: cada palabra vale 300 al instante y 100 al límite, para quien la acierta primero.
// Cada intento fallido resta a quien lo hace (y a su equipo). El dibujante gana un bonus por palabra.
// Acertar una palabra +10 (+5 si es en la primera mitad del tiempo) · cada fallo −5 · el dibujante +5 por palabra.
export const wordPoints = (ms, limitMs) => 10 + (ms <= limitMs / 2 ? 5 : 0);
export const FAIL_PENALTY = 5;
export const DRAWER_BONUS = 5; // por cada palabra que aciertan sus compañeros
export const LOCK_MS = 2000; // bloqueo tras un fallo

// Pistas: posiciones [palabra, letra] que se van revelando con el tiempo (al 50 % y al 75 %).
export const HINT_AT = [0.5, 0.75];
export function pickHint(text, hints = []) {
  const taken = new Set(hints.map(([w, c]) => `${w}.${c}`));
  const free = [];
  parsePhrase(text).filter((t) => !t.stop).forEach((t) => {
    // como mucho deja una letra sin revelar por palabra
    const inWord = hints.filter(([w]) => w === t.i).length;
    if (inWord >= [...t.w].length - 1) return;
    [...t.w].forEach((_, c) => { if (!taken.has(`${t.i}.${c}`)) free.push([t.i, c]); });
  });
  return free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

// HTML del "ahorcado": huecos por letra, pistas reveladas y palabras ya acertadas (solo en el móvil).
export function maskHtml(text, { hints = [], found = [], reveal = false } = {}) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return parsePhrase(text).map((t) => {
    if (t.stop) return `<span class="mw stop">${esc(t.w.toLowerCase())}</span>`;
    const open = reveal || found[t.i];
    const letters = [...t.w].map((ch, c) => {
      const show = open || hints.some(([w, cc]) => w === t.i && cc === c);
      return `<i class="${show ? 'on' : ''}">${show ? esc(ch.toUpperCase()) : ''}</i>`;
    }).join('');
    return `<span class="mw ${found[t.i] ? 'ok' : ''}">${letters}</span>`;
  }).join('');
}
