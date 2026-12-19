// Mando en el móvil. Mide el tiempo de respuesta localmente (performance.now) para que la latencia de red no influya.
import { createNet } from './net.js?v=20261219b';
import { TEAMS, OPTIONS, fmtMs, esc, norm } from './common.js';
import { personalLine } from './jokes.js?v=20261219c';
import { COLORS, WIDTHS, fitCanvas, drawStrokes, watchSketch } from './sketch.js';
import { contentKeys, classifyGuess, maskHtml, key, LOCK_MS, FAIL_PENALTY, WORDS_PER_PHRASE } from './draw-words.js';
import { renderMusicPhase, stopMusicPad } from './music-pad.js';
import { renderSleighPhase, stopSleighPad } from './sleigh-pad.js';
import { renderBellsPhase, stopBellsPad } from './bells-pad.js?v=20261219d'; // CAMPANAS
import { initPhotoPad, photoButtonHtml } from './photo-pad.js';
import { initReactPad, syncReactBar } from './react-pad.js';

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
let myPhoto = null; // foto propia (data URL) si se la ha hecho

function view(id) {
  document.querySelectorAll('.pv').forEach((v) => v.classList.toggle('active', v.id === id));
  syncReactBar(state && state.phase !== 'lobby' && me ? id : ''); // reacciones: solo en partida y mirando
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

// El navegador suelta el bloqueo en cuanto la página pasa a segundo plano: hay que volver a pedirlo al volver
// (y en cada toque, por si acaso). Si no, el móvil se apaga solo, el sistema congela la página y se cae la conexión.
let wakeLock = null;
async function keepAwake() {
  if (wakeLock && !wakeLock.released) return;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* sin soporte o página oculta */ }
}

// ---------- conexión ----------
const LAST_ROOM = 'lc-room'; // { room, at }: para proponerla si se abre el mando sin sala
const goToRooms = () => {
  const u = new URL('play.html', location.href);
  if (P.get('net') === 'local') u.searchParams.set('net', 'local');
  location.href = u.toString();
};

// Aviso a pantalla completa si no hay conexión real: así nadie toca al vacío creyendo que cuenta.
function watchConnection() {
  let timer = null;
  let since = 0;
  const box = $('#netOff');
  const show = (on) => {
    box.hidden = !on;
    if (on) $('#netOffReload').hidden = Date.now() - since < 12_000;
  };
  net.onConnected((ok) => {
    clearTimeout(timer);
    if (ok) { since = 0; show(false); return; }
    since ||= Date.now();
    timer = setTimeout(() => show(true), 2500); // un parpadeo de red no merece aviso
  });
  setInterval(() => { if (!box.hidden) show(true); }, 2000);
  $('#netOffRetry').onclick = () => net.reconnect();
  $('#netOffReload').onclick = () => location.reload();

  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (me) keepAwake();
    if (hiddenAt && Date.now() - hiddenAt > 2000) net.reconnect(); // vuelve de bloqueo/otra app: socket nuevo
    hiddenAt = 0;
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) net.reconnect(); });
  window.addEventListener('online', () => net.reconnect());
  document.addEventListener('pointerdown', () => { if (me) keepAwake(); }, { passive: true });
}

// Presencia: rooms/R/online/<pid> = true mientras el móvil está conectado; el servidor la borra al caerse.
// La pantalla la usa para marcar 📵 a quien se ha quedado sin conexión.
let unsubOnline = null;
function watchPresence() {
  unsubOnline?.();
  const path = `${base}/online/${pid}`;
  let conn = false;
  let val = null;
  const mark = () => { if (conn && !val) { net.removeOnDisconnect(path); net.set(path, true); } };
  const u1 = net.onConnected((c) => { conn = c; if (c) { val = null; mark(); } }); // en cada reconexión
  const u2 = net.onValue(path, (v) => { val = v; mark(); }); // por si la pantalla vació la sala
  unsubOnline = () => { u1(); u2(); };
}

