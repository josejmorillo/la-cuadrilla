// Ronda de dibujo en modo local: 1 pantalla + 3 móviles (2 + 1). Un dibujo por miembro.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

async function scribble(page) {
  const box = await page.locator('#dpCanvas').boundingBox();
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  await page.mouse.move(...at(0.3, 0.3));
  await page.mouse.down();
  for (const [fx, fy] of [[0.7, 0.3], [0.7, 0.7], [0.3, 0.7], [0.3, 0.3]]) await page.mouse.move(...at(fx, fy), { steps: 8 });
  await page.mouse.up();
  await page.mouse.move(...at(0.45, 0.45));
  await page.mouse.down();
  await page.mouse.move(...at(0.55, 0.55), { steps: 5 });
  await page.mouse.up();
}

test('ronda de dibujo: un dibujo por miembro, galería, culpable y puntuación', async ({ context }) => {
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=DRAW&fast');

  const plan = [{ name: 'Ana', team: 0 }, { name: 'Berto', team: 0 }, { name: 'Carla', team: 1 }];
  const phones = [];
  for (const p of plan) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    page.on('dialog', (d) => d.accept());
    await page.goto('/play.html?net=local&room=DRAW');
    await page.fill('#nameIn', p.name);
    await page.locator('.team-btn').nth(p.team).click();
    await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
    phones.push({ page, ...p });
  }
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(3);
  await screen.screenshot({ path: `${SHOTS}/0-lobby.png` });
  await screen.click('[data-round="draw"]'); // botón "Probar ronda ✏️"

  // Turnos esperados: Ana, Berto (Turrones) → Carla (Polvorones). Berto se rinde → culpable.
  const expected = ['Ana', 'Berto', 'Carla'];
  for (let t = 0; t < expected.length; t++) {
    await screen.waitForSelector('#draw.active');
    await expect(screen.locator('#drawWho')).toHaveText(expected[t]);
    const drawer = phones.find((p) => p.name === expected[t]);
    await drawer.page.waitForSelector('#vDraw.active', { timeout: 20_000 });
    await scribble(drawer.page);

    const rival = phones.find((p) => p.team !== drawer.team);
    await rival.page.waitForSelector('#vWatch.active');
    await expect(rival.page.locator('#wSub')).toContainText('tiene que dibujar a');
    const mate = phones.find((p) => p.team === drawer.team && p !== drawer);
    if (mate) await expect(mate.page.locator('#wSub')).not.toContainText('tiene que dibujar a');

    if (t === 0) {
      await screen.waitForTimeout(400);
      await screen.screenshot({ path: `${SHOTS}/d1-dibujando.png` });
      await drawer.page.screenshot({ path: `${SHOTS}/dm1-lienzo.png` });
      await rival.page.screenshot({ path: `${SHOTS}/dm2-rival.png` });
    }
    await drawer.page.click(expected[t] === 'Berto' ? '#dpPass' : '#dpOk');
    await screen.waitForSelector('#drawStamp.on');
    if (t === 0) {
      await screen.waitForSelector('#drawJoke p');
      await screen.screenshot({ path: `${SHOTS}/d2-acertado.png` });
    }
    if (t === 1) {
      await screen.waitForSelector('#drawSummary.active');
      await expect(screen.locator('#sumGallery .gal')).toHaveCount(2);
      await expect(screen.locator('#sumGallery .gal-pts')).toHaveCount(2);
      await screen.waitForSelector('#sumJoke p');
      await expect(screen.locator('.gal.culprit figcaption b')).toHaveText('Berto');
      await expect(phones[1].page.locator('#msgText')).toHaveText('¡Eres el culpable!');
      await screen.waitForTimeout(1200);
      await screen.screenshot({ path: `${SHOTS}/d3-galeria.png` });
      await phones[0].page.screenshot({ path: `${SHOTS}/dm3-resumen.png` });
    }
  }

  await screen.waitForSelector('#final.active', { timeout: 40_000 });
  await expect(screen.locator('#winner')).not.toBeEmpty();
});

test('bots: 2 equipos de 3 simulados juegan la ronda de dibujo sola', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/screen.html?net=local&room=BOTS&fast&ronda=dibujo&bots=3');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(6);
  await expect(page.locator('.team-col li[data-id]').first()).toContainText('🤖');
  await page.screenshot({ path: `${SHOTS}/b0-lobby-bots.png` });
  await page.click('#startBtn');
  for (let t = 0; t < 2; t++) {
    await page.waitForSelector('#drawSummary.active', { timeout: 60_000 });
    await expect(page.locator('#sumGallery .gal')).toHaveCount(3);
    await page.waitForSelector('.gal.culprit .culprit-stamp');
    await page.waitForSelector('#sumJoke p');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/b${t + 1}-resumen.png` });
    await page.waitForSelector('#drawSummary.active', { state: 'detached', timeout: 30_000 });
  }
  await page.waitForSelector('#final.active', { timeout: 40_000 });
  // quitar bots
  await page.click('#againBtn');
  await page.click('[data-bots="0"]');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(0);
});
