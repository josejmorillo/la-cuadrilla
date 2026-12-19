// Pantalla del plató (portátil → proyector). Es la "autoridad" de la partida: publica el estado y puntúa.
import { createNet, NET_MODE } from './net.js?v=20261219b';
import { qrcode } from '../vendor/qrcode.mjs';
import { sfx, unlockAudio, speak } from './sfx.js';
import { TEAMS, OPTIONS, shuffle, roomCode, fmtMs, esc, norm } from './common.js';
import { PTS, sign, pop, maybeJoke, clearPops, runTally, runFinal, tallyVoice, tallyWords } from './tally.js?v=20261219c';
import { revealJokes, scoresJoke, loserJoke, voiceTemplates as quizVoice } from './jokes.js?v=20261219c';
import { voiceTemplates as musicVoice } from './jokes-music.js';
import { voiceTemplates as sleighVoice } from './jokes-sleigh.js';
import { voiceCfg, saveVoiceCfg, premiumReady, voiceProblem, listVoices, voicePending, prewarm, clearVoiceCache, voiceIdle, stopVoice, preload, voiceCredits, browserVoiceFor, tplFragments, slotText, voiceSpent } from './voice.js';
import { roundDraw } from './round-draw.js?v=20261219c';
import { roundMime } from './round-mime.js?v=20261219c'; // MÍMICA
import { mimeVoice } from './jokes-mime.js'; // MÍMICA
import { INSTRUMENTS } from './music-core.js';
import { isValidPhrase } from './draw-words.js';
import { roundMusic } from './round-music.js';
import { roundSleigh } from './round-sleigh.js';
import { roundBells } from './round-bells.js?v=20261219d'; // CAMPANAS
import { voiceTemplates as bellsVoice } from './jokes-bells.js?v=20261219d'; // CAMPANAS
import { initBots } from './bots.js';
import { pickQuestions, markPlayed } from './quiz-pick.js';
import { runCredits, forget, notQuote } from './credits.js';
import { initReactions } from './react-screen.js';

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const P = new URLSearchParams(location.search);
const FAST = P.has('fast') ? 0.15 : 1; // solo para tests
const READ_MS = 3000;
const BOARD_EVERY = 3; // marcador cada N preguntas (y siempre tras la última)

const net = await createNet();
const room = (P.get('room') || roomCode()).toUpperCase();
const base = `rooms/${room}`;

let settings = { teams: 2, seconds: 6, voice: true, rounds: { quiz: true, draw: true, mime: true, music: true, sleigh: true, bells: true /* CAMPANAS */ }, bellsHitos: 5, bellsLives: 2, drawSecs: 45, drawTurns: 0, mimeSecs: 60, mimeTurns: 0 /* MÍMICA */, quizCount: 12, musicLevel: 'normal', sleighLevel: 'normal' }; // drawTurns: dibujos por equipo (0 = todos)
let customPhrases = [];
let players = {};
let questions = []; // las de la PRÓXIMA partida (elegidas en el lobby para poder precalentar la voz)
let bank = [];      // banco genérico: data/preguntas.json (en tests, data/ejemplo.json)
let extra = [];     // fichero cargado (privado/): personales con "about" y/o genéricas extra
let extraName = '';
let groupNames = []; // nombres del grupo (para precalentar la voz pro)
let qSource = '';
let scores = [0, 0, 0];
let pstats = {}; // por jugador (preguntas): { n, t, pts, ok, q } → "ranking de inútiles" del marcador
let ledger = []; // por ronda: { id, title, players: { pid: { n, t, pts, why } } } → recuento y final
let seq = 0;
let running = false;
let skipRound = false;

// ---------- utilidades ----------
let skipFn = null;
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && running) { e.preventDefault(); skipFn?.(); }
  if (e.code === 'KeyN' && running) { skipRound = true; skipFn?.(); } // saltar a la siguiente ronda
  if (e.code === 'Escape' && running) abortGame();
  if ((e.code === 'KeyP' || e.code === 'KeyW' || e.code === 'Pause') && running) togglePause();
});

// ---------- pausa / espera a jugadores ----------
// online: rooms/R/online (cada móvil se marca; el servidor lo borra al caerse). Antes de cada turno de equipo
// se espera a que estén todos sus jugadores; W / Pausa pide una pausa manual que se aplica en el siguiente
// punto de espera (entre preguntas, antes de cada turno o ronda). Espacio = seguir sin esperar.
let online = {};
let pauseReq = false;
const offline = (ids) => ids.filter((id) => players[id] && !players[id].bot && !online[id]);
function togglePause() {
  pauseReq = !pauseReq;
  if (!pauseReq && waitRelease) { waitRelease(); return; }
  const el = $('#waitBox');
  if (pauseReq && el.hidden) hint('⏸️ Pausa al acabar este turno · P otra vez = cancelar');
}
function hint(text) {
  const el = document.createElement('div');
  el.className = 'esc-hint';
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 3000);
}
let waitRelease = null;
async function waitPlayers(ids = []) {
  if (!running) return;
  if (!pauseReq && !offline(ids).length) return;
  const el = $('#waitBox');
  const draw = () => {
    const off = offline(ids).map((id) => players[id].name);
    $('#waitTitle').textContent = pauseReq ? '⏸️ PAUSA' : `Esperando a ${off.join(', ')}…`;
    $('#waitSub').innerHTML = pauseReq
      ? 'Pulsa <b>P</b> o <b>ESPACIO</b> para seguir'
      : `📵 Se ha${off.length > 1 ? 'n' : ''} quedado sin conexión · para volver: escanear el QR y «Volver»<br>Pulsa <b>ESPACIO</b> para seguir sin esperar`;
  };
  draw();
  el.hidden = false;
  gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.3 });
  const prevSkip = skipFn;
  await new Promise((res) => {
    const iv = setInterval(() => {
      if (!running || (!pauseReq && !offline(ids).length)) done(); else draw();
    }, 500);
    function done() { clearInterval(iv); waitRelease = null; skipFn = prevSkip; res(); }
    waitRelease = done;
    skipFn = () => { pauseReq = false; done(); };
  });
  pauseReq = false;
  el.hidden = true;
}

// Esc dos veces (en 2 s): corta la partida y vuelve al lobby con la misma sala (los jugadores siguen dentro).
// Se recarga la página para matar cualquier ronda a medias (temporizadores, escuchas, bots).
let escAt = 0;
// En pantalla completa el navegador se come el primer Esc (solo sale de pantalla completa y la página no lo
// recibe): salir de pantalla completa durante la partida cuenta como la primera pulsación.
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && running) abortGame(); });
async function abortGame() {
  if (Date.now() - escAt > 3000) {
    escAt = Date.now();
    const el = document.createElement('div');
    el.className = 'esc-hint';
    el.textContent = 'Pulsa Esc otra vez para salir al lobby';
    document.body.append(el);
    setTimeout(() => el.remove(), 3000);
    return;
  }
  running = false;
  stopVoice();
  window.dispatchEvent(new Event('lc-abort'));
  await Promise.all(['answers', 'draw', 'drawCtl', 'guess', 'music', 'sleigh', 'sleighLive', 'bells' /* CAMPANAS */].map((k) => net.remove(`${base}/${k}`)));
  await net.set(`${base}/state`, { phase: 'lobby', teams: settings.teams, seq: ++seq, room });
  const u = new URL(location.href);
  u.searchParams.set('room', room);
  u.searchParams.set('keep', '1');
  u.searchParams.delete('bots'); // los bots ya están en la sala
  location.replace(u);
}
// Pausa saltable (Espacio). Dura al menos ms y, además, espera a que el presentador termine la frase
// (máx. VOICE_EXTRA_MS más) para no cortarle. Al saltar con Espacio también se corta la voz.
const VOICE_EXTRA_MS = 15000;
const wait = (ms) => new Promise((res) => {
  let t2;
  let over = false;
  const done = () => { if (over) return; over = true; clearTimeout(t); clearTimeout(t2); skipFn = null; res(); };
  const t = setTimeout(() => {
    if (FAST < 1) return done(); // tests: sin esperar a la voz
    t2 = setTimeout(done, VOICE_EXTRA_MS);
    voiceIdle().then(done);
  }, ms * FAST);
  skipFn = () => { stopVoice(); done(); };
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms * FAST));

