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
let rot = 0; // giro de la foto en grados (para cuadrar la cara con el disfraz)
let off = { x: 0, y: 0 };
const FIT0 = { s: 1, x: 0, y: 0, r: 0 };
let fit = { ...FIT0 }; // el disfraz: tamaño, desplazamiento y giro (se conserva al cambiar de disfraz)
let target = 'photo'; // qué mueven los dedos y los deslizadores: 'photo' | 'skin'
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
      <div class="ph-target" id="phTarget">
        <button type="button" data-t="photo">📷 Ajustar foto</button><button type="button" data-t="skin">🎭 Ajustar disfraz</button>
      </div>
      <div class="ph-rot"><span>🔍−</span><input type="range" id="phZoom" min="1" max="4" step="0.01" value="1" aria-label="Tamaño"><span>🔍+</span></div>
      <div class="ph-rot" id="phRotRow"><span>↺</span><input type="range" id="phRot" min="-45" max="45" step="1" value="0" aria-label="Girar"><span>↻</span></div>
      <div class="ph-rot" id="phTools">
        <button type="button" id="phRot90" aria-label="Girar 90 grados">⤾ 90°</button>
        <button type="button" id="phReset">↺ Recolocar</button></div>
      <div class="ph-skins" id="phSkins">${SKINS.map((s) => `<button type="button" data-s="${s.id}" title="${s.name}">${s.icon}<small>${s.name}</small></button>`).join('')}</div>
      <div class="ph-actions" id="phActions"></div>
      <button type="button" class="ph-close" id="phClose" aria-label="Cerrar">✖</button>
      <input type="file" id="phFile" accept="image/*" capture="user" hidden>
    </section>`);
  $('#phFile').onchange = onFile;
  $('#phClose').onclick = close;
  // los deslizadores y los botones actúan sobre lo que se esté ajustando (la foto o el disfraz)
  $('#phTarget').onclick = (e) => {
    const b = e.target.closest('button[data-t]');
    if (b) { target = b.dataset.t; syncUI(); }
  };
  $('#phZoom').oninput = (e) => { T[target].set({ ...T[target].get(), z: Number(e.target.value) }); redraw(); };
  // girar: el deslizador afina (±45°) y el botón da cuartos de vuelta (fotos de galería tumbadas)
  $('#phRot').oninput = (e) => {
    const v = T[target].get();
    T[target].set({ ...v, r: quarter(v.r) + Number(e.target.value) });
    redraw();
  };
  $('#phRot90').onclick = () => {
    const v = T[target].get();
    T[target].set({ ...v, r: ((quarter(v.r) + 90) % 360) + Number($('#phRot').value) });
    redraw();
  };
  $('#phReset').onclick = () => { T[target].reset(); syncUI(); redraw(); };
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
  // gestos sobre el círculo: un dedo arrastra; dos dedos amplían/reducen (pellizco) y giran a la vez
  const cv = $('#phCanvas');
  const pts = new Map();
  let g0 = null;
  const two = () => [...pts.values()].slice(0, 2);
  const geo = (p) => (p.length < 2
    ? { n: 1, cx: p[0].x, cy: p[0].y, d: 1, a: 0 }
    : { n: 2, cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2, d: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) || 1, a: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) });
  const baseline = () => { g0 = pts.size ? { p: geo(two()), v: T[target].get() } : null; };
  cv.addEventListener('pointerdown', (e) => {
    if (counting) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.setPointerCapture(e.pointerId);
    baseline();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g0) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = geo(two());
    if (now.n !== g0.p.n) return baseline();
    const k = OUT / cv.getBoundingClientRect().width;
    const v = { ...g0.v, x: g0.v.x + (now.cx - g0.p.cx) * k, y: g0.v.y + (now.cy - g0.p.cy) * k };
    if (now.n === 2) {
      v.z = g0.v.z * (now.d / g0.p.d);
      let da = now.a - g0.p.a; // sin el salto de atan2 al pasar por ±180°
      if (da > Math.PI) da -= 2 * Math.PI;
      if (da < -Math.PI) da += 2 * Math.PI;
      v.r = g0.v.r + (da * 180) / Math.PI;
    }
    T[target].set(v);
    syncUI();
    redraw();
  });
  const end = (e) => { pts.delete(e.pointerId); baseline(); };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  // en el ordenador (pruebas): la rueda amplía/reduce
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const v = T[target].get();
    T[target].set({ ...v, z: v.z * (e.deltaY < 0 ? 1.06 : 1 / 1.06) });
    syncUI();
    redraw();
  }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'live') stopCamera(); });
}

const paintSkins = () => document.querySelectorAll('#phSkins button').forEach((b) => b.classList.toggle('on', b.dataset.s === skin));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const quarter = (r) => Math.round(r / 90) * 90;
const MAX_OFF = OUT * 0.75;
// Lo que se puede ajustar, con la misma forma { z, r, x, y } para gestos y deslizadores.
const T = {
  photo: {
    min: 1,
    max: 4,
    get: () => ({ z: zoom, r: rot, x: off.x, y: off.y }),
    set: (v) => {
      zoom = clamp(v.z, 1, 4);
      if (mode === 'live') return; // en vivo solo se acerca la cámara
      rot = v.r;
      off = { x: clamp(v.x, -MAX_OFF, MAX_OFF), y: clamp(v.y, -MAX_OFF, MAX_OFF) };
    },
    reset: () => { zoom = 1; rot = 0; off = { x: 0, y: 0 }; },
  },
  skin: {
    min: 0.4,
    max: 2.2,
    get: () => ({ z: fit.s, r: fit.r, x: fit.x, y: fit.y }),
    set: (v) => { fit = { s: clamp(v.z, 0.4, 2.2), r: v.r, x: clamp(v.x, -MAX_OFF, MAX_OFF), y: clamp(v.y, -MAX_OFF, MAX_OFF) }; },
    reset: () => { fit = { ...FIT0 }; },
  },
};
const redraw = () => { if (mode === 'edit') draw(); };

// Botones y deslizadores al día con lo que se está ajustando.
function syncUI() {
  if (!$('#phEditor')) return;
  const t = T[target];
  const v = t.get();
  document.querySelectorAll('#phTarget button').forEach((b) => b.classList.toggle('on', b.dataset.t === target));
  const z = $('#phZoom');
  z.min = String(t.min);
  z.max = String(t.max);
  z.value = String(v.z);
  $('#phRot').value = String(Math.round(v.r - quarter(v.r)));
  const camOnly = mode === 'live' && target === 'photo'; // la cámara en vivo no se gira ni se mueve
  $('#phRotRow').hidden = camOnly;
  $('#phTools').hidden = camOnly;
  $('#phRot90').hidden = target !== 'photo';
  const tip = mode === 'live'
    ? (target === 'skin' ? 'Mete la cara en el círculo · con dos dedos agrandas y giras el disfraz' : 'Mete la cara en el círculo · pellizca para acercar la cámara')
    : `Un dedo mueve · dos dedos agrandan y giran ${target === 'skin' ? 'el disfraz' : 'la foto'}`;
  $('#phTip').textContent = tip;
}

function setMode(m) {
  mode = m;
  const live = m === 'live';
  if (live) target = 'skin';
  syncUI();
  $('#phActions').innerHTML = live
    ? '<button type="button" class="ph-shoot" data-a="shoot" aria-label="Disparar">📸</button>'
    : '<button type="button" class="ph-again" data-a="again">🔄 Repetir</button><button type="button" class="ph-ok big-btn" data-a="ok">✅ ¡Esta!</button>';
}

// Cubre el cuadro con la fuente (vídeo o foto), con zoom, desplazamiento y giro (grados, alrededor del centro
// de la foto); el vídeo, en espejo (como un espejo).
function cover(g, S, src, sw, sh, z, o, mirror, deg = 0) {
  const k = (S / Math.min(sw, sh)) * z;
  const w = sw * k;
  const h = sh * k;
  const f = S / OUT;
  g.save();
  if (mirror) { g.translate(S, 0); g.scale(-1, 1); }
  g.translate(S / 2 + o.x * f, S / 2 + o.y * f);
  if (deg) g.rotate((deg * Math.PI) / 180);
  g.drawImage(src, -w / 2, -h / 2, w, h);
  g.restore();
}
function background(g, S) {
  g.fillStyle = TEAMS[ctx.getTeam()]?.color || '#333';
  g.fillRect(0, 0, S, S);
}
// La foto tomada + el disfraz encima.
function render(g, S) {
  background(g, S);
  if (img) cover(g, S, img, img.width, img.height, zoom, off, false, rot);
  drawSkin(g, skin, S, fit);
}
function draw() { render($('#phCanvas').getContext('2d'), OUT); }

// ---------- cámara en vivo ----------
function liveLoop() {
  const g = $('#phCanvas').getContext('2d');
  background(g, OUT);
  if (video?.videoWidth) cover(g, OUT, video, video.videoWidth, video.videoHeight, zoom, { x: 0, y: 0 }, true);
  drawSkin(g, skin, OUT, fit);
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
    rot = 0;
    target = 'photo';
  }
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
      localStorage.setItem(EDIT_KEY, JSON.stringify({ zoom, off, skin, rot, fit }));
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
  fit = { ...FIT0 };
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
  rot = e.rot || 0;
  fit = { ...FIT0, ...(e.fit || {}) };
  target = 'skin';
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
    setTarget: (t) => { target = t; syncUI(); },
    get mode() { return mode; },
    get state() { return { zoom, rot, off, fit, target }; },
  };
}
