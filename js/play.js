// Mando en el móvil. Mide el tiempo de respuesta localmente (performance.now) para que la latencia de red no influya.
import { createNet } from './net.js';
import { TEAMS, OPTIONS, fmtMs, esc } from './common.js';
import { personalLine } from './jokes.js';
import { COLORS, WIDTHS, fitCanvas, drawStrokes, watchSketch } from './sketch.js';
import { renderMusicPhase, stopMusicPad } from './music-pad.js';
import { renderSleighPhase, stopSleighPad } from './sleigh-pad.js';

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const P = new URLSearchParams(location.search);
let net;
let room = (P.get('room') || '').toUpperCase();
let base, pid;
let state = null;
let me = null;
let shownKey = '';
let shownAt = 0;
const answered = {};

function view(id) {
  document.querySelectorAll('.pv').forEach((v) => v.classList.toggle('active', v.id === id));
}

function msg(emoji, text, sub = '') {
  const key = `${emoji}|${text}|${sub}`;
  view('vMsg');
  if ($('#vMsg').dataset.key === key) return;
  $('#vMsg').dataset.key = key;
  $('#msgEmoji').textContent = emoji;
  $('#msgText').textContent = text;
  $('#msgSub').innerHTML = sub;
  gsap.fromTo('#msgEmoji', { scale: 0, rotation: -30 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2.5)' });
  gsap.fromTo('#msgText, #msgSub', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.08 });
}

const buzz = (p) => navigator.vibrate?.(p);

async function keepAwake() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* sin soporte */ }
}

// ---------- entrada ----------
function askRoom() {
  view('vRoom');
  $('#roomBtn').onclick = () => {
    const r = $('#roomIn').value.trim().toUpperCase();
    if (r.length !== 4) return;
    const u = new URL(location.href);
    u.searchParams.set('room', r);
    history.replaceState(null, '', u);
    room = r;
    start();
  };
}

function renderJoin() {
  view('vJoin');
  const n = state?.teams || 2;
  const box = $('#teamBtns');
  if (box.dataset.n === String(n)) return;
  box.dataset.n = n;
  if (me?.name) $('#nameIn').value = me.name;
  box.innerHTML = TEAMS.slice(0, n).map((t, i) =>
    `<button class="team-btn" data-t="${i}" style="--c:${t.color}"><span>${t.emoji}</span>${esc(t.name)}</button>`).join('');
  box.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      const name = $('#nameIn').value.trim();
      if (!name) { $('#nameIn').focus(); gsap.fromTo('#nameIn', { x: -12 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, 0.3)' }); return; }
      keepAwake();
      net.set(`${base}/players/${pid}`, { name, team: Number(b.dataset.t), joinedAt: Date.now() });
      buzz(40);
    };
  });
}

// ---------- partida ----------
function renderAnswer() {
  const key = `answer-${state.i}`;
  if (answered[state.i]) {
    const a = answered[state.i];
    return msg(OPTIONS[a.c].shape, '¡Enviado!', `<b class="ms">${fmtMs(a.ms)}</b>`);
  }
  if (shownKey === key) return view('vAnswer');
  shownKey = key;
  const grid = $('#padGrid');
  grid.innerHTML = (state.options || []).map((o, k) =>
    `<button class="pad-btn" data-k="${k}" style="--c:${OPTIONS[k].color}"><span class="shape">${OPTIONS[k].shape}</span><span class="txt">${esc(o)}</span></button>`).join('');
  view('vAnswer');
  // Reloj desde que se pintan los botones; si el navegador no llega a pintar (pestaña en segundo plano), vale el render.
  const renderedAt = performance.now();
  shownAt = renderedAt;
  requestAnimationFrame(() => requestAnimationFrame(() => { if (shownAt === renderedAt) shownAt = performance.now(); }));
  grid.querySelectorAll('.pad-btn').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (answered[state.i] || state.phase !== 'answer') return;
      const ms = Math.max(0, Math.round(performance.now() - shownAt));
      const c = Number(b.dataset.k);
      answered[state.i] = { c, ms };
      net.set(`${base}/answers/${state.i}/${pid}`, { c, ms });
      buzz(30);
      render();
    });
  });
}