const publish = (state) => net.set(`${base}/state`, { ...state, teams: settings.teams, seq: ++seq, room });

function show(id) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === id));
  gsap.fromTo(`#${id}`, { opacity: 0 }, { opacity: 1, duration: 0.4 });
}

const bots = initBots({ net, base, getPlayers: () => players, getSettings: () => settings, fast: FAST < 1 });

const activePlayers = () => Object.entries(players).filter(([, p]) => p && p.team < settings.teams);

// ---------- lobby ----------
function joinUrl() {
  const u = new URL('play.html', location.href);
  u.search = '';
  u.searchParams.set('room', room);
  if (NET_MODE === 'local') u.searchParams.set('net', 'local');
  return u.toString();
}

function renderQr() {
  const url = joinUrl();
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
  $('#roomCode').textContent = room;
  $('#netBadge').textContent = NET_MODE === 'local'
    ? '⚠ Modo local: solo funciona con pestañas de este navegador (configura Firebase para usar móviles)'
    : '● Conectado a Firebase';
  $('#netBadge').classList.toggle('warn', NET_MODE === 'local');
}

// Fotos de los jugadores (photo-pad.js): rooms/R/photos/<pid> = data URL. Sin foto: la inicial en un círculo.
let photos = {};
function avatar(pid, cls = '') {
  const p = players[pid];
  const c = TEAMS[p?.team]?.color || '#888';
  if (photos[pid]) return `<img class="ava ${cls}" style="--c:${c}" src="${photos[pid]}" alt="">`;
  const n = (p?.name || '?').trim();
  return `<span class="ava none ${cls}" style="--c:${c}">${esc(p?.bot ? '🤖' : n.slice(0, 1).toUpperCase())}</span>`;
}

const rendered = new Set();
function renderTeams() {
  const cols = $('#teamCols');
  cols.style.setProperty('--n', settings.teams);
  cols.innerHTML = TEAMS.slice(0, settings.teams).map((t, ti) => {
    const list = Object.entries(players).filter(([, p]) => p?.team === ti);
    const size = list.length > 6 ? 'many lots' : list.length > 3 ? 'many' : '';
    return `<div class="team-col ${size}" style="--c:${t.color}">
      <h3><span>${t.emoji}</span>${esc(t.name)}</h3>
      <ul>${list.map(([id, p]) => `<li data-id="${id}" title="Clic para expulsar">${avatar(id)}${esc(p.name)}</li>`).join('') || '<li class="empty">esperando…</li>'}</ul>
    </div>`;
  }).join('');
  cols.querySelectorAll('li[data-id]').forEach((li) => {
    if (!rendered.has(li.dataset.id)) {
      rendered.add(li.dataset.id);
      gsap.from(li, { scale: 0, rotation: gsap.utils.random(-25, 25), duration: 0.6, ease: 'back.out(2.5)' });
      if (!running) sfx.pop();
    }
    li.onclick = () => { if (confirm(`¿Expulsar a ${li.textContent}?`)) net.remove(`${base}/players/${li.dataset.id}`); };
  });
  $('#startBtn').disabled = !((settings.rounds.quiz && questions.length) || settings.rounds.draw || settings.rounds.mime /* MÍMICA */ || settings.rounds.music || settings.rounds.sleigh || settings.rounds.bells /* CAMPANAS */);
}

// Formatos admitidos: [preguntas] o { "preguntas": [...], "frases": ["Papá Noel en calzonas", ...] }
// Las frases de dibujo deben tener exactamente 3 palabras que cuenten (sin artículos ni preposiciones).
function validQuestions(data) {
  if (data && !Array.isArray(data)) {
    customPhrases = Array.isArray(data.frases) ? data.frases.filter((a) => typeof a === 'string' && isValidPhrase(a)) : [];
    data = data.preguntas || [];
  }
  if (!Array.isArray(data)) throw new Error('El fichero debe ser una lista de preguntas');
  return data.map((q, i) => {
    if (!q.q || !Array.isArray(q.options) || q.options.length !== 4 || !(q.correct >= 0 && q.correct < 4)) {
      throw new Error(`Pregunta ${i + 1} mal formada: necesita q, options (4) y correct (0-3)`);
    }
    return q;
  });
}

// Banco + fichero privado (sin duplicados). En tests (?fast) se juegan todas y en orden.
function refreshQuestions() {
  const seen = new Set();
  const pool = [...bank, ...extra].filter((q) => !seen.has(q.q) && seen.add(q.q));
  questions = FAST < 1 ? pool : pickQuestions(pool, settings.quizCount);
  qSource = extraName || 'banco';
  const nPers = pool.filter((q) => q.about).length;
  $('#qInfo').textContent = `${questions.length} por partida · ${pool.length - nPers} del banco`
    + `${nPers ? ` + ${nPers} personales` : ' · sin personales'}${customPhrases.length ? ` + ${customPhrases.length} frases` : ''}`;
  renderTeams();
}

// ---------- Voz pro (ElevenLabs) ----------
// Frases conocidas antes de jugar: se generan con "Precalentar" para que suenen sin espera ni internet.
// Las plantillas con huecos ({n}, {team}, {ms}…) no se generan enteras (cada nombre o cifra sería otra frase
// y otro gasto): se generan sus trozos fijos y, aparte, los nombres de jugadores y equipos; las cifras las
// dice la voz del navegador (ver voicedTpl en voice.js). Orden = prioridad (si no hay créditos para todo,
// se genera lo de arriba). Las preguntas no: van con la voz del navegador.
const lowerTeam = (name) => name.replace(/^Los /, 'los ').replace(/^Las /, 'las ');
function voiceNames() {
  const teams = TEAMS.slice(0, settings.teams).map((t) => t.name);
  return [...new Set([
    ...activePlayers().filter(([, p]) => !p.bot).map(([, p]) => p.name),
    ...groupNames,
    ...teams, ...teams.map(lowerTeam),
  ].map(slotText).filter(Boolean))];
}
function voiceLines() {
  const plan = Object.keys(ROUNDS).filter((id) => settings.rounds[id] && ROUNDS[id].ok());
  const teams = TEAMS.slice(0, settings.teams);
  const isTpl = (t) => /\{\w+\}/.test(t);
  // de cada lista de plantillas: las frases sin huecos enteras + los trozos fijos de las que tienen huecos
  const parts = (list) => [...list.filter((t) => !isTpl(t)), ...list.filter(isTpl).flatMap(tplFragments)];
  const on = (id) => settings.rounds[id];
  return {
    groups: [
      ['nombres y equipos', voiceNames()],
      ['frases del concurso', [
        '¡Atención, atención! ¡Siguiente ronda!',
        ...plan.map((id, i) => `RONDA ${i + 1}. ${ROUNDS[id].title}`),
        ...teams.map((t) => `¡Turno de ${lowerTeam(t.name)}!`),
        ...teams.map((t) => `¡Ganan ${t.name}!`), '¡Empate!',
      ]],
      ['chistes de preguntas y recuento', parts([...(on('quiz') ? quizVoice('quiz') : []), ...tallyVoice()])],
      ['títulos del recuento', tallyWords()],
      ['chistes del dibujo', on('draw') ? parts(['Dibuja {n}, de {team}.', ...quizVoice('draw')]) : []],
      ['chistes de la mímica', on('mime') ? parts(mimeVoice()) : []], // MÍMICA
      ['chistes de la orquesta', on('music') ? [...parts(['¡La orquesta de {team}! Tocad en el móvil, mirad la pantalla.', ...musicVoice()]),
        ...INSTRUMENTS.map((i) => `${i.art} ${i.name.toLowerCase()}`)] : []],
      ['chistes de los renos', on('sleigh') ? [...parts(['¡Nuevo récord! {team}, {t} segundos.', ...sleighVoice()]), 'pino', 'muñeco de nieve', 'regalo'] : []],
      ['chistes de las campanas', on('bells') ? parts(bellsVoice()) : []], // CAMPANAS
    ],
  };
}

