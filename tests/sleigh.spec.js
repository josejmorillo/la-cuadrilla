// Ronda "Los Renos del Polvorón" en modo local: 1 pantalla + 2 móviles reales (uno por equipo) + bots
// hasta 3 por equipo. Los móviles pulsan su botón de pedo durante la carrera; se comprueba que la pantalla
// los recibe (contador de pedos en el resumen), que hay puntos y que el móvil muestra su resultado.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

test('ronda de renos: carrera simultánea, pedos desde el móvil y resumen', async ({ context }) => {
  test.setTimeout(150_000);
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=RENO&fast');

  const phones = [];
  for (const [name, team] of [['Ana', 0], ['Berto', 1]]) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/play.html?net=local&room=RENO');
    await page.fill('#nameIn', name);
    await page.locator('.team-btn').nth(team).click();
    await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
    phones.push({ page, name, team });
  }
  await expect(screen.locator('#fartMode')).toHaveValue('all'); // ajuste de sonido inyectado en el lobby
  await screen.click('#botsSeg [data-bots="3"]');
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(6);
  await screen.click('[data-round="sleigh"]');

  // Calentamiento: explicación en pantalla y botón de pedo en el móvil
  await screen.waitForSelector('#sleigh.active', { timeout: 20_000 });
  await screen.waitForSelector('#slInfo.on');
  for (const p of phones) await p.page.waitForSelector('#vSleigh.active');
  await expect(phones[0].page.locator('#spRole')).toContainText('Eres');
  await expect(phones[0].page.locator('.sp-btn')).toHaveCount(1);
  await phones[0].page.evaluate(() => window.__lcSleigh.hold(0, 600));
  await phones[0].page.waitForTimeout(300);
  await phones[0].page.screenshot({ path: `${SHOTS}/r0-mando.png` });
  await screen.screenshot({ path: `${SHOTS}/r0-explicacion.png` });

  // Carrera: los móviles mantienen pulsado 0,25-0,75 s cada 1,1 s
  await screen.waitForFunction(() => !document.querySelector('#slInfo.on'), null, { timeout: 30_000 });
  for (const p of phones) {
    await p.page.waitForFunction(() => window.__lcSleigh, null, { timeout: 10_000 });
    await p.page.evaluate(() => { window.__auto = setInterval(() => window.__lcSleigh?.hold(0, 250 + Math.random() * 500), 1100); });
  }
  await screen.waitForTimeout(6000);
  await screen.screenshot({ path: `${SHOTS}/r1-carrera.png` });
  await phones[1].page.screenshot({ path: `${SHOTS}/r1-mando-carrera.png` });

  // Resumen
  await screen.waitForSelector('#sleighSummary.active', { timeout: 90_000 });
  await expect(phones[0].page.locator('#msgSub')).toContainText('Tu pedo');
  await phones[0].page.screenshot({ path: `${SHOTS}/r2-mando-resumen.png` });
  await expect(screen.locator('.sl-card')).toHaveCount(2);
  await screen.waitForTimeout(1400);
  await screen.screenshot({ path: `${SHOTS}/r2-resumen.png` });
  const anaFarts = await screen.locator('.sl-farts span', { hasText: 'Ana' }).locator('b').textContent();
  expect(parseFloat(anaFarts.replace(',', '.'))).toBeGreaterThan(2); // segundos de pedo recibidos
  const pts = await screen.locator('.sl-pts span').evaluateAll((els) => els.map((e) => Number(e.dataset.v)));
  expect(pts.every((v) => v > 0)).toBe(true);
});
