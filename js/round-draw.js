// Ronda de dibujo. Los equipos juegan por turnos; cada miembro dibuja UNA frase secreta
// ("Dibuja a Elena comiéndose un kebab") y su equipo grita hasta acertar. Puntúa la rapidez.
// Al acabar cada equipo: resumen con los dibujos, los puntos de cada uno y el "culpable".
import { TEAMS, esc, fmtMs } from './common.js';
import { COLORS, fitCanvas, drawStrokes, watchSketch } from './sketch.js';
import { drawResultJoke, drawSummaryJoke, culpritJoke } from './jokes.js';

export const DRAW_ACTIONS = [
  'comiéndose un kebab', 'haciendo yoga', 'huyendo de Hacienda', 'montando en camello', 'de reguetonero',
  'en bañador en la nieve', 'montando un mueble de IKEA', 'con resaca el 1 de enero', 'de torero',
  'cantando en un karaoke', 'durmiendo la siesta en el sofá', 'comiéndose las uvas con prisa', 'paseando a un cocodrilo',
  'de Rey Mago en una cabalgata', 'surfeando una ola gigante', 'pescando un tiburón', 'bailando en la cena de empresa',
  'atrapado en un ascensor', 'de superhéroe con barriga', 'pidiendo la cuenta… y escapando sin pagar',
  'ordeñando una vaca', 'en una boda llorando a moco tendido', 'abriendo el regalo del amigo invisible y fingiendo ilusión',
  'conduciendo un tractor', 'de astronauta en la Luna', 'peleándose con una gaviota por un bocadillo',
];
const FALLBACK_PEOPLE = ['tu cuñado', 'Papá Noel', 'el presentador', 'un señor de Cuenca'];

export const drawPoints = (ms, limitMs) => Math.round(300 + 700 * Math.max(0, 1 - ms / limitMs));

// El peor dibujo del equipo: rendirse (antes = peor) > agotar el tiempo > acertar el más lento.
export function pickCulprit(items) {
  const bad = (it) => (it.r === 'pass' ? 0 : it.ok ? 2 : 1);
  return items.map((it, k) => k).sort((a, b) => {
    const A = items[a]; const B = items[b];
    return bad(A) - bad(B) || (A.r === 'pass' ? A.ms - B.ms : B.ms - A.ms) || Math.random() - 0.5;
  })[0];
}

