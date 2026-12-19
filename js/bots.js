// Jugadores simulados para probar sin gente: se unen como jugadores normales (bot: true) y la pantalla
// los maneja escuchando el estado. Responden preguntas al azar; si les toca dibujar, garabatean (y alguno
// se rinde); si dibuja un compañero, "escriben" la frase: palabras sueltas, algún fallo y a veces nada.
// Se mezclan con móviles reales.
const NAMES = ['Paco', 'Loli', 'Manolo', 'Charo', 'Toño', 'Puri', 'Fermín', 'Encarna', 'Rufino', 'Maripili',
  'Paquito', 'Conchi', 'Juanma', 'Reme', 'Tito', 'Nati', 'Lolo', 'Pepa', 'Chema', 'Merche', 'Quique', 'Tere', 'Rafi', 'Moncho'];
import { WORDS_PER_PHRASE } from './draw-words.js';

const INK = ['#1a1a1a', '#e63946', '#1d70d6', '#2a9d55'];
const rnd = (a, b) => a + Math.random() * (b - a);

export function initBots({ net, base, getPlayers, getSettings, fast = false }) {
  const timers = new Set();
  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const isBot = (id) => !!getPlayers()[id]?.bot;
  let lastKey = '';
  let cur = null; // último estado (para saber qué palabras ya ha sacado el equipo)

  net.onValue(`${base}/state`, (s) => {
    cur = s;
    if (!s) return;
    const key = `${s.phase}|${s.i ?? ''}|${s.turnId ?? ''}`;
    if (key === lastKey) return;
    lastKey = key;
    timers.forEach(clearTimeout); // cambio de fase: se cancela lo pendiente
    timers.clear();
    if (s.phase === 'answer') answer(s);
    if (s.phase === 'draw' && isBot(s.drawer)) draw(s);
    if (s.phase === 'draw') guess(s);
    if (s.phase === 'mime') guess(s); // MÍMICA: adivinan igual que en el dibujo
    if (s.phase === 'mime' && isBot(s.drawer) && !fast && Math.random() < 0.1) later(rnd(0.3, 0.7) * (s.limitMs || 60000), () => net.set(`${base}/drawCtl/${s.turnId}`, { r: 'pass' })); // MÍMICA: alguno se rinde
    if (s.phase === 'bells-play') bells(s); // CAMPANAS
  });

  function answer(s) {
    const excluded = Object.values(s.excluded || {});
    const limit = s.limitMs || 10000;
    for (const [id, p] of Object.entries(getPlayers())) {
      if (!p?.bot || excluded.includes(id) || Math.random() < 0.1) continue; // alguno se queda dormido
      const ms = Math.round(rnd(0.15, 0.9) * limit);
      later(ms, () => net.set(`${base}/answers/${s.i}/${id}`, { c: Math.floor(Math.random() * 4), ms }));
    }
  }

  function draw(s) {
    const limit = s.limitMs || 60000;
    const path = `${base}/draw/${s.turnId}/s`;
    let n = 0;
    const doodle = () => {
      const cx = rnd(200, 800); const cy = rnd(200, 800); const rad = rnd(40, 220);
      const p = [];
      if (Math.random() < 0.5) {
        for (let a = 0; a <= 6.4; a += 0.4) p.push(Math.round(cx + rad * Math.cos(a)), Math.round(cy + rad * Math.sin(a) * rnd(0.6, 1)));
      } else {
        let x = cx; let y = cy;
        for (let k = 0; k < 12; k++) { p.push(Math.round(x), Math.round(y)); x = Math.min(990, Math.max(10, x + rnd(-90, 90))); y = Math.min(990, Math.max(10, y + rnd(-90, 90))); }
      }
      net.set(`${path}/k${String(n++).padStart(4, '0')}`, { c: INK[n % INK.length], w: n % 4 ? 8 : 22, p });
      if (n < 25) later(fast ? 250 : 900, doodle);
    };
    later(300, doodle);
    // alguno se rinde (en tests no, para que la partida sea previsible)
    if (!fast && Math.random() < 0.1) later(rnd(0.3, 0.7) * limit, () => net.set(`${base}/drawCtl/${s.turnId}`, { r: 'pass' }));
  }

  // Compañeros bot del dibujante: van sacando palabras que el equipo aún no tiene, fallan alguna vez
  // (con texto ridículo) y no siempre aportan. Las palabras son del equipo: si otro se adelanta, no cuenta.
  const SILLY = ['pato', 'nose', 'una cosa', 'mi suegra', 'kebab', 'ni idea', 'asdf'];
  function guess(s) {
    const limit = s.limitMs || 60000;
    for (const id of Object.values(s.guessers || {})) {
      if (!isBot(id)) continue;
      const tries = fast ? WORDS_PER_PHRASE : Math.floor(rnd(1, WORDS_PER_PHRASE + 1));
      const end = rnd(fast ? 0.1 : 0.2, fast ? 0.45 : 0.9) * limit;
      const events = [];
      for (let w = 1; w <= tries; w++) events.push({ at: (end * w) / tries + rnd(0, 400), word: true });
      const nFails = Math.random() < 0.4 ? Math.ceil(rnd(0, fast ? 1 : 3)) : 0;
      for (let f = 0; f < nFails; f++) events.push({ at: rnd(0.05, 1) * end, word: false });
      events.sort((a, b) => a.at - b.at);
      const st = { found: {}, fails: 0, lastFail: '' };
      for (const ev of events) {
        later(ev.at, () => {
          if (ev.word) {
            const taken = { ...(cur?.turnId === s.turnId ? cur.words || {} : {}), ...st.found };
            const j = [...Array(WORDS_PER_PHRASE).keys()].find((x) => taken[x] == null);
            if (j == null) return;
            st.found[j] = Math.round(ev.at);
          } else {
            st.fails++;
            st.lastFail = SILLY[Math.floor(Math.random() * SILLY.length)];
          }
          net.set(`${base}/guess/${s.turnId}/${id}`, { found: { ...st.found }, fails: st.fails, lastFail: st.lastFail });
        });
      }
    }
  }

  // CAMPANAS: cada bot vivo repite el patrón; cuanto más largo, más fallan (alguno se queda sin tiempo)
  const BELL_OK = [0.92, 0.85, 0.72, 0.58, 0.45];
  function bells(s) {
    const seq = Object.values(s.pat || {});
    const limit = s.limitMs || 8000;
    for (const id of Object.keys(s.alive || {})) {
      if (!isBot(id)) continue;
      const ok = Math.random() < (BELL_OK[s.hito] ?? 0.4);
      const ms = Math.round(Math.min(limit * 0.95, seq.length * rnd(fast ? 150 : 380, fast ? 300 : 750) + rnd(200, 900)));
      let taps = [...seq];
      if (!ok) {
        if (Math.random() < 0.15) continue; // se queda dormido: sin respuesta
        const k = Math.floor(Math.random() * seq.length);
        taps = [...seq.slice(0, k), (seq[k] + 1 + Math.floor(Math.random() * 3)) % 4];
      }
      later(ms, () => net.set(`${base}/bells/${s.key}/${id}`, { taps, ms }));
    }
  }

  return {
    // Rellena cada equipo con bots hasta tener `size` miembros (cuentan también los jugadores reales).
    async fill(size) {
      const players = getPlayers();
      const used = new Set(Object.values(players).map((p) => p?.name));
      const free = NAMES.filter((x) => !used.has(x));
      const writes = [];
      for (let ti = 0; ti < getSettings().teams; ti++) {
        const have = Object.values(players).filter((p) => p?.team === ti).length;
        for (let k = have; k < size; k++) {
          const name = free.shift() || `Bot ${ti + 1}.${k + 1}`;
          const id = `bot${Math.random().toString(36).slice(2, 8)}`;
          writes.push(net.set(`${base}/players/${id}`, { name, team: ti, bot: true, joinedAt: Date.now() + writes.length }));
        }
      }
      await Promise.all(writes);
    },
    async clear() {
      await Promise.all(Object.entries(getPlayers()).filter(([, p]) => p?.bot).map(([id]) => net.remove(`${base}/players/${id}`)));
    },
  };
}
