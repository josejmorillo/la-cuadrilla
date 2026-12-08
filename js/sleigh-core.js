// Física y reglas de la ronda "Los Renos del Polvorón" (sin DOM: se puede probar con node).
// Mundo en metros, vista cenital: x = lateral (derecha +), y = avance cuesta abajo (+).
// Ángulos en grados: 0 = derecha, 90 = delante. Cada reno está en un punto del círculo alrededor del
// trineo y su pedo empuja el trineo en la dirección CONTRARIA (lejos de él), como los hipopótamos.

export const CFG = {
  dt: 1 / 60,
  gravity: 1.7, // la cuesta tira del trineo hacia delante (m/s²)
  dragX: 0.16, // rozamiento lateral MUY bajo: lo que empujas se queda resbalando
  dragY: 0.3, // velocidad punta ≈ gravity / dragY ≈ 5,7 m/s (pausado)
  vMax: 12,
  thrust: 4.2, // aceleración (m/s²) de un reno MIENTRAS se tira el pedo, en un equipo de 4; se reparte según el nº de renos
  gasDrain: 0.75, // depósito que se gasta por segundo de pedo (lleno = ~1,3 s seguidos)
  gasRegen: 0.3, // recarga por segundo sin pedo
  minPuff: 0.15, // un toque corto cuenta como pedete de 0,15 s
  maxHold: 2.5, // seguridad: un pedo nunca dura más (por si se pierde el "suelto" en la red)
  r: 1.3, // radio del trineo: el disco de color es exactamente lo que choca
  crashFreeze: 1.8, // segundos parado tras un choque (caída por la cornisa o pino)
  ghost: 2.2, // segundos de invulnerabilidad al volver
  lives: 3,
  timeLimit: 150,
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const rad = (a) => (a * Math.PI) / 180;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- recorrido ----------
export const OBST = [
  { e: '🎄', r: 1.25, w: 6 },
  { e: '⛄', r: 1.05, w: 2 },
  { e: '🎁', r: 0.85, w: 1 },
];

// Forma del recorrido (ajustable): amplitud (m) y periodo (m) de las ondas que suman la curva.
export const TRACK = { waves: [{ A: 7, P: 220 }, { A: 2.5, P: 95 }, { A: 0.8, P: 41 }], trees: true };

// Mismo recorrido para todos los equipos (misma semilla): carrera justa.
export function makeTrack(seed = 1, fast = false) {
  const rnd = mulberry32(seed);
  const L = fast ? 150 : 460;
  const waves = TRACK.waves.map((w) => ({ ...w, ph: rnd() * Math.PI * 2 }));
  const raw = (y) => waves.reduce((s, w) => s + w.A * Math.sin((2 * Math.PI * y) / w.P + w.ph), 0);
  const y0 = raw(0);
  const center = (y) => smooth(clamp((y - 25) / 90, 0, 1)) * (raw(y) - y0);
  const halfW = (y) => 10 - 2.5 * clamp(y / L, 0, 1);

  const rows = [];
  const items = [];
  const pick = () => {
    const tot = OBST.reduce((s, o) => s + o.w, 0);
    let k = rnd() * tot;
    return OBST.find((o) => (k -= o.w) < 0) || OBST[0];
  };
  for (let y = fast ? 45 : 60; y < L - 20; y += 24 + rnd() * 14) {
    const c = center(y);
    const w = halfW(y);
    const n = w > 7.6 && rnd() < 0.45 ? 2 : 1;
    let row = null;
    for (let tries = 0; tries < 30 && !row; tries++) {
      const objs = [];
      for (let i = 0; i < n; i++) {
        const o = pick();
        // sesgo al centro: obliga a esquivar en vez de ir siempre por el medio
        const u = (rnd() + rnd()) / 2 - 0.5;
        objs.push({ x: c + u * 2 * (w - 1.5), y: y + (i ? rnd() * 3 - 1.5 : 0), r: o.r, e: o.e });
      }
      // huecos útiles: lejos del borde (si el hueco está pegado al borde de una curva, es una trampa)
      const band = w - 3;
      const gaps = freeGaps(c, w, objs).map(([a, b]) => [Math.max(a, c - band), Math.min(b, c + band)]).filter(([a, b]) => b - a >= 1.6);
      if (gaps.length) row = { y, objs, gaps };
    }
    if (row && TRACK.trees) { rows.push(row); items.push(...row.objs); }
  }
  return { seed, L, center, halfW, rows, items, fast };
}

// Intervalos de x por los que puede pasar el CENTRO del trineo a la altura de una fila de obstáculos.
function freeGaps(c, w, objs) {
  let gaps = [[c - w + CFG.r, c + w - CFG.r]];
  for (const o of objs) {
    const lo = o.x - o.r - CFG.r - 0.2;
    const hi = o.x + o.r + CFG.r + 0.2;
    gaps = gaps.flatMap(([a, b]) => {
      if (hi <= a || lo >= b) return [[a, b]];
      const out = [];
      if (lo > a) out.push([a, lo]);
      if (hi < b) out.push([hi, b]);
      return out;
    });
  }
  return gaps;
}

// ---------- renos ----------
// Reparto en círculo. Con 2 jugadores, los dos detrás en diagonal; con 1, maneja los dos renos traseros.
export function reindeerAngles(n) {
  if (n <= 2) return [-20, 200]; // casi a los lados: si no, solo podrían girar acelerando
  return Array.from({ length: n }, (_, i) => -90 + (360 * (i + 0.5)) / n);
}

// ids ya barajados → [{ pid, k, a }] (k = índice del reno de ese jugador: 0 o 1 si va solo)
export function assignReindeer(ids) {
  const angles = reindeerAngles(ids.length);
  if (ids.length === 1) return angles.map((a, k) => ({ pid: ids[0], k, a }));
  return ids.map((pid, i) => ({ pid, k: 0, a: angles[i] }));
}

export const pushDir = (a) => ({ x: -Math.cos(rad(a)), y: -Math.sin(rad(a)) });
export const pushStrength = (nReindeer) => (CFG.thrust * 4) / Math.max(2, nReindeer); // m/s² por reno

// Flecha para el móvil: hacia dónde empuja este reno (en pantalla, "delante" es arriba).
export function arrowFor(a) {
  const d = pushDir(a);
  const ang = (Math.atan2(d.y, d.x) * 180) / Math.PI;
  const arrows = ['➡️', '↗️', '⬆️', '↖️', '⬅️', '↙️', '⬇️', '↘️'];
  return arrows[((Math.round(ang / 45) % 8) + 8) % 8];
}

// Depósito: baja mientras el pedo dura, sube cuando no.
export function gasTick(gas, dt, on = false) { return clamp(gas + (on ? -CFG.gasDrain : CFG.gasRegen) * dt, 0, 1); }

// ---------- trineo ----------
// x0: carril de salida (para que los equipos no salgan unos encima de otros en la vista compartida)
export function makeSleigh(seed = 1, x0 = 0) {
  const r = mulberry32(seed * 7 + 3);
  return {
    x: x0, y: 0, vx: 0, vy: 0, t: 0, x0,
    lives: CFG.lives, freeze: 0, ghost: 0,
    status: 'ready', // ready → play → done | dead | out
    finishT: null, crashes: [], fartT: 0,
    windPh: r() * 10, windA: 0.35 + r() * 0.25,
  };
}

// Empuje del reno en ángulo a durante secs segundos (acc = pushStrength). Devuelve false si no cuenta.
export function applyThrust(s, a, acc, secs) {
  if (s.freeze > 0 || (s.status !== 'play' && s.status !== 'ready')) return false;
  const d = pushDir(a);
  s.vx += d.x * acc * secs;
  s.vy += d.y * acc * secs;
  s.fartT += secs;
  return true;
}

const wind = (s) => s.windA * (Math.sin(s.t * 0.55 + s.windPh) + 0.5 * Math.sin(s.t * 1.7 + s.windPh * 2));

// Un paso fijo de física. Devuelve un evento si pasa algo ('crash' | 'dead' | 'done' | 'out' | 'respawn').
export function step(s, track, dt = CFG.dt) {
  if (s.status === 'ready') { // calentamiento: el trineo está atado con un muelle a la salida
    s.vx += (-6 * (s.x - s.x0) - 2.2 * s.vx) * dt;
    s.vy += (-6 * s.y - 2.2 * s.vy) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    return null;
  }
  if (s.status !== 'play') return null;
  s.t += dt;
  if (s.t >= CFG.timeLimit) { s.status = 'out'; return { type: 'out' }; }
  if (s.freeze > 0) {
    s.freeze -= dt;
    if (s.freeze > 0) return null;
    s.x = track.center(s.y);
    s.vx = 0;
    s.vy = 2.5;
    s.ghost = CFG.ghost;
    return { type: 'respawn' };
  }
  s.ghost = Math.max(0, s.ghost - dt);
  s.vx += wind(s) * dt;
  s.vy += CFG.gravity * dt;
  s.vx *= Math.exp(-CFG.dragX * dt);
  s.vy *= Math.exp(-CFG.dragY * dt);
  const sp = Math.hypot(s.vx, s.vy);
  if (sp > CFG.vMax) { s.vx *= CFG.vMax / sp; s.vy *= CFG.vMax / sp; }
  if (s.vy < -2) s.vy = -2;
  s.x += s.vx * dt;
  s.y = Math.max(0, s.y + s.vy * dt);
  if (s.y >= track.L) { s.status = 'done'; s.finishT = s.t; return { type: 'done' }; }
  if (s.ghost > 0) return null;
  const off = Math.abs(s.x - track.center(s.y)) > track.halfW(s.y) - CFG.r * 0.6;
  const hit = off ? null : track.items.find((o) => Math.abs(o.y - s.y) < 3 && Math.hypot(o.x - s.x, o.y - s.y) < o.r + CFG.r);
  if (!off && !hit) return null;
  s.lives--;
  const ev = { type: 'crash', kind: off ? 'edge' : 'tree', e: hit?.e || null, t: s.t, y: s.y, x: s.x };
  s.crashes.push(ev);
  s.vx = 0;
  s.vy = 0;
  if (s.lives <= 0) { s.status = 'dead'; return { ...ev, type: 'dead' }; }
  s.freeze = CFG.crashFreeze;
  return ev;
}

// ---------- puntuación ----------
// Hasta 1800 por distancia; si llegáis a la meta, +600 y hasta +600 más por rapidez. Máx. 3000.
export function sleighPoints(s, track) {
  const prog = clamp(s.y / track.L, 0, 1);
  let pts = 1800 * prog;
  if (s.status === 'done') {
    const par = track.L / 5.4;
    pts += 600 + 600 * clamp((CFG.timeLimit - s.finishT) / (CFG.timeLimit - par), 0, 1);
  }
  return Math.round(pts);
}

// ---------- piloto automático (bots y pruebas) ----------
// Δv deseado: ir hacia el hueco libre más cercano de la próxima fila de obstáculos, o al centro del camino.
export function pilotWish(s, track, noise = 0) {
  const vy = Math.max(2, s.vy);
  const row = track.rows.find((r) => r.y > s.y + 0.5 && r.y < s.y + 26);
  let tx;
  let T;
  if (row) {
    // al hueco más cercano, pero sin pegarse al obstáculo: apunta al centro del hueco si es estrecho
    const best = row.gaps.map(([a, b]) => { const m = Math.min(1.4, (b - a) / 2); return clamp(s.x, a + m, b - m); })
      .sort((p, q) => Math.abs(p - s.x) - Math.abs(q - s.x))[0];
    tx = best ?? track.center(row.y);
    T = Math.max(0.5, (row.y - s.y) / vy);
  } else {
    T = 1.4;
    tx = track.center(s.y + vy * T);
  }
  tx += noise;
  const vxDes = clamp((tx - s.x) / T, -9, 9);
  const vyDes = row && row.y - s.y < 10 ? 4.2 : 5.6;
  return { x: vxDes - s.vx, y: vyDes - s.vy };
}

// Cuánto acerca al deseo empujar con el reno en ángulo a (m/s). > ~0.4 → merece la pena tirarse el pedo.
export function pushGain(wish, a) {
  const d = pushDir(a);
  return d.x * wish.x + d.y * wish.y;
}
