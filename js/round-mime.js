// MÍMICA — ronda de mímica. Calco de la ronda de dibujo (round-draw.js) sin lienzo: el mimo representa
// la frase de 3 palabras delante de todos y sus compañeros la escriben en el móvil (estilo ahorcado).
// Misma lógica y misma puntuación que el dibujo: la primera persona que acierta una palabra se la lleva,
// cada fallo resta, pistas de letras con el tiempo y bonus para el mimo por palabra sacada.
//
// Reutiliza del dibujo: turnos (turnOrder), intentos (ingest), puntos (scoreTurn) y las rutas de red
// guess/{turnId} y drawCtl/{turnId} (en los móviles, el mismo formulario de adivinar).
// Fases que publica: mime-ready → mime → mime-result.
//
// Para quitar la ronda: borrar este fichero, mime-words.js, jokes-mime.js, el bloque «MÍMICA» de
// css/style.css y las líneas marcadas «MÍMICA» (grep -n MÍMICA js/*.js *.html css/*.css).
import { TEAMS, esc } from './common.js';
import { wordJoke, failJoke } from './jokes.js?v=20261219c';
import { mimeTurnJokes, mimeIntro } from './jokes-mime.js';
import { turnOrder, ingest, scoreTurn } from './round-draw.js?v=20261219c';
import { isValidPhrase, wordPoints, FAIL_PENALTY, DRAWER_BONUS, HINT_AT, pickHint, maskHtml, parsePhrase, WORDS_PER_PHRASE } from './draw-words.js';
import { MIME_PHRASES } from './mime-words.js';
import { monoHtml } from './tally.js?v=20261219c';

const foundMap = (st) => Object.fromEntries(Object.keys(st.words).map((j) => [j, true]));

