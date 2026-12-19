// Ronda de dibujo (estilo ahorcado). Turnos alternos entre equipos: A1, B1, A2, B2…
// El dibujante recibe una frase de 3 palabras ("Papá Noel en calzonas"); sus compañeros ven los huecos
// (____ ____ en ________) y la escriben en el móvil. La PRIMERA persona que acierta una palabra se la
// lleva: se rellena para todos y sale un aviso con su nombre. Cada intento fallido resta y se entera
// todo el mundo. Al final, clasificación individual: los mejores y los paquetes.
import { TEAMS, esc } from './common.js';
import { fitCanvas, drawStrokes, watchSketch } from './sketch.js';
import { turnJokes, wordJoke, failJoke } from './jokes.js?v=20261219c';
import { voicedTpl } from './voice.js';
import { DRAW_PHRASES, isValidPhrase, fillPersona, wordPoints, FAIL_PENALTY, DRAWER_BONUS, HINT_AT, pickHint, maskHtml, parsePhrase, WORDS_PER_PHRASE } from './draw-words.js';

// Orden alterno. Los equipos más pequeños repiten dibujante (desde el primero) para que todos dibujen
// las mismas veces. Un equipo de 1 no juega: no tendría quien adivine.
export function turnOrder(teamMembers) {
  const playing = teamMembers.map((m, ti) => ({ m, ti })).filter((x) => x.m.length >= 2);
  const rounds = Math.max(0, ...playing.map((x) => x.m.length));
  const out = [];
  for (let n = 0; n < rounds; n++) for (const { m, ti } of playing) out.push({ ti, n, drawer: m[n % m.length] });
  return out;
}

// Procesa los intentos que escriben los móviles: guess[id] = { found: { j: ms }, fails, lastFail }.
// st = { words: { j: { id, ms } }, fails: { id: n } } se actualiza aquí. Devuelve las novedades en orden.
// Si dos aciertan la misma palabra a la vez, se la lleva el de menor tiempo (según su móvil).
// nowMs = tiempo del turno medido en la pantalla al recibirla (es el que puntúa: igual para todos).
export function ingest(guess, st, guesserIds, limitMs, nowMs = null) {
  const out = [];
  for (let j = 0; j < WORDS_PER_PHRASE; j++) {
    if (st.words[j]) continue;
    let best = null;
    for (const id of guesserIds) {
      const ms = guess?.[id]?.found?.[j];
      if (ms != null && ms <= limitMs + 500 && (!best || ms < best.ms)) best = { id, ms: Math.min(ms, limitMs) };
    }
    if (best) {
      if (nowMs != null) best.ms = Math.min(Math.round(nowMs), limitMs);
      st.words[j] = best;
      out.push({ t: 'word', id: best.id, j, ms: best.ms });
    }
  }
  for (const id of guesserIds) {
    const f = guess?.[id]?.fails || 0;
    for (let k = st.fails[id] || 0; k < f; k++) out.push({ t: 'fail', id, g: guess[id].lastFail || '' });
    st.fails[id] = Math.max(st.fails[id] || 0, f);
  }
  return out;
}

// Puntos de cada adivinador: sus palabras (las que acertó primero) menos sus fallos.
export function scoreTurn(st, guessers, limitMs) {
  return guessers.map(([id, p]) => {
    const mine = Object.values(st.words).filter((w) => w.id === id).map((w) => w.ms);
    const fails = st.fails[id] || 0;
    return { id, n: p.name, words: mine.length, ms: mine, fails, pts: mine.reduce((a, ms) => a + wordPoints(ms, limitMs), 0) - fails * FAIL_PENALTY };
  });
}

// Orden de la clasificación: puntos, menos fallos, más rápido de media.
export function rankPlayers(stats) {
  const avg = (s) => (s.ms.length ? s.ms.reduce((a, b) => a + b, 0) / s.ms.length : Infinity);
  return Object.entries(stats).map(([id, s]) => ({ id, ...s, avg: avg(s) }))
    .sort((a, b) => b.pts - a.pts || a.fails - b.fails || a.avg - b.avg);
}

const foundMap = (st) => Object.fromEntries(Object.keys(st.words).map((j) => [j, true]));

