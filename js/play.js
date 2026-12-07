// Mando en el móvil. Mide el tiempo de respuesta localmente (performance.now) para que la latencia de red no influya.
import { createNet } from './net.js';
import { TEAMS, OPTIONS, fmtMs, esc } from './common.js';
import { personalLine } from './jokes.js';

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
