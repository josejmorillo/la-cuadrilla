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
    default:
  }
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