export async function roundDraw(ctx) {
  const { publish, settings, $, show, wait, sleep, speak, sfx, activePlayers, isRunning } = ctx;
  const gsap = window.gsap;
  const limitMs = Math.round(settings.drawSecs * 1000 * (ctx.FAST < 1 ? 0.3 : 1));
  const custom = (ctx.phrases || []).filter(isValidPhrase);
  const pool = custom.length ? custom : DRAW_PHRASES;
  const used = new Set();
  const pickPhrase = () => {
    let free = pool.filter((x) => !used.has(x));
    if (!free.length) { used.clear(); free = pool; }
    const x = free[Math.floor(Math.random() * free.length)];
    used.add(x);
    return x;
  };

  const teamMembers = TEAMS.slice(0, settings.teams).map((_, ti) => activePlayers()
    .filter(([, p]) => p.team === ti).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0)));
  // drawTurns > 0: solo N dibujos por equipo (pruebas rápidas); 0 = cada miembro dibuja una vez
  const order = turnOrder(teamMembers).filter((t) => !settings.drawTurns || t.n < settings.drawTurns);
  const stats = {};
  teamMembers.flat().forEach(([id, p]) => { stats[id] = { n: p.name, t: p.team, ok: 0, fails: 0, ms: [], pts: 0 }; });

  for (let k = 0; k < order.length && isRunning(); k++) {
    const { ti, drawer: [drawerId, drawer] } = order[k];
    const team = TEAMS[ti];
    await ctx.waitPlayers(teamMembers[ti].map(([id]) => id)); // se espera a quien se haya caído del equipo
    if (!isRunning()) break;
    const guessers = teamMembers[ti].filter(([id]) => id !== drawerId);
    const prompt = fillPersona(pickPhrase(), activePlayers().map(([, p]) => p.name));
    const turnId = `d${Date.now().toString(36)}${k}`;
    const common = { team: ti, turn: k + 1, turns: order.length, drawer: drawerId, drawerName: drawer.name, prompt, turnId, limitMs, guessers: guessers.map(([id]) => id) };

    // preparación: el dibujante lee su frase en el móvil
    show('draw');
    ctx.renderMiniScores('#drawScores');
    $('#drawTeam').innerHTML = `<span class="chip" style="--c:${team.color}">${team.emoji} ${esc(team.name)}</span> <span class="turn-n">Dibujo ${k + 1} / ${order.length}</span>`;
    $('#drawWho').textContent = drawer.name;
    $('#drawWho').style.color = team.color;
    $('#drawStamp').className = 'stamp';
    $('#drawStamp').innerHTML = '';
    $('#drawToast').innerHTML = '';
    $('#drawMask').innerHTML = maskHtml(prompt);
    $('#drawMask').classList.remove('reveal');
    $('#drawGuessers').innerHTML = guesserRows(guessers, { words: {}, fails: {} }, limitMs);
    $('#drawJoke').innerHTML = '';
    $('#drawTimer').textContent = Math.round(limitMs / 1000);
    gsap.set('#drawBar', { width: '100%' });
    const canvas = $('#drawCanvas');
    fitCanvas(canvas);
    drawStrokes(canvas, {});
    publish({ phase: 'draw-ready', ...common });
    speak(voicedTpl('Dibuja {n}, de {team}.', { n: drawer.name, team: team.name }));
    gsap.from('#drawWho', { scale: 0, rotation: -10, duration: 0.6, ease: 'back.out(2)' });
    gsap.from('#drawMask .mw', { y: -40, opacity: 0, stagger: 0.08, duration: 0.4 });
    for (let s = 4; s > 0 && isRunning(); s--) {
      $('#drawTimer').textContent = `${s}…`;
      sfx.tick();
      await sleep(1000);
    }
    if (!isRunning()) return;

    // dibujo en directo + respuestas
    sfx.go();
    const res = await drawTurn(ctx, { common, guessers, limitMs, canvas, prompt });
    if (!isRunning() || res.r === 'abort') return;
    const { st } = res;
    const rows = scoreTurn(st, guessers, limitMs);
    const found = Object.keys(st.words).length;
    const bonus = found * DRAWER_BONUS;
    rows.forEach((r) => {
      const s = stats[r.id];
      s.pts += r.pts; s.fails += r.fails; s.ok += r.words; s.ms.push(...r.ms);
    });
    stats[drawerId].pts += bonus;
    const total = rows.reduce((a, r) => a + r.pts, 0) + bonus;
    // a la cuenta de cada uno (los avisos flotantes ya salieron en directo)
    rows.forEach((r) => { ctx.joinRound(r.id); ctx.award(r.id, r.pts, r.words ? 'ok' : r.fails ? 'fail' : '', null); });
    ctx.joinRound(drawerId);
    ctx.award(drawerId, bonus, 'drawer', bonus ? '✏️ dibujante' : null);
    const first = Object.values(st.words).sort((a, b) => a.ms - b.ms)[0];
    const spammer = [...rows].sort((a, b) => b.fails - a.fails)[0];
    const name = (id) => guessers.find(([g]) => g === id)?.[1].name;
    const jokes = turnJokes({ drawerName: drawer.name, team: team.name, ok: found, of: WORDS_PER_PHRASE, pass: res.r === 'pass',
      fastest: first && { n: name(first.id), ms: first.ms }, spammer: spammer && { n: spammer.n, f: spammer.fails } });

    // resultado
    const all = found === WORDS_PER_PHRASE;
    publish({ phase: 'draw-result', ...common, r: res.r, rows, found, bonus, total, jokes });
    ctx.renderMiniScores('#drawScores');
    const stamp = $('#drawStamp');
    const sign = total >= 0 ? '+' : '';
    stamp.className = `stamp on ${found ? 'ok' : 'ko'}`;
    stamp.innerHTML = all ? `¡COMPLETA!<small>${sign}${total}</small>` : res.r === 'pass' ? `¡SE RINDE!<small>${sign}${total}</small>`
      : found ? `${found} DE ${WORDS_PER_PHRASE}<small>${sign}${total}</small>` : `¡NADIE!<small>${sign}${total}</small>`;
    $('#drawMask').innerHTML = maskHtml(prompt, { reveal: true, found: foundMap(st) });
    $('#drawMask').classList.add('reveal');
    $('#drawGuessers').innerHTML = resultRows(rows, drawer.name, bonus);
    gsap.fromTo(stamp, { scale: 3, rotation: -25, opacity: 0 }, { scale: 1, rotation: -8, opacity: 1, duration: 0.5, ease: 'back.out(1.8)' });
    if (found) { sfx.correct(); window.confetti?.({ particleCount: all ? 120 : 50, spread: 70, origin: { x: 0.35, y: 0.6 } }); } else sfx.wrong();
    await sleep(900);
    ctx.showJoke('#drawJoke', jokes);
    await wait(7000);
  }

  // la clasificación individual sale en el recuento común de la ronda (tally.js)
}

