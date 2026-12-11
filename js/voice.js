// Voz "pro" del presentador con ElevenLabs v3: entonación y emociones con etiquetas ([sarcastic], [laughs]…).
// La clave vive SOLO en el localStorage del portátil de la pantalla: nunca en el repo ni en Firebase.
// Cada frase generada se guarda en la Cache Storage del navegador (no se paga dos veces).
// Sin clave, sin red, con error o si tarda más de TIMEOUT → habla la voz del navegador (fallback).

const API = 'https://api.elevenlabs.io/v1';
const MODEL = 'eleven_v3';
const CACHE = 'lc-voice-v1';
const LS = 'lc-voice';
// Cuánto se espera a ElevenLabs antes de pasar a la voz del navegador. Con 3 s, las frases generadas
// en directo (chistes con nombres) a menudo no llegaban y sonaba la otra voz a mitad de partida.
const TIMEOUT = 9000;
const TAG = /\[[^\]\n]{1,40}\]\s*/g;

function load() {
  try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; }
}
export const voiceCfg = { key: '', voiceId: '', voiceName: '', stability: 0.5, on: true, ...load() };
let broken = ''; // motivo si la API ha rechazado la clave o no quedan créditos (se desactiva en esta sesión)

export function saveVoiceCfg(patch) {
  // Al cambiar de voz (o de estabilidad) se recuerda la anterior: lo que ya se generó con ella sigue sonando
  // y no se vuelve a pagar (decisión 2026-12-11: mezclar la voz antigua con la nueva).
  const prev = { voiceId: voiceCfg.voiceId, stability: voiceCfg.stability };
  const next = { voiceId: patch.voiceId ?? prev.voiceId, stability: patch.stability ?? prev.stability };
  if (prev.voiceId && (prev.voiceId !== next.voiceId || prev.stability !== next.stability)) {
    const old = (voiceCfg.legacy || []).filter((v) => !(v.voiceId === prev.voiceId && v.stability === prev.stability));
    voiceCfg.legacy = [prev, ...old].filter((v) => !(v.voiceId === next.voiceId && v.stability === next.stability)).slice(0, 5);
  }
  Object.assign(voiceCfg, patch);
  localStorage.setItem(LS, JSON.stringify(voiceCfg));
  broken = '';
}
export const voiceProblem = () => broken;
export const premiumReady = () => Boolean(voiceCfg.on && voiceCfg.key && voiceCfg.voiceId && !broken && window.caches && window.crypto?.subtle);

// ---------- etiquetas de emoción ----------
// Las plantillas pueden llevar etiquetas. En pantalla y con la voz del navegador se quitan;
// aquí se recuerda la versión etiquetada para pedírsela a ElevenLabs.
const tagged = new Map();
export const stripTags = (s) => String(s).replace(TAG, '').replace(/\s{2,}/g, ' ').trim();
export function voiced(s) {
  const clean = stripTags(s);
  if (clean !== String(s).trim()) tagged.set(clean, String(s).trim());
  return clean;
}
// Texto final que se manda a la API: repone las etiquetas de las frases conocidas.
export function ttsText(text) {
  let out = String(text).trim();
  if (tagged.has(out)) return tagged.get(out);
  // frases unidas: solo se reponen las conocidas largas (un trozo corto como «Ni» se colaría en cualquier frase)
  for (const [clean, tag] of tagged) if (clean.length >= 25 && out.includes(clean)) out = out.replace(clean, tag);
  return out;
}

