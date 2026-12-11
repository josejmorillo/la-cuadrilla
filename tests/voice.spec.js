// Voz pro (ElevenLabs simulado): etiquetas de emoción, caché y respaldo con la voz del navegador.
import { test, expect } from '@playwright/test';

// WAV de 0,3 s de silencio (el navegador lo reproduce aunque llegue como audio/mpeg)
function silentWav(sec = 0.3, rate = 8000) {
  const n = Math.round(sec * rate);
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b;
}

// Config de voz en localStorage + speechSynthesis espiado (apunta lo que diría la voz del navegador)
async function setup(page, cfg) {
  await page.addInitScript((c) => {
    if (c) localStorage.setItem('lc-voice', JSON.stringify(c));
    window.__spoken = [];
    if (window.speechSynthesis) {
      speechSynthesis.speak = (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend?.(), 10); };
    }
  }, cfg);
}
const CFG = { key: 'test-key', voiceId: 'voz1', voiceName: 'Prueba', stability: 0, on: true };

test('etiquetas: se quitan para pantalla y se reponen para la API', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const v = await import('/js/voice.js');
    const clean = v.voiced('Nadie lo sabía. [sighs] Brindemos por la ignorancia colectiva. [laughs]');
    return { clean, tts: v.ttsText(`Primero esto. ${clean}`), plain: v.ttsText('Sin etiquetas.') };
  });
  expect(r.clean).toBe('Nadie lo sabía. Brindemos por la ignorancia colectiva.');
  expect(r.tts).toBe('Primero esto. Nadie lo sabía. [sighs] Brindemos por la ignorancia colectiva. [laughs]');
  expect(r.plain).toBe('Sin etiquetas.');
});

test('voz pro: pide a ElevenLabs con etiquetas, reproduce y la segunda vez sale de la caché', async ({ page }) => {
  const reqs = [];
  await page.route('https://api.elevenlabs.io/**', (route) => {
    const req = route.request();
    // el panel consulta los créditos al abrirse: no cuenta como petición de voz
    if (req.url().includes('/user/subscription')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"character_count":100,"character_limit":10000,"next_character_count_reset_unix":1767225600}' });
    reqs.push({ url: req.url(), key: req.headers()['xi-api-key'], body: req.postDataJSON() });
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentWav() });
  });
  await setup(page, CFG);
  await page.goto('/screen.html?net=local');
  await expect(page.locator('#voiceBtn')).toHaveClass(/on/);
  await expect(page.locator('#voiceState')).toHaveText('Voz pro ✓');
  await expect(page.locator('#voiceBtn')).toHaveAttribute('title', /Prueba/);

  await page.click('#voiceBtn');
  await expect(page.locator('#vCredits')).toContainText(/quedan 9.?900 de 10.000/);
  await page.click('#vTest');
  await expect.poll(() => reqs.length).toBe(1);
  expect(reqs[0].url).toContain('/text-to-speech/voz1');
  expect(reqs[0].key).toBe('test-key');
  expect(reqs[0].body.model_id).toBe('eleven_v3');
  expect(reqs[0].body.voice_settings.stability).toBe(0);
  expect(reqs[0].body.text).toContain('[sarcastic]');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__spoken)).toEqual([]); // ha sonado la voz pro, no la del navegador

  await page.click('#vTest');
  await page.waitForTimeout(800);
  expect(reqs.length).toBe(1); // de la caché
  expect(await page.evaluate(() => window.__spoken)).toEqual([]);
});

test('respaldo: clave rechazada → voz del navegador sin etiquetas y aviso en el panel', async ({ page }) => {
  await page.route('https://api.elevenlabs.io/**', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"detail":{"status":"invalid_api_key"}}' }));
  await setup(page, CFG);
  await page.goto('/screen.html?net=local');
  await page.click('#voiceBtn');
  await page.click('#vTest');
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(1);
  const said = await page.evaluate(() => window.__spoken[0]);
  expect(said).toContain('¡Bienvenidos a La Cuadrilla!');
  expect(said).not.toContain('[');
  await expect(page.locator('#voiceBtn')).not.toHaveClass(/on/);
});

test('voiceIdle: se resuelve al terminar de hablar y al cortar la voz', async ({ page }) => {
  await setup(page, null);
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const v = await import('/js/voice.js');
    let ended = false;
    const slow = () => new Promise((res) => setTimeout(res, 300));
    v.speakParts(['Uno.', 'Dos.'], slow);
    const t0 = performance.now();
    await v.voiceIdle().then(() => { ended = true; });
    const full = performance.now() - t0;
    v.speakParts('Larga.', () => new Promise(() => {})); // no acabaría nunca…
    const cut = v.voiceIdle();
    v.speakParts('Otra.', async () => {}); // …pero la siguiente frase la corta
    const wasCut = await Promise.race([cut.then(() => true), new Promise((res) => setTimeout(() => res(false), 1000))]);
    return { ended, full, wasCut };
  });
  expect(r.ended).toBe(true);
  expect(r.wasCut).toBe(true);
  expect(r.full).toBeGreaterThan(550);
});

test('sin configurar: todo sigue con la voz del navegador y no se llama a la API', async ({ page }) => {
  let calls = 0;
  await page.route('https://api.elevenlabs.io/**', (route) => { calls++; return route.abort(); });
  await setup(page, null);
  await page.goto('/screen.html?net=local');
  await expect(page.locator('#voiceBtn')).not.toHaveClass(/on/);
  await page.evaluate(async () => {
    const { speak } = await import('/js/sfx.js');
    speak(['[excited] Uno.', 'Dos.']);
  });
  await expect.poll(() => page.evaluate(() => window.__spoken)).toEqual(['Uno.', 'Dos.']);
  expect(calls).toBe(0);
});

