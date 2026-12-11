// Disfraces para las fotos de los jugadores: se dibujan con canvas encima de la foto (cuadrada, cara centrada).
// Estilo "pegatina": contorno de tinta, degradados, brillos y pelo esponjoso. Sin imágenes externas.
// Coordenadas en fracciones del lado S (0..1); la cara queda más o menos en el centro, la barbilla hacia 0.85.
// El editor (photo-pad.js) puede ampliar, mover y girar el disfraz entero para cuadrarlo con cada cara.
export const SKINS = [
  { id: 'none', name: 'Tal cual', icon: '🙂' },
  { id: 'santa', name: 'Papá Noel', icon: '🎅' },
  { id: 'reno', name: 'Reno', icon: '🦌' },
  { id: 'elfo', name: 'Elfo', icon: '🧝' },
  { id: 'rey', name: 'Rey Mago', icon: '👑' },
  { id: 'angel', name: 'Angelito', icon: '😇' },
  { id: 'diablo', name: 'Diablillo', icon: '😈' },
  { id: 'muneco', name: 'Muñeco de nieve', icon: '⛄' },
  { id: 'arbol', name: 'Arbolito', icon: '🎄' },
  { id: 'lana', name: 'Gorro de lana', icon: '🧶' },
  { id: 'pastor', name: 'Pastorcillo', icon: '🐑' },
  { id: 'bigote', name: 'De incógnito', icon: '🥸' },
  { id: 'cunado', name: 'El cuñao', icon: '😎' },
  { id: 'payaso', name: 'Payaso', icon: '🤡' },
  { id: 'pavo', name: 'Cabeza de pavo', icon: '🍗' },
  { id: 'resaca', name: 'Resaca', icon: '🤕' },
  { id: 'nochevieja', name: 'Nochevieja', icon: '🥳' },
  { id: 'uvas', name: 'Las uvas', icon: '🍇' },
];

const INK = '#1d120c';
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TAU = Math.PI * 2;

