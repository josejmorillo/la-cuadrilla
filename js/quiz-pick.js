// Elige las preguntas de una partida a partir del banco + el fichero privado:
// - ~1 de cada 4 es personal (las que llevan "about"), repartidas y nunca la primera.
// - Dificultad mezclada (30 % fácil, 40 % media, 30 % difícil), de menos a más con algo de azar.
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

  const want = { 1: Math.round(nGen * 0.3), 3: Math.round(nGen * 0.3) };
  want[2] = nGen - want[1] - want[3];
  let g = [1, 2, 3].flatMap((d) => take(gen.filter((q) => (q.dif || 2) === d), want[d], hist));
  if (g.length < nGen) g = g.concat(take(gen.filter((q) => !g.includes(q)), nGen - g.length, hist));
  g = g.map((q) => [q, (q.dif || 2) + Math.random() * 1.2]).sort((a, b) => a[1] - b[1]).map(([q]) => q);

  // Personales repartidas por la partida con ±1 de azar (antes caían siempre en las mismas posiciones)
  const p = take(pers, nPers, hist);
  const N = g.length + p.length;
  const slots = new Set();
  p.forEach((_, k) => {
    let at = Math.round(((k + 1) * N) / (p.length + 1)) + Math.floor(Math.random() * 3) - 1;
    at = Math.min(N - 1, Math.max(1, at));
    while (slots.has(at)) at = at + 1 < N ? at + 1 : 1;
    slots.add(at);
  });
  const sorted = [...slots].sort((x, y) => x - y);
  const out = [];
  let gi = 0;
  let pi = 0;
  for (let i = 0; i < N; i++) out.push(sorted[pi] === i ? p[pi++] : g[gi++]);
  return out;
}

export function markPlayed(qs) {
  const set = new Set(qs.map((q) => q.q));
  const hist = [...history().filter((t) => !set.has(t)), ...set].slice(-MAX_HISTORY);
  localStorage.setItem(KEY, JSON.stringify(hist));
}
