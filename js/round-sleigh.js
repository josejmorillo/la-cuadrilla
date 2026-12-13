// Ronda "Los Renos del Polvorón": los equipos corren A LA VEZ por el mismo camino de montaña.
// Cada miembro es un reno pegado al borde del trineo (un disco de color: lo que choca); mientras mantiene
// pulsado su botón, su reno se tira un pedo que empuja el trineo en dirección contraria. El hielo resbala.
// Los lados del camino son cornisas: salirse = caer al vacío. Vista compartida si los trineos van cerca;
// pantalla partida en columnas si se separan. La pantalla es la autoridad: simula (sleigh-core.js), pinta y
// puntúa. Móviles → rooms/R/sleigh/<turnId>/<pid>/k<n> = { on: 0|1, ms: ms de pedo acumulados }.
// Monta su propio HTML y CSS para no tocar screen.html más que para el checkbox.
import { TEAMS, esc, shuffle } from './common.js';
import { voicedTpl } from './voice.js';
import { CFG, serverClock, makeTrack, makeSleigh, resetSleigh, assignReindeer, step, applyThrust, pushStrength, pushVec, gasTick, sleighPoints, pilotWish, pushGain, mulberry32, clamp } from './sleigh-core.js';
import { createFartAudio, toneOf } from './sleigh-audio.js';
import { sleighTutorial, sleighGo, crashLine, doneLine, sleighFinalLine, sleighAwards } from './jokes-sleigh.js';

let audio = null;
let mounted = false;
const HUD_H = 50;
const fmtT = (t) => `${t.toFixed(1).replace('.', ',')} s`;

function mount() {
  if (mounted) return;
  mounted = true;
  if (!document.querySelector('link[href$="css/sleigh.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/sleigh.css';
    document.head.appendChild(l);
  }
  const host = document.querySelector('.view')?.parentElement || document.body;
  injectLobbyOption();
  host.insertAdjacentHTML('beforeend', `
    <section id="sleigh" class="view">
      <div class="hud">
        <span class="counter" id="slTitle">🦌💨 Los Renos del Polvorón</span>
        <div class="mini-scores" id="slScores"></div>
      </div>
      <div class="sl-stage" id="slStage"><canvas id="slCanvas"></canvas><div class="sl-info" id="slInfo"></div><div class="sl-count" id="slCount"></div><div class="sl-clock" id="slClock"></div></div>
    </section>
    <section id="sleighSummary" class="view">
      <div class="sum-head"><h2 class="sum-title sl-title">🦌💨 ¿Quién llega a casa?</h2></div>
      <div class="sl-cards" id="slCards"></div>
      <div class="sl-records" id="slRecords"></div>
      <div class="joke" id="slSumJoke"></div>
    </section>`);
}

// Ajuste "💨 Pedos" en el lobby, junto a las rondas. Se monta al cargar el módulo.
function injectLobbyOption() {
  const existing = document.querySelector('#fartMode'); // ya está en la tarjeta de Renos del lobby
  if (existing) {
    if (existing.dataset.bound) return;
    existing.dataset.bound = '1';
    const saved = localStorage.getItem('lc-fart-mode');
    existing.value = saved === 'low' ? 'mobile' : saved || 'all'; // 'low' (móviles flojito) ya no existe
    existing.onchange = () => localStorage.setItem('lc-fart-mode', existing.value);
    return;
  }
  const anchor = document.querySelector('#rSleigh')?.closest('.ctl') || document.querySelector('.controls');
  if (!anchor) return;
  const saved = localStorage.getItem('lc-fart-mode') || 'all';
  anchor.insertAdjacentHTML('afterend', `<label class="ctl" title="Ronda de renos: dónde suenan los pedos">💨 Pedos <select id="fartMode">
    <option value="all">pantalla + móviles</option><option value="low">móviles flojito</option>
    <option value="screen">solo pantalla</option><option value="off">sin sonido</option></select></label>`);
  const sel = document.querySelector('#fartMode');
  sel.value = saved;
  sel.onchange = () => localStorage.setItem('lc-fart-mode', sel.value);
}
if (typeof document !== 'undefined') queueMicrotask(injectLobbyOption);

// ---------- cronómetro y récords ----------
// Tiempo con una cifra decimal en carrera ("56,5") y con centésimas en el ranking ("56,48").
const fmtClock = (t, dec = 1) => t.toFixed(dec).replace('.', ',');
const REC_KEY = 'lc.sleighRecords';
// Ranking histórico (en este portátil), separado por nivel: [{ t, team, ti, names, crashes, date }]
export function loadRecords(level) {
  try { return JSON.parse(localStorage.getItem(REC_KEY) || '{}')[level] || []; } catch { return []; }
}
function saveRecords(level, entries) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(REC_KEY) || '{}'); } catch { all = {}; }
  const list = [...(all[level] || []), ...entries].sort((a, b) => a.t - b.t).slice(0, 10);
  all[level] = list;
  localStorage.setItem(REC_KEY, JSON.stringify(all));
  return list;
}

