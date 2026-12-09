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
  kick: 0.12, // al empezar cada pedo, empujón instantáneo equivalente a 0,12 s de empuje (respuesta inmediata)
  maxHold: 2.5, // seguridad: un pedo nunca dura más (por si se pierde el "suelto" en la red)
  r: 1.3, // radio del trineo: el disco de color es exactamente lo que choca
  // Giro y empuje SEPARADOS (2026-12-09): cada pedo empuja recto, justo al lado contrario de su reno, y no
  // hace girar el trineo; el giro es solo el propio (drift). Con skew > 0 los pedos empujarían torcidos y
  // harían rotar el trineo (antes 12-18°: el efecto circular al empujar se notaba demasiado).
  skew: 0,
  spin: 1, // multiplicador del giro
  angDrag: 0.6, // freno del giro (bajo: el trineo sigue rodando un rato)
  align: 0.25, // "patines": cuanto más rápido va, más tiende a enderezarse hacia la marcha (bajo: casi no se endereza)
  // Giro propio del trineo: cada pocos segundos cambia a otra velocidad de giro y sentido al azar, para que
  // los renos vayan rotando alrededor y nadie se quede siempre delante frenando.
  drift: { min: 30, max: 70, every: [2, 5], pull: 1.1 }, // grados/s, segundos entre cambios, fuerza
  crashFreeze: 1.8, // segundos parado tras un choque (caída por la cornisa o pino)
  ghost: 3, // segundos de invulnerabilidad (parpadeando) al volver; no se acaba encima de un obstáculo
  crashPenalty: 150, // puntos que resta cada choque
  // Rebufo: el que va detrás acelera más (gravedad, velocidad punta y empuje × boost) para poder adelantar.
  // boost = 1 + min(max, distancia al líder / per). Con 30 m de desventaja → ×2 (punta ≈ 11 m/s).
  catchup: { per: 30, max: 1 },
  bumpKick: 3.5, // m/s extra que se lleva cada trineo al chocar con otro (antes solo el rebote)
  timeLimit: 180, // seguridad: si no llegan, se acaba (sin vidas: solo hay que llegar a la meta)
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
// 2026-12-09: curvas más cerradas (antes 7/220, 2,5/95, 0,8/41) para obligar a empujar de lado.
export const TRACK = { waves: [{ A: 8, P: 150 }, { A: 4, P: 70 }, { A: 1, P: 35 }], trees: true };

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
// Reparto en círculo, repartido uniformemente (empezando detrás, con medio paso de desfase).
export function reindeerAngles(n) {
  return Array.from({ length: n }, (_, i) => -90 + (360 * (i + 0.5)) / n);
}

// Nº de renos del equipo: mínimo 3 para que, gire como gire el trineo, haya empuje hacia cualquier lado.
// 1 jugador → 3 renos (3 botones); 2 → 4 renos (2 cada uno); 3 o más → uno por jugador.
export const reindeerCount = (players) => (players === 1 ? 3 : players === 2 ? 4 : players);

// ids ya barajados → [{ pid, k, a, sk }] (k = índice del reno dentro de ese jugador;
// sk = ±1 hacia qué lado empuja torcido: alternos para que el giro esté equilibrado; con nº impar uno va recto)
export function assignReindeer(ids) {
  const n = reindeerCount(ids.length);
  const angles = reindeerAngles(n);
  const per = {};
  return angles.map((a, i) => {
    const pid = ids[i % ids.length];
    const k = (per[pid] = (per[pid] ?? -1) + 1);
    const sk = n % 2 && i === n - 1 ? 0 : i % 2 ? -1 : 1;
    return { pid, k, a, sk };
  });
}

// Dirección real del empuje del reno r con el trineo girado s.th grados.
export function pushVec(s, r) {
  const f = rad(r.a + s.th) + Math.PI + (r.sk || 0) * rad(CFG.skew);
  return { x: Math.cos(f), y: Math.sin(f) };
}

