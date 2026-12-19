// Ronda "La Carrera de las Campanas" (tipo Simon), todos a la vez. En cada hito la pantalla toca un patrón
// con 4 campanas (y lo enseña también en los móviles, sincronizado con la hora común); cada jugador lo repite
// en su móvil. Quien falla o se queda sin tiempo se estrella en el camino; los demás avanzan al siguiente
// hito (patrón más largo y más rápido). Puntos escalonados por hito + extra por rapidez (bells-core.js).
// Móviles → rooms/R/bells/<key>/<pid> = { taps: [campanas], ms } (ms medidos en el móvil, como en las preguntas).
// Monta su propio HTML y CSS (css/bells.css): screen.html solo lleva el checkbox del lobby.
import { TEAMS, esc } from './common.js';
import { BELLS, HITOS, limitFor, makePattern, isCorrect, hitoPoints, rankRunners, bellSvg } from './bells-core.js';
import { createBellAudio } from './bells-audio.js';
import { serverClock } from './sleigh-core.js';
import { bellsTutorial, crashJoke, winJoke, lastOneJoke, epitaph } from './jokes-bells.js';

let audio = null;
let mounted = false;
const fmtS = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

function mount() {
  if (mounted) return;
  mounted = true;
  if (!document.querySelector('link[href*="css/bells.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/bells.css?v=20261219c';
    document.head.appendChild(l);
  }
  const host = document.querySelector('.view')?.parentElement || document.body;
  host.insertAdjacentHTML('beforeend', `
    <section id="bells" class="view">
      <div class="hud">
        <span class="counter" id="blTitle">🔔 La carrera de las campanas</span>
        <div class="mini-scores" id="blScores"></div>
      </div>
      <div class="bl-top">
        <div class="bl-bells" id="blBells">${BELLS.map((b, i) => `<div class="bl-bell" data-i="${i}" style="--bc:${b.color}">${bellSvg(b.color)}</div>`).join('')}</div>
        <div class="bl-side">
          <h2 class="bl-say" id="blSay"></h2>
          <div class="bl-dots" id="blDots"></div>
          <div class="fuse draw-fuse" id="blFuse"><div class="fuse-bar" id="blBar"><span class="spark">✸</span></div></div>
          <div class="bl-info" id="blInfo"></div>
        </div>
      </div>
      <div class="bl-race" id="blRace"><div class="bl-road"></div><div id="blMarks"></div><div id="blSigns"></div><div id="blRunners"></div></div>
      <div class="joke" id="blJoke"></div>
    </section>
    <section id="bellsSummary" class="view">
      <div class="sum-head"><h2 class="sum-title">🔔 ¿Quién tiene oído?</h2></div>
      <ol class="bl-rank" id="blRank"></ol>
      <div class="joke" id="blSumJoke"></div>
    </section>`);
}

export async function roundBells(ctx) {
  mount();
  const { net, base, publish, $, show, wait, sleep, sfx, speak, activePlayers, isRunning, setSkip } = ctx;
  const gsap = window.gsap;
  const fast = ctx.FAST < 1;
  audio ??= createBellAudio({ volume: 0.6 });
  audio.resume();
  const clock = serverClock(net);
  const timers = new Set();
  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const pause = (ms) => new Promise((res) => later(ms, res)); // tiempo real (el patrón no se acelera en los tests)
  let unsub = null;

  const K = Math.max(1, Math.min(HITOS.length, Number(ctx.settings.bellsHitos) || HITOS.length));
  const H = HITOS.slice(0, K);
  const turnId = `b${Date.now().toString(36)}`;
  const R = {};
  for (const [pid, p] of activePlayers()) R[pid] = { pid, name: p.name, t: p.team, bot: !!p.bot, pos: 0, dead: false, hitos: 0, time: 0, pts: 0, crashAt: null };
  const all = Object.values(R);
  if (!all.length) return;
  all.forEach((r) => ctx.joinRound(r.pid));
  const living = () => all.filter((r) => !r.dead);
  const aliveMap = () => Object.fromEntries(living().map((r) => [r.pid, 1]));
  const signs = []; // carteles de los estrellados: { k, text }

  // ---------- campanas en pantalla ----------
  const bellEl = (i) => document.querySelector(`#blBells .bl-bell[data-i="${i}"]`);
  function light(i, ms = 380) {
    const el = bellEl(i);
    if (!el) return;
    el.classList.add('lit');
    el.querySelector('svg').animate([{ rotate: '0deg' }, { rotate: '-16deg' }, { rotate: '12deg' }, { rotate: '-6deg' }, { rotate: '0deg' }], { duration: 520, easing: 'ease-out' });
    later(ms, () => el.classList.remove('lit'));
  }
  const dots = (n, on = 0) => { $('#blDots').innerHTML = Array.from({ length: n }, (_, j) => `<i class="${j < on ? 'on' : ''}"></i>`).join(''); };

  // ---------- la carrera ----------
  const X = (p) => 6 + (p * 86) / K; // % del ancho: 0 = salida, K = meta
  function renderMarks() {
    $('#blMarks').innerHTML = Array.from({ length: K + 1 }, (_, p) => {
      const label = p === 0 ? 'SALIDA' : p === K ? '🏆 META' : `HITO ${p}`;
      const h = HITOS[p - 1];
      return `<div class="bl-mark ${p === 0 ? 'start' : p === K ? 'goal' : ''}" style="left:${X(p)}%"><span>${label}</span>${p ? `<small>${h.n} 🔔</small>` : ''}</div>`;
    }).join('');
  }
  function renderRunners() {
    $('#blRunners').innerHTML = all.map((r) => `<div class="bl-run" data-pid="${r.pid}" style="--c:${TEAMS[r.t]?.color || '#888'}">
      ${ctx.avatar(r.pid)}<span class="bl-n">${esc(r.name)}</span><b class="bl-boom">💥</b></div>`).join('');
  }
  // Coloca a todos: los vivos en piña sobre su hito (por encima de la carretera); los estrellados, amontonados
  // debajo, a mitad del tramo donde cayeron. Tamaño según cuántos haya en cada piña.
  function layout(except = null) {
    const box = $('#blRace').getBoundingClientRect();
    if (!box.width) return;
    const W = box.width; const Hh = box.height; const road = Hh * 0.5;
    const segW = (W * 0.86) / K;
    const fit = (n, availW, availH) => {
      let best = { s: 0, c: 1 };
      for (let c = 1; c <= n; c++) {
        const s = Math.min(availW / c, availH / Math.ceil(n / c), Hh * 0.24);
        if (s > best.s) best = { s, c };
      }
      return best;
    };
    const groups = {};
    for (const r of all) {
      const g = r.dead ? `d${r.crashAt}` : `a${r.pos}`;
      (groups[g] ??= []).push(r);
    }
    for (const [g, list] of Object.entries(groups)) {
      const dead = g[0] === 'd';
      const k = Number(g.slice(1));
      const cx = (W * (dead ? (X(k) + X(k + 1)) / 2 : X(k))) / 100;
      const availW = dead ? segW * 0.7 : Math.min(segW * 0.95, W * 0.2);
      const { s, c } = fit(list.length, availW, (dead ? Hh - road - 12 - Hh * 0.22 : road - 4) * 0.98);
      const big = list.length <= (dead ? 4 : 8);
      list.forEach((r, j) => {
        const col = j % c; const row = Math.floor(j / c);
        const inRow = Math.min(c, list.length - row * c);
        const x = Math.max(s / 2, Math.min(W - s / 2, cx + (col - (inRow - 1) / 2) * s));
        const y = dead ? road + 12 + row * s * 0.92 : road - (row + 1) * s * 0.95;
        const el = document.querySelector(`.bl-run[data-pid="${r.pid}"]`);
        if (!el || except?.has(r.pid)) return;
        el.style.setProperty('--s', `${Math.round(s * 0.9)}px`);
        el.style.left = `${Math.round(x)}px`;
        el.style.top = `${Math.round(y)}px`;
        el.classList.toggle('named', big);
      });
    }
    $('#blSigns').innerHTML = signs.map((sg) => `<div class="bl-sign" style="left:${(X(sg.k) + X(sg.k + 1)) / 2}%;width:${(86 / K) * 0.7}%">${esc(sg.text)}</div>`).join('');
  }
  const ro = new ResizeObserver(() => layout());

  function doneList(answers, alive) {
    const done = alive.filter((r) => answers[r.pid]);
    $('#blInfo').innerHTML = `<p class="bl-count">✋ ${done.length}/${alive.length}</p><div class="bl-faces">${done.map((r) => ctx.avatar(r.pid)).join('')}</div>`;
  }

  try {
    // 1) explicación: los móviles prueban sus campanas
    await ctx.waitPlayers(all.map((r) => r.pid));
    if (!isRunning()) return;
    publish({ phase: 'bells-ready', turnId, hitos: K, alive: aliveMap() });
    show('bells');
    ctx.renderMiniScores('#blScores');
    renderMarks();
    renderRunners();
    ro.observe($('#blRace'));
    later(60, layout);
    gsap.set('#blBar', { width: '100%' });
    $('#blFuse').classList.remove('on');
    $('#blSay').innerHTML = '🔔 ¡Repetid el patrón!';
    dots(0);
    $('#blInfo').innerHTML = `<p class="bl-help">Suena un patrón · repetidlo en el móvil<br>El que falla <b>se estrella</b> 💥 · los demás avanzan<br>Más rápido = <b>más puntos</b></p>
      <p class="bl-help small">${fast ? '' : '📱 Probad las campanas · <b>ESPACIO</b> para empezar'}</p>`;
    speak(bellsTutorial());
    for (let i = 0; i < BELLS.length; i++) later(900 + i * 450, () => { audio.ring(i); light(i); });
    if (fast) await sleep(2500);
    else { await new Promise((res) => setSkip(res)); setSkip(null); }
    if (!isRunning()) return;

    // 2) hitos
    for (let k = 0; k < K && isRunning(); k++) {
      const alive = living();
      if (!alive.length) break;
      await ctx.waitPlayers(alive.map((r) => r.pid));
      if (!isRunning()) return;
      const { n, step } = H[k];
      const seq = makePattern(n, k);
      const key = `${turnId}h${k}`;
      const last = k === K - 1;
      $('#blTitle').textContent = `🔔 ${last ? 'Último hito' : `Hito ${k + 1} de ${K}`} · ${n} campanadas`;
      $('#blSay').innerHTML = '👀 ¡Mirad y escuchad!';
      $('#blInfo').innerHTML = '';
      $('#blJoke').innerHTML = '';
      $('#blFuse').classList.remove('on');
      dots(n);
      gsap.fromTo('#blSay', { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' });
      const startAt = clock.now() + (fast ? 900 : 2200);
      publish({ phase: 'bells-watch', turnId, key, hito: k, hitos: K, n, pat: seq, step, startAt, alive: aliveMap() });
      const lead = startAt - clock.now();
      seq.forEach((b, j) => {
        audio.ring(b, (lead + j * step) / 1000);
        later(lead + j * step, () => { light(b, step * 0.75); dots(n, j + 1); });
      });
      await pause(lead + n * step + 350);
      if (!isRunning()) return;

      // turno de los móviles
      const limit = limitFor(n);
      let answers = {};
      publish({ phase: 'bells-play', turnId, key, hito: k, hitos: K, n, pat: seq, limitMs: limit, alive: aliveMap() });
      $('#blSay').innerHTML = '🎶 ¡Ahora vosotros!';
      dots(n);
      gsap.fromTo('#blSay', { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' });
      $('#blFuse').classList.add('on');
      const bar = gsap.fromTo('#blBar', { width: '100%' }, { width: '0%', duration: limit / 1000, ease: 'none' });
      doneList(answers, alive);
      unsub = net.onValue(`${base}/bells/${key}`, (v) => { answers = v || {}; doneList(answers, alive); });
      const t0 = Date.now();
      await new Promise((res) => {
        setSkip(res);
        const iv = setInterval(() => {
          if (!isRunning() || alive.every((r) => answers[r.pid]) || Date.now() - t0 > limit + 1500) { clearInterval(iv); res(); }
        }, 150);
      });
      setSkip(null);
      bar.kill();
      unsub?.();
      unsub = null;
      if (!isRunning()) return;

      // resultado del hito
      const entries = alive.map((r) => {
        const a = answers[r.pid];
        const ok = !!a && isCorrect(a.taps, seq) && Number(a.ms) <= limit + 400;
        return { pid: r.pid, ok, ms: ok ? Number(a.ms) : null, tried: !!a };
      });
      const pts = hitoPoints(entries, k, last);
      const crashed = [];
      const results = {};
      for (const e of entries) {
        const r = R[e.pid];
        if (e.ok) {
          const p = pts[e.pid];
          r.pos = k + 1; r.hitos++; r.time += e.ms; r.pts += p.pts;
          ctx.award(r.pid, p.pts, p.rank === 1 ? 'fast' : 'ok', null);
          results[r.pid] = { ok: 1, ms: e.ms, pts: p.pts, rank: p.rank };
        } else {
          r.dead = true; r.crashAt = k;
          crashed.push(r);
          results[r.pid] = { ok: 0, tried: e.tried ? 1 : 0 };
        }
      }
      if (crashed.length) signs.push({ k, text: `🪦 ${crashed.length === 1 ? crashed[0].name : `${crashed.length} caídos`}: ${epitaph()}` });
      const still = living();
      publish({ phase: 'bells-result', turnId, key, hito: k, hitos: K, results, alive: aliveMap(), last });
      $('#blFuse').classList.remove('on');
      const fastest = entries.filter((e) => e.ok).sort((a, b) => a.ms - b.ms).slice(0, 3);
      $('#blSay').innerHTML = crashed.length ? `💥 ${crashed.length} estrellado${crashed.length > 1 ? 's' : ''}` : '✅ ¡Todos pasan!';
      $('#blInfo').innerHTML = fastest.length
        ? `<ol class="bl-fast">${fastest.map((e, j) => `<li style="--c:${TEAMS[R[e.pid].t]?.color}"><b>${['⚡', '2', '3'][j]}</b>${ctx.avatar(e.pid)}<span>${esc(R[e.pid].name)}</span><em>${fmtS(e.ms)}</em><i>+${pts[e.pid].pts}</i></li>`).join('')}</ol>`
        : '<p class="bl-help">Nadie lo ha clavado…</p>';
      gsap.from('.bl-fast li', { x: 60, opacity: 0, stagger: 0.12, duration: 0.4 });
      // los que pasan avanzan; los estrellados, primero hasta el sitio del golpe y luego a la cuneta
      const flying = new Set(crashed.map((r) => r.pid));
      layout(flying);
      layoutCrashRun(crashed, k);
      if (still.length) sfx.correct();
      later(700, () => {
        crashed.forEach((r) => document.querySelector(`.bl-run[data-pid="${r.pid}"]`)?.classList.add('dead'));
        if (crashed.length) sfx.wrong();
        layout();
      });
      ctx.renderMiniScores('#blScores');
      let joke = last && still.length ? winJoke(still.map((r) => r.name)) : crashJoke(crashed.map((r) => r.name), still.length);
      if (!last && still.length === 1 && crashed.length) joke = `${joke} ${lastOneJoke(still[0].name)}`;
      later(900, () => ctx.showJoke('#blJoke', [joke]));
      if (last && still.length) window.confetti?.({ particleCount: 180, spread: 110, origin: { y: 0.55 } });
      await wait(5500);
      if (!still.length) break;
    }
    if (!isRunning()) return;

    // 3) clasificación
    const rows = rankRunners(all);
    const winners = all.filter((r) => r.hitos === K);
    publish({ phase: 'bells-summary', turnId, hitos: K, ranking: rows.map((r) => ({ id: r.pid, n: r.name, t: r.t, h: r.hitos, ms: r.time, pts: r.pts })) });
    show('bellsSummary');
    $('#blRank').classList.toggle('two', rows.length > 8);
    $('#blRank').innerHTML = rows.map((r, j) => `<li style="--c:${TEAMS[r.t]?.color || '#888'}" class="${r.hitos === K ? 'win' : ''}">
      <b>${j + 1}</b>${ctx.avatar(r.pid)}<span>${esc(r.name)}</span>
      <em>${r.hitos === K ? '🏆 META' : r.hitos ? `🔔 ${r.hitos} hito${r.hitos > 1 ? 's' : ''}` : '💥 en la salida'}</em>
      <small>${r.hitos ? fmtS(r.time) : ''}</small><i>${r.pts ? `+${r.pts}` : '0'}</i></li>`).join('');
    gsap.from('#blRank li', { y: 40, opacity: 0, stagger: 0.06, duration: 0.4 });
    if (winners.length) window.confetti?.({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
    await wait(9000);
  } finally {
    timers.forEach(clearTimeout);
    timers.clear();
    setSkip(null);
    unsub?.();
    ro.disconnect();
    clock.stop();
  }

  // Lleva a los que se estrellan hasta el sitio del golpe, en la carretera (antes de caer a la cuneta).
  function layoutCrashRun(list, k) {
    const box = $('#blRace').getBoundingClientRect();
    const cx = (box.width * (X(k) + X(k + 1))) / 200;
    list.forEach((r, j) => {
      const el = document.querySelector(`.bl-run[data-pid="${r.pid}"]`);
      if (!el) return;
      el.style.left = `${Math.round(cx + (j - (list.length - 1) / 2) * 12)}px`;
      el.style.top = `${Math.round(box.height * 0.5 - parseFloat(el.style.getPropertyValue('--s') || 40))}px`;
    });
  }
}