function initVoicePanel() {
  const dlg = $('#voiceDlg');
  const msg = (t) => { $('#vMsg').textContent = t; };
  const refresh = () => {
    $('#voiceBtn').classList.toggle('on', premiumReady());
    $('#voiceState').textContent = premiumReady() ? 'Voz pro ✓' : 'Voz pro'; // corto: si no, empuja «¡Empezar!» a otra fila
    $('#voiceBtn').title = premiumReady() ? `Voz expresiva con ElevenLabs: ${voiceCfg.voiceName || 'activa'}` : 'Voz expresiva con ElevenLabs';
  };
  const fillVoices = (list) => {
    const opt = (v) => `<option value="${esc(v.id)}">${esc(v.name)}${v.lang ? ` (${esc(v.lang)})` : ''}</option>`;
    const mine = list.filter((v) => v.mine !== false);
    const rest = list.filter((v) => v.mine === false);
    $('#vVoice').innerHTML = '<option value="">— elige voz —</option>'
      + (mine.length ? `<optgroup label="⭐ Mis voces">${mine.map(opt).join('')}</optgroup>` : '')
      + (rest.length ? `<optgroup label="Predeterminadas de ElevenLabs">${rest.map(opt).join('')}</optgroup>` : '');
    $('#vVoice').value = voiceCfg.voiceId;
  };
  const save = () => saveVoiceCfg({
    key: $('#vKey').value.trim(),
    voiceId: $('#vVoice').value,
    voiceName: $('#vVoice').selectedOptions[0]?.textContent.replace(/ \(.*\)$/, '') || '',
    stability: Number($('#vStab').value),
    on: $('#vOn').checked,
  });
  if (voiceCfg.voiceId) fillVoices([{ id: voiceCfg.voiceId, name: voiceCfg.voiceName || voiceCfg.voiceId }]);
  $('#vKey').value = voiceCfg.key;
  $('#vStab').value = String(voiceCfg.stability);
  $('#vOn').checked = voiceCfg.on;
  refresh();

  // Al abrir el panel: créditos que quedan y cuándo se renuevan (si la clave tiene permiso para leerlo)
  const showCredits = async () => {
    const c = await voiceCredits();
    if (!c) return;
    if (c.error === 'perm') { $('#vCredits').textContent = 'Para ver aquí los créditos que quedan, dale a la clave el permiso «User → Read» en ElevenLabs.'; return; }
    if (c.error) return;
    const when = c.resetAt ? c.resetAt.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : '¿?';
    $('#vCredits').textContent = `Créditos: quedan ${c.left.toLocaleString('es-ES')} de ${c.limit.toLocaleString('es-ES')} caracteres · se renuevan el ${when}`
      + (voiceSpent() ? ` · gastados en esta sesión: ${voiceSpent().toLocaleString('es-ES')}` : '');
  };
  $('#voiceBtn').onclick = () => { msg(voiceProblem()); $('#vCredits').textContent = ''; dlg.showModal(); showCredits(); };
  window.addEventListener('lc-voice-problem', (e) => {
    msg(`${e.detail} → usando la voz normal.`);
    refresh();
    // Sin aviso en pantalla durante la partida (2026-12-12, petición de Jose): solo en el panel 🎙️ y en consola.
    console.warn('[voz] voz pro desactivada:', e.detail);
  });
  dlg.addEventListener('close', () => { save(); refresh(); });
  ['#vKey', '#vVoice', '#vStab', '#vOn'].forEach((s) => $(s).addEventListener('change', () => { save(); refresh(); }));
  $('#vLoad').onclick = async () => {
    msg('Cargando voces…');
    try {
      const list = await listVoices($('#vKey').value.trim());
      fillVoices(list);
      const first = list.find((v) => v.mine) || list[0];
      const prev = voiceCfg.voiceId;
      const missing = prev && !list.some((v) => v.id === prev);
      if (missing) {
        // se conserva la voz anterior: la caché va por voz, así que cambiarla dejaría sin usar todo lo ya generado
        $('#vVoice').insertAdjacentHTML('afterbegin', `<option value="${esc(prev)}">${esc(voiceCfg.voiceName || prev)} (de la otra cuenta)</option>`);
        $('#vVoice').value = prev;
      } else if (!prev && first) $('#vVoice').value = first.id;
      save(); refresh();
      msg(missing
        ? `⚠️ La voz «${voiceCfg.voiceName || prev}» no está en esta cuenta. Añádela desde la Voice Library de ElevenLabs (debe tener el mismo ID) o lo nuevo no se podrá generar. Lo ya generado sigue sonando.`
        : `${list.filter((v) => v.mine).length} voces tuyas (arriba, ⭐) y ${list.filter((v) => !v.mine).length} predeterminadas.${prev ? ' La voz de siempre está en esta cuenta ✓' : ''}`);
    } catch (e) { msg(e.message); }
  };
  $('#vTest').onclick = () => {
    save(); refresh();
    unlockAudio();
    speak('[excited] ¡Bienvenidos a La Cuadrilla! [sarcastic] El concurso donde la dignidad… se queda en casa. [laughs]', true);
    msg(premiumReady() ? 'Probando voz pro (la primera vez tarda unos segundos)…' : 'Sin voz pro configurada: suena la del navegador.');
  };
  $('#vWarm').onclick = async () => {
    save(); refresh();
    if (!premiumReady()) return msg('Primero pon la clave y elige una voz.');
    msg('Calculando…');
    // Pide al navegador que no borre la caché de voz aunque falte espacio (se genera la víspera y se usa al día siguiente)
    navigator.storage?.persist?.().catch(() => {});
    // Lo ya generado (con esta clave o con cualquier otra cuenta, misma voz) está en la caché y no se repite.
    const { groups } = voiceLines();
    const pend = [];
    let total = 0;
    for (const [name, list] of groups) {
      const p = await voicePending(list);
      total += p.total;
      pend.push({ name, todo: p.todo.filter((t) => !pend.some((x) => x.todo.includes(t))) });
    }
    const all = pend.flatMap((g) => g.todo);
    if (!all.length) return msg(`Las ${total} frases y trozos conocidos ya están listos.`);
    const sum = (l) => l.reduce((n, t) => n + t.length, 0);
    const c = await voiceCredits();
    const RESERVE = 800; // se deja algo para lo que se genera en directo (nombres nuevos, preguntas cambiadas…)
    let left = c && !c.error ? c.left : null;
    if (left === null) {
      // la clave no deja leer los créditos (falta el permiso «User → Read»): se pregunta, para no pasarse
      const ans = prompt('No puedo leer los créditos de la cuenta (dale a la clave el permiso «User → Read»).\n¿Cuántos créditos te quedan? (lo ves en ElevenLabs)', '10000');
      if (ans === null) return msg('');
      left = Number(String(ans).replace(/\D/g, '')) || 0;
    }
    const budget = Math.max(0, left - RESERVE);
    let todo = all;
    if (sum(all) > budget) {
      let n = 0;
      todo = all.filter((t) => (n += t.length) <= budget);
    }
    const lines = pend.filter((g) => g.todo.length).map((g) => `· ${g.name}: ${g.todo.length} (~${sum(g.todo).toLocaleString('es-ES')} car.)`).join('\n');
    const head = `Quedan ${left.toLocaleString('es-ES')} créditos.\n`;
    const cut = todo.length < all.length ? `\n\nNo cabe todo: genero solo las ${todo.length} primeras (~${sum(todo).toLocaleString('es-ES')} car.) y dejo ${RESERVE} de reserva. Lo demás se generará en directo si hace falta o sonará con la voz del navegador.` : '';
    if (!todo.length) return msg(`No quedan créditos para precalentar (reserva de ${RESERVE} para el directo).`);
    if (!confirm(`${head}Pendiente:\n${lines}${cut}\n\n¿Generar ${todo.length} (~${sum(todo).toLocaleString('es-ES')} caracteres)?`)) return msg('');
    const r = await prewarm(todo, (p) => msg(`Generando ${p.done + p.fail}/${p.total}…${p.fail ? ` (${p.fail} fallos)` : ''}`));
    msg(r.problem || `Listo: ${r.done} generadas${r.fail ? `, ${r.fail} fallidas (sonarán con la voz normal)` : ''}.`);
    refresh();
  };
  $('#vClear').onclick = async () => { await clearVoiceCache(); msg('Caché de voz borrada.'); };
}

