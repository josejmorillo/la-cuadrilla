// Espera a jugadores caídos antes de un turno de equipo, pausa manual (W) y «Volver como…» en el móvil.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

async function phone(context, room, name, team) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/play.html?net=local&room=${room}`);
  await page.fill('#nameIn', name);
  await page.locator('.team-btn').nth(team).click();
  await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
  return page;
}

test('dibujo: espera a quien se cae, vuelve con «Volver como» y sigue', async ({ context }) => {
  test.setTimeout(120_000);
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=PAUS&fast');
  const ana = await phone(context, 'PAUS', 'Ana', 0);
  await phone(context, 'PAUS', 'Berto', 0);
  const carla = await phone(context, 'PAUS', 'Carla', 1);
  await phone(context, 'PAUS', 'Dani', 1);

  // Ana cierra el navegador antes de empezar: su presencia se borra
  await ana.evaluate(() => window.__lcSetOnline(false));
  await ana.close();
  await expect(screen.locator('#roomCorner .rc-off')).toContainText('Ana');

  await screen.click('[data-round="draw"]'); // «Solo ✏️»
  await expect(screen.locator('#waitBox')).toBeVisible({ timeout: 30_000 });
  await expect(screen.locator('#waitTitle')).toHaveText('Esperando a Ana…');
  await expect(screen.locator('#roomCorner .rc-qr svg')).toBeVisible();
  await screen.screenshot({ path: `${SHOTS}/pausa-esperando.png` });

  // vuelve: abre el enlace de la sala y toca «Volver como Ana»
  await context.addInitScript(() => localStorage.setItem('lc-me', JSON.stringify({ room: 'PAUS', name: 'Ana', team: 0, at: Date.now() })));
  const ana2 = await context.newPage();
  await ana2.setViewportSize({ width: 390, height: 844 });
  await ana2.goto('/play.html?net=local&room=PAUS');
  await expect(ana2.locator('#backBtn')).toContainText('Volver como Ana');
  await ana2.screenshot({ path: `${SHOTS}/pausa-volver.png` });
  await ana2.click('#backBtn');
  await expect(ana2.locator('#vJoin')).toBeHidden();
  await expect(screen.locator('#waitBox')).toBeHidden({ timeout: 10_000 });
  await expect(screen.locator('#roomCorner .rc-off')).toBeEmpty();

  // pausa manual: W la pide; en el siguiente punto de espera se para y Espacio la quita
  await screen.keyboard.press('w');
  await expect(screen.locator('#waitTitle')).toHaveText('⏸️ PAUSA', { timeout: 60_000 });
  await screen.keyboard.press('Space');
  await expect(screen.locator('#waitBox')).toBeHidden();
  void carla;
});

test('index: botón para volver a la última sala', async ({ page }) => {
  await page.goto('/play.html?net=local&room=XXXX'); // para tener el mismo origen
  await page.evaluate(() => localStorage.setItem('lc-me', JSON.stringify({ room: 'ABCD', name: 'Jose', team: 1, at: Date.now() })));
  await page.goto('/index.html');
  await expect(page.locator('#back')).toHaveText('▶ Volver como Jose · sala ABCD');
  await expect(page.locator('#back')).toHaveAttribute('href', 'play.html?room=ABCD&auto=1');
});
