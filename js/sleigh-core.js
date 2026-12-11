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
  crashPenalty: 5, // puntos que resta cada choque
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
// level 'hard': curvas de casi 180° (horquillas de puerto de montaña), ver makeHardTrack.
// Todos los recorridos dan la misma API: frame(p) (punto, dirección cuesta abajo T, lateral N y semiancho a la
// distancia recorrida p), locate(x, y, pista) → { p, d } (distancia recorrida y desvío lateral) y ang(p).
export function makeTrack(seed = 1, fast = false, level = 'normal') {
  if (level === 'hard') return makeHardTrack(seed, fast);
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
        const oy = y + (i ? rnd() * 3 - 1.5 : 0);
        objs.push({ x: c + u * 2 * (w - 1.5), y: oy, p: oy, r: o.r, e: o.e });
      }
      // huecos útiles: lejos del borde (si el hueco está pegado al borde de una curva, es una trampa)
      const band = w - 3;
      const gaps = freeGaps(c, w, objs).map(([a, b]) => [Math.max(a, c - band), Math.min(b, c + band)]).filter(([a, b]) => b - a >= 1.6);
      if (gaps.length) row = { y, p: y, objs, gaps };
    }
    if (row && TRACK.trees) { rows.push(row); items.push(...row.objs); }
  }
  // recorrido normal: la distancia recorrida es la y y el lateral, la x (vista cenital sin girar)
  const frame = (p) => ({ x: center(p), y: p, tx: 0, ty: 1, nx: 1, ny: 0, w: halfW(p) });
  const locate = (x, y) => ({ p: y, d: x - center(y) });
  return { seed, L, center, halfW, rows, items, fast, hard: false, frame, locate, ang: () => 0, curv: () => 0 };
}

// ---------- recorrido difícil: horquillas ----------
// Camino en 2D (la cuesta sigue al camino: la gravedad tira siempre a lo largo de él). Tras una recta y una
// curva de 90°, tramos casi horizontales unidos por horquillas de 155-180°, como un puerto de montaña.
// La inercia saca el trineo hacia fuera en cada horquilla: hay que empujar hacia dentro (o frenar).
export const HARD = { ds: 0.5, hairpins: 4, R: [12, 14.5], legX: [17, 25], tilt: 12, halfW: [7.5, 6], every: [21, 12], speed: 1.45 };
// speed: la cuesta tira más fuerte (velocidad punta ×speed): más inercia en las horquillas