// Fila en directo de cada adivinador: palabras que se ha llevado, fallos y puntos.
function guesserRows(guessers, st, limitMs) {
  return scoreTurn(st, guessers, limitMs).map((r) => `<li class="${r.words ? 'done' : ''} ${r.fails && !r.words ? 'ko' : ''}"><b>${esc(r.n)}</b>`
    + `<em>${r.words ? `🟩×${r.words}` : ''}${r.fails ? ` <u>❌×${r.fails}</u>` : ''}</em>`
    + `<i class="pts ${r.pts < 0 ? 'neg' : ''}">${r.pts >= 0 ? '+' : ''}${r.pts}</i></li>`).join('')
    || '<li class="empty">Nadie adivina 🤷</li>';
}

function resultRows(rows, drawerName, bonus) {
  return rows.map((r) => `<li class="${r.words ? 'done' : 'ko'}"><b>${esc(r.n)}</b>`
    + `<em>${r.words ? `🟩×${r.words}` : 'nada'}${r.fails ? ` <u>❌×${r.fails}</u>` : ''}</em>`
    + `<i class="pts ${r.pts < 0 ? 'neg' : ''}">${r.pts >= 0 ? '+' : ''}${r.pts}</i></li>`).join('')
    + `<li class="drawer"><b>✏️ ${esc(drawerName)}</b><em>${bonus ? 'bonus de dibujante' : 'nadie le entiende'}</em><i class="pts">+${bonus}</i></li>`;
}