// Preguntas personales por grupo de amigos: data/grupos/index.json lista los ficheros.
// Se elige en el lobby (👥) y se recuerda en este navegador; "sin personales" = solo el banco.
async function loadGroup(file) {
  if (file) localStorage.setItem('lc.group', file); else localStorage.removeItem('lc.group');
  extra = []; extraName = ''; customPhrases = []; groupNames = [];
  if (file) {
    try {
      const data = await (await fetch(`data/grupos/${file}`)).json();
      // nombres para la voz pro: "participantes" del fichero o, si no hay, los protagonistas de las preguntas
      groupNames = data.participantes || [...new Set((data.preguntas || []).flatMap((q) => [].concat(q.about || [])))];
      extra = validQuestions(data);
      extraName = $('#qGroup').selectedOptions[0]?.textContent || file;
    } catch (e) { alert(`No se pudo cargar ${file}: ${e.message}`); }
  }
  refreshQuestions();
}

async function initGroups() {
  let groups = [];
  try { groups = await (await fetch('data/grupos/index.json')).json(); } catch { /* sin grupos */ }
  // Por defecto, el grupo recordado o el primero de la lista. "Sin personales" no se recuerda:
  // al recargar vuelven a estar cargadas (se quitan a mano en 👥 si hace falta).
  const saved = localStorage.getItem('lc.group');
  const pick = FAST < 1 ? '' : groups.some((g) => g.file === saved) ? saved : (groups[0]?.file || '');
  $('#qGroup').innerHTML = '<option value="">— sin personales —</option>'
    + groups.map((g) => `<option value="${esc(g.file)}"${g.file === pick ? ' selected' : ''}>${esc(g.name)}</option>`).join('');
  if (pick) await loadGroup(pick);
}

