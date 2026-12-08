// Dibujo compartido: trazos con coordenadas normalizadas 0-1000 sobre un lienzo cuadrado.
// Formato de un trazo: { c: color, w: grosor (0-1000), p: [x0, y0, x1, y1, ...] }
export const COLORS = ['#1a1a1a', '#e63946', '#1d70d6', '#2a9d55', '#f4a300', '#8b5a2b'];
export const WIDTHS = [8, 22];
export const PAPER = '#fffdf6';

export function fitCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

export const sortedStrokes = (strokes) => Object.keys(strokes || {}).sort().map((k) => strokes[k]).filter(Boolean);

export function drawStrokes(canvas, strokes) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of sortedStrokes(strokes)) {
    const p = Object.values(s.p || {});
    if (p.length < 2) continue;
    ctx.strokeStyle = s.c;
    ctx.lineWidth = Math.max(1, (s.w * W) / 1000);
    ctx.beginPath();
    ctx.moveTo((p[0] * W) / 1000, (p[1] * H) / 1000);
    if (p.length === 2) ctx.lineTo((p[0] * W) / 1000 + 0.1, (p[1] * H) / 1000);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo((p[i] * W) / 1000, (p[i + 1] * H) / 1000);
    ctx.stroke();
  }
}

// Mantiene un lienzo sincronizado con una ruta de trazos. Devuelve { stop, strokes() }.
export function watchSketch(net, path, canvas) {
  let strokes = {};
  const paint = () => { fitCanvas(canvas); drawStrokes(canvas, strokes); };
  const unsub = net.onValue(path, (v) => { strokes = v || {}; paint(); });
  window.addEventListener('resize', paint);
  paint();
  return { stop: () => { unsub(); window.removeEventListener('resize', paint); }, strokes: () => strokes };
}