// ---------- frases con partes variables (nombres, tiempos, puntos) ----------
// Una frase entera con un nombre o un número es distinta en cada partida: generarla con ElevenLabs gasta
// créditos cada vez y casi nunca se reaprovecha. Por eso las plantillas se trocean por sus huecos:
//  · los trozos fijos ("ha contestado en", "Ni había terminado de leer…") → ElevenLabs, en caché para siempre;
//  · nombres, equipos y palabras sueltas → ElevenLabs también, pero cada uno se genera una vez y se reutiliza;
//  · números (tiempos, puntos, %) → voz del navegador (cada cifra sería un audio nuevo).
// Si una frase completa ya estaba en la caché (generada entera antes), se usa esa.
const plans = new Map(); // frase limpia → [{ k: 'el' | 'web', text }]
// Frases que siempre dice la voz del navegador (las preguntas: así los créditos son para los chistes).
const webOnly = new Set();
export const browserVoiceFor = (texts) => { for (const t of [].concat(texts)) if (t) webOnly.add(stripTags(t)); };
export const voicePlan = (text) => plans.get(stripTags(text)); // para depurar: cómo se dirá una frase
const LETTER = /\p{L}/u;
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
const isNum = (v) => /\d/.test(v) || /^(menos de )?un segundo$|^(menos )?un punto$/.test(v);
// Trozo fijo listo para ElevenLabs: sin signos colgando al principio ni aperturas sueltas al final.
const fixFrag = (f) => f.replace(/^[\s,.;:!?…»)—-]+/, '').replace(/[\s¿¡«(—-]+$/, '').trim();
const words = (f) => stripTags(f).split(/\s+/).filter((w) => LETTER.test(w)).length;

// Trozos fijos de una plantilla (para precalentar). Los que van pegados a un número (≤ 2 palabras) se dicen
// con la voz del navegador junto al número, igual que en split().
export function tplFragments(tpl) {
  return split(tpl, null).filter((s) => s.k === 'el' && !s.slot).map((s) => s.text);
}
// Valores que irán por ElevenLabs aunque cambien (nombres, equipos…): se precalientan aparte.
export const slotText = (v) => String(v ?? '').replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim();

function split(tpl, vars) {
  const raw = String(tpl).split(/\{(\w+)\}/);
  const segs = [];
  raw.forEach((piece, i) => {
    if (i % 2 === 0) {
      // "{pct}%": el % va con la cifra
      const prev = segs[segs.length - 1];
      if (prev?.slot && /^\s*%/.test(piece)) { prev.text += '%'; piece = piece.replace(/^\s*%/, ''); }
      const text = fixFrag(piece);
      if (LETTER.test(stripTags(text))) segs.push({ k: 'el', text });
    } else {
      // sin vars (precalentar): no se sabe el valor; se marca como hueco de nombre salvo los numéricos conocidos
      const v = vars ? slotText(vars[piece]) : '';
      const num = vars ? isNum(v) : /^(ms|s|time|pts|pct|taps|notes|k|p|f)$/.test(piece);
      if (vars && !LETTER.test(v) && !/\d/.test(v)) return;
      segs.push({ k: num ? 'web' : 'el', slot: true, text: v, raw: piece });
    }
  });
  // un trozo fijo corto junto a un número viaja con él (voz del navegador): "en 3 segundos", "85 %"
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.slot || s.k !== 'el' || words(s.text) > 2) continue;
    if (segs[i - 1]?.k === 'web' || segs[i + 1]?.k === 'web') s.k = 'web';
  }
  // una palabra suelta entre huecos ("con", "Ay") daría un audio de una palabra (v3 lo dice raro): se pega
  // al hueco siguiente (o al anterior) y se genera junto a él: "con la zambomba", "Ay, los turrones"
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.slot || s.k !== 'el' || words(s.text) > 1) continue;
    const next = segs[i + 1]?.slot && segs[i + 1].k === 'el' ? segs[i + 1] : null;
    const prev = !next && segs[i - 1]?.slot && segs[i - 1].k === 'el' ? segs[i - 1] : null;
    if (next) next.text = `${stripTags(s.text)} ${next.text}`.trim();
    else if (prev) prev.text = `${prev.text} ${stripTags(s.text)}`.trim();
    else continue;
    segs.splice(i--, 1);
  }
  // los trozos seguidos con la voz del navegador se dicen de una vez (sin cortes)
  const out = [];
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (prev && prev.k === 'web' && s.k === 'web') prev.text = `${prev.text} ${stripTags(s.text)}`.trim();
    else out.push({ ...s, text: s.k === 'web' ? stripTags(s.text) : s.text });
  }
  return out;
}

// Rellena una plantilla y recuerda cómo decirla por trozos. Devuelve la frase limpia (para pantalla y voz).
export function voicedTpl(tpl, vars = {}) {
  const full = String(tpl).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const clean = voiced(full);
  if (/\{\w+\}/.test(tpl)) plans.set(clean, split(tpl, vars).filter((s) => s.text));
  return clean;
}

