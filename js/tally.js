// Puntos claros para todas las rondas y sus animaciones comunes:
//  · PTS: acertar +10, fallar −5, el más rápido +5 (cada ronda lo traduce a su juego; las preguntas usan
//    una escalera por orden de acierto: QUIZ_LADDER en screen.js).
//  · pop(): aviso flotante "Jose +10" / "Paco −5" mientras se juega, con alguna pulla de vez en cuando.
//  · runTally(): recuento al acabar cada ronda, equipo a equipo, en pirámide y con la cuenta en directo;
//    después, las barras de la ronda (eje en el cero: lo negativo, hacia abajo) y el ganador.
//  · runFinal(): lo mejor y lo peor de cada ronda y la suma de todas las rondas.
import { TEAMS, esc } from './common.js';
import { voicedTpl } from './voice.js';

export const PTS = { ok: 10, fail: -5, fast: 5, drawer: 5, star: 5, crash: -5 };
export const ROUND_ICON = { quiz: '❓', draw: '✏️', mime: '🎭' /* MÍMICA */, music: '🎵', sleigh: '🦌', bells: '🔔' /* CAMPANAS */ };

const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const sign = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

// ---------- títulos de cada jugador en el recuento ----------
const TOP = {
  quizFast: ['Billy el rápido', 'Rayo veloz', 'Dedo de oro'],
  quiz: ['Cerebrito', 'Enciclopedia andante', 'Sabelotodo'],
  draw: ['Lee mentes', 'Adivino oficial', 'Ojo de halcón'],
  drawer: ['Picasso', 'Artista del año'],
  mime: ['Lee gestos', 'Intérprete oficial', 'Ojo clínico'], // MÍMICA
  mimer: ['Marcel Marceau', 'Actor del año', 'Chaplin de barrio'], // MÍMICA
  music: ['Virtuoso', 'Mozart de barrio', 'Ritmo en las venas'],
  sleigh: ['Motor a reacción', 'Turbo navideño', 'Pedorro mayor'],
  bells: ['Campanero mayor', 'Oído absoluto', 'Memoria de elefante'], // CAMPANAS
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
    if (id === 'mime' && (top.why?.mimer || 0) > (top.why?.ok || 0)) list = TOP.mimer; // MÍMICA
    out[top.pid] = fresh(list);
  } else if (top && rows.length > 1) out[top.pid] = 'El menos malo';
  const last = rows[rows.length - 1];
  // empatados en el último puesto: todos son "el peor" (no uno al azar)
  if (rows.length >= 2 && last.pts < top.pts && (last.pts <= 0 || rows.length >= 4)) rows.filter((r) => r.pts === last.pts).forEach((r) => { out[r.pid] = fresh(WORST); });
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
// Remate tras decir quién manda en la general (2026-12-19: solo del líder, nada de los de abajo)
const LEAD_TAILS = [
  'Disfrutadlo, que dura poco.',
  'Humildad, por favor.',
  'Qué bonito es vivir engañados.',
  'Que no se os suba el turrón a la cabeza.',
  'Disfrutadlo, que esto en casa no os pasa.',
  'Ya veréis qué poco os dura la sonrisa.',
];
const TIE_TAILS = ['Empate técnico. O de incompetencia, según se mire.', 'Tanto esfuerzo para acabar igual.'];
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
  ...PYR_JOKES, ...PYR_SOLO, ...WIN_LINES, ...LEAD_TAILS, ...TIE_TAILS, ...RECAP_JOKES, ...SHUT_UP,
  'Y ahora, la suma de todas las rondas.',
  'El mejor: {best}, «{bt}», con {bp}.', 'El menos malo: {best}, con {bp}.',
  ' Y el peor… {worst}, con {wp}.', ' Y los peores… {worst}, con {wp}.',
  '¡Empate entre {teams}!', 'En la general, empate a {pts}.', 'En la general manda {team}, con {pts}.', 'En la general mandan {team}, con {pts}.',
];
export const tallyWords = () => [...new Set([...Object.values(TOP).flat(), ...WORST, ...GOOD, ...ZERO, ...BAD])];

// ---------- recuento de una ronda ----------
// Todo en UNA pantalla (2026-12-11, antes eran una pirámide por equipo + barras, y se hacía largo):
//  1) una columna por equipo: van cayendo sus jugadores, del mejor al peor, todos los equipos a la vez;
//     el presentador dice el mejor y el peor de la ronda (y, a veces, un chiste).
//  2) los totales suben a la vez con la cuadrilla bailando; corona al ganador y la general debajo.
// Con voz, nada escrito: lo dice el presentador. Sin voz, los datos salen escritos (#tSay) y los chistes no salen.
// Espacio mientras habla: "Vale, me callo" (ver hush()).
export const spokenPts = (v) => (v === 1 ? 'un punto' : v === -1 ? 'menos un punto' : v < 0 ? `menos ${-v} puntos` : `${v} puntos`);
const lower = (name) => name.replace(/^Los /, 'los ').replace(/^Las /, 'las ');
const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] || '');

