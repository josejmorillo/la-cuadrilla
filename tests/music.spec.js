// Ronda de música (La Orquesta) en modo local: 1 pantalla + 3 móviles.
// Ana toca su partitura con un retraso fijo de 90 ms (la calibración debe absorberlo), Berto aporrea sin
// parar y Carla (sola en su equipo) no toca nada. Se comprueba puntuación, premios y vistas.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

// Programa los toques dentro de la página del móvil (hora común vía el gancho window.__lcMusic).
async function autoplay(page, mode) {
  await page.waitForFunction(() => window.__lcMusic, null, { timeout: 30_000 });
  await page.evaluate((mode) => {
    const m = window.__lcMusic;
    const at = (t) => setTimeout(() => m.tap(), Math.max(0, m.startAt + t - m.now()));
    const last = m.chart[m.chart.length - 1].t;
    if (mode === 'good') m.chart.forEach((n) => at(n.t + 90 + (Math.random() - 0.5) * 30));
    if (mode === 'spam') for (let t = m.chart[0].t; t < last; t += 131) at(t);
  }, mode);
}

test('ronda de música: calibración, puntuación, repetición y premios', async ({ context }) => {
  test.setTimeout(180_000);
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=MUSI&fast');

  const plan = [{ name: 'Ana', team: 0, mode: 'good' }, { name: 'Berto', team: 0, mode: 'spam' }, { name: 'Carla', team: 1, mode: 'none' }];
  const phones = [];
  for (const p of plan) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/play.html?net=local&room=MUSI');
    await page.fill('#nameIn', p.name);
    await page.locator('.team-btn').nth(p.team).click();
    await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
    phones.push({ page, ...p });
  }
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(3);
  await screen.click('[data-round="music"]');

  // Explicación con demo antes del primer equipo
  await screen.waitForSelector('#musicInfo.on', { timeout: 20_000 });
  await expect(phones[0].page.locator('#msgText')).toHaveText('Mira la pantalla');
  await screen.waitForTimeout(2600);
  await screen.screenshot({ path: `${SHOTS}/m0-explicacion.png` });

  // Turno 1: Turrones (Ana + Berto)
  await screen.waitForSelector('#music.active', { timeout: 20_000 });
  await phones[0].page.waitForSelector('#vMusic.active');
  await expect(phones[0].page.locator('#mpStatus .mp-big')).toContainText('pantalla');
  await expect(phones[2].page.locator('#msgText')).toContainText('La orquesta de');
  await phones[0].page.screenshot({ path: `${SHOTS}/mm0-instrumento.png` });
  await Promise.all([autoplay(phones[0].page, 'good'), autoplay(phones[1].page, 'spam')]);
  await screen.waitForSelector('.music-over.on');
  await screen.waitForTimeout(4500);
  await expect(screen.locator('#musicOver')).toContainText('NO PUNTÚA');
  await screen.screenshot({ path: `${SHOTS}/m1-calentamiento.png` });
  await phones[0].page.screenshot({ path: `${SHOTS}/mm1-calentamiento.png` });
  await screen.waitForTimeout(7000);
  await screen.screenshot({ path: `${SHOTS}/m1-orquesta.png` });
  await phones[0].page.screenshot({ path: `${SHOTS}/mm1-tocando.png` });
  await phones[1].page.screenshot({ path: `${SHOTS}/mm1-aporreando.png` });

  await screen.waitForSelector('#musicSummary.active', { timeout: 60_000 });
  await expect(screen.locator('#msCards .mcard')).toHaveCount(2);
  await screen.waitForSelector('.m-award');
  await screen.waitForTimeout(400); await expect(screen.locator('#msJoke p')).toHaveCount(0); // con voz: chiste solo hablado
  await screen.waitForTimeout(1500);
  await screen.screenshot({ path: `${SHOTS}/m2-veredicto.png` });
  const pct = async (name) => Number(await screen.locator('.mcard', { hasText: name }).locator('.m-pct b').getAttribute('data-v'));
  const ana = await pct('Ana');
  const berto = await pct('Berto');
  expect(ana).toBeGreaterThanOrEqual(80); // 90 ms de retraso fijo: la calibración lo descuenta
  expect(berto).toBeLessThan(ana);
  await expect(screen.locator('.mcard.gold .m-name')).toContainText('Ana');
  await expect(phones[0].page.locator('#msgText')).toHaveText('Metrónomo humano');
  await expect(phones[1].page.locator('#msgText')).toContainText(/Aporreador|Desafinado/);
  await phones[1].page.screenshot({ path: `${SHOTS}/mm2-veredicto.png` });

  // Turno 2: Polvorones (Carla no toca)
  await screen.waitForSelector('#music.active', { timeout: 30_000 });
  await phones[2].page.waitForSelector('#vMusic.active', { timeout: 20_000 });
  await screen.waitForSelector('#musicSummary.active', { timeout: 60_000 });
  await expect(screen.locator('#msCards .mcard')).toHaveCount(1);
  expect(await pct('Carla')).toBe(0);

  await screen.waitForSelector('#tally.active', { timeout: 30_000 });
  await screen.waitForSelector('#final.active', { timeout: 30_000 });
  const scores = await screen.locator('.fs b').allTextContents();
  expect(Math.max(...scores.map(Number))).toBeGreaterThan(0); // el ganador suma (el podio pone a los perdedores a los lados)
  await screen.screenshot({ path: `${SHOTS}/m3-final.png` });
});

test('bots: 2 equipos de 5 simulados tocan la ronda de música sola', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/screen.html?net=local&room=BMUS&fast&ronda=musica&bots=5');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(10);
  await page.click('#startBtn');
  for (let t = 0; t < 2; t++) {
    if (t === 0) { await page.waitForSelector('.music-over.on'); await page.waitForTimeout(12_000); await page.screenshot({ path: `${SHOTS}/mb0-orquesta5.png` }); }
    await page.waitForSelector('#musicSummary.active', { timeout: 60_000 });
    await expect(page.locator('#msCards .mcard')).toHaveCount(5);
    await page.waitForSelector('.m-award');
    await page.waitForTimeout(400); await expect(page.locator('#msJoke p')).toHaveCount(0); // con voz: chiste solo hablado
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/mb${t + 1}-bots.png` });
    await page.waitForSelector('#musicSummary.active', { state: 'detached', timeout: 30_000 });
  }
  await page.waitForSelector('#final.active', { timeout: 30_000 });
});
