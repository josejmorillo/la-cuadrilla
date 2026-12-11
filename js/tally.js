// Puntos claros para todas las rondas y sus animaciones comunes:
//  · PTS: acertar +10, fallar −5, el más rápido +5 (cada ronda lo traduce a su juego).
//  · pop(): aviso flotante "Jose +10" / "Paco −5" mientras se juega, con alguna pulla de vez en cuando.
//  · runTally(): recuento al acabar cada ronda, equipo a equipo, en pirámide y con la cuenta en directo;
//    después, las barras de la ronda (eje en el cero: lo negativo, hacia abajo) y el ganador.
//  · runFinal(): lo mejor y lo peor de cada ronda y la suma de todas las rondas.
import { TEAMS, esc } from './common.js';
import { voicedTpl } from './voice.js';

export const PTS = { ok: 10, fail: -5, fast: 5, drawer: 5, star: 5, crash: -5 };
export const ROUND_ICON = { quiz: '❓', draw: '✏️', music: '🎵', sleigh: '🦌' };

const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const sign = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

// ---------- títulos de cada jugador en el recuento ----------
const TOP = {
  quizFast: ['Billy el rápido', 'Rayo veloz', 'Dedo de oro'],
  quiz: ['Cerebrito', 'Enciclopedia andante', 'Sabelotodo'],
  draw: ['Lee mentes', 'Adivino oficial', 'Ojo de halcón'],
  drawer: ['Picasso', 'Artista del año'],
  music: ['Virtuoso', 'Mozart de barrio', 'Ritmo en las venas'],
  sleigh: ['Motor a reacción', 'Turbo navideño', 'Pedorro mayor'],
};
const WORST = ['Pobrecito', '¿Podemos echarlo?', 'Lastre oficial', 'Decorativo', 'Mejor ni hablar', 'Que alguien le ayude'];
const GOOD = ['Cumplidor', 'Aporta', 'Majete', 'Hace lo que puede', 'Fiable'];
const ZERO = ['Ni fu ni fa', 'De adorno', 'Turista'];
const BAD = ['Resta más que suma', 'Fichaje dudoso', 'En prácticas'];

// rows ordenadas de mejor a peor: [{ pid, pts, why }] → { pid: título }
export function roundTags(id, rows) {
  const out = {};
  const used = new Set();
  const fresh = (list) => { const free = list.filter((x) => !used.has(x)); const x = pick(free.length ? free : list); used.add(x); return x; };
  rows.forEach((r) => { out[r.pid] = fresh(r.pts > 0 ? GOOD : r.pts < 0 ? BAD : ZERO); });
  const top = rows[0];
  if (top && top.pts > 0) {
    let list = TOP[id] || GOOD;
    if (id === 'quiz' && (top.why?.fast || 0) > 0) list = TOP.quizFast;
    if (id === 'draw' && (top.why?.drawer || 0) > (top.why?.ok || 0)) list = TOP.drawer;
    out[top.pid] = fresh(list);
  } else if (top && rows.length > 1) out[top.pid] = 'El menos malo';
  const last = rows[rows.length - 1];
  if (rows.length >= 2 && last.pts < top.pts && (last.pts <= 0 || rows.length >= 4)) out[last.pid] = fresh(WORST);
  return out;
}

