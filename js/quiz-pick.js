// Elige las preguntas de una partida a partir del banco + el fichero privado:
// - ~1 de cada 4 es personal (las que llevan "about"), repartidas y nunca la primera.
// - Dificultad mezclada (40 % fácil, 35 % media, 25 % difícil), de menos a más con algo de azar.
// - Sin repetir entre partidas: historial de las últimas jugadas en localStorage.
import { shuffle } from './common.js';

const KEY = 'lc.quizUsed';
const MAX_HISTORY = 100;

function history() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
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
  const nPers = Math.min(pers.length, Math.round(n / 4));
  const nGen = Math.min(gen.length, n - nPers);

  const want = { 1: Math.round(nGen * 0.4), 3: Math.round(nGen * 0.25) };
  want[2] = nGen - want[1] - want[3];
  let g = [1, 2, 3].flatMap((d) => take(gen.filter((q) => (q.dif || 2) === d), want[d], hist));
  if (g.length < nGen) g = g.concat(take(gen.filter((q) => !g.includes(q)), nGen - g.length, hist));
  g = g.map((q) => [q, (q.dif || 2) + Math.random() * 1.2]).sort((a, b) => a[1] - b[1]).map(([q]) => q);

  const p = take(pers, nPers, hist);
  const out = [...g];
  p.forEach((q, k) => out.splice(Math.max(1, Math.round(((k + 1) * (g.length + p.length)) / (p.length + 1))), 0, q));
  return out;
}

export function markPlayed(qs) {
  const set = new Set(qs.map((q) => q.q));
  const hist = [...history().filter((t) => !set.has(t)), ...set].slice(-MAX_HISTORY);
  localStorage.setItem(KEY, JSON.stringify(hist));
}
