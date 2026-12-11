// Mando de la ronda de música: el móvil es solo el instrumento (botón grande que suena; las bolas se ven en la pantalla).
// suena al tocar y manda cada toque con la hora común (ms desde startAt) a rooms/R/music/turnId/pid.
import { TEAMS, esc } from './common.js';
import { songFor, buildChart, instById, createClock, beatAt, beatMs, songEndMs, verdict } from './music-core.js';
import { createMusicAudio } from './music-audio.js';

const $ = (s) => document.querySelector(s);
let audio = null;
let clock = null;
let session = null; // { key, stop() }

const getAudio = () => { audio ??= createMusicAudio(); audio.resume(); return audio; };

export function stopMusicPad() {
  session?.stop();
  session = null;
}

export function renderMusicPhase({ state, pid, me, net, base, msg, view }) {
  const t = TEAMS[state.team] || TEAMS[0];
  const mine = state.team === me.team;
  const inst = instById(state.parts?.[pid]);
  const key = `${state.phase}|${state.turnId || ''}`;
  if (state.phase !== 'music-ready' && state.phase !== 'music-play') stopMusicPad();
  switch (state.phase) {
    case 'music-howto':
      audio ??= createMusicAudio(); // empieza a descargar las muestras ya (sin sonar: el audio se activa al tocar)
      return msg('🎓', 'Mira la pantalla', 'El presentador os explica cómo se toca esto. Despacito, que hay niveles.');
    case 'music-team':
      return msg(t.emoji, `Turno de ${t.name}`, mine ? '¡Os toca tocar! Preparad los dedos 🎶' : 'Os toca escuchar… y juzgar 😈');
    case 'music-ready':
      if (!mine || !state.parts?.[pid]) return msg('🎧', `La orquesta de ${t.name}`, 'Silencio en la sala… y a juzgar sin piedad 😈');
      if (session?.key === key) return view('vMusic');
      stopMusicPad();
      session = readyPad(state, pid, inst, key, net);
      return view('vMusic');
    case 'music-play':
      if (!mine || !state.parts?.[pid]) return msg('🙉', `Toca ${t.name}`, 'Mira la pantalla. Se permite taparse los oídos.');
      if (session?.key === key) return view('vMusic');
      stopMusicPad();
      session = playPad(state, pid, inst, key, net, base);
      return view('vMusic');
    case 'music-replay':
      return msg('🔁', 'Así habéis sonado', `${esc(state.joke || '')}<br><small>Escuchad la grabación de ${esc(t.name)}</small>`);
    case 'music-summary': {
      const stats = Object.values(state.stats || {});
      const awards = Object.values(state.awards || {});
      const s = stats.find((x) => x.pid === pid);
      const my = awards.find((a) => a.pid === pid);
      const rows = [...stats].sort((a, b) => b.acc - a.acc).map((x) => {
        const aw = awards.find((a) => a.pid === x.pid);
        return `<span class="sum-row ${x.pid === pid ? 'me' : ''}" style="--c:${t.color}">${instById(x.inst).emoji} <b>${esc(x.name)}</b> · ${Math.round(x.acc * 100)}% ${verdict(x.acc)}${aw ? ` · ${aw.icon} ${esc(aw.title)}` : ''}</span>`;
      }).join('');
      const jokes = [...awards.map((a) => a.line), state.joke].filter(Boolean).map((j) => `<span class="pjoke">🎙️ ${esc(j)}</span>`).join('');
      const head = s ? `${instById(s.inst).emoji} ${esc(instById(s.inst).name)}: <b>${Math.round(s.acc * 100)}%</b> · ⭐ ${s.perfect} · ❌ ${s.miss} · 🥁 ${s.taps}/${s.notes}<br>` : '';
      return msg(my ? my.icon : t.emoji, my ? my.title : `${t.name}: ${state.total} puntos`,
        `${head}${my ? `${esc(t.name)}: ${state.total} puntos<br>` : ''}🌟 ¡TODOS!: ${state.tuttiOk}/${state.tuttiN}<span class="sum-list">${rows}</span>${jokes}`);
    }
    default:
      return null;
  }
}