export const pushDir = (a) => ({ x: -Math.cos(rad(a)), y: -Math.sin(rad(a)) });
export const pushStrength = (nReindeer) => (CFG.thrust * 4) / Math.max(2, nReindeer); // m/s² por reno

// Reloj común (hora del servidor de Firebase; en modo local, la del navegador) para medir la latencia.
export function serverClock(net) {
  let off = 0;
  const unsub = net.mode === 'firebase' ? net.onValue('.info/serverTimeOffset', (v) => { off = Number(v) || 0; }) : null;
  return { now: () => Date.now() + off, stop: () => unsub?.() };
}

// Depósito: baja mientras el pedo dura, sube cuando no.
export function gasTick(gas, dt, on = false) { return clamp(gas + (on ? -CFG.gasDrain : CFG.gasRegen) * dt, 0, 1); }

// ---------- trineo ----------
// x0: carril de salida (para que los equipos no salgan unos encima de otros en la vista compartida)
export function makeSleigh(seed = 1, x0 = 0) {
  const r = mulberry32(seed * 7 + 3);
  return {
    x: x0, y: 0, vx: 0, vy: 0, t: 0, x0, th: 0, om: 0, // th: giro (grados, antihorario), om: grados/s
    freeze: 0, ghost: 0,
    status: 'ready', // ready → play → done | out
    rng: r, spinW: 0, spinT: 0.5, // giro propio (ver CFG.drift)
    finishT: null, crashes: [], fartT: 0,
    windPh: r() * 10, windA: 0.35 + r() * 0.25,
  };
}

// Empuje del reno r durante secs segundos (acc = pushStrength): mueve y, al ir torcido, hace girar.
// Giro de un disco: α = 2·acc·sen(skew)/r (rad/s²).
export function applyThrust(s, r, acc, secs) {
  if (s.freeze > 0 || (s.status !== 'play' && s.status !== 'ready')) return false;
  const d = pushVec(s, r);
  s.vx += d.x * acc * secs;
  s.vy += d.y * acc * secs;
  s.om -= (r.sk || 0) * CFG.spin * ((2 * acc * Math.sin(rad(CFG.skew))) / CFG.r) * (180 / Math.PI) * secs;
  s.fartT += secs;
  return true;
}

const wind = (s) => s.windA * (Math.sin(s.t * 0.55 + s.windPh) + 0.5 * Math.sin(s.t * 1.7 + s.windPh * 2));

