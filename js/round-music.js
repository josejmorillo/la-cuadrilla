// Ronda de música: "La Orquesta". Los equipos tocan por turnos un villancico; cada miembro tiene un
// instrumento en su móvil y debe tocar en su momento. La pantalla pone la música (una sola fuente de
// sonido) y pinta los carriles de todos. Los móviles mandan sus toques con hora común (ver music-core.js).
// Al final: repetición "así habéis sonado" con sus toques reales, puntuación y premios irónicos.
import { TEAMS, esc } from './common.js';
import { songFor, buildChart, assignParts, instById, createClock, beatAt, beatMs, songEndMs, judge, judgeTap, calibrate, teamPoints, playerPoints, verdict, WIN } from './music-core.js';
import { createMusicAudio } from './music-audio.js';
import { stopVoice } from './voice.js';
import { musicAwards, musicTeamJoke, replayJoke, tapLabel, TUTORIAL } from './jokes-music.js';

let audio = null;
const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;

export async function roundMusic(ctx) {
  const { net, base, publish, $, show, wait, sleep, speak, sfx, intro, activePlayers, isRunning } = ctx;
  const gsap = window.gsap;
  const fast = ctx.FAST < 1;
  const level = ctx.settings.musicLevel === 'hard' ? 'hard' : 'normal'; // lobby: 🎚️ normal | difícil
  const song = songFor(fast, level);
  const clock = createClock(net);
  audio ??= createMusicAudio({ song: true }); // precarga canción + percusión durante el tutorial
  audio.resume();

  try {
    await tutorial(ctx);
    for (let ti = 0; ti < ctx.settings.teams && isRunning(); ti++) {
      const members = activePlayers().filter(([, p]) => p.team === ti).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
      if (!members.length) continue;
      const team = TEAMS[ti];
      publish({ phase: 'music-team', team: ti });
      await intro('TURNO DE', team.name.toUpperCase(), { color: team.color, team: ti, say: `¡Turno de ${team.name.replace(/^L(os|as) /, 'l$1 ')}!` });
      if (!isRunning()) return;

      const ids = members.map(([id]) => id);
      await ctx.waitPlayers(ids); // si alguien de la orquesta se ha caído, se le espera
      if (!isRunning()) return;
      const parts = assignParts(ids);
      const names = Object.fromEntries(members.map(([id, p]) => [id, p.name]));
      const turnId = `m${Date.now().toString(36)}${ti}`;
      const common = { team: ti, turnId, parts, names, title: song.title, fast, level };
      const rows = members.map(([id, p]) => ({ id, name: p.name, inst: parts[id], chart: buildChart(song, parts[id]) }));

      // 1) presentación de la orquesta
      publish({ phase: 'music-ready', ...common });
      show('music');
      ctx.renderMiniScores('#musicScores');
      $('#musicTeam').innerHTML = `<span class="chip" style="--c:${team.color}">${team.emoji} ${esc(team.name)}</span> <span class="turn-n">🎵 ${esc(song.title)}${song.hard ? ' · 🔥 DIFÍCIL' : ''}</span>`;
      $('#musicLyric').textContent = '';
      $('#musicJoke').innerHTML = '';
      $('#musicOver').className = 'music-over';
      $('#musicInfo').innerHTML = `📱 El móvil es vuestro instrumento · 👀 las bolas, aquí<br>1️⃣ <b>${song.warm} golpes de prueba todos juntos</b>: sincronizan los móviles (no puntúan) &nbsp; 2️⃣ Cada uno lo suyo &nbsp; 🌟 = <b>¡TODOS!</b>${song.hard ? '<br>🔥 <b>Nivel difícil</b>: más rápida, ritmos a contratiempo y menos margen' : ''}`;
      $('#musicInfo').classList.add('on');
      const lanes = createLanes($('#musicLanes'), rows, team.color, song);
      lanes.draw(-beatAt(song, 0), {});
      gsap.from('#musicInfo', { y: 40, opacity: 0, duration: 0.5 });
      speak(`¡La orquesta de ${team.name}! Tocad en el móvil, mirad la pantalla.`);
      await wait(fast ? 25000 : 6000); // wait() ya se acelera con ?fast
      if (!isRunning()) return;

      // 2) actuación en directo
      $('#musicInfo').classList.remove('on');
      const startAt = Math.round(clock.now() + (fast ? 1200 : 2500));
      publish({ phase: 'music-play', ...common, startAt });
      const play = audio.playSong(song, startAt - clock.now());
      const taps = Object.fromEntries(ids.map((id) => [id, []]));
      const seen = Object.fromEntries(ids.map((id) => [id, new Set()]));
      const calibs = {};
      const warmEnd = beatAt(song, 0);
      const unsub = net.onValue(`${base}/music/${turnId}`, (v) => {
        for (const r of rows) {
          const raw = Object.entries(v?.[r.id] || {});
          const fresh = raw.filter(([k]) => !seen[r.id].has(k));
          if (!fresh.length) continue;
          fresh.forEach(([k]) => seen[r.id].add(k));
          taps[r.id] = raw.map(([, x]) => Number(x)).sort((a, b) => a - b);
          lanes.flash(r.id);
          // valoración en directo en el proyector (cuando ya se conoce el desfase del jugador)
          const last = Math.max(...fresh.map(([, x]) => Number(x)));
          if (calibs[r.id] != null && last > warmEnd - 300) {
            const j = judgeTap(r.chart, last - calibs[r.id]);
            lanes.judge(r.id, j.note?.all && j.grade !== 'x' ? '¡TODOS!' : tapLabel(j.grade), j.grade);
          }
        }
      });
      const stopBots = scheduleBots(ctx, clock, song, rows, startAt, turnId);
      const lyric = stageUpdater($('#musicLyric'), $('#musicOver'), song);
      const endT = songEndMs(song) + 700;
      ctx.setSkip(null); // Espacio no corta la actuación (N sí: siguiente ronda)
      await loop(() => {
        const t = clock.now() - startAt;
        if (t > warmEnd - beatMs(song) + 250) for (const r of rows) calibs[r.id] ??= calibrate(r.chart, taps[r.id]);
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
      $('#musicOver').className = 'music-over';
      $('#musicLyric').textContent = '🔁 ASÍ HABÉIS SONADO';
      $('#musicJoke').innerHTML = '';
      // Espacio: se salta la repetición (corta la voz y la música) y pasa al veredicto
      let skipReplay = false;
      let onSkip = () => {};
      ctx.setSkip(() => { ctx.setSkip(null); skipReplay = true; stopVoice(); onSkip(); });
      ctx.showJoke('#musicJoke', [rj]);
      await Promise.race([sleep(3000), new Promise((r) => { onSkip = r; })]);
      $('#musicJoke').innerHTML = '';
      const byInst = {};
      rows.forEach((r) => { (byInst[r.inst] ||= []).push(...fixed[r.id]); });
      const from = song.replayFrom;
      const lead = 600;
      const rStart = clock.now() + lead;
      const replay = skipReplay ? { stop() {} } : audio.playSong(song, lead, { fromBeat: from, melody: 0.75, taps: byInst });
      const flashed = Object.fromEntries(rows.map((r) => [r.id, 0]));
      await loop(() => {
        const t = clock.now() - rStart + beatAt(song, from);
        for (const r of rows) {
          const n = fixed[r.id].filter((x) => x <= t).length;
          if (n > flashed[r.id]) {
            flashed[r.id] = n;
            lanes.flash(r.id);
            const j = judgeTap(r.chart, fixed[r.id][n - 1]);
            lanes.judge(r.id, tapLabel(j.grade), j.grade);
          }
        }
        lanes.draw(t, fixed, { replay: true });
        return t > songEndMs(song) + 600 || !isRunning() || skipReplay;
      });
      replay.stop();
      ctx.setSkip(null);
      if (!isRunning()) return;

      // 5) veredicto
      const { avg, tuttiOk } = teamPoints(stats, song);
      stats.forEach((s) => { s.pts = playerPoints(s.acc) + 5 * tuttiOk; ctx.joinRound(s.pid); ctx.award(s.pid, s.pts, 'ok', null); });
      const pts = stats.reduce((a, s) => a + s.pts, 0);
      const awards = musicAwards(stats);
      const joke = musicTeamJoke(team.name, avg);
      const pub = stats.map(({ pid, name, inst, acc, perfect, good, ok, miss, extras, taps: n, notes, pts: p }) => ({ pid, name, inst, acc, perfect, good, ok, miss, extras, taps: n, notes, pts: p }));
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
      ctx.showJoke('#msJoke', [...awards.slice(0, 1).map((a) => a.line), joke]); // máx. 2 frases; el resto, en las tarjetas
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

// Letra (abajo) y rótulo superpuesto: "¡Preparados!" y "Calentamiento (no puntúa) · empieza en N".
function stageUpdater(el, over, song) {
  let last = '';
  let lastOver = '';
  return (t) => {
    const b = t / beatMs(song) - song.warm - song.countIn;
    let txt = '';
    let ov = '';
    if (b < -song.warm) ov = `<b>¡PREPARADOS!</b><big>${Math.ceil(-song.warm - b)}</big><small>Primero, golpes de prueba: todos</small>`;
    else if (b < 0) {
      ov = `<b>🔥 CALENTAMIENTO · NO PUNTÚA</b><span>¡Todos en cada golpe!</span><big>${Math.ceil(-b)}</big><small>golpes para empezar de verdad</small>`;
      txt = 'Tocad todos: así se sincronizan los móviles';
    } else if (b >= song.end) txt = '🎉 ¡FIN!';
    else txt = (song.lyrics.find(([a, z]) => b >= a - 0.5 && b < z - 0.5) || [, , ''])[2];
    if (b >= -0.5 && b < 1.2) ov = '<b class="go">¡AHORA SÍ! 🎵</b>';
    if (txt !== last) {
      last = txt;
      el.textContent = txt;
      window.gsap.fromTo(el, { scale: 1.12 }, { scale: 1, duration: 0.25 });
    }
    if (ov !== lastOver) {
      const num = (x) => x.replace(/<big>.*<\/big>/, '');
      const sameFrame = num(ov) === num(lastOver);
      lastOver = ov;
      over.innerHTML = ov;
      over.className = ov ? 'music-over on' : 'music-over';
      const big = over.querySelector('big');
      if (big) window.gsap.fromTo(big, { scale: 1.6, opacity: 0.4 }, { scale: 1, opacity: 1, duration: 0.3 });
      if (!sameFrame && ov) window.gsap.fromTo(over, { y: -20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3 });
    }
  };
}

// Explicación con demo (una vez por ronda): carril del presentador, un perfecto, un desastre y una estrella.
async function tutorial(ctx) {
  const { $, show, publish, wait, speak, isRunning } = ctx;
  if (!isRunning()) return;
  publish({ phase: 'music-howto' });
  show('music');
  ctx.renderMiniScores('#musicScores');
  $('#musicTeam').innerHTML = '<span class="turn-n">🎓 Cómo se toca esto</span>';
  $('#musicLyric').textContent = '';
  $('#musicJoke').innerHTML = '';
  $('#musicOver').className = 'music-over';
  const demo = { bpm: 104, warm: 0, countIn: 0, end: 999 };
  const bms = beatMs(demo);
  const chart = [];
  for (let b = 3; b < 400; b += 2) chart.push({ b, t: b * bms });
  const row = { id: 'demo', name: 'El presentador', inst: 'pandereta', chart };
  const lanes = createLanes($('#musicLanes'), [row], '#ff4d5e', demo);
  const taps = { demo: [] };
  const t0 = performance.now();
  const now = () => performance.now() - t0;
  const timers = [];
  let running = true;
  const tapAt = (tm, label = null) => timers.push(setTimeout(() => {
    taps.demo.push(tm);
    audio.hit('pandereta');
    lanes.flash('demo');
    const j = judgeTap(chart, tm);
    lanes.judge('demo', label || tapLabel(j.grade), j.grade);
  }, Math.max(0, tm - now())));
  const nextNote = (after) => chart.findIndex((n) => n.t > now() + after);
  loop(() => { lanes.draw(now(), taps); return !running; });
  for (const step of TUTORIAL) {
    if (!isRunning()) break;
    $('#musicInfo').textContent = step.text;
    $('#musicInfo').classList.add('on');
    window.gsap.fromTo('#musicInfo', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35 });
    speak(step.text);
    const k = nextNote(700);
    if (step.act === 'perfect') { tapAt(chart[k].t); tapAt(chart[k + 1].t); }
    if (step.act === 'bad') { tapAt(chart[k].t + 290); tapAt(chart[k + 1].t - 260); tapAt(chart[k + 1].t + 520); tapAt(chart[k + 1].t + 640); }
    if (step.act === 'star') { const n = chart[nextNote(1600)]; n.all = true; tapAt(n.t, '¡TODOS!'); }
    await wait(Math.max(3400, step.text.length * 72));
  }
  running = false;
  timers.forEach(clearTimeout);
  $('#musicInfo').classList.remove('on');
}

// Carriles en la pantalla: una fila por músico; las notas viajan de derecha a izquierda hasta el aro dorado.
// El aro se ilumina cuando la nota está dentro (¡ahora!) y estalla con el color de la valoración al tocar.
const GRADE_COLOR = { p: '#ffc93c', g: '#4ee38a', o: '#9ad1ff', x: '#ff5964' };
function createLanes(canvas, rows, color, song) {
  const AHEAD = 2600;
  const BEHIND = 700;
  const flashes = {};
  const labels = {};
  const icons = rows.map((r) => instById(r.inst));
  // Etiqueta fija de cada fila (emoji + nombre + instrumento) pintada una vez en un lienzo aparte:
  // dibujar emojis y texto con fuentes web en cada fotograma era lo que más frenaba la pantalla.
  let labelCache = { key: '', imgs: [] };
  const labelImgs = (rh, labelW, dpr) => {
    const key = `${Math.round(rh)}|${Math.round(labelW)}|${dpr}`;
    if (labelCache.key === key) return labelCache.imgs;
    const imgs = rows.map((r, k) => {
      const c = document.createElement('canvas');
      c.width = Math.ceil(labelW); c.height = Math.ceil(rh);
      const g = c.getContext('2d');
      const cy = rh / 2;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = `${Math.min(rh * 0.5, 64 * dpr)}px serif`;
      g.fillText(icons[k].emoji, 14 * dpr, cy);
      g.fillStyle = '#fff4dc';
      g.font = `800 ${Math.min(rh * 0.3, 34 * dpr)}px 'Bricolage Grotesque', sans-serif`;
      g.fillText(r.name, 14 * dpr + rh * 0.62, cy - rh * 0.12, labelW - rh * 0.7);
      g.fillStyle = 'rgba(255,244,220,.6)';
      g.font = `${Math.min(rh * 0.18, 20 * dpr)}px 'Bricolage Grotesque', sans-serif`;
      g.fillText(icons[k].name, 14 * dpr + rh * 0.62, cy + rh * 0.2, labelW - rh * 0.7);
      return c;
    });
    if (document.fonts?.status !== 'loading') labelCache = { key, imgs }; // si la fuente aún carga, repetir luego
    return imgs;
  };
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
    judge(id, txt, grade) { labels[id] = { txt, grade, at: performance.now() }; },
    draw(t, taps, { replay = false } = {}) {
      const dpr = fit();
      const g = canvas.getContext('2d');
      const W = canvas.width; const H = canvas.height;
      const nowP = performance.now();
      g.clearRect(0, 0, W, H);
      const labelW = Math.min(W * 0.24, 330 * dpr);
      const hx = labelW + (W - labelW) * 0.12;
      const px = (W - hx) / AHEAD;
      const rh = Math.min(H / rows.length, 150 * dpr);
      const top = (H - rh * rows.length) / 2;
      const X = (ms) => hx + (ms - t) * px;
      const lbl = labelImgs(rh, labelW, dpr);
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
        const R = Math.min(rh * 0.2, 26 * dpr);
        g.fillStyle = k % 2 ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.36)';
        g.fillRect(0, y + 2 * dpr, W, rh - 4 * dpr);
        const fl = Math.max(0, 1 - (nowP - (flashes[r.id] || 0)) / 220);
        if (fl > 0) { g.fillStyle = `rgba(255,201,60,${0.25 * fl})`; g.fillRect(0, y + 2 * dpr, W, rh - 4 * dpr); }
        g.drawImage(lbl[k], 0, y);
        g.textBaseline = 'middle';
        // aro: se llena cuanto más cerca está la próxima nota
        let near = Infinity;
        for (const n of r.chart) if (Math.abs(n.t - t) < Math.abs(near)) near = n.t - t;
        const glow = Math.max(0, 1 - Math.abs(near) / ((song.win || WIN).good * 1.6));
        const RR = R * 1.3;
        g.beginPath(); g.arc(hx, cy, RR, 0, Math.PI * 2);
        g.fillStyle = `rgba(255,201,60,${0.08 + 0.5 * glow})`; g.fill();
        g.lineWidth = (4 + 4 * glow) * dpr; g.strokeStyle = '#ffc93c'; g.stroke();
        // notas
        for (const n of r.chart) {
          const x = X(n.t);
          if (x < labelW - R || x > W + R) continue;
          const past = n.t < t - 120;
          g.globalAlpha = past ? 0.22 : 1;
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
        // valoración: estallido del aro + rótulo que sube y se desvanece
        const lb = labels[r.id];
        const age = lb ? (nowP - lb.at) / 900 : 1;
        if (lb && age < 1) {
          const c = GRADE_COLOR[lb.grade] || '#fff';
          if (age < 0.4) {
            g.beginPath(); g.arc(hx, cy, RR * (1 + age * 2.2), 0, Math.PI * 2);
            g.lineWidth = 6 * dpr * (1 - age / 0.4); g.strokeStyle = c; g.stroke();
          }
          g.globalAlpha = 1 - age * age;
          g.font = `${Math.min(rh * 0.3, 36 * dpr)}px Bungee, Impact, sans-serif`;
          g.textAlign = 'left';
          g.lineWidth = 6 * dpr; g.strokeStyle = '#140c0c';
          const ty = cy - rh * 0.22 - age * rh * 0.25;
          g.strokeText(lb.txt, hx + RR + 10 * dpr, ty);
          g.fillStyle = c; g.fillText(lb.txt, hx + RR + 10 * dpr, ty);
          g.globalAlpha = 1;
        }
      });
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
  $('#msCards').classList.toggle('rows', stats.length > 3);
  $('#msCards').innerHTML = [...stats].sort((a, b) => b.acc - a.acc).map((s) => {
    const inst = instById(s.inst);
    const pct = Math.round(s.acc * 100);
    return `<div class="mcard" data-pid="${s.pid}" style="--c:${team.color}">
      <div class="m-inst">${inst.emoji}</div>
      <div class="m-name">${esc(s.name)}<small>${esc(inst.name)}</small></div>
      <div class="m-pct"><b data-v="${pct}">0</b>%<em>${verdict(s.acc)}</em></div>
      <div class="m-pts ${s.pts < 0 ? 'neg' : ''}">${s.pts > 0 ? '+' : ''}${s.pts} pts</div>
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
