// Pérdida de conexión: el móvil tapa el mando con un aviso, la pantalla marca 📵 a quien se cae y
// la sala queda a la vista durante la partida. Cuando vuelve la red, todo se recupera solo.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

test('sin conexión: aviso en el móvil, 📵 en la pantalla y recuperación', async ({ context }) => {
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=CONX&fast');
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto('/play.html?net=local&room=CONX');
  await phone.fill('#nameIn', 'Ana');
  await phone.locator('.team-btn').nth(0).click();
  await expect(phone.locator('#msgText')).toHaveText('¡Estás dentro!');
  await expect(phone.locator('#meRoom')).toHaveText('SALA CONX');
  await expect(screen.locator('#roomCorner .rc-off')).toBeEmpty();

  await phone.evaluate(() => window.__lcSetOnline(false));
  await expect(phone.locator('#netOff')).toBeVisible({ timeout: 5000 });
  await expect(screen.locator('#roomCorner .rc-off')).toHaveText('📵 Sin conexión: Ana');
  await phone.screenshot({ path: `${SHOTS}/conexion-movil.png` });

  await phone.evaluate(() => window.__lcSetOnline(true));
  await expect(phone.locator('#netOff')).toBeHidden();
  await expect(screen.locator('#roomCorner .rc-off')).toBeEmpty(); // se vuelve a marcar sola al reconectar

  // en partida la sala sigue a la vista en la pantalla
  await screen.uncheck('#rDraw'); await screen.uncheck('#rMime'); await screen.uncheck('#rMusic'); await screen.uncheck('#rSleigh');
  await screen.click('#startBtn');
  await expect(screen.locator('#roomCorner .rc-room')).toBeVisible({ timeout: 15_000 });
  await expect(screen.locator('#roomCorner .rc-room')).toContainText('SALA CONX');
  await screen.screenshot({ path: `${SHOTS}/conexion-pantalla.png` });
});

test('mando sin sala: propone la última', async ({ context }) => {
  const phone = await context.newPage();
  await phone.goto('/play.html?net=local&room=ULTI');
  await phone.goto('/play.html?net=local');
  await expect(phone.locator('#roomIn')).toHaveValue('ULTI');
});
