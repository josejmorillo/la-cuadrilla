// Elige las preguntas de una partida a partir del banco + el fichero privado:
// - ~40 % personales (las que llevan "about") si hay bastantes, repartidas y nunca la primera.
// - Dificultad mezclada (30 % fácil, 40 % media, 30 % difícil), de menos a más con algo de azar.
// - Sin repetir en la misma sesión (varias partidas mientras no se cierre el navegador): cada pregunta
//   se apunta en sessionStorage al lanzarse (aunque la partida se corte). Si ya no quedan nuevas,
//   se repiten las lanzadas hace más tiempo.
import { shuffle } from './common.js';

const KEY = 'lc.quizUsed';
const MAX_HISTORY = 500;
export const PERSONAL_SHARE = 0.4;

function history() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { return []; }
}

// Primero las no jugadas recientemente; si no llegan, las más antiguas del historial.
function take(list, n, hist) {
  const age = (q) => { const i = hist.indexOf(q.q); return i < 0 ? -1 : i; };
  const fresh = shuffle(list.filter((q) => age(q) < 0));
  const old = list.filter((q) => age(q) >= 0).sort((a, b) => age(a) - age(b));
  return [...fresh, ...old].slice(0, n);
}

export function pickQuestions(pool, n) {
  const hist = history();
  const pers = pool.filter((q) => q.about);
  const gen = pool.filter((q) => !q.about);
  const nPers = Math.min(pers.length, Math.round(n * PERSONAL_SHARE));
  const nGen = Math.min(gen.length, n - nPers);

  const want = { 1: Math.round(nGen * 0.3), 3: Math.round(nGen * 0.3) };
  want[2] = nGen - want[1] - want[3];
  let g = [1, 2, 3].flatMap((d) => take(gen.filter((q) => (q.dif || 2) === d), want[d], hist));
  if (g.length < nGen) g = g.concat(take(gen.filter((q) => !g.includes(q)), nGen - g.length, hist));
  g = g.map((q) => [q, (q.dif || 2) + Math.random() * 1.2]).sort((a, b) => a[1] - b[1]).map(([q]) => q);

  // Personales intercaladas: nunca la primera ni dos seguidas. Cada personal va tras una genérica
  // distinta (huecos repartidos a lo largo de la partida con ±1 de azar).
  const p = take(pers, nPers, hist).slice(0, g.length);
  const gaps = [];
  p.forEach((_, k) => {
    const lo = k ? gaps[k - 1] + 1 : 0;
    const hi = g.length - (p.length - k);
    const at = Math.floor(((k + 0.5) * g.length) / p.length) + Math.floor(Math.random() * 3) - 1;
    gaps.push(Math.min(hi, Math.max(lo, at)));
  });
  const out = [];
  let pi = 0;
  g.forEach((q, i) => {
    out.push(q);
    if (gaps[pi] === i) out.push(p[pi++]);
  });
  return out;
}

export function markPlayed(qs) {
  const set = new Set(qs.map((q) => q.q));
  const hist = [...history().filter((t) => !set.has(t)), ...set].slice(-MAX_HISTORY);
  sessionStorage.setItem(KEY, JSON.stringify(hist));
}