async function initLobby() {
  // ?keep = vuelta al lobby tras Esc×2: se conservan los jugadores de la sala
  if (P.has('keep')) {
    const u = new URL(location.href);
    u.searchParams.delete('keep');
    history.replaceState(null, '', u);
  } else await net.remove(base);
  renderQr();
  try {
    bank = validQuestions(await (await fetch(FAST < 1 ? 'data/ejemplo.json' : 'data/preguntas.json')).json());
    refreshQuestions();
  } catch (e) { $('#qInfo').textContent = 'No hay preguntas de ejemplo'; }
  await initGroups();

  $('#teamsSeg').addEventListener('click', (e) => {
    const n = Number(e.target.dataset.teams);
    if (!n) return;
    settings.teams = n;
    $('#teamsSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.teams) === n));
    renderTeams();
    publish({ phase: 'lobby' });
  });
  $('#secs').onchange = (e) => { settings.seconds = Number(e.target.value); };
  $('#qCount').onchange = (e) => { settings.quizCount = Number(e.target.value); refreshQuestions(); };
  $('#voice').onchange = (e) => { settings.voice = e.target.checked; };
  $('#rQuiz').onchange = (e) => { settings.rounds.quiz = e.target.checked; renderTeams(); };
  $('#rDraw').onchange = (e) => { settings.rounds.draw = e.target.checked; renderTeams(); };
  $('#rMime').onchange = (e) => { settings.rounds.mime = e.target.checked; renderTeams(); }; // MÍMICA
  $('#rMusic').onchange = (e) => { settings.rounds.music = e.target.checked; renderTeams(); };
  $('#rSleigh').onchange = (e) => { settings.rounds.sleigh = e.target.checked; renderTeams(); };
  $('#rBells').onchange = (e) => { settings.rounds.bells = e.target.checked; renderTeams(); }; // CAMPANAS
  $('#bellsHitos').onchange = (e) => { settings.bellsHitos = Number(e.target.value); }; // CAMPANAS
  $('#bellsLives').onchange = (e) => { settings.bellsLives = Number(e.target.value); }; // CAMPANAS
  // Bots de prueba: rellenan cada equipo hasta N miembros (0 = quitar). También con ?bots=2|3
  $('#botsSeg').addEventListener('click', (e) => {
    const n = e.target.dataset.bots;
    if (n === undefined) return;
    if (n === '0') bots.clear(); else bots.fill(Number(n));
  });
  // Dificultad de orquesta y renos: normal | difícil (se recuerda en este portátil). También ?nivel=dificil
  for (const k of ['musicLevel', 'sleighLevel']) {
    const sel = $(`#${k}`);
    settings[k] = P.get('nivel') === 'dificil' ? 'hard' : localStorage.getItem(`lc.${k}`) === 'hard' ? 'hard' : 'normal';
    sel.value = settings[k];
    sel.onchange = (e) => { settings[k] = e.target.value; localStorage.setItem(`lc.${k}`, e.target.value); };
  }
  $('#drawSecs').onchange = (e) => { settings.drawSecs = Number(e.target.value); };
  $('#drawTurns').onchange = (e) => { settings.drawTurns = Number(e.target.value); };
  $('#mimeSecs').onchange = (e) => { settings.mimeSecs = Number(e.target.value); }; // MÍMICA
  $('#mimeTurns').onchange = (e) => { settings.mimeTurns = Number(e.target.value); }; // MÍMICA
  $('#qfile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      extra = validQuestions(JSON.parse(await f.text()));
      extraName = f.name;
      const sel = $('#qGroup');
      sel.querySelector('option[data-local]')?.remove();
      sel.insertAdjacentHTML('beforeend', `<option data-local value="">📂 ${esc(f.name)}</option>`);
      sel.lastElementChild.selected = true;
      refreshQuestions();
    } catch (err) { alert(err.message); }
    e.target.value = '';
  };
  $('#qGroup').onchange = (e) => { if (!e.target.selectedOptions[0].hasAttribute('data-local')) loadGroup(e.target.value); };
  initVoicePanel();
  $('#startBtn').onclick = () => startGame();
  document.querySelectorAll('[data-round]').forEach((b) => { b.onclick = () => startGame(b.dataset.round); });
  // ?ronda=dibujo | preguntas → deja marcada solo esa ronda
  const only = { dibujo: 'draw', mimica: 'mime' /* MÍMICA */, preguntas: 'quiz', musica: 'music', renos: 'sleigh', campanas: 'bells' /* CAMPANAS */ }[P.get('ronda')];
  if (only) {
    settings.rounds = { quiz: only === 'quiz', draw: only === 'draw', mime: only === 'mime' /* MÍMICA */, music: only === 'music', sleigh: only === 'sleigh', bells: only === 'bells' /* CAMPANAS */ };
    $('#rQuiz').checked = settings.rounds.quiz;
    $('#rDraw').checked = settings.rounds.draw;
    $('#rMime').checked = settings.rounds.mime; // MÍMICA
    $('#rMusic').checked = settings.rounds.music;
    $('#rSleigh').checked = settings.rounds.sleigh;
    $('#rBells').checked = settings.rounds.bells; // CAMPANAS
    renderTeams();
  }
  if (Number(P.get('bots')) > 0) bots.fill(Number(P.get('bots')));
  $('#againBtn').onclick = backToLobby;

  net.onValue(`${base}/players`, (v) => {
    players = v || {};
    if (!running) renderTeams();
  });
  // Sala siempre a la vista (con QR para volver) y 📵 con los nombres de quien no está conectado
  const cqr = qrcode(0, 'M');
  cqr.addData(joinUrl());
  cqr.make();
  $('#roomCorner .rc-qr').innerHTML = cqr.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
  const corner = () => {
    const short = joinUrl().replace(/^https?:\/\//, '').replace(/play\.html.*$/, '');
    $('#roomCorner .rc-room').innerHTML = `📱 ${esc(short)} · SALA <b>${esc(room)}</b>`;
    const off = Object.entries(players).filter(([id, p]) => p && !p.bot && p.team < settings.teams && !online[id]).map(([, p]) => p.name);
    $('#roomCorner .rc-off').textContent = off.length ? `📵 Sin conexión: ${off.join(', ')}` : '';
  };
  net.onValue(`${base}/online`, (v) => { online = v || {}; corner(); });
  net.onValue(`${base}/players`, () => corner()); // players ya está actualizado por el listener de arriba
  // Latido: los móviles avisan si la pantalla deja de latir (se cerró o se abrió otra sala)
  const beat = () => net.set(`${base}/beat`, Date.now());
  beat();
  setInterval(beat, 10_000);
  net.onValue(`${base}/state`, (v) => document.body.classList.toggle('in-lobby', !v || v.phase === 'lobby'));
  net.onValue(`${base}/photos`, (v) => {
    photos = v || {};
    if (!running) renderTeams();
  });
  // reacciones de los móviles (👏 🍅 💩…) volando por la pantalla
  initReactions({ net, base, avatar: (pid) => avatar(pid), player: (pid) => players[pid] });

  show('lobby');
  publish({ phase: 'lobby' });
  gsap.from('.logo h1', { y: -120, opacity: 0, duration: 1, ease: 'bounce.out' });
  gsap.from('.logo .kicker', { opacity: 0, letterSpacing: '2em', duration: 1.2, delay: 0.3 });
}

function backToLobby() {
  running = false;
  scores = [0, 0, 0];
  pstats = {};
  ['answers', 'draw', 'drawCtl', 'guess', 'music', 'sleigh', 'sleighLive', 'bells' /* CAMPANAS */].forEach((k) => net.remove(`${base}/${k}`));
  show('lobby');
  refreshQuestions(); // otra tanda para la siguiente partida
  publish({ phase: 'lobby' });
}

// ---------- partida ----------
const ROUNDS = {
  quiz: { title: 'PREGUNTAS RELÁMPAGO', run: () => roundQuiz(), ok: () => questions.length > 0 },
  draw: { title: '¡A DIBUJAR!', run: () => roundDraw(drawCtx), ok: () => true },
  mime: { title: '¡MÍMICA!', run: () => roundMime(drawCtx), ok: () => true }, // MÍMICA
  music: { title: '¡LA ORQUESTA!', run: () => roundMusic(drawCtx), ok: () => true },
  sleigh: { title: '¡LOS RENOS DEL POLVORÓN!', run: () => roundSleigh(drawCtx), ok: () => true },
  bells: { title: '¡LA CARRERA DE LAS CAMPANAS!', run: () => roundBells(drawCtx), ok: () => true }, // CAMPANAS
};

// only = id de ronda para probarla directamente (botones "Probar ronda")
async function startGame(only = null) {
  // Si ya hay partida, nada. Antes, Espacio sobre el botón que seguía con el foco (p. ej. 🦌) arrancaba
  // una SEGUNDA partida en paralelo: mensajes duplicados, doble física (tirones) y voces pisándose.
  if (running) return;
  document.activeElement?.blur?.();
  const ids = only ? [only] : Object.keys(ROUNDS).filter((id) => settings.rounds[id]);
  const plan = ids.map((id) => ({ id, ...ROUNDS[id] })).filter((r) => r.ok());
  if (!plan.length) return;
  unlockAudio();
  document.documentElement.requestFullscreen?.().catch(() => {});
  running = true;
  scores = [0, 0, 0];
  pstats = {};
  ledger = [];
  forget(); // frases para los créditos: solo las de esta partida
  if (settings.voice) preload(voiceNames()); // nombres de los que juegan: pocos caracteres y se reutilizan en todos los chistes
  // Preguntas: siempre con la voz del navegador (decisión 2026-12-11: los créditos de ElevenLabs, para los chistes).
  if (settings.rounds.quiz && ids.includes('quiz')) { browserVoiceFor(questions.map((q) => q.q)); notQuote(questions.map((q) => q.q)); }
  await Promise.all(['answers', 'draw', 'drawCtl', 'guess', 'music', 'sleigh', 'sleighLive', 'bells' /* CAMPANAS */].map((k) => net.remove(`${base}/${k}`)));

  for (let r = 0; r < plan.length && running; r++) {
    skipRound = false;
    ledger.push({ id: plan[r].id, title: plan[r].title, players: {} });
    await waitPlayers();
    await intro(`RONDA ${r + 1}`, plan[r].title, { big: r > 0 });
    await plan[r].run();
    skipRound = false;
    if (!running) break;
    await runTally(tallyCtx, ledger[r], r + 1);
    if (running) await pauseForSpace(plan[r + 1]?.title);
  }
  if (running) await showFinal();
}

// Puntos de un jugador en la ronda en curso: suman a su equipo y quedan apuntados para el recuento.
// why = motivo ('ok', 'fail', 'fast'…) para elegir su título; note = texto del aviso flotante (null = sin aviso).
function award(pid, pts, why = '', note = '') {
  const p = players[pid];
  const round = ledger[ledger.length - 1];
  if (!p || !round || !pts) return;
  scores[p.team] += pts;
  const r = (round.players[pid] ??= { n: p.name, t: p.team, pts: 0, why: {} });
  r.pts += pts;
  if (why) r.why[why] = (r.why[why] || 0) + 1;
  if (note !== null) pop(p.name, pts, TEAMS[p.team].color, note);
}
// Los que han jugado la ronda sin sumar ni restar también salen en el recuento (con su 0).
function joinRound(pid) {
  const p = players[pid];
  const round = ledger[ledger.length - 1];
  if (p && round) round.players[pid] ??= { n: p.name, t: p.team, pts: 0, why: {} };
}

// Entre rondas: el presentador decide cuándo seguir (Espacio). En los tests sigue solo.
async function pauseForSpace(next) {
  publish({ phase: 'pause', next: next || '', scores: scores.slice(0, settings.teams) });
  $('#tHint').innerHTML = `⏸️ Pulsa <b>ESPACIO</b> cuando estéis listos · ${next ? `siguiente: ${esc(next)}` : '¡el gran final!'}`;
  gsap.fromTo('#tHint', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4 });
  if (FAST < 1) { await sleep(1500); return; }
  await new Promise((res) => { skipFn = () => { skipFn = null; res(); }; });
  $('#tHint').innerHTML = '';
}

