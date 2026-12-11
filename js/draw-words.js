// Frases de la ronda de dibujo y validación de respuestas (estilo ahorcado).
// Cada frase tiene EXACTAMENTE 3 palabras que cuentan; artículos, preposiciones y conjunciones
// se muestran tal cual y no hay que escribirlas. Se ignoran mayúsculas, tildes y signos.

export const STOP = new Set(['el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a',
  'en', 'con', 'y', 'e', 'o', 'u', 'por', 'para', 'sin', 'sobre', 'su', 'sus']);

export const WORDS_PER_PHRASE = 3;

export const DRAW_PHRASES = [
  'Papá Noel en calzonas', 'Un reno comiendo salchichas', 'Reno volando borracho', 'Cuñado dormido roncando',
  'Abuela bailando reguetón', 'Muñeco de nieve derritiéndose', 'Pavo huyendo asustado', 'Turrón con piernas corriendo',
  'Pastor del belén dormido', 'Rey Mago en patinete', 'Camello con gafas de sol', 'Árbol de Navidad torcido',
  'Elfo levantando pesas', 'Papá Noel en la chimenea', 'Cuñado comiendo uvas', 'Pingüino con bufanda roja',
  'Gato tirando el árbol', 'Perro con cuernos de reno', 'Ángel tocando trompeta', 'Regalo con bomba dentro',
  'Calcetín lleno de carbón', 'Abuelo dormido en el sofá', 'Jefe bailando conga', 'Esquiador cayendo por la montaña',
  'Bola de nieve gigante', 'Trineo con motor cohete', 'Langostino bailando sevillanas', 'Estrella fugaz cayendo',
  'Papá Noel en bikini', 'Reno con nariz roja', 'Cordero asado sonriendo', 'Vaca cantando villancicos',
  'Copa de cava rota', 'Abuela ganando lotería', 'Niño tocando zambomba', 'Fantasma comiendo turrón',
  'Mazapán haciendo yoga', 'Pavo tomando el sol', 'Dinosaurio con gorro navideño', 'Robot repartiendo regalos',
  'Burro tirando trineo', 'Elfo enfadado gritando', 'Chimenea echando humo',
  'Discusión política en la cena', 'Mantel manchado de vino', 'Horno quemando el pavo', 'Abuelo recibiendo calcetines',
  'Turrón rompiendo dientes', 'Tarjeta de crédito llorando', 'Cartera vacía en enero', 'Décimo de lotería arrugado',
  'Jersey navideño horrible', 'Dieta empieza en enero', 'Gimnasio vacío en diciembre', 'Papá Noel en paro',
  'Papá Noel con ciática', 'Reno pidiendo vacaciones', 'Reyes Magos perdidos', 'Pastor del belén en paro',
  'Caganer en primera fila', 'Papá Noel atascado', 'Papá Noel en chanclas', 'Reno con barriga cervecera',
  'Árbol de Navidad ardiendo', 'Muñeco de nieve en la playa', 'Elfo dormido en el váter', 'Camello mal aparcado',
  'Ladrillo envuelto para regalo', 'Botón del pantalón saltando',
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
