// Reacciones desde el móvil: una barra de emojis abajo que salen volando en el proyector con tu cara y tu nombre.
// Solo aparece cuando el móvil está "mirando" (mensajes, resultados, el dibujo del rival), nunca encima de
// los botones de juego. Red: rooms/<sala>/react/<pid> = { e, k } (k cambia en cada toque; la pantalla lo vigila).
export const REACTIONS = ['👏', '😂', '🍅', '💩', '🔥', '🤡'];
const GAP_MS = 350; // como mucho, ~3 por segundo por persona

let bar = null;
let send = null;
let last = 0;

export function initReactPad({ net, base, getPid }) {
  bar = document.createElement('div');
  bar.id = 'reactBar';
  bar.className = 'react-bar';
  bar.innerHTML = REACTIONS.map((e) => `<button type="button" data-e="${e}" aria-label="Reaccionar ${e}">${e}</button>`).join('');
  document.body.append(bar);
  send = (e) => net.set(`${base}/react/${getPid()}`, { e, k: Date.now() * 1000 + Math.floor(Math.random() * 1000) });
  bar.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    ev.preventDefault();
    const now = Date.now();
    if (now - last < GAP_MS) return;
    last = now;
    send(b.dataset.e);
    navigator.vibrate?.(12);
    window.gsap?.fromTo(b, { scale: 1.45 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
  });
}

// Se llama cada vez que cambia la vista del móvil.
export function syncReactBar(viewId) {
  if (!bar) return;
  const watching = viewId === 'vMsg' || viewId === 'vReveal' || (viewId === 'vWatch' && document.getElementById('vWatch')?.classList.contains('rival'));
  bar.classList.toggle('on', Boolean(watching));
  document.body.classList.toggle('with-react', Boolean(watching));
}
