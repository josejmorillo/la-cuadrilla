// Ronda "La Carrera de las Campanas" (tipo Simon): lógica pura compartida por pantalla, móvil, bots y tests.
// 4 campanas con sonido distinto. En cada ronda suena un patrón; cada jugador lo repite en su móvil.
// Acertar = avanzar un hito; fallar = perder una vida y quedarse atrás; sin vidas = estrellado.

// Campanas: color, nombre y frecuencia (sol-do-mi-sol: suenan bien juntas y se distinguen).
export const BELLS = [
  { color: '#e63946', name: 'Roja', f: 392.0 },
  { color: '#ffc93c', name: 'Dorada', f: 523.25 },
  { color: '#2a9d55', name: 'Verde', f: 659.25 },
  { color: '#1d70d6', name: 'Azul', f: 783.99 },
];

// Rondas (una por hito de la carretera): n = campanadas del patrón, step = ms entre campanadas al enseñarlo.
export const HITOS = [
  { n: 3, step: 720 },
  { n: 4, step: 640 },
  { n: 5, step: 560 },
  { n: 6, step: 490 },
  { n: 7, step: 420 },
];

// Puntos escalonados por hito superado y extra por rapidez entre los que lo superan (1º, 2º, 3º, 4º).
export const HITO_PTS = [5, 8, 12, 16, 20];
export const SPEED_PTS = [5, 3, 2, 1];
export const META_BONUS = 10; // por llegar a la meta (acertar todos los patrones)
export const LIVES = 2; // vidas por defecto (lobby: 1-3)

// Tiempo para repetir el patrón (ms), desde que el móvil enseña las campanas.
export const limitFor = (n) => 2000 + n * 800;

// Patrón aleatorio: en el primer hito sin repetir campana seguida; luego, nunca 3 iguales seguidas.
export function makePattern(n, hito = 0, rnd = Math.random) {
  const out = [];
  while (out.length < n) {
    const b = Math.floor(rnd() * BELLS.length);
    const k = out.length;
    if (hito === 0 && k > 0 && out[k - 1] === b) continue;
    if (k > 1 && out[k - 1] === b && out[k - 2] === b) continue;
    out.push(b);
  }
  return out;
}

// ¿Ha repetido bien el patrón? taps = campanas pulsadas en orden.
export function isCorrect(taps, seq) {
  const t = Object.values(taps || {});
  return t.length === seq.length && seq.every((b, i) => Number(t[i]) === b);
}

// Puntos de un hito: entries = [{ pid, ok, ms }] → { pid: { pts, rank } } (rank = puesto por rapidez, 1 = el más rápido)
export function hitoPoints(entries, hito, last = false) {
  const okd = entries.filter((e) => e.ok).sort((a, b) => a.ms - b.ms);
  const out = {};
  okd.forEach((e, k) => {
    out[e.pid] = { pts: HITO_PTS[Math.min(hito, HITO_PTS.length - 1)] + (SPEED_PTS[k] || 0) + (last ? META_BONUS : 0), rank: k + 1 };
  });
  return out;
}

// Clasificación final: más hitos superados primero; a igualdad, menos tiempo total.
export function rankRunners(rows) {
  return [...rows].sort((a, b) => b.hitos - a.hitos || a.time - b.time || b.pts - a.pts);
}

// Campana en SVG (la pinta igual la pantalla y el móvil). color: relleno.
export function bellSvg(color) {
  return `<svg viewBox="0 0 100 112" aria-hidden="true"><g class="bell-body">
    <circle cx="50" cy="11" r="7" fill="none" stroke="#140c0c" stroke-width="5"/>
    <path d="M50 17C30 17 24 37 24 57C24 73 18 81 10 87H90C82 81 76 73 76 57C76 37 70 17 50 17Z" fill="${color}" stroke="#140c0c" stroke-width="5" stroke-linejoin="round"/>
    <path d="M37 30C32 38 31 50 31 62" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="6" stroke-linecap="round"/>
    <rect x="7" y="85" width="86" height="10" rx="5" fill="${color}" stroke="#140c0c" stroke-width="5"/>
    </g><circle class="bell-clap" cx="50" cy="102" r="8" fill="#140c0c"/></svg>`;
}