async function roundQuiz() {
  for (let i = 0; i < questions.length && running && !skipRound; i++) {
    await waitPlayers(); // solo la pausa manual: en las preguntas no se espera a nadie
    if (FAST === 1) markPlayed([questions[i]]); // al lanzarla: cuenta aunque la partida se corte
    await playQuestion(i);
    if (!running || skipRound) return;
    if ((i + 1) % BOARD_EVERY === 0 && i < questions.length - 1) await showBoard(false); // tras la última, el recuento
  }
}

// Contexto que se pasa a las rondas en módulos aparte
const drawCtx = {
  net, base, publish, settings, FAST, $, show, wait, sleep, sfx, intro,
  speak: (t) => speak(t, settings.voice),
  waitPlayers: (ids) => waitPlayers(ids),
  activePlayers: () => activePlayers(),
  award: (pid, pts, why, note) => award(pid, pts, why, note),
  joinRound: (pid) => joinRound(pid),
  pop: (name, pts, color, note) => pop(name, pts, color, note),
  isRunning: () => running && !skipRound,
  setSkip: (fn) => { skipFn = fn; },
  renderMiniScores: (sel) => renderMiniScores(sel),
  avatar: (pid) => avatar(pid),
  photo: (pid) => photos[pid] || null, // data URL de la foto (o null)
  showJoke: (sel, jokes) => showJoke(sel, jokes),
  get phrases() { return customPhrases; },
};
const tallyCtx = {
  $, show, publish, sleep, sfx, settings, FAST, get scores() { return scores; }, avatar: (pid) => avatar(pid),
  speak: (t) => speak(t, settings.voice), // → promesa (se cumple al acabar de hablar)
  waitSpace: (what) => waitSpace(what),
  setSkip: (fn) => { skipFn = fn; }, // Espacio mientras habla → "Vale, me callo" (tally.js)
  stop: () => stopVoice(),
};
// Pausa del recuento hasta que el presentador pulse Espacio (en los tests sigue solo).
async function waitSpace(what = 'seguir') {
  $('#tHint').innerHTML = `⏸️ Pulsa <b>ESPACIO</b> para ${esc(what)}`;
  gsap.fromTo('#tHint', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4 });
  if (FAST < 1) await sleep(1500);
  else await new Promise((res) => { skipFn = () => { skipFn = null; res(); }; });
  $('#tHint').innerHTML = '';
}