// Si la pantalla deja de latir (rooms/R/beat) es que se ha cerrado o se ha abierto otra sala.
function watchScreen() {
  let last = Date.now();
  net.onValue(`${base}/beat`, () => { last = Date.now(); });
  $('#deadRoom').onclick = goToRooms;
  setInterval(() => {
    $('#deadBar').hidden = !(Date.now() - last > 60_000 && $('#netOff').hidden);
  }, 3000);
}

// ---------- entrada ----------
function askRoom() {
  view('vRoom');
  try {
    const last = JSON.parse(localStorage.getItem(LAST_ROOM));
    if (last?.room && Date.now() - last.at < 12 * 3600e3) $('#roomIn').value = last.room;
  } catch { /* nada guardado */ }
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

// «Volver como Jose»: el móvil recuerda nombre y equipo de su última sala (lc-me). Si al volver a entrar
// (navegador cerrado, otra pestaña) ese jugador sigue en la sala, basta un toque. ?auto=1 (desde index.html) lo toca solo.
const ME_KEY = 'lc-me';
function remembered() {
  try {
    const m = JSON.parse(localStorage.getItem(ME_KEY));
    return m?.room === room && Date.now() - m.at < 12 * 3600e3 ? m : null;
  } catch { return null; }
}
async function offerBack() {
  const box = $('#backBox');
  if (box.dataset.room === room) return;
  box.dataset.room = room;
  const m = remembered();
  if (!m) return;
  const players = (await once(`${base}/players`)) || {};
  const found = Object.values(players).find((p) => p && !p.bot && norm(p.name) === norm(m.name));
  if (!found || me) return;
  const t = TEAMS[found.team] || TEAMS[0];
  box.innerHTML = `<button class="big-btn back-btn" id="backBtn" style="--c:${t.color}">▶ Volver como ${esc(found.name)}<small>${t.emoji} ${esc(t.name)}</small></button><p class="join-or">o entra como otra persona:</p>`;
  box.hidden = false;
  $('#backBtn').onclick = () => { keepAwake(); join(found.name, found.team); buzz(40); };
  if (P.get('auto') === '1') $('#backBtn').click();
}

function renderJoin() {
  view('vJoin');
  offerBack();
  const n = state?.teams || 2;
  const box = $('#teamBtns');
  if (box.dataset.n === String(n)) return;
  box.dataset.n = n;
  $('#nameIn').value = me?.name || $('#nameIn').value || localStorage.getItem('lc-name') || '';
  box.innerHTML = TEAMS.slice(0, n).map((t, i) =>
    `<button class="team-btn" data-t="${i}" style="--c:${t.color}"><span>${t.emoji}</span>${esc(t.name)}</button>`).join('');
  box.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      const name = $('#nameIn').value.trim();
      if (!name) { $('#nameIn').focus(); gsap.fromTo('#nameIn', { x: -12 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, 0.3)' }); return; }
      keepAwake();
      localStorage.setItem('lc-name', name);
      join(name, Number(b.dataset.t));
      buzz(40);
    };
  });
}