export async function roundMime(ctx) {
  const { publish, settings, $, show, wait, sleep, speak, sfx, activePlayers, isRunning } = ctx;
  const gsap = window.gsap;
  const limitMs = Math.round(settings.mimeSecs * 1000 * (ctx.FAST < 1 ? 0.3 : 1));
  const custom = (ctx.mimePhrases || []).filter(isValidPhrase);
  const pool = custom.length ? custom : MIME_PHRASES;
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
  // mimeTurns > 0: solo N mímicas por equipo; 0 = cada miembro hace una
  const order = turnOrder(teamMembers).filter((t) => !settings.mimeTurns || t.n < settings.mimeTurns);

  for (let k = 0; k < order.length && isRunning(); k++) {
    const { ti, drawer: [mimeId, mime] } = order[k];
    const team = TEAMS[ti];
    await ctx.waitPlayers(teamMembers[ti].map(([id]) => id)); // se espera a quien se haya caído del equipo
    if (!isRunning()) break;
    const guessers = teamMembers[ti].filter(([id]) => id !== mimeId);
    const prompt = pickPhrase();
    const turnId = `m${Date.now().toString(36)}${k}`;
    // drawer/drawerName: mismos campos que el dibujo (los usan los bots y el formulario de los móviles)
    const common = { team: ti, turn: k + 1, turns: order.length, drawer: mimeId, drawerName: mime.name, prompt, turnId, limitMs, guessers: guessers.map(([id]) => id) };

    // preparación: el mimo lee su frase en el móvil y sale delante
    show('mime');
    ctx.renderMiniScores('#mimeScores');
    $('#mimeTeam').innerHTML = `<span class="chip" style="--c:${team.color}">${team.emoji} ${esc(team.name)}</span> <span class="turn-n">Mímica ${k + 1} / ${order.length}</span>`;
    $('#mimeWho').textContent = mime.name;
    $('#mimeWho').style.color = team.color;
    $('#mimeStamp').className = 'stamp';
    $('#mimeStamp').innerHTML = '';
    $('#mimeToast').innerHTML = '';
    $('#mimeMask').innerHTML = maskHtml(prompt);
    $('#mimeMask').classList.remove('reveal');
    $('#mimeGuessers').innerHTML = guesserRows(guessers, { words: {}, fails: {} }, limitMs);
    $('#mimeJoke').innerHTML = '';
    $('#mimeTimer').textContent = Math.round(limitMs / 1000);
    $('#mimeActor').innerHTML = monoHtml(ctx, mimeId, 'idle', team.color);
    $('#mimeSign').textContent = '¡Sal delante!';
    gsap.set('#mimeBar', { width: '100%' });
    publish({ phase: 'mime-ready', ...common });
    speak(mimeIntro(mime.name, team.name));
    gsap.from('#mimeWho', { scale: 0, rotation: -10, duration: 0.6, ease: 'back.out(2)' });
    gsap.from('#mimeActor .mono', { y: '-60vh', duration: 0.8, ease: 'bounce.out' });
    gsap.from('#mimeMask .mw', { y: -40, opacity: 0, stagger: 0.08, duration: 0.4 });
    for (let s = 5; s > 0 && isRunning(); s--) { // 1 s más que el dibujo: hay que levantarse y salir
      $('#mimeTimer').textContent = `${s}…`;
      sfx.tick();
      await sleep(1000);
    }
    if (!isRunning()) return;

    // mímica en directo + respuestas
    sfx.go();
    $('#mimeSign').textContent = '🤐 ¡Sin hablar!';
    $('#mimeActor .mono').className = 'mono dance';
    gsap.fromTo('#mimeSign', { scale: 2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' });
    const res = await mimeTurn(ctx, { common, guessers, limitMs, prompt });
    if (!isRunning() || res.r === 'abort') return;
    const { st } = res;
    const rows = scoreTurn(st, guessers, limitMs);
    const found = Object.keys(st.words).length;
    const bonus = found * DRAWER_BONUS;
    const total = rows.reduce((a, r) => a + r.pts, 0) + bonus;
    rows.forEach((r) => { ctx.joinRound(r.id); ctx.award(r.id, r.pts, r.words ? 'ok' : r.fails ? 'fail' : '', null); });
    ctx.joinRound(mimeId);
    ctx.award(mimeId, bonus, 'mimer', bonus ? '🎭 mimo' : null);
    const first = Object.values(st.words).sort((a, b) => a.ms - b.ms)[0];
    const spammer = [...rows].sort((a, b) => b.fails - a.fails)[0];
    const name = (id) => guessers.find(([g]) => g === id)?.[1].name;
    const jokes = mimeTurnJokes({ mimeName: mime.name, team: team.name, ok: found, of: WORDS_PER_PHRASE, pass: res.r === 'pass',
      fastest: first && { n: name(first.id), ms: first.ms }, spammer: spammer && { n: spammer.n, f: spammer.fails } });

    // resultado
    const all = found === WORDS_PER_PHRASE;
    publish({ phase: 'mime-result', ...common, r: res.r, rows, found, bonus, total, jokes });
    ctx.renderMiniScores('#mimeScores');
    const stamp = $('#mimeStamp');
    const sign = total >= 0 ? '+' : '';
    stamp.className = `stamp on ${found ? 'ok' : 'ko'}`;
    stamp.innerHTML = all ? `¡COMPLETA!<small>${sign}${total}</small>` : res.r === 'pass' ? `¡SE RINDE!<small>${sign}${total}</small>`
      : found ? `${found} DE ${WORDS_PER_PHRASE}<small>${sign}${total}</small>` : `¡NADIE!<small>${sign}${total}</small>`;
    $('#mimeActor .mono').className = `mono ${found ? 'cheer' : 'sad'}`;
    $('#mimeSign').textContent = ''; // la frase ya sale destapada al lado; aquí manda el sello
    $('#mimeMask').innerHTML = maskHtml(prompt, { reveal: true, found: foundMap(st) });
    $('#mimeMask').classList.add('reveal');
    $('#mimeGuessers').innerHTML = resultRows(rows, mime.name, bonus);
    gsap.fromTo(stamp, { scale: 3, rotation: -25, opacity: 0 }, { scale: 1, rotation: -8, opacity: 1, duration: 0.5, ease: 'back.out(1.8)' });
    if (found) { sfx.correct(); window.confetti?.({ particleCount: all ? 120 : 50, spread: 70, origin: { x: 0.35, y: 0.6 } }); } else sfx.wrong();
    await sleep(900);
    ctx.showJoke('#mimeJoke', jokes);
    await wait(7000);
  }
  // la clasificación individual sale en el recuento común de la ronda (tally.js)
}

function guesserRows(guessers, st, limitMs) {
  return scoreTurn(st, guessers, limitMs).map((r) => `<li class="${r.words ? 'done' : ''} ${r.fails && !r.words ? 'ko' : ''}"><b>${esc(r.n)}</b>`
    + `<em>${r.words ? `🟩×${r.words}` : ''}${r.fails ? ` <u>❌×${r.fails}</u>` : ''}</em>`
    + `<i class="pts ${r.pts < 0 ? 'neg' : ''}">${r.pts >= 0 ? '+' : ''}${r.pts}</i></li>`).join('')
    || '<li class="empty">Nadie adivina 🤷</li>';
}

function resultRows(rows, mimeName, bonus) {
  return rows.map((r) => `<li class="${r.words ? 'done' : 'ko'}"><b>${esc(r.n)}</b>`
    + `<em>${r.words ? `🟩×${r.words}` : 'nada'}${r.fails ? ` <u>❌×${r.fails}</u>` : ''}</em>`
    + `<i class="pts ${r.pts < 0 ? 'neg' : ''}">${r.pts >= 0 ? '+' : ''}${r.pts}</i></li>`).join('')
    + `<li class="drawer"><b>🎭 ${esc(mimeName)}</b><em>${bonus ? 'bonus de mimo' : 'nadie le entiende'}</em><i class="pts">+${bonus}</i></li>`;
}

function toaster($) {
  const queue = [];
  let busy = false;
  const next = () => {
    const ev = queue.shift();
    if (!ev) { busy = false; return; }
    busy = true;
    const el = $('#mimeToast');
    el.innerHTML = `<div class="toast ${ev.t}">${ev.t === 'word' ? '🎯' : '💩'} ${esc(ev.joke)}</div>`;
    window.gsap.fromTo(el.firstChild, { y: -40, scale: 0.6, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' });
    setTimeout(next, 2400);
  };
  return { push(ev) { queue.push(ev); if (!busy) next(); }, clear() { queue.length = 0; } };
}

// Espera a que se completen las 3 palabras, el mimo se rinda (o R en el portátil), se acabe el tiempo
// o se aborte la partida (Esc). Pistas de letras al HINT_AT del tiempo, como en el dibujo.
function mimeTurn(ctx, { common, guessers, limitMs, prompt }) {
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
    const pub = () => publish({ phase: 'mime', ...common, startedAt, hints: [...hints], words: st.words, events: events.slice(-8) });
    pub();
    const bar = window.gsap.to('#mimeBar', { width: '0%', duration: limitMs / 1000, ease: 'none' });
    let lastSec = Math.ceil(limitMs / 1000);
    $('#mimeTimer').textContent = lastSec;
    const repaint = () => { $('#mimeMask').innerHTML = maskHtml(prompt, { hints, found: foundMap(st) }); };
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
      $('#mimeToast').innerHTML = '';
      unsubCtl();
      unsubGuess();
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('lc-abort', onAbort);
      ctx.setSkip(null);
      resolve({ r, ms, st });
    };
    const iv = setInterval(() => {
      const left = Math.ceil((limitMs - (performance.now() - t0)) / 1000);
      if (left < lastSec && left >= 0) {
        lastSec = left;
        $('#mimeTimer').textContent = left;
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
      $('#mimeGuessers').innerHTML = guesserRows(guessers, st, limitMs);
      pub();
      if (Object.keys(st.words).length === WORDS_PER_PHRASE) setTimeout(() => finish('done'), 1500);
    });
    const onKey = (e) => { if (e.code === 'KeyR') finish('pass'); }; // R = se rinde (P es la pausa)
    const onAbort = () => finish('abort');
    document.addEventListener('keydown', onKey);
    window.addEventListener('lc-abort', onAbort);
    ctx.setSkip(null); // Espacio no hace nada aquí: un toque accidental no debe costar la mímica
  });
}