// Cortinilla. big = anuncio "a bombo y platillo" de una ronda nueva; color = turno de equipo.
// team: índice de equipo → enseña las caras de sus miembros debajo del título (turnos de equipo)
// say: lo que dice el presentador (por defecto, el rótulo tal cual)
async function intro(kicker, title, { big = false, color = null, team = null, say = null } = {}) {
  const el = $('#intro');
  $('#introFaces')?.remove();
  el.style.setProperty('--intro-c', color || 'var(--cream)');
  el.classList.add('on');
  if (big) {
    publish({ phase: 'intro', kicker: '¡ATENCIÓN!', title: '¡SIGUIENTE RONDA!' });
    $('#introKicker').textContent = '¡ATENCIÓN!';
    $('#introTitle').textContent = '¡SIGUIENTE RONDA!';
    sfx.drumroll(2.2);
    speak('¡Atención, atención! ¡Siguiente ronda!', settings.voice);
    await gsap.fromTo(el, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(150% at 50% 50%)', duration: 0.6, ease: 'power3.in' });
    gsap.fromTo('#introTitle', { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)' });
    gsap.fromTo('#introTitle', { x: -8 }, { x: 8, duration: 0.06, repeat: 25, yoyo: true, ease: 'none' });
    await sleep(2400);
    sfx.fanfare();
    window.confetti?.({ particleCount: 200, spread: 120, origin: { y: 0.6 } });
  }
  publish({ phase: 'intro', kicker, title });
  $('#introKicker').textContent = kicker;
  $('#introTitle').textContent = title;
  if (team !== null) {
    const list = activePlayers().filter(([, p]) => p.team === team);
    if (list.length) {
      $('#introTitle').insertAdjacentHTML('afterend', `<div class="intro-faces" id="introFaces">${list.map(([id, p]) => `<figure>${avatar(id)}<figcaption>${esc(p.name)}</figcaption></figure>`).join('')}</div>`);
      gsap.from('#introFaces figure', { y: 80, scale: 0.3, opacity: 0, stagger: 0.08, duration: 0.5, delay: 0.9, ease: 'back.out(2)' });
    }
  }
  sfx.whoosh();
  speak(say || `${kicker}. ${title}`, settings.voice);
  const tl = gsap.timeline();
  tl.fromTo(el, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(150% at 50% 50%)', duration: 0.7, ease: 'power3.in' })
    .from('#introKicker', { y: 60, opacity: 0, duration: 0.4 })
    .from('#introTitle', { scale: 4, rotation: -12, opacity: 0, duration: 0.9, ease: 'elastic.out(1, 0.5)' }, '-=0.1');
  await wait(3200);
  await gsap.to(el, { clipPath: 'circle(0% at 50% 50%)', duration: 0.5, ease: 'power3.in' });
  el.classList.remove('on');
}

// Marcador de arriba en todas las rondas: puntos y, al lado, las caras de quienes forman cada equipo.
function renderMiniScores(sel = '#miniScores') {
  $(sel).innerHTML = TEAMS.slice(0, settings.teams).map((t, ti) => {
    const faces = activePlayers().filter(([, p]) => p.team === ti).map(([pid]) => avatar(pid, 'face')).join('');
    return `<span class="chip" style="--c:${t.color}">${faces ? `<span class="faces">${faces}</span>` : ''}${t.emoji} ${scores[ti]}</span>`;
  }).join('');
}

async function playQuestion(i) {
  const raw = questions[i];
  const order = shuffle([0, 1, 2, 3]);
  const options = order.map((k) => raw.options[k]);
  const correct = order.indexOf(raw.correct);
  const limitMs = Math.round(settings.seconds * 1000 * (FAST < 1 ? 0.4 : 1)); // en tests, margen para el simulador
  const excluded = []; // decisión: los protagonistas de las personales también juegan y puntúan ("about" solo marca la pregunta como personal)
  const common = { i, total: questions.length, text: raw.q, excluded };

  // 1) pregunta + lectura
  show('stage');
  renderMiniScores();
  $('#qCounter').textContent = `Pregunta ${i + 1} / ${questions.length}`;
  $('#qText').textContent = raw.q;
  $('#answers').innerHTML = '';
  $('#answered').innerHTML = '';
  $('#fastest').innerHTML = '';
  $('#joke').innerHTML = '';
  $('#answered').style.display = '';
  gsap.set('#fuseBar', { width: '100%' });
  $('#fuse').classList.remove('on');
  publish({ phase: 'question', ...common });
  sfx.whoosh();
  gsap.fromTo('#qcard', { y: -400, rotation: -6, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: 0.9, ease: 'back.out(1.6)' });
  speak(raw.q, settings.voice);
  for (let s = Math.round(READ_MS / 1000); s > 0; s--) {
    const cd = $('#countdown');
    cd.textContent = s;
    gsap.fromTo(cd, { scale: 2.2, opacity: 1 }, { scale: 0.6, opacity: 0, duration: 0.95, ease: 'power2.in' });
    sfx.tick();
    await sleep(1000);
  }

  // 2) respuestas
  $('#answers').innerHTML = options.map((o, k) => `
    <div class="ans" style="--c:${OPTIONS[k].color}" data-k="${k}">
      <span class="shape">${OPTIONS[k].shape}</span><span class="txt">${esc(o)}</span><span class="count"></span>
    </div>`).join('');
  publish({ phase: 'answer', ...common, options, limitMs });
  sfx.go();
  gsap.from('.ans', { scale: 0, rotation: () => gsap.utils.random(-20, 20), duration: 0.5, stagger: 0.06, ease: 'back.out(2)' });
  const answers = await collectAnswers(i, limitMs, excluded);

  // 3) revelación
  $('#fuse').classList.remove('on');
  sfx.drumroll(1.2);
  await sleep(1200);
  const { results, deltas, fastest, ranking } = score(answers, correct, limitMs, excluded);
  for (const [id, r] of Object.entries(results)) { joinRound(id); award(id, r.pts, r.ok ? (r.fast ? 'fast' : 'ok') : 'fail', null); }
  // Comentario del presentador solo en ~1 de cada 3 preguntas (2026-12-19: con uno en cada una se hacía lento)
  const jokes = FAST < 1 || Math.random() < 0.35 ? revealJokes(ranking.map((id) => results[id])) : [];
  publish({ phase: 'reveal', ...common, options, limitMs, correct, results, ranking, jokes, deltas, scores: scores.slice(0, settings.teams) });
  renderMiniScores();
  revealAnimation(correct, answers, results);
  await sleep(1300);
  showJoke('#joke', jokes);
  await wait(jokes.length ? 3500 : 2800);
}

function collectAnswers(i, limitMs, excluded) {
  return new Promise((resolve) => {
    let answers = {};
    let done = false;
    let unsub = null;
    const t0 = performance.now();
    const total = limitMs + 1500; // margen por latencia de red
    $('#fuse').classList.add('on');
    const fuseTween = gsap.to('#fuseBar', { width: '0%', duration: limitMs / 1000, ease: 'none' });
    let lastSec = Math.ceil(limitMs / 1000);
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(iv);
      fuseTween.kill();
      skipFn = null;
      unsub?.();
      resolve(answers);
    };
    const iv = setInterval(() => {
      const el = performance.now() - t0;
      const left = Math.ceil((limitMs - el) / 1000);
      if (left < lastSec && left >= 0) { lastSec = left; if (left <= 3) sfx.tickHard(); }
      if (el > total) finish();
    }, 50);
    skipFn = finish;
    unsub = net.onValue(`${base}/answers/${i}`, (v) => {
      answers = v || {};
      const ids = activePlayers().map(([id]) => id).filter((id) => !excluded.includes(id));
      $('#answered').innerHTML = activePlayers().map(([id, p]) =>
        `<span class="dot ${answers[id] ? 'yes' : ''}" style="--c:${TEAMS[p.team].color}">${esc(p.name)}</span>`).join('');
      if (ids.length && ids.every((id) => answers[id])) setTimeout(finish, 500);
    });
  });
}

// Puntos por acierto según el puesto de llegada (el último valor vale para el 6º y siguientes)
const QUIZ_LADDER = [15, 12, 10, 9, 8, 7];

function score(answers, correct, limitMs, excluded) {
  const results = {};
  const sum = [0, 0, 0];
  const count = [0, 0, 0];
  for (const [id, p] of activePlayers()) {
    if (excluded.includes(id)) continue;
    const a = answers[id];
    const ok = !!a && a.c === correct && a.ms <= limitMs + 300;
    const pts = ok ? 0 : a ? PTS.fail : 0; // aciertos: por orden de llegada (abajo) · fallar −5 · no contestar 0
    results[id] = { n: p.name, t: p.team, c: a?.c ?? null, ms: a?.ms ?? null, ok, pts };
    const st = (pstats[id] ??= { n: p.name, t: p.team, pts: 0, ok: 0, q: 0 });
    Object.assign(st, { n: p.name, t: p.team, pts: st.pts + pts, ok: st.ok + (ok ? 1 : 0), q: st.q + 1 });
    sum[p.team] += pts;
    count[p.team] += 1;
  }
  const fastest = Object.entries(results).filter(([, r]) => r.ok).sort((a, b) => a[1].ms - b[1].ms).slice(0, 5);
  // Escalera por orden de llegada entre TODOS los que aciertan (de cualquier equipo): 1º +15 ⚡, 2º +12, 3º +10…
  Object.entries(results).filter(([, r]) => r.ok).sort((a, b) => a[1].ms - b[1].ms).forEach(([id, r], k) => {
    const pts = QUIZ_LADDER[Math.min(k, QUIZ_LADDER.length - 1)];
    r.pts = pts;
    r.fast = k === 0;
    pstats[id].pts += pts;
    sum[r.t] += pts;
  });
  const deltas = TEAMS.slice(0, settings.teams).map((_, ti) => sum[ti]);
  // ranking completo: aciertos por velocidad, luego fallos por velocidad, luego sin respuesta
  const tier = (r) => (r.ok ? 0 : r.c !== null ? 1 : 2);
  const ranking = Object.keys(results).sort((a, b) => tier(results[a]) - tier(results[b]) || (results[a].ms ?? 0) - (results[b].ms ?? 0));
  return { results, deltas, fastest, ranking };
}

// Con voz activada el presentador lo dice y basta: sin bocadillo de texto en la pantalla.
function showJoke(sel, jokes) {
  if (!jokes?.length) return;
  $('#answered').style.display = 'none';
  if (settings.voice) { $(sel).innerHTML = ''; speak(jokes, true); return; }
  const el = $(sel);
  el.innerHTML = `<span class="mic">🎙️</span><div>${jokes.map((j) => `<p>${esc(j)}</p>`).join('')}</div>`;
  gsap.fromTo(el, { scale: 0.3, opacity: 0, rotation: -4 }, { scale: 1, opacity: 1, rotation: 0, duration: 0.6, ease: 'back.out(2)' });
  speak(jokes, settings.voice);
}

function revealAnimation(correct, answers, results) {
  const scored = Object.values(results).filter((r) => r.pts).sort((a, b) => b.pts - a.pts || (a.ms ?? 0) - (b.ms ?? 0));
  const counts = [0, 0, 0, 0];
  Object.values(answers).forEach((a) => { if (a.c >= 0 && a.c < 4) counts[a.c]++; });
  document.querySelectorAll('.ans').forEach((el) => {
    const k = Number(el.dataset.k);
    el.querySelector('.count').textContent = counts[k] ? `×${counts[k]}` : '';
    if (k === correct) {
      el.classList.add('win');
      gsap.fromTo(el, { scale: 1 }, { scale: 1.07, duration: 0.35, yoyo: true, repeat: 3, ease: 'power1.inOut' });
    } else {
      gsap.to(el, { opacity: 0.22, scale: 0.92, filter: 'grayscale(1)', duration: 0.4 });
    }
  });
  if (scored.some((r) => r.ok)) {
    sfx.correct();
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.7 } });
  } else sfx.wrong();
  // Puntos de cada uno: escalera por orden de acierto (QUIZ_LADDER) · −5 fallo. De vez en cuando, una pulla al que resta.
  const shown = scored.slice(0, 9);
  const loser = shown.filter((r) => r.pts < 0);
  const joke = loser.length && !settings.voice ? maybeJoke(loser[Math.floor(Math.random() * loser.length)].n) : null;
  $('#fastest').innerHTML = (shown.length ? '<h4>🧮 Puntos</h4>' : '<h4 class="nobody">Nadie ha contestado 🙈</h4>')
    + shown.map((r) => `<div class="fast-row ${r.pts < 0 ? 'neg' : ''}" style="--c:${TEAMS[r.t].color}"><b>${r.fast ? '⚡' : r.ok ? '✔' : '✗'}</b><span>${esc(r.n)}</span><em>${r.ok ? fmtMs(r.ms) : ''}</em><i>${sign(r.pts)}</i></div>`).join('')
    + (scored.length > shown.length ? `<div class="fast-more">y ${scored.length - shown.length} más…</div>` : '')
    + (joke ? `<div class="fast-joke">🎙️ ${esc(joke)}</div>` : '');
  gsap.from('.fast-row, #fastest h4, .fast-joke', { x: 300, opacity: 0, stagger: 0.1, duration: 0.45, ease: 'back.out(1.5)', delay: 0.3 });
}

