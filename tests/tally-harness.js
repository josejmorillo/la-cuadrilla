// Banco de pruebas del recuento en la pantalla (lo cargan tally-layout.spec.js y las pruebas a mano en Chrome):
//  · setup(equipos, jugadores por equipo): ronda de mentira con fotos con disfraz (una de cada 5, sin foto).
//  · run(equipos, jugadores, final?): ejecuta el recuento (o el final) y en cada pausa y al acabar busca
//    elementos que se pisan o se salen de la pantalla; devuelve { pausa0: [...], fin: [...] }.
import { drawSkin, SKINS } from '/js/photo-skins.js';
import { TEAMS } from '/js/common.js';
import * as T from '/js/tally.js';

const NAMES = ['Jose', 'Paco', 'Loli', 'Manolo', 'Charo', 'Toño', 'Puri', 'Encarna', 'Fermín', 'Reme', 'Tito', 'Nati', 'Rufino', 'Maripili',
  'Juanma', 'Conchi', 'Paquito', 'Lola', 'Chema', 'Bea', 'Quique', 'Sole', 'Rafa', 'Inma', 'Óscar', 'Marta', 'Elena', 'Helen', 'Laura', 'Lora', 'Javi', 'Paula'];
const face = (k) => {
  const c = document.createElement('canvas');
  c.width = c.height = 120;
  const g = c.getContext('2d');
  g.fillStyle = `hsl(${k * 47},50%,70%)`;
  g.fillRect(0, 0, 120, 120);
  g.fillStyle = '#e9b98f';
  g.beginPath();
  g.ellipse(60, 65, 31, 39, 0, 0, 7);
  g.fill();
  drawSkin(g, SKINS[1 + ((k * 3) % (SKINS.length - 1))].id, 120);
  return c.toDataURL('image/jpeg', 0.7);
};

export function setup(nT, per) {
  const ids = [];
  const ph = {};
  const team = {};
  let k = 0;
  for (let t = 0; t < nT; t++) for (let i = 0; i < per; i++) { const id = `p${k}`; ids.push(id); team[id] = t; if (k % 5 !== 3) ph[id] = face(k); k++; }
  const ava = (pid) => (ph[pid] ? `<img class="ava" style="--c:${TEAMS[team[pid]].color}" src="${ph[pid]}">` : `<span class="ava none" style="--c:${TEAMS[team[pid]].color}">🤖</span>`);
  const mk = (f) => Object.fromEntries(ids.map((id, j) => [id, { n: NAMES[j % NAMES.length], t: team[id], pts: f(j, team[id]), why: {} }]));
  const ledger = [
    { id: 'quiz', title: 'PREGUNTAS', players: mk((j) => [35, -5, 10, 0, 20, 15, -10, 5, 25, -15][j % 10]) },
    { id: 'sleigh', title: 'RENOS', players: mk((j, t) => (t === 1 ? -10 : [-5, 10, 5, -5][j % 4])) },
    { id: 'music', title: 'ORQUESTA', players: mk((j) => [12, 30, -8, 4][j % 4]) },
  ];
  const scores = TEAMS.slice(0, nT).map((_, t) => Object.values(ledger[0].players).filter((r) => r.t === t).reduce((a, r) => a + r.pts, 0) + 7);
  window.__go = false;
  window.__waiting = false;
  const ctx = {
    $: (q) => document.querySelector(q),
    avatar: ava,
    show: (id) => document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === id)),
    publish() {},
    sleep: (ms) => new Promise((r) => setTimeout(r, ms * 0.2)),
    sfx: { tick() {}, wrong() {}, correct() {}, drumroll() {}, fanfare() {}, whoosh() {} },
    speak: () => undefined,
    settings: { teams: nT },
    FAST: 0.3,
    scores,
    waitSpace: () => {
      window.__waiting = true;
      return new Promise((r) => { const i = setInterval(() => { if (window.__go) { window.__go = false; window.__waiting = false; clearInterval(i); r(); } }, 100); });
    },
  };
  return { ctx, ledger };
}

const SEL = '#tStage h2, #tStage h3, #tStage .t-say, #tKicker, .t-row, .t-row > b, .t-row > i, .t-row > em, .t-row > .ava, .t-sum .num, .t-sum .crown, .t-gen b, .glass, .mono-head, .t-col .num, .t-col .crown, .t-col .name, .t-col .acc, .t-col .seg, .f-chip, .f-round, .f-best, .f-worst, .f-line b, .f-line em';
// Pares de elementos visibles que se pisan (sin contar padre/hijo ni las piezas de un mismo monigote) y los que
// se salen de la pantalla. Los cuerpos de palitos pueden cruzarse un poco entre vecinos: no cuentan.
export function overlaps(min = 3) {
  const els = [...document.querySelectorAll(SEL)].filter((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.opacity !== '0' && cs.display !== 'none';
  });
  const name = (e) => {
    const m = e.closest('.mono');
    const row = e.closest('.t-row')?.querySelector('b')?.textContent;
    const col = e.closest('.t-col')?.querySelector('.name')?.textContent?.trim().slice(0, 14);
    return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${[...e.classList].join('.')}${m ? `[${m.dataset.pid}]` : ''}${row ? `@${row}` : ''}${col ? `@${col}` : ''}`;
  };
  const out = [];
  for (let i = 0; i < els.length; i++) {
    for (let j = i + 1; j < els.length; j++) {
      const a = els[i];
      const b = els[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > min && h > min) out.push(`${name(a)} × ${name(b)}`);
    }
  }
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.top < -2 || r.left < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2) out.push(`FUERA: ${name(e)}`);
  }
  return out;
}

export async function run(nT, per, final = false) {
  const { ctx, ledger } = setup(nT, per);
  const rep = {};
  let done = false;
  let n = 0;
  const p = (final ? T.runFinal(ctx, ledger) : T.runTally(ctx, ledger[0], 1)).then(() => { done = true; });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // varias muestras: los monigotes saltan y se balancean
  const snap = async (tag) => { const s = new Set(); for (let i = 0; i < 4; i++) { overlaps().forEach((x) => s.add(x)); await wait(130); } rep[tag] = [...s]; };
  while (!done) {
    await wait(200);
    if (window.__waiting) { await wait(700); await snap(`pausa${n++}`); window.__go = true; await wait(300); }
  }
  await p;
  await wait(700);
  await snap('fin');
  return rep;
}