// Copa de cava de cada equipo: el nivel es su general (respecto al que más tiene). Líquido y burbujas recortados
// por la forma de la copa; .lead → rebosa espuma (el que manda en la general).
const BOWL = 'M7 3 L33 3 L30 38 Q20 47 10 38 Z';
const BOWL_TOP = 4;
const BOWL_BOTTOM = 45;
const levelY = (v, max) => BOWL_BOTTOM - (BOWL_BOTTOM - BOWL_TOP) * Math.max(0, Math.min(1, v / (max || 1)));
function glassSvg(ti, v, max) {
  const id = `gclip${ti}`;
  const bubbles = [8, 14, 20, 26, 31].map((x, k) => `<circle class="bub" cx="${x + 2}" cy="${44 - (k % 2) * 6}" r="${1.1 + (k % 3) * 0.4}" style="--d:${(k * 0.37).toFixed(2)}s"/>`).join('');
  return `<svg class="glass" viewBox="0 0 40 80" aria-hidden="true"><defs><clipPath id="${id}"><path d="${BOWL}"/></clipPath></defs>
    <g clip-path="url(#${id})"><rect class="liquid" x="0" y="${levelY(v, max)}" width="40" height="50"/><g class="bubs">${bubbles}</g></g>
    <ellipse class="foam" cx="20" cy="3.5" rx="15" ry="4"/>
    <path class="rim" d="${BOWL}"/><path class="stem" d="M20 46 L20 70 M10 75 Q20 69 30 75"/></svg>`;
}

