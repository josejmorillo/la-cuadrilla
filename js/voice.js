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
  for (const [clean, tag] of tagged) if (out.includes(clean)) out = out.replace(clean, tag);
  return out;
}

// ---------- API + caché ----------
async function cacheUrl(text) {
  const data = new TextEncoder().encode(`${MODEL}|${voiceCfg.voiceId}|${voiceCfg.stability}|${text}`);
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
  return r.blob();
}

const inflight = new Map();
async function cachedBlob(text) {
  const hit = await (await caches.open(CACHE)).match(await cacheUrl(text));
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
  const cache = await caches.open(CACHE);
  return Boolean(await cache.match(await cacheUrl(text)));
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
  const hit = await cache.match(url);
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
    for (const p of list) {
      if (my !== token) return;
      const blob = cachedOnly ? await cachedBlob(ttsText(p)).catch(() => null) : null;
      if (my !== token) return;
      if (blob && (await play(blob, my))) continue;
      await fallback(stripTags(p));
    }
    return;
  }
  // se piden todas a la vez; se reproducen en orden
  const jobs = list.map((p) => getAudio(ttsText(p)).catch((e) => { console.warn('[voz]', e.message); return null; }));
  for (let i = 0; i < list.length; i++) {
    if (my !== token) return;
    const blob = await Promise.race([jobs[i], sleep(TIMEOUT).then(() => null)]);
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
