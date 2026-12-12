// Quien cierra la pestaña sin querer recupera su sitio entrando con el mismo nombre.
import { test, expect } from '@playwright/test';

async function joinAs(context, room, name, team) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/play.html?net=local&room=${room}`);
  await page.fill('#nameIn', name);
  await page.locator('.team-btn').nth(team).click();
  return page;
}

test('recuperar el sitio: en el lobby y con la partida empezada', async ({ context }) => {
  const screen = await context.newPage();
  await screen.goto('/screen.html?net=local&room=VUEL&fast');
  const ana = await joinAs(context, 'VUEL', 'Ana', 0);
  await expect(ana.locator('#msgText')).toHaveText('¡Estás dentro!');
  await joinAs(context, 'VUEL', 'Berto', 1);
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(2);

  // se le cierra la pestaña y vuelve escribiendo "ana" y eligiendo el otro equipo (en el lobby, puede cambiar)
  await ana.close();
  const ana2 = await joinAs(context, 'VUEL', 'ana', 1);
  await expect(ana2.locator('#msgText')).toHaveText('¡Estás dentro!');
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(2); // no aparece duplicada
  await expect(screen.locator('.team-col').nth(1)).toContainText('ana');

  // con la partida empezada: vuelve a su equipo y sigue jugando
  await screen.uncheck('#rDraw'); await screen.uncheck('#rMime'); /* MÍMICA */ await screen.uncheck('#rMusic'); await screen.uncheck('#rSleigh');
  await screen.click('#startBtn');
  await ana2.waitForSelector('#vAnswer.active', { timeout: 20_000 });
  await ana2.close();
  const ana3 = await joinAs(context, 'VUEL', 'Ana', 0);
  await expect(ana3.locator('#vJoin')).toBeHidden({ timeout: 15_000 });
  await ana3.waitForSelector('#vAnswer.active', { timeout: 20_000 });
  await expect(screen.locator('#answered .dot')).toHaveCount(2); // siguen siendo 2 jugadores, no 3
  await ana3.locator('.pad-btn').first().click();
  await expect(screen.locator('#answered .dot.yes', { hasText: 'Ana' })).toHaveCount(1); // su respuesta cuenta
});

test('bots ×5: cinco por equipo', async ({ page }) => {
  await page.goto('/screen.html?net=local&room=CINC&fast');
  await page.click('[data-teams="3"]');
  await page.click('#botsSeg [data-bots="5"]');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(15);
  await page.click('#botsSeg [data-bots="8"]');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(24);
});