// Avisos en la pantalla: uno detrás de otro, ~2,4 s cada uno.
function toaster($) {
  const queue = [];
  let busy = false;
  const next = () => {
    const ev = queue.shift();
    if (!ev) { busy = false; return; }
    busy = true;
    const el = $('#drawToast');
    el.innerHTML = `<div class="toast ${ev.t}">${ev.t === 'word' ? '🎯' : '💩'} ${esc(ev.joke)}</div>`;
    window.gsap.fromTo(el.firstChild, { y: -40, scale: 0.6, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' });
    setTimeout(next, 2400);
  };
  return { push(ev) { queue.push(ev); if (!busy) next(); }, clear() { queue.length = 0; } };
}

// Espera a que se completen las 3 palabras, el dibujante se rinda (o R en el portátil), se acabe el
// tiempo o se aborte la partida (Esc). Las pistas de letras se publican al HINT_AT del tiempo.
function drawTurn(ctx, { common, guessers, limitMs, canvas, prompt }) {
  const { net, base, $, sfx, publish } = ctx;
  const { turnId } = common;
  const words = parsePhrase(prompt).filter((t) => !t.stop).map((t) => t.w);
  const ids = guessers.map(([id]) => id);
  const nameOf = (id) => guessers.find(([g]) => g === id)?.[1].name || '¿?';
  return new Promise((resolve) => {
    const t0 = performance.now();
    const startedAt = Date.now();
    let done = false;
    const st = { words: {}, fails: {} };
    const hints = [];
    const events = [];
    let evK = 0;
    const toast = toaster($);
    const pub = () => publish({ phase: 'draw', ...common, startedAt, hints: [...hints], words: st.words, events: events.slice(-8) });
    pub();
    const sketch = watchSketch(net, `${base}/draw/${turnId}/s`, canvas);
    const bar = window.gsap.to('#drawBar', { width: '0%', duration: limitMs / 1000, ease: 'none' });
    let lastSec = Math.ceil(limitMs / 1000);
    $('#drawTimer').textContent = lastSec;
    const repaint = () => $('#drawMask').innerHTML = maskHtml(prompt, { hints, found: foundMap(st) });
    const hintTimers = HINT_AT.map((f) => setTimeout(() => {
      const h = pickHint(prompt, hints);
      if (!h || done) return;
      hints.push(h);
      repaint();
      sfx.pop?.();
      pub();
    }, limitMs * f));
    const finish = (r) => {
      if (done) return;
      done = true;
      const ms = Math.min(performance.now() - t0, limitMs);
      clearInterval(iv);
      hintTimers.forEach(clearTimeout);
      bar.kill();
      toast.clear();
      $('#drawToast').innerHTML = '';
      unsubCtl();
      unsubGuess();
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('lc-abort', onAbort);
      ctx.setSkip(null);
      const strokes = sketch.strokes();
      sketch.stop();
      resolve({ r, ms, strokes, st });
    };
    const iv = setInterval(() => {
      const left = Math.ceil((limitMs - (performance.now() - t0)) / 1000);
      if (left < lastSec && left >= 0) {
        lastSec = left;
        $('#drawTimer').textContent = left;
        if (left <= 5) sfx.tickHard();
      }
      if (performance.now() - t0 >= limitMs) finish('timeout');
    }, 100);
    const unsubCtl = net.onValue(`${base}/drawCtl/${turnId}`, (v) => { if (v?.r === 'pass') finish('pass'); });
    const unsubGuess = net.onValue(`${base}/guess/${turnId}`, (v) => {
      if (done) return;
      const news = ingest(v || {}, st, ids, limitMs, performance.now() - t0);
      if (!news.length) return;
      for (const ev of news) {
        const n = nameOf(ev.id);
        const others = [common.drawerName, ...guessers.filter(([g]) => g !== ev.id).map(([, p]) => p.name)];
        const joke = ev.t === 'word' ? wordJoke(n, words[ev.j]) : failJoke(n, String(ev.g).slice(0, 24), FAIL_PENALTY, others[Math.floor(Math.random() * others.length)]);
        const full = { k: ++evK, t: ev.t, id: ev.id, n, team: common.team, j: ev.j ?? null, joke };
        events.push(full);
        toast.push(full);
        if (ev.t === 'word') sfx.correct(); else sfx.wrong();
        ctx.pop(n, ev.t === 'word' ? wordPoints(ev.ms, limitMs) : -FAIL_PENALTY, TEAMS[common.team].color, ev.t === 'word' ? `🎯 ${words[ev.j]}` : '');
      }
      repaint();
      $('#drawGuessers').innerHTML = guesserRows(guessers, st, limitMs);
      pub();
      if (Object.keys(st.words).length === WORDS_PER_PHRASE) setTimeout(() => finish('done'), 1500);
    });
    const onKey = (e) => { if (e.code === 'KeyR') finish('pass'); }; // R = se rinde (P es la pausa)
    const onAbort = () => finish('abort');
    document.addEventListener('keydown', onKey);
    window.addEventListener('lc-abort', onAbort);
    ctx.setSkip(null); // Espacio no hace nada aquí: un toque accidental no debe costar el dibujo
  });
}