// ---------- avisos flotantes durante la ronda ----------
const NEG_JOKES = ['¿Podemos echarlo?', 'Que alguien le quite el móvil', 'Fichaje del año…', 'Eso no suma, ¿eh?', 'Hay que hablar de lo tuyo', 'Ay, madre…'];
let lastJoke = 0;
function layer() {
  let el = document.getElementById('pops');
  if (!el) { el = document.createElement('div'); el.id = 'pops'; document.body.append(el); }
  return el;
}
function addPop(html, cls, color) {
  const box = layer();
  const d = document.createElement('div');
  d.className = `pop ${cls}`;
  d.style.setProperty('--c', color || '#ffc93c');
  d.innerHTML = html;
  box.append(d);
  while (box.children.length > 6) box.firstChild.remove();
  const gsap = window.gsap;
  gsap.fromTo(d, { x: 140, opacity: 0, scale: 0.6 }, { x: 0, opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(2)' });
  setTimeout(() => gsap.to(d, { opacity: 0, y: -24, duration: 0.4, onComplete: () => d.remove() }), cls.includes('joke') ? 3200 : 2400);
}
// "Jose +10" (con nota opcional). Si resta, a veces cae una pulla.
export function pop(name, pts, color, note = '') {
  addPop(`<b>${esc(name)}</b><i>${sign(pts)}</i>${note ? `<em>${esc(note)}</em>` : ''}`, pts < 0 ? 'neg' : '', color);
  if (pts < 0) maybeJoke(name);
}
export function maybeJoke(name) {
  if (Date.now() - lastJoke < 15000 || Math.random() > 0.35) return null;
  lastJoke = Date.now();
  const j = `${name}… ${pick(NEG_JOKES).toLowerCase()}`;
  setTimeout(() => addPop(`🎙️ ${esc(j)}`, 'joke'), 450);
  return j;
}
export const clearPops = () => { const el = document.getElementById('pops'); if (el) el.innerHTML = ''; };

// ---------- monigotes: la cara del jugador encima de un cuerpo de palitos animado ----------
// mood: 'idle' (balanceo), 'dance' (mientras se suman puntos), 'cheer' (brazos arriba y saltos), 'sad' (cabizbajo).
export function monoHtml(ctx, pid, mood = 'idle', color = '#888') {
  const head = ctx.avatar ? ctx.avatar(pid) : '<span class="ava none">?</span>';
  const delay = -((pid.length * 37 + pid.charCodeAt(0) * 13) % 100) / 100; // cada uno a su ritmo
  return `<span class="mono ${mood}" data-pid="${esc(pid)}" style="--c:${color};--d:${delay}s"><span class="mono-head">${head}</span>`
    + `<svg class="mono-body" viewBox="-10 0 60 46" aria-hidden="true">`
    + '<line class="arm l" x1="20" y1="8" x2="0" y2="24"/><line class="arm r" x1="20" y1="8" x2="40" y2="24"/>'
    + '<line class="leg l" x1="20" y1="25" x2="11" y2="44"/><line class="leg r" x1="20" y1="25" x2="29" y2="44"/>'
    + '<line class="torso" x1="20" y1="5" x2="20" y2="26"/></svg><span class="mono-fx"></span></span>';
}
export const setMood = (els, mood) => [].concat(els).forEach((el) => { if (el) el.className = `mono ${mood}`; });
const mobHtml = (ctx, list, color) => `<div class="mob" style="--n:${Math.max(1, list.length)}">${list.map((r) => monoHtml(ctx, r.pid, 'idle', color)).join('')}</div>`;

// ---------- barras con eje en el cero ----------
// La altura es proporcional a los puntos (sin mínimo fijo) y lo negativo baja por debajo de la línea del cero.
// stacks[ti] = lista de segmentos [{ v, label }] (en la ronda, uno; en la suma final, uno por ronda).
export function barsHtml(teams, stacks, { acc = null, mobs = null } = {}) {
  const posSum = stacks.map((l) => l.reduce((a, x) => a + Math.max(0, x.v), 0));
  const negSum = stacks.map((l) => l.reduce((a, x) => a + Math.max(0, -x.v), 0));
  const maxPos = Math.max(0, ...posSum);
  const maxNeg = Math.max(0, ...negSum);
  const span = maxPos + maxNeg || 1;
  const posPct = maxPos + maxNeg ? (100 * maxPos) / span : 100;
  // Con monigotes, la corona va al lado de la cifra y la cifra y la cuadrilla viajan encima de la barra, en un
  // hueco reservado arriba del gráfico (--head): nada se sale ni tapa el título.
  return `<div class="t-bars ${mobs ? 'with-mob' : ''}">${teams.map((t, ti) => `<div class="t-col" style="--c:${t.color}">
      ${mobs ? '' : '<div class="crown"></div>'}
      <div class="plot">
        <div class="pos" style="height:${posPct}%">${mobs ? `${mobs[ti] || ''}<div class="num-row"><div class="crown"></div><div class="num">?</div></div>` : '<div class="num">?</div>'}</div>
        <div class="zero"></div>
        <div class="neg" style="height:${100 - posPct}%"></div>
      </div>
      <div class="name">${t.emoji} ${esc(t.name)}</div>
      ${acc ? `<div class="acc">General: <b>${acc[ti]}</b></div>` : ''}</div>`).join('')}</div>`;
}
// Añade un segmento a la columna (crece desde el cero) y devuelve su elemento.
export function addSeg(col, v, label, maxes) {
  const [maxPos, maxNeg] = maxes;
  const neg = v < 0;
  const area = col.querySelector(neg ? '.neg' : '.pos');
  const seg = document.createElement('div');
  seg.className = `seg ${neg ? 'neg' : ''}`;
  seg.innerHTML = label ? `<span>${label}</span>` : '';
  if (neg) area.append(seg); else area.insertBefore(seg, area.querySelector('.mob') || area.querySelector('.num'));
  const room = col.querySelector('.mob') ? 100 : 82; // sin monigotes, 18 % libre para la cifra; con ellos, van en --head
  const pct = room * (neg ? (maxNeg ? -v / maxNeg : 0) : maxPos ? v / maxPos : 0);
  window.gsap.fromTo(seg, { height: '0%' }, { height: `${pct}%`, duration: 1.2, ease: 'power2.out' });
  return seg;
}
export const maxesOf = (stacks) => [
  Math.max(0, ...stacks.map((l) => l.reduce((a, x) => a + Math.max(0, x.v), 0))),
  Math.max(0, ...stacks.map((l) => l.reduce((a, x) => a + Math.max(0, -x.v), 0))),
];

// Comentarios irónicos tras la pirámide de cada equipo ({best}, {worst}, {team})
const PYR_JOKES = [
  '{best} lleva al equipo a cuestas… y {worst} va de paquete.',
  '{worst}, tranquilo, que lo importante es participar. Eso dicen.',
  'Con {best} así, {team} casi no necesita al resto. Casi.',
  '{worst} ha venido por el turrón, ¿verdad?',
  'Aplausos para {best}. Y para {worst}… un abrazo, que lo necesita.',
  '{worst}, el año que viene te fichamos para el equipo rival. Por el bien de todos.',
  '{best} brillando y {worst} haciendo bulto. Un equipo equilibrado.',
  'Si {worst} no hubiera jugado, {team} iría mejor. Es matemática.',
];
const PYR_SOLO = ['{best} contra el mundo. Y el mundo va ganando.', '{best}, equipo de uno: sin nadie a quien echar la culpa.'];
const WIN_LINES = [
  'Redoble de tambores… y de estómagos, que aún queda turrón. El ganador de esta ronda es…',
  'El equipo que esta noche no friega los platos… de momento… es…',
  'Que levante la mano quien pensaba que iba a ganar… Ya podéis bajarla. El ganador de la ronda es…',
  'Y el equipo que se va a poner insoportable durante la cena es…',
  'Con la humildad que les caracteriza, ganan esta ronda…',
];
const RECAP_JOKES = [
  'A los de la derecha: no pasa nada, en Navidad se perdona todo. Casi todo.',
  'Los de la medalla, a presumir. Los del payaso, a fregar.',
  'Hay talento en esta mesa… repartido de aquella manera.',
  'Que no cunda el pánico: el año que viene, más y peor.',
];
// Espacio mientras habla el presentador durante el recuento: se calla, la pantalla se completa de golpe y,
// el resto del recuento, ya sin chistes (solo los datos).
const SHUT_UP = ['Vale, me callo.', 'Vale, vale… me callo.', 'Vale, me callo. Qué poco sentido del humor.'];
//  h.sec(): empieza una pantalla (Espacio → h.fire). h.cut: se pulsó en esta pantalla. h.hushed: ya sin chistes.
//  h.nap(ms) / h.race(p): esperas que se acaban al pulsar Espacio. h.quiet: termina el "Vale, me callo".
function hush(ctx) {
  const h = { cut: false, hushed: false, quiet: Promise.resolve() };
  let release = () => {};
  let gate = Promise.resolve();
  h.sec = () => {
    h.cut = false;
    gate = new Promise((r) => { release = r; });
    ctx.setSkip?.(h.fire);
  };
  h.fire = () => {
    if (h.cut) return;
    h.cut = true;
    ctx.setSkip?.(null);
    ctx.stop?.();
    if (!h.hushed) {
      h.hushed = true;
      const p = ctx.speak(pick(SHUT_UP));
      if (p) h.quiet = Promise.race([p, ctx.sleep(3000)]);
    }
    release();
  };
  h.end = () => ctx.setSkip?.(null);
  h.race = (p) => (h.cut ? Promise.resolve() : Promise.race([p, gate]));
  h.nap = (ms) => h.race(ctx.sleep(ms));
  return h;
}

// Para precalentar la voz pro: frases y plantillas del recuento, y los títulos (se dicen como hueco).
export const tallyVoice = () => [
  ...PYR_JOKES, ...PYR_SOLO, ...WIN_LINES, ...RECAP_JOKES, ...SHUT_UP,
  'Y ahora, veamos los mejores y los peores de cada equipo.', 'Veamos los puntos de esta ronda.', 'Y ahora, la suma de todas las rondas.',
  'Veamos {team}.', ...ORDINAL.map((o) => `${o} {team}.`), 'El mejor: {best}, «{bt}», con {bp}.', 'El menos malo: {best}, con {bp}.',
  ' Y el peor… {worst}, con {wp}.', '{team} suman un total de…', 'Y por último, {team}…', 'Y ahora, {team}…', 'Con un total de {pts}.',
  '¡Empate entre {teams}!', 'En la general, empate a {pts}.', 'En la general manda {team}, con {pts}.', 'En la general mandan {team}, con {pts}.',
];
export const tallyWords = () => [...new Set([...Object.values(TOP).flat(), ...WORST, ...GOOD, ...ZERO, ...BAD])];

// ---------- recuento de una ronda ----------
// Mismo formato en todas las rondas, con el presentador narrando:
//  1) "Veamos los mejores y los peores de cada equipo": pirámide de cada equipo (sin el total, para no destripar)
//     y, al acabar, el mejor y el peor dichos en voz alta.
//  2) "Veamos los puntos de esta ronda": cada equipo sube su barra por turnos con su total; redoble y ganador.
//  3) Cómo queda la general.
// Con voz, nada escrito: lo dice el presentador. Sin voz, los datos salen escritos (#tSay) y los chistes no salen.
// Espacio mientras habla: "Vale, me callo" (ver hush()).
export const spokenPts = (v) => (v === 1 ? 'un punto' : v === -1 ? 'menos un punto' : v < 0 ? `menos ${-v} puntos` : `${v} puntos`);
const ORDINAL = ['Empezamos por', 'Ahora,', 'Y por último,'];
const lower = (name) => name.replace(/^Los /, 'los ').replace(/^Las /, 'las ');
const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] || '');

