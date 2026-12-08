// Mando de la ronda de música: el móvil es el instrumento. Muestra la partitura propia (notas que caen),
// suena al tocar y manda cada toque con la hora común (ms desde startAt) a rooms/R/music/turnId/pid.
import { TEAMS, esc } from './common.js';
import { songFor, buildChart, instById, createClock, calibrate, beatAt, beatMs, songEndMs, WIN, verdict } from './music-core.js';
import { createMusicAudio } from './music-audio.js';

const $ = (s) => document.querySelector(s);
let audio = null;
let clock = null;
let session = null; // { key, stop() }

const getAudio = () => { audio ??= createMusicAudio(); audio.resume(); return audio; };

export function stopMusicPad() {
  session?.stop();
  session = null;
}

export function renderMusicPhase({ state, pid, me, net, base, msg, view }) {
  const t = TEAMS[state.team] || TEAMS[0];
  const mine = state.team === me.team;
  const inst = instById(state.parts?.[pid]);
  const key = `${state.phase}|${state.turnId || ''}`;
  if (state.phase !== 'music-ready' && state.phase !== 'music-play') stopMusicPad();
  switch (state.phase) {
    case 'music-team':
      return msg(t.emoji, `Turno de ${t.name}`, mine ? '¡Os toca tocar! Preparad los dedos 🎶' : 'Os toca escuchar… y juzgar 😈');
    case 'music-ready':
      if (!mine || !state.parts?.[pid]) return msg('🎧', `La orquesta de ${t.name}`, 'Silencio en la sala… y a juzgar sin piedad 😈');
      if (session?.key === key) return view('vMusic');
      stopMusicPad();
      session = readyPad(state, pid, inst, key, net);
      return view('vMusic');
    case 'music-play':
      if (!mine || !state.parts?.[pid]) return msg('🙉', `Toca ${t.name}`, 'Mira la pantalla. Se permite taparse los oídos.');
      if (session?.key === key) return view('vMusic');
      stopMusicPad();
      session = playPad(state, pid, inst, key, net, base);
      return view('vMusic');
    case 'music-replay':
      return msg('🔁', 'Así habéis sonado', `${esc(state.joke || '')}<br><small>Escuchad la grabación de ${esc(t.name)}</small>`);
    case 'music-summary': {
      const stats = Object.values(state.stats || {});
      const awards = Object.values(state.awards || {});
      const s = stats.find((x) => x.pid === pid);
      const my = awards.find((a) => a.pid === pid);
      const rows = [...stats].sort((a, b) => b.acc - a.acc).map((x) => {
        const aw = awards.find((a) => a.pid === x.pid);
        return `<span class="sum-row ${x.pid === pid ? 'me' : ''}" style="--c:${t.color}">${instById(x.inst).emoji} <b>${esc(x.name)}</b> · ${Math.round(x.acc * 100)}% ${verdict(x.acc)}${aw ? ` · ${aw.icon} ${esc(aw.title)}` : ''}</span>`;
      }).join('');
      const jokes = [...awards.map((a) => a.line), state.joke].filter(Boolean).map((j) => `<span class="pjoke">🎙️ ${esc(j)}</span>`).join('');
      const head = s ? `${instById(s.inst).emoji} ${esc(instById(s.inst).name)}: <b>${Math.round(s.acc * 100)}%</b> · ⭐ ${s.perfect} · ❌ ${s.miss} · 🥁 ${s.taps}/${s.notes}<br>` : '';
      return msg(my ? my.icon : t.emoji, my ? my.title : `${t.name}: ${state.total} puntos`,
        `${head}${my ? `${esc(t.name)}: ${state.total} puntos<br>` : ''}🌟 ¡TODOS!: ${state.tuttiOk}/${state.tuttiN}<span class="sum-list">${rows}</span>${jokes}`);
    }
    default:
      return null;
  }
}

function header(inst, sub) {
  $('#mpInst').innerHTML = `<span class="mp-emoji">${inst.emoji}</span><span><b>${esc(inst.name)}</b><small>${sub}</small></span>`;
}

// Antes de empezar: explica su parte y deja probar el sonido (de paso desbloquea el audio en iOS).
function readyPad(state, pid, inst, key, net) {
  clock ??= createClock(net);
  header(inst, 'Tu instrumento');
  $('#mpStatus').innerHTML = `<ol class="mp-steps">
    <li>🔥 <b>Calentamiento</b>: todos en cada golpe</li>
    <li>🎵 <b>Estrofa</b>: ${esc(inst.descA)}</li>
    <li>🚀 <b>Estribillo</b>: ${esc(inst.descB)}</li>
    <li>🌟 <b>¡TODOS!</b>: un golpe todos a la vez</li></ol>
    <small>🔊 Sube el volumen (y quita el modo silencio). Toca abajo para probar.</small>`;
  $('#mpJudge').textContent = '';
  const zone = $('#mpZone');
  const cv = $('#mpCanvas');
  cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
  zone.textContent = `${inst.emoji} ¡TOCA AQUÍ!`;
  const onTap = (e) => { e.preventDefault(); getAudio().hit(inst.id); pulse(zone); };
  const unlock = () => getAudio(); // iOS desbloquea el audio en touchend/click
  zone.addEventListener('pointerdown', onTap);
  zone.addEventListener('touchend', unlock);
  return { key, stop() { zone.removeEventListener('pointerdown', onTap); zone.removeEventListener('touchend', unlock); } };
}