// ---------- API + caché ----------
async function cacheUrl(text, v = voiceCfg) {
  const data = new TextEncoder().encode(`${MODEL}|${v.voiceId}|${v.stability}|${text}`);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${location.origin}/__voice/${hash}.mp3`;
}

async function synth(text, retry = 2) {
  const r = await fetch(`${API}/text-to-speech/${encodeURIComponent(voiceCfg.voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': voiceCfg.key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: voiceCfg.stability } }),
  });
  if (!r.ok) {
    const msg = await r.text().catch(() => '');
    // 429 = demasiadas peticiones a la vez (p. ej. con el precalentado en marcha): reintentar en un momento
    if ((r.status === 429 || r.status >= 500) && retry > 0) { await sleep(900); return synth(text, retry - 1); }
    // Solo se da la voz pro por perdida (toda la sesión) si la clave no vale o no quedan créditos. Antes también
    // con un 429 cuyo texto mencionara "quota/credit": a mitad de partida pasaba a la voz de Windows para siempre.
    if (r.status !== 429 && (r.status === 401 || r.status === 402 || /quota_exceeded|invalid_api_key|insufficient/i.test(msg))) {
      const keyCap = msg.match(/API key \(([^)]*)\) quota of (\d+)/);
      broken = keyCap
        ? `La clave «${keyCap[1]}» ha gastado su límite de ${keyCap[2]} créditos. Súbelo o quítalo en ElevenLabs → Developers → API Keys (o crea otra clave). Lo ya generado sigue sonando.`
        : /quota/i.test(msg)
          ? 'ElevenLabs: sin créditos este mes (se renuevan cada mes en la fecha de tu plan). Lo ya generado sigue sonando.'
          : `ElevenLabs ${r.status}: ${msg.slice(0, 160)}`;
      window.dispatchEvent(new CustomEvent('lc-voice-problem', { detail: broken }));
    }
    throw new Error(`ElevenLabs ${r.status}: ${msg.slice(0, 200)}`);
  }
  spent += text.length;
  return r.blob();
}
let spent = 0; // caracteres generados (≈ créditos) desde que se abrió la página
export const voiceSpent = () => spent;

const inflight = new Map();
// Busca la frase con la voz actual y, si no está, con las voces anteriores (voiceCfg.legacy).
async function findCached(text) {
  const cache = await caches.open(CACHE);
  for (const v of [voiceCfg, ...(voiceCfg.legacy || [])]) {
    const hit = await cache.match(await cacheUrl(text, v));
    if (hit) return hit;
  }
  return null;
}
async function cachedBlob(text) {
  const hit = await findCached(text);
  return hit ? hit.blob() : null;
}

// Créditos de la cuenta: { used, limit, left, resetAt (Date) } o null si la clave no tiene permiso para verlo.
export async function voiceCredits(key = voiceCfg.key) {
  if (!key) return null;
  try {
    const r = await fetch(`${API}/user/subscription`, { headers: { 'xi-api-key': key } });
    if (!r.ok) return { error: /user_read/.test(await r.text().catch(() => '')) ? 'perm' : r.status };
    const s = await r.json();
    const used = s.character_count ?? 0;
    const limit = s.character_limit ?? 0;
    return { used, limit, left: Math.max(0, limit - used), tier: s.tier, resetAt: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000) : null };
  } catch { return null; }
}
async function isCached(text) {
  return Boolean(await findCached(text));
}
// Peticiones a ElevenLabs: máx. 2 a la vez (límite del plan gratuito). Lo que tiene que sonar ya (live)
// pasa por delante de la precarga en segundo plano.
const MAX_CONC = 2;
let active = 0;
const waiting = { live: [], bg: [] };
function acquire(live) {
  if (active < MAX_CONC && (live || !waiting.live.length)) { active++; return Promise.resolve(); }
  return new Promise((res) => waiting[live ? 'live' : 'bg'].push(res));
}
function release() {
  const next = waiting.live.shift() || waiting.bg.shift();
  if (next) next(); else active--;
}
async function limited(text, live) {
  await acquire(live);
  try { return await synth(text); } finally { release(); }
}

