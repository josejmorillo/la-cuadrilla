// Ronda de música: "La Orquesta". Los equipos tocan por turnos un villancico; cada miembro tiene un
// instrumento en su móvil y debe tocar en su momento. La pantalla pone la música (una sola fuente de
// sonido) y pinta los carriles de todos. Los móviles mandan sus toques con hora común (ver music-core.js).
// Al final: repetición "así habéis sonado" con sus toques reales, puntuación y premios irónicos.
import { TEAMS, esc } from './common.js';
import { songFor, buildChart, assignParts, instById, createClock, beatAt, beatMs, songEndMs, judge, teamPoints, verdict } from './music-core.js';
import { createMusicAudio } from './music-audio.js';
import { musicAwards, musicTeamJoke, replayJoke } from './jokes-music.js';

let audio = null;
const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;

export async function roundMusic(ctx) {
  const { net, base, publish, $, show, wait, sleep, speak, sfx, intro, activePlayers, addScore, isRunning } = ctx;
  const gsap = window.gsap;
  const fast = ctx.FAST < 1;
  const song = songFor(fast);
  const clock = createClock(net);
  audio ??= createMusicAudio();
  audio.resume();

  try {
    for (let ti = 0; ti < ctx.settings.teams && isRunning(); ti++) {
      const members = activePlayers().filter(([, p]) => p.team === ti).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
      if (!members.length) continue;
      const team = TEAMS[ti];
      publish({ phase: 'music-team', team: ti });
      await intro('TURNO DE', team.name.toUpperCase(), { color: team.color });
      if (!isRunning()) return;

      const ids = members.map(([id]) => id);
      const parts = assignParts(ids);
      const names = Object.fromEntries(members.map(([id, p]) => [id, p.name]));
      const turnId = `m${Date.now().toString(36)}${ti}`;
      const common = { team: ti, turnId, parts, names, title: song.title, fast };
      const rows = members.map(([id, p]) => ({ id, name: p.name, inst: parts[id], chart: buildChart(song, parts[id]) }));

      // 1) presentación de la orquesta
      publish({ phase: 'music-ready', ...common });
      show('music');
      ctx.renderMiniScores('#musicScores');
      $('#musicTeam').innerHTML = `<span class="chip" style="--c:${team.color}">${team.emoji} ${esc(team.name)}</span> <span class="turn-n">🎵 ${esc(song.title)}</span>`;
      $('#musicLyric').textContent = '';
      $('#musicJoke').innerHTML = '';
      $('#musicInfo').innerHTML = '📱 Mirad el móvil: ahí está vuestro instrumento.<br>1️⃣ Calentamiento: <b>¡todos en cada golpe!</b> &nbsp; 2️⃣ Cada uno lo suyo &nbsp; 🌟 = <b>¡TODOS!</b>';
      $('#musicInfo').classList.add('on');
      const lanes = createLanes($('#musicLanes'), rows, team.color, song);
      lanes.draw(-beatAt(song, 0), {});
      gsap.from('#musicInfo', { y: 40, opacity: 0, duration: 0.5 });
      speak(`¡La orquesta de ${team.name}! Mirad el móvil: cada uno tiene su instrumento. Primero calentamos: todos a la vez, en cada golpe.`);
      await wait(fast ? 25000 : 9000); // wait() ya se acelera con ?fast
      if (!isRunning()) return;

      // 2) actuación en directo
      $('#musicInfo').classList.remove('on');
      const startAt = Math.round(clock.now() + (fast ? 1200 : 2500));
      publish({ phase: 'music-play', ...common, startAt });
      const play = audio.playSong(song, startAt - clock.now());
      const taps = Object.fromEntries(ids.map((id) => [id, []]));
      const unsub = net.onValue(`${base}/music/${turnId}`, (v) => {
        for (const id of ids) {
          const list = Object.values(v?.[id] || {}).map(Number).sort((a, b) => a - b);
          if (list.length > taps[id].length) lanes.flash(id);
          taps[id] = list;
        }
      });
      const stopBots = scheduleBots(ctx, clock, song, rows, startAt, turnId);
      const lyric = lyricUpdater($('#musicLyric'), song);
      const endT = songEndMs(song) + 700;
      ctx.setSkip(null); // Espacio no corta la actuación (N sí: siguiente ronda)
      await loop(() => {
        const t = clock.now() - startAt;
        lanes.draw(t, taps);
        lyric(t);
        return t > endT || !isRunning();
      });
      await sleep(1200); // últimos toques en camino por la red
      unsub();
      stopBots();
      play.stop();
      if (!isRunning()) return;

      // 3) estadísticas
      const stats = rows.map((r) => ({ pid: r.id, name: r.name, inst: r.inst, ...judge(r.chart, taps[r.id]) }));
      const fixed = Object.fromEntries(rows.map((r, k) => [r.id, taps[r.id].map((t) => t - stats[k].calib)]));

      // 4) repetición: "así habéis sonado"
      const rj = replayJoke();
      publish({ phase: 'music-replay', ...common, joke: rj });
      $('#musicLyric').textContent = '🔁 ASÍ HABÉIS SONADO';
      $('#musicJoke').innerHTML = '';
      ctx.showJoke('#musicJoke', [rj]);
      await sleep(3000);
      $('#musicJoke').innerHTML = '';
      const byInst = {};
      rows.forEach((r) => { (byInst[r.inst] ||= []).push(...fixed[r.id]); });
      const from = song.replayFrom;
      const lead = 600;
      const rStart = clock.now() + lead;
      const replay = audio.playSong(song, lead, { fromBeat: from, melody: 0.75, taps: byInst });
      const flashed = Object.fromEntries(rows.map((r) => [r.id, 0]));
      await loop(() => {
        const t = clock.now() - rStart + beatAt(song, from);
        for (const r of rows) {
          const n = fixed[r.id].filter((x) => x <= t).length;
          if (n > flashed[r.id]) { flashed[r.id] = n; lanes.flash(r.id); }
        }
        lanes.draw(t, fixed, { replay: true });
        return t > songEndMs(song) + 600 || !isRunning();
      });
      replay.stop();
      if (!isRunning()) return;

      // 5) veredicto
      const { pts, avg, tuttiOk } = teamPoints(stats, song);
      addScore(ti, pts);
      const awards = musicAwards(stats);
      const joke = musicTeamJoke(team.name, avg);
      const pub = stats.map(({ pid, name, inst, acc, perfect, good, ok, miss, extras, taps: n, notes }) => ({ pid, name, inst, acc, perfect, good, ok, miss, extras, taps: n, notes }));
      publish({ phase: 'music-summary', team: ti, total: pts, avg: Math.round(avg * 100), tuttiOk, tuttiN: song.tutti.length, stats: pub, awards, joke });
      showSummary(ctx, team, stats, awards, pts, tuttiOk, song.tutti.length);
      sfx.drumroll(1.4);
      await sleep(2000);
      document.querySelectorAll('#msCards .mcard').forEach((card) => {
        const a = awards.find((x) => x.pid === card.dataset.pid);
        if (!a) return;
        card.classList.add(a.icon === '🎖️' ? 'gold' : 'shame');
        card.insertAdjacentHTML('beforeend', `<div class="m-award">${a.icon} ${esc(a.title)}</div>`);
        gsap.fromTo(card.querySelector('.m-award'), { scale: 4, rotation: -25, opacity: 0 }, { scale: 1, rotation: -6, opacity: 1, duration: 0.5, ease: 'back.out(1.8)' });
      });
      if (avg >= 0.6) { sfx.correct(); window.confetti?.({ particleCount: 90, spread: 80, origin: { y: 0.6 } }); } else sfx.wrong();
      await sleep(800);
      ctx.showJoke('#msJoke', [...awards.map((a) => a.line), joke]);
      await wait(9000 + 3500 * awards.length);
    }
  } finally {
    clock.stop();
  }
}