function header(inst, sub) {
  $('#mpInst').innerHTML = `<span class="mp-emoji">${inst.emoji}</span><span><b>${esc(inst.name)}</b><small>${sub}</small></span>`;
}

// En el móvil solo está el instrumento: un botón grande que suena. Las bolas, el aro y la valoración se ven en
// la pantalla grande, así nadie tiene que bajar la vista (y el móvil no gasta en dibujar cada fotograma).
function readyPad(state, pid, inst, key, net) {
  clock ??= createClock(net);
  audio ??= createMusicAudio(); // por si entró tarde y no pasó por la explicación
  header(inst, 'Tu instrumento');
  $('#mpStatus').innerHTML = '<span class="mp-big">👀 Mira la pantalla</span><small>Prueba aquí cómo suena · 🔊 sube el volumen</small>';
  const zone = $('#mpZone');
  zone.innerHTML = `<span class="mp-z-emoji">${inst.emoji}</span>¡TOCA!`;
  const onTap = (e) => { e.preventDefault(); getAudio().hit(inst.id); pulse(zone); };
  const unlock = () => getAudio(); // iOS desbloquea el audio en touchend/click
  zone.addEventListener('pointerdown', onTap);
  zone.addEventListener('touchend', unlock);
  return { key, stop() { zone.removeEventListener('pointerdown', onTap); zone.removeEventListener('touchend', unlock); } };
}

function pulse(el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }

// Actuación: cada toque suena al instante y se envía con la hora común; la pantalla calibra y puntúa.
function playPad(state, pid, inst, key, net, base) {
  clock ??= createClock(net);
  const song = songFor(state.fast, state.level);
  const chart = buildChart(song, inst.id);
  const startAt = state.startAt;
  const path = `${base}/music/${state.turnId}/${pid}`;
  let n = 0;
  const end = songEndMs(song) + 800;
  const zone = $('#mpZone');
  header(inst, '¡A tocar!');
  zone.innerHTML = `<span class="mp-z-emoji">${inst.emoji}</span>`;
  getAudio();

  const onTap = (e) => {
    e.preventDefault();
    getAudio().hit(inst.id); // primero el sonido, luego todo lo demás
    const t = Math.round(clock.now() - startAt);
    pulse(zone);
    if (t < beatAt(song, -song.warm) - 600 || t > end) return;
    net.set(`${path}/k${String(n++).padStart(4, '0')}`, t);
  };
  const unlock = () => getAudio();
  zone.addEventListener('pointerdown', onTap);
  zone.addEventListener('touchend', unlock);

  let lastStatus = '';
  const status = (txt) => { if (txt !== lastStatus) { lastStatus = txt; $('#mpStatus').innerHTML = txt; } };
  const tick = () => {
    const b = (clock.now() - startAt) / beatMs(song) - song.warm - song.countIn;
    if (b < -song.warm) status('<span class="mp-big">👀 Mira la pantalla</span><small>¡Preparados!</small>');
    else if (b < 0) status('<span class="mp-big">🔥 Prueba</span><small>Toca en cada golpe: sincroniza tu móvil</small>');
    else if (b < song.end) status('<span class="mp-big">🎵 ¡A tocar!</span><small>Mira la pantalla</small>');
    else status('<span class="mp-big">🎉 ¡Fin!</span><small>Mira la pantalla</small>');
  };
  tick();
  const iv = setInterval(tick, 250);
  // ganchos para tests (Playwright): partitura y hora común
  window.__lcMusic = { chart, startAt, now: () => clock.now(), tap: () => onTap({ preventDefault() {} }) };
  return {
    key,
    stop() { clearInterval(iv); zone.removeEventListener('pointerdown', onTap); zone.removeEventListener('touchend', unlock); delete window.__lcMusic; },
  };
}