// ---------- ronda de dibujo ----------
let pad = null;
let watcher = null;

function stopDraw() {
  watcher?.stop(); watcher = null;
  pad?.destroy(); pad = null;
}

function renderPad() {
  view('vDraw');
  if (pad?.turnId === state.turnId) return;
  stopDraw();
  pad = createPad(state.turnId, state.prompt);
}

function createPad(turnId, prompt) {
  const canvas = $('#dpCanvas');
  const path = `${base}/draw/${turnId}/s`;
  let strokes = {};
  let n = 0;
  let color = COLORS[0];
  let width = WIDTHS[0];
  let curKey = null;
  let timer = null;
  $('#dpPrompt').innerHTML = `<small>Dibuja a</small>${esc(prompt)}`;
  const paint = () => { fitCanvas(canvas); drawStrokes(canvas, strokes); };
  const tools = $('#dpTools');
  tools.innerHTML = COLORS.map((c, i) => `<button class="dp-color ${i ? '' : 'on'}" data-c="${c}" style="--c:${c}"></button>`).join('')
    + WIDTHS.map((w, i) => `<button class="dp-tool ${i ? '' : 'on'}" data-w="${w}">${i ? '🖌️' : '✏️'}</button>`).join('')
    + '<button class="dp-tool" data-a="undo">↩️</button><button class="dp-tool" data-a="clear">🗑️</button>';
  tools.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.c) { color = b.dataset.c; tools.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); }
    if (b.dataset.w) { width = Number(b.dataset.w); tools.querySelectorAll('[data-w]').forEach((x) => x.classList.toggle('on', x === b)); }
    if (b.dataset.a === 'undo') {
      const k = Object.keys(strokes).sort().pop();
      if (k) { delete strokes[k]; net.remove(`${path}/${k}`); paint(); }
    }
    if (b.dataset.a === 'clear' && Object.keys(strokes).length) { strokes = {}; net.remove(path); paint(); }
  };
  const pt = (e) => {
    const r = canvas.getBoundingClientRect();
    const clamp = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1000);
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  const send = () => { timer = null; if (curKey && strokes[curKey]) net.set(`${path}/${curKey}`, strokes[curKey]); };
  const down = (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    curKey = `k${String(n++).padStart(4, '0')}`;
    strokes[curKey] = { c: color, w: width, p: pt(e) };
    paint();
    send();
  };
  const move = (e) => {
    if (!curKey) return;
    e.preventDefault();
    const p = strokes[curKey].p;
    const [x, y] = pt(e);
    if (Math.abs(p[p.length - 2] - x) + Math.abs(p[p.length - 1] - y) < 4) return;
    p.push(x, y);
    paint();
    if (!timer) timer = setTimeout(send, 70); // envío en directo, ~14 veces por segundo
  };
  const up = () => { if (!curKey) return; clearTimeout(timer); send(); curKey = null; };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  $('#dpOk').onclick = () => { net.set(`${base}/drawCtl/${turnId}`, { r: 'ok' }); buzz([40, 40, 40]); };
  $('#dpPass').onclick = () => { if (confirm('¿Seguro que te rindes?')) net.set(`${base}/drawCtl/${turnId}`, { r: 'pass' }); };
  paint();
  window.addEventListener('resize', paint);
  return {
    turnId,
    destroy() {
      clearTimeout(timer);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      window.removeEventListener('resize', paint);
    },
  };
}

function renderWatch(rival) {
  view('vWatch');
  $('#wTitle').textContent = rival ? '🤫 Ni una palabra' : '¡Adivina! ¡Gritad!';
  $('#wSub').innerHTML = rival
    ? `${esc(state.drawerName)} tiene que dibujar a <b>${esc(state.prompt)}</b>`
    : `Dibuja <b>${esc(state.drawerName)}</b>`;
  if (watcher?.turnId === state.turnId) return;
  stopDraw();
  watcher = watchSketch(net, `${base}/draw/${state.turnId}/s`, $('#wCanvas'));
  watcher.turnId = state.turnId;
}