// Bucle de animación hasta que cond() devuelva true. setTimeout de respaldo si rAF se congela (pestaña oculta).
function loop(step) {
  return new Promise((res) => {
    let done = false;
    const tick = () => { if (done) return; if (step()) { done = true; clearInterval(iv); res(); } else requestAnimationFrame(tick); };
    const iv = setInterval(() => { if (!done && document.hidden) tick(); }, 100);
    tick();
  });
}

function lyricUpdater(el, song) {
  let last = '';
  return (t) => {
    const b = t / beatMs(song) - song.warm - song.countIn;
    let txt;
    if (b < -song.warm) txt = `¡Preparados! ${Math.ceil(-song.warm - b)}…`;
    else if (b < 0) txt = `🔥 CALENTAMIENTO · ¡TODOS EN CADA GOLPE! ${Math.floor(b + song.warm) + 1}/${song.warm}`;
    else if (b >= song.end) txt = '🎉 ¡FIN!';
    else txt = (song.lyrics.find(([a, z]) => b >= a - 0.5 && b < z - 0.5) || [, , ''])[2];
    if (txt !== last) {
      last = txt;
      el.textContent = txt;
      window.gsap.fromTo(el, { scale: 1.12 }, { scale: 1, duration: 0.25 });
    }
  };
}