export async function roundDraw(ctx) {
  const { net, base, publish, settings, $, show, wait, sleep, speak, sfx, intro, activePlayers, addScore, isRunning } = ctx;
  const gsap = window.gsap;
  const limitMs = Math.round(settings.drawSecs * 1000 * (ctx.FAST < 1 ? 0.3 : 1));
  const actionsPool = [...(ctx.actions?.length ? ctx.actions : DRAW_ACTIONS)];
  const usedActions = new Set();
  const usedPeople = [];

  const pickAction = () => {
    let free = actionsPool.filter((a) => !usedActions.has(a));
    if (!free.length) { usedActions.clear(); free = actionsPool; }
    const a = free[Math.floor(Math.random() * free.length)];
    usedActions.add(a);
    return a;
  };
  const pickPerson = (drawerId) => {
    const names = activePlayers().filter(([id]) => id !== drawerId).map(([, p]) => p.name);
    const pool = names.length ? names : FALLBACK_PEOPLE;
    // el menos usado hasta ahora, al azar entre empatados
    const uses = (n) => usedPeople.filter((x) => x === n).length;
    const min = Math.min(...pool.map(uses));
    const cands = pool.filter((n) => uses(n) === min);
    const person = cands[Math.floor(Math.random() * cands.length)];
    usedPeople.push(person);
    return person;
  };

  for (let ti = 0; ti < settings.teams && isRunning(); ti++) {
    const members = activePlayers().filter(([, p]) => p.team === ti).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
    if (!members.length) continue;
    const team = TEAMS[ti];
    publish({ phase: 'draw-team', team: ti });
    await intro('TURNO DE', team.name.toUpperCase(), { color: team.color });

    const items = [];
    const per = members.length; // un dibujo por miembro
    for (let n = 0; n < per && isRunning(); n++) {
      const [drawerId, drawer] = members[n];
      const person = pickPerson(drawerId);
      const action = pickAction();
      const prompt = `${person} ${action}`;
      const turnId = `d${Date.now().toString(36)}${ti}${n}`;
      const common = { team: ti, turn: n + 1, turns: per, drawer: drawerId, drawerName: drawer.name, prompt, person, turnId, limitMs };

      // preparación: el dibujante lee su frase en el móvil
      show('draw');
      ctx.renderMiniScores('#drawScores');
      $('#drawTeam').innerHTML = `<span class="chip" style="--c:${team.color}">${team.emoji} ${esc(team.name)}</span> <span class="turn-n">Dibujo ${n + 1} / ${per}</span>`;
      $('#drawWho').textContent = drawer.name;
      $('#drawStamp').className = 'stamp';
      $('#drawStamp').innerHTML = '';
      $('#drawPrompt').textContent = '';
      $('#drawJoke').innerHTML = '';
      $('#drawTimer').textContent = Math.round(limitMs / 1000);
      gsap.set('#drawBar', { width: '100%' });
      const canvas = $('#drawCanvas');
      fitCanvas(canvas);
      drawStrokes(canvas, {});
      publish({ phase: 'draw-ready', ...common });
      speak(`Dibuja ${drawer.name}. ¡${team.name}, atentos!`);
      gsap.from('#drawWho', { scale: 0, rotation: -10, duration: 0.6, ease: 'back.out(2)' });
      for (let s = 4; s > 0; s--) {
        $('#drawTimer').textContent = `${s}…`;
        sfx.tick();
        await sleep(1000);
      }

      // dibujo en directo
      const startedAt = Date.now();
      publish({ phase: 'draw', ...common, startedAt });
      sfx.go();
      const res = await drawTurn(ctx, turnId, limitMs, canvas);
      const ok = res.r === 'ok';
      const pts = ok ? drawPoints(res.ms, limitMs) : 0;
      const item = { drawerId, drawerName: drawer.name, prompt, person, ok, r: res.r, ms: Math.round(res.ms), pts, strokes: res.strokes };
      const joke = drawResultJoke(item, team.name, limitMs);
      items.push(item);

      // resultado
      publish({ phase: 'draw-result', ...common, ok, r: res.r, ms: item.ms, pts, joke });
      const stamp = $('#drawStamp');
      stamp.className = `stamp on ${ok ? 'ok' : 'ko'}`;
      stamp.innerHTML = ok ? `¡ACERTADO!<small>${fmtMs(item.ms)} · +${pts}</small>` : res.r === 'pass' ? '¡SE RINDE!' : '¡TIEMPO!';
      $('#drawPrompt').innerHTML = `Era: <b>${esc(prompt)}</b>`;
      gsap.fromTo(stamp, { scale: 3, rotation: -25, opacity: 0 }, { scale: 1, rotation: -8, opacity: 1, duration: 0.5, ease: 'back.out(1.8)' });
      gsap.from('#drawPrompt', { y: 40, opacity: 0, duration: 0.4, delay: 0.3 });
      if (ok) { sfx.correct(); window.confetti?.({ particleCount: 70, spread: 70, origin: { x: 0.35, y: 0.6 } }); } else sfx.wrong();
      await sleep(900);
      ctx.showJoke('#drawJoke', [joke]);
      await wait(6500);
    }

    // resumen del equipo: dibujos, puntos de cada uno y el culpable
    if (!items.length) continue;
    // Equipos de distinto tamaño: media por dibujo × tamaño del equipo más grande.
    // Con equipos parejos es exactamente la suma de los dibujos.
    const sum = items.reduce((a, it) => a + it.pts, 0);
    const maxSize = Math.max(...TEAMS.slice(0, settings.teams).map((_, k) => activePlayers().filter(([, p]) => p.team === k).length));
    const scaled = items.length !== maxSize;
    const total = scaled ? Math.round((sum / items.length) * maxSize) : sum;
    addScore(ti, total);
    const culprit = pickCulprit(items);
    const jokes = [culpritJoke(items[culprit], items.length, limitMs), drawSummaryJoke(team.name, items.filter((i) => i.ok).length, items.length)];
    publish({ phase: 'draw-summary', team: ti, total, sum, avgOf: scaled ? maxSize : 0, culprit, culpritId: items[culprit].drawerId, jokes, items: items.map(({ strokes, ...rest }) => rest) });
    show('drawSummary');
    $('#sumTitle').innerHTML = `<span style="color:${team.color}">${team.emoji} ${esc(team.name)}</span>`;
    $('#sumTotal').textContent = '0';
    $('#sumTotal').nextElementSibling.textContent = scaled ? `puntos · media × ${maxSize}` : 'puntos';
    $('#sumJoke').innerHTML = '';
    $('#sumGallery').style.setProperty('--n', items.length);
    $('#sumGallery').innerHTML = items.map((it, k) => `
      <figure class="gal ${it.ok ? 'ok' : 'ko'}" style="--r:${(k % 2 ? 1 : -1) * (1 + (k % 3))}deg">
        <canvas data-k="${k}"></canvas>
        <figcaption><b>${esc(it.drawerName)}</b><span>${esc(it.prompt)}</span><em>${it.ok ? `✅ ${fmtMs(it.ms)}` : it.r === 'pass' ? '🏳️ Se rindió' : '⏰ Tiempo'}</em></figcaption>
        <div class="gal-pts ${it.pts ? '' : 'zero'}">+${it.pts}</div>
      </figure>`).join('');
    document.querySelectorAll('#sumGallery canvas').forEach((cv) => { fitCanvas(cv); drawStrokes(cv, items[Number(cv.dataset.k)].strokes); });
    gsap.from('.gal', { y: 300, rotation: () => gsap.utils.random(-30, 30), opacity: 0, stagger: 0.15, duration: 0.7, ease: 'back.out(1.4)' });
    const counter = { v: 0 };
    gsap.to(counter, { v: total, duration: 1.5, delay: 0.6, onUpdate: () => { $('#sumTotal').textContent = Math.round(counter.v); } });
    sfx.drumroll(1.4);
    await sleep(2200);
    // señalar al culpable
    const fig = document.querySelectorAll('#sumGallery .gal')[culprit];
    fig.classList.add('culprit');
    fig.insertAdjacentHTML('beforeend', '<div class="culprit-stamp">🚨 CULPABLE</div>');
    gsap.fromTo(fig.querySelector('.culprit-stamp'), { scale: 4, rotation: -30, opacity: 0 }, { scale: 1, rotation: -12, opacity: 1, duration: 0.5, ease: 'back.out(1.8)' });
    gsap.fromTo(fig, { x: -10 }, { x: 10, duration: 0.07, repeat: 9, yoyo: true, ease: 'none', clearProps: 'x' });
    sfx.wrong();
    await sleep(700);
    ctx.showJoke('#sumJoke', jokes);
    await wait(11000);
  }
}

