// Jugadores simulados para probar sin gente: se unen como jugadores normales (bot: true) y la pantalla
// los maneja escuchando el estado. Responden preguntas al azar y, si les toca dibujar, garabatean y
// pulsan "Acertado" / "Pasar" (o dejan que se acabe el tiempo). Se mezclan con móviles reales.
const NAMES = ['Paco', 'Loli', 'Manolo', 'Charo', 'Toño', 'Puri', 'Fermín', 'Encarna', 'Rufino', 'Maripili'];
const INK = ['#1a1a1a', '#e63946', '#1d70d6', '#2a9d55'];
const rnd = (a, b) => a + Math.random() * (b - a);

export function initBots({ net, base, getPlayers, getSettings, fast = false }) {
  const timers = new Set();
  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const isBot = (id) => !!getPlayers()[id]?.bot;
  let lastKey = '';

  net.onValue(`${base}/state`, (s) => {
    if (!s) return;
    const key = `${s.phase}|${s.i ?? ''}|${s.turnId ?? ''}`;
    if (key === lastKey) return;
    lastKey = key;
    timers.forEach(clearTimeout); // cambio de fase: se cancela lo pendiente
    timers.clear();
    if (s.phase === 'answer') answer(s);
    if (s.phase === 'draw' && isBot(s.drawer)) draw(s);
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
    const roll = Math.random();
    // en tests (?fast) nunca agotan el tiempo, para que la partida sea corta
    const r = roll < 0.65 ? 'ok' : roll < 0.8 || fast ? 'pass' : 'timeout';
    const end = r === 'timeout' ? limit : rnd(fast ? 0.08 : 0.25, fast ? 0.2 : 0.8) * limit;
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
    if (r !== 'timeout') later(end, () => net.set(`${base}/drawCtl/${s.turnId}`, { r }));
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
