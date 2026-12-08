// Mando de "Los Renos del Polvorón": cada móvil es un reno (o varios si el equipo es de 1-2). Botón gigante:
// mantener pulsado = pedo; el depósito se vacía mientras dura. Como el trineo gira, no hay flecha: cada uno
// busca su nombre en la pantalla. Cada reno tiene su propio timbre de pedo. Manda por reno
// rooms/R/sleigh/<turnId>/<pid>/k<n> = { on, ms } y escucha rooms/R/sleighLive/t<equipo>.
// Monta su propio HTML/CSS: play.html no necesita cambios.
import { TEAMS, esc } from './common.js';
import { CFG, serverClock } from './sleigh-core.js';
import { createFartAudio, toneOf } from './sleigh-audio.js';

let mounted = false;
let session = null;
let audio = null;
const $ = (s) => document.querySelector(s);
const MUTE_KEY = 'lc-fart-mute';

function mount() {
  if (mounted) return;
  mounted = true;
  if (!document.querySelector('link[href$="css/sleigh.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/sleigh.css';
    document.head.appendChild(l);
  }
  document.body.insertAdjacentHTML('beforeend', `
    <section id="vSleigh" class="pv sleigh-v">
      <div class="sp-top"><span id="spLives"></span><span class="sp-prog"><i id="spProg"></i></span><button class="sp-mute" id="spMute" aria-label="Sonido de pedos"></button></div>
      <p class="sp-role" id="spRole"></p>
      <p class="sp-status" id="spStatus"></p>
      <div class="sp-btns" id="spBtns"></div>
    </section>`);
}

export function stopSleighPad() {
  session?.stop();
  session = null;
}

export function renderSleighPhase({ state, pid, me, net, base, msg, view }) {
  mount();
  const t = TEAMS[me.team] || TEAMS[0];
  const list = Object.values(state.reindeer?.[`t${me.team}`] || {});
  const my = list.filter((r) => r.pid === pid);
  switch (state.phase) {
    case 'sleigh-ready':
    case 'sleigh-play':
      if (!my.length) { stopSleighPad(); return msg('🦌', 'Hoy vas de público', 'Has llegado tarde al trineo… anima a tu equipo'); }
      if (session?.key !== state.turnId) {
        stopSleighPad();
        session = startPad({ state, pid, me, t, list, my, net, base });
      }
      session.setPhase(state.phase);
      return view('vSleigh');
    case 'sleigh-summary': {
      stopSleighPad();
      const res = Object.values(state.results || {}).sort((a, b) => b.pts - a.pts);
      const mine = state.results?.[`t${me.team}`];
      const aw = Object.values(state.awards || {}).find((a) => a.pid === pid);
      const n = state.farts?.[pid] || 0;
      if (!mine) return msg('📺', 'Mira la pantalla');
      const head = mine.st === 'done' ? `🏁 En meta en ${String(mine.time).replace('.', ',')} s` : mine.st === 'dead' ? `💀 Estampados al ${mine.pct}%` : `⏱️ Tiempo agotado al ${mine.pct}%`;
      const rows = res.map((r) => { const T = TEAMS[r.ti]; return `<span class="sp-row ${r.ti === me.team ? 'me' : ''}" style="--c:${T.color}">${T.emoji} <b>${esc(T.name)}</b> · ${r.pts} pts</span>`; }).join('');
      const jokes = [aw?.line, state.joke].filter(Boolean).map((j) => `<span class="sp-joke">🎙️ ${esc(j)}</span>`).join('');
      return msg(aw ? aw.icon : mine.st === 'done' ? '🏁' : '💀', aw ? aw.title : `${t.name}: ${mine.pts} puntos`,
        `${head}<br>Tu pedo: <b>${String(n).replace('.', ',')} s</b> 💨${aw ? `<br>${esc(t.name)}: ${mine.pts} puntos` : ''}<span class="sp-list">${rows}</span>${jokes}`);
    }
    default:
      return null;
  }
}

function startPad({ state, pid, me, t, list, my, net, base }) {
  const turnId = state.turnId;
  const drain = state.drain || CFG.gasDrain;
  const regen = state.regen || CFG.gasRegen;
  const minPuff = state.minPuff || CFG.minPuff;
  const maxHold = state.maxHold || CFG.maxHold;
  const mode = state.fart || 'all'; // all | low | screen | off (lo elige la pantalla en el lobby)
  const baseVol = mode === 'all' ? 0.35 : mode === 'low' ? 0.12 : 0;
  const gas = my.map(() => 1);
  const totalMs = my.map(() => 0); // ms de pedo acumulados por reno (lo que se manda)
  const press = my.map(() => null); // { t0, voice } mientras se mantiene pulsado
  let phase = state.phase;
  let live = { l: state.lives || 3, p: 0, st: 'ready', f: 0 };
  let statusUntil = 0;

  // sonido: volumen según el ajuste de la pantalla + silencio local (🔇) guardado en el móvil
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  const vol = () => (muted ? 0 : baseVol);
  const getAudio = () => { audio ??= createFartAudio({ volume: vol() }); audio.setVolume(vol()); return audio; };
  const muteBtn = $('#spMute');
  const paintMute = () => { muteBtn.textContent = !baseVol ? '🔇' : muted ? '🔇' : '🔊'; muteBtn.disabled = !baseVol; };
  muteBtn.onclick = () => { muted = !muted; localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); paintMute(); getAudio(); };
  paintMute();

  const tones = my.map((r) => toneOf(r.tone ?? 0));
  $('#spRole').innerHTML = (my.length === 1
    ? `Eres <b>${esc(my[0].name)}</b> 🦌 — busca tu nombre en el trineo de la pantalla`
    : `Llevas <b>${my.length} renos</b> (${my.map((r) => esc(r.name)).join(', ')}) — búscalos en la pantalla`)
    + `<br><small>Tu pedo suena a ${tones.map((x) => `${x.e} ${x.n}`).join(' · ')}</small>`;
  const btns = $('#spBtns');
  btns.style.setProperty('--n', my.length);
  btns.innerHTML = my.map((r, i) => `<button class="sp-btn" data-i="${i}" style="--c:${t.color}"><span class="sp-gas"></span><span class="sp-arrow">${tones[i].e}</span><span class="sp-lbl">¡PEDO!</span><span class="sp-hint">${my.length > 1 ? esc(r.name) : 'mantén pulsado'}</span></button>`).join('');
  btns.classList.toggle('multi', my.length > 1);
  const btnEls = [...btns.querySelectorAll('.sp-btn')];

  const status = (html, ms = 0) => { $('#spStatus').innerHTML = html; statusUntil = ms ? performance.now() + ms : 0; };
  const baseStatus = () => {
    if (live.st === 'done') return '🏁 ¡En meta! Ya podéis respirar… o no';
    if (live.st === 'dead') return '💀 Sin vidas. El trineo está en el fondo del barranco';
    if (live.st === 'out') return '⏱️ ¡Se acabó el tiempo!';
    if (live.f) return '💥 ¡Estampados! Volvéis enseguida…';
    return phase === 'sleigh-ready' ? '🧪 Calentamiento: ¡prueba tu pedo! (no cuenta)' : '🛷 ¡Coordinaos! Mira la pantalla';
  };
  const canFart = () => !(live.st === 'dead' || live.st === 'done' || live.st === 'out' || live.f);
  const clock = serverClock(net);
  // at = hora común del toque: la pantalla mide cuánto tarda en llegar (latencia de red)
  const send = (i, on) => net.set(`${base}/sleigh/${turnId}/${pid}/k${my[i].k}`, { on: on ? 1 : 0, ms: Math.round(totalMs[i]), at: Math.round(clock.now()) });

  function down(i) {
    if (!btnEls[i] || press[i]) return false;
    if (!canFart()) { if (live.f) status('💥 ¡Espera, que estáis en el pino!', 900); return false; }
    if (gas[i] < 0.08) {
      status('😮‍💨 ¡Sin gases! Espera un segundo', 900);
      window.gsap?.fromTo(btnEls[i], { x: -10 }, { x: 10, duration: 0.05, repeat: 5, yoyo: true, clearProps: 'x' });
      return false;
    }
    press[i] = { t0: performance.now(), voice: vol() ? getAudio().fartStart({ tone: my[i].tone }) : null };
    send(i, true);
    navigator.vibrate?.(4000); // vibra mientras dura (Android); iPhone no vibra desde la web
    btnEls[i].classList.add('on');
    return true;
  }

  function up(i) {
    const p = press[i];
    if (!p) return false;
    press[i] = null;
    const real = (performance.now() - p.t0) / 1000;
    const held = Math.max(minPuff, real);
    if (held > real) gas[i] = Math.max(0, gas[i] - (held - real) * drain); // el pedete mínimo también gasta
    totalMs[i] += held * 1000;
    send(i, false);
    p.voice?.stop();
    if (!press.some(Boolean)) navigator.vibrate?.(0);
    btnEls[i].classList.remove('on');
    return true;
  }

  const onDown = (e) => {
    const b = e.target.closest?.('.sp-btn');
    if (!b) return;
    e.preventDefault();
    b.setPointerCapture?.(e.pointerId);
    b.dataset.pointer = e.pointerId;
    down(Number(b.dataset.i));
  };
  const onUp = (e) => {
    const b = btnEls.find((x) => x.dataset.pointer === String(e.pointerId));
    if (!b) return;
    delete b.dataset.pointer;
    up(Number(b.dataset.i));
  };
  const unlock = () => { if (vol()) getAudio().resume(); }; // iOS: el audio se desbloquea tras un gesto
  const noMenu = (e) => e.preventDefault(); // pulsación larga: sin menú contextual
  btns.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  btns.addEventListener('touchend', unlock);
  btns.addEventListener('contextmenu', noMenu);

  let lastLives = live.l;
  const unsubLive = net.onValue(`${base}/sleighLive/t${me.team}`, (v) => {
    if (!v) return;
    live = v;
    if (v.l < lastLives) { press.forEach((_, i) => up(i)); navigator.vibrate?.([220, 80, 220]); status('💥 ¡CHOQUE! Coordinaos, por favor', 1600); }
    lastLives = v.l;
  });

  let raf = 0;
  let lastT = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    gas.forEach((_, i) => {
      const on = !!press[i];
      gas[i] = Math.min(1, Math.max(0, gas[i] + (on ? -drain : regen) * dt));
      if (on && (gas[i] <= 0 || (now - press[i].t0) / 1000 > maxHold)) { up(i); status('😮‍💨 ¡Depósito vacío!', 800); }
    });
    btnEls.forEach((b, i) => {
      b.style.setProperty('--gas', gas[i].toFixed(3));
      b.classList.toggle('empty', gas[i] < 0.08);
    });
    $('#spLives').textContent = '❤️'.repeat(Math.max(0, live.l)) + '🖤'.repeat(Math.max(0, (state.lives || 3) - live.l));
    $('#spProg').style.width = `${Math.round((live.p || 0) * 100)}%`;
    if (!statusUntil || now > statusUntil) { statusUntil = 0; const s = baseStatus(); if ($('#spStatus').innerHTML !== s) $('#spStatus').innerHTML = s; }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  // gancho para tests: hold(i, ms) mantiene pulsado ms milisegundos
  window.__lcSleigh = {
    my, gas: () => [...gas], total: () => [...totalMs],
    hold: (i = 0, ms = 300) => { if (down(i)) setTimeout(() => up(i), ms); },
  };
  return {
    key: turnId,
    setPhase(p) {
      if (p === 'sleigh-play' && phase !== 'sleigh-play') { press.forEach((_, i) => up(i)); gas.fill(1); navigator.vibrate?.(120); }
      phase = p;
    },
    stop() {
      press.forEach((_, i) => up(i));
      cancelAnimationFrame(raf);
      btns.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      btns.removeEventListener('touchend', unlock);
      btns.removeEventListener('contextmenu', noMenu);
      unsubLive?.();
      clock.stop();
      delete window.__lcSleigh;
    },
  };
}