// Carriles en la pantalla: una fila por músico, notas que viajan de derecha a izquierda hasta la línea dorada.
function createLanes(canvas, rows, color, song) {
  const AHEAD = 2600;
  const BEHIND = 700;
  const flashes = {};
  const icons = rows.map((r) => instById(r.inst));
  const fit = () => {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(r.width * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
    return dpr;
  };
  function star(g, x, y, R) {
    g.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5; const rr = k % 2 ? R * 0.45 : R; g.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
    g.closePath();
  }
  return {
    flash(id) { flashes[id] = performance.now(); },
    draw(t, taps, { replay = false } = {}) {
      const dpr = fit();
      const g = canvas.getContext('2d');
      const W = canvas.width; const H = canvas.height;
      g.clearRect(0, 0, W, H);
      const labelW = Math.min(W * 0.24, 330 * dpr);
      const hx = labelW + (W - labelW) * 0.1;
      const px = (W - hx) / AHEAD;
      const rh = Math.min(H / rows.length, 140 * dpr);
      const top = (H - rh * rows.length) / 2;
      const X = (ms) => hx + (ms - t) * px;
      // compases y pulsos
      const bms = beatMs(song);
      const first = Math.floor((t - BEHIND) / bms); const lastB = Math.ceil((t + AHEAD) / bms);
      for (let k = first; k <= lastB; k++) {
        const x = X(k * bms);
        if (x < labelW) continue;
        const sb = k - song.warm - song.countIn;
        g.fillStyle = sb % 4 === 0 ? 'rgba(255,244,220,.22)' : 'rgba(255,244,220,.07)';
        g.fillRect(x - dpr, top, 2 * dpr, rh * rows.length);
      }
      rows.forEach((r, k) => {
        const y = top + k * rh; const cy = y + rh / 2;
        g.fillStyle = k % 2 ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.36)';
        g.fillRect(0, y + 2 * dpr, W, rh - 4 * dpr);
        const fl = Math.max(0, 1 - (performance.now() - (flashes[r.id] || 0)) / 220);
        if (fl > 0) { g.fillStyle = `rgba(255,201,60,${0.35 * fl})`; g.fillRect(0, y + 2 * dpr, W, rh - 4 * dpr); }
        // etiqueta
        g.textBaseline = 'middle';
        g.font = `${rh * 0.5}px serif`;
        g.fillText(icons[k].emoji, 14 * dpr, cy);
        g.fillStyle = '#fff4dc';
        g.font = `800 ${Math.min(rh * 0.3, 34 * dpr)}px 'Bricolage Grotesque', sans-serif`;
        g.fillText(r.name, 14 * dpr + rh * 0.62, cy - rh * 0.12, labelW - rh * 0.7);
        g.fillStyle = 'rgba(255,244,220,.6)';
        g.font = `${Math.min(rh * 0.18, 20 * dpr)}px 'Bricolage Grotesque', sans-serif`;
        g.fillText(icons[k].name, 14 * dpr + rh * 0.62, cy + rh * 0.2, labelW - rh * 0.7);
        // notas
        const R = rh * 0.2;
        for (const n of r.chart) {
          const x = X(n.t);
          if (x < labelW - R || x > W + R) continue;
          const past = n.t < t - 120;
          g.globalAlpha = past ? 0.25 : 1;
          if (n.all) {
            star(g, x, cy, R * 1.6); g.fillStyle = '#ffc93c'; g.fill(); g.lineWidth = 3 * dpr; g.strokeStyle = '#140c0c'; g.stroke();
          } else {
            g.beginPath(); g.arc(x, cy, n.warm ? R * 0.7 : R, 0, Math.PI * 2);
            g.fillStyle = n.warm ? '#fff4dc' : color; g.fill(); g.lineWidth = 3 * dpr; g.strokeStyle = '#140c0c'; g.stroke();
          }
        }
        g.globalAlpha = 1;
        // toques del jugador
        g.fillStyle = replay ? '#ffffff' : 'rgba(255,255,255,.85)';
        for (const tp of taps[r.id] || []) {
          const x = X(tp);
          if (x < labelW || x > W) continue;
          g.fillRect(x - 2 * dpr, cy - rh * 0.36, 4 * dpr, rh * 0.72);
        }
      });
      // línea de golpe (late con el pulso)
      const ph = ((t % bms) + bms) % bms / bms;
      g.fillStyle = '#ffc93c';
      g.fillRect(hx - (2 + 4 * Math.max(0, 1 - ph * 4)) * dpr, top - 8 * dpr, (4 + 8 * Math.max(0, 1 - ph * 4)) * dpr, rh * rows.length + 16 * dpr);
    },
  };
}