function renderDrawPhase(team) {
  const isDrawer = state.drawer === pid;
  const mine = state.team === me.team;
  const t = TEAMS[state.team] || team;
  switch (state.phase) {
    case 'draw-team':
      return msg(t.emoji, `Turno de ${t.name}`, mine ? '¡Os toca dibujar y adivinar!' : 'Os toca mirar… y sufrir 😈');
    case 'draw-ready':
      if (isDrawer) return msg('✏️', '¡Te toca dibujar!', `Dibuja a <b>${esc(state.prompt)}</b><br><small>Sin letras ni números. Empiezas en nada…</small>`);
      if (mine) return msg('👀', '¡Prepárate!', `Dibuja <b>${esc(state.drawerName)}</b>.<br>Gritad todo lo que se os ocurra.`);
      return msg('🤫', `Dibuja ${state.drawerName}`, `Tiene que dibujar a <b>${esc(state.prompt)}</b><br>Ni una palabra.`);
    case 'draw':
      return isDrawer ? renderPad() : renderWatch(!mine);
    case 'draw-result': {
      const title = state.ok ? `¡Acertado! +${state.pts}` : state.r === 'pass' ? 'Se ha rendido' : '¡Tiempo!';
      return msg(state.ok ? '✅' : '❌', title, `Era: <b>${esc(state.prompt)}</b>${state.ok ? `<br>${fmtMs(state.ms)}` : ''}${jokeHtml(state.joke)}`);
    }
    case 'draw-summary': {
      const items = Object.values(state.items || {});
      const rows = items.map((it, k) => `<span class="sum-row ${k === state.culprit ? 'culprit' : ''}" style="--c:${t.color}"><b>${k === state.culprit ? '🚨 ' : ''}${esc(it.drawerName)}</b> · ${esc(it.prompt)}<br>${it.ok ? `✅ ${fmtMs(it.ms)}` : it.r === 'pass' ? '🏳️ Se rindió' : '⏰ Tiempo'} · <b>+${it.pts}</b></span>`).join('');
      const jokes = Object.values(state.jokes || {}).map(jokeHtml).join('');
      const guilty = state.culpritId === pid;
      return msg(guilty ? '🚨' : t.emoji, guilty ? '¡Eres el culpable!' : `${t.name}: ${state.total} puntos`, `${guilty ? `${esc(t.name)}: ${state.total} puntos<br>` : ''}<span class="sum-list">${rows}</span>${jokes}`);
    }
    default:
      return null;
  }
}

const jokeHtml = (j) => (j ? `<span class="pjoke">🎙️ ${esc(j)}</span>` : '');

function teamTable(scores) {
  return `<span class="ttable">${scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s)
    .map(({ s, i }) => `<span class="trow ${i === me.team ? 'me' : ''}" style="--c:${TEAMS[i].color}"><span>${TEAMS[i].emoji} ${esc(TEAMS[i].name)}</span><b>${s}</b></span>`).join('')}</span>`;
}

