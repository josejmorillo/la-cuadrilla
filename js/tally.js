// Puntos claros para todas las rondas y sus animaciones comunes:
//  · PTS: acertar +10, fallar −5, el más rápido +5 (cada ronda lo traduce a su juego).
//  · pop(): aviso flotante "Jose +10" / "Paco −5" mientras se juega, con alguna pulla de vez en cuando.
//  · runTally(): recuento al acabar cada ronda, equipo a equipo, en pirámide y con la cuenta en directo;
//    después, las barras de la ronda ("a ver quién la tiene más grande").
//  · runFinal(): lo mejor y lo peor de cada ronda y la suma de todas las rondas.
import { TEAMS, esc } from './common.js';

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

// ---------- recuento de una ronda ----------
// round = { id, title, players: { pid: { n, t, pts, why } } }
export async function runTally(ctx, round, roundNo) {
  const { $, show, publish, sleep, sfx, speak, settings, scores } = ctx;
  const gsap = window.gsap;
  const teams = TEAMS.slice(0, settings.teams);
  const rows = Object.entries(round.players).map(([pid, r]) => ({ pid, ...r })).filter((r) => r.t < teams.length);
  const perTeam = teams.map((_, ti) => rows.filter((r) => r.t === ti).sort((a, b) => a.pts - b.pts)); // el mejor, arriba del todo
  const tags = Object.assign({}, ...perTeam.map((l) => roundTags(round.id, [...l].reverse()))); // títulos dentro de cada equipo
  const totals = perTeam.map((l) => l.reduce((a, r) => a + r.pts, 0));
  clearPops();
  publish({ phase: 'tally', title: round.title, totals, scores: scores.slice(0, teams.length),
    rows: rows.map((r) => ({ pid: r.pid, n: r.n, t: r.t, pts: r.pts, tag: tags[r.pid] })) });
  show('tally');
  $('#tKicker').textContent = `${ROUND_ICON[round.id] || ''} RONDA ${roundNo} · ${round.title}`;
  $('#tHint').innerHTML = '';
  const stage = $('#tStage');

  for (let ti = 0; ti < teams.length; ti++) {
    const list = perTeam[ti];
    if (!list.length) continue;
    const t = teams[ti];
    stage.innerHTML = `<div class="t-team" style="--c:${t.color}">
      <h2>${t.emoji} ${esc(t.name)}</h2>
      <div class="t-pyr" id="tPyr"></div>
      <div class="t-total"><small>puntos de la ronda</small><b id="tTot">0</b></div></div>`;
    gsap.from('.t-team h2', { y: -80, opacity: 0, duration: 0.5, ease: 'back.out(2)' });
    await sleep(700);
    const tot = $('#tTot');
    const counter = { v: 0 };
    let target = 0;
    const step = list.length > 6 ? 550 : 850;
    for (let k = 0; k < list.length; k++) {
      const r = list[k];
      const w = list.length > 1 ? 100 - (40 * k) / (list.length - 1) : 80;
      const row = document.createElement('div');
      row.className = `t-row ${r.pts < 0 ? 'neg' : ''} ${k === list.length - 1 && r.pts > 0 ? 'best' : ''}`;
      row.style.width = `${w}%`;
      row.innerHTML = `<b>${esc(r.n)}</b><i>${sign(r.pts)}</i><em>${esc(tags[r.pid] || '')}</em>`;
      $('#tPyr').append(row);
      gsap.from(row, { y: -260, opacity: 0, duration: 0.5, ease: 'bounce.out' });
      if (r.pts < 0) { sfx.wrong(); gsap.fromTo(tot, { x: -10 }, { x: 10, duration: 0.06, repeat: 5, yoyo: true, clearProps: 'x' }); } else sfx.tick();
      target += r.pts;
      gsap.to(counter, { v: target, duration: 0.5, delay: 0.25, overwrite: true, onUpdate: () => { tot.textContent = Math.round(counter.v); } });
      await sleep(step);
    }
    await sleep(500);
    gsap.killTweensOf(counter);
    tot.textContent = target;
    gsap.fromTo(tot, { scale: 1.5 }, { scale: 1, duration: 0.4, ease: 'back.out(2)' });
    await sleep(1500);
  }

  // comparación de la ronda
  const max = Math.max(1, ...totals.map((v) => Math.abs(v)));
  const top = Math.max(...totals);
  stage.innerHTML = `<h2 class="t-cmp">¿A ver quién la tiene más grande?</h2>
    <div class="t-bars">${teams.map((t, ti) => `<div class="t-col" style="--c:${t.color}">
      <div class="crown">${totals[ti] === top && totals.filter((v) => v === top).length === 1 ? '👑' : ''}</div>
      <div class="num" data-v="${totals[ti]}">0</div>
      <div class="bar"><span>${t.emoji}</span></div>
      <div class="name">${esc(t.name)}</div>
      <div class="acc">Total: <b>${scores[ti]}</b></div></div>`).join('')}</div>`;
  speak('¿A ver quién la tiene más grande?');
  sfx.drumroll(1.4);
  gsap.from('.t-cmp', { scale: 0.3, opacity: 0, duration: 0.6, ease: 'back.out(2)' });
  document.querySelectorAll('.t-col').forEach((col, ti) => {
    const o = { v: 0 };
    const num = col.querySelector('.num');
    gsap.fromTo(col.querySelector('.bar'), { height: '3%' }, { height: `${6 + 84 * (Math.max(0, totals[ti]) / max)}%`, duration: 1.8, delay: 0.4, ease: 'power2.out' });
    gsap.to(o, { v: totals[ti], duration: 1.8, delay: 0.4, ease: 'power2.out', onUpdate: () => { num.textContent = Math.round(o.v); } });
  });
  await sleep(2400);
  gsap.from('.t-col .crown', { y: -120, opacity: 0, duration: 0.8, ease: 'bounce.out' });
  if (top > 0) window.confetti?.({ particleCount: 100, spread: 80, origin: { y: 0.6 } });
  sfx.correct();
  await sleep(1200);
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
  const lines = ledger.map((round) => {
    const rows = Object.entries(round.players).map(([pid, r]) => ({ pid, ...r })).filter((r) => r.t < teams.length).sort((a, b) => b.pts - a.pts);
    if (!rows.length) return null;
    const tags = roundTags(round.id, rows);
    const best = rows[0];
    const worst = rows.length > 1 && rows[rows.length - 1].pts < best.pts ? rows[rows.length - 1] : null;
    return { round, best, worst, bestTag: tags[best.pid], worstTag: worst ? tags[worst.pid] : '' };
  }).filter(Boolean);
  publish({ phase: 'final-recap', lines: lines.map((l) => ({ title: l.round.title, best: l.best.n, worst: l.worst?.n || '' })) });
  stage.innerHTML = `<div class="f-recap">${lines.map((l) => `<div class="f-line">
      <span class="f-round">${ROUND_ICON[l.round.id] || ''} ${esc(l.round.title)}</span>
      <span class="f-best" style="--c:${TEAMS[l.best.t].color}">🏅 <b>${esc(l.best.n)}</b> ${sign(l.best.pts)} <em>${esc(l.bestTag)}</em></span>
      ${l.worst ? `<span class="f-worst" style="--c:${TEAMS[l.worst.t].color}">🤡 <b>${esc(l.worst.n)}</b> ${sign(l.worst.pts)} <em>${esc(l.worstTag)}</em></span>` : '<span></span>'}
    </div>`).join('')}</div>`;
  for (const el of document.querySelectorAll('.f-line')) {
    gsap.from(el.querySelector('.f-round'), { x: -200, opacity: 0, duration: 0.4 });
    gsap.from(el.querySelector('.f-best'), { scale: 0, opacity: 0, duration: 0.5, delay: 0.4, ease: 'back.out(2)' });
    const w = el.querySelector('.f-worst');
    if (w) { gsap.from(w, { y: 80, rotation: -12, opacity: 0, duration: 0.6, delay: 1.1, ease: 'bounce.out' }); setTimeout(() => sfx.wrong(), 1100 * ctx.FAST); }
    sfx.tick();
    await sleep(2300);
  }
  await sleep(1500);

  // suma de todas las rondas
  const perRound = ledger.map((round) => teams.map((_, ti) => Object.values(round.players).filter((r) => r.t === ti).reduce((a, r) => a + r.pts, 0)));
  const finals = teams.map((_, ti) => perRound.reduce((a, r) => a + r[ti], 0));
  const max = Math.max(1, ...teams.map((_, ti) => perRound.reduce((a, r) => a + Math.max(0, r[ti]), 0)));
  $('#tKicker').textContent = '🧮 LA SUMA DE TODAS LAS RONDAS';
  stage.innerHTML = `<div class="t-bars f-stack">${teams.map((t, ti) => `<div class="t-col" style="--c:${t.color}">
      <div class="stack"><div class="num">0</div></div><div class="name">${t.emoji} ${esc(t.name)}</div></div>`).join('')}</div>`;
  speak('Y ahora, la suma de todas las rondas.');
  const cols = [...document.querySelectorAll('.f-stack .t-col')];
  const acc = teams.map(() => ({ v: 0 }));
  for (let r = 0; r < ledger.length; r++) {
    cols.forEach((col, ti) => {
      const v = perRound[r][ti];
      const seg = document.createElement('div');
      seg.className = `seg ${v < 0 ? 'neg' : ''}`;
      seg.innerHTML = `<span>${ROUND_ICON[ledger[r].id] || ''} ${sign(v)}</span>`;
      col.querySelector('.stack').insertBefore(seg, col.querySelector('.num')); // la cifra, siempre encima
      gsap.fromTo(seg, { height: 0 }, { height: `${(100 * Math.max(0, v)) / max}%`, duration: 0.9, ease: 'power2.out' });
      if (v < 0) gsap.fromTo(col, { x: -10 }, { x: 10, duration: 0.06, repeat: 5, yoyo: true, clearProps: 'x' });
      const num = col.querySelector('.num');
      acc[ti].to = (acc[ti].to || 0) + v;
      gsap.to(acc[ti], { v: acc[ti].to, duration: 0.9, overwrite: true, onUpdate: () => { num.textContent = Math.round(acc[ti].v); } });
    });
    sfx.tick();
    await sleep(1500);
  }
  cols.forEach((col, ti) => { gsap.killTweensOf(acc[ti]); col.querySelector('.num').textContent = finals[ti]; });
  sfx.drumroll(1.6);
  await sleep(2000);
  return finals;
}