// Un paso fijo de física. Devuelve un evento si pasa algo ('crash' | 'done' | 'out' | 'respawn').
export function step(s, track, dt = CFG.dt) {
  if (s.status === 'ready') { // calentamiento: el trineo está atado con un muelle a la salida
    s.vx += (-6 * (s.x - s.x0) - 2.2 * s.vx) * dt;
    s.vy += (-6 * s.y - 2.2 * s.vy) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.om += (-5 * s.th - 2.5 * s.om) * dt;
    s.th += s.om * dt;
    return null;
  }
  if (s.status !== 'play') return null;
  s.t += dt;
  if (s.t >= CFG.timeLimit) { s.status = 'out'; return { type: 'out' }; }
  if (s.freeze > 0) {
    s.freeze -= dt;
    if (s.freeze > 0) return null;
    s.y = safeY(track, s.y);
    s.x = track.center(s.y);
    s.vx = 0;
    s.vy = 2.5;
    s.ghost = CFG.ghost;
    return { type: 'respawn' };
  }
  if (s.ghost > 0) {
    // fantasma: no se acaba mientras esté encima de un obstáculo, y una barandilla invisible
    // impide que se caiga por la cornisa justo al volver
    const lim = track.halfW(s.y) - CFG.r;
    const dx = s.x - track.center(s.y);
    if (Math.abs(dx) > lim) { s.x = track.center(s.y) + Math.sign(dx) * lim; if (Math.sign(s.vx) === Math.sign(dx)) s.vx = 0; }
    const over = track.items.some((o) => Math.abs(o.y - s.y) < 3 && Math.hypot(o.x - s.x, o.y - s.y) < o.r + CFG.r + 0.3);
    s.ghost = over ? Math.max(s.ghost - dt, 0.3) : Math.max(0, s.ghost - dt);
  }
  const D = CFG.drift;
  if ((s.spinT -= dt) <= 0) {
    const rr = s.rng || Math.random;
    s.spinW = (rr() < 0.5 ? -1 : 1) * (D.min + rr() * (D.max - D.min));
    s.spinT = D.every[0] + rr() * (D.every[1] - D.every[0]);
  }
  s.om += (s.spinW - s.om) * D.pull * dt;
  s.om += -CFG.align * (180 / Math.PI) * Math.sin(rad(s.th)) * Math.min(1, Math.hypot(s.vx, s.vy) / 5) * dt;
  s.om *= Math.exp(-CFG.angDrag * dt);
  s.th += s.om * dt;
  s.vx += wind(s) * dt;
  const boost = s.boost || 1;
  s.vy += CFG.gravity * boost * dt;
  s.vx *= Math.exp(-CFG.dragX * dt);
  s.vy *= Math.exp(-(CFG.dragY / Math.sqrt(boost)) * dt);
  const sp = Math.hypot(s.vx, s.vy);
  const vMax = CFG.vMax * boost;
  if (sp > vMax) { s.vx *= vMax / sp; s.vy *= vMax / sp; }
  if (s.vy < -2) s.vy = -2;
  s.x += s.vx * dt;
  s.y = Math.max(0, s.y + s.vy * dt);
  if (s.y >= track.L) { s.status = 'done'; s.finishT = s.t; return { type: 'done' }; }
  if (s.ghost > 0) return null;
  const off = Math.abs(s.x - track.center(s.y)) > track.halfW(s.y) - CFG.r * 0.6;
  const hit = off ? null : track.items.find((o) => Math.abs(o.y - s.y) < 3 && Math.hypot(o.x - s.x, o.y - s.y) < o.r + CFG.r);
  if (!off && !hit) return null;
  const ev = { type: 'crash', kind: off ? 'edge' : 'tree', e: hit?.e || null, t: s.t, y: s.y, x: s.x };
  s.crashes.push(ev);
  s.vx = 0;
  s.vy = 0;
  s.freeze = CFG.crashFreeze;
  return ev;
}

// Punto de reaparición tras un choque: pasado el obstáculo con el que chocó y con hueco despejado delante
// (sin nada en los 9 m siguientes), para no volver a estamparse nada más aparecer.
export function safeY(track, y) {
  let at = y;
  for (let k = 0; k < 6; k++) {
    const block = track.items.find((o) => o.y > at - 3 && o.y < at + 9);
    if (!block) break;
    at = block.y + 3.5;
  }
  return Math.min(at, track.L - 1);
}

// ---------- puntuación ----------
// Sin vidas: hay que llegar a la meta. En meta: 1500 + hasta 1500 por rapidez − 150 por choque (mín. 300).
// Si se acaba el tiempo sin llegar: hasta 1200 por distancia − 150 por choque (mín. 0). Máx. 3000.
export function sleighPoints(s, track) {
  const crashes = s.crashes.length * CFG.crashPenalty;
  if (s.status === 'done') {
    const par = track.L / 5.4;
    const speed = clamp((CFG.timeLimit - s.finishT) / (CFG.timeLimit - par), 0, 1);
    return Math.round(Math.max(300, 1500 + 1500 * speed - crashes));
  }
  return Math.round(Math.max(0, 1200 * clamp(s.y / track.L, 0, 1) - crashes));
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
export function pushGain(wish, s, r) {
  const d = pushVec(s, r);
  return d.x * wish.x + d.y * wish.y;
}