// round = { id, title, players: { pid: { n, t, pts, why } } }
export async function runTally(ctx, round, roundNo) {
  const { $, show, publish, sleep, sfx, settings, scores } = ctx;
  const gsap = window.gsap;
  const teams = TEAMS.slice(0, settings.teams);
  const rows = Object.entries(round.players).map(([pid, r]) => ({ pid, ...r })).filter((r) => r.t < teams.length);
  const perTeam = teams.map((_, ti) => rows.filter((r) => r.t === ti).sort((a, b) => a.pts - b.pts)); // el mejor, arriba del todo
  const tags = Object.assign({}, ...perTeam.map((l) => roundTags(round.id, [...l].reverse()))); // títulos dentro de cada equipo
  round.tags = tags; // el gran final repite los mismos
  const totals = perTeam.map((l) => l.reduce((a, r) => a + r.pts, 0));
  const pubRows = rows.map((r) => ({ pid: r.pid, n: r.n, t: r.t, pts: r.pts, tag: tags[r.pid] }));
  const base = { phase: 'tally', title: round.title, rows: pubRows };
  clearPops();
  publish(base); // los totales de equipo no se mandan a los móviles hasta que se anuncian
  show('tally');
  $('#tKicker').textContent = `${ROUND_ICON[round.id] || ''} RONDA ${roundNo} · ${round.title}`;
  $('#tHint').innerHTML = '';
  const stage = $('#tStage');
  const h = hush(ctx);
  // El presentador dice la frase; espera a que acabe, con tope por si la voz se cuelga. Sin voz, los datos se
  // escriben (#tSay). joke: solo de viva voz, y nada si ya le han mandado callar.
  const say = async (text, { joke = false } = {}) => {
    if (h.cut || (joke && h.hushed)) return;
    await h.quiet; // que termine el "Vale, me callo"
    if (h.cut) return;
    const el = $('#tSay');
    if (el && !joke && !settings.voice) { el.textContent = text; gsap.fromTo(el, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }); }
    const talking = ctx.speak(text);
    if (!talking && joke) return;
    const cap = sleep(Math.min(9000, 1500 + text.length * 75));
    await h.race(talking ? Promise.race([talking, cap]) : sleep(Math.min(2600, 700 + text.length * 30)));
  };
  const jokeTeams = new Set(); // chiste tras la pirámide: en equipos alternos (uno sí, otro no), que se hace largo

  // 1) mejores y peores de cada equipo
  stage.innerHTML = '<h2 class="t-cmp">🏅 Los mejores y los peores 🤡</h2><p class="t-say" id="tSay"></p>';
  gsap.from('.t-cmp', { scale: 0.3, opacity: 0, duration: 0.6, ease: 'back.out(2)' });
  sfx.whoosh?.();
  h.sec();
  await say('Y ahora, veamos los mejores y los peores de cada equipo.');
  const withPlayers = teams.map((t, ti) => ({ t, ti, list: perTeam[ti] })).filter((x) => x.list.length);
  const odd = Math.random() < 0.5 ? 1 : 0;
  withPlayers.forEach((_, k) => { if (withPlayers.length === 1 || k % 2 === odd) jokeTeams.add(k); });
  for (let k = 0; k < withPlayers.length; k++) {
    const { t, list } = withPlayers[k];
    h.sec();
    stage.innerHTML = `<div class="t-team" style="--c:${t.color}">
      <h2>${t.emoji} ${esc(t.name)}</h2>
      <div class="t-pyr ${list.length >= 6 ? 'dense' : ''}" id="tPyr" style="--n:${list.length}"></div>
      <p class="t-say" id="tSay"></p></div>`;
    gsap.from('.t-team h2', { y: -80, opacity: 0, duration: 0.5, ease: 'back.out(2)' });
    const intro = voicedTpl(withPlayers.length === 1 ? 'Veamos {team}.' : `${ORDINAL[k === withPlayers.length - 1 && k > 0 ? 2 : Math.min(k, 1)]} {team}.`, { team: lower(t.name) });
    await say(intro);
    const step = list.length > 6 ? 380 : 600;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const w = list.length > 1 ? 100 - (40 * i) / (list.length - 1) : 80;
      const row = document.createElement('div');
      row.className = `t-row ${r.pts < 0 ? 'neg' : ''} ${i === list.length - 1 && r.pts > 0 ? 'best' : ''}`;
      row.style.width = `${w}%`;
      row.innerHTML = `${monoHtml(ctx, r.pid, 'idle', t.color)}<b>${esc(r.n)}</b><i>${sign(r.pts)}</i><em>${esc(tags[r.pid] || '')}</em>`;
      $('#tPyr').append(row);
      gsap.from(row, { y: -260, opacity: 0, duration: h.cut ? 0.25 : 0.5, ease: 'bounce.out' });
      if (h.cut) continue; // Espacio: el resto de la pirámide, de golpe
      if (r.pts < 0) sfx.wrong(); else sfx.tick();
      await h.nap(step);
    }
    const cutEarly = h.cut; // cortado a medio montar: se deja ver la pirámide hasta el siguiente Espacio
    // el mejor y el peor, en voz alta
    const best = list[list.length - 1];
    const worst = list.length > 1 && list[0].pts < best.pts ? list[0] : null;
    // Plantilla con huecos: nombres y títulos van con la voz pro (se reaprovechan); los puntos, con la del navegador.
    const wt = worst && tags[worst.pid] && WORST.includes(tags[worst.pid]) ? tags[worst.pid] : '';
    let tpl = list.length === 1 ? '{best}' : best.pts > 0 ? 'El mejor: {best}' : 'El menos malo: {best}';
    if (tags[best.pid] && (list.length === 1 || best.pts > 0)) tpl += ', «{bt}»';
    tpl += ', con {bp}.';
    if (worst) tpl += wt ? ` Y el peor… {worst}, con {wp}. {wt}${/[?!…]$/.test(wt) ? '' : '.'}` : ' Y el peor… {worst}, con {wp}.';
    const line = voicedTpl(tpl, { best: best.n, bt: tags[best.pid], bp: spokenPts(best.pts), worst: worst?.n, wp: worst ? spokenPts(worst.pts) : '', wt });
    const rowsEl = [...document.querySelectorAll('#tPyr .t-row')];
    gsap.fromTo(rowsEl[rowsEl.length - 1], { scale: 1 }, { scale: 1.08, duration: 0.3, yoyo: true, repeat: 1 });
    // el mejor lo celebra; el peor, cabizbajo (y los demás, a su aire)
    if (list.length === 1 || best.pts > 0) setMood(rowsEl[rowsEl.length - 1].querySelector('.mono'), 'cheer');
    if (worst) setTimeout(() => { setMood(rowsEl[0]?.querySelector('.mono'), 'sad'); rowsEl[0] && gsap.fromTo(rowsEl[0], { x: -10 }, { x: 10, duration: 0.06, repeat: 7, yoyo: true, clearProps: 'x' }); }, 1600 * ctx.FAST);
    await say(line);
    if (jokeTeams.has(k)) await say(voicedTpl(pick(worst ? PYR_JOKES : PYR_SOLO), { best: best.n, worst: worst?.n, team: lower(t.name) }), { joke: true });
    // Espacio con la pirámide ya montada = "siguiente"; si no, se espera al Espacio de siempre
    if (!h.cut || cutEarly) await ctx.waitSpace(k < withPlayers.length - 1 ? 'ver el siguiente equipo' : 'ver los puntos de la ronda');
  }

  // 2) puntos de la ronda, equipo a equipo
  const top = Math.max(...totals);
  const winners = teams.map((_, ti) => ti).filter((ti) => totals[ti] === top);
  const stacks = totals.map((v) => [{ v }]);
  const maxes = maxesOf(stacks);
  stage.innerHTML = `<h2 class="t-cmp">📊 Los puntos de la ronda</h2>${barsHtml(teams, stacks, { acc: teams.map((_, ti) => scores[ti] - totals[ti]), mobs: perTeam.map((l, ti) => mobHtml(ctx, [...l].reverse(), teams[ti].color)) })}<p class="t-say" id="tSay"></p>`;
  gsap.from('.t-cmp', { scale: 0.3, opacity: 0, duration: 0.6, ease: 'back.out(2)' });
  const cols = [...document.querySelectorAll('.t-col')];
  const monos = (ti) => [...cols[ti].querySelectorAll('.mono')];
  h.sec();
  await say('Veamos los puntos de esta ronda.');
  for (let ti = 0; ti < teams.length; ti++) {
    const col = cols[ti];
    const num = col.querySelector('.num');
    const o = { v: 0 };
    gsap.fromTo(col, { scale: 1 }, { scale: 1.06, duration: 0.25, yoyo: true, repeat: 1 });
    const pre = say(ti === 0 ? voicedTpl('{team} suman un total de…', { team: teams[ti].name })
      : voicedTpl(ti === teams.length - 1 && ti > 1 ? 'Y por último, {team}…' : 'Y ahora, {team}…', { team: lower(teams[ti].name) }));
    if (!h.cut) sfx.drumroll(1.2);
    setMood(monos(ti), 'dance'); // bailan mientras sube su barra
    addSeg(col, totals[ti], '', maxes);
    const count = gsap.to(o, { v: totals[ti], duration: 1.2, ease: 'power2.out', onUpdate: () => { num.textContent = Math.round(o.v); } });
    await Promise.all([pre, h.nap(1500)]);
    count.kill();
    num.textContent = totals[ti];
    gsap.fromTo(num, { scale: 1.6 }, { scale: 1, duration: 0.4, ease: 'back.out(2)' });
    if (totals[ti] < 0) { sfx.wrong(); gsap.fromTo(col, { x: -10 }, { x: 10, duration: 0.06, repeat: 5, yoyo: true, clearProps: 'x' }); } else sfx.correct();
    setMood(monos(ti), totals[ti] < 0 ? 'sad' : 'idle');
    await say(voicedTpl(ti === 0 ? '¡{pts}!' : 'Con un total de {pts}.', { pts: spokenPts(totals[ti]) }));
  }
  // ganador de la ronda
  if (teams.length > 1 && !h.cut) {
    await say(pick(WIN_LINES), { joke: true });
    if (!h.cut) { sfx.drumroll(1.4); await h.nap(1300); }
  }
  winners.forEach((ti) => { cols[ti].querySelector('.crown').textContent = '👑'; cols[ti].classList.add('win'); });
  // los ganadores lo celebran; los demás, cabizbajos (si hay más de un equipo)
  teams.forEach((_, ti) => setMood(monos(ti), winners.includes(ti) ? 'cheer' : teams.length > 1 ? 'sad' : 'idle'));
  gsap.from('.t-col.win .crown', { y: -120, opacity: 0, duration: 0.8, ease: 'bounce.out' });
  if (top > 0) window.confetti?.({ particleCount: 120, spread: 90, origin: { y: 0.6 } });
  sfx.fanfare?.();
  publish({ ...base, totals, scores: scores.slice(0, teams.length), winners });
  const wNames = winners.map((ti) => teams[ti].name);
  if (teams.length > 1) await say(winners.length > 1 ? voicedTpl('¡Empate entre {teams}!', { teams: listNames(wNames.map(lower)) }) : voicedTpl('¡{team}!', { team: wNames[0] }));
  // 3) la general
  cols.forEach((col, ti) => {
    const acc = col.querySelector('.acc b');
    const o = { v: scores[ti] - totals[ti] };
    gsap.to(o, { v: scores[ti], duration: 1, onUpdate: () => { acc.textContent = Math.round(o.v); } });
    gsap.fromTo(col.querySelector('.acc'), { scale: 1 }, { scale: 1.25, duration: 0.3, yoyo: true, repeat: 1 });
  });
  if (teams.length > 1) {
    const lead = Math.max(...scores.slice(0, teams.length));
    const leaders = teams.map((t, ti) => ti).filter((ti) => scores[ti] === lead);
    await say(leaders.length > 1 ? voicedTpl('En la general, empate a {pts}.', { pts: spokenPts(lead) })
      : voicedTpl(`En la general manda${/^L[oa]s /.test(teams[leaders[0]].name) ? 'n' : ''} {team}, con {pts}.`, { team: lower(teams[leaders[0]].name), pts: spokenPts(lead) }));
  }
  await h.nap(600);
  await h.quiet;
  h.end();
}