// Espera a que el dibujante pulse "Acertado"/"Pasar" (o A/P en el teclado del portátil) o se acabe el tiempo.
function drawTurn(ctx, turnId, limitMs, canvas) {
  const { net, base, $, sfx } = ctx;
  return new Promise((resolve) => {
    const t0 = performance.now();
    let done = false;
    const sketch = watchSketch(net, `${base}/draw/${turnId}/s`, canvas);
    const bar = window.gsap.to('#drawBar', { width: '0%', duration: limitMs / 1000, ease: 'none' });
    let lastSec = Math.ceil(limitMs / 1000);
    const finish = (r) => {
      if (done) return;
      done = true;
      const ms = Math.min(performance.now() - t0, limitMs);
      clearInterval(iv);
      bar.kill();
      unsubCtl();
      document.removeEventListener('keydown', onKey);
      ctx.setSkip(null);
      const strokes = sketch.strokes();
      sketch.stop();
      resolve({ r, ms, strokes });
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
    const unsubCtl = net.onValue(`${base}/drawCtl/${turnId}`, (v) => { if (v?.r === 'ok' || v?.r === 'pass') finish(v.r); });
    const onKey = (e) => {
      if (e.code === 'KeyA') finish('ok');
      if (e.code === 'KeyP' || e.code === 'KeyN') finish('pass');
    };
    document.addEventListener('keydown', onKey);
    ctx.setSkip(null); // Espacio no hace nada aquí: un toque accidental no debe costar el dibujo
  });
}
