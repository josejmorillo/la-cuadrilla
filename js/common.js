export const TEAMS = [
  { name: 'Los Turrones', color: '#ff4d5e', emoji: '🍫' },
  { name: 'Los Polvorones', color: '#3fa7ff', emoji: '🍪' },
  { name: 'Los Mazapanes', color: '#3ddc84', emoji: '⭐' },
];

export const OPTIONS = [
  { shape: '▲', color: '#ff5964' },
  { shape: '◆', color: '#35a7ff' },
  { shape: '●', color: '#ffd23f' },
  { shape: '■', color: '#4ee38a' },
];

// Acierto: entre 500 (al límite) y 1000 (instantáneo). Fallo o sin respuesta: 0.
export const scoreFor = (ms, limitMs) => Math.round(500 + 500 * Math.max(0, 1 - ms / limitMs));

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function roomCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join('');
}

// Para la voz: segundos redondos (las milésimas las lee mal y no aportan nada).
export function sayMs(ms) {
  const s = Math.round((Number(ms) || 0) / 1000);
  return s < 1 ? 'menos de un segundo' : s === 1 ? 'un segundo' : `${s} segundos`;
}

export const fmtMs = (ms) => (ms / 1000).toFixed(3).replace('.', ',') + ' s';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