// round = { id, title, players: { pid: { n, t, pts, why } } }
export async function runTally(ctx, round, roundNo) {
  const { $, show, publish, sleep, sfx, settings, scores } = ctx;
  const gsap = window.gsap;
  const teams = TEAMS.slice(0, settings.teams);
  const rows = Object.entries(round.players).map(([pid, r]) => ({ pid, ...r })).filter((r) => r.t < teams.length);
  const perTeam = teams.map((_, ti) => rows.filter((r) => r.t === ti).sort((a, b) => b.pts - a.pts)); // el mejor, arriba
  const tags = Object.assign({}, ...perTeam.map((l) => roundTags(round.id, l))); // títulos dentro de cada equipo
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

  // 1) las columnas, todas a la vez
  const most = Math.max(1, ...perTeam.map((l) => l.length));
  const acc0 = teams.map((_, ti) => scores[ti] - totals[ti]);
  const genMax0 = Math.max(1, ...acc0, ...scores.slice(0, teams.length)); // misma escala antes y después
  stage.innerHTML = `<div class="t-board ${settings.voice ? '' : 'with-say'}" style="--teams:${teams.length};--rows:${most}">${teams.map((t, ti) => `
    <div class="t-tcol" style="--c:${t.color}">
      <h3>${t.emoji} ${esc(t.name)}</h3>
      <div class="t-list"></div>
      <div class="t-foot">${mobHtml(ctx, perTeam[ti], t.color)}
        <div class="t-score">
          <div class="t-sum"><span class="crown"></span><b class="num">?</b><small>ronda</small></div>
          ${glassSvg(ti, acc0[ti], genMax0)}
          <div class="t-gen ${acc0[ti] < 0 ? 'neg' : ''}"><b>${acc0[ti]}</b><small>general</small></div>
        </div></div>
    </div>`).join('')}</div>${settings.voice ? '' : '<p class="t-say" id="tSay"></p>'}`; // con voz, sin texto (ni su hueco)
  const cols = [...stage.querySelectorAll('.t-tcol')];
  gsap.from('.t-tcol h3', { y: -80, opacity: 0, duration: 0.5, stagger: 0.12, ease: 'back.out(2)' });
  sfx.whoosh?.();
  h.sec();
  // 2026-12-19: sin frase de entrada y como mucho UN chiste por recuento (la mitad de las veces ninguno)
  const jokeAt = Math.random() < 0.5 ? (Math.random() < 0.5 ? 'pyr' : 'win') : '';
  for (let i = 0; i < most; i++) {
    perTeam.forEach((list, ti) => {
      const r = list[i];
      if (!r) return;
      const row = document.createElement('div');
      row.className = `t-row ${r.pts < 0 ? 'neg' : ''}`;
      row.dataset.pid = r.pid;
      row.innerHTML = `${ctx.avatar ? ctx.avatar(r.pid) : ''}<b>${esc(r.n)}</b><i>${sign(r.pts)}</i><em>${esc(tags[r.pid] || '')}</em>`;
      cols[ti].querySelector('.t-list').append(row);
      gsap.from(row, { y: -120, opacity: 0, duration: h.cut ? 0.2 : 0.45, ease: 'back.out(1.6)' });
    });
    if (h.cut) continue; // Espacio: el resto, de golpe
    if (perTeam.some((l) => l[i]?.pts < 0)) sfx.wrong(); else sfx.tick();
    await h.nap(most > 5 ? 180 : 260);
  }

  // el mejor y el peor de la ronda (de todos los equipos), en voz alta
  const all = [...rows].sort((a, b) => b.pts - a.pts);
  const best = all[0];
  const worstPts = all[all.length - 1]?.pts;
  const worsts = all.length > 1 && worstPts < best.pts ? all.filter((r) => r.pts === worstPts) : [];
  const rowOf = (pid) => stage.querySelector(`.t-row[data-pid="${pid}"]`);
  if (best) {
    rowOf(best.pid)?.classList.add('best');
    gsap.fromTo(rowOf(best.pid), { scale: 1 }, { scale: 1.08, duration: 0.3, yoyo: true, repeat: 1 });
  }
  worsts.forEach((w) => { const el = rowOf(w.pid); el?.classList.add('worst'); el && gsap.fromTo(el, { x: -8 }, { x: 8, duration: 0.06, repeat: 7, yoyo: true, clearProps: 'x' }); });
  if (best) {
    // Plantilla con huecos: nombres y títulos van con la voz pro (se reaprovechan); los puntos, con la del navegador.
    const w1 = worsts.length === 1 ? worsts[0] : null;
    const wt = w1 && WORST.includes(tags[w1.pid]) ? tags[w1.pid] : '';
    let tpl = best.pts > 0 ? 'El mejor: {best}' : 'El menos malo: {best}';
    if (tags[best.pid] && best.pts > 0) tpl += ', «{bt}»';
    tpl += ', con {bp}.';
    if (worsts.length) tpl += worsts.length > 1 ? ' Y los peores… {worst}, con {wp}.' : ` Y el peor… {worst}, con {wp}.${wt ? ` {wt}${/[?!…]$/.test(wt) ? '' : '.'}` : ''}`;
    await say(voicedTpl(tpl, { best: best.n, bt: tags[best.pid], bp: spokenPts(best.pts), worst: listNames(worsts.map((w) => w.n)), wp: worsts.length ? spokenPts(worstPts) : '', wt }));
    const w = worsts[0];
    if (jokeAt === 'pyr') await say(voicedTpl(pick(w ? PYR_JOKES : PYR_SOLO), { best: best.n, worst: w?.n, team: lower(teams[(w || best).t].name) }), { joke: true });
  }

  // 2) los totales, a la vez
  const top = Math.max(...totals);
  const winners = teams.map((_, ti) => ti).filter((ti) => totals[ti] === top);
  const monos = (ti) => [...cols[ti].querySelectorAll('.mono')];
  if (teams.length > 1 && jokeAt === 'win') await say(pick(WIN_LINES), { joke: true });
  if (!h.cut) sfx.drumroll(1.0);
  const counts = cols.map((col, ti) => {
    setMood(monos(ti), 'dance'); // bailan mientras sube su cifra
    const num = col.querySelector('.num');
    const o = { v: 0 };
    return gsap.to(o, { v: totals[ti], duration: h.cut ? 0.3 : 0.9, ease: 'power2.out', onUpdate: () => { num.textContent = Math.round(o.v); } });
  });
  await h.nap(1000);
  counts.forEach((c) => c.kill());
  cols.forEach((col, ti) => {
    const num = col.querySelector('.num');
    num.textContent = totals[ti];
    num.classList.toggle('neg', totals[ti] < 0);
    gsap.fromTo(num, { scale: 1.6 }, { scale: 1, duration: 0.4, ease: 'back.out(2)' });
  });
  winners.forEach((ti) => { cols[ti].querySelector('.crown').textContent = '👑'; cols[ti].classList.add('win'); });
  // los ganadores lo celebran; los demás, cabizbajos (si hay más de un equipo)
  teams.forEach((_, ti) => setMood(monos(ti), winners.includes(ti) ? 'cheer' : teams.length > 1 ? 'sad' : 'idle'));
  gsap.from('.t-tcol.win .crown', { y: -120, opacity: 0, duration: 0.8, ease: 'bounce.out' });
  if (top > 0) window.confetti?.({ particleCount: 120, spread: 90, origin: { y: 0.6 } });
  if (totals.some((v) => v < 0)) sfx.wrong();
  sfx.fanfare?.();
  publish({ ...base, totals, scores: scores.slice(0, teams.length), winners });
  const wNames = winners.map((ti) => teams[ti].name);
  if (teams.length > 1) await say(winners.length > 1 ? voicedTpl('¡Empate entre {teams}!', { teams: listNames(wNames.map(lower)) }) : voicedTpl('¡{team}!', { team: wNames[0] }));

  // 3) la general: los puntos de la ronda vuelan a la copa de su equipo, la copa se llena y la cifra sube
  const fast = h.cut ? 0.3 : 0.65;
  const gens = scores.slice(0, teams.length);
  const top2 = Math.max(...gens);
  sfx.whoosh?.();
  await Promise.all(cols.map(async (col, ti) => {
    const from = col.querySelector('.t-sum .num');
    const glass = col.querySelector('.glass');
    const gen = col.querySelector('.t-gen b');
    // la cifra de la ronda vuela (copia) hasta la copa
    const a = from.getBoundingClientRect();
    const b = glass.getBoundingClientRect();
    const fly = from.cloneNode(true);
    fly.className = 'num t-fly';
    Object.assign(fly.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, color: getComputedStyle(from).color, fontSize: getComputedStyle(from).fontSize });
    document.body.append(fly);
    await gsap.to(fly, { x: b.left + b.width / 2 - (a.left + a.width / 2), y: b.top + b.height * 0.25 - (a.top + a.height / 2), scale: 0.35, duration: 0.7 * fast, ease: 'power2.in' });
    fly.remove();
    // se llena (o se vacía) y la general cuenta
    glass.classList.add('pour');
    gsap.to(glass.querySelector('.liquid'), { attr: { y: levelY(gens[ti], genMax0) }, duration: 1.3 * fast, ease: 'power2.out' });
    const o = { v: acc0[ti] };
    await gsap.to(o, { v: gens[ti], duration: 1.3 * fast, ease: 'power2.out', onUpdate: () => { gen.textContent = Math.round(o.v); } });
    gen.textContent = gens[ti];
    gen.parentElement.classList.toggle('neg', gens[ti] < 0);
    gsap.fromTo(gen, { scale: 1.5 }, { scale: 1, duration: 0.45, ease: 'back.out(2.5)' });
    glass.classList.remove('pour');
    if (teams.length > 1 && gens[ti] === top2 && top2 > 0) {
      col.classList.add('lead'); // rebosa espuma
      const r = glass.getBoundingClientRect();
      window.confetti?.({ particleCount: 40, spread: 50, startVelocity: 25, origin: { x: (r.left + r.width / 2) / innerWidth, y: r.top / innerHeight } });
    }
  }));
  if (!h.cut) sfx.correct?.();
  if (teams.length > 1) {
    const lead = Math.max(...scores.slice(0, teams.length));
    const leaders = teams.map((t, ti) => ti).filter((ti) => scores[ti] === lead);
    await say(leaders.length > 1 ? voicedTpl('En la general, empate a {pts}.', { pts: spokenPts(lead) })
      : voicedTpl(`En la general manda${/^L[oa]s /.test(teams[leaders[0]].name) ? 'n' : ''} {team}, con {pts}.`, { team: lower(teams[leaders[0]].name), pts: spokenPts(lead) }));
    await say(pick(leaders.length > 1 ? TIE_TAILS : LEAD_TAILS));
  }
  await h.nap(500);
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
  // Todo oculto de entrada y se va desvelando ronda a ronda (con gsap.from se veía todo, desaparecía y volvía)
  gsap.set('.f-round, .f-best, .f-worst', { opacity: 0 });
  for (const el of document.querySelectorAll('.f-line')) {
    const k = h.cut ? 0.3 : 1; // Espacio: el resto, de golpe
    gsap.fromTo(el.querySelector('.f-round'), { x: -200, opacity: 0 }, { x: 0, opacity: 1, duration: 0.4 * k });
    lastAnim = gsap.fromTo(el.querySelector('.f-best'), { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5 * k, delay: 0.4 * k, ease: 'back.out(2)' });
    const w = el.querySelector('.f-worst');
    if (w) lastAnim = gsap.fromTo(w, { y: 80, rotation: -12, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: 0.6 * k, delay: 1.1 * k, ease: 'bounce.out' });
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