export async function roundSleigh(ctx) {
  mount();
  const { net, base, publish, $, show, wait, sleep, speak, sfx, activePlayers, isRunning, setSkip } = ctx;
  const gsap = window.gsap;
  const fast = ctx.FAST < 1;
  audio ??= createFartAudio({ volume: 0.55 });
  audio.resume();

  const seed = (Math.random() * 1e9) | 0;
  const level = ctx.settings.sleighLevel === 'hard' ? 'hard' : 'normal'; // lobby: 🏔️ normal | difícil (horquillas)
  const track = makeTrack(seed, fast, level);
  const turnId = `s${Date.now().toString(36)}`;
  const DEBUG = new URLSearchParams(location.search).has('debug'); // ?debug: choques, reapariciones y pulsaciones en consola
  const rnd = Math.random;

  const groups = [];
  for (let ti = 0; ti < ctx.settings.teams; ti++) {
    const members = activePlayers().filter(([, p]) => p.team === ti).map(([pid, p]) => ({ pid, name: p.name, bot: !!p.bot }));
    if (members.length) groups.push({ ti, members });
  }
  if (!groups.length) return;
  // carriles de salida bien separados (renos y nombres incluidos), sin salirse del camino
  const gapX = Math.min(8, (2 * (track.halfW(0) - CFG.r - 2)) / Math.max(1, groups.length - 1));
  const lane = (i) => (i - (groups.length - 1) / 2) * gapX;
  // Sonido de pedos (ajuste del lobby, inyectado por esta ronda): all | low | screen | off
  const fartMode = document.querySelector('#fartMode')?.value || 'all';
  // la tele solo suena con all | screen (antes 'móviles flojito' también sonaba en el portátil)
  audio.setVolume(fartMode === 'all' || fartMode === 'screen' ? 0.55 : 0);
  let toneN = Math.floor(rnd() * 10); // cada reno de la partida, un timbre distinto
  const teams = groups.map(({ ti, members }, i) => {
    const byId = Object.fromEntries(members.map((m) => [m.pid, m]));
    const raw = assignReindeer(shuffle(members.map((m) => m.pid)));
    const many = (pid) => raw.filter((x) => x.pid === pid).length > 1;
    const rd = raw.map((r) => ({
      ...r, name: byId[r.pid].name + (many(r.pid) ? ` ${r.k + 1}` : ''), bot: byId[r.pid].bot, tone: toneN++,
      on: false, onSince: 0, applied: 0, pend: 0, gas: 1, next: rnd() * 2, voice: null, glow: 0,
    }));
    return {
      i, ti, team: TEAMS[ti], members, rd, acc: pushStrength(rd.length), s: makeSleigh(seed, lane(i)),
      farts: Object.fromEntries(members.map((m) => [m.pid, 0])), blame: {}, lastFart: null,
      puffs: [], hist: [], shake: 0, boom: 0, fallSide: 0, fallKind: null,
    };
  });
  const pan = (i) => (teams.length === 1 ? 0 : -0.8 + (1.6 * i) / (teams.length - 1));
  const reindeer = Object.fromEntries(teams.map((T) => [`t${T.ti}`, T.rd.map(({ pid, k, a, name, tone }) => ({ pid, k, a, name, tone }))]));
  const common = { turnId, reindeer, fart: fartMode, drain: CFG.gasDrain, regen: CFG.gasRegen, minPuff: CFG.minPuff, maxHold: CFG.maxHold };

  // ---------- pedos: sonido y estado ----------
  let voices = 0;
  function startFart(T, r) {
    if (r.on) return;
    r.on = true;
    r.onSince = simT;
    r.pend += CFG.kick; // empujón inicial: el trineo reacciona en cuanto llega el pedo
    if (voices < 8) { voices++; r.voice = audio.fartStart({ tone: r.tone, pan: pan(T.i) }); }
  }
  function stopFart(r) {
    if (!r.on) return;
    r.on = false;
    if (r.voice) { r.voice.stop(); r.voice = null; voices--; }
  }

  // ---------- entrada de los móviles ----------
  // Latencia móvil → pantalla (ms), últimas muestras de cada pulsación recibida
  const clock = serverClock(net);
  const lat = [];
  const seenAt = {};
  const latStats = () => {
    if (!lat.length) return null;
    const a = [...lat].sort((x, y) => x - y);
    return { med: a[a.length >> 1], p90: a[Math.floor(a.length * 0.9)], n: a.length };
  };
  const unsub = net.onValue(`${base}/sleigh/${turnId}`, (v) => {
    for (const T of teams) for (const r of T.rd) {
      if (r.bot) continue;
      const x = v?.[r.pid]?.[`k${r.k}`];
      if (!x) continue;
      const ms = Number(x.ms) || 0;
      const key = `${r.pid}/${r.k}`;
      if (x.at && seenAt[key] !== x.at) { // mensaje nuevo: cuánto ha tardado
        seenAt[key] = x.at;
        const d = clock.now() - x.at;
        if (d > -500 && d < 5000) { lat.push(Math.max(0, d)); if (lat.length > 60) lat.shift(); }
      }
      if (x.on) {
        // Cada pulsación es un mensaje nuevo (at = hora del móvil al pulsar). Antes se comparaba ms con lo ya
        // aplicado y, como la pantalla aplica en pasos de 1/60 s, solía ir unos ms por delante: ~1 de cada 3
        // pulsaciones se ignoraba hasta soltar (sensación de retraso). Sin at (mando antiguo), como antes.
        const fresh = x.at ? x.at !== r.onAt : ms >= r.applied;
        if (!r.on && fresh) {
          r.onAt = x.at;
          startFart(T, r);
          if (DEBUG) console.log(`[renos] pedo de ${r.name}: llega ${Math.round(clock.now() - x.at)} ms después de pulsar`);
        }
      } else {
        const wasOn = r.on;
        stopFart(r);
        // lo que el móvil dice que duró y la pantalla no llegó a aplicar (toques cortos, latencia) → de golpe
        const missing = ms - r.applied;
        if (missing > 0) {
          r.pend += Math.min(missing, 500) / 1000;
          if (!wasOn) audio.puffTone({ tone: r.tone, secs: missing / 1000, pan: pan(T.i) });
        }
        r.applied = Math.max(r.applied, ms);
      }
    }
  });

  function puff(T, r, n = 1) {
    const c = Math.cos(((r.a + T.s.th) * Math.PI) / 180);
    const sn = Math.sin(((r.a + T.s.th) * Math.PI) / 180);
    const d = pushVec(T.s, r); // la nube sale al revés del empuje
    for (let k = 0; k < n; k++) {
      T.puffs.push({ x: T.s.x + c * (CFG.r + 0.3), y: T.s.y + sn * (CFG.r + 0.3), vx: -d.x * (1.5 + rnd() * 2) + (rnd() - 0.5), vy: -d.y * (1.5 + rnd() * 2) + (rnd() - 0.5), life: 1, r: 0.25 + rnd() * 0.35 });
    }
  }

  // ---------- física (paso fijo, con setInterval para no depender del repintado) ----------
  let simT = 0;
  let lastSpeak = 0;
  // Comentarios en carrera: pocos para no saturar (choques: como mucho uno cada 10 s y no siempre)
  const say = (line, force = false) => {
    const now = performance.now();
    if (!force && (now - lastSpeak < 10000 || Math.random() < 0.4)) return;
    lastSpeak = now;
    speak(line);
  };
  const latSteps = Math.round((fast ? 0.2 : 0.35) / CFG.dt);

  function botThink(T, r) {
    if (simT < r.next) return;
    if (T.s.status === 'ready') { // calentamiento: algún pedo suelto de prueba
      if (r.on) { stopFart(r); r.next = simT + 1 + rnd() * 2.5; } else { startFart(T, r); r.next = simT + 0.15 + rnd() * 0.5; }
      return;
    }
    r.next = simT + 0.15 + rnd() * 0.2;
    const old = T.hist[Math.max(0, T.hist.length - 1 - latSteps)] || T.s;
    const want = (pushGain(pilotWish(old, track, (rnd() - 0.5) * 2.4), T.s, r) > 0.4 || rnd() < 0.02) && r.gas > 0.05;
    if (want) startFart(T, r); else stopFart(r);
  }

  function onEvent(T, ev) {
    const name = T.team.name;
    if (DEBUG && ev.type === 'crash') { T.dbgCrash = ev; console.log(`[renos] ${name} choca (${ev.kind}${ev.e ? ` ${ev.e}` : ''}) en p=${ev.p.toFixed(1)} d=${ev.d.toFixed(1)}`); }
    if (DEBUG && ev.type === 'respawn') console.log(`[renos] ${name} reaparece en p=${T.s.p.toFixed(1)} (cayó en ${T.dbgCrash?.p.toFixed(1)}, Δ=${(T.s.p - (T.dbgCrash?.p ?? 0)).toFixed(1)} m)`);
    if (ev.type === 'crash') {
      T.shake = 1;
      T.boom = 1;
      T.fallKind = ev.kind;
      T.fallSide = Math.sign(ev.d) || 1;
      T.rd.forEach(stopFart);
      audio.crash({ pan: pan(T.i) });
      if (T.lastFart && T.s.t - T.lastFart.t < 1.2) T.blame[T.lastFart.pid] = (T.blame[T.lastFart.pid] || 0) + 1;
      // −5 al que soltó el último pedo (si nadie empujaba, al que más lleva); aviso flotante con su nombre
      const culprit = T.lastFart?.pid || Object.entries(T.farts).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (culprit && T.s.status === 'play') ctx.award(culprit, -CFG.crashPenalty, 'fail', '💥 choque');
      say(crashLine(name, ev.kind, ev.e));
    }
    if (ev.type === 'done') {
      T.rd.forEach(stopFart);
      sfx.correct();
      window.confetti?.({ particleCount: 120, spread: 70, origin: { x: (T.i + 0.5) / teams.length, y: 0.3 } });
      if (!teams.some((o) => o !== T && o.s.status === 'done')) say(doneLine(name, `${Math.round(T.s.finishT)} segundos`), true); // solo el primero en llegar
    }
  }

  // Choques entre trineos de distintos equipos: rebote elástico (no cuenta como choque, pero empuja hacia el borde…)
  // Chocan los discos de los trineos (lo de color), no los renos ni los nombres de alrededor.
  const BUMP_R = CFG.r;
  function bumps() {
    for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) {
      const A = teams[i].s;
      const B = teams[j].s;
      const ok = (s) => (s.status === 'play' || s.status === 'ready') && s.freeze <= 0 && s.ghost <= 0;
      if (!ok(A) || !ok(B)) continue;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const d = Math.hypot(dx, dy);
      if (d >= BUMP_R * 2 || d < 1e-6) continue;
      const nx = dx / d;
      const ny = dy / d;
      const push = (BUMP_R * 2 - d) / 2;
      A.x -= nx * push; A.y -= ny * push;
      B.x += nx * push; B.y += ny * push;
      const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
      if (rel >= 0) continue;
      const imp = -rel * 0.9 + CFG.bumpKick; // rebote + empujón extra: el golpe se nota
      A.vx -= nx * imp; A.vy -= ny * imp;
      B.vx += nx * imp; B.vy += ny * imp;
      if (performance.now() - (bumpAt || 0) > 400) { bumpAt = performance.now(); sfx.pop(); teams[i].shake = teams[j].shake = 0.4; if (DEBUG) console.log(`[renos] choque entre trineos a ${d.toFixed(2)} m (discos: ${(2 * CFG.r).toFixed(1)} m)`); }
    }
  }
  let bumpAt = 0;
  if (DEBUG) window.__lcSleighDbg = { teams, track, CFG }; // para depurar desde la consola

  function physics(dt) {
    simT += dt;
    // rebufo: cuanto más lejos del líder, más acelera (solo con varios equipos en carrera)
    const racing = teams.filter((T) => T.s.status === 'play');
    const top = Math.max(0, ...racing.map((T) => T.s.p));
    for (const T of teams) {
      T.s.boost = teams.length > 1 && T.s.status === 'play' ? 1 + Math.min(CFG.catchup.max, (top - T.s.p) / CFG.catchup.per) : 1;
    }
    for (const T of teams) {
      const live = T.s.status === 'play' || T.s.status === 'ready';
      for (const r of T.rd) {
        if (r.bot && live) botThink(T, r);
        if (r.on && simT - r.onSince > CFG.maxHold) stopFart(r);
        if (r.bot) { r.gas = gasTick(r.gas, dt, r.on); if (r.on && r.gas <= 0) stopFart(r); }
        let secs = 0;
        if (r.on) { secs += dt; if (!r.bot) r.applied += dt * 1000; }
        if (r.pend > 0) { secs += r.pend; puff(T, r, 3); r.glow = 1; r.pend = 0; }
        if (secs > 0 && applyThrust(T.s, r, T.acc * (T.s.boost || 1), secs)) {
          T.farts[r.pid] = (T.farts[r.pid] || 0) + secs;
          T.lastFart = { pid: r.pid, t: T.s.t };
          if (r.on && rnd() < 0.5) puff(T, r);
        }
        r.glow = r.on ? 1 : Math.max(0, r.glow - dt * 3);
      }
      if (T.s.status === 'play') {
        T.hist.push({ x: T.s.x, y: T.s.y, vx: T.s.vx, vy: T.s.vy, p: T.s.p, d: T.s.d });
        if (T.hist.length > 60) T.hist.shift();
      }
      // el fantasma que reaparece encima de un rival no se vuelve sólido hasta separarse (si no, salen despedidos los dos)
      if (T.s.ghost > 0 && T.s.ghost < 0.3 && teams.some((o) => o !== T && (o.s.status === 'play' || o.s.status === 'ready') && o.s.freeze <= 0
        && Math.hypot(o.s.x - T.s.x, o.s.y - T.s.y) < BUMP_R * 2 + 0.3)) { if (DEBUG && !T.dbgHold) console.log(`[renos] ${T.team.name} sigue fantasma: está encima de un rival`); T.dbgHold = 1; T.s.ghost = 0.3; } else if (T.s.ghost <= 0) T.dbgHold = 0;
      const ev = step(T.s, track, dt);
      if (ev) onEvent(T, ev);
      for (const p of T.puffs) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; p.life -= dt * 1.2; }
      T.puffs = T.puffs.filter((p) => p.life > 0);
      T.shake = Math.max(0, T.shake - dt * 2.5);
      T.boom = Math.max(0, T.boom - dt * 0.8);
    }
    if (teams.length > 1) bumps();
  }

  // ---------- pintado ----------
  const cv = $('#slCanvas');
  const g = cv.getContext('2d');
  let W = 0;
  let H = 0;
  function fit() {
    const r = $('#slStage').getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    W = r.width;
    H = r.height;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // Emoji como imágenes cacheadas: pintar emoji con fillText en cada fotograma es lentísimo en Chrome/Windows
  // (decenas por fotograma → tirones). Se rasteriza cada emoji una vez por tamaño (en pasos de 4 px).
  // Caras de los jugadores (fotos del lobby) en lugar del 🦌: se decodifican UNA vez al empezar la ronda y se
  // rasterizan en círculo con el borde del equipo, una imagen por tamaño (pasos de 4 px). En cada fotograma
  // solo hay un drawImage por reno, igual que con el emoji: sin recortes ni escalados de la foto original.
  const faces = new Map(); // pid → ImageBitmap | HTMLImageElement
  for (const T of teams) for (const m of T.members) {
    const url = ctx.photo?.(m.pid);
    if (!url) continue;
    const im = new Image();
    im.onload = async () => { try { faces.set(m.pid, window.createImageBitmap ? await createImageBitmap(im) : im); } catch { faces.set(m.pid, im); } };
    im.src = url;
  }
  const perf = { n: 0, ms: 0, max: 0, at: performance.now(), faces: 0 }; // ?debug: coste del pintado
  const faceSprites = new Map();
  const warmed = new Set();
  const warmQ = []; // tamaños pendientes de preparar: unos pocos por fotograma (sin picos)
  const faceSprite = (pid, px, color, basePx = px) => {
    const src = faces.get(pid);
    if (!src) return null;
    // la primera vez que se pinta esta cara a esta escala, se preparan TODOS sus tamaños (el reno crece al
    // tirarse el pedo: ×1 a ×1,4); así en plena carrera nunca se rasteriza nada nuevo
    const wk = `${pid}|${Math.round(basePx / 4)}`;
    if (!warmed.has(wk)) {
      warmed.add(wk);
      for (let q = basePx + 4; q <= basePx * 1.42 + 4; q += 4) warmQ.push([pid, src, q, color]); // se hacen poco a poco
    }
    return faceSpriteAt(pid, src, px, color);
  };
  const faceSpriteAt = (pid, src, px, color) => {
    const size = Math.max(8, Math.ceil(px / 4) * 4);
    const key = `${pid}|${size}`;
    let c = faceSprites.get(key);
    if (!c) {
      const dpr = window.devicePixelRatio || 1;
      const side = Math.ceil(size * dpr);
      c = document.createElement('canvas');
      c.width = c.height = side;
      const cg = c.getContext('2d');
      const r = side / 2;
      cg.beginPath();
      cg.arc(r, r, r - 1, 0, Math.PI * 2);
      cg.fillStyle = '#140c0c';
      cg.fill();
      cg.save();
      cg.beginPath();
      cg.arc(r, r, r * 0.8, 0, Math.PI * 2);
      cg.clip();
      cg.drawImage(src, r * 0.2, r * 0.2, side * 0.8, side * 0.8);
      cg.restore();
      cg.lineWidth = r * 0.14;
      cg.strokeStyle = color;
      cg.beginPath();
      cg.arc(r, r, r * 0.86, 0, Math.PI * 2);
      cg.stroke();
      c.size = size;
      perf.faces = (perf.faces || 0) + 1;
      if (faceSprites.size > 600) faceSprites.clear();
      faceSprites.set(key, c);
    }
    return c;
  };
  const sprites = new Map();
  const sprite = (e, px) => {
    const size = Math.max(8, Math.ceil(px / 4) * 4);
    const key = `${e}|${size}`;
    let c = sprites.get(key);
    if (!c) {
      const dpr = window.devicePixelRatio || 1;
      const side = Math.ceil(size * 1.4 * dpr);
      c = document.createElement('canvas');
      c.width = c.height = side;
      const cg = c.getContext('2d');
      cg.scale(dpr, dpr);
      cg.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      cg.textAlign = 'center';
      cg.textBaseline = 'middle';
      cg.fillText(e, (size * 1.4) / 2, (size * 1.4) / 2);
      c.side = size * 1.4;
      sprites.set(key, c);
    }
    return c;
  };
  const emoji = (e, x, y, px, rot = 0) => {
    const c = sprite(e, px);
    const k = px / (Math.max(8, Math.ceil(px / 4) * 4)); // ajuste fino al tamaño pedido
    const d = c.side * k;
    if (!rot) { g.drawImage(c, x - d / 2, y - d / 2, d, d); return; }
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.drawImage(c, -d / 2, -d / 2, d, d);
    g.restore();
  };
  // Rótulos (nombres) también cacheados como imagen por texto/color/tamaño
  const labels = new Map();
  const label = (txt, x, y, color, px = 13) => {
    px = Math.round(px);
    const key = `${txt}|${color}|${px}`;
    let c = labels.get(key);
    if (!c) {
      const dpr = window.devicePixelRatio || 1;
      const font = `800 ${px}px "Bricolage Grotesque", sans-serif`;
      g.font = font;
      const w = Math.ceil(g.measureText(txt).width + 8);
      const h = Math.ceil(px * 1.6);
      c = document.createElement('canvas');
      c.width = Math.ceil(w * dpr);
      c.height = Math.ceil(h * dpr);
      const cg = c.getContext('2d');
      cg.scale(dpr, dpr);
      cg.font = font;
      cg.textAlign = 'center';
      cg.textBaseline = 'middle';
      cg.lineWidth = 3.5;
      cg.strokeStyle = '#140c0c';
      cg.strokeText(txt, w / 2, h / 2);
      cg.fillStyle = color;
      cg.fillText(txt, w / 2, h / 2);
      c.w = w;
      c.h = h;
      if (labels.size > 400) labels.clear();
      labels.set(key, c);
    }
    g.drawImage(c, x - c.w / 2, y - c.h / 2, c.w, c.h);
  };
  const hash = (a, b) => mulberry32((a * 73856093) ^ (b * 19349663) ^ seed)();
  const short = (n) => (n.length > 8 ? `${n.slice(0, 7)}…` : n);

  // Escala común a vista compartida y columnas (al cambiar de modo no hay zoom)
  // (difícil: algo más lejos, para ver la horquilla que viene)
  const scaleFor = () => Math.min(W / teams.length / 21, (H - HUD_H) / 24) * (track.hard ? 0.72 : 1);
  const cams = {};

  // Vista del mundo en [x0, x0+w] centrada en focusY; pinta los trineos de `who`.
  // El foco se ajusta para que TODOS los trineos de `who` quepan enteros (renos y nombres incluidos):
  // en la vista compartida, el que va detrás ya no queda cortado en el borde inferior.
  const MARGIN = 3.2; // m de margen alrededor de cada trineo
  function drawView(key, x0, w, focusY, who, now) {
    const scale = scaleFor();
    const top = HUD_H;
    const vh = H - top;
    let cam;
    let baseY;
    if (!track.hard) {
      const bY = top + vh * 0.76;
      const ys = who.map((T) => T.s.y);
      const lo = Math.min(...ys);
      const hi = Math.max(...ys);
      focusY = Math.min(focusY, lo + (H - bY) / scale - MARGIN); // el de detrás, por encima del borde inferior
      focusY = Math.max(focusY, hi - (bY - top) / scale + MARGIN); // el de delante, por debajo del superior
      cam = (cams[key] ??= { x: track.center(focusY) });
      cam.x += (track.center(focusY + 5) - cam.x) * 0.05;
      cam.y = focusY;
      baseY = bY;
    } else {
      // horquillas: la cámara sigue a los trineos en 2D, mirando un poco hacia donde va el camino
      baseY = top + vh * 0.5;
      let tx = 0;
      let ty = 0;
      for (const T of who) { const f = track.frame(T.s.p); tx += T.s.x + f.tx * 7; ty += T.s.y + f.ty * 7; }
      tx /= who.length;
      ty /= who.length;
      cam = (cams[key] ??= { x: tx, y: ty });
      cam.x += (tx - cam.x) * 0.06;
      cam.y += (ty - cam.y) * 0.06;
      const hw = w / 2 / scale - MARGIN;
      const hh = vh / 2 / scale - MARGIN;
      for (const T of who) { cam.x = clamp(cam.x, T.s.x - hw, T.s.x + hw); cam.y = clamp(cam.y, T.s.y - hh, T.s.y + hh); }
    }
    const shk = Math.max(0, ...who.map((T) => T.shake));
    const shx = shk ? (rnd() - 0.5) * 12 * shk : 0;
    const sx = (x) => x0 + w / 2 + (x - cam.x) * scale + shx;
    const sy = (y) => baseY - (y - cam.y) * scale;
    const yMin = cam.y - (H - baseY) / scale - 3;
    const yMax = cam.y + (baseY - top) / scale + 3;
    // tramo visible del camino (distancia recorrida): en el normal, las y de la vista
    let sA = yMin;
    let sB = yMax;
    if (track.hard) {
      const m = 14;
      const xa = cam.x - w / 2 / scale - m;
      const xb = cam.x + w / 2 / scale + m;
      sA = Infinity;
      sB = -Infinity;
      for (let q = -30; q <= track.L + 40; q += 2) {
        const f = track.frame(q);
        if (f.x > xa && f.x < xb && f.y > yMin - m && f.y < yMax + m) { sA = Math.min(sA, q - 2); sB = Math.max(sB, q + 2); }
      }
    }
    // punto del borde (side ±1) a la distancia q, separado off m hacia fuera
    const E = (q, side, off) => { const f = track.frame(q); const k = side * (f.w + off); return [sx(f.x + f.nx * k), sy(f.y + f.ny * k)]; };

    g.save();
    g.beginPath();
    g.rect(x0, top, w, vh);
    g.clip();
    // el vacío: cielo de montaña al fondo, nubes que pasan por debajo
    const sky = g.createLinearGradient(0, top, 0, H);
    sky.addColorStop(0, '#0d2447');
    sky.addColorStop(1, '#040a17');
    g.fillStyle = sky;
    g.fillRect(x0, top, w, vh);
    const par = track.hard ? cam.x * 0.5 * scale : 0;
    for (let b = Math.floor((yMin * 0.5) / 9); b <= (yMax * 0.5) / 9 + 1; b++) {
      const cy = baseY - (b * 9 - cam.y * 0.5) * scale;
      const cx = par ? x0 + ((((hash(b, 1) * 1.6) * w - par) % (1.6 * w)) + 1.6 * w) % (1.6 * w) - 0.3 * w : x0 + ((hash(b, 1) * 1.6 - 0.3) * w);
      g.fillStyle = `rgba(200,220,255,${0.05 + hash(b, 2) * 0.07})`;
      g.beginPath();
      g.ellipse(cx, cy, scale * (4 + hash(b, 3) * 6), scale * (1 + hash(b, 4)), 0, 0, Math.PI * 2);
      g.fill();
    }
    if (sA <= sB) {
      // pared de roca bajo la cornisa
      const edge = (side, off) => {
        for (let y = Math.floor(sA); y <= sB; y += 1) g.lineTo(...E(y, side, off));
      };
      for (const side of [-1, 1]) {
        g.beginPath();
        edge(side, 0);
        for (let y = Math.ceil(sB); y >= sA; y -= 1) g.lineTo(...E(y, side, 1.6 + 0.6 * Math.sin(y * 1.3)));
        g.closePath();
        g.fillStyle = '#3b4656';
        g.fill();
      }
      // la cornisa nevada (el camino)
      g.beginPath();
      edge(-1, 0);
      for (let y = Math.ceil(sB); y >= sA; y -= 1) g.lineTo(...E(y, 1, 0));
      g.closePath();
      g.fillStyle = '#dcecf8';
      g.fill();
      g.strokeStyle = 'rgba(160,195,225,.6)';
      g.lineWidth = 2;
      for (let b = Math.floor(sA / 5); b <= sB / 5; b++) { // vetas de hielo
        const yy = b * 5 + hash(b, 9) * 3;
        const f = track.frame(yy);
        const dd = (hash(b, 3) - 0.5) * f.w * 1.6;
        const px = f.x + f.nx * dd;
        const py = f.y + f.ny * dd;
        g.beginPath();
        g.moveTo(sx(px), sy(py));
        g.lineTo(sx(px + f.nx * 0.5 + f.tx * 2.2), sy(py + f.ny * 0.5 + f.ty * 2.2));
        g.stroke();
      }
      // borde: labio de nieve + carámbanos colgando hacia el vacío
      for (const side of [-1, 1]) {
        g.beginPath();
        edge(side, 0);
        g.strokeStyle = '#ffffff';
        g.lineWidth = Math.max(4, scale * 0.45);
        g.stroke();
        g.fillStyle = 'rgba(190,225,255,.9)';
        for (let y = Math.ceil(sA / 1.5) * 1.5; y <= sB; y += 1.5) {
          const f = track.frame(y);
          const [ex, ey] = E(y, side, 0);
          const len = (0.4 + hash(Math.round(y * 2), side + 3) * 0.9) * scale;
          const bx = f.tx * scale * 0.3; // a lo largo del camino (en pantalla la y va al revés)
          const by = -f.ty * scale * 0.3;
          g.beginPath();
          g.moveTo(ex - bx, ey - by);
          g.lineTo(ex + bx, ey + by);
          g.lineTo(ex + side * f.nx * len, ey - side * f.ny * len);
          g.fill();
        }
      }
    }
    // salida y meta
    for (const [yy, txt] of [[0, 'SALIDA'], [track.L, 'META']]) {
      if (yy < sA || yy > sB) continue;
      const f = track.frame(yy);
      const half = f.w * scale;
      const sq = Math.max(6, scale * 0.6);
      g.save();
      g.translate(sx(f.x), sy(f.y));
      g.rotate(Math.atan2(-f.ny, f.nx)); // eje x local = lateral del camino
      for (let x = -half, k = 0; x < half; x += sq, k++) {
        g.fillStyle = k % 2 ? '#140c0c' : '#fff';
        g.fillRect(x, -sq, Math.min(sq, half - x), sq);
        g.fillStyle = k % 2 ? '#fff' : '#140c0c';
        g.fillRect(x, 0, Math.min(sq, half - x), sq);
      }
      g.font = `${Math.round(Math.max(14, scale * 1.3))}px Bungee, Impact, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = '#8e1226';
      g.fillText(txt, 0, -sq * 1.8);
      g.restore();
    }
    // obstáculos
    for (const o of track.items) if (o.p > sA && o.p < sB) emoji(o.e, sx(o.x), sy(o.y), o.r * 2.4 * scale);
    // trineos
    for (const T of who) drawSleigh(T, sx, sy, scale, now);
    g.restore();
  }

  function drawSleigh(T, sx, sy, scale, now) {
    const s = T.s;
    for (const p of T.puffs) {
      g.fillStyle = `rgba(150,205,70,${0.6 * p.life})`;
      g.beginPath();
      g.arc(sx(p.x), sy(p.y), (p.r + (1 - p.life) * 1.2) * scale, 0, Math.PI * 2);
      g.fill();
    }
    let cx = sx(s.x);
    let cy = sy(s.y);
    let k = 1; // tamaño (la caída lo encoge)
    let th = (s.th * Math.PI) / 180; // giro real del trineo (antihorario)
    const falling = s.freeze > 0 && T.fallKind === 'edge';
    if (falling) {
      const f = 1 - s.freeze / CFG.crashFreeze;
      const fr = track.frame(s.p); // cae hacia fuera del camino
      cx += fr.nx * T.fallSide * f * 3 * scale;
      cy -= fr.ny * T.fallSide * f * 3 * scale;
      k = Math.max(0.08, 1 - f * 1.1);
      th -= f * 9 * T.fallSide;
    }
    const rot = -th; // en canvas, positivo = horario
    if (s.ghost > 0 && Math.floor(now / 110) % 2) g.globalAlpha = 0.35;
    const R = CFG.r * scale * k;
    // flechas de empuje: en el calentamiento todas (punteadas); en carrera, la de cada pedo activo (gruesa)
    for (const r of T.rd) {
      const active = r.glow > 0.05 && !falling;
      if (s.status !== 'ready' && !active) continue;
      const d = pushVec(s, r);
      const len = scale * (active ? 2.4 + r.glow * 1.6 : 3.6);
      const ex = cx + d.x * len;
      const ey = cy - d.y * len;
      g.strokeStyle = active ? '#fff4dc' : T.team.color;
      g.lineWidth = active ? Math.max(5, scale * 0.35) : 3;
      g.lineCap = 'round';
      g.setLineDash(active ? [] : [6, 5]);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(ex, ey);
      g.stroke();
      g.setLineDash([]);
      if (active) {
        const ang = Math.atan2(ey - cy, ex - cx);
        const hs = Math.max(9, scale * 0.6);
        g.fillStyle = '#fff4dc';
        g.beginPath();
        g.moveTo(ex + Math.cos(ang) * hs, ey + Math.sin(ang) * hs);
        g.lineTo(ex + Math.cos(ang + 2.5) * hs, ey + Math.sin(ang + 2.5) * hs);
        g.lineTo(ex + Math.cos(ang - 2.5) * hs, ey + Math.sin(ang - 2.5) * hs);
        g.fill();
      }
    }
    // el disco ES el trineo (lo que choca)
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.fillStyle = T.team.color;
    g.fill();
    g.lineWidth = Math.max(2, 3 * k);
    g.strokeStyle = '#140c0c';
    g.stroke();
    g.beginPath();
    g.arc(0, 0, R * 0.72, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,244,220,.35)';
    g.fill();
    g.restore();
    emoji('🛷', cx, cy, R * 1.25, rot);
    // renos en el borde del disco
    for (const r of T.rd) {
      const a = (r.a * Math.PI) / 180 + th;
      const rx = cx + Math.cos(a) * R * 0.98;
      const ry = cy - Math.sin(a) * R * 0.98;
      const fpx = scale * k * (1.25 + r.glow * 0.5);
      const fc = falling ? (faces.get(r.pid) ? faceSpriteAt(r.pid, faces.get(r.pid), fpx, T.team.color) : null) : faceSprite(r.pid, fpx, T.team.color, scale * 1.25);
      if (fc) g.drawImage(fc, rx - fpx / 2, ry - fpx / 2, fpx, fpx);
      else emoji('🦌', rx, ry, scale * k * (1.1 + r.glow * 0.5));
      if (!falling) { // nombres siempre: como el trineo gira, cada uno busca dónde está su reno
        const lx = cx + Math.cos(a) * (R + scale * 1.3);
        const ly = cy - Math.sin(a) * (R + scale * 1.3);
        g.globalAlpha = Math.min(g.globalAlpha, s.status === 'ready' ? 1 : 0.6 + r.glow * 0.4);
        label(short(r.name), lx, ly, r.glow > 0.05 ? '#fff4dc' : T.team.color, Math.round(Math.max(11, Math.min(16, scale * 0.7)) + r.glow * 3));
        g.globalAlpha = s.ghost > 0 && Math.floor(now / 110) % 2 ? 0.35 : 1;
      }
    }
    emoji(T.team.emoji, cx + R * 0.75, cy - R * 0.75, scale * 0.8 * k);
    g.globalAlpha = 1;
    if (falling) label('¡AAAAH!', cx, cy - scale * 1.8, '#ffc93c', 18);
    else if (s.freeze > 0 || T.boom > 0.5) emoji('💥', cx, cy, scale * (2.6 + T.boom * 1.6));
    if (s.status === 'done') emoji('🏁', cx, cy - R - scale, scale * 1.4);
  }

  // Barra superior: un tramo por equipo con choques, avance y tiempo
  function drawHud() {
    const w = W / teams.length;
    teams.forEach((T, i) => {
      const s = T.s;
      const x0 = i * w;
      g.fillStyle = 'rgba(20,12,12,.94)';
      g.fillRect(x0, 0, w, HUD_H);
      g.fillStyle = T.team.color;
      g.fillRect(x0, 0, w, 5);
      if (i) { g.fillStyle = '#140c0c'; g.fillRect(x0 - 2, 0, 4, HUD_H); }
      g.textBaseline = 'alphabetic';
      g.font = '17px Bungee, Impact, sans-serif';
      g.textAlign = 'left';
      g.fillStyle = '#fff4dc';
      g.fillText(`${T.team.emoji} ${T.team.name}`, x0 + 10, 26);
      g.textAlign = 'right';
      g.font = '16px sans-serif';
      g.fillText(`💥 ${s.crashes.length}`, x0 + w - 8, 26);
      const pw = w - 96;
      const prog = clamp(s.p / track.L, 0, 1);
      g.fillStyle = 'rgba(255,255,255,.18)';
      g.fillRect(x0 + 10, 35, pw, 8);
      g.fillStyle = T.team.color;
      g.fillRect(x0 + 10, 35, pw * prog, 8);
      g.font = '800 14px "Bricolage Grotesque", sans-serif';
      g.fillStyle = '#ffc93c';
      const st = { done: '🏁 ', out: '⏱️ ' }[s.status] || '';
      g.fillText(st + fmtT(s.status === 'done' ? s.finishT : s.t), x0 + w - 8, 45);
    });
  }

  // Cartel de estado final dentro de una columna
  function columnBanner(T, x0, w) {
    const s = T.s;
    const prog = Math.round(100 * clamp(s.p / track.L, 0, 1));
    const msg = { done: ['🏁 ¡EN META!', `${fmtT(s.finishT || 0)} · 💥 ${s.crashes.length}`, '#ffc93c'], out: ['⏱️ ¡TIEMPO!', `${prog}% del camino`, '#3fa7ff'] }[s.status];
    if (!msg) return;
    g.fillStyle = 'rgba(20,12,12,.6)';
    g.fillRect(x0, H * 0.36, w, H * 0.2);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `${Math.round(Math.min(40, w / 8))}px Bungee, Impact, sans-serif`;
    g.fillStyle = msg[2];
    g.fillText(msg[0], x0 + w / 2, H * 0.45);
    g.font = '800 19px "Bricolage Grotesque", sans-serif';
    g.fillStyle = '#fff4dc';
    g.fillText(msg[1], x0 + w / 2, H * 0.52);
  }

  // Cronómetro grande (esquina): tiempo de carrera y, debajo, los que ya han llegado
  let clockTxt = '';
  function updateClock() {
    const el = $('#slClock');
    if (!el) return;
    const racing = teams.some((T) => T.s.status !== 'ready');
    let html = '';
    if (racing) {
      const t = Math.max(...teams.map((T) => (T.s.status === 'done' ? T.s.finishT : T.s.t)));
      html = `<b>⏱️ ${fmtClock(t)}</b>${teams.filter((T) => T.s.status === 'done').sort((a, b) => a.s.finishT - b.s.finishT)
        .map((T) => `<span style="--c:${T.team.color}">🏁 ${T.team.emoji} ${fmtClock(T.s.finishT, 2)}</span>`).join('')}`;
    }
    if (html !== clockTxt) { clockTxt = html; el.innerHTML = html; el.classList.toggle('on', !!html); }
  }

  let merged = true;
  function render(now) {
    const t0 = performance.now();
    for (let n = 0; n < 4 && warmQ.length; n++) faceSpriteAt(...warmQ.shift());
    if (!W) fit();
    g.clearRect(0, 0, W, H);
    const vis = (H - HUD_H) / scaleFor();
    const ys = teams.map((T) => T.s.y);
    // histéresis: juntos si caben de sobra, separados si uno se escapa
    // (con margen arriba y abajo para que quepan los dos trineos enteros)
    let rel;
    if (!track.hard) rel = (Math.max(...ys) - Math.min(...ys)) / (vis - 2 * MARGIN);
    else { // en 2D: lo que más se separe, a lo ancho o a lo alto
      const xs = teams.map((T) => T.s.x);
      rel = Math.max((Math.max(...xs) - Math.min(...xs)) / (W / scaleFor() - 2 * MARGIN), (Math.max(...ys) - Math.min(...ys)) / (vis - 2 * MARGIN));
    }
    if (merged && rel > 0.9) merged = false;
    else if (!merged && rel < 0.6) merged = true;
    if (merged || teams.length === 1) {
      const focus = ys.reduce((a, b) => a + b, 0) / ys.length;
      drawView('all', 0, W, focus, teams, now);
    } else {
      const w = W / teams.length;
      teams.forEach((T, i) => {
        drawView(`t${i}`, i * w, w, T.s.y, [T], now);
        columnBanner(T, i * w, w);
        if (i) { g.fillStyle = '#140c0c'; g.fillRect(i * w - 3, HUD_H, 6, H - HUD_H); }
      });
    }
    drawHud();
    updateClock();
    const L = latStats();
    if (L) { // indicador de latencia (esquina inferior derecha)
      g.font = '800 13px "Bricolage Grotesque", sans-serif';
      g.textAlign = 'right';
      g.textBaseline = 'alphabetic';
      const txt = `📶 ${Math.round(L.med)} ms (p90 ${Math.round(L.p90)})`;
      g.fillStyle = 'rgba(20,12,12,.7)';
      g.fillRect(W - g.measureText(txt).width - 18, H - 26, g.measureText(txt).width + 14, 22);
      g.fillStyle = L.med < 150 ? '#9be36b' : L.med < 300 ? '#ffc93c' : '#ff4d5e';
      g.fillText(txt, W - 10, H - 10);
    }
    if (DEBUG) {
      const dt = performance.now() - t0;
      perf.n++; perf.ms += dt; perf.max = Math.max(perf.max, dt);
      if (now - perf.at > 5000) { console.log(`[renos] pintado: media ${(perf.ms / perf.n).toFixed(2)} ms, máx ${perf.max.toFixed(1)} ms, ${Math.round(perf.n / ((now - perf.at) / 1000))} fps, caras ${faces.size}, imágenes de cara nuevas ${perf.faces || 0}, rótulos en caché ${labels.size}`); Object.assign(perf, { n: 0, ms: 0, max: 0, at: now, faces: 0 }); }
    }
    raf = requestAnimationFrame(render);
  }

  let raf = 0;
  let timer = 0;
  let live = 0;
  const ro = new ResizeObserver(() => fit()); // el CSS se inyecta y carga en diferido

  try {
    // 1) explicación + calentamiento (el trineo está atado: los pedos lo mueven pero vuelve)
    await ctx.waitPlayers(teams.flatMap((T) => T.members.map((m) => m.pid))); // juegan todos a la vez
    publish({ phase: 'sleigh-ready', ...common });
    show('sleigh');
    ctx.renderMiniScores('#slScores');
    $('#slCount').textContent = '';
    $('#slClock').innerHTML = '';
    $('#slClock').classList.remove('on');
    ro.observe($('#slStage'));
    fit();
    // explosión de choque y bandera de meta: sus tamaños se rasterizan ya (antes, el primer choque daba un tirón)
    { const sc = scaleFor(); for (let q = sc * 2.6; q <= sc * 4.3 + 4; q += 4) sprite('💥', q); sprite('🏁', sc * 1.4); }
    let lastT = performance.now();
    let acc = 0;
    timer = setInterval(() => {
      const now = performance.now();
      acc += Math.min(0.25, (now - lastT) / 1000);
      lastT = now;
      while (acc >= CFG.dt) { physics(CFG.dt); acc -= CFG.dt; }
    }, 1000 / 60);
    raf = requestAnimationFrame(render);
    $('#slInfo').innerHTML = `<h3>🦌💨 ¡Cada uno es un reno!</h3>
      <p><b>Mantén pulsado</b> = pedo que empuja el trineo <b>al lado contrario</b> de tu reno. El trineo gira: busca tu nombre.</p>
      <p>🏁 Llegad a la meta. Cuenta el <b>tiempo</b> y cada <b>choque</b> resta.</p>
      ${track.hard ? '<p>🏔️ <b>Nivel difícil:</b> curvas de casi 180°. ¡Frenad antes y empujad hacia dentro!</p>' : ''}
      <p class="sl-try">📱 ¡Probad vuestros pedos! (no cuenta)</p>`;
    $('#slInfo').classList.add('on');
    gsap.fromTo('#slInfo', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5 });
    speak(sleighTutorial());
    // Pausado hasta que el presentador pulse Espacio (en tests, unos segundos)
    $('#slCount').innerHTML = fast ? '' : '<span class="sl-wait">ESPACIO para empezar</span>';
    if (fast) await wait(20000);
    else { await new Promise((res) => setSkip(res)); setSkip(null); }
    if (!isRunning()) return;

    // 2) cuenta atrás
    $('#slInfo').classList.remove('on');
    for (const n of ['3', '2', '1']) {
      $('#slCount').textContent = n;
      gsap.fromTo('#slCount', { scale: 2.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' });
      sfx.tickHard();
      await sleep(1000);
      if (!isRunning()) return;
    }
    for (const T of teams) {
      resetSleigh(T.s, track);
      Object.assign(T.s, { status: 'play', fartT: 0 });
      T.rd.forEach((r) => { stopFart(r); r.gas = 1; r.pend = 0; r.next = 0; });
      Object.keys(T.farts).forEach((k) => { T.farts[k] = 0; });
    }
    $('#slCount').textContent = '¡YA!';
    gsap.fromTo('#slCount', { scale: 3, opacity: 1 }, { scale: 1, opacity: 0, duration: 1.2, ease: 'power2.out' });
    sfx.go();
    publish({ phase: 'sleigh-play', ...common });
    say(sleighGo(), true);

    // 3) carrera
    const pushLive = () => net.set(`${base}/sleighLive`, Object.fromEntries(teams.map((T) => [`t${T.ti}`, {
      c: T.s.crashes.length, p: Math.round((1000 * clamp(T.s.p, 0, track.L)) / track.L) / 1000, st: T.s.status, f: T.s.freeze > 0 ? 1 : 0, t: Math.round(T.s.t * 10) / 10,
    }])));
    live = setInterval(pushLive, 300);
    await new Promise((res) => {
      setSkip(res);
      const chk = setInterval(() => {
        if (!isRunning() || teams.every((T) => T.s.status !== 'play')) { clearInterval(chk); res(); }
      }, 200);
    });
    setSkip(null);
    for (const T of teams) { if (T.s.status === 'play') T.s.status = 'out'; T.rd.forEach(stopFart); }
    pushLive();
    clearInterval(live);
    await sleep(2500);
    if (!isRunning()) return;

    // 4) resumen
    clearInterval(timer);
    cancelAnimationFrame(raf);
    const results = {};
    const awards = [];
    const farts = {};
    const firstT = Math.min(...teams.filter((T) => T.s.status === 'done').map((T) => T.s.finishT));
    for (const T of teams) {
      const each = sleighPoints(T.s, track, T.s.status === 'done' && T.s.finishT === firstT && teams.length > 1);
      T.members.forEach((m) => { ctx.joinRound(m.pid); ctx.award(m.pid, each, T.s.status === 'done' ? 'ok' : '', null); });
      const pts = T.members.length * each - T.s.crashes.length * CFG.crashPenalty;
      results[`t${T.ti}`] = { ti: T.ti, pts, st: T.s.status, pct: Math.round(100 * clamp(T.s.p / track.L, 0, 1)), time: T.s.finishT ? Math.round(T.s.finishT * 10) / 10 : null, crashes: T.s.crashes.length };
      for (const [pid, sec] of Object.entries(T.farts)) farts[pid] = Math.round(sec * 10) / 10;
      sleighAwards(T.members, farts, T.blame).forEach((a) => awards.push({ ...a, ti: T.ti }));
    }
    const ranked = [...teams].sort((a, b) => results[`t${b.ti}`].pts - results[`t${a.ti}`].pts);
    const anyDone = teams.some((T) => T.s.status === 'done');
    const joke = sleighFinalLine(ranked[0].team.name, anyDone);
    // ranking histórico de tiempos (solo equipos que llegan; no en las pruebas rápidas)
    const stamp = Date.now();
    const newRecs = fast ? [] : teams.filter((T) => T.s.status === 'done').map((T) => ({
      t: Math.round(T.s.finishT * 100) / 100, team: T.team.name, ti: T.ti, names: T.members.map((m) => m.name), crashes: T.s.crashes.length, date: stamp,
    }));
    const records = newRecs.length ? saveRecords(level, newRecs) : loadRecords(level);
    const bestEver = records[0] && records[0].date === stamp ? records[0] : null;
    publish({ phase: 'sleigh-summary', turnId, results, awards, farts, joke });
    show('sleighSummary');
    const secs = (v) => `${String(v || 0).replace('.', ',')} s`;
    $('#slCards').style.setProperty('--n', teams.length);
    $('#slCards').innerHTML = ranked.map((T) => {
      const r = results[`t${T.ti}`];
      const head = r.st === 'done' ? `🏁 En meta · ${fmtT(r.time)}` : `⏱️ Se acabó el tiempo · ${r.pct}%`;
      const aw = awards.filter((a) => a.ti === T.ti).map((a) => `<li><span>${a.icon}</span><b>${esc(a.title)}</b> ${esc(T.members.find((m) => m.pid === a.pid)?.name || '')}</li>`).join('');
      const fl = [...T.members].sort((a, b) => (farts[b.pid] || 0) - (farts[a.pid] || 0)).map((m) => `<span>🦌 ${esc(m.name)} <b>${secs(farts[m.pid])}</b> 💨</span>`).join('');
      return `<div class="sl-card" style="--c:${T.team.color}">
        <h3>${T.team.emoji} ${esc(T.team.name)}</h3>
        <p class="sl-res">${head}</p>
        <p class="sl-meta">💥 ${r.crashes} choque${r.crashes === 1 ? '' : 's'}${r.crashes ? ` · −${r.crashes * CFG.crashPenalty} pts` : ''}</p>
        <div class="sl-pts"><span data-v="${r.pts}">0</span><small>puntos</small></div>
        <ul class="sl-aw">${aw}</ul>
        <div class="sl-farts">${fl}</div>
      </div>`;
    }).join('');
    document.querySelectorAll('.sl-pts span').forEach((el, k) => {
      const o = { v: 0 };
      gsap.to(o, { v: Number(el.dataset.v), duration: 1.4, delay: 0.3 + k * 0.2, onUpdate: () => { el.textContent = Math.round(o.v); } });
    });
    gsap.from('.sl-card', { y: 80, opacity: 0, rotation: () => gsap.utils.random(-5, 5), stagger: 0.15, duration: 0.6, ease: 'back.out(1.8)' });
    $('#slRecords').innerHTML = records.length ? `<h3>🏆 Mejores tiempos · ${level === 'hard' ? '🏔️ difícil' : 'normal'}</h3><ol>${records.slice(0, 5).map((r) => `<li class="${r.date === stamp ? 'new' : ''}" style="--c:${TEAMS[r.ti]?.color || '#fff'}">
        <b>${fmtClock(r.t, 2)} s</b><span>${esc(r.team)}</span><small>${esc(r.names.join(', '))} · 💥 ${r.crashes} · ${new Date(r.date).toLocaleDateString('es-ES')}</small>${r.date === stamp ? '<i>¡NUEVO!</i>' : ''}</li>`).join('')}</ol>` : '';
    if (records.length) gsap.from('#slRecords li', { x: 80, opacity: 0, stagger: 0.1, duration: 0.4, delay: 1 });
    ctx.showJoke('#slSumJoke', bestEver ? [voicedTpl('¡Nuevo récord! {team}, {t} segundos.', { team: bestEver.team, t: fmtClock(bestEver.t, 2).replace(',', ' coma ') }), joke] : [joke]); // los premios ya se ven en las tarjetas
    if (anyDone) window.confetti?.({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
    await wait(16000);
  } finally {
    setSkip(null);
    clearInterval(timer);
    clearInterval(live);
    cancelAnimationFrame(raf);
    ro.disconnect();
    teams.forEach((T) => T.rd.forEach(stopFart));
    unsub?.();
    clock.stop();
    const L = latStats();
    if (L) console.log(`[renos] latencia móvil→pantalla: mediana ${Math.round(L.med)} ms, p90 ${Math.round(L.p90)} ms (${L.n} pulsaciones)`);
  }
}