// ---------- partida ----------
function resetAnswers() {
  for (const k of Object.keys(answered)) delete answered[k];
  shownKey = '';
}
// clave de la pregunta: número + texto (por si llega otra partida sin pasar por el lobby)
const qk = () => `${state.i}|${state.text || ''}`;
function renderAnswer() {
  const key = `answer-${qk()}`;
  if (answered[qk()]) {
    const a = answered[qk()];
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
      if (answered[qk()] || state.phase !== 'answer') return;
      const ms = Math.max(0, Math.round(performance.now() - shownAt));
      const c = Number(b.dataset.k);
      answered[qk()] = { c, ms };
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
  turnClock();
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
// Palabras ya acertadas por el equipo (Firebase puede devolverlas como array con huecos)
const wordsOf = (st) => Object.entries(st.words || {}).filter(([, v]) => v).map(([j]) => j);
const hintsOf = (st) => Object.values(st.hints || {}).map((h) => [Number(h[0]), Number(h[1])]);

function renderWatch(rival, mime = false) {
  $('#vWatch').classList.toggle('rival', rival); // antes de view(): la barra de reacciones solo sale al rival
  $('#vWatch').classList.toggle('mime', mime); // MÍMICA: sin lienzo
  view('vWatch');
  $('#wTitle').textContent = rival ? '🤫 Ni una palabra' : '✍️ ¡Escribe qué es!';
  const verb = mime ? 'representar' : 'dibujar'; // MÍMICA
  $('#wSub').innerHTML = rival
    ? `${esc(state.drawerName)} tiene que ${verb} <b>${esc(state.prompt)}</b>`
    : `${mime ? 'Mímica de' : 'Dibuja'} <b>${esc(state.drawerName)}</b> · ${WORDS_PER_PHRASE} palabras, sin tildes ni artículos`;
  turnClock();
  if (!rival) renderGuess();
  else $('#wMask').innerHTML = maskHtml(state.prompt, { hints: hintsOf(state), found: Object.fromEntries(wordsOf(state).map((j) => [j, true])) });
  if (mime) return; // MÍMICA: no hay dibujo que mirar
  if (watcher?.turnId === state.turnId) return;
  stopDraw();
  watcher = watchSketch(net, `${base}/draw/${state.turnId}/s`, $('#wCanvas'));
  watcher.turnId = state.turnId;
}

// ---------- temporizador local del turno (reloj del móvil: no depende de la hora de la pantalla) ----------
let clock = null;
function turnClock() {
  if (clock?.turnId !== state.turnId) {
    clearInterval(clock?.iv);
    const t0 = performance.now();
    const limit = state.limitMs || 60000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((limit - (performance.now() - t0)) / 1000));
      document.querySelectorAll('.p-timer').forEach((el) => { el.textContent = `⏱ ${left}`; el.classList.toggle('hurry', left <= 10); });
    };
    clock = { turnId: state.turnId, t0, iv: setInterval(tick, 250) };
    tick();
  }
  return clock.t0;
}
function stopClock() { clearInterval(clock?.iv); clock = null; }