// Devuelve el MP3 (Blob) de un texto ya etiquetado: de la caché o generándolo (y guardándolo).
async function getAudio(text, live = true) {
  const url = await cacheUrl(text);
  const cache = await caches.open(CACHE);
  const hit = await findCached(text);
  if (hit) return hit.blob();
  if (!inflight.has(url)) {
    inflight.set(url, limited(text, live)
      .then(async (blob) => { await cache.put(url, new Response(blob, { headers: { 'content-type': 'audio/mpeg' } })); return blob; })
      .finally(() => inflight.delete(url)));
  }
  return inflight.get(url);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Generación anticipada en segundo plano (p. ej. las preguntas de la partida al empezar), de una en una
// para dejar hueco a las frases en directo.
const queue = [];
let busy = false;
export function preload(texts) {
  if (!premiumReady()) return;
  for (const t of [].concat(texts)) if (t) queue.push(ttsText(voiced(t)));
  if (!busy) drain();
}
async function drain() {
  busy = true;
  while (queue.length && premiumReady()) {
    const t = queue.shift();
    try { await getAudio(t, false); } catch (e) { console.warn('[voz] precarga', e.message); }
  }
  busy = false;
}

// ---------- reproducción ----------
let token = 0;
let audio = null;

export function stopVoice() {
  token++;
  onStop();
  if (audio) { audio.pause(); audio = null; }
  window.speechSynthesis?.cancel();
}

function play(blob, my) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    audio = a;
    let settled = false;
    const done = (ok) => { if (settled) return; settled = true; URL.revokeObjectURL(url); resolve(ok); };
    a.onended = () => done(true);
    a.onerror = () => done(false);
    a.onpause = () => { if (my !== token) done(true); };
    a.play().catch(() => done(false));
  });
}

// Trozos de una frase: se recorta el silencio de los extremos de cada audio para que, al encadenarlos,
// no se note el corte. Si WebAudio falla, se reproduce tal cual.
let actx = null;
async function playTrim(blob, my) {
  try {
    actx = actx || new AudioContext();
    if (actx.state === 'suspended') await actx.resume();
    const buf = await actx.decodeAudioData(await blob.arrayBuffer());
    if (my !== token) return true;
    const d = buf.getChannelData(0);
    const thr = 0.012;
    let a = 0;
    let b = d.length - 1;
    while (a < b && Math.abs(d[a]) < thr) a++;
    while (b > a && Math.abs(d[b]) < thr) b--;
    const pad = Math.round(buf.sampleRate * 0.05);
    const t0 = Math.max(0, a - pad) / buf.sampleRate;
    const t1 = Math.min(d.length, b + pad) / buf.sampleRate;
    return await new Promise((resolve) => {
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.connect(actx.destination);
      const stop = () => { try { src.stop(); } catch { /* ya parado */ } resolve(true); };
      const prevStop = onStop;
      onStop = () => { stop(); prevStop(); };
      src.onended = () => { onStop = prevStop; resolve(true); };
      src.start(0, t0, Math.max(0.05, t1 - t0));
    });
  } catch { return play(blob, my); }
}

// Dice una frase troceada: los trozos de ElevenLabs se piden todos a la vez y se reproducen en orden;
// los números, con la voz del navegador. getBlob(text) → Blob o null (null → voz del navegador).
async function runPlan(plan, getBlob, fallback, my) {
  const jobs = plan.map((s) => (s.k === 'el' ? getBlob(s.text) : null)); // s.text ya lleva sus etiquetas
  for (let i = 0; i < plan.length; i++) {
    if (my !== token) return;
    const blob = jobs[i] ? await jobs[i] : null;
    if (my !== token) return;
    if (blob && (await playTrim(blob, my))) continue;
    if (my !== token) return;
    await fallback(stripTags(plan[i].text));
  }
}

// Promesa que se resuelve cuando el presentador termina (o se le corta). Las pausas del juego la esperan.
let idle = Promise.resolve();
export const voiceIdle = () => idle;

// parts: texto o lista de frases (se dicen seguidas). fallback(texto) → Promise que acaba al terminar de hablar.
let onStop = () => {};
export function speakParts(parts, fallback) {
  stopVoice();
  const stopped = new Promise((res) => { onStop = res; });
  idle = Promise.race([run(parts, fallback, token), stopped]);
  return idle;
}

