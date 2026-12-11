// Disfraces para las fotos de los jugadores: se dibujan con canvas encima de la foto (cuadrada, cara centrada).
// Sin imágenes externas: todo son formas y algún emoji. Coordenadas en fracciones del lado S.
export const SKINS = [
  { id: 'none', name: 'Tal cual', icon: '🙂' },
  { id: 'santa', name: 'Papá Noel', icon: '🎅' },
  { id: 'reno', name: 'Reno', icon: '🦌' },
  { id: 'elfo', name: 'Elfo', icon: '🧝' },
  { id: 'bigote', name: 'De incógnito', icon: '🥸' },
  { id: 'rey', name: 'Rey Mago', icon: '👑' },
  { id: 'arbol', name: 'Arbolito', icon: '🎄' },
  { id: 'angel', name: 'Angelito', icon: '😇' },
  { id: 'muneco', name: 'Muñeco de nieve', icon: '⛄' },
  { id: 'pastor', name: 'Pastorcillo', icon: '🐑' },
  { id: 'lana', name: 'Gorro de lana', icon: '🧣' },
  { id: 'diablo', name: 'Diablillo', icon: '😈' },
  { id: 'payaso', name: 'Payaso', icon: '🤡' },
  { id: 'nochevieja', name: 'Nochevieja', icon: '🥳' },
  { id: 'uvas', name: 'Las uvas', icon: '🍇' },
];

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