// ---------- avisos en directo: quién acierta o falla cada palabra ----------
let seenEv = { turnId: null, k: 0 };
function showEvents() {
  if (seenEv.turnId !== state.turnId) seenEv = { turnId: state.turnId, k: 0 };
  const evs = Object.values(state.events || {}).filter((e) => e.k > seenEv.k).sort((a, b) => a.k - b.k);
  if (!evs.length) return;
  seenEv.k = evs[evs.length - 1].k;
  // En su propia línea dentro de la vista (no flotando encima: tapaba las palabras acertadas); el último manda.
  const slot = document.querySelector('#vWatch.active #wEv, #vDraw.active #dpEv, #vMime.active #mpEv' /* MÍMICA */) || $('#pToast');
  for (const ev of evs) {
    if (ev.id === pid) continue; // lo tuyo ya lo ves en tu feedback
    const el = document.createElement('div');
    el.className = `toast ${ev.t}`;
    el.textContent = `${ev.t === 'word' ? '🎯' : '💩'} ${ev.joke}`;
    if (slot.classList.contains('ev-line')) slot.replaceChildren(el); else slot.append(el);
    gsap.fromTo(el, { y: 10, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' });
    setTimeout(() => gsap.to(el, { opacity: 0, duration: 0.3, onComplete: () => el.remove() }), 3200);
    if (state.team === me.team) buzz(ev.t === 'word' ? 40 : [80, 60, 80]);
  }
}

// ---------- adivinar (compañeros del dibujante) ----------
// Se comprueba aquí (reloj local, como en las preguntas). Las palabras son del EQUIPO: la pantalla decide
// quién acertó cada una primero y la publica en state.words; aquí se mezcla con lo propio aún no confirmado.
let guess = null;
const teamFound = () => {
  const f = {};
  wordsOf(state).forEach((j) => { f[j] = true; });
  Object.keys(guess?.mine || {}).forEach((j) => { f[j] = true; });
  return f;
};

function renderGuess() {
  if (guess?.turnId !== state.turnId) {
    guess = { turnId: state.turnId, keys: contentKeys(state.prompt), mine: {}, fails: 0, lastFail: '', t0: turnClock(), lock: 0 };
    $('#wIn').value = '';
    $('#wIn').readOnly = false;
    $('#wFb').textContent = '';
    $('#wFb').className = 'guess-fb';
    $('#wForm').onsubmit = (e) => { e.preventDefault(); submitGuess(); };
  }
  const found = teamFound();
  $('#wMask').innerHTML = maskHtml(state.prompt, { hints: hintsOf(state), found });
  const complete = Object.keys(found).length >= WORDS_PER_PHRASE;
  if (complete && !$('#wForm').hidden) feedback('🎉 ¡Frase completa!', 'ok');
  $('#wForm').hidden = complete;
}

function feedback(text, cls) {
  $('#wFb').textContent = text;
  $('#wFb').className = `guess-fb ${cls}`;
  gsap.fromTo('#wFb', { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
}

function submitGuess() {
  if (!guess || !['draw', 'mime' /* MÍMICA */].includes(state?.phase) || guess.turnId !== state.turnId) return;
  const now = performance.now();
  if (now < guess.lock) return;
  const txt = $('#wIn').value;
  if (!key(txt)) return;
  const { got, dup } = classifyGuess(txt, guess.keys, teamFound());
  $('#wIn').value = '';
  if (got.length) {
    const ms = Math.round(now - guess.t0);
    got.forEach((j) => { guess.mine[j] = ms; });
    feedback(`✅ ¡${got.length > 1 ? `${got.length} palabras` : 'Palabra'} para ti!`, 'ok');
    buzz([40, 40, 40]);
  } else if (dup) {
    feedback('🤷 Esa ya la tenéis', '');
  } else {
    guess.fails++;
    guess.lastFail = txt.trim().slice(0, 24);
    guess.lock = now + LOCK_MS;
    feedback(`❌ Nada de nada (−${FAIL_PENALTY}). Tu equipo se ha enterado`, 'ko');
    buzz(300);
    $('#wIn').readOnly = true; // readOnly y no disabled: así no se cierra el teclado
    $('#vWatch').classList.add('locked');
    setTimeout(() => { $('#wIn').readOnly = false; $('#vWatch').classList.remove('locked'); }, LOCK_MS);
  }
  if (got.length || !dup) net.set(`${base}/guess/${guess.turnId}/${pid}`, { found: guess.mine, fails: guess.fails, lastFail: guess.lastFail });
  renderGuess();
  if (!$('#wForm').hidden) $('#wIn').focus();
}

// ---------- MÍMICA: ronda de mímica (mismo formulario de adivinar que el dibujo, sin lienzo) ----------
function renderMimePad() {
  view('vMime');
  turnClock();
  $('#mpPrompt').innerHTML = `<small>Representa</small>${esc(state.prompt)}`;
  // al mimo se le enseñan las palabras que ya han sacado (para pasar a la siguiente)
  const found = Object.fromEntries(wordsOf(state).map((j) => [j, true]));
  $('#mpMask').innerHTML = maskHtml(state.prompt, { reveal: true, found });
  const turnId = state.turnId;
  $('#mpPass').onclick = () => { if (confirm('¿Seguro que te rindes?')) net.set(`${base}/drawCtl/${turnId}`, { r: 'pass' }); };
}

function renderMimePhase(team) {
  const isMime = state.drawer === pid;
  const mine = state.team === me.team;
  const t = TEAMS[state.team] || team;
  switch (state.phase) {
    case 'mime-ready':
      if (isMime) return msg('🎭', '¡Te toca la mímica!', `Representa <b>${esc(state.prompt)}</b><br><small>Sal delante de todos. Sin hablar ni hacer sonidos: tus compañeros lo escriben en el móvil.</small>`);
      if (mine) return msg('✍️', '¡Prepárate!', `Mímica de <b>${esc(state.drawerName)}</b>.<br>Mírale y escribe la frase en cuanto la pilles: cada fallo resta.<span class="mask small">${maskHtml(state.prompt)}</span>`);
      return msg('🤫', `Mímica de ${state.drawerName} (${t.name})`, `Tiene que representar <b>${esc(state.prompt)}</b><br>Ni una palabra.`);
    case 'mime':
      showEvents();
      return isMime ? renderMimePad() : renderWatch(!mine, true);
    case 'mime-result': {
      const rows = Object.values(state.rows || {});
      const r = rows.find((x) => x.id === pid);
      const sign = (v) => (v >= 0 ? `+${v}` : `${v}`);
      const list = `<span class="sum-list">${rows.map((x) => `<span class="sum-row ${x.words ? '' : 'culprit'}" style="--c:${t.color}"><b>${esc(x.n)}</b> · ${x.words ? `🟩×${x.words}` : 'nada'}${x.fails ? ` · ❌×${x.fails}` : ''} · <b>${sign(x.pts)}</b></span>`).join('')}</span>`;
      const jokes = Object.values(state.jokes || {}).map(jokeHtml).join('');
      const was = `Era: <b>${esc(state.prompt)}</b> · ${state.found}/${WORDS_PER_PHRASE}`;
      if (r) return msg(r.pts > 0 ? '✅' : r.fails ? '💩' : '😶', r.words ? `${r.words} palabra${r.words > 1 ? 's' : ''} · ${sign(r.pts)}` : r.fails ? `Paquete · ${sign(r.pts)}` : 'Ni una', `${was}${list}${jokes}`);
      if (isMime) return msg(state.found ? '🎭' : '🙈', state.found ? `Han sacado ${state.found} · +${state.bonus}` : 'Nadie te ha entendido', `${was}${list}${jokes}`);
      return msg(t.emoji, `${t.name}: ${sign(state.total)}`, `${was}${list}${jokes}`);
    }
    default:
      return null;
  }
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
      $('#pToast').classList.toggle('bottom', isDrawer); // a quien dibuja no le tapa la frase ni el reloj
      showEvents();
      return isDrawer ? renderPad() : renderWatch(!mine);
    case 'draw-result': {
      const rows = Object.values(state.rows || {});
      const r = rows.find((x) => x.id === pid);
      const sign = (v) => (v >= 0 ? `+${v}` : `${v}`);
      const list = `<span class="sum-list">${rows.map((x) => `<span class="sum-row ${x.words ? '' : 'culprit'}" style="--c:${t.color}"><b>${esc(x.n)}</b> · ${x.words ? `🟩×${x.words}` : 'nada'}${x.fails ? ` · ❌×${x.fails}` : ''} · <b>${sign(x.pts)}</b></span>`).join('')}</span>`;
      const jokes = Object.values(state.jokes || {}).map(jokeHtml).join('');
      const was = `Era: <b>${esc(state.prompt)}</b> · ${state.found}/${WORDS_PER_PHRASE}`;
      if (r) return msg(r.pts > 0 ? '✅' : r.fails ? '💩' : '😶', r.words ? `${r.words} palabra${r.words > 1 ? 's' : ''} · ${sign(r.pts)}` : r.fails ? `Paquete · ${sign(r.pts)}` : 'Ni una', `${was}${list}${jokes}`);
      if (isDrawer) return msg(state.found ? '🎨' : '🙈', state.found ? `Han sacado ${state.found} · +${state.bonus}` : 'Nadie te ha entendido', `${was}${list}${jokes}`);
      return msg(t.emoji, `${t.name}: ${sign(state.total)}`, `${was}${list}${jokes}`);
    }
    case 'draw-rank': {
      const ranking = Object.values(state.ranking || {});
      const pos = ranking.findIndex((x) => x.id === pid) + 1;
      const r = ranking[pos - 1];
      const half = ranking.length >= 6 ? 3 : Math.ceil(ranking.length / 2);
      const paquete = pos > half && pos > ranking.length - 3;
      const rows = ranking.map((x, k) => `<span class="sum-row ${x.id === pid ? 'me' : ''}" style="--c:${TEAMS[x.t]?.color || '#999'}"><b>${k + 1}º ${esc(x.n)}</b> · ${x.ok} 🟩 · ${x.fails} ❌ · <b>${x.pts}</b></span>`).join('');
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
  else if (r && r.c !== null) { emoji = '❌'; title = `¡Nooo! ${r.pts}`; }
  buzz(r?.ok ? [40, 40, 40] : 300);
  $('#rvEmoji').textContent = emoji;
  $('#rvTitle').textContent = title;
  $('#rvSub').innerHTML = `${r?.ms != null ? `<b>${fmtMs(r.ms)}</b> · ` : ''}Tu equipo ${d >= 0 ? '+' : ''}${d}`;
  $('#rvLine').textContent = isAboutMe ? 'Esta iba de ti: no puntúas.' : personalLine(r, rank, okCount);
  $('#rvJokes').innerHTML = Object.values(state.jokes || {}).map((j) => `<p>🎙️ ${esc(j)}</p>`).join('');
  $('#rvList').innerHTML = ranking.map((id, n) => {
    const x = results[id];
    const icon = x.ok ? (n === 0 ? '🥇' : n + 1) : x.c !== null ? '❌' : '💤';
    return `<li class="${id === pid ? 'me' : ''}" style="--c:${TEAMS[x.t]?.color || '#999'}"><b>${icon}</b><span>${esc(x.n)}</span><em>${x.ms != null ? fmtMs(x.ms) : '—'}</em><i>${x.pts ? `${x.pts > 0 ? '+' : ''}${x.pts}` : ''}</i></li>`;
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
  if (!state) {
    msg('📡', 'Buscando la sala…', `Sala <b>${esc(room)}</b><br>¿No entra? Mira el código en el proyector<br><button class="big-btn mini" id="otherRoom">Cambiar de sala</button>`);
    $('#otherRoom').onclick = goToRooms;
    return;
  }
  if (!me || me.team >= state.teams) return renderJoin();

  const team = TEAMS[me.team];
  document.body.style.setProperty('--team', team.color);
  $('#meName').textContent = me.name;
  $('#meTeam').textContent = `${team.emoji} ${team.name}`;
  if (state.phase !== 'draw' && state.phase !== 'mime' /* MÍMICA */) { stopDraw(); stopClock(); }
  if (state.phase.startsWith('draw')) return renderDrawPhase(team);
  if (state.phase.startsWith('mime')) { stopDraw(); return renderMimePhase(team); } // MÍMICA
  if (state.phase.startsWith('music')) return renderMusicPhase({ state, pid, me, net, base, msg, view });
  stopMusicPad();
  if (state.phase.startsWith('sleigh')) return renderSleighPhase({ state, pid, me, net, base, msg, view });
  stopSleighPad();
  if (state.phase.startsWith('bells')) return renderBellsPhase({ state, pid, me, net, base, msg, view }); // CAMPANAS
  stopBellsPad();
  const excluded = Object.values(state.excluded || {});
  const isAboutMe = excluded.includes(pid);

  // Partida nueva (o cortada con Esc×2): olvidar las respuestas de la anterior. Iban por número de pregunta y
  // el móvil se quedaba en «¡Enviado!» con los botones viejos hasta volver a entrar.
  if (state.phase === 'lobby') resetAnswers();
  switch (state.phase) {
    case 'lobby':
      return msg(team.emoji, '¡Estás dentro!', `Equipo <b>${esc(team.name)}</b><br>Espera a que empiece la gala`
        + `${myPhoto ? `<img class="ph-me" src="${myPhoto}" alt="">` : ''}${photoButtonHtml(!!myPhoto)}`);
    case 'intro':
      return msg('🎬', state.title || '¡Empezamos!', esc(state.kicker || ''));
    case 'question':
      return isAboutMe
        ? msg('😏', 'Esta va de ti', 'No puntúas… pero disfruta')
        : msg('👀', state.text || '¡Atento!', `Pregunta ${state.i + 1} de ${state.total} · ¡atento!`);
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
    case 'tally': {
      const rows = Object.values(state.rows || {});
      const r = rows.find((x) => x.pid === pid);
      const tot = Object.values(state.totals || {});
      const sg = (v) => `${v > 0 ? '+' : ''}${v}`;
      const list = tot.length ? TEAMS.slice(0, tot.length).map((t, ti) => `<span class="sum-row ${ti === me.team ? 'me' : ''}" style="--c:${t.color}">${Object.values(state.winners || {}).includes(ti) ? '👑' : t.emoji} <b>${esc(t.name)}</b> · ${sg(tot[ti])}</span>`).join('')
        : '<span class="sum-row">📺 El presentador está repartiendo… mira la pantalla</span>'; // totales: solo cuando se anuncian
      return r ? msg(r.pts > 0 ? '🎉' : r.pts < 0 ? '🫣' : '😐', `${sg(r.pts)} · ${esc(r.tag || '')}`, `Tus puntos en ${esc(state.title)}<span class="sum-list">${list}</span>`)
        : msg('🧮', 'Recuento', `<span class="sum-list">${list}</span>`);
    }
    case 'pause':
      return msg('⏸️', 'Un respiro', state.next ? `Cuando estéis listos: <b>${esc(state.next)}</b>` : 'Cuando estéis listos… ¡el gran final!');
    case 'final-recap':
      return msg('🏆', 'Lo mejor y lo peor', 'Mira la pantalla… y reza para no salir abajo');
    case 'credits':
      return msg('🎬', 'Créditos', 'Mira la pantalla: sales en el reparto');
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

// Lectura única de una ruta (la capa de red solo tiene onValue)
const once = (path) => new Promise((res) => { let un = null; let done = false; un = net.onValue(path, (v) => { if (done) return; done = true; queueMicrotask(() => un?.()); res(v); }); });

let unsubMe = null;
function watchMe() {
  unsubMe?.();
  unsubMe = net.onValue(`${base}/players/${pid}`, (v) => { me = v; render(); });
}

// Unirse. Si ya hay en la sala un jugador (no bot) con el mismo nombre, se RECUPERA su sitio: quien cerró la
// pestaña sin querer vuelve con su equipo, sus puntos y su reno. En el lobby puede cambiar de equipo;
// con la partida empezada se queda en el suyo.
async function join(name, team) {
  const players = (await once(`${base}/players`)) || {};
  const mine = Object.entries(players).find(([id, p]) => p && !p.bot && id !== pid && norm(p.name) === norm(name));
  const inGame0 = state?.phase && state.phase !== 'lobby';
  localStorage.setItem(ME_KEY, JSON.stringify({ room, name, team: mine && inGame0 ? mine[1].team : team, at: Date.now() }));
  if (mine) {
    pid = mine[0];
    sessionStorage.setItem(`lc-pid-${room}`, pid);
    watchMe();
    window.dispatchEvent(new Event('lc-pid'));
    const inGame = state?.phase && state.phase !== 'lobby';
    return net.update(`${base}/players/${pid}`, inGame ? { name } : { name, team });
  }
  return net.set(`${base}/players/${pid}`, { name, team, joinedAt: Date.now() });
}

async function start() {
  net = await createNet();
  base = `rooms/${room}`;
  localStorage.setItem(LAST_ROOM, JSON.stringify({ room, at: Date.now() }));
  $('#meRoom').textContent = `SALA ${room}`;
  $('#meRoom').onclick = () => { if (confirm(`Estás en la sala ${room}. ¿Cambiar de sala?`)) goToRooms(); };
  const k = `lc-pid-${room}`;
  pid = sessionStorage.getItem(k) || Math.random().toString(36).slice(2, 10);
  sessionStorage.setItem(k, pid);
  watchMe();
  watchConnection();
  watchPresence();
  watchScreen();
  window.addEventListener('lc-pid', watchPresence);
  initPhotoPad({ net, base, getPid: () => pid, getTeam: () => me?.team ?? 0 });
  initReactPad({ net, base, getPid: () => pid });
  let unsubPhoto = null;
  const watchPhoto = () => { unsubPhoto?.(); unsubPhoto = net.onValue(`${base}/photos/${pid}`, (v) => { myPhoto = v || null; render(); }); };
  watchPhoto();
  window.addEventListener('lc-pid', watchPhoto); // al recuperar el sitio por nombre cambia el pid
  net.onValue(`${base}/state`, (v) => { state = v; render(); });
}

if (room) start(); else askRoom();
