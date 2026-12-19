// Ronda "La Carrera de las Campanas" en modo local: 1 pantalla + 2 móviles + bots hasta 3 por equipo.
// Ana repite bien todos los patrones (y muy rápido) → llega a la meta y queda 1ª. Berto falla dos veces:
// la 1ª pierde una vida (marca con su foto), la 2ª se estrella (cuneta) y su móvil lo dice. Al final, clasificación en la pantalla.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

test('ronda de campanas: patrón, estrellados y clasificación', async ({ context }) => {
  test.setTimeout(150_000);
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=CAMP&fast');

  const phones = [];
  for (const [name, team] of [['Ana', 0], ['Berto', 1]]) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/play.html?net=local&room=CAMP');
    await page.fill('#nameIn', name);
    await page.locator('.team-btn').nth(team).click();
    await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
    phones.push(page);
  }
  const [ana, berto] = phones;
  await screen.click('#botsSeg [data-bots="3"]');
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(6);
  await screen.click('[data-round="bells"]');

  await screen.waitForSelector('#bells.active', { timeout: 20_000 });
  await ana.waitForSelector('#vBells.active');
  await expect(ana.locator('.bp-bell')).toHaveCount(4);
  await ana.evaluate(() => window.__lcBells.tap(2)); // probar campanas
  await screen.screenshot({ path: `${SHOTS}/b0-explicacion.png` });

  // Hito 1: Ana bien, Berto mal
  const playKey = (page, prev) => page.waitForFunction((p) => {
    const s = window.__lcBells?.state();
    return s?.phase === 'bells-play' && s.key !== p ? s.key : null;
  }, prev, { timeout: 30_000 }).then((h) => h.jsonValue());
  const repeat = (page, wrong = false) => page.evaluate((w) => {
    const seq = Object.values(window.__lcBells.state().pat);
    seq.forEach((b, j) => window.__lcBells.tap(w && j === 0 ? (b + 1) % 4 : b));
  }, wrong);

  // Patrón 1: Ana bien, Berto mal → pierde una vida y deja su marca
  let key = await playKey(ana, null);
  await screen.screenshot({ path: `${SHOTS}/b1-turno.png` });
  await repeat(ana);
  await playKey(berto, null);
  await repeat(berto, true);
  await expect(berto.locator('#msgText')).toHaveText('¡Pierdes una vida!', { timeout: 20_000 });
  await expect(screen.locator('.bl-pin').first()).toBeVisible();

  // Patrón 2: Berto vuelve a fallar → sin vidas, se estrella
  key = await playKey(ana, key);
  await repeat(ana);
  await playKey(berto, null);
  await repeat(berto, true);
  await expect(berto.locator('#msgText')).toHaveText('¡Te has estrellado!', { timeout: 20_000 });
  await expect(screen.locator('#blRunners .bl-run.dead').first()).toBeVisible();
  await screen.waitForTimeout(800);
  await screen.screenshot({ path: `${SHOTS}/b2-estrellado.png` });

  // Resto: Ana siempre bien
  for (let k = 2; k < 5; k++) {
    key = await playKey(ana, key);
    await repeat(ana);
  }
  await screen.waitForSelector('#bellsSummary.active', { timeout: 40_000 });
  await expect(screen.locator('#blRank li').first()).toContainText('Ana');
  await expect(screen.locator('#blRank li').first()).toContainText('META');
  await screen.screenshot({ path: `${SHOTS}/b3-clasificacion.png` });
  await expect(ana.locator('#msgText')).toHaveText(/^1º de/, { timeout: 10_000 });
});