export function makeHardTrack(seed = 1, fast = false) {
  const rnd = mulberry32(seed ^ 0x5bd1e995);
  const { ds } = HARD;
  const xs = [0];
  const ys = [0];
  const hs = [Math.PI / 2];
  const ks = [0];
  let x = 0;
  let y = 0;
  let h = Math.PI / 2;
  const adv = (dh, k) => { h += dh / 2; x += Math.cos(h) * ds; y += Math.sin(h) * ds; h += dh / 2; xs.push(x); ys.push(y); hs.push(h); ks.push(k); };
  const straight = (len) => { for (let i = Math.round(len / ds); i > 0; i--) adv(0, 0); };
  const arc = (ang, R) => { const n = Math.max(1, Math.round((Math.abs(ang) * R) / ds)); for (let i = 0; i < n; i++) adv(ang / n, 1 / R); };
  const radius = () => HARD.R[0] + rnd() * (HARD.R[1] - HARD.R[0]);
  const tilt = () => (rnd() * HARD.tilt * Math.PI) / 180;

  straight(fast ? 22 : 34);
  let dir = rnd() < 0.5 ? 1 : -1; // +1: primer tramo hacia la izquierda (x−), −1: hacia la derecha
  let tl = tilt();
  arc(dir * (Math.PI / 2 - tl), radius());
  const n = fast ? 1 : HARD.hairpins;
  for (let k = 0; k <= n; k++) {
    const goingLeft = Math.cos(h) < 0;
    const X = HARD.legX[0] + rnd() * (HARD.legX[1] - HARD.legX[0]);
    const target = goingLeft ? -X : X;
    straight(Math.max(10, (target - x) / Math.cos(h)));
    if (k === n) break;
    const t2 = tilt();
    // de un tramo al siguiente siempre girando "cuesta abajo" (pasando por la dirección +y)
    arc((goingLeft ? -1 : 1) * (Math.PI - tl - t2), radius());
    tl = t2;
  }
  const L = (xs.length - 1) * ds;
  const last = xs.length - 1;
  const halfW = (p) => HARD.halfW[0] - (HARD.halfW[0] - HARD.halfW[1]) * clamp(p / L, 0, 1);
  // punto del camino a la distancia p (fuera de [0, L], prolonga en línea recta)
  const at = (p) => {
    const f = p / ds;
    if (f <= 0) return [xs[0] + Math.cos(hs[0]) * p, ys[0] + Math.sin(hs[0]) * p, hs[0]];
    if (f >= last) { const e = p - L; return [xs[last] + Math.cos(hs[last]) * e, ys[last] + Math.sin(hs[last]) * e, hs[last]]; }
    const i = Math.floor(f);
    const u = f - i;
    return [xs[i] + (xs[i + 1] - xs[i]) * u, ys[i] + (ys[i + 1] - ys[i]) * u, hs[i] + (hs[i + 1] - hs[i]) * u];
  };
  const frame = (p) => {
    const [fx, fy, fh] = at(p);
    const tx = Math.cos(fh);
    const ty = Math.sin(fh);
    return { x: fx, y: fy, tx, ty, nx: ty, ny: -tx, w: halfW(p) };
  };
  // proyección sobre el camino, buscando cerca de la última posición conocida (los tramos vecinos de una
  // horquilla están a ~30 m: buscar en ±20 m nunca salta al tramo de al lado)
  const locate = (px, py, hint = 0) => {
    const c = Math.round(clamp(hint, 0, L) / ds);
    let bi = c;
    let bd = Infinity;
    for (let i = Math.max(0, c - 40); i <= Math.min(last, c + 40); i++) {
      const d2 = (xs[i] - px) ** 2 + (ys[i] - py) ** 2;
      if (d2 < bd) { bd = d2; bi = i; }
    }
    let p = bi * ds + (px - xs[bi]) * Math.cos(hs[bi]) + (py - ys[bi]) * Math.sin(hs[bi]);
    if (bi > 0 && bi < last) p = clamp(p, (bi - 1) * ds, (bi + 1) * ds);
    const f = frame(p);
    return { p, d: (px - f.x) * f.nx + (py - f.y) * f.ny };
  };
  const ang = (p) => (at(p)[2] * 180) / Math.PI - 90;
  const curv = (p) => ks[clamp(Math.round(p / ds), 0, last)];

  // obstáculos: en las rectas, y alguno suelto en las curvas
  const rows = [];
  const items = [];
  const pick = () => {
    const tot = OBST.reduce((sum, o) => sum + o.w, 0);
    let k = rnd() * tot;
    return OBST.find((o) => (k -= o.w) < 0) || OBST[0];
  };
  for (let p = fast ? 40 : 50; p < L - 20; p += HARD.every[0] + rnd() * HARD.every[1]) {
    if (curv(p) > 0 && rnd() < 0.4) continue;
    const w = halfW(p);
    const nObj = w > 7.2 && curv(p) === 0 && rnd() < 0.4 ? 2 : 1;
    let row = null;
    for (let tries = 0; tries < 30 && !row; tries++) {
      const objs = [];
      for (let i = 0; i < nObj; i++) {
        const o = pick();
        const u = (rnd() + rnd()) / 2 - 0.5;
        const op = p + (i ? rnd() * 3 - 1.5 : 0);
        const d = u * 2 * (w - 1.5);
        const f = frame(op);
        objs.push({ x: f.x + f.nx * d, y: f.y + f.ny * d, p: op, d, r: o.r, e: o.e });
      }
      const band = w - 3;
      const gaps = freeGaps(0, w, objs.map((o) => ({ x: o.d, r: o.r })))
        .map(([a, b]) => [Math.max(a, -band), Math.min(b, band)]).filter(([a, b]) => b - a >= 1.8);
      if (gaps.length) row = { p, objs, gaps };
    }
    if (row && TRACK.trees) { rows.push(row); items.push(...row.objs); }
  }
  return { seed, L, halfW, rows, items, fast, hard: true, frame, locate, ang, curv, center: (p) => frame(p).x };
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
    x: x0, y: 0, vx: 0, vy: 0, t: 0, x0, th: 0, om: 0, p: 0, d: x0, // p: distancia recorrida, d: desvío lateral // th: giro (grados, antihorario), om: grados/s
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

// Salida del carril x0 (lateral) de un recorrido: el trineo, quieto y mirando cuesta abajo.
export function resetSleigh(s, track) {
  const f = track.frame(0);
  Object.assign(s, { x: f.x + f.nx * s.x0, y: f.y + f.ny * s.x0, vx: 0, vy: 0, p: 0, d: s.x0 });
}

// Un paso fijo de física. Devuelve un evento si pasa algo ('crash' | 'done' | 'out' | 'respawn').
// Recorrido normal: idéntico a la versión de 2026-12-09 (p = y, lateral = x). Difícil: lo mismo, pero en los
// ejes del camino en cada punto (T cuesta abajo, N lateral).
export function step(s, track, dt = CFG.dt) {
  if (s.status === 'ready') { // calentamiento: el trineo está atado con un muelle a la salida
    const f0 = track.frame(0);
    const hx = f0.x + f0.nx * s.x0;
    const hy = f0.y + f0.ny * s.x0;
    s.vx += (-6 * (s.x - hx) - 2.2 * s.vx) * dt;
    s.vy += (-6 * (s.y - hy) - 2.2 * s.vy) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.om += (-5 * (s.th - track.ang(0)) - 2.5 * s.om) * dt;
    s.th += s.om * dt;
    return null;
  }
  if (s.status !== 'play') return null;
  s.t += dt;
  if (s.t >= CFG.timeLimit) { s.status = 'out'; return { type: 'out' }; }
  if (s.freeze > 0) {
    s.freeze -= dt;
    if (s.freeze > 0) return null;
    s.p = respawnP(s.p);
    const f = track.frame(s.p);
    s.x = f.x;
    s.y = f.y;
    s.vx = 2.5 * f.tx;
    s.vy = 2.5 * f.ty;
    s.d = 0;
    s.ghost = CFG.ghost;
    return { type: 'respawn' };
  }
  { const at = track.locate(s.x, s.y, s.p); s.p = at.p; s.d = at.d; } // los choques entre trineos lo mueven
  const f = track.frame(s.p);
  if (s.ghost > 0) {
    // fantasma: no se acaba mientras esté encima de un obstáculo, y una barandilla invisible
    // impide que se caiga por la cornisa justo al volver
    const lim = f.w - CFG.r;
    if (Math.abs(s.d) > lim) {
      const sg = Math.sign(s.d);
      s.x += f.nx * (sg * lim - s.d);
      s.y += f.ny * (sg * lim - s.d);
      s.d = sg * lim;
      const lat = s.vx * f.nx + s.vy * f.ny;
      if (Math.sign(lat) === sg) { s.vx -= f.nx * lat; s.vy -= f.ny * lat; }
    }
    const over = track.items.some((o) => Math.abs(o.p - s.p) < 3 && Math.hypot(o.x - s.x, o.y - s.y) < o.r + CFG.r + 0.3);
    s.ghost = over ? Math.max(s.ghost - dt, 0.3) : Math.max(0, s.ghost - dt);
  }
  const D = CFG.drift;
  if ((s.spinT -= dt) <= 0) {
    const rr = s.rng || Math.random;
    s.spinW = (rr() < 0.5 ? -1 : 1) * (D.min + rr() * (D.max - D.min));
    s.spinT = D.every[0] + rr() * (D.every[1] - D.every[0]);
  }
  s.om += (s.spinW - s.om) * D.pull * dt;
  s.om += -CFG.align * (180 / Math.PI) * Math.sin(rad(s.th - track.ang(s.p))) * Math.min(1, Math.hypot(s.vx, s.vy) / 5) * dt;
  s.om *= Math.exp(-CFG.angDrag * dt);
  s.th += s.om * dt;
  const boost = s.boost || 1;
  if (!track.hard) {
    s.vx += wind(s) * dt;
    s.vy += CFG.gravity * boost * dt;
    s.vx *= Math.exp(-CFG.dragX * dt);
    s.vy *= Math.exp(-(CFG.dragY / Math.sqrt(boost)) * dt);
  } else {
    const wv = wind(s) * dt;
    let u = s.vx * f.tx + s.vy * f.ty + CFG.gravity * HARD.speed * boost * dt;
    let lat = s.vx * f.nx + s.vy * f.ny + wv;
    u *= Math.exp(-(CFG.dragY / Math.sqrt(boost)) * dt);
    lat *= Math.exp(-CFG.dragX * dt);
    if (u < -2) u = -2;
    s.vx = f.tx * u + f.nx * lat;
    s.vy = f.ty * u + f.ny * lat;
  }
  const sp = Math.hypot(s.vx, s.vy);
  const vMax = CFG.vMax * boost;
  if (sp > vMax) { s.vx *= vMax / sp; s.vy *= vMax / sp; }
  if (!track.hard) {
    if (s.vy < -2) s.vy = -2;
    s.x += s.vx * dt;
    s.y = Math.max(0, s.y + s.vy * dt);
  } else {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  { const at = track.locate(s.x, s.y, s.p); s.p = at.p; s.d = at.d; }
  if (track.hard && s.p < 0) { // no se puede subir por encima de la salida
    const f0 = track.frame(0);
    s.x = f0.x + f0.nx * s.d;
    s.y = f0.y + f0.ny * s.d;
    s.p = 0;
    const u = s.vx * f0.tx + s.vy * f0.ty;
    if (u < 0) { s.vx -= f0.tx * u; s.vy -= f0.ty * u; }
  }
  if (s.p >= track.L) { s.status = 'done'; s.finishT = s.t; return { type: 'done' }; }
  if (s.ghost > 0) return null;
  const off = Math.abs(s.d) > track.halfW(s.p) - CFG.r * 0.6;
  const hit = off ? null : track.items.find((o) => Math.abs(o.p - s.p) < 3 && Math.hypot(o.x - s.x, o.y - s.y) < o.r + CFG.r);
  if (!off && !hit) return null;
  const ev = { type: 'crash', kind: off ? 'edge' : 'tree', e: hit?.e || null, t: s.t, y: s.y, x: s.x, p: s.p, d: s.d };
  s.crashes.push(ev);
  s.vx = 0;
  s.vy = 0;
  s.freeze = CFG.crashFreeze;
  return ev;
}

// Punto de reaparición tras un choque o una caída: un pelín por detrás de donde fue (nunca por delante, que
// sería premiar el choque). Vuelve en el centro del camino y fantasma (CFG.ghost): atraviesa el obstáculo y
// la inmunidad no se acaba mientras siga encima de él.
export const RESPAWN_BACK = 1.5; // m por detrás del punto del choque
export const respawnP = (p) => Math.max(0, p - RESPAWN_BACK);

// (antes) Punto pasado el obstáculo con hueco despejado delante: adelantaba hasta ~10 m al que chocaba.
export function safeY(track, y) {
  let at = y;
  for (let k = 0; k < 6; k++) {
    const block = track.items.find((o) => o.p > at - 3 && o.p < at + 9);
    if (!block) break;
    at = block.p + 3.5;
  }
  return Math.min(at, track.L - 1);
}

// ---------- puntuación ----------
// Sin vidas: hay que llegar a la meta. En meta: 1500 + hasta 1500 por rapidez − 150 por choque (mín. 300).
// Si se acaba el tiempo sin llegar: hasta 1200 por distancia − 150 por choque (mín. 0). Máx. 3000.
// Puntos para CADA reno del equipo: en meta +30 (+10 si llega el primero); si no, hasta +20 según lo recorrido.
// Los choques restan aparte (CFG.crashPenalty) a quien soltó el último pedo antes del golpe.
export function sleighPoints(s, track, first = false) {
  if (s.status === 'done') return 30 + (first ? 10 : 0);
  return Math.round(20 * clamp(s.p / track.L, 0, 1));
}

// ---------- piloto automático (bots y pruebas) ----------
// Δv deseado: ir hacia el hueco libre más cercano de la próxima fila de obstáculos, o al centro del camino.
export function pilotWish(s, track, noise = 0) {
  if (track.hard) return pilotWishHard(s, track, noise);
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

// Recorrido difícil: apunta a un punto del camino algo más adelante (o al hueco de la próxima fila) y
// frena antes de las horquillas (velocidad máxima según la curva que viene).
function pilotWishHard(s, track, noise = 0) {
  const f = track.frame(s.p);
  const u = Math.max(2, s.vx * f.tx + s.vy * f.ty);
  const row = track.rows.find((r) => r.p > s.p + 0.5 && r.p < s.p + 22);
  let tp;
  let td;
  if (row) {
    const best = row.gaps.map(([a, b]) => { const m = Math.min(1.4, (b - a) / 2); return clamp(s.d, a + m, b - m); })
      .sort((p, q) => Math.abs(p - s.d) - Math.abs(q - s.d))[0];
    td = best ?? 0;
    tp = Math.min(row.p, s.p + Math.max(3, u * 1.6));
  } else {
    tp = s.p + clamp(u * 1.3, 4, 9);
    td = 0;
  }
  td += noise * 0.6;
  const g = track.frame(tp);
  const dx = g.x + g.nx * td - s.x;
  const dy = g.y + g.ny * td - s.y;
  const dist = Math.max(0.5, Math.hypot(dx, dy));
  let k = 0;
  for (let q = s.p; q < s.p + 16; q += 2) k = Math.max(k, track.curv(q));
  const cap = k ? Math.sqrt(2.2 / k) : 9;
  const vDes = Math.min(row && row.p - s.p < 10 ? 4.2 : 5.6, cap);
  return { x: (dx / dist) * vDes - s.vx, y: (dy / dist) * vDes - s.vy };
}

// Cuánto acerca al deseo empujar con el reno en ángulo a (m/s). > ~0.4 → merece la pena tirarse el pedo.
export function pushGain(wish, s, r) {
  const d = pushVec(s, r);
  return d.x * wish.x + d.y * wish.y;
}
