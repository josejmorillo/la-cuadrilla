// Foto del jugador desde el móvil.
//  · Cámara frontal EN VIVO (getUserMedia) con el disfraz ya puesto encima: se ve cómo queda antes de disparar.
//    Botón de disparo con cuenta atrás 3-2-1. Si el navegador no deja usar la cámara (sin HTTPS, permiso
//    denegado, navegador viejo), se cae a la cámara del sistema (input file con capture="user").
//  · Tras disparar: encuadrar (arrastrar + zoom) y cambiar de disfraz sobre la MISMA foto.
//  · La foto sin disfraz se guarda en el móvil (localStorage): "🎭 Cambiar disfraz" la reabre sin repetir la
//    foto, y en otra partida se puede reutilizar.
//  · Se sube a rooms/R/photos/<pid> como JPEG pequeño (240×240, ~15-25 KB) ya con el disfraz. La sala (y con
//    ella las fotos) se borra al abrir la pantalla otra vez.
import { TEAMS } from './common.js';
import { SKINS, drawSkin } from './photo-skins.js';

const OUT = 240; // lo que se sube
const RAW = 480; // la foto sin disfraz que se guarda en el móvil
const RAW_KEY = 'lc-photo-raw';
const EDIT_KEY = 'lc-photo-edit';
const $ = (s) => document.querySelector(s);
let ctx = null; // { net, base, getPid, getTeam }
let img = null; // foto ya tomada (canvas cuadrado, sin disfraz)
let skin = 'santa';
let zoom = 1;
let off = { x: 0, y: 0 };
let mode = 'edit'; // 'live' (cámara) | 'edit' (foto tomada)
let stream = null;
let video = null;
let raf = 0;
let counting = false;

const hasRaw = () => { try { return !!localStorage.getItem(RAW_KEY); } catch { return false; } };

export function photoButtonHtml(has) {
  const raw = hasRaw();
  return `<div class="ph-btns">
    <button type="button" class="ph-open" id="phOpen">📸 ${has ? 'Otra foto' : '¡Hazte una foto!'}</button>
    ${raw ? `<button type="button" class="ph-open ph-skin-btn" id="phReskin">🎭 ${has ? 'Cambiar disfraz' : 'Usar mi foto de antes'}</button>` : ''}
  </div>`;
}

