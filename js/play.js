// Mando en el móvil. Mide el tiempo de respuesta localmente (performance.now) para que la latencia de red no influya.
import { createNet } from './net.js';
import { TEAMS, OPTIONS, fmtMs, esc } from './common.js';
import { personalLine } from './jokes.js';
import { COLORS, WIDTHS, fitCanvas, drawStrokes, watchSketch } from './sketch.js';
import { contentKeys, checkGuess, maskHtml, key, LOCK_MS, FAIL_PENALTY, WORDS_PER_PHRASE } from './draw-words.js';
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
  $('#dpPrompt').innerHTML = `<small>Dibuja</small>${esc(prompt)}`;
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

// Pistas tal como llegan de Firebase (arrays u objetos) → [[palabra, letra], …]
const hintsOf = (st) => Object.values(st.hints || {}).map((h) => [Number(h[0]), Number(h[1])]);

function renderWatch(rival) {
  view('vWatch');
  $('#vWatch').classList.toggle('rival', rival);
  $('#wTitle').textContent = rival ? '🤫 Ni una palabra' : '✍️ ¡Escribe qué es!';
  $('#wSub').innerHTML = rival
    ? `${esc(state.drawerName)} tiene que dibujar <b>${esc(state.prompt)}</b>`
    : `Dibuja <b>${esc(state.drawerName)}</b> · ${WORDS_PER_PHRASE} palabras, sin tildes ni artículos`;
  if (!rival) renderGuess();
  if (watcher?.turnId === state.turnId) return;
  stopDraw();
  watcher = watchSketch(net, `${base}/draw/${state.turnId}/s`, $('#wCanvas'));
  watcher.turnId = state.turnId;
}

// ---------- adivinar (compañeros del dibujante) ----------
// La comprobación se hace aquí (reloj local, como en las preguntas); la pantalla solo suma.
let guess = null;

function renderGuess() {
  if (guess?.turnId !== state.turnId) {
    const keys = contentKeys(state.prompt);
    guess = { turnId: state.turnId, keys, found: keys.map(() => false), fails: 0, ms: null, t0: performance.now(), lock: 0 };
    $('#wIn').value = '';
    $('#wIn').readOnly = false;
    $('#wFb').textContent = '';
    $('#wFb').className = 'guess-fb';
    $('#wForm').onsubmit = (e) => { e.preventDefault(); submitGuess(); };
  }
  $('#wMask').innerHTML = maskHtml(state.prompt, { hints: hintsOf(state), found: guess.found });
  $('#wForm').hidden = guess.ms != null;
}

