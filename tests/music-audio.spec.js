// Muestras de la ronda de música: cargan todas, se decodifican y el golpe empieza al instante.
import { test, expect } from '@playwright/test';

test('muestras de sonido: percusión y canción cargan sin retraso inicial', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const { createMusicAudio } = await import('/js/music-audio.js');
    const phone = createMusicAudio();
    const screen = createMusicAudio({ song: true });
    await Promise.all([phone.loaded, screen.loaded]);
    const t0 = performance.now();
    phone.hit('pandereta'); phone.hit('castanuelas'); phone.hit('zambomba');
    return { phone: phone.info(), screen: screen.info(), hitMs: performance.now() - t0 };
  });
  expect(Object.keys(r.phone).sort()).toEqual(['botella', 'cascabeles', 'castanuelas', 'pandereta', 'triangulo', 'zambomba']);
  expect(Object.keys(r.screen).length).toBe(6 + 10 + 3 + 8);
  // relleno del mp3 saltado: nunca más de 60 ms (si no, el sonido llegaría tarde respecto al toque)
  for (const ms of Object.values(r.screen)) expect(ms).toBeLessThan(60);
  expect(r.hitMs).toBeLessThan(20);
  console.log('relleno saltado (ms):', JSON.stringify(r.screen), 'hit():', r.hitMs.toFixed(2), 'ms');
});
