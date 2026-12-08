// Mando de "Los Renos del Polvorón": cada móvil es un reno. Botón gigante = pedo. Muestra dónde está tu
// reno alrededor del trineo, hacia dónde empuja y el depósito de gases. Manda solo un contador por reno:
// rooms/R/sleigh/<turnId>/<pid>/k<n>. Escucha rooms/R/sleighLive/t<equipo> para vidas, avance y choques.
// Monta su propio HTML/CSS: play.html no necesita cambios.
import { TEAMS, esc } from './common.js';
import { arrowFor, CFG } from './sleigh-core.js';
import { createFartAudio } from './sleigh-audio.js';

let mounted = false;
let session = null;
let audio = null;
const $ = (s) => document.querySelector(s);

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
      <div class="sp-top"><span id="spLives"></span><span class="sp-prog"><i id="spProg"></i></span></div>
      <p class="sp-role" id="spRole"></p>
      <canvas class="sp-radar" id="spRadar"></canvas>
      <p class="sp-status" id="spStatus"></p>
      <div class="sp-btns" id="spBtns"></div>
    </section>`);
}

export function stopSleighPad() {
  session?.stop();
  session = null;
}

// Nombre de la posición del reno: 90 = delante, -90 = detrás, 0 = derecha.
export function posName(a) {
  const r = (a * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const fb = s > 0.5 ? 'delantero' : s < -0.5 ? 'trasero' : '';
  const lr = c > 0.38 ? 'derecho' : c < -0.38 ? 'izquierdo' : '';
  if (fb && lr) return `${fb} ${lr}`;
  if (fb) return `${fb} (en el centro)`;
  return `lateral ${lr}`;
}

const pushHint = (a) => {
  const s = Math.sin((a * Math.PI) / 180);
  return s < -0.5 ? 'acelera' : s > 0.5 ? 'frena' : 'gira';
};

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
  const gas = my.map(() => 1);
  const totalMs = my.map(() => 0); // ms de pedo acumulados por reno (lo que se manda)
  const press = my.map(() => null); // { t0, voice } mientras se mantiene pulsado
  let phase = state.phase;
  let live = { l: state.lives || 3, p: 0, st: 'ready', f: 0 };
  let flash = 0;
  let statusUntil = 0;

  $('#spRole').innerHTML = my.length === 1
    ? `Eres el reno <b>${posName(my[0].a)}</b>: tu pedo empuja ${arrowFor(my[0].a)} (${pushHint(my[0].a)})`
    : 'Vas solo: llevas <b>los dos renos</b>. Izquierda y derecha, ¡tú mandas!';
  const btns = $('#spBtns');
  btns.innerHTML = my.map((r, i) => `<button class="sp-btn" data-i="${i}" style="--c:${t.color}"><span class="sp-gas"></span><span class="sp-arrow">${arrowFor(r.a)}</span><span class="sp-lbl">¡PEDO!</span><span class="sp-hint">mantén pulsado</span></button>`).join('');
  btns.classList.toggle('two', my.length > 1);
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
  const send = (i, on) => net.set(`${base}/sleigh/${turnId}/${pid}/k${my[i].k}`, { on: on ? 1 : 0, ms: Math.round(totalMs[i]) });

  // radar: el trineo en el centro, los renos del equipo en el borde y el tuyo resaltado con su flecha
  const cv = $('#spRadar');
  const g = cv.getContext('2d');
  function drawRadar() {
    const r = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width;
    const H = r.height;
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(W, H) * 0.27;
    g.clearRect(0, 0, W, H);
    const em = (e, x, y, px) => { g.font = `${Math.round(px)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, x, y); };
    g.font = '700 11px sans-serif';
    g.fillStyle = 'rgba(255,244,220,.5)';
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText('▲ DELANTE', 4, 0);
    // flecha de empuje (debajo del disco)
    for (const rd of list) {
      if (rd.pid !== pid) continue;
      const a = (rd.a * Math.PI) / 180;
      const L = R * (1.5 + flash * 0.35);
      const ex = cx - Math.cos(a) * L;
      const ey = cy + Math.sin(a) * L;
      g.strokeStyle = t.color;
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke();
      const ang = Math.atan2(ey - cy, ex - cx);
      g.fillStyle = t.color;
      g.beginPath();
      g.moveTo(ex + Math.cos(ang) * 16, ey + Math.sin(ang) * 16);
      g.lineTo(ex + Math.cos(ang + 2.4) * 16, ey + Math.sin(ang + 2.4) * 16);
      g.lineTo(ex + Math.cos(ang - 2.4) * 16, ey + Math.sin(ang - 2.4) * 16);
      g.fill();
    }
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fillStyle = t.color;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#140c0c';
    g.stroke();
    em('🛷', cx, cy, R * 1.2);
    for (const rd of list) {
      const a = (rd.a * Math.PI) / 180;
      const x = cx + Math.cos(a) * R;
      const y = cy - Math.sin(a) * R;
      const mine = rd.pid === pid;
      if (mine) {
        g.beginPath();
        g.arc(x, y, R * 0.42, 0, Math.PI * 2);
        g.fillStyle = '#fff4dc';
        g.globalAlpha = 0.35 + flash * 0.5;
        g.fill();
        g.globalAlpha = 1;
        if (flash > 0.3) em('💨', x + Math.cos(a) * R * 0.6, y - Math.sin(a) * R * 0.6, R * 0.55);
      }
      em('🦌', x, y, mine ? R * 0.55 : R * 0.36);
      g.font = `800 ${mine ? 13 : 11}px "Bricolage Grotesque", sans-serif`;
      g.fillStyle = mine ? '#fff4dc' : 'rgba(255,244,220,.7)';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const lx = cx + Math.cos(a) * R * 1.6;
      const ly = cy - Math.sin(a) * R * 1.6 + (mine ? R * 0.42 : 0);
      g.fillText(mine ? 'TÚ' : rd.name.slice(0, 7), lx, ly);
    }
  }

  function down(i) {
    if (!btnEls[i] || press[i]) return false;
    if (!canFart()) { if (live.f) status('💥 ¡Espera, que estáis en el pino!', 900); return false; }
    if (gas[i] < 0.08) {
      status('😮‍💨 ¡Sin gases! Espera un segundo', 900);
      window.gsap?.fromTo(btnEls[i], { x: -10 }, { x: 10, duration: 0.05, repeat: 5, yoyo: true, clearProps: 'x' });
      return false;
    }
    audio ??= createFartAudio({ volume: 0.35 });
    press[i] = { t0: performance.now(), voice: audio.fartStart({ size: Math.random() * 0.7 }) };
    send(i, true);
    navigator.vibrate?.(4000); // vibra mientras dura (Android); iPhone no vibra desde la web
    btnEls[i].classList.add('on');
    return true;
  }

  function up(i) {
    const p = press[i];
    if (!p) return false;
    press[i] = null;
    const held = Math.max(minPuff, (performance.now() - p.t0) / 1000);
    const extra = held - (performance.now() - p.t0) / 1000; // toque corto: el pedete mínimo también gasta
    if (extra > 0) gas[i] = Math.max(0, gas[i] - extra * drain);
    totalMs[i] += held * 1000;
    send(i, false);
    p.voice?.stop();
    navigator.vibrate?.(0);
    btnEls[i].classList.remove('on');
    return true;
  }

  const btnOf = (e) => e.target.closest?.('.sp-btn');
  const onDown = (e) => {
    const b = btnOf(e);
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
  const unlock = () => { audio ??= createFartAudio({ volume: 0.35 }); audio.resume(); }; // iOS: audio tras un gesto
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
    flash = press.some(Boolean) ? 1 : Math.max(0, flash - dt * 3);
    btnEls.forEach((b, i) => {
      b.style.setProperty('--gas', gas[i].toFixed(3));
      b.classList.toggle('empty', gas[i] < 0.08);
    });
    $('#spLives').textContent = '❤️'.repeat(Math.max(0, live.l)) + '🖤'.repeat(Math.max(0, (state.lives || 3) - live.l));
    $('#spProg').style.width = `${Math.round((live.p || 0) * 100)}%`;
    if (!statusUntil || now > statusUntil) { statusUntil = 0; const s = baseStatus(); if ($('#spStatus').innerHTML !== s) $('#spStatus').innerHTML = s; }
    drawRadar();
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
      delete window.__lcSleigh;
    },
  };
}