function mount() {
  if ($('#phEditor')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <section id="phEditor" class="ph-editor" hidden>
      <h2>📸 Tu cara para la gala</h2>
      <div class="ph-frame">
        <canvas id="phCanvas" width="${OUT}" height="${OUT}"></canvas>
        <div class="ph-count" id="phCount"></div>
      </div>
      <p class="ph-tip" id="phTip"></p>
      <input type="range" id="phZoom" min="1" max="3" step="0.01" value="1" aria-label="Zoom">
      <div class="ph-skins" id="phSkins">${SKINS.map((s) => `<button type="button" data-s="${s.id}" title="${s.name}">${s.icon}<small>${s.name}</small></button>`).join('')}</div>
      <div class="ph-actions" id="phActions"></div>
      <button type="button" class="ph-close" id="phClose" aria-label="Cerrar">✖</button>
      <input type="file" id="phFile" accept="image/*" capture="user" hidden>
    </section>`);
  $('#phFile').onchange = onFile;
  $('#phClose').onclick = close;
  $('#phZoom').oninput = (e) => { zoom = Number(e.target.value); if (mode === 'edit') draw(); };
  $('#phSkins').onclick = (e) => {
    const b = e.target.closest('button[data-s]');
    if (!b) return;
    skin = b.dataset.s;
    paintSkins();
    if (mode === 'edit') draw();
  };
  $('#phActions').onclick = (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    ({ shoot, again: startCamera, ok: upload, file: () => $('#phFile').click() })[b.dataset.a]?.();
  };
  // arrastrar para encuadrar (solo con la foto ya tomada)
  const cv = $('#phCanvas');
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { if (mode !== 'edit') return; drag = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = OUT / cv.getBoundingClientRect().width;
    off = { x: drag.ox + (e.clientX - drag.x) * k, y: drag.oy + (e.clientY - drag.y) * k };
    draw();
  });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'live') stopCamera(); });
}

const paintSkins = () => document.querySelectorAll('#phSkins button').forEach((b) => b.classList.toggle('on', b.dataset.s === skin));

function setMode(m) {
  mode = m;
  const live = m === 'live';
  $('#phTip').textContent = live ? 'Elige disfraz y mete la cara en el círculo' : 'Arrastra para encuadrar · cambia de disfraz cuando quieras';
  $('#phActions').innerHTML = live
    ? '<button type="button" class="ph-shoot" data-a="shoot" aria-label="Disparar">📸</button>'
    : '<button type="button" class="ph-again" data-a="again">🔄 Repetir</button><button type="button" class="ph-ok big-btn" data-a="ok">✅ ¡Esta!</button>';
}

// Cubre el cuadro con la fuente (vídeo o foto), con zoom y desplazamiento; el vídeo, en espejo (como un espejo).
function cover(g, S, src, sw, sh, z, o, mirror) {
  const k = (S / Math.min(sw, sh)) * z;
  const w = sw * k;
  const h = sh * k;
  const f = S / OUT;
  g.save();
  if (mirror) { g.translate(S, 0); g.scale(-1, 1); }
  g.drawImage(src, (S - w) / 2 + o.x * f, (S - h) / 2 + o.y * f, w, h);
  g.restore();
}
function background(g, S) {
  g.fillStyle = TEAMS[ctx.getTeam()]?.color || '#333';
  g.fillRect(0, 0, S, S);
}
// La foto tomada + el disfraz encima.
function render(g, S) {
  background(g, S);
  if (img) cover(g, S, img, img.width, img.height, zoom, off, false);
  drawSkin(g, skin, S);
}
function draw() { render($('#phCanvas').getContext('2d'), OUT); }

// ---------- cámara en vivo ----------
function liveLoop() {
  const g = $('#phCanvas').getContext('2d');
  background(g, OUT);
  if (video?.videoWidth) cover(g, OUT, video, video.videoWidth, video.videoHeight, zoom, { x: 0, y: 0 }, true);
  drawSkin(g, skin, OUT);
  raf = requestAnimationFrame(liveLoop);
}

async function startCamera() {
  mount();
  $('#phEditor').hidden = false;
  stopCamera();
  if (!navigator.mediaDevices?.getUserMedia) return fallback('Este navegador no deja ver la cámara aquí: usa la del móvil');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } }, audio: false });
  } catch {
    return fallback('Sin permiso para la cámara: usa la del móvil');
  }
  if ($('#phEditor').hidden) return stopCamera(); // se cerró mientras pedía permiso
  video = video || document.createElement('video');
  video.muted = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  await video.play().catch(() => {});
  zoom = 1;
  $('#phZoom').value = '1';
  setMode('live');
  cancelAnimationFrame(raf);
  liveLoop();
}

function stopCamera() {
  cancelAnimationFrame(raf);
  raf = 0;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) video.srcObject = null;
}

// Sin cámara en vivo: la cámara del sistema (y después, el mismo editor).
function fallback(why) {
  setMode('edit');
  $('#phActions').innerHTML = '<button type="button" class="ph-ok big-btn" data-a="file">📷 Abrir la cámara</button>';
  $('#phTip').textContent = why;
  draw();
}

async function shoot() {
  if (counting || !video?.videoWidth) return;
  counting = true;
  const el = $('#phCount');
  for (const n of ['3', '2', '1']) {
    el.textContent = n;
    el.classList.remove('go');
    void el.offsetWidth; // reinicia la animación
    el.classList.add('go');
    navigator.vibrate?.(30);
    await new Promise((r) => setTimeout(r, 750));
  }
  el.textContent = '';
  counting = false;
  if (!stream) return; // se cerró durante la cuenta
  // la foto, tal cual se veía (en espejo y con el zoom), sin disfraz
  const c = document.createElement('canvas');
  c.width = c.height = RAW;
  cover(c.getContext('2d'), RAW, video, video.videoWidth, video.videoHeight, zoom, { x: 0, y: 0 }, true);
  stopCamera();
  $('#phFlash')?.remove();
  $('.ph-frame').insertAdjacentHTML('beforeend', '<div class="ph-flash" id="phFlash"></div>');
  navigator.vibrate?.(60);
  setPhoto(c, true);
}

// Foto nueva (fresh: encuadre a cero) o la de antes con su encuadre.
function setPhoto(src, fresh) {
  img = src;
  if (fresh) {
    zoom = 1;
    off = { x: 0, y: 0 };
  }
  $('#phZoom').value = String(zoom);
  $('#phEditor').hidden = false;
  setMode('edit');
  draw();
}

// Recorte cuadrado y pequeño de cualquier imagen (la del móvil puede ser de 12 MP).
function square(im) {
  const c = document.createElement('canvas');
  c.width = c.height = RAW;
  cover(c.getContext('2d'), RAW, im, im.width, im.height, 1, { x: 0, y: 0 }, false);
  return c;
}

function onFile(e) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  const url = URL.createObjectURL(f);
  const im = new Image();
  im.onload = () => { URL.revokeObjectURL(url); setPhoto(square(im), true); };
  im.src = url;
}

async function upload() {
  const btn = document.querySelector('#phActions [data-a="ok"]');
  if (btn) btn.disabled = true;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = OUT;
    render(c.getContext('2d'), OUT);
    await ctx.net.set(`${ctx.base}/photos/${ctx.getPid()}`, c.toDataURL('image/jpeg', 0.72));
    try {
      // la foto sin disfraz y el encuadre, para cambiar de disfraz luego sin repetirla
      localStorage.setItem(RAW_KEY, img.toDataURL('image/jpeg', 0.85));
      localStorage.setItem(EDIT_KEY, JSON.stringify({ zoom, off, skin }));
    } catch { /* sin sitio en el móvil: no pasa nada */ }
    close();
    navigator.vibrate?.(40);
  } finally { if (btn) btn.disabled = false; }
}

function close() {
  stopCamera();
  if ($('#phEditor')) $('#phEditor').hidden = true;
}

function loadEdit() {
  try { return JSON.parse(localStorage.getItem(EDIT_KEY)) || {}; } catch { return {}; }
}

// "📸": cámara en vivo (el toque en el botón es el gesto que el navegador exige para pedir permiso).
export function openPhoto() {
  mount();
  skin = loadEdit().skin || 'santa';
  paintSkins();
  startCamera();
}

// "🎭": la foto de antes, sin repetirla; solo cambia el disfraz (o el encuadre).
export function openReskin() {
  mount();
  let raw = null;
  try { raw = localStorage.getItem(RAW_KEY); } catch { /* */ }
  if (!raw) return openPhoto();
  const e = loadEdit();
  skin = e.skin || 'santa';
  zoom = e.zoom || 1;
  off = e.off || { x: 0, y: 0 };
  paintSkins();
  const im = new Image();
  im.onload = () => setPhoto(square(im), false);
  im.src = raw;
}

export function initPhotoPad(c) {
  ctx = c;
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('#phOpen')) openPhoto();
    else if (e.target.closest?.('#phReskin')) openReskin();
  });
  // gancho para tests: cargar una imagen sin cámara
  window.__lcPhoto = {
    load: (src) => new Promise((res) => {
      mount();
      const im = new Image();
      im.onload = () => { setPhoto(square(im), true); res(); };
      im.src = src;
    }),
    upload,
    setSkin: (s) => { skin = s; paintSkins(); if (mode === 'edit') draw(); },
    openPhoto,
    openReskin,
    get mode() { return mode; },
  };
}