function renderReveal(isAboutMe) {
  view('vReveal');
  const key = `reveal-${state.i}`;
  if ($('#vReveal').dataset.key === key) return;
  $('#vReveal').dataset.key = key;
  const results = state.results || {};
  const ranking = Object.values(state.ranking || {}).filter((id) => results[id]);
  const r = results[pid];
  const okCount = ranking.filter((id) => results[id].ok).length;
  const rank = ranking.indexOf(pid) + 1;
  const d = state.deltas?.[me.team] ?? 0;
  let emoji = '🐢'; let title = '¡Demasiado lento!';
  if (isAboutMe) { emoji = '😏'; title = '¿Te conocen?'; }
  else if (r?.ok) { emoji = '✅'; title = `+${r.pts}`; }
  else if (r && r.c !== null) { emoji = '❌'; title = '¡Nooo!'; }
  buzz(r?.ok ? [40, 40, 40] : 300);
  $('#rvEmoji').textContent = emoji;
  $('#rvTitle').textContent = title;
  $('#rvSub').innerHTML = `${r?.ms != null ? `<b>${fmtMs(r.ms)}</b> · ` : ''}Tu equipo +${d}`;
  $('#rvLine').textContent = isAboutMe ? 'Esta iba de ti: no puntúas.' : personalLine(r, rank, okCount);
  $('#rvJokes').innerHTML = Object.values(state.jokes || {}).map((j) => `<p>🎙️ ${esc(j)}</p>`).join('');
  $('#rvList').innerHTML = ranking.map((id, n) => {
    const x = results[id];
    const icon = x.ok ? (n === 0 ? '🥇' : n + 1) : x.c !== null ? '❌' : '💤';
    return `<li class="${id === pid ? 'me' : ''}" style="--c:${TEAMS[x.t]?.color || '#999'}"><b>${icon}</b><span>${esc(x.n)}</span><em>${x.ms != null ? fmtMs(x.ms) : '—'}</em><i>${x.ok ? `+${x.pts}` : ''}</i></li>`;
  }).join('') || '<li class="empty">Nadie ha jugado esta pregunta</li>';
  gsap.fromTo('.rv-emoji', { scale: 0, rotation: -30 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2.5)' });
  gsap.fromTo('.rv-jokes p', { opacity: 0, y: 20 }, { opacity: 1, y: 0, stagger: 0.3, delay: 1.2 });
  gsap.fromTo('.rv-list li', { x: 120, opacity: 0 }, { x: 0, opacity: 1, stagger: 0.07, duration: 0.4, delay: 0.3 });
}

function rankText(scores) {
  const mine = scores[me.team];
  const pos = 1 + scores.filter((s) => s > mine).length;
  const tie = scores.filter((s) => s === mine).length > 1;
  return { pos, tie, mine };
}

function render() {
  if (!state) return msg('📡', 'Buscando la sala…', `Sala ${esc(room)}`);
  if (!me || me.team >= state.teams) return renderJoin();

  const team = TEAMS[me.team];
  document.body.style.setProperty('--team', team.color);
  $('#meName').textContent = me.name;
  $('#meTeam').textContent = `${team.emoji} ${team.name}`;
  if (state.phase !== 'draw') stopDraw();
  if (state.phase.startsWith('draw')) return renderDrawPhase(team);
  if (state.phase.startsWith('music')) return renderMusicPhase({ state, pid, me, net, base, msg, view });
  stopMusicPad();
  if (state.phase.startsWith('sleigh')) return renderSleighPhase({ state, pid, me, net, base, msg, view });
  stopSleighPad();
  const excluded = Object.values(state.excluded || {});
  const isAboutMe = excluded.includes(pid);

  switch (state.phase) {
    case 'lobby':
      return msg(team.emoji, '¡Estás dentro!', `Equipo <b>${esc(team.name)}</b><br>Espera a que empiece la gala`);
    case 'intro':
      return msg('🎬', state.title || '¡Empezamos!', esc(state.kicker || ''));
    case 'question':
      return isAboutMe
        ? msg('😏', 'Esta va de ti', 'No puntúas… pero disfruta')
        : msg('👀', '¡Atento!', `Pregunta ${state.i + 1} de ${state.total}`);
    case 'answer':
      return isAboutMe ? msg('😏', 'Esta va de ti', 'Mira cómo sufren') : renderAnswer();
    case 'reveal':
      return renderReveal(isAboutMe);
    case 'scores': {
      const sc = Object.values(state.scores || {});
      const { pos, tie, mine } = rankText(sc);
      const medal = ['🥇', '🥈', '🥉'][pos - 1];
      return msg(medal, tie ? `Empatados ${pos}º` : `Vais ${pos}º`, `${teamTable(sc)}${jokeHtml(state.joke)}`);
    }
    case 'final': {
      const win = Object.values(state.winners || {}).includes(me.team);
      const sc = Object.values(state.scores || {});
      return win
        ? msg('🏆', '¡CAMPEONES!', `${teamTable(sc)}¡A presumir toda la cena!`)
        : msg('🥲', 'Otra vez será', `${teamTable(sc)}${jokeHtml(state.joke) || 'El año que viene, revancha'}`);
    }
    default:
      return msg('📺', 'Mira la pantalla');
  }
}

async function start() {
  net = await createNet();
  base = `rooms/${room}`;
  const k = `lc-pid-${room}`;
  pid = sessionStorage.getItem(k) || Math.random().toString(36).slice(2, 10);
  sessionStorage.setItem(k, pid);
  net.onValue(`${base}/players/${pid}`, (v) => { me = v; render(); });
  net.onValue(`${base}/state`, (v) => { state = v; render(); });
}

if (room) start(); else askRoom();
