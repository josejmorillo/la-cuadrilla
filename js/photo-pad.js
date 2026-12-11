// Foto del jugador desde el móvil: abre la cámara frontal (input file con capture, funciona en iPhone y
// Android sin permisos de getUserMedia), se encuadra (arrastrar + zoom), se elige un disfraz y se sube a
// rooms/R/photos/<pid> como JPEG pequeño (240×240, ~15-25 KB). La pantalla la enseña en lobby, turnos y
// recuentos. La sala (y con ella las fotos) se borra al abrir la pantalla otra vez.
import { TEAMS } from './common.js';
import { SKINS, drawSkin } from './photo-skins.js';

const OUT = 240;
const $ = (s) => document.querySelector(s);
let ctx = null; // { net, base, getPid, getTeam }
let img = null;
let skin = 'santa';
let zoom = 1;
let off = { x: 0, y: 0 };

export function photoButtonHtml(has) {
  return `<button type="button" class="ph-open" id="phOpen">📸 ${has ? 'Cambiar mi foto' : '¡Hazte una foto!'}</button>`;
}

function mount() {
  if ($('#phEditor')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <section id="phEditor" class="ph-editor" hidden>
      <h2>📸 Tu cara para la gala</h2>
      <canvas id="phCanvas" width="${OUT}" height="${OUT}"></canvas>
      <p class="ph-tip">Arrastra para encuadrar · la cara en el centro</p>
      <input type="range" id="phZoom" min="1" max="3" step="0.01" value="1" aria-label="Zoom">
      <div class="ph-skins" id="phSkins">${SKINS.map((s) => `<button type="button" data-s="${s.id}" title="${s.name}">${s.icon}<small>${s.name}</small></button>`).join('')}</div>
      <div class="ph-actions">
        <button type="button" class="ph-again" id="phAgain">🔄 Otra</button>
        <button type="button" class="ph-ok big-btn" id="phOk">✅ ¡Esta!</button>
      </div>
      <button type="button" class="ph-close" id="phClose" aria-label="Cerrar">✖</button>
      <input type="file" id="phFile" accept="image/*" capture="user" hidden>
    </section>`);
  $('#phFile').onchange = onFile;
  $('#phAgain').onclick = () => $('#phFile').click();
  $('#phClose').onclick = close;
  $('#phOk').onclick = upload;
  $('#phZoom').oninput = (e) => { zoom = Number(e.target.value); draw(); };
  $('#phSkins').onclick = (e) => {
    const b = e.target.closest('button[data-s]');
    if (!b) return;
    skin = b.dataset.s;
    paintSkins();
    draw();
  };
  // arrastrar para encuadrar
  const cv = $('#phCanvas');
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = OUT / cv.getBoundingClientRect().width;
    off = { x: drag.ox + (e.clientX - drag.x) * k, y: drag.oy + (e.clientY - drag.y) * k };
    draw();
  });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}

const paintSkins = () => document.querySelectorAll('#phSkins button').forEach((b) => b.classList.toggle('on', b.dataset.s === skin));

// La foto, cubriendo el cuadro (con zoom y desplazamiento), y el disfraz encima.
function render(g, S) {
  g.fillStyle = TEAMS[ctx.getTeam()]?.color || '#333';
  g.fillRect(0, 0, S, S);
  if (img) {
    const k = (S / Math.min(img.width, img.height)) * zoom;
    const w = img.width * k;
    const h = img.height * k;
    const f = S / OUT;
    g.drawImage(img, (S - w) / 2 + off.x * f, (S - h) / 2 + off.y * f, w, h);
  }
  drawSkin(g, skin, S);
}
function draw() { render($('#phCanvas').getContext('2d'), OUT); }

async function onFile(e) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  const url = URL.createObjectURL(f);
  const im = new Image();
  im.onload = () => {
    img = im;
    zoom = 1;
    off = { x: 0, y: 0 };
    $('#phZoom').value = '1';
    $('#phEditor').hidden = false;
    draw();
  };
  im.src = url;
}

async function upload() {
  const btn = $('#phOk');
  btn.disabled = true;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = OUT;
    render(c.getContext('2d'), OUT);
    const data = c.toDataURL('image/jpeg', 0.72);
    await ctx.net.set(`${ctx.base}/photos/${ctx.getPid()}`, data);
    localStorage.setItem('lc-photo-skin', skin);
    close();
    navigator.vibrate?.(40);
  } finally { btn.disabled = false; }
}

function close() { $('#phEditor').hidden = true; }

// Abre la cámara directamente (el toque en el botón es el gesto que el navegador exige).
export function openPhoto() {
  mount();
  skin = localStorage.getItem('lc-photo-skin') || 'santa';
  paintSkins();
  $('#phFile').click();
}

export function initPhotoPad(c) {
  ctx = c;
  document.addEventListener('click', (e) => { if (e.target.closest?.('#phOpen')) openPhoto(); });
  // gancho para tests: cargar una imagen sin cámara
  window.__lcPhoto = { load: (src) => new Promise((res) => { mount(); const im = new Image(); im.onload = () => { img = im; $('#phEditor').hidden = false; draw(); res(); }; im.src = src; }), upload, setSkin: (s) => { skin = s; paintSkins(); draw(); } };
}