async function showBoard(isLast) {
  const teams = TEAMS.slice(0, settings.teams);
  const joke = Math.random() < 0.5 ? scoresJoke(teams.map((t, ti) => ({ name: t.name, score: scores[ti] }))) : '';
  publish({ phase: 'scores', scores: scores.slice(0, settings.teams), last: isLast, joke });
  show('board');
  $('#boardJoke').innerHTML = '';
  const max = Math.max(1, ...scores.slice(0, settings.teams));
  const top = Math.max(...scores.slice(0, settings.teams));
  clearPops();
  $('#podium').innerHTML = teams.map((t, ti) => `
    <div class="col" style="--c:${t.color}">
      <div class="crown">${scores[ti] === top && top > 0 ? '👑' : ''}</div>
      <div class="num" data-v="${scores[ti]}">0</div>
      <div class="bar"><span class="emoji">${t.emoji}</span></div>
      <div class="name">${esc(t.name)}</div>
    </div>`).join('');
  document.querySelectorAll('#podium .col').forEach((col, ti) => {
    const bar = col.querySelector('.bar');
    const num = col.querySelector('.num');
    const obj = { v: 0 };
    gsap.fromTo(bar, { height: '4%' }, { height: `${8 + 82 * (Math.max(0, scores[ti]) / max)}%`, duration: 1.4, ease: 'elastic.out(1, 0.6)', delay: ti * 0.15 });
    gsap.to(obj, { v: scores[ti], duration: 1.2, delay: ti * 0.15, onUpdate: () => { num.textContent = Math.round(obj.v); } });
  });
  gsap.from('.crown', { y: -100, opacity: 0, duration: 0.8, delay: 1.2, ease: 'bounce.out' });
  renderUseless();
  sfx.drumroll(1.2);
  await sleep(1500);
  showJoke('#boardJoke', joke ? [joke] : []);
  await wait(4000);
}

// Ranking de inútiles: los jugadores con menos puntos acumulados en las preguntas (el peor arriba).
function renderUseless() {
  const el = $('#useless');
  const rows = Object.values(pstats).filter((r) => r.t < settings.teams).sort((a, b) => a.pts - b.pts || a.ok - b.ok).slice(0, 6);
  if (!rows.length) { el.innerHTML = ''; el.classList.remove('on'); return; }
  const medal = ['💩', '🐌', '🥔'];
  el.classList.add('on');
  el.innerHTML = `<h4>🏆 Ranking de inútiles</h4>` + rows.map((r, k) => `
    <div class="u-row" style="--c:${TEAMS[r.t].color}"><b>${medal[k] || k + 1}</b><span>${esc(r.n)}</span><em>${r.ok}/${r.q} ✔</em><i>${r.pts}</i></div>`).join('');
  gsap.from('#useless .u-row', { x: 200, opacity: 0, stagger: 0.1, duration: 0.45, ease: 'back.out(1.5)', delay: 0.6 });
}

// Gran final: lo mejor y lo peor de cada ronda, la suma de todas y el podio a bombo y platillo.
async function showFinal() {
  await runFinal(tallyCtx, ledger);
  if (!running) return;
  const s = scores.slice(0, settings.teams);
  const top = Math.max(...s);
  const winners = s.map((v, i) => (v === top ? i : -1)).filter((i) => i >= 0);
  const losers = s.map((_, i) => i).filter((i) => !winners.includes(i));
  const finalJoke = losers.length ? loserJoke(losers.map((i) => TEAMS[i].name).join(' y ')) : '';
  publish({ phase: 'final', scores: s, winners, joke: finalJoke });
  $('#finalJoke').textContent = '';
  show('final');
  $('#winner').innerHTML = winners.length > 1
    ? '¡EMPATE!'
    : `<span style="color:${TEAMS[winners[0]].color}">${TEAMS[winners[0]].emoji} ${esc(TEAMS[winners[0]].name)}</span>`;
  // podio: cada equipo en SU sitio de siempre (mismo orden que el marcador y el recuento; antes el ganador iba al
  // centro y con 2 equipos las barras cambiaban de lado y confundían). El ganador, más alto y con corona.
  const order = s.map((_, i) => i);
  $('#finalScores').innerHTML = order.map((i) => {
    const win = winners.includes(i);
    return `<div class="fs ${win ? 'win' : 'lose'}" style="--c:${TEAMS[i].color}">
      <div class="fs-who">${win ? '<span class="fs-crown">👑</span>' : '<span class="fs-tag">PERDEDORES</span>'}<span>${TEAMS[i].emoji} ${esc(TEAMS[i].name)}</span></div>
      <div class="fs-step"><b>${s[i]}</b><small>${win ? '1º' : `${s.filter((v) => v > s[i]).length + 1}º`}</small></div></div>`;
  }).join('');
  sfx.drumroll(2);
  gsap.from('.fs.lose', { y: 300, opacity: 0, duration: 0.7, stagger: 0.2, ease: 'power2.out' });
  gsap.from('.fs.win .fs-step', { height: 0, duration: 1.6, delay: 0.6, ease: 'elastic.out(1, 0.6)' });
  await sleep(2000);
  sfx.fanfare();
  gsap.from('#winner', { scale: 0, rotation: 720, duration: 1.2, ease: 'back.out(1.4)' });
  gsap.from('.fs-crown', { y: -200, opacity: 0, duration: 1, ease: 'bounce.out' });
  speak([winners.length > 1 ? '¡Empate!' : `¡Ganan ${TEAMS[winners[0]].name}!`, finalJoke], settings.voice);
  await sleep(1500);
  $('#finalJoke').textContent = finalJoke;
  gsap.from('#finalJoke', { opacity: 0, y: 30 });
  gsap.fromTo('.fs.lose', { rotation: 0 }, { rotation: -4, duration: 0.5, ease: 'bounce.out' });
  const end = Date.now() + 7000;
  (function frame() {
    confetti({ particleCount: 7, angle: 60, spread: 60, origin: { x: 0 } });
    confetti({ particleCount: 7, angle: 120, spread: 60, origin: { x: 1 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
  setTimeout(() => confetti({ particleCount: 250, spread: 160, origin: { y: 0.4 } }), 1200);
  // y los créditos, como en el cine (Espacio: antes / salta al FIN)
  await wait(10000);
  if (running) {
    publish({ phase: 'credits', scores: s, winners });
    const cast = activePlayers().map(([pid, p]) => ({ pid, n: p.name, t: p.team }));
    await runCredits({ avatar: (pid) => avatar(pid), wait, sleep, FAST }, { players: cast, ledger, winners, teams: TEAMS.slice(0, settings.teams) });
  }
  running = false;
}

window.__lc = { get scores() { return scores; }, get ledger() { return ledger; } }; // depuración (consola)
initLobby();