// Bots: tocan su partitura con un retraso fijo (como un altavoz HDMI) y más o menos puntería según su "talento".
function scheduleBots(ctx, clock, song, rows, startAt, turnId) {
  const players = Object.fromEntries(ctx.activePlayers());
  const timers = [];
  const talents = ['pro', 'normal', 'caos', 'dormido'];
  for (const r of rows) {
    if (!players[r.id]?.bot) continue;
    const seed = [...r.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    const talent = talents[seed % talents.length];
    const sigma = { pro: 18, normal: 55, caos: 120, dormido: 60 }[talent];
    const lat = rnd(40, 140);
    const times = [];
    for (const n of r.chart) {
      if (talent === 'dormido' && !n.warm && Math.random() < 0.65) continue;
      times.push(n.t + lat + gauss() * sigma);
    }
    if (talent === 'caos') { const end = songEndMs(song); for (let k = 0; k < r.chart.length * 0.7; k++) times.push(rnd(beatAt(song, 0), end)); }
    times.forEach((tm, k) => {
      const delay = startAt + tm - clock.now();
      if (delay < 0) return;
      timers.push(setTimeout(() => ctx.net.set(`${ctx.base}/music/${turnId}/${r.id}/b${String(k).padStart(4, '0')}`, Math.round(tm)), delay));
    });
  }
  return () => timers.forEach(clearTimeout);
}

function showSummary(ctx, team, stats, awards, pts, tuttiOk, tuttiN) {
  const { $, show } = ctx;
  const gsap = window.gsap;
  show('musicSummary');
  $('#msTitle').innerHTML = `<span style="color:${team.color}">${team.emoji} ${esc(team.name)}</span>`;
  $('#msTutti').textContent = `🌟 ¡TODOS! a la vez: ${tuttiOk}/${tuttiN}`;
  $('#msJoke').innerHTML = '';
  $('#msCards').style.setProperty('--n', stats.length);
  $('#msCards').innerHTML = [...stats].sort((a, b) => b.acc - a.acc).map((s) => {
    const inst = instById(s.inst);
    const pct = Math.round(s.acc * 100);
    return `<div class="mcard" data-pid="${s.pid}" style="--c:${team.color}">
      <div class="m-inst">${inst.emoji}</div>
      <div class="m-name">${esc(s.name)}<small>${esc(inst.name)}</small></div>
      <div class="m-pct"><b data-v="${pct}">0</b>%<em>${verdict(s.acc)}</em></div>
      <div class="m-bar"><span style="width:${pct}%"></span></div>
      <div class="m-stats">⭐ ${s.perfect} · 👍 ${s.good + s.ok} · ❌ ${s.miss} · 🥁 ${s.taps}/${s.notes}</div>
    </div>`;
  }).join('');
  gsap.from('.mcard', { y: 200, rotation: () => gsap.utils.random(-15, 15), opacity: 0, stagger: 0.12, duration: 0.6, ease: 'back.out(1.4)' });
  gsap.from('.m-bar span', { width: 0, duration: 1.2, delay: 0.6, stagger: 0.12 });
  document.querySelectorAll('.m-pct b').forEach((el) => {
    const o = { v: 0 };
    gsap.to(o, { v: Number(el.dataset.v), duration: 1.2, delay: 0.6, onUpdate: () => { el.textContent = Math.round(o.v); } });
  });
  const counter = { v: 0 };
  gsap.to(counter, { v: pts, duration: 1.5, delay: 0.6, onUpdate: () => { $('#msTotal').textContent = Math.round(counter.v); } });
}