function feedback(text, cls) {
  $('#wFb').textContent = text;
  $('#wFb').className = `guess-fb ${cls}`;
  gsap.fromTo('#wFb', { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
}

function submitGuess() {
  if (!guess || state?.phase !== 'draw' || guess.turnId !== state.turnId || guess.ms != null) return;
  const now = performance.now();
  if (now < guess.lock) return;
  const txt = $('#wIn').value;
  if (!key(txt)) return;
  const got = checkGuess(txt, guess.keys, guess.found);
  $('#wIn').value = '';
  if (got.length) {
    got.forEach((j) => { guess.found[j] = true; });
    if (guess.found.every(Boolean)) {
      guess.ms = Math.round(now - guess.t0);
      feedback(`🎉 ¡Acertado en ${fmtMs(guess.ms)}!`, 'ok');
      buzz([40, 40, 40]);
    } else {
      const left = guess.found.filter((f) => !f).length;
      feedback(`✅ ¡Bien! Te falta${left > 1 ? 'n' : ''} ${left}`, 'ok');
      buzz(40);
    }
  } else {
    guess.fails++;
    guess.lock = now + LOCK_MS;
    feedback(`❌ Nada de nada (−${FAIL_PENALTY}). Bloqueado ${LOCK_MS / 1000} s`, 'ko');
    buzz(300);
    $('#wIn').readOnly = true; // readOnly y no disabled: así no se cierra el teclado
    $('#vWatch').classList.add('locked');
    setTimeout(() => { $('#wIn').readOnly = false; $('#vWatch').classList.remove('locked'); }, LOCK_MS);
  }
  net.set(`${base}/guess/${guess.turnId}/${pid}`, { found: guess.found, fails: guess.fails, ...(guess.ms != null ? { ms: guess.ms } : {}) });
  renderGuess();
  if (guess.ms == null) $('#wIn').focus();
}

function renderDrawPhase(team) {
  const isDrawer = state.drawer === pid;
  const mine = state.team === me.team;
  const t = TEAMS[state.team] || team;
  switch (state.phase) {
    case 'draw-ready':
      if (isDrawer) return msg('✏️', '¡Te toca dibujar!', `Dibuja <b>${esc(state.prompt)}</b><br><small>Sin letras ni números. Tus compañeros lo escriben en el móvil.</small>`);
      if (mine) return msg('✍️', '¡Prepárate!', `Dibuja <b>${esc(state.drawerName)}</b>.<br>Escribe la frase en cuanto la pilles: cada fallo resta.<span class="mask small">${maskHtml(state.prompt)}</span>`);
      return msg('🤫', `Dibuja ${state.drawerName} (${t.name})`, `Tiene que dibujar <b>${esc(state.prompt)}</b><br>Ni una palabra.`);
    case 'draw':
      return isDrawer ? renderPad() : renderWatch(!mine);
    case 'draw-result': {
      const rows = Object.values(state.rows || {});
      const r = rows.find((x) => x.id === pid);
      const okN = rows.filter((x) => x.ok).length;
      const list = `<span class="sum-list">${rows.map((x) => `<span class="sum-row ${x.ok ? '' : 'culprit'}" style="--c:${t.color}"><b>${esc(x.n)}</b> · ${x.ok ? `✅ ${fmtMs(x.ms)}` : `${x.words}/${WORDS_PER_PHRASE}`}${x.fails ? ` · ❌×${x.fails}` : ''} · <b>${x.pts >= 0 ? '+' : ''}${x.pts}</b></span>`).join('')}</span>`;
      const jokes = Object.values(state.jokes || {}).map(jokeHtml).join('');
      const was = `Era: <b>${esc(state.prompt)}</b>`;
      if (r) return msg(r.ok ? '✅' : '❌', r.ok ? `¡Acertado! ${r.pts >= 0 ? '+' : ''}${r.pts}` : `¡Nooo! ${r.pts}`, `${was}${list}${jokes}`);
      if (isDrawer) return msg(okN ? '🎨' : '🙈', okN ? `Te han entendido ${okN} · +${state.bonus}` : 'Nadie te ha entendido', `${was}${list}${jokes}`);
      return msg(t.emoji, `${t.name}: ${state.total >= 0 ? '+' : ''}${state.total}`, `${was}${list}${jokes}`);
    }
    case 'draw-rank': {
      const ranking = Object.values(state.ranking || {});
      const pos = ranking.findIndex((x) => x.id === pid) + 1;
      const r = ranking[pos - 1];
      const half = ranking.length >= 6 ? 3 : Math.ceil(ranking.length / 2);
      const paquete = pos > half && pos > ranking.length - 3;
      const rows = ranking.map((x, k) => `<span class="sum-row ${x.id === pid ? 'me' : ''}" style="--c:${TEAMS[x.t]?.color || '#999'}"><b>${k + 1}º ${esc(x.n)}</b> · ${x.ok} ✅ · ${x.fails} ❌ · <b>${x.pts}</b></span>`).join('');
      const jokes = Object.values(state.jokes || {}).map(jokeHtml).join('');
      if (!r) return msg('✏️', 'Clasificación del dibujo', `<span class="sum-list">${rows}</span>${jokes}`);
      return msg(pos === 1 ? '🏆' : paquete ? '📦' : '✏️', pos === 1 ? '¡El mejor dibujando!' : paquete ? `${pos}º… ¡paquete!` : `Has quedado ${pos}º`, `<span class="sum-list">${rows}</span>${jokes}`);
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
