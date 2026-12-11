// Reacciones en el proyector: cada toque de un móvil (react-pad.js) hace subir su emoji desde abajo, con la cara
// y el nombre de quien lo manda. Si llueven muchos iguales a la vez, cartel ("¡LLUVIA DE 🍅!").
import { TEAMS, esc } from './common.js';

const MAX_ON_SCREEN = 40;
const RAIN = { n: 5, ms: 3000, who: 2 }; // 5 iguales en 3 s y de 2 personas como mínimo → cartel
const RAIN_TEXT = { '🍅': '¡LLUVIA DE TOMATES!', '💩': 'ESTO HUELE FATAL', '👏': '¡OVACIÓN!', '😂': '¡QUÉ RISAS!', '🔥': '¡ESTÁ QUE ARDE!', '🤡': '¡CIRCO!' };

export function initReactions({ net, base, avatar, player }) {
  const layer = document.createElement('div');
  layer.id = 'reactLayer';
  layer.className = 'react-layer';
  document.body.append(layer);
  const seen = {};
  let first = true;
  const recent = []; // { e, t, pid }
  let rainAt = 0;
  return net.onValue(`${base}/react`, (all) => {
    for (const [pid, r] of Object.entries(all || {})) {
      if (!r?.k || r.k === seen[pid]) continue;
      seen[pid] = r.k;
      if (!first) fly(pid, r.e); // al abrir la pantalla, no se repiten las viejas
    }
    first = false;
  });

  function fly(pid, e) {
    const p = player(pid);
    if (!p) return;
    while (layer.children.length >= MAX_ON_SCREEN) layer.firstChild.remove();
    const d = document.createElement('div');
    d.className = 'react-fly';
    d.style.setProperty('--c', TEAMS[p.team]?.color || '#ffc93c');
    d.innerHTML = `<span class="rf-e">${esc(e)}</span><span class="rf-who">${avatar(pid)}<b>${esc(p.name)}</b></span>`;
    const x = 6 + Math.random() * 82;
    d.style.left = `${x}vw`;
    layer.append(d);
    const gsap = window.gsap;
    const rise = 45 + Math.random() * 35;
    const sway = (Math.random() - 0.5) * 16;
    gsap.timeline({ onComplete: () => d.remove() })
      .fromTo(d, { y: 0, opacity: 0, scale: 0.4 }, { y: '-12vh', opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(2.5)' })
      .to(d, { y: `-${rise}vh`, x: `${sway}vw`, rotation: sway * 1.5, duration: 2.2, ease: 'sine.out' })
      .to(d, { opacity: 0, duration: 0.5 }, '-=0.6');
    // lluvia: muchos iguales seguidos
    const now = Date.now();
    recent.push({ e, t: now, pid });
    while (recent.length && now - recent[0].t > RAIN.ms) recent.shift();
    const same = recent.filter((x) => x.e === e);
    if (now - rainAt > 6000 && same.length >= RAIN.n && new Set(same.map((x) => x.pid)).size >= RAIN.who) {
      rainAt = now;
      const b = document.createElement('div');
      b.className = 'react-rain';
      b.textContent = RAIN_TEXT[e] || `¡${e}!`;
      layer.append(b);
      gsap.timeline({ onComplete: () => b.remove() })
        .fromTo(b, { scale: 0, rotation: -12 }, { scale: 1, rotation: -4, duration: 0.5, ease: 'back.out(2)' })
        .to(b, { opacity: 0, y: -40, duration: 0.5, delay: 1.6 });
    }
  }
}
