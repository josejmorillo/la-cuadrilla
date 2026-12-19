// Mando de "La Carrera de las Campanas": 4 campanas grandes en el móvil. En bells-ready se pueden probar;
// en bells-watch se iluminan solas siguiendo el patrón (a la hora común, sin sonido: suena la tele);
// en bells-play el jugador lo repite: cada toque suena en el móvil; al primer fallo, o al completar el patrón,
// se manda rooms/R/bells/<key>/<pid> = { taps, ms } (ms desde que se enseñan las campanas, medido aquí).
// Monta su propio HTML/CSS: play.html no necesita cambios.
import { TEAMS, esc } from './common.js';
import { BELLS, bellSvg } from './bells-core.js?v=20261219d';
import { createBellAudio } from './bells-audio.js?v=20261219d';
import { serverClock } from './sleigh-core.js';

let mounted = false;
let audio = null;
let clock = null;
let cur = null; // { key, mode, taps, sent, shownAt, timers }
const $ = (s) => document.querySelector(s);
const hearts = (n) => '❤️'.repeat(Math.max(0, n || 0));
const fmtS = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

function mount() {
  if (mounted) return;
  mounted = true;
  if (!document.querySelector('link[href*="css/bells.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/bells.css?v=20261219d';
    document.head.appendChild(l);
  }
  document.body.insertAdjacentHTML('beforeend', `
    <section id="vBells" class="pv bells-v">
      <p class="bp-top" id="bpTop"></p>
      <p class="bp-status" id="bpStatus"></p>
      <div class="bp-dots" id="bpDots"></div>
      <div class="bp-grid" id="bpGrid">${BELLS.map((b, i) => `<button class="bp-bell" data-i="${i}" style="--bc:${b.color}" aria-label="Campana ${b.name}">${bellSvg(b.color)}</button>`).join('')}</div>
      <div class="bp-time"><i id="bpBar"></i></div>
    </section>`);
  $('#bpGrid').addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.bp-bell');
    if (!btn) return;
    e.preventDefault();
    tap(Number(btn.dataset.i));
  });
}

function light(i, ms = 320) {
  const el = document.querySelector(`.bp-bell[data-i="${i}"]`);
  if (!el) return;
  el.classList.add('lit');
  el.querySelector('svg').animate([{ rotate: '0deg' }, { rotate: '-14deg' }, { rotate: '10deg' }, { rotate: '0deg' }], { duration: 420, easing: 'ease-out' });
  setTimeout(() => el.classList.remove('lit'), ms);
}
const setDots = (n, on, bad = false) => {
  $('#bpDots').innerHTML = Array.from({ length: n }, (_, j) => `<i class="${j < on ? 'on' : ''} ${bad && j === on - 1 ? 'bad' : ''}"></i>`).join('');
};
const status = (html) => { $('#bpStatus').innerHTML = html; };

export function stopBellsPad() {
  cur?.timers.forEach(clearTimeout);
  cur?.bar?.kill?.();
  cur = null;
}

let ctxRef = null; // { state, pid, net, base }
function tap(i) {
  audio ??= createBellAudio({ volume: 0.7 });
  audio.resume();
  if (!cur || cur.mode === 'watch') return;
  if (cur.mode === 'free') { audio.ring(i); light(i); return; }
  if (cur.mode !== 'play' || cur.sent) return;
  const { state, pid, net, base } = ctxRef;
  const seq = Object.values(state.pat || {});
  cur.taps.push(i);
  const j = cur.taps.length - 1;
  const ms = Math.max(0, Math.round(performance.now() - cur.shownAt));
  if (seq[j] !== i) {
    audio.clunk();
    navigator.vibrate?.([80, 40, 160]);
    const el = document.querySelector(`.bp-bell[data-i="${i}"]`);
    el?.animate([{ translate: '0' }, { translate: '-10px' }, { translate: '10px' }, { translate: '0' }], { duration: 260, iterations: 2 });
    setDots(seq.length, cur.taps.length, true);
    return send(net, base, state.key, pid, ms, `💥 <b>¡Campana equivocada!</b><br>¡Pierdes una vida!`);
  }
  audio.ring(i);
  light(i);
  setDots(seq.length, cur.taps.length);
  if (cur.taps.length === seq.length) send(net, base, state.key, pid, ms, `✅ <b>¡Clavado!</b> ${fmtS(ms)}<br>Espera al resto…`);
}

function send(net, base, key, pid, ms, text) {
  cur.sent = { ms, text };
  cur.bar?.kill?.();
  net.set(`${base}/bells/${key}/${pid}`, { taps: [...cur.taps], ms });
  document.body.classList.add('bp-sent');
  status(text);
}