function pulse(el) { window.gsap.fromTo(el, { scale: 0.94 }, { scale: 1, duration: 0.18, ease: 'power2.out' }); }

// Actuación: notas que caen hasta la línea; cada toque suena y se envía. Tras el calentamiento, el propio
// móvil calibra su desfase y da "¡Perfecto! / Bien / Cerca" (la puntuación oficial la hace la pantalla).
function playPad(state, pid, inst, key, net, base) {
  clock ??= createClock(net);
  const song = songFor(state.fast);
  const chart = buildChart(song, inst.id);
  const startAt = state.startAt;
  const path = `${base}/music/${state.turnId}/${pid}`;
  const taps = [];
  let n = 0;
  let calib = null;
  let raf = 0;
  const warmEnd = chart.filter((x) => x.warm).pop()?.t ?? 0;
  const end = songEndMs(song) + 800;
  const zone = $('#mpZone');
  const cv = $('#mpCanvas');
  const judgeEl = $('#mpJudge');
  header(inst, '¡A tocar!');
  zone.textContent = `${inst.emoji}`;
  judgeEl.textContent = '';
  getAudio();

  const onTap = (e) => {
    e.preventDefault();
    const t = Math.round(clock.now() - startAt);
    getAudio().hit(inst.id);
    pulse(zone);
    if (t < beatAt(song, -song.warm) - 600 || t > end) return;
    taps.push(t);
    net.set(`${path}/k${String(n++).padStart(4, '0')}`, t);
    if (calib !== null) {
      const adj = t - calib;
      const near = chart.filter((x) => !x.warm).reduce((b, x) => (Math.abs(x.t - adj) < Math.abs(b - adj) ? x.t : b), Infinity);
      const e2 = Math.abs(near - adj);
      const [txt, cls] = e2 <= WIN.perfect ? ['¡PERFECTO!', 'p'] : e2 <= WIN.good ? ['¡BIEN!', 'g'] : e2 <= WIN.ok ? ['CERCA', 'o'] : ['✖ FUERA', 'x'];
      judgeEl.textContent = txt;
      judgeEl.className = `mp-judge ${cls}`;
      window.gsap.fromTo(judgeEl, { scale: 1.4, opacity: 1 }, { scale: 1, opacity: 0.85, duration: 0.25 });
    }
  };
  const unlock = () => getAudio();
  zone.addEventListener('pointerdown', onTap);
  zone.addEventListener('touchend', unlock);

  let lastStatus = '';
  const status = (txt) => { if (txt !== lastStatus) { lastStatus = txt; $('#mpStatus').innerHTML = txt; } };
  const frame = () => {
    const t = clock.now() - startAt;
    const b = t / beatMs(song) - song.warm - song.countIn;
    if (calib === null && t > warmEnd + 350) calib = calibrate(chart, taps);
    if (b < -song.warm) status(`<b class="mp-big">${Math.ceil(-song.warm - b)}</b>¡Preparados!`);
    else if (b < 0) status(`<b class="mp-big">${Math.floor(b + song.warm) + 1}/${song.warm}</b>🔥 Calentamiento: ¡todos en cada golpe!`);
    else if (b < song.end) status(b < song.bStart ? `🎵 Estrofa: ${esc(inst.descA)}` : `🚀 Estribillo: ${esc(inst.descB)}`);
    else status('🎉 ¡Fin! Mira la pantalla');
    drawLane(cv, chart, t, taps, inst);
    if (t < end + 2000) raf = requestAnimationFrame(frame);
  };
  frame();
  // ganchos para tests (Playwright): partitura y hora común
  window.__lcMusic = { chart, startAt, now: () => clock.now(), tap: () => onTap({ preventDefault() {} }) };
  return {
    key,
    stop() { cancelAnimationFrame(raf); zone.removeEventListener('pointerdown', onTap); zone.removeEventListener('touchend', unlock); delete window.__lcMusic; },
  };
}

function drawLane(cv, chart, t, taps, inst) {
  const dpr = window.devicePixelRatio || 1;
  const r = cv.getBoundingClientRect();
  if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  const g = cv.getContext('2d');
  const W = cv.width; const H = cv.height;
  const AHEAD = 2200;
  const hy = H * 0.84;
  const py = hy / AHEAD;
  const Y = (ms) => hy - (ms - t) * py;
  g.clearRect(0, 0, W, H);
  const team = getComputedStyle(document.body).getPropertyValue('--team').trim() || '#ffc93c';
  const R = Math.min(W * 0.11, 30 * dpr);
  for (const nt of chart) {
    const y = Y(nt.t);
    if (y < -R || y > H + R) continue;
    g.globalAlpha = nt.t < t - 120 ? 0.25 : 1;
    g.beginPath();
    g.arc(W / 2, y, nt.all ? R * 1.25 : nt.warm ? R * 0.7 : R, 0, Math.PI * 2);
    g.fillStyle = nt.all ? '#ffc93c' : nt.warm ? '#fff4dc' : team;
    g.fill();
    g.lineWidth = 4 * dpr;
    g.strokeStyle = '#140c0c';
    g.stroke();
    if (nt.all) { g.fillStyle = '#140c0c'; g.font = `${R}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🌟', W / 2, y); }
  }
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,.7)';
  for (const tp of taps) { const y = Y(tp); if (y > 0 && y < H) g.fillRect(W * 0.2, y - 2 * dpr, W * 0.6, 4 * dpr); }
  g.fillStyle = '#ffc93c';
  g.fillRect(0, hy - 4 * dpr, W, 8 * dpr);
}
