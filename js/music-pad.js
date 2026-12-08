// Mando de la ronda de música: el móvil es el instrumento. Muestra la partitura propia (notas que caen),
// suena al tocar y manda cada toque con la hora común (ms desde startAt) a rooms/R/music/turnId/pid.
import { TEAMS, esc } from './common.js';
import { songFor, buildChart, instById, createClock, calibrate, judgeTap, beatAt, beatMs, songEndMs, WIN, verdict } from './music-core.js';
import { tapLabel } from './jokes-music.js';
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
    case 'music-howto':
      audio ??= createMusicAudio(); // empieza a descargar las muestras ya (sin sonar: el audio se activa al tocar)
      return msg('🎓', 'Mira la pantalla', 'El presentador os explica cómo se toca esto. Despacito, que hay niveles.');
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

// Antes de empezar: una sola consigna y un carril de práctica (bolas cada 1,2 s que caen al aro). Tocar suena
// y da "¡Perfecto! / Bien…" sin puntuar; de paso desbloquea el audio en iOS. Los patrones de estrofa/estribillo
// ya se ven en las bolas durante la canción, así que no se explican aquí.
function readyPad(state, pid, inst, key, net) {
  clock ??= createClock(net);
  audio ??= createMusicAudio(); // por si entró tarde y no pasó por la explicación
  header(inst, 'Tu instrumento');
  $('#mpStatus').innerHTML = '<span class="mp-big">Toca cuando la bola entre en el aro 🎯</span><small>Practica aquí, no puntúa · 🔊 sube el volumen</small>';
  const judgeEl = $('#mpJudge');
  judgeEl.textContent = '';
  $('#mpOver').className = 'mp-over';
  const zone = $('#mpZone');
  const cv = $('#mpCanvas');
  zone.textContent = `${inst.emoji} ¡TOCA AQUÍ!`;
  const STEP = 1200;
  const t0 = performance.now() + 1500;
  const demo = () => { const t = performance.now(); const k = Math.max(0, Math.floor((t - t0) / STEP)); return { t, chart: [-1, 0, 1, 2, 3].map((d) => ({ t: t0 + (k + d) * STEP })).filter((n) => n.t >= t0) }; };
  const taps = [];
  let burst = null;
  let raf = 0;
  const onTap = (e) => {
    e.preventDefault();
    getAudio().hit(inst.id);
    pulse(zone);
    const { t, chart } = demo();
    taps.push(t);
    if (taps.length > 8) taps.shift();
    const j = judgeTap(chart, t);
    burst = { at: t, grade: j.grade };
    judgeEl.textContent = tapLabel(j.grade);
    judgeEl.className = `mp-judge ${j.grade}`;
    window.gsap.fromTo(judgeEl, { scale: 1.5, opacity: 1 }, { scale: 1, opacity: 0.9, duration: 0.3, ease: 'back.out(2)' });
  };
  const unlock = () => getAudio(); // iOS desbloquea el audio en touchend/click
  const frame = () => { const { t, chart } = demo(); drawLane(cv, chart, t, taps, burst); raf = requestAnimationFrame(frame); };
  frame();
  zone.addEventListener('pointerdown', onTap);
  zone.addEventListener('touchend', unlock);
  return { key, stop() { cancelAnimationFrame(raf); zone.removeEventListener('pointerdown', onTap); zone.removeEventListener('touchend', unlock); } };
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
  let burst = null;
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
    if (calib !== null && t > warmEnd + 200) {
      const j = judgeTap(chart, t - calib);
      const txt = j.note?.all && j.grade !== 'x' ? '¡TODOS! 🌟' : tapLabel(j.grade);
      burst = { at: performance.now(), grade: j.grade };
      judgeEl.textContent = txt;
      judgeEl.className = `mp-judge ${j.grade}`;
      window.gsap.fromTo(judgeEl, { scale: 1.5, opacity: 1, rotation: j.grade === 'x' ? -6 : 0 }, { scale: 1, opacity: 0.9, rotation: 0, duration: 0.3, ease: 'back.out(2)' });
    } else burst = { at: performance.now(), grade: 'w' };
  };
  const unlock = () => getAudio();
  zone.addEventListener('pointerdown', onTap);
  zone.addEventListener('touchend', unlock);

  let lastStatus = '';
  const status = (txt) => { if (txt !== lastStatus) { lastStatus = txt; $('#mpStatus').innerHTML = txt; } };
  const overEl = $('#mpOver');
  let lastOver = '';
  const over = (html) => {
    if (html === lastOver) return;
    lastOver = html;
    overEl.innerHTML = html;
    overEl.className = html ? 'mp-over on' : 'mp-over';
    const big = overEl.querySelector('big');
    if (big) window.gsap.fromTo(big, { scale: 1.6 }, { scale: 1, duration: 0.25 });
  };
  const frame = () => {
    const t = clock.now() - startAt;
    const b = t / beatMs(song) - song.warm - song.countIn;
    if (calib === null && t > warmEnd + 350) calib = calibrate(chart, taps);
    if (b < -song.warm) { status('🎯 Toca cuando la bola esté en el aro'); over(`<b>¡PREPARADOS!</b><big>${Math.ceil(-song.warm - b)}</big>`); }
    else if (b < 0) { status('🔥 Calentamiento: ¡todos en cada golpe!'); over(`<b>🔥 CALENTAMIENTO</b><small>no puntúa</small><big>${Math.ceil(-b)}</big><small>golpes para empezar</small>`); }
    else if (b < song.end) { status(b < song.bStart ? `🎵 Estrofa: ${esc(inst.descA)}` : `🚀 Estribillo: ${esc(inst.descB)}`); over(b < 1.2 ? '<b class="go">¡AHORA SÍ!</b>' : ''); }
    else { status('🎉 ¡Fin! Mira la pantalla'); over(''); }
    drawLane(cv, chart, t, taps, burst);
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

const GRADE_COLOR = { p: '#ffc93c', g: '#4ee38a', o: '#9ad1ff', x: '#ff5964', w: '#fff4dc' };

// Carril vertical: las bolas caen hasta el aro dorado; el aro se ilumina cuando la bola está dentro
// y estalla con el color de la valoración al tocar.
function drawLane(cv, chart, t, taps, burst) {
  const dpr = window.devicePixelRatio || 1;
  const r = cv.getBoundingClientRect();
  if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  const g = cv.getContext('2d');
  const W = cv.width; const H = cv.height;
  const AHEAD = 2200;
  const hy = H * 0.8;
  const py = hy / AHEAD;
  const Y = (ms) => hy - (ms - t) * py;
  const cx = W / 2;
  g.clearRect(0, 0, W, H);
  const team = getComputedStyle(document.body).getPropertyValue('--team').trim() || '#ffc93c';
  const R = Math.min(W * 0.11, 30 * dpr);
  const RR = R * 1.35;
  // guía y aro
  g.fillStyle = 'rgba(255,244,220,.08)';
  g.fillRect(cx - RR, 0, RR * 2, H);
  let near = Infinity;
  for (const n of chart) if (Math.abs(n.t - t) < Math.abs(near)) near = n.t - t;
  const glow = Math.max(0, 1 - Math.abs(near) / (WIN.good * 1.6));
  g.beginPath(); g.arc(cx, hy, RR, 0, Math.PI * 2);
  g.fillStyle = `rgba(255,201,60,${0.1 + 0.55 * glow})`; g.fill();
  g.lineWidth = (5 + 5 * glow) * dpr; g.strokeStyle = '#ffc93c'; g.stroke();
  for (const nt of chart) {
    const y = Y(nt.t);
    if (y < -R * 2 || y > H + R * 2) continue;
    g.globalAlpha = nt.t < t - 120 ? 0.22 : 1;
    if (nt.all) {
      g.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5; const rr = k % 2 ? R * 0.7 : R * 1.6; g.lineTo(cx + rr * Math.cos(a), y + rr * Math.sin(a)); }
      g.closePath();
      g.fillStyle = '#ffc93c';
    } else {
      g.beginPath();
      g.arc(cx, y, nt.warm ? R * 0.7 : R, 0, Math.PI * 2);
      g.fillStyle = nt.warm ? '#fff4dc' : team;
    }
    g.fill();
    g.lineWidth = 4 * dpr;
    g.strokeStyle = '#140c0c';
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,.6)';
  for (const tp of taps) { const y = Y(tp); if (y > 0 && y < H) g.fillRect(cx - RR * 1.6, y - 2 * dpr, RR * 3.2, 4 * dpr); }
  if (burst) {
    const age = (performance.now() - burst.at) / 350;
    if (age < 1) {
      g.beginPath(); g.arc(cx, hy, RR * (1 + age * 1.8), 0, Math.PI * 2);
      g.lineWidth = 8 * dpr * (1 - age); g.strokeStyle = GRADE_COLOR[burst.grade] || '#fff'; g.stroke();
    }
  }
}