test('frase con nombre y tiempo: trozos fijos y nombre con la voz pro (reutilizables), la cifra con la del navegador', async ({ page }) => {
  const texts = [];
  await page.route('https://api.elevenlabs.io/**', (route) => {
    texts.push(route.request().postDataJSON()?.text);
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentWav() });
  });
  await setup(page, CFG);
  await page.goto('/index.html');
  const tpl = '{n} ha contestado en {ms}. Ni había terminado de leer. [suspicious] Sospechoso.';
  const clean = await page.evaluate(async (t) => {
    const v = await import('/js/voice.js');
    const { speak } = await import('/js/sfx.js');
    const c = v.voicedTpl(t, { n: 'Helen', ms: '3 segundos' });
    await speak(c);
    await speak(v.voicedTpl(t, { n: 'Javi', ms: '7 segundos' })); // otro nombre: solo se genera «Javi»
    return c;
  }, tpl);
  expect(clean).toBe('Helen ha contestado en 3 segundos. Ni había terminado de leer. Sospechoso.');
  expect(texts).toEqual(expect.arrayContaining(['Helen', 'ha contestado en', 'Ni había terminado de leer. [suspicious] Sospechoso.', 'Javi']));
  expect(texts.length).toBe(4);
  expect(await page.evaluate(() => window.__spoken)).toEqual(['3 segundos', '7 segundos']);
});

test('frase con nombre ya generada entera antes (otra cuenta): se usa la caché y no se trocea', async ({ page }) => {
  const texts = [];
  await page.route('https://api.elevenlabs.io/**', (route) => {
    texts.push(route.request().postDataJSON()?.text);
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentWav() });
  });
  await setup(page, CFG);
  await page.goto('/index.html');
  await page.evaluate(async () => {
    const v = await import('/js/voice.js');
    const { speak } = await import('/js/sfx.js');
    const t = '{n} lo sabía antes de que existiera la pregunta.';
    const c = v.voicedTpl(t, { n: 'Marta' });
    v.preload([c]); // como la caché de antes: la frase entera
    await new Promise((r) => setTimeout(r, 600));
    await speak(c);
  });
  expect(texts).toEqual(['Marta lo sabía antes de que existiera la pregunta.']);
});

test('precalentar: desglose por prioridad y tope según los créditos que quedan', async ({ page }) => {
  const texts = [];
  await page.route('https://api.elevenlabs.io/**', (route) => {
    const req = route.request();
    if (req.url().includes('/user/subscription')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"character_count":8000,"character_limit":10000}' });
    texts.push(req.postDataJSON()?.text);
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentWav(0.05) });
  });
  await setup(page, CFG);
  await page.goto('/screen.html?net=local');
  let dialog = '';
  page.on('dialog', (d) => { dialog = d.message(); d.accept(); });
  await page.click('#voiceBtn');
  await page.click('#vWarm');
  await expect.poll(() => dialog).toContain('nombres y equipos');
  expect(dialog).toMatch(/Quedan 2\.?000 créditos/);
  expect(dialog).toContain('No cabe todo');
  await expect(page.locator('#vMsg')).toContainText('Listo', { timeout: 30000 });
  const chars = texts.reduce((n, t) => n + t.length, 0);
  expect(chars).toBeLessThanOrEqual(1200); // 2.000 − 800 de reserva
  expect(texts).toContain('Los Turrones'); // los nombres de equipo van antes que los trozos de chistes
});

test('preguntas: siempre con la voz del navegador, aunque estén en la caché', async ({ page }) => {
  const texts = [];
  await page.route('https://api.elevenlabs.io/**', (route) => {
    texts.push(route.request().postDataJSON()?.text);
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentWav() });
  });
  await setup(page, CFG);
  await page.goto('/index.html');
  await page.evaluate(async () => {
    const v = await import('/js/voice.js');
    const { speak } = await import('/js/sfx.js');
    v.browserVoiceFor(['¿Cuántos Reyes Magos hay?']);
    await speak('¿Cuántos Reyes Magos hay?');
    await speak('Esto sí, con voz pro.');
  });
  expect(texts).toEqual(['Esto sí, con voz pro.']);
  expect(await page.evaluate(() => window.__spoken)).toEqual(['¿Cuántos Reyes Magos hay?']);
});

test('mezcla de voces: al cambiar de voz, lo generado con la anterior sigue sonando y no se paga otra vez', async ({ page }) => {
  const texts = [];
  await page.route('https://api.elevenlabs.io/**', (route) => {
    texts.push(route.request().postDataJSON()?.text);
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentWav() });
  });
  await setup(page, CFG);
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const v = await import('/js/voice.js');
    const { speak } = await import('/js/sfx.js');
    await speak('Frase de la voz antigua.'); // se genera con voz1
    v.saveVoiceCfg({ voiceId: 'voz2', key: 'clave-nueva' }); // cuenta y voz nuevas
    await speak('Frase de la voz antigua.'); // sale de la caché de voz1
    await speak('Frase nueva.'); // se genera con voz2
    const pend = await v.voicePending(['Frase de la voz antigua.', 'Frase nueva.', 'Otra pendiente.']);
    return { legacy: v.voiceCfg.legacy, pend: pend.todo };
  });
  expect(texts).toEqual(['Frase de la voz antigua.', 'Frase nueva.']);
  expect(r.legacy).toEqual([{ voiceId: 'voz1', stability: 0 }]);
  expect(r.pend).toEqual(['Otra pendiente.']);
});