async function run(parts, fallback, my) {
  const list = (Array.isArray(parts) ? parts : [parts]).map((p) => String(p ?? '').trim()).filter(Boolean);
  if (!premiumReady()) {
    // Sin créditos (o clave rechazada): lo que ya está en la caché sigue sonando con la voz pro (no gasta);
    // solo lo nuevo va con la voz del navegador.
    const cachedOnly = broken && voiceCfg.on && voiceCfg.key && voiceCfg.voiceId && window.caches && window.crypto?.subtle;
    const fromCache = (t) => (cachedOnly ? cachedBlob(t).catch(() => null) : Promise.resolve(null));
    for (const p of list) {
      if (my !== token) return;
      const blob = webOnly.has(stripTags(p)) ? null : await fromCache(ttsText(p));
      if (my !== token) return;
      if (blob && (await play(blob, my))) continue;
      if (plans.has(stripTags(p)) && cachedOnly) { await runPlan(plans.get(stripTags(p)), fromCache, fallback, my); continue; }
      await fallback(stripTags(p));
    }
    return;
  }
  // se piden todas a la vez; se reproducen en orden. Las frases con partes variables, por trozos
  // (salvo que la frase entera ya estuviera en la caché).
  const live = (t) => Promise.race([getAudio(t).catch((e) => { console.warn('[voz]', e.message); return null; }), sleep(TIMEOUT).then(() => null)]);
  const jobs = list.map(async (p) => {
    if (webOnly.has(stripTags(p))) return null;
    const plan = plans.get(stripTags(p));
    if (!plan) return getAudio(ttsText(p)).catch((e) => { console.warn('[voz]', e.message); return null; });
    const whole = await cachedBlob(ttsText(p)).catch(() => null);
    return whole || { plan };
  });
  for (let i = 0; i < list.length; i++) {
    if (my !== token) return;
    let blob = await Promise.race([jobs[i], sleep(TIMEOUT).then(() => null)]);
    if (my !== token) return;
    if (blob?.plan) { await runPlan(blob.plan, live, fallback, my); continue; }
    if (webOnly.has(stripTags(list[i]))) { await fallback(stripTags(list[i])); continue; }
    if (my !== token) return;
    if (blob && (await play(blob, my))) continue;
    if (my !== token) return;
    console.warn(`[voz] voz del navegador para: «${stripTags(list[i]).slice(0, 60)}» (${blob ? 'no se pudo reproducir' : 'ElevenLabs no respondió a tiempo'})`);
    await fallback(stripTags(list[i]));
  }
}

// ---------- utilidades para el panel de ajustes ----------
export async function listVoices(key = voiceCfg.key) {
  const r = await fetch(`${API}/voices`, { headers: { 'xi-api-key': key } });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`);
  const { voices = [] } = await r.json();
  // mine = las que has añadido o creado tú; las "premade" son las predeterminadas de ElevenLabs
  return voices.map((v) => ({ id: v.voice_id, name: v.name, lang: v.labels?.language || v.labels?.accent || '', mine: v.category !== 'premade' }));
}

// Frases conocidas de antemano → las que aún no están en caché y cuántos caracteres costarían.
export async function voicePending(texts) {
  const list = [...new Set(texts.filter(Boolean).map((t) => ttsText(voiced(t))))];
  const todo = [];
  for (const t of list) if (!(await isCached(t))) todo.push(t);
  return { total: list.length, todo, chars: todo.reduce((n, t) => n + t.length, 0) };
}

// Genera y guarda en caché las frases pendientes (2 en paralelo). onProgress({ done, fail, total }).
export async function prewarm(todo, onProgress) {
  let next = 0;
  let done = 0;
  let fail = 0;
  const worker = async () => {
    while (next < todo.length && !broken) {
      const t = todo[next++];
      try { await getAudio(t, false); done++; } catch (e) { fail++; console.warn('[voz]', e.message); }
      onProgress?.({ done, fail, total: todo.length });
    }
  };
  await Promise.all([worker(), worker()]);
  return { done, fail, total: todo.length, problem: broken };
}

export const clearVoiceCache = () => caches.delete(CACHE);
