// Créditos del final, como los de una película: suben de abajo arriba tras proclamar al ganador.
// Reparto = cada jugador con su foto (la del móvil, con disfraz), los títulos que se ha ganado en las rondas
// y alguna frase que el presentador ha dicho de él durante la noche (sacada de lo que se ha ido diciendo: said).
// Espacio: salta al FIN.
import { TEAMS, esc } from './common.js';

// Todo lo que dice el presentador queda apuntado aquí (sfx.speak) para citarlo en los créditos.
export const said = [];
export function remember(text) {
  for (const t of [].concat(text)) {
    const s = String(t ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
    if (s && !said.includes(s)) said.push(s);
  }
}
// Lo que se dice pero no es del presentador (las preguntas): no se cita.
const notQuotes = new Set();
export const notQuote = (texts) => texts.forEach((t) => notQuotes.add(String(t).trim()));
export const forget = () => { said.length = 0; notQuotes.clear(); };

// Frases que no son chistes (anuncios, recuentos con cifras…): no se citan.
const BORING = /^(¡?Turno de|Dibuja |Veamos|En la general|RONDA |¡Ganan|¡Empate|¡Atención|El mejor:|El menos malo:|Y ahora|¡La orquesta de|Cada uno|Los primeros golpes)/;
const reName = (n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu');
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

// Sin ninguna frase suya en toda la noche: una de relleno
const NO_QUOTE = ['Sin frases memorables. Como su actuación.', 'El presentador no tuvo nada que decir. Y mira que lo intentó.',
  'Pasó por aquí. Creemos.', 'Su mejor momento fue la cena.', 'Ni una pulla. Ni para eso dio.'];
const CLOSING = [
  'Ningún reno resultó herido durante el rodaje. Algún cuñado, sí.',
  'Los pedos eran de los renos. Los de la sala, no nos hacemos responsables.',
  'Ningún polvorón fue desperdiciado. Ni uno.',
  'Cualquier parecido con personas reales es pura mala leche.',
];

// players: [{ pid, n, t }] · ledger: rondas con sus títulos (round.tags) · winners: índices de equipo
export function creditsHtml(ctx, { players, ledger, winners, teams }) {
  const quoted = new Set();
  const card = (p) => {
    const titles = [...new Set(ledger.map((r) => r.tags?.[p.pid]).filter(Boolean))];
    const mine = shuffle(said.filter((s) => !BORING.test(s) && !notQuotes.has(s) && !quoted.has(s) && reName(p.n).test(s)));
    const quotes = mine.length ? mine.slice(0, 2) : [shuffle(NO_QUOTE)[0]];
    quotes.forEach((q) => quoted.add(q));
    return `<div class="cr-card" style="--c:${TEAMS[p.t].color}">
      <div class="cr-face">${ctx.avatar(p.pid)}</div>
      <div class="cr-txt"><b>${esc(p.n)}</b>
        ${titles.length ? `<span class="cr-titles">${titles.map((t) => `«${esc(t)}»`).join(' · ')}</span>` : ''}
        ${quotes.map((q) => `<q>${esc(q)}</q>`).join('')}</div></div>`;
  };
  const champs = winners.map((ti) => `<span style="color:${TEAMS[ti].color}">${TEAMS[ti].emoji} ${esc(TEAMS[ti].name)}</span>`).join(' y ');
  return `<div class="cr-roll">
    <div class="cr-title">LA CUADRILLA</div>
    <div class="cr-sub">Gala de Navidad</div>
    <div class="cr-block"><span class="cr-role">${winners.length > 1 ? 'Campeones empatados' : 'Campeones de la noche'}</span><span class="cr-champs">${champs}</span></div>
    ${teams.map((t, ti) => {
    const list = players.filter((p) => p.t === ti);
    return list.length ? `<div class="cr-block"><span class="cr-role" style="color:${t.color}">Reparto · ${t.emoji} ${esc(t.name)}</span>${list.map(card).join('')}</div>` : '';
  }).join('')}
    <div class="cr-block"><span class="cr-role">Presentador</span><span class="cr-name">El de la voz (que se calla cuando se lo piden)</span></div>
    <div class="cr-block"><span class="cr-role">Música</span><span class="cr-name">Campana sobre campana (popular)</span></div>
    <div class="cr-block"><span class="cr-role">Efectos de sonido</span><span class="cr-name">Kenney (CC0) y los renos</span></div>
    ${shuffle(CLOSING).slice(0, 2).map((l) => `<p class="cr-note">${esc(l)}</p>`).join('')}
    <div class="cr-end">FIN<small>¡Feliz Navidad!</small></div>
  </div>`;
}

// Pasa los créditos. wait(ms) = espera saltable con Espacio (la de screen.js): al saltar, va al FIN.
export async function runCredits(ctx, data) {
  const gsap = window.gsap;
  const el = document.getElementById('credits');
  el.innerHTML = creditsHtml(ctx, data);
  el.classList.add('on');
  const roll = el.querySelector('.cr-roll');
  const end = roll.querySelector('.cr-end');
  // del borde de abajo hasta que el FIN quede en el centro de la pantalla
  const from = innerHeight;
  const to = -(end.offsetTop - innerHeight / 2 + end.offsetHeight / 2);
  const px = from - to;
  const secs = Math.max(20, px / (innerHeight * 0.09)); // ~9 % de la pantalla por segundo
  gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.8 });
  const tw = gsap.fromTo(roll, { y: from }, { y: to, duration: secs * (ctx.FAST || 1), ease: 'none' });
  await ctx.wait(secs * 1000);
  tw.progress(1).kill();
  gsap.fromTo(end, { scale: 0.6 }, { scale: 1, duration: 0.8, ease: 'back.out(2)' });
  window.confetti?.({ particleCount: 160, spread: 120, origin: { y: 0.55 } });
  await ctx.sleep(6000);
  await gsap.to(el, { opacity: 0, duration: 1 });
  el.classList.remove('on');
  el.innerHTML = '';
}
