// Ronda "La Carrera de las Campanas" (tipo Simon), todos a la vez. En cada ronda la pantalla toca un patrón
// con 4 campanas (y lo enseña también en los móviles, sincronizado con la hora común); cada jugador lo repite
// en su móvil. Acertar = avanzar un hito. Fallar (o quedarse sin tiempo) = perder una vida y quedarse donde
// estaba, dejando una marca con su foto en ese tramo. Sin vidas = estrellado (cuneta, fuera de la ronda).
// Cada ronda, patrón más largo y más rápido. Puntos escalonados + extra por rapidez (bells-core.js).
// Móviles → rooms/R/bells/<key>/<pid> = { taps: [campanas], ms } (ms medidos en el móvil, como en las preguntas).
// Monta su propio HTML y CSS (css/bells.css): screen.html solo lleva el panel del lobby.
import { TEAMS, esc } from './common.js';
import { BELLS, HITOS, META_BONUS, LIVES, limitFor, makePattern, isCorrect, hitoPoints, rankRunners, bellSvg } from './bells-core.js?v=20261219d';
import { createBellAudio } from './bells-audio.js?v=20261219d';
import { serverClock } from './sleigh-core.js';
import { bellsTutorial, crashJoke, lostJoke, starJoke, winJoke, lastOneJoke, epitaph } from './jokes-bells.js?v=20261219d';

let audio = null;
let mounted = false;
const fmtS = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const hearts = (n) => '❤️'.repeat(Math.max(0, n));