export function drawSkin(g, id, S) {
  const x = (f) => f * S;
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  switch (id) {
    case 'santa': {
      // gorro rojo caído hacia la derecha, borde blanco y pompón
      g.fillStyle = '#d7263d';
      g.beginPath();
      g.moveTo(x(0.14), x(0.27));
      g.quadraticCurveTo(x(0.42), x(-0.08), x(0.8), x(0.04));
      g.quadraticCurveTo(x(0.9), x(0.14), x(0.86), x(0.27));
      g.closePath();
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.roundRect(x(0.1), x(0.21), x(0.8), x(0.1), x(0.05));
      g.fill();
      g.beginPath();
      g.arc(x(0.86), x(0.08), x(0.07), 0, Math.PI * 2);
      g.fill();
      // barba y bigote
      g.beginPath();
      g.moveTo(x(0.16), x(0.6));
      g.quadraticCurveTo(x(0.2), x(1.08), x(0.5), x(1.02));
      g.quadraticCurveTo(x(0.8), x(1.08), x(0.84), x(0.6));
      g.quadraticCurveTo(x(0.5), x(0.8), x(0.16), x(0.6));
      g.fill();
      mustache(g, S, 0.62, '#fff', 1.1);
      break;
    }
    case 'reno': {
      g.strokeStyle = '#7a4a1e';
      g.lineWidth = x(0.045);
      for (const sd of [-1, 1]) {
        const bx = 0.5 + sd * 0.2;
        g.beginPath();
        g.moveTo(x(bx), x(0.22));
        g.quadraticCurveTo(x(bx + sd * 0.08), x(0.06), x(bx + sd * 0.2), x(0.02));
        g.moveTo(x(bx + sd * 0.05), x(0.13));
        g.lineTo(x(bx + sd * 0.0), x(0.02));
        g.moveTo(x(bx + sd * 0.12), x(0.07));
        g.lineTo(x(bx + sd * 0.24), x(0.12));
        g.stroke();
      }
      // orejas
      g.fillStyle = '#9c6b3c';
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.ellipse(x(0.5 + sd * 0.36), x(0.3), x(0.09), x(0.045), sd * 0.5, 0, Math.PI * 2);
        g.fill();
      }
      // nariz roja con brillo
      const nose = g.createRadialGradient(x(0.48), x(0.53), x(0.01), x(0.5), x(0.56), x(0.08));
      nose.addColorStop(0, '#ff8a8a');
      nose.addColorStop(1, '#c1121f');
      g.fillStyle = nose;
      g.beginPath();
      g.arc(x(0.5), x(0.56), x(0.075), 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'elfo': {
      g.fillStyle = '#1f9d55';
      g.beginPath();
      g.moveTo(x(0.16), x(0.27));
      g.quadraticCurveTo(x(0.4), x(0.05), x(0.5), x(-0.04));
      g.quadraticCurveTo(x(0.62), x(0.05), x(0.84), x(0.27));
      g.closePath();
      g.fill();
      g.fillStyle = '#d7263d';
      g.beginPath();
      g.roundRect(x(0.12), x(0.21), x(0.76), x(0.08), x(0.03));
      g.fill();
      g.fillStyle = '#ffd23f';
      g.beginPath();
      g.arc(x(0.5), x(-0.01), x(0.05), 0, Math.PI * 2);
      g.fill();
      // orejas puntiagudas
      g.fillStyle = '#f1c27d';
      g.strokeStyle = '#c48a4a';
      g.lineWidth = x(0.012);
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(x(0.5 + sd * 0.33), x(0.38));
        g.lineTo(x(0.5 + sd * 0.49), x(0.27));
        g.lineTo(x(0.5 + sd * 0.34), x(0.52));
        g.closePath();
        g.fill();
        g.stroke();
      }
      break;
    }
    case 'bigote': {
      g.strokeStyle = '#111';
      g.lineWidth = x(0.03);
      g.fillStyle = 'rgba(40,40,40,.25)';
      for (const cx of [0.36, 0.64]) {
        g.beginPath();
        g.arc(x(cx), x(0.42), x(0.1), 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.beginPath();
      g.moveTo(x(0.46), x(0.41));
      g.quadraticCurveTo(x(0.5), x(0.37), x(0.54), x(0.41));
      g.stroke();
      // nariz postiza
      g.fillStyle = '#f4a582';
      g.beginPath();
      g.ellipse(x(0.5), x(0.53), x(0.055), x(0.075), 0, 0, Math.PI * 2);
      g.fill();
      mustache(g, S, 0.62, '#2b1a10', 1.25);
      break;
    }
    case 'rey': {
      g.font = `${Math.round(x(0.42))}px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('👑', x(0.5), x(0.12));
      // capa de armiño por abajo
      g.fillStyle = '#7b2cbf';
      g.beginPath();
      g.moveTo(0, x(1));
      g.quadraticCurveTo(x(0.5), x(0.78), x(1), x(1));
      g.fill();
      g.fillStyle = '#fff';
      for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(x(0.08 + k * 0.14), x(0.95 - 0.05 * Math.sin((k / 6) * Math.PI)), x(0.025), 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'arbol': {
      // marco de espumillón con bolas
      g.strokeStyle = '#1f9d55';
      g.lineWidth = x(0.07);
      g.setLineDash([x(0.02), x(0.015)]);
      g.beginPath();
      g.arc(x(0.5), x(0.5), x(0.46), 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      const balls = ['#d7263d', '#ffd23f', '#3fa7ff', '#ff4d5e', '#ffd23f', '#d7263d', '#3fa7ff', '#ff9f1c'];
      balls.forEach((c, k) => {
        const a = (k / balls.length) * Math.PI * 2 + 0.3;
        g.fillStyle = c;
        g.beginPath();
        g.arc(x(0.5 + Math.cos(a) * 0.46), x(0.5 + Math.sin(a) * 0.46), x(0.045), 0, Math.PI * 2);
        g.fill();
      });
      g.font = `${Math.round(x(0.22))}px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('⭐', x(0.5), x(0.06));
      break;
    }
    case 'angel': {
      // aureola dorada y alas por los lados
      g.strokeStyle = '#ffd23f';
      g.lineWidth = x(0.04);
      g.shadowColor = '#fff3b0';
      g.shadowBlur = x(0.05);
      g.beginPath();
      g.ellipse(x(0.5), x(0.08), x(0.26), x(0.06), 0, 0, Math.PI * 2);
      g.stroke();
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.strokeStyle = '#cfd8e3';
      g.lineWidth = x(0.01);
      for (const sd of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.ellipse(x(0.5 + sd * (0.42 + k * 0.02)), x(0.55 + k * 0.1), x(0.09), x(0.16 - k * 0.03), sd * (0.5 + k * 0.25), 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
      }
      break;
    }
    case 'muneco': {
      // sombrero de copa, nariz de zanahoria y bufanda
      g.fillStyle = '#1b1b1b';
      g.fillRect(x(0.3), x(-0.02), x(0.4), x(0.24));
      g.fillRect(x(0.18), x(0.2), x(0.64), x(0.06));
      g.fillStyle = '#d7263d';
      g.fillRect(x(0.3), x(0.15), x(0.4), x(0.05));
      g.fillStyle = '#ff8c1a';
      g.beginPath();
      g.moveTo(x(0.5), x(0.5));
      g.lineTo(x(0.72), x(0.56));
      g.lineTo(x(0.5), x(0.58));
      g.closePath();
      g.fill();
      scarf(g, S, '#3fa7ff', '#fff');
      break;
    }
    case 'pastor': {
      // pañuelo de cuadros en la cabeza, anudado
      g.fillStyle = '#b5651d';
      g.beginPath();
      g.moveTo(x(0.08), x(0.36));
      g.quadraticCurveTo(x(0.5), x(-0.1), x(0.92), x(0.36));
      g.quadraticCurveTo(x(0.5), x(0.2), x(0.08), x(0.36));
      g.fill();
      g.strokeStyle = 'rgba(255,240,200,.6)';
      g.lineWidth = x(0.012);
      for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(x(0.15 + k * 0.13), x(0.05)); g.lineTo(x(0.12 + k * 0.13), x(0.34)); g.stroke(); }
      g.fillStyle = '#8a4a12';
      g.beginPath();
      g.ellipse(x(0.1), x(0.4), x(0.05), x(0.08), 0.6, 0, Math.PI * 2);
      g.fill();
      g.font = `${Math.round(x(0.2))}px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('🐑', x(0.84), x(0.86));
      break;
    }
    case 'lana': {
      // gorro de lana con pompón y bufanda de rayas
      g.fillStyle = '#d7263d';
      g.beginPath();
      g.moveTo(x(0.14), x(0.3));
      g.quadraticCurveTo(x(0.5), x(-0.12), x(0.86), x(0.3));
      g.closePath();
      g.fill();
      g.fillStyle = '#fff';
      for (let k = 0; k < 3; k++) g.fillRect(x(0.2 + k * 0.2), x(0.08), x(0.08), x(0.2));
      g.fillStyle = '#f2f2f2';
      g.beginPath();
      g.roundRect(x(0.1), x(0.25), x(0.8), x(0.09), x(0.04));
      g.fill();
      g.beginPath();
      g.arc(x(0.5), x(0.03), x(0.07), 0, Math.PI * 2);
      g.fill();
      scarf(g, S, '#1f9d55', '#ffd23f');
      break;
    }
    case 'diablo': {
      g.fillStyle = '#d7263d';
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(x(0.5 + sd * 0.14), x(0.2));
        g.quadraticCurveTo(x(0.5 + sd * 0.3), x(0.12), x(0.5 + sd * 0.3), x(-0.02));
        g.quadraticCurveTo(x(0.5 + sd * 0.36), x(0.18), x(0.5 + sd * 0.25), x(0.26));
        g.closePath();
        g.fill();
      }
      // perilla
      g.fillStyle = '#2b1a10';
      g.beginPath();
      g.moveTo(x(0.44), x(0.76));
      g.lineTo(x(0.5), x(0.92));
      g.lineTo(x(0.56), x(0.76));
      g.closePath();
      g.fill();
      break;
    }
    case 'payaso': {
      // pelo de colores a los lados y nariz roja
      const cols = ['#ff4d5e', '#ffd23f', '#3fa7ff', '#3ddc84'];
      for (const sd of [-1, 1]) {
        for (let k = 0; k < 7; k++) {
          g.fillStyle = cols[k % cols.length];
          g.beginPath();
          g.arc(x(0.5 + sd * (0.34 + (k % 2) * 0.08)), x(0.12 + k * 0.07), x(0.08), 0, Math.PI * 2);
          g.fill();
        }
      }
      g.fillStyle = '#e01e37';
      g.beginPath();
      g.arc(x(0.5), x(0.55), x(0.07), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.beginPath();
      g.arc(x(0.48), x(0.53), x(0.02), 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'nochevieja': {
      // gafas de fiesta "2027" y gorrito
      const y = 0.42;
      g.fillStyle = '#ffd23f';
      g.strokeStyle = '#111';
      g.lineWidth = x(0.015);
      g.font = `900 ${Math.round(x(0.17))}px Impact, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = x(0.03);
      g.strokeText('2027', x(0.5), x(y));
      g.fillText('2027', x(0.5), x(y));
      g.fillStyle = 'rgba(20,20,20,.75)';
      for (const cx of [0.37, 0.63]) { g.beginPath(); g.arc(x(cx), x(y), x(0.045), 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#7b2cbf';
      g.beginPath();
      g.moveTo(x(0.36), x(0.2));
      g.lineTo(x(0.48), x(-0.06));
      g.lineTo(x(0.6), x(0.2));
      g.closePath();
      g.fill();
      g.fillStyle = '#ffd23f';
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x(0.43 + k * 0.05), x(0.15 - k * 0.07), x(0.018), 0, Math.PI * 2); g.fill(); }
      g.font = `${Math.round(x(0.14))}px ${EMOJI_FONT}`;
      g.fillText('🎉', x(0.14), x(0.86));
      g.fillText('🥂', x(0.86), x(0.86));
      break;
    }
    case 'uvas': {
      // corona de uvas de Nochevieja (12)
      for (let k = 0; k < 12; k++) {
        const a = Math.PI + (k / 11) * Math.PI;
        const r = 0.4;
        g.fillStyle = k % 2 ? '#6a2c91' : '#8e44ad';
        g.beginPath();
        g.arc(x(0.5 + Math.cos(a) * r), x(0.42 + Math.sin(a) * r * 0.85), x(0.055), 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.35)';
        g.beginPath();
        g.arc(x(0.5 + Math.cos(a) * r - 0.015), x(0.42 + Math.sin(a) * r * 0.85 - 0.015), x(0.015), 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#2d8a3e';
      g.beginPath();
      g.ellipse(x(0.5), x(0.04), x(0.08), x(0.035), 0, 0, Math.PI * 2);
      g.fill();
      break;
    }
    default:
  }
  g.restore();
}

// bufanda de rayas por debajo de la cara
function scarf(g, S, c1, c2) {
  const x = (f) => f * S;
  g.save();
  g.beginPath();
  g.moveTo(x(0.12), x(0.82));
  g.quadraticCurveTo(x(0.5), x(0.98), x(0.88), x(0.82));
  g.lineTo(x(0.9), x(1));
  g.lineTo(x(0.1), x(1));
  g.closePath();
  g.clip();
  for (let k = 0; k < 12; k++) { g.fillStyle = k % 2 ? c2 : c1; g.fillRect(x(k * 0.09), x(0.75), x(0.09), x(0.3)); }
  g.restore();
}

function mustache(g, S, y, color, k = 1) {
  const x = (f) => f * S;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x(0.5), x(y));
  g.bezierCurveTo(x(0.5 - 0.08 * k), x(y - 0.06), x(0.5 - 0.2 * k), x(y - 0.02), x(0.5 - 0.22 * k), x(y + 0.05));
  g.bezierCurveTo(x(0.5 - 0.16 * k), x(y + 0.03), x(0.5 - 0.08 * k), x(y + 0.05), x(0.5), x(y + 0.02));
  g.bezierCurveTo(x(0.5 + 0.08 * k), x(y + 0.05), x(0.5 + 0.16 * k), x(y + 0.03), x(0.5 + 0.22 * k), x(y + 0.05));
  g.bezierCurveTo(x(0.5 + 0.2 * k), x(y - 0.02), x(0.5 + 0.08 * k), x(y - 0.06), x(0.5), x(y));
  g.fill();
}