// ---------- utilidades de dibujo (todo en fracciones de S) ----------
function lg(g, S, x0, y0, x1, y1, cols) {
  const gr = g.createLinearGradient(x0 * S, y0 * S, x1 * S, y1 * S);
  cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c));
  return gr;
}
// degradado radial con la luz arriba a la izquierda
function rg(g, S, cx, cy, r, cols) {
  const gr = g.createRadialGradient((cx - r * 0.35) * S, (cy - r * 0.35) * S, r * 0.08 * S, cx * S, cy * S, r * S);
  cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c));
  return gr;
}
function ink(g, S, w = 0.016) {
  g.lineWidth = w * S;
  g.strokeStyle = INK;
  g.stroke();
}
function circle(g, S, cx, cy, r) {
  g.beginPath();
  g.arc(cx * S, cy * S, r * S, 0, TAU);
}
function shine(g, S, cx, cy, rx, ry, rot = -0.5, a = 0.55) {
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.beginPath();
  g.ellipse(cx * S, cy * S, rx * S, ry * S, rot, 0, TAU);
  g.fill();
}
// trazo con contorno (astas, zanahoria, serpentinas): primero la tinta más gorda y encima el color
function tube(g, S, path, w, color) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  path();
  g.lineWidth = (w + 0.028) * S;
  g.strokeStyle = INK;
  g.stroke();
  path();
  g.lineWidth = w * S;
  g.strokeStyle = color;
  g.stroke();
}
// pelo esponjoso: bolitas con contorno común (primero todas las sombras de tinta, luego las bolas)
function fluff(g, S, pts, r, cols = ['#ffffff', '#f3f3f3', '#cfd6df']) {
  for (const [px, py, k = 1] of pts) { circle(g, S, px, py, r * k + 0.014); g.fillStyle = INK; g.fill(); }
  for (const [px, py, k = 1] of pts) { circle(g, S, px, py, r * k); g.fillStyle = rg(g, S, px, py, r * k, cols); g.fill(); }
}
const line = (x0, y0, x1, y1, n) => Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1)]);
// aleatorio con semilla: el confeti sale igual en cada dibujado
function rnd(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
function star(g, S, cx, cy, r, spikes = 5, inner = 0.45) {
  g.beginPath();
  for (let k = 0; k < spikes * 2; k++) {
    const rr = k % 2 ? r * inner : r;
    const a = -Math.PI / 2 + (k * Math.PI) / spikes;
    g.lineTo((cx + Math.cos(a) * rr) * S, (cy + Math.sin(a) * rr) * S);
  }
  g.closePath();
}
function emoji(g, S, ch, cx, cy, size) {
  g.font = `${Math.round(size * S)}px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, cx * S, cy * S);
}

// bigote con contorno y puntas rizadas
function mustache(g, S, y, color, k = 1) {
  const x = (f) => f * S;
  g.beginPath();
  g.moveTo(x(0.5), x(y));
  g.bezierCurveTo(x(0.5 - 0.08 * k), x(y - 0.07), x(0.5 - 0.2 * k), x(y - 0.03), x(0.5 - 0.23 * k), x(y + 0.03));
  g.quadraticCurveTo(x(0.5 - 0.27 * k), x(y - 0.03), x(0.5 - 0.22 * k), x(y - 0.05));
  g.quadraticCurveTo(x(0.5 - 0.29 * k), x(y - 0.04), x(0.5 - 0.25 * k), x(y + 0.05));
  g.bezierCurveTo(x(0.5 - 0.16 * k), x(y + 0.07), x(0.5 - 0.08 * k), x(y + 0.05), x(0.5), x(y + 0.02));
  g.bezierCurveTo(x(0.5 + 0.08 * k), x(y + 0.05), x(0.5 + 0.16 * k), x(y + 0.07), x(0.5 + 0.25 * k), x(y + 0.05));
  g.quadraticCurveTo(x(0.5 + 0.29 * k), x(y - 0.04), x(0.5 + 0.22 * k), x(y - 0.05));
  g.quadraticCurveTo(x(0.5 + 0.27 * k), x(y - 0.03), x(0.5 + 0.23 * k), x(y + 0.03));
  g.bezierCurveTo(x(0.5 + 0.2 * k), x(y - 0.03), x(0.5 + 0.08 * k), x(y - 0.07), x(0.5), x(y));
  g.closePath();
  g.fillStyle = color;
  g.fill();
  ink(g, S, 0.012);
}

// bufanda de rayas por debajo de la cara, con flecos
function scarf(g, S, c1, c2) {
  const x = (f) => f * S;
  const shape = () => {
    g.beginPath();
    g.moveTo(x(0.1), x(0.84));
    g.quadraticCurveTo(x(0.5), x(1.0), x(0.9), x(0.84));
    g.lineTo(x(0.94), x(1.05));
    g.lineTo(x(0.06), x(1.05));
    g.closePath();
  };
  g.save();
  shape();
  g.clip();
  for (let k = 0; k < 14; k++) { g.fillStyle = k % 2 ? c2 : c1; g.fillRect(x(k * 0.08 - 0.05), x(0.75), x(0.08), x(0.35)); }
  g.fillStyle = lg(g, S, 0, 0.84, 0, 1, ['rgba(255,255,255,.25)', 'rgba(0,0,0,.25)']);
  g.fillRect(0, x(0.75), S, x(0.35));
  g.restore();
  shape();
  ink(g, S);
  // caída con flecos a un lado
  g.beginPath();
  g.roundRect(x(0.66), x(0.86), x(0.14), x(0.2), x(0.02));
  g.fillStyle = c1;
  g.fill();
  ink(g, S, 0.012);
  g.fillStyle = c2;
  g.fillRect(x(0.66), x(0.92), x(0.14), x(0.04));
}

// ---------- los disfraces ----------
const DRAW = {
  santa(g, S) {
    const x = (f) => f * S;
    g.beginPath();
    g.moveTo(x(0.12), x(0.3));
    g.bezierCurveTo(x(0.18), x(0.02), x(0.55), x(-0.07), x(0.8), x(0.05));
    g.quadraticCurveTo(x(0.92), x(0.14), x(0.88), x(0.3));
    g.closePath();
    g.fillStyle = lg(g, S, 0.2, 0, 0.8, 0.3, ['#ff5a67', '#d0102f', '#8c0a1f']);
    g.fill();
    ink(g, S);
    g.beginPath();
    g.moveTo(x(0.28), x(0.22));
    g.quadraticCurveTo(x(0.4), x(0.06), x(0.66), x(0.04));
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = x(0.03);
    g.stroke();
    fluff(g, S, line(0.12, 0.3, 0.88, 0.3, 9), 0.055);
    fluff(g, S, [[0.84, 0.07]], 0.075);
    // barba en nube con hueco para la boca
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      pts.push([0.5 + 0.35 * Math.cos(a), 0.62 + 0.36 * Math.sin(a), 1 + 0.15 * Math.sin(a)]);
    }
    fluff(g, S, pts, 0.07);
    g.beginPath();
    g.moveTo(x(0.15), x(0.62));
    g.quadraticCurveTo(x(0.2), x(1.0), x(0.5), x(0.98));
    g.quadraticCurveTo(x(0.8), x(1.0), x(0.85), x(0.62));
    g.quadraticCurveTo(x(0.5), x(0.84), x(0.15), x(0.62));
    g.fillStyle = lg(g, S, 0, 0.7, 0, 1, ['#ffffff', '#e4e8ee']);
    g.fill();
    g.beginPath();
    g.moveTo(x(0.3), x(0.73));
    g.quadraticCurveTo(x(0.5), x(0.85), x(0.7), x(0.73));
    ink(g, S, 0.01);
    mustache(g, S, 0.63, '#fff', 1.05);
  },

  reno(g, S) {
    const x = (f) => f * S;
    for (const sd of [-1, 1]) {
      const b = (f) => x(0.5 + sd * f);
      tube(g, S, () => {
        g.beginPath();
        g.moveTo(b(0.16), x(0.26));
        g.quadraticCurveTo(b(0.24), x(0.1), b(0.36), x(-0.01));
        g.moveTo(b(0.21), x(0.15));
        g.quadraticCurveTo(b(0.14), x(0.06), b(0.15), x(-0.02));
        g.moveTo(b(0.28), x(0.06));
        g.quadraticCurveTo(b(0.36), x(0.08), b(0.44), x(0.06));
        g.moveTo(b(0.31), x(0.03));
        g.lineTo(b(0.27), x(-0.04));
      }, 0.04, '#8b5a2b');
      // brillo de las astas
      g.beginPath();
      g.moveTo(b(0.17), x(0.22));
      g.quadraticCurveTo(b(0.24), x(0.09), b(0.33), x(0.01));
      g.lineWidth = x(0.012);
      g.strokeStyle = 'rgba(255,220,170,.55)';
      g.stroke();
      // orejas
      g.save();
      g.translate(b(0.37), x(0.33));
      g.rotate(sd * 0.55);
      g.beginPath();
      g.ellipse(0, 0, x(0.1), x(0.05), 0, 0, TAU);
      g.fillStyle = lg(g, S, 0, -0.05, 0, 0.05, ['#c08850', '#8b5a2b']);
      g.fill();
      ink(g, S, 0.014);
      g.beginPath();
      g.ellipse(x(sd * 0.01), 0, x(0.06), x(0.022), 0, 0, TAU);
      g.fillStyle = '#f2a99a';
      g.fill();
      g.restore();
    }
    // nariz roja con brillo
    g.save();
    g.shadowColor = 'rgba(255,40,40,.9)';
    g.shadowBlur = x(0.08);
    circle(g, S, 0.5, 0.56, 0.075);
    g.fillStyle = rg(g, S, 0.5, 0.56, 0.075, ['#ff9a9a', '#e0102a', '#8c0a1f']);
    g.fill();
    g.restore();
    circle(g, S, 0.5, 0.56, 0.075);
    ink(g, S, 0.014);
    shine(g, S, 0.475, 0.535, 0.025, 0.014);
  },

  elfo(g, S) {
    const x = (f) => f * S;
    // gorro verde con la punta caída y cascabel
    g.beginPath();
    g.moveTo(x(0.15), x(0.28));
    g.bezierCurveTo(x(0.2), x(0.02), x(0.55), x(-0.04), x(0.7), x(0.02));
    g.quadraticCurveTo(x(0.86), x(0.08), x(0.94), x(0.2));
    g.quadraticCurveTo(x(0.82), x(0.14), x(0.85), x(0.28));
    g.closePath();
    g.fillStyle = lg(g, S, 0.2, 0, 0.8, 0.3, ['#4fd17d', '#1f9d55', '#0f5e32']);
    g.fill();
    ink(g, S);
    // banda en zigzag roja y blanca
    g.beginPath();
    g.moveTo(x(0.11), x(0.24));
    for (let k = 0; k <= 10; k++) g.lineTo(x(0.11 + k * 0.078), x(k % 2 ? 0.32 : 0.36));
    g.lineTo(x(0.89), x(0.24));
    g.closePath();
    g.fillStyle = '#d0102f';
    g.fill();
    ink(g, S, 0.013);
    for (let k = 0; k < 5; k++) { circle(g, S, 0.18 + k * 0.16, 0.28, 0.018); g.fillStyle = '#fff'; g.fill(); }
    circle(g, S, 0.94, 0.22, 0.05);
    g.fillStyle = rg(g, S, 0.94, 0.22, 0.05, ['#fff6b0', '#ffc61a', '#b07800']);
    g.fill();
    ink(g, S, 0.012);
    g.beginPath();
    g.moveTo(x(0.92), x(0.24));
    g.lineTo(x(0.96), x(0.24));
    ink(g, S, 0.01);
    // orejas puntiagudas
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(x(0.5 + sd * 0.34), x(0.4));
      g.quadraticCurveTo(x(0.5 + sd * 0.46), x(0.3), x(0.5 + sd * 0.52), x(0.22));
      g.quadraticCurveTo(x(0.5 + sd * 0.48), x(0.42), x(0.5 + sd * 0.35), x(0.55));
      g.closePath();
      g.fillStyle = lg(g, S, 0.5 + sd * 0.34, 0.3, 0.5 + sd * 0.5, 0.5, ['#f6cfa0', '#d99a62']);
      g.fill();
      ink(g, S, 0.013);
    }
  },

  rey(g, S) {
    const x = (f) => f * S;
    // corona de oro con picos y joyas
    g.beginPath();
    g.moveTo(x(0.22), x(0.28));
    g.lineTo(x(0.2), x(0.06));
    g.lineTo(x(0.32), x(0.15));
    g.lineTo(x(0.41), x(-0.01));
    g.lineTo(x(0.5), x(0.13));
    g.lineTo(x(0.59), x(-0.01));
    g.lineTo(x(0.68), x(0.15));
    g.lineTo(x(0.8), x(0.06));
    g.lineTo(x(0.78), x(0.28));
    g.closePath();
    g.fillStyle = lg(g, S, 0.2, 0, 0.8, 0.3, ['#fff1a8', '#ffc61a', '#c98a00', '#ffd84d']);
    g.fill();
    ink(g, S);
    g.beginPath();
    g.roundRect(x(0.2), x(0.22), x(0.6), x(0.08), x(0.02));
    g.fillStyle = lg(g, S, 0, 0.22, 0, 0.3, ['#ffe066', '#b37800']);
    g.fill();
    ink(g, S, 0.013);
    for (const [cx, cy] of [[0.2, 0.05], [0.41, -0.02], [0.59, -0.02], [0.8, 0.05]]) {
      circle(g, S, cx, cy, 0.025);
      g.fillStyle = '#fff3b0';
      g.fill();
      ink(g, S, 0.01);
    }
    [['#e0102a', 0.32], ['#2f7bff', 0.5], ['#1fb35a', 0.68]].forEach(([c, cx]) => {
      g.beginPath();
      g.ellipse(x(cx), x(0.26), x(0.03), x(0.022), 0, 0, TAU);
      g.fillStyle = rg(g, S, cx, 0.26, 0.03, ['#ffffff', c, c]);
      g.fill();
      ink(g, S, 0.01);
    });
    // capa de terciopelo con armiño
    g.beginPath();
    g.moveTo(x(-0.02), x(1.02));
    g.quadraticCurveTo(x(0.12), x(0.8), x(0.3), x(0.86));
    g.quadraticCurveTo(x(0.5), x(0.94), x(0.7), x(0.86));
    g.quadraticCurveTo(x(0.88), x(0.8), x(1.02), x(1.02));
    g.closePath();
    g.fillStyle = lg(g, S, 0, 0.82, 0, 1, ['#9d4edd', '#5a189a']);
    g.fill();
    ink(g, S);
    const fur = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; fur.push([0.08 + t * 0.84, 0.9 - 0.06 * Math.sin(t * Math.PI) + (t < 0.5 ? -0.04 * (0.5 - t) : 0)]); }
    fluff(g, S, fur, 0.045);
    for (const [px, py] of fur.filter((_, i) => i % 2)) {
      g.beginPath();
      g.ellipse(x(px), x(py), x(0.008), x(0.016), 0, 0, TAU);
      g.fillStyle = INK;
      g.fill();
    }
  },

  angel(g, S) {
    const x = (f) => f * S;
    // alas de plumas a los lados
    for (const sd of [-1, 1]) {
      for (let k = 3; k >= 0; k--) {
        g.save();
        g.translate(x(0.5 + sd * 0.33), x(0.66));
        g.rotate(sd * (0.25 + k * 0.32));
        g.beginPath();
        g.ellipse(0, x(-0.12 - k * 0.01), x(0.05), x(0.15 - k * 0.012), 0, 0, TAU);
        g.fillStyle = lg(g, S, 0, -0.25, 0, 0, ['#ffffff', '#e3ebf5']);
        g.fill();
        ink(g, S, 0.011);
        g.restore();
      }
    }
    // aureola dorada que brilla
    g.save();
    g.shadowColor = '#fff3b0';
    g.shadowBlur = x(0.07);
    g.beginPath();
    g.ellipse(x(0.5), x(0.08), x(0.25), x(0.065), 0, 0, TAU);
    g.lineWidth = x(0.06);
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = x(0.038);
    g.strokeStyle = lg(g, S, 0.25, 0, 0.75, 0, ['#ffe066', '#fff8d6', '#ffc61a']);
    g.stroke();
    g.restore();
    for (const [cx, cy, r] of [[0.16, 0.2, 0.035], [0.84, 0.17, 0.03], [0.78, 0.3, 0.02]]) {
      star(g, S, cx, cy, r, 4, 0.3);
      g.fillStyle = '#fff6b0';
      g.fill();
    }
  },

  diablo(g, S) {
    const x = (f) => f * S;
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(x(0.5 + sd * 0.12), x(0.24));
      g.bezierCurveTo(x(0.5 + sd * 0.26), x(0.22), x(0.5 + sd * 0.34), x(0.12), x(0.5 + sd * 0.3), x(-0.03));
      g.bezierCurveTo(x(0.5 + sd * 0.42), x(0.1), x(0.5 + sd * 0.38), x(0.28), x(0.5 + sd * 0.22), x(0.31));
      g.closePath();
      g.fillStyle = lg(g, S, 0.5 + sd * 0.15, 0.3, 0.5 + sd * 0.32, 0, ['#7a0010', '#e0102a', '#ff6b6b']);
      g.fill();
      ink(g, S);
      shine(g, S, 0.5 + sd * 0.32, 0.13, 0.012, 0.04, sd * -0.3, 0.45);
    }
    // perilla
    g.beginPath();
    g.moveTo(x(0.43), x(0.78));
    g.quadraticCurveTo(x(0.5), x(0.82), x(0.57), x(0.78));
    g.quadraticCurveTo(x(0.54), x(0.88), x(0.5), x(0.96));
    g.quadraticCurveTo(x(0.46), x(0.88), x(0.43), x(0.78));
    g.fillStyle = '#2b1a10';
    g.fill();
    ink(g, S, 0.01);
    // tridente asomando abajo a la derecha
    tube(g, S, () => {
      g.beginPath();
      g.moveTo(x(0.88), x(1.00));
      g.lineTo(x(0.73), x(0.65));
    }, 0.025, '#b5121b');
    tube(g, S, () => {
      g.beginPath();
      g.moveTo(x(0.66), x(0.64));
      g.quadraticCurveTo(x(0.71), x(0.69), x(0.77), x(0.64));
      g.moveTo(x(0.73), x(0.65));
      g.lineTo(x(0.71), x(0.55));
      g.moveTo(x(0.66), x(0.64));
      g.lineTo(x(0.64), x(0.57));
      g.moveTo(x(0.77), x(0.64));
      g.lineTo(x(0.78), x(0.57));
    }, 0.02, '#e0102a');
  },

  muneco(g, S) {
    const x = (f) => f * S;
    // sombrero de copa con brillo
    g.beginPath();
    g.roundRect(x(0.3), x(-0.05), x(0.4), x(0.28), x(0.02));
    g.fillStyle = lg(g, S, 0.3, 0, 0.7, 0, ['#3a3a3a', '#111', '#2a2a2a']);
    g.fill();
    ink(g, S);
    g.fillStyle = '#d0102f';
    g.fillRect(x(0.3), x(0.15), x(0.4), x(0.055));
    g.beginPath();
    g.ellipse(x(0.5), x(0.24), x(0.32), x(0.045), 0, 0, TAU);
    g.fillStyle = '#1a1a1a';
    g.fill();
    ink(g, S);
    g.fillStyle = 'rgba(255,255,255,.18)';
    g.fillRect(x(0.36), x(-0.03), x(0.04), x(0.17));
    // acebo en la cinta
    g.fillStyle = '#1f9d55';
    for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(x(0.62 + sd * 0.03), x(0.16), x(0.035), x(0.016), sd * 0.5, 0, TAU); g.fill(); }
    circle(g, S, 0.62, 0.17, 0.016);
    g.fillStyle = '#ff2b40';
    g.fill();
    // nariz de zanahoria
    g.beginPath();
    g.moveTo(x(0.5), x(0.51));
    g.quadraticCurveTo(x(0.66), x(0.54), x(0.76), x(0.58));
    g.quadraticCurveTo(x(0.64), x(0.6), x(0.5), x(0.6));
    g.closePath();
    g.fillStyle = lg(g, S, 0, 0.5, 0, 0.6, ['#ffb347', '#ff7b00']);
    g.fill();
    ink(g, S, 0.012);
    for (const cx of [0.56, 0.62, 0.68]) { g.beginPath(); g.moveTo(x(cx), x(0.535)); g.lineTo(x(cx + 0.01), x(0.555)); ink(g, S, 0.007); }
    scarf(g, S, '#3fa7ff', '#ffffff');
    // copos
    for (const [cx, cy] of [[0.12, 0.3], [0.9, 0.42], [0.1, 0.62]]) emoji(g, S, '❄️', cx, cy, 0.08);
  },

  arbol(g, S) {
    const x = (f) => f * S;
    // corona de abeto alrededor con luces
    const ring = [];
    for (let k = 0; k < 26; k++) { const a = (k / 26) * TAU; ring.push([0.5 + Math.cos(a) * 0.46, 0.5 + Math.sin(a) * 0.46, k % 2 ? 0.85 : 1]); }
    fluff(g, S, ring, 0.055, ['#4fbf6f', '#1f8a45', '#0d4d26']);
    const lights = ['#ff4d5e', '#ffd23f', '#3fa7ff', '#ff9f1c', '#c77dff'];
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * TAU + 0.2;
      const cx = 0.5 + Math.cos(a) * 0.44;
      const cy = 0.5 + Math.sin(a) * 0.44;
      g.save();
      g.shadowColor = lights[k % 5];
      g.shadowBlur = x(0.05);
      circle(g, S, cx, cy, 0.026);
      g.fillStyle = rg(g, S, cx, cy, 0.026, ['#ffffff', lights[k % 5]]);
      g.fill();
      g.restore();
    }
    // estrella arriba
    g.save();
    g.shadowColor = '#fff3b0';
    g.shadowBlur = x(0.08);
    star(g, S, 0.5, 0.07, 0.1);
    g.fillStyle = lg(g, S, 0.4, 0, 0.6, 0.15, ['#fff6b0', '#ffc61a', '#d99000']);
    g.fill();
    g.restore();
    star(g, S, 0.5, 0.07, 0.1);
    ink(g, S, 0.013);
  },

  lana(g, S) {
    const x = (f) => f * S;
    const hat = () => {
      g.beginPath();
      g.moveTo(x(0.14), x(0.3));
      g.bezierCurveTo(x(0.14), x(0.0), x(0.86), x(0.0), x(0.86), x(0.3));
      g.closePath();
    };
    g.save();
    hat();
    g.fillStyle = lg(g, S, 0, 0, 0, 0.3, ['#ff5a67', '#c8102e']);
    g.fill();
    g.clip();
    // punto en ochos
    g.strokeStyle = 'rgba(80,0,10,.35)';
    g.lineWidth = x(0.012);
    for (let k = 0; k < 9; k++) {
      g.beginPath();
      for (let j = 0; j < 8; j++) g.lineTo(x(0.18 + k * 0.08 + (j % 2 ? 0.02 : 0)), x(0.0 + j * 0.04));
      g.stroke();
    }
    // franja de copitos
    g.fillStyle = '#fff';
    g.fillRect(x(0.1), x(0.13), x(0.8), x(0.06));
    g.fillStyle = '#c8102e';
    for (let k = 0; k < 10; k++) { g.beginPath(); g.moveTo(x(0.15 + k * 0.08), x(0.16)); g.lineTo(x(0.18 + k * 0.08), x(0.135)); g.lineTo(x(0.21 + k * 0.08), x(0.16)); g.lineTo(x(0.18 + k * 0.08), x(0.185)); g.fill(); }
    g.restore();
    hat();
    ink(g, S);
    // vuelta del gorro con canalé
    g.beginPath();
    g.roundRect(x(0.1), x(0.25), x(0.8), x(0.1), x(0.04));
    g.fillStyle = lg(g, S, 0, 0.25, 0, 0.35, ['#fafafa', '#d6dbe2']);
    g.fill();
    ink(g, S, 0.014);
    for (let k = 1; k < 16; k++) { g.beginPath(); g.moveTo(x(0.1 + k * 0.05), x(0.265)); g.lineTo(x(0.1 + k * 0.05), x(0.335)); g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = x(0.008); g.stroke(); }
    // pompón
    const pom = [];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; pom.push([0.5 + Math.cos(a) * 0.045, 0.02 + Math.sin(a) * 0.045, 0.8]); }
    pom.push([0.5, 0.02, 1.2]);
    fluff(g, S, pom, 0.045);
    scarf(g, S, '#1f9d55', '#ffd23f');
  },

  pastor(g, S) {
    const x = (f) => f * S;
    const cloth = () => {
      g.beginPath();
      g.moveTo(x(0.08), x(0.38));
      g.quadraticCurveTo(x(0.1), x(-0.04), x(0.5), x(-0.04));
      g.quadraticCurveTo(x(0.9), x(-0.04), x(0.92), x(0.38));
      g.quadraticCurveTo(x(0.5), x(0.22), x(0.08), x(0.38));
      g.closePath();
    };
    g.save();
    cloth();
    g.fillStyle = '#c47a2c';
    g.fill();
    g.clip();
    // cuadros escoceses
    g.fillStyle = 'rgba(120,40,10,.45)';
    for (let k = 0; k < 8; k++) g.fillRect(x(0.05 + k * 0.12), 0, x(0.05), x(0.4));
    for (let k = 0; k < 4; k++) g.fillRect(0, x(0.0 + k * 0.1), S, x(0.04));
    g.strokeStyle = 'rgba(255,235,190,.6)';
    g.lineWidth = x(0.008);
    for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(x(0.1 + k * 0.12), 0); g.lineTo(x(0.1 + k * 0.12), x(0.4)); g.stroke(); }
    g.fillStyle = lg(g, S, 0, 0, 0, 0.4, ['rgba(255,255,255,.2)', 'rgba(0,0,0,.25)']);
    g.fillRect(0, 0, S, x(0.4));
    g.restore();
    cloth();
    ink(g, S);
    // cordón y nudo
    g.beginPath();
    g.moveTo(x(0.1), x(0.33));
    g.quadraticCurveTo(x(0.5), x(0.18), x(0.9), x(0.33));
    g.lineWidth = x(0.03);
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = x(0.016);
    g.strokeStyle = '#e9d8a6';
    g.stroke();
    for (const r of [0.6, -0.4]) {
      g.beginPath();
      g.ellipse(x(0.1), x(0.43), x(0.04), x(0.08), r, 0, TAU);
      g.fillStyle = '#9a5a1c';
      g.fill();
      ink(g, S, 0.012);
    }
    emoji(g, S, '🐑', 0.78, 0.8, 0.18);
    emoji(g, S, '⭐', 0.8, 0.16, 0.09);
  },

  bigote(g, S) {
    const x = (f) => f * S;
    // cejas pobladas
    for (const sd of [-1, 1]) fluff(g, S, line(0.5 + sd * 0.07, 0.3, 0.5 + sd * 0.25, 0.27, 5), 0.028, ['#5a3b24', '#2b1a10', '#140b05']);
    // gafas de pasta
    for (const cx of [0.35, 0.65]) {
      circle(g, S, cx, 0.42, 0.1);
      g.fillStyle = 'rgba(180,210,255,.18)';
      g.fill();
      g.lineWidth = x(0.035);
      g.strokeStyle = '#111';
      g.stroke();
      shine(g, S, cx - 0.04, 0.38, 0.03, 0.012, -0.6, 0.5);
    }
    g.beginPath();
    g.moveTo(x(0.45), x(0.41));
    g.quadraticCurveTo(x(0.5), x(0.37), x(0.55), x(0.41));
    g.lineWidth = x(0.03);
    g.strokeStyle = '#111';
    g.stroke();
    // nariz postiza
    g.beginPath();
    g.ellipse(x(0.5), x(0.54), x(0.06), x(0.08), 0, 0, TAU);
    g.fillStyle = rg(g, S, 0.5, 0.54, 0.08, ['#ffd0b5', '#f29b76', '#c96a45']);
    g.fill();
    ink(g, S, 0.012);
    mustache(g, S, 0.64, '#2b1a10', 1.2);
  },

  cunado(g, S) {
    const x = (f) => f * S;
    // gafas de aviador espejadas
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(x(0.5 + sd * 0.04), x(0.38));
      g.quadraticCurveTo(x(0.5 + sd * 0.16), x(0.33), x(0.5 + sd * 0.28), x(0.37));
      g.quadraticCurveTo(x(0.5 + sd * 0.3), x(0.52), x(0.5 + sd * 0.18), x(0.54));
      g.quadraticCurveTo(x(0.5 + sd * 0.05), x(0.54), x(0.5 + sd * 0.04), x(0.38));
      g.closePath();
      g.fillStyle = lg(g, S, 0, 0.35, 0, 0.55, ['#2b4c7e', '#6fa8dc', '#ffb347', '#d2691e']);
      g.fill();
      g.lineWidth = x(0.018);
      g.strokeStyle = '#c9a227';
      g.stroke();
      ink(g, S, 0.006);
      shine(g, S, 0.5 + sd * 0.12, 0.4, 0.045, 0.012, -0.3, 0.6);
    }
    g.beginPath();
    g.moveTo(x(0.46), x(0.38));
    g.quadraticCurveTo(x(0.5), x(0.35), x(0.54), x(0.38));
    g.moveTo(x(0.22), x(0.37));
    g.lineTo(x(0.12), x(0.36));
    g.moveTo(x(0.78), x(0.37));
    g.lineTo(x(0.88), x(0.36));
    g.lineWidth = x(0.016);
    g.strokeStyle = '#c9a227';
    g.stroke();
    // bigotazo
    mustache(g, S, 0.65, '#3b2414', 1.3);
    // palillo en la boca
    tube(g, S, () => { g.beginPath(); g.moveTo(x(0.58), x(0.74)); g.lineTo(x(0.74), x(0.7)); }, 0.012, '#e8c98a');
    // cadena de oro con medalla
    g.beginPath();
    g.moveTo(x(0.22), x(0.86));
    g.quadraticCurveTo(x(0.5), x(1.02), x(0.78), x(0.86));
    g.lineWidth = x(0.03);
    g.strokeStyle = INK;
    g.stroke();
    g.setLineDash([x(0.018), x(0.01)]);
    g.lineWidth = x(0.02);
    g.strokeStyle = '#ffc61a';
    g.stroke();
    g.setLineDash([]);
    circle(g, S, 0.5, 0.95, 0.05);
    g.fillStyle = rg(g, S, 0.5, 0.95, 0.05, ['#fff6b0', '#ffc61a', '#a86f00']);
    g.fill();
    ink(g, S, 0.012);
    g.fillStyle = INK;
    g.font = `900 ${Math.round(x(0.06))}px Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('€', x(0.5), x(0.955));
  },

  payaso(g, S) {
    const x = (f) => f * S;
    const cols = [['#ff8a95', '#ff4d5e', '#b3122a'], ['#fff2a0', '#ffd23f', '#c79a00'], ['#9fd4ff', '#3fa7ff', '#1560a8'], ['#a8f0c6', '#3ddc84', '#15924a']];
    for (const sd of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const c = cols[k % 4];
        fluff(g, S, [[0.5 + sd * (0.36 + (k % 2) * 0.07), 0.16 + k * 0.065]], 0.065, c);
      }
    }
    // sombrerito con flor
    g.beginPath();
    g.moveTo(x(0.4), x(0.2));
    g.lineTo(x(0.44), x(0.04));
    g.lineTo(x(0.56), x(0.04));
    g.lineTo(x(0.6), x(0.2));
    g.closePath();
    g.fillStyle = lg(g, S, 0.4, 0, 0.6, 0, ['#5a189a', '#9d4edd']);
    g.fill();
    ink(g, S);
    g.beginPath();
    g.ellipse(x(0.5), x(0.2), x(0.14), x(0.03), 0, 0, TAU);
    g.fillStyle = '#5a189a';
    g.fill();
    ink(g, S, 0.013);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      circle(g, S, 0.59 + Math.cos(a) * 0.025, 0.1 + Math.sin(a) * 0.025, 0.02);
      g.fillStyle = '#fff';
      g.fill();
      ink(g, S, 0.006);
    }
    circle(g, S, 0.59, 0.1, 0.014);
    g.fillStyle = '#ffd23f';
    g.fill();
    // nariz brillante
    circle(g, S, 0.5, 0.56, 0.075);
    g.fillStyle = rg(g, S, 0.5, 0.56, 0.075, ['#ff9a9a', '#e01e37', '#8c0a1f']);
    g.fill();
    ink(g, S, 0.014);
    shine(g, S, 0.475, 0.53, 0.025, 0.014);
    // pajarita de lunares
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(x(0.5), x(0.92));
      g.lineTo(x(0.5 + sd * 0.17), x(0.84));
      g.lineTo(x(0.5 + sd * 0.17), x(1.0));
      g.closePath();
      g.fillStyle = '#ffd23f';
      g.fill();
      ink(g, S, 0.014);
      for (const [dx, dy] of [[0.07, -0.02], [0.12, 0.03], [0.12, -0.04]]) { circle(g, S, 0.5 + sd * dx, 0.92 + dy, 0.014); g.fillStyle = '#e01e37'; g.fill(); }
    }
    circle(g, S, 0.5, 0.92, 0.03);
    g.fillStyle = '#e01e37';
    g.fill();
    ink(g, S, 0.012);
  },

  pavo(g, S) {
    const x = (f) => f * S;
    // el pavo asado encima de la cabeza
    for (const sd of [-1, 1]) {
      // muslos con su papillote
      tube(g, S, () => { g.beginPath(); g.moveTo(x(0.5 + sd * 0.18), x(0.12)); g.lineTo(x(0.5 + sd * 0.3), x(-0.02)); }, 0.055, '#b8642a');
      g.save();
      g.translate(x(0.5 + sd * 0.32), x(-0.04));
      g.rotate(sd * 0.75);
      g.beginPath();
      for (let k = 0; k <= 8; k++) g.lineTo(x(-0.04 + k * 0.01), x(k % 2 ? -0.06 : -0.03));
      g.lineTo(x(0.04), x(0.02));
      g.lineTo(x(-0.04), x(0.02));
      g.closePath();
      g.fillStyle = '#fff';
      g.fill();
      ink(g, S, 0.01);
      g.restore();
    }
    g.beginPath();
    g.ellipse(x(0.5), x(0.17), x(0.33), x(0.15), 0, 0, TAU);
    g.fillStyle = rg(g, S, 0.5, 0.15, 0.33, ['#f6c27a', '#c8742f', '#7a3a12']);
    g.fill();
    ink(g, S);
    shine(g, S, 0.4, 0.1, 0.1, 0.03, -0.25, 0.45);
    shine(g, S, 0.62, 0.08, 0.03, 0.012, -0.25, 0.35);
    // lechuga y tomatitos en el "plato"
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      g.ellipse(x(0.18 + k * 0.107), x(0.3), x(0.07), x(0.035), (k % 2 ? 0.3 : -0.3), 0, TAU);
      g.fillStyle = k % 2 ? '#5ccf6f' : '#2e9e46';
      g.fill();
      ink(g, S, 0.01);
    }
    for (const cx of [0.26, 0.74]) { circle(g, S, cx, 0.32, 0.03); g.fillStyle = rg(g, S, cx, 0.32, 0.03, ['#ffb3b3', '#e0102a']); g.fill(); ink(g, S, 0.008); }
    // humito
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = x(0.014);
    for (const cx of [0.38, 0.5, 0.62]) {
      g.beginPath();
      g.moveTo(x(cx), x(0.02));
      g.bezierCurveTo(x(cx - 0.04), x(-0.03), x(cx + 0.04), x(-0.05), x(cx), x(-0.1));
      g.stroke();
    }
    // babero
    g.beginPath();
    g.moveTo(x(0.22), x(0.88));
    g.quadraticCurveTo(x(0.5), x(0.98), x(0.78), x(0.88));
    g.lineTo(x(0.84), x(1.05));
    g.lineTo(x(0.16), x(1.05));
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    ink(g, S);
    g.fillStyle = '#e0102a';
    for (let k = 0; k < 5; k++) for (let j = 0; j < 2; j++) if ((k + j) % 2) g.fillRect(x(0.25 + k * 0.1), x(0.94 + j * 0.05), x(0.1), x(0.05));
  },

  resaca(g, S) {
    const x = (f) => f * S;
    // bolsa de hielo en la cabeza
    g.save();
    g.translate(x(0.55), x(0.16));
    g.rotate(0.18);
    g.beginPath();
    g.ellipse(0, 0, x(0.25), x(0.12), 0, 0, TAU);
    g.fillStyle = lg(g, S, 0, -0.12, 0, 0.12, ['#8fd3ff', '#3f8fd6', '#1d5a99']);
    g.fill();
    ink(g, S);
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = x(0.012);
    for (let k = -6; k <= 6; k++) { g.beginPath(); g.moveTo(x(k * 0.05), x(-0.15)); g.lineTo(x(k * 0.05 + 0.1), x(0.15)); g.stroke(); }
    g.restore();
    g.beginPath();
    g.roundRect(x(-0.06), x(-0.17), x(0.12), x(0.07), x(0.015));
    g.fillStyle = lg(g, S, -0.06, 0, 0.06, 0, ['#9aa3ad', '#eef2f5', '#7a838c']);
    g.fill();
    ink(g, S, 0.012);
    g.restore();
    // gafas de sol
    for (const cx of [0.36, 0.64]) {
      g.beginPath();
      g.roundRect(x(cx - 0.12), x(0.37), x(0.24), x(0.13), x(0.05));
      g.fillStyle = lg(g, S, 0, 0.37, 0, 0.5, ['#3a3a3a', '#050505']);
      g.fill();
      ink(g, S, 0.016);
      shine(g, S, cx - 0.05, 0.4, 0.04, 0.012, -0.2, 0.4);
    }
    g.beginPath();
    g.moveTo(x(0.48), x(0.41));
    g.lineTo(x(0.52), x(0.41));
    g.lineWidth = x(0.025);
    g.strokeStyle = '#050505';
    g.stroke();
    // estrellitas y pajaritos dando vueltas
    g.beginPath();
    g.ellipse(x(0.5), x(0.2), x(0.42), x(0.08), -0.1, 0, TAU);
    g.setLineDash([x(0.015), x(0.02)]);
    g.lineWidth = x(0.008);
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.stroke();
    g.setLineDash([]);
    for (const [cx, cy] of [[0.1, 0.25], [0.88, 0.13], [0.3, 0.27]]) {
      star(g, S, cx, cy, 0.04);
      g.fillStyle = '#ffd23f';
      g.fill();
      ink(g, S, 0.01);
    }
    // tirita en la mejilla
    g.save();
    g.translate(x(0.27), x(0.62));
    g.rotate(-0.6);
    g.beginPath();
    g.roundRect(x(-0.08), x(-0.025), x(0.16), x(0.05), x(0.025));
    g.fillStyle = '#f3c08f';
    g.fill();
    ink(g, S, 0.01);
    g.fillStyle = '#e3a36d';
    g.fillRect(x(-0.025), x(-0.025), x(0.05), x(0.05));
    g.restore();
    emoji(g, S, '💊', 0.8, 0.8, 0.11);
  },

  nochevieja(g, S) {
    const x = (f) => f * S;
    const r = rnd(2027);
    // confeti
    const conf = ['#ff4d5e', '#ffd23f', '#3fa7ff', '#3ddc84', '#c77dff', '#fff'];
    for (let k = 0; k < 26; k++) {
      const cx = r();
      const cy = r() < 0.5 ? r() * 0.3 : 0.75 + r() * 0.25;
      g.save();
      g.translate(x(cx), x(cy));
      g.rotate(r() * TAU);
      g.fillStyle = conf[k % conf.length];
      g.fillRect(x(-0.012), x(-0.006), x(0.024), x(0.012));
      g.restore();
    }
    // serpentinas
    tube(g, S, () => { g.beginPath(); g.moveTo(x(0.02), x(0.6)); g.bezierCurveTo(x(0.12), x(0.5), x(0.04), x(0.42), x(0.14), x(0.32)); }, 0.016, '#3ddc84');
    tube(g, S, () => { g.beginPath(); g.moveTo(x(0.98), x(0.62)); g.bezierCurveTo(x(0.88), x(0.54), x(0.97), x(0.44), x(0.86), x(0.34)); }, 0.016, '#ff4d5e');
    // gorrito de cono a rayas
    const cone = () => {
      g.beginPath();
      g.moveTo(x(0.34), x(0.22));
      g.lineTo(x(0.52), x(-0.08));
      g.lineTo(x(0.66), x(0.22));
      g.closePath();
    };
    g.save();
    cone();
    g.fillStyle = '#7b2cbf';
    g.fill();
    g.clip();
    g.fillStyle = '#ffd23f';
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.moveTo(0, x(-0.1 + k * 0.07));
      g.lineTo(S, x(-0.18 + k * 0.07));
      g.lineTo(S, x(-0.15 + k * 0.07));
      g.lineTo(0, x(-0.07 + k * 0.07));
      g.fill();
    }
    g.restore();
    cone();
    ink(g, S);
    fluff(g, S, [[0.52, -0.08]], 0.04, ['#fff', '#ffd23f', '#c79a00']);
    // gafas "2027" doradas
    g.font = `900 ${Math.round(x(0.2))}px Impact, "Arial Black", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = x(0.045);
    g.strokeStyle = INK;
    g.strokeText('2027', x(0.5), x(0.42));
    g.fillStyle = lg(g, S, 0, 0.34, 0, 0.5, ['#fff6b0', '#ffc61a', '#c98a00', '#ffe066']);
    g.fillText('2027', x(0.5), x(0.42));
    for (const cx of [0.375, 0.625]) { circle(g, S, cx, 0.425, 0.042); g.fillStyle = 'rgba(15,15,25,.82)'; g.fill(); }
    for (let k = 0; k < 8; k++) { star(g, S, 0.25 + r() * 0.5, 0.36 + r() * 0.12, 0.012, 4, 0.3); g.fillStyle = '#fff'; g.fill(); }
    emoji(g, S, '🥂', 0.79, 0.8, 0.13);
  },

  uvas(g, S) {
    const x = (f) => f * S;
    // hojas de parra arriba
    for (const [cx, rot] of [[0.4, -0.5], [0.6, 0.5]]) {
      g.save();
      g.translate(x(cx), x(0.03));
      g.rotate(rot);
      g.beginPath();
      g.moveTo(0, x(0.05));
      for (let k = 0; k <= 4; k++) {
        const a = Math.PI + (k / 4) * Math.PI;
        g.quadraticCurveTo(x(Math.cos(a - 0.4) * 0.11), x(Math.sin(a - 0.4) * 0.11), x(Math.cos(a) * 0.09), x(Math.sin(a) * 0.09));
      }
      g.closePath();
      g.fillStyle = lg(g, S, 0, -0.1, 0, 0.05, ['#6fd37f', '#238a3a']);
      g.fill();
      ink(g, S, 0.012);
      g.restore();
    }
    // corona de 12 uvas, alternando tonos
    for (let k = 0; k < 12; k++) {
      const a = Math.PI + (k / 11) * Math.PI;
      const cx = 0.5 + Math.cos(a) * 0.4;
      const cy = 0.42 + Math.sin(a) * 0.34;
      circle(g, S, cx, cy, 0.058);
      g.fillStyle = rg(g, S, cx, cy, 0.058, k % 2 ? ['#d6a2ff', '#7b2cbf', '#3c096c'] : ['#e9c4ff', '#9d4edd', '#5a189a']);
      g.fill();
      ink(g, S, 0.012);
      shine(g, S, cx - 0.018, cy - 0.02, 0.016, 0.01);
    }
    // el reloj de la Puerta del Sol abajo
    circle(g, S, 0.8, 0.8, 0.075);
    g.fillStyle = rg(g, S, 0.8, 0.8, 0.075, ['#ffffff', '#f2ead3']);
    g.fill();
    ink(g, S, 0.014);
    g.beginPath();
    g.moveTo(x(0.8), x(0.8));
    g.lineTo(x(0.8), x(0.745));
    g.moveTo(x(0.8), x(0.8));
    g.lineTo(x(0.81), x(0.745));
    ink(g, S, 0.012);
  },
};

// Dibuja el disfraz `id` en un cuadro de lado S. `fit` = { s, x, y, r }: tamaño, desplazamiento (en px de un
// cuadro de 240) y giro en grados, alrededor del centro; sirve para cuadrar el disfraz con cada cara.
export function drawSkin(g, id, S, fit) {
  const fn = DRAW[id];
  if (!fn) return;
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (fit && (fit.s !== 1 || fit.x || fit.y || fit.r)) {
    const f = S / 240;
    g.translate(S / 2 + (fit.x || 0) * f, S / 2 + (fit.y || 0) * f);
    if (fit.r) g.rotate((fit.r * Math.PI) / 180);
    g.scale(fit.s || 1, fit.s || 1);
    g.translate(-S / 2, -S / 2);
  }
  fn(g, S);
  g.restore();
}