// ---------- gran final ----------
// Lo mejor y lo peor de cada ronda; después, las rondas se van sumando en barras apiladas.
export async function runFinal(ctx, ledger) {
  const { $, show, publish, sleep, sfx, speak, settings } = ctx;
  const gsap = window.gsap;
  const teams = TEAMS.slice(0, settings.teams);
  clearPops();
  show('tally');
  $('#tKicker').textContent = '🏆 LO MEJOR Y LO PEOR DE LA NOCHE';
  $('#tHint').innerHTML = '';
  const stage = $('#tStage');
  const h = hush(ctx);
  h.sec();
  const lines = ledger.map((round) => {
    const rows = Object.entries(round.players).map(([pid, r]) => ({ pid, ...r })).filter((r) => r.t < teams.length).sort((a, b) => b.pts - a.pts);
    if (!rows.length) return null;
    // Los títulos que ya se vieron en el recuento de la ronda (si no, salían otros al azar: "Rayo veloz" → "Dedo de oro")
    const tags = { ...roundTags(round.id, rows), ...(round.tags || {}) };
    const best = rows[0];
    const worst = rows.length > 1 && rows[rows.length - 1].pts < best.pts ? rows[rows.length - 1] : null;
    return { round, best, worst, bestTag: tags[best.pid], worstTag: worst ? tags[worst.pid] : '' };
  }).filter(Boolean);
  publish({ phase: 'final-recap', lines: lines.map((l) => ({ title: l.round.title, best: l.best.n, worst: l.worst?.n || '' })) });
  stage.innerHTML = `<div class="f-recap">${lines.map((l) => `<div class="f-line">
      <span class="f-round">${ROUND_ICON[l.round.id] || ''} ${esc(l.round.title)}</span>
      <span class="f-best" style="--c:${TEAMS[l.best.t].color}"><i class="f-medal">🏅</i>${monoHtml(ctx, l.best.pid, 'cheer', TEAMS[l.best.t].color)}<span class="f-txt"><b>${esc(l.best.n)}</b> ${sign(l.best.pts)} <em>${esc(l.bestTag)}</em></span></span>
      ${l.worst ? `<span class="f-worst" style="--c:${TEAMS[l.worst.t].color}"><i class="f-medal">🤡</i>${monoHtml(ctx, l.worst.pid, 'sad', TEAMS[l.worst.t].color)}<span class="f-txt"><b>${esc(l.worst.n)}</b> ${sign(l.worst.pts)} <em>${esc(l.worstTag)}</em></span></span>` : '<span></span>'}
    </div>`).join('')}</div>`;
  let lastAnim = Promise.resolve();
  for (const el of document.querySelectorAll('.f-line')) {
    const k = h.cut ? 0.3 : 1; // Espacio: el resto, de golpe
    gsap.from(el.querySelector('.f-round'), { x: -200, opacity: 0, duration: 0.4 * k });
    lastAnim = gsap.from(el.querySelector('.f-best'), { scale: 0, opacity: 0, duration: 0.5 * k, delay: 0.4 * k, ease: 'back.out(2)' });
    const w = el.querySelector('.f-worst');
    if (w) lastAnim = gsap.from(w, { y: 80, rotation: -12, opacity: 0, duration: 0.6 * k, delay: 1.1 * k, ease: 'bounce.out' });
    if (h.cut) continue;
    if (w) setTimeout(() => { if (!h.cut) sfx.wrong(); }, 1100 * ctx.FAST);
    sfx.tick();
    await h.nap(1900);
  }
  const cutEarly = h.cut;
  // el chiste, solo de viva voz
  const quip = pick(RECAP_JOKES);
  const talking = h.cut ? null : speak(quip);
  if (talking) await h.race(Promise.race([talking, sleep(9000)]));
  await lastAnim; // que acabe de caer el último 🤡 antes de la pausa
  if (!h.cut || cutEarly) await ctx.waitSpace('ver la suma de todas las rondas');
  await h.quiet;
  h.sec();

  // suma de todas las rondas: la barra es el total acumulado (sube o baja ronda a ronda; si es negativo,
  // por debajo del cero) y una etiqueta enseña lo que ha aportado cada ronda
  const perRound = ledger.map((round) => teams.map((_, ti) => Object.values(round.players).filter((r) => r.t === ti).reduce((a, r) => a + r.pts, 0)));
  const finals = teams.map((_, ti) => perRound.reduce((a, r) => a + r[ti], 0));
  const running = teams.map((_, ti) => perRound.map((_, r) => perRound.slice(0, r + 1).reduce((a, x) => a + x[ti], 0)));
  const maxes = [Math.max(0, ...running.flat()), Math.max(0, ...running.flat().map((v) => -v))];
  $('#tKicker').textContent = '🧮 LA SUMA DE TODAS LAS RONDAS';
  const teamPids = teams.map((_, ti) => {
    const seen = new Map();
    for (const round of ledger) for (const [pid, r] of Object.entries(round.players)) if (r.t === ti) seen.set(pid, { pid });
    return [...seen.values()];
  });
  stage.innerHTML = `<div class="f-stack">${barsHtml(teams, [[{ v: maxes[0] }, { v: -maxes[1] }]], { mobs: teamPids.map((l, ti) => mobHtml(ctx, l, teams[ti].color)) })}</div>`;
  speak('Y ahora, la suma de todas las rondas.');
  const cols = [...document.querySelectorAll('.f-stack .t-col')];
  const segs = cols.map((col) => {
    col.querySelector('.num').textContent = '0';
    // Sin la animación de addSeg (1,2 s hacia 0 %): seguía viva al acabar la de cada ronda (0,9 s) y dejaba
    // la barra a cero. Ocultas hasta que tengan altura (la negativa vacía enseñaba su borde rojo).
    const pos = addSeg(col, 0, '', maxes);
    const neg = addSeg(col, -1, '', maxes);
    gsap.killTweensOf([pos, neg]);
    gsap.set([pos, neg], { height: '0%', autoAlpha: 0 });
    col.querySelector('.name').insertAdjacentHTML('afterend', '<div class="f-chips"></div>');
    return { pos, neg };
  });
  const acc = teams.map(() => ({ v: 0 }));
  const pctOf = (v) => `${100 * (v >= 0 ? (maxes[0] ? v / maxes[0] : 0) : maxes[1] ? -v / maxes[1] : 0)}%`;
  for (let r = 0; r < ledger.length; r++) {
    const fast = h.cut ? 0.25 : 0.9;
    cols.forEach((col, ti) => {
      const v = perRound[r][ti];
      const now = running[ti][r];
      gsap.to(segs[ti].pos, { height: now > 0 ? pctOf(now) : '0%', autoAlpha: now > 0 ? 1 : 0, duration: fast, ease: 'power2.out', overwrite: true });
      gsap.to(segs[ti].neg, { height: now < 0 ? pctOf(now) : '0%', autoAlpha: now < 0 ? 1 : 0, duration: fast, ease: 'power2.out', overwrite: true });
      const chip = document.createElement('span');
      chip.className = `f-chip ${v < 0 ? 'neg' : ''}`;
      chip.textContent = `${ROUND_ICON[ledger[r].id] || ''} ${sign(v)}`;
      col.querySelector('.f-chips').append(chip);
      gsap.from(chip, { scale: 0, opacity: 0, duration: 0.4, ease: 'back.out(2)' });
      if (v < 0) gsap.fromTo(col, { x: -10 }, { x: 10, duration: 0.06, repeat: 5, yoyo: true, clearProps: 'x' });
      setMood([...col.querySelectorAll('.mono')], v < 0 ? 'sad' : 'dance'); // bailan si la ronda sumó
      const num = col.querySelector('.num');
      gsap.to(acc[ti], { v: now, duration: fast, overwrite: true, onUpdate: () => { num.textContent = Math.round(acc[ti].v); } });
    });
    if (h.cut) { await sleep(300); continue; }
    sfx.tick();
    await h.nap(1500);
  }
  cols.forEach((col, ti) => { gsap.killTweensOf(acc[ti]); col.querySelector('.num').textContent = finals[ti]; setMood([...col.querySelectorAll('.mono')], 'idle'); });
  if (!h.cut) { sfx.drumroll(1.6); await h.nap(2000); }
  await h.quiet;
  h.end();
  return finals;
}