function mount() {
  if (mounted) return;
  mounted = true;
  if (!document.querySelector('link[href*="css/bells.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/bells.css?v=20261219d';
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
      <div class="bl-race" id="blRace"><div class="bl-road"></div><div id="blMarks"></div><div id="blSigns"></div><div id="blPins"></div><div id="blRunners"></div></div>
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
  const LV = Math.max(1, Math.min(3, Number(ctx.settings.bellsLives) || LIVES));
  const H = HITOS.slice(0, K);
  const turnId = `b${Date.now().toString(36)}`;
  const R = {};
  for (const [pid, p] of activePlayers()) R[pid] = { pid, name: p.name, t: p.team, bot: !!p.bot, pos: 0, lives: LV, dead: false, hitos: 0, time: 0, pts: 0, crashAt: null };
  const all = Object.values(R);
  if (!all.length) return;
  all.forEach((r) => ctx.joinRound(r.pid));
  const living = () => all.filter((r) => !r.dead);
  const aliveMap = () => Object.fromEntries(living().map((r) => [r.pid, 1]));
  const livesMap = () => Object.fromEntries(all.map((r) => [r.pid, r.lives]));
  const pins = []; // marcas de los que fallan: { id, pid, seg }
  const signs = {}; // cartel del último estrellado de cada tramo: seg → texto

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
  const runEl = (pid) => document.querySelector(`.bl-run[data-pid="${pid}"]`);
  function renderMarks() {
    $('#blMarks').innerHTML = Array.from({ length: K + 1 }, (_, p) => {
      const label = p === 0 ? 'SALIDA' : p === K ? '🏆 META' : `HITO ${p}`;
      return `<div class="bl-mark ${p === 0 ? 'start' : p === K ? 'goal' : ''}" style="left:${X(p)}%"><span>${label}</span></div>`;
    }).join('');
  }
  function renderRunners() {
    $('#blRunners').innerHTML = all.map((r) => `<div class="bl-run" data-pid="${r.pid}" style="--c:${TEAMS[r.t]?.color || '#888'}">
      ${ctx.avatar(r.pid)}<span class="bl-n">${esc(r.name)}</span><span class="bl-lv">${hearts(r.lives)}</span><b class="bl-boom">💥</b></div>`).join('');
  }
  // Marca de un fallo: foto pequeña con 💔 y nombre. Sale de donde está el jugador y cae a su tramo.
  function addPin(r) {
    const id = `p${pins.length}`;
    pins.push({ id, pid: r.pid, seg: r.pos });
    const from = runEl(r.pid);
    $('#blPins').insertAdjacentHTML('beforeend', `<div class="bl-run bl-pin" data-pin="${id}" style="--c:${TEAMS[r.t]?.color || '#888'};--s:${from?.style.getPropertyValue('--s') || '40px'};left:${from?.style.left || 0};top:${from?.style.top || 0}">
      ${ctx.avatar(r.pid)}<span class="bl-n">${esc(r.name)}</span><b class="bl-heart">💔</b></div>`);
  }
  // Coloca a todos: los vivos en piña sobre su hito (por encima de la carretera); debajo, en cada tramo,
  // las marcas de los que fallaron ahí y los estrellados. Tamaño según cuántos haya en cada piña.
  function layout(except = null) {
    const box = $('#blRace').getBoundingClientRect();
    if (!box.width) return;
    const W = box.width; const Hh = box.height; const road = Hh * 0.5;
    const segW = (W * 0.86) / K;
    const fit = (n, availW, availH, max) => {
      let best = { s: 0, c: 1 };
      for (let c = 1; c <= n; c++) {
        const s = Math.min(availW / c, availH / Math.ceil(n / c), max);
        if (s > best.s) best = { s, c };
      }
      return best;
    };
    const groups = {};
    for (const r of all) {
      const g = r.dead ? `b${r.crashAt}` : `a${r.pos}`;
      (groups[g] ??= []).push({ el: runEl(r.pid), id: r.pid, big: r.dead });
    }
    for (const p of pins) (groups[`b${p.seg}`] ??= []).unshift({ el: document.querySelector(`.bl-pin[data-pin="${p.id}"]`), id: p.id });
    for (const [g, list] of Object.entries(groups)) {
      const below = g[0] === 'b';
      const k = Number(g.slice(1));
      const cx = (W * (below ? (X(k) + X(k + 1)) / 2 : X(k))) / 100;
      const availW = below ? segW * 0.8 : Math.min(segW * 0.95, W * 0.2);
      const { s, c } = fit(list.length, availW, (below ? Hh - road - 12 - Hh * 0.2 : road - 4) * 0.98, Hh * (below ? 0.17 : 0.24));
      const named = list.length <= (below ? 6 : 8);
      list.forEach((it, j) => {
        const col = j % c; const row = Math.floor(j / c);
        const inRow = Math.min(c, list.length - row * c);
        const x = Math.max(s / 2, Math.min(W - s / 2, cx + (col - (inRow - 1) / 2) * s));
        const y = below ? road + 12 + row * s * 0.95 : road - (row + 1) * s * 0.95;
        if (!it.el || except?.has(it.id)) return;
        it.el.style.setProperty('--s', `${Math.round(s * 0.9)}px`);
        it.el.style.left = `${Math.round(x)}px`;
        it.el.style.top = `${Math.round(y)}px`;
        it.el.classList.toggle('named', named);
      });
    }
    $('#blSigns').innerHTML = Object.entries(signs).map(([k, text]) => `<div class="bl-sign" style="left:${(X(+k) + X(+k + 1)) / 2}%;width:${(86 / K) * 0.7}%">${esc(text)}</div>`).join('');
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
    publish({ phase: 'bells-ready', turnId, hitos: K, alive: aliveMap(), lives: livesMap() });
    show('bells');
    ctx.renderMiniScores('#blScores');
    renderMarks();
    renderRunners();
    $('#blPins').innerHTML = '';
    ro.observe($('#blRace'));
    later(60, layout);
    gsap.set('#blBar', { width: '100%' });
    $('#blFuse').classList.remove('on');
    $('#blSay').innerHTML = '🔔 ¡Repetid el patrón!';
    dots(0);
    $('#blInfo').innerHTML = `<p class="bl-help">Suena un patrón · repetidlo en el móvil<br>Acertar = <b>avanzar</b> · fallar = <b>perder una vida</b> 💔<br>${hearts(LV)} · sin vidas, <b>te estrellas</b> 💥<br>Más rápido = <b>más puntos</b></p>
      <p class="bl-help small">${fast ? '' : '📱 Probad las campanas · <b>ESPACIO</b> para empezar'}</p>`;
    speak(bellsTutorial());
    for (let i = 0; i < BELLS.length; i++) later(900 + i * 450, () => { audio.ring(i); light(i); });
    if (fast) await sleep(2500);
    else { await new Promise((res) => setSkip(res)); setSkip(null); }
    if (!isRunning()) return;

    // 2) rondas: todos los vivos juegan el mismo patrón, cada vez más largo y rápido
    let lastJoke = -9;
    for (let k = 0; k < K && isRunning(); k++) {
      const alive = living();
      if (!alive.length) break;
      await ctx.waitPlayers(alive.map((r) => r.pid));
      if (!isRunning()) return;
      const { n, step } = H[k];
      const seq = makePattern(n, k);
      const key = `${turnId}h${k}`;
      const last = k === K - 1;
      const common = { turnId, key, hito: k, hitos: K, n, pat: seq, alive: aliveMap(), lives: livesMap() };
      $('#blTitle').textContent = `🔔 ${last ? 'Último patrón' : `Patrón ${k + 1} de ${K}`} · ${n} campanadas`;
      $('#blSay').innerHTML = '👀 ¡Mirad y escuchad!';
      $('#blInfo').innerHTML = '';
      $('#blJoke').innerHTML = '';
      $('#blFuse').classList.remove('on');
      dots(n);
      gsap.fromTo('#blSay', { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
      const startAt = clock.now() + (fast ? 600 : 1000);
      publish({ phase: 'bells-watch', ...common, step, startAt });
      const lead = startAt - clock.now();
      seq.forEach((b, j) => {
        audio.ring(b, (lead + j * step) / 1000);
        later(lead + j * step, () => { light(b, step * 0.75); dots(n, j + 1); });
      });
      await pause(lead + n * step + 250);
      if (!isRunning()) return;

      // turno de los móviles
      const limit = limitFor(n);
      let answers = {};
      publish({ phase: 'bells-play', ...common, limitMs: limit });
      $('#blSay').innerHTML = '🎶 ¡Ahora vosotros!';
      dots(n);
      gsap.fromTo('#blSay', { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
      $('#blFuse').classList.add('on');
      const bar = gsap.fromTo('#blBar', { width: '100%' }, { width: '0%', duration: limit / 1000, ease: 'none' });
      doneList(answers, alive);
      unsub = net.onValue(`${base}/bells/${key}`, (v) => { answers = v || {}; doneList(answers, alive); });
      const t0 = Date.now();
      await new Promise((res) => {
        setSkip(res);
        const iv = setInterval(() => {
          if (!isRunning() || alive.every((r) => answers[r.pid]) || Date.now() - t0 > limit + 1200) { clearInterval(iv); res(); }
        }, 120);
      });
      setSkip(null);
      bar.kill();
      unsub?.();
      unsub = null;
      if (!isRunning()) return;

      // resultado: los que aciertan avanzan; los que fallan pierden una vida (y sin vidas, se estrellan)
      const entries = alive.map((r) => {
        const a = answers[r.pid];
        const ok = !!a && isCorrect(a.taps, seq) && Number(a.ms) <= limit + 400;
        return { pid: r.pid, ok, ms: ok ? Number(a.ms) : null, tried: !!a };
      });
      const pts = hitoPoints(entries, k);
      const crashed = [];
      const lost = [];
      const results = {};
      for (const e of entries) {
        const r = R[e.pid];
        if (e.ok) {
          const p = pts[e.pid];
          r.pos++; r.hitos++; r.time += e.ms;
          const meta = r.pos === K ? META_BONUS : 0;
          r.pts += p.pts + meta;
          ctx.award(r.pid, p.pts + meta, p.rank === 1 ? 'fast' : 'ok', null);
          results[r.pid] = { ok: 1, ms: e.ms, pts: p.pts + meta, rank: p.rank, meta: meta ? 1 : 0 };
        } else {
          r.lives--;
          if (r.lives <= 0) { r.dead = true; r.crashAt = r.pos; crashed.push(r); } else lost.push(r);
          results[r.pid] = { ok: 0, tried: e.tried ? 1 : 0, lives: r.lives };
        }
      }
      crashed.forEach((r) => { signs[r.crashAt] = `🪦 ${r.name}: ${epitaph()}`; });
      const still = living();
      publish({ phase: 'bells-result', turnId, key, hito: k, hitos: K, results, alive: aliveMap(), lives: livesMap(), last });
      $('#blFuse').classList.remove('on');
      const fastest = entries.filter((e) => e.ok).sort((a, b) => a.ms - b.ms).slice(0, 3);
      $('#blSay').innerHTML = crashed.length ? `💥 ${crashed.length} estrellado${crashed.length > 1 ? 's' : ''}${lost.length ? ` · 💔 ${lost.length}` : ''}`
        : lost.length ? `💔 ${lost.length} se queda${lost.length > 1 ? 'n' : ''} atrás` : '✅ ¡Todos avanzan!';
      $('#blInfo').innerHTML = fastest.length
        ? `<ol class="bl-fast">${fastest.map((e, j) => `<li style="--c:${TEAMS[R[e.pid].t]?.color}"><b>${['⚡', '2', '3'][j]}</b>${ctx.avatar(e.pid)}<span>${esc(R[e.pid].name)}</span><em>${fmtS(e.ms)}</em><i>+${results[e.pid].pts}</i></li>`).join('')}</ol>`
        : '<p class="bl-help">Nadie lo ha clavado…</p>';
      gsap.from('.bl-fast li', { x: 60, opacity: 0, stagger: 0.1, duration: 0.3 });
      // animación: marcas que caen, estrellados que ruedan hasta el golpe y luego a la cuneta, vivos que avanzan
      lost.forEach((r) => { addPin(r); runEl(r.pid)?.animate([{ translate: '-50% 0' }, { translate: 'calc(-50% - 8px) 0' }, { translate: 'calc(-50% + 8px) 0' }, { translate: '-50% 0' }], { duration: 300, iterations: 2 }); });
      all.forEach((r) => { const lv = runEl(r.pid)?.querySelector('.bl-lv'); if (lv) lv.textContent = hearts(r.lives); });
      const flying = new Set(crashed.map((r) => r.pid));
      layout(flying);
      crashRun(crashed);
      if (fastest.length) sfx.correct();
      if (lost.length && !crashed.length) sfx.wrong();
      later(650, () => {
        crashed.forEach((r) => runEl(r.pid)?.classList.add('dead'));
        if (crashed.length) sfx.wrong();
        layout();
      });
      ctx.renderMiniScores('#blScores');
      // chiste: siempre si alguien se estrella o se acaba; si solo hay vidas perdidas o un crack, 1 de cada 2 rondas
      const top = Math.max(...all.map((r) => r.pos));
      let joke = null;
      if (!still.length) joke = crashJoke([], 0);
      else if (last && top > 0) joke = winJoke(all.filter((r) => r.pos === top && top > 0).map((r) => r.name));
      else if (crashed.length) joke = crashJoke(crashed.map((r) => r.name), still.length);
      else if (k - lastJoke >= 2 && lost.length) joke = lostJoke(lost.map((r) => r.name));
      else if (k - lastJoke >= 2 && k > 0 && fastest.length) joke = starJoke(R[fastest[0].pid].name);
      if (joke && !last && still.length === 1 && crashed.length) joke = `${joke} ${lastOneJoke(still[0].name)}`;
      if (joke) { lastJoke = k; later(500, () => ctx.showJoke('#blJoke', [joke])); }
      if (last && top === K) window.confetti?.({ particleCount: 180, spread: 110, origin: { y: 0.55 } });
      if (joke) await wait(2500); else await sleep(2500); // con chiste, espera a que acabe de hablar
      if (!still.length) break;
    }
    if (!isRunning()) return;

    // 3) clasificación: más hitos y, a igualdad, menos tiempo
    const rows = rankRunners(all);
    publish({ phase: 'bells-summary', turnId, hitos: K, ranking: rows.map((r) => ({ id: r.pid, n: r.name, t: r.t, h: r.hitos, ms: r.time, pts: r.pts, lv: r.lives })) });
    show('bellsSummary');
    $('#blRank').classList.toggle('two', rows.length > 8);
    $('#blRank').innerHTML = rows.map((r, j) => `<li style="--c:${TEAMS[r.t]?.color || '#888'}" class="${r.hitos === K ? 'win' : ''}">
      <b>${j + 1}</b>${ctx.avatar(r.pid)}<span>${esc(r.name)}</span>
      <em>${r.hitos === K ? '🏆 META' : r.hitos ? `🔔 ${r.hitos} hito${r.hitos > 1 ? 's' : ''}` : '😶 ni un hito'}</em>
      <u>${r.dead ? '💥' : hearts(r.lives)}</u><small>${r.hitos ? fmtS(r.time) : ''}</small><i>${r.pts ? `+${r.pts}` : '0'}</i></li>`).join('');
    gsap.from('#blRank li', { y: 40, opacity: 0, stagger: 0.05, duration: 0.35 });
    if (rows[0]?.hitos === K) window.confetti?.({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
    await wait(8000);
  } finally {
    timers.forEach(clearTimeout);
    timers.clear();
    setSkip(null);
    unsub?.();
    ro.disconnect();
    clock.stop();
  }

  // Lleva a los que se estrellan hasta el sitio del golpe, en la carretera (antes de caer a la cuneta).
  function crashRun(list) {
    const box = $('#blRace').getBoundingClientRect();
    list.forEach((r, j) => {
      const el = runEl(r.pid);
      if (!el) return;
      const cx = (box.width * (X(r.crashAt) + X(r.crashAt + 1))) / 200;
      el.style.left = `${Math.round(cx + (j - (list.length - 1) / 2) * 12)}px`;
      el.style.top = `${Math.round(box.height * 0.5 - parseFloat(el.style.getPropertyValue('--s') || 40))}px`;
    });
  }
}