export function renderBellsPhase({ state, pid, me, net, base, msg, view }) {
  mount();
  ctxRef = { state, pid, net, base };
  const alive = !!state.alive?.[pid];
  const team = TEAMS[me.team] || TEAMS[0];
  const hitoTxt = state.hitos ? `Patrón ${(state.hito ?? 0) + 1} de ${state.hitos}` : '';
  const myLives = hearts(state.lives?.[pid]);
  switch (state.phase) {
    case 'bells-ready': {
      if (!alive) { stopBellsPad(); return msg('🔔', 'Hoy vas de público', 'Has llegado tarde a la carrera… anima a los tuyos'); }
      if (cur?.key !== `ready${state.turnId}`) {
        stopBellsPad();
        cur = { key: `ready${state.turnId}`, mode: 'free', taps: [], timers: [] };
      }
      $('#bpTop').textContent = `🔔 La carrera de las campanas · ${team.emoji} · ${myLives}`;
      status(`📱 <b>¡Prueba las campanas!</b><br>Cada una suena distinta · tienes ${myLives}`);
      $('#bpDots').innerHTML = '';
      $('#bpBar').style.width = '0';
      document.body.classList.remove('bp-sent', 'bp-watch');
      return view('vBells');
    }
    case 'bells-watch': {
      if (!alive) { stopBellsPad(); return crashedMsg(state, pid, msg); }
      if (cur?.key !== `w${state.key}`) {
        stopBellsPad();
        cur = { key: `w${state.key}`, mode: 'watch', taps: [], timers: [] };
        clock ??= serverClock(net);
        const seq = Object.values(state.pat || {});
        const lead = state.startAt - clock.now();
        seq.forEach((b, j) => cur.timers.push(setTimeout(() => { light(b, state.step * 0.75); setDots(seq.length, j + 1); }, Math.max(0, lead + j * state.step))));
        setDots(seq.length, 0);
      }
      $('#bpTop').textContent = `🔔 ${hitoTxt} · ${state.n} 🔔 · ${myLives}`;
      status('👀 <b>¡Mira y escucha!</b><br>Memoriza el patrón');
      $('#bpBar').style.width = '0';
      document.body.classList.remove('bp-sent');
      document.body.classList.add('bp-watch');
      return view('vBells');
    }
    case 'bells-play': {
      if (!alive) { stopBellsPad(); return crashedMsg(state, pid, msg); }
      document.body.classList.remove('bp-watch');
      if (cur?.key !== `p${state.key}`) {
        stopBellsPad();
        cur = { key: `p${state.key}`, mode: 'play', taps: [], timers: [], sent: null, shownAt: performance.now() };
        const at = cur.shownAt;
        requestAnimationFrame(() => requestAnimationFrame(() => { if (cur?.shownAt === at) cur.shownAt = performance.now(); }));
        document.body.classList.remove('bp-sent');
        setDots(state.n, 0);
        status('🎶 <b>¡Tu turno!</b><br>Repite el patrón');
        cur.bar = window.gsap?.fromTo('#bpBar', { width: '100%' }, { width: '0%', duration: (state.limitMs || 8000) / 1000, ease: 'none' });
        cur.timers.push(setTimeout(() => { if (cur && !cur.sent && cur.mode === 'play') { cur.mode = 'over'; status('⏰ <b>¡Se acabó el tiempo!</b>'); } }, state.limitMs || 8000));
      }
      $('#bpTop').textContent = `🔔 ${hitoTxt} · ${state.n} 🔔 · ${myLives}`;
      return view('vBells');
    }
    case 'bells-result': {
      stopBellsPad();
      document.body.classList.remove('bp-sent', 'bp-watch');
      const r = state.results?.[pid];
      if (!r) return crashedMsg(state, pid, msg);
      if (r.ok) {
        const medal = r.rank === 1 ? '⚡ ¡El más rápido!' : `${r.rank}º en terminar`;
        return msg(r.meta ? '🏆' : '🔔', r.meta ? '¡Has llegado a la meta!' : '¡Avanzas un hito!', `${fmtS(r.ms)} · ${medal}<br><span class="ms">+${r.pts}</span>`);
      }
      const why = r.tried ? 'Campana equivocada' : 'Se te acabó el tiempo';
      if (r.lives > 0) return msg('💔', '¡Pierdes una vida!', `${why} · te quedas atrás<br>Te queda${r.lives > 1 ? 'n' : ''} ${hearts(r.lives)}`);
      return msg('💥', '¡Te has estrellado!', `${why} · sin vidas<br>Ahora a mirar desde la cuneta`);
    }
    case 'bells-summary': {
      stopBellsPad();
      document.body.classList.remove('bp-sent', 'bp-watch');
      const list = Object.values(state.ranking || {});
      const k = list.findIndex((x) => x.id === pid);
      if (k < 0) return msg('📺', 'Mira la pantalla');
      const x = list[k];
      const what = `${x.h === state.hitos ? '🏆 Meta' : x.h ? `${x.h} hito${x.h > 1 ? 's' : ''}` : 'Ni un hito'} · ${x.lv > 0 ? hearts(x.lv) : '💥'}`;
      return msg(k === 0 ? '🥇' : k === 1 ? '🥈' : k === 2 ? '🥉' : '🔔', `${k + 1}º de ${list.length}`, `${what}${x.h ? ` · ${fmtS(x.ms)}` : ''}<br><span class="ms">+${x.pts}</span>`);
    }
    default:
      return msg('📺', 'Mira la pantalla');
  }
}

// Gancho para los tests: tocar una campana y leer el estado que ve el móvil
if (typeof window !== 'undefined') window.__lcBells = { tap: (i) => tap(i), state: () => ctxRef?.state || null };

function crashedMsg(state, pid, msg) {
  return msg('💥', 'Estás en la cuneta', `Te estrellaste por el camino · mira la carrera en la pantalla<br><small>${esc(state.hitos ? `Siguen ${Object.keys(state.alive || {}).length}` : '')}</small>`);
}
