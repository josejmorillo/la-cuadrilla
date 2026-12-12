// Partida completa en modo local: 1 pantalla + 3 móviles en el mismo navegador.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';

const questions = JSON.parse(readFileSync(new URL('../data/ejemplo.json', import.meta.url)));
const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

test('partida completa: el equipo que acierta más rápido gana', async ({ context }) => {
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=TEST&fast');
  await expect(screen.locator('#roomCode')).toHaveText('TEST');

  // A (Turrones) acierta, B (Turrones) falla, C (Polvorones) acierta → Polvorones tienen mejor media
  const plan = [
    { name: 'Ana', team: 0, right: true },
    { name: 'Berto', team: 0, right: false },
    { name: 'Carla', team: 1, right: true },
  ];
  const phones = [];
  for (const p of plan) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/play.html?net=local&room=TEST');
    await page.fill('#nameIn', p.name);
    await page.locator('.team-btn').nth(p.team).click();
    await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
    phones.push({ page, ...p });
  }
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(3);
  await screen.screenshot({ path: `${SHOTS}/1-lobby.png` });
  await phones[0].page.screenshot({ path: `${SHOTS}/m1-dentro.png` });

  await screen.uncheck('#rDraw'); // este test cubre solo la ronda de preguntas
  await screen.uncheck('#rMime'); // MÍMICA
  await screen.uncheck('#rMusic');
  await screen.uncheck('#rSleigh');
  await screen.click('#startBtn');

  const playerLoop = async ({ page, right }, idx) => {
    for (let i = 0; i < questions.length; i++) {
      await page.waitForSelector('#vAnswer.active .pad-btn', { timeout: 20_000 });
      if (idx === 0 && i === 0) await page.screenshot({ path: `${SHOTS}/m2-respuestas.png` });
      const good = questions[i].options[questions[i].correct];
      const btn = right
        ? page.locator('.pad-btn', { has: page.locator('.txt', { hasText: good }) }).first()
        : page.locator('.pad-btn').filter({ hasNot: page.locator('.txt', { hasText: good }) }).first();
      await btn.click();
      await page.waitForSelector('#vAnswer.active', { state: 'hidden' });
    }
  };
  const shotsLoop = async () => {
    await screen.waitForSelector('.ans');
    await screen.screenshot({ path: `${SHOTS}/2-pregunta.png` });
    await screen.waitForSelector('.ans.win');
    await screen.waitForTimeout(500);
    await screen.screenshot({ path: `${SHOTS}/3-revelacion.png` });
    await expect(phones[0].page.locator('#rvList li')).toHaveCount(3);
    await expect(phones[1].page.locator('#rvList li.me')).toContainText('❌');
    await phones[1].page.waitForSelector('.rv-jokes p');
    await phones[1].page.screenshot({ path: `${SHOTS}/m3-ranking.png` });
    // con voz activada el chiste solo se dice: sin bocadillo de texto en pantalla
    await expect(phones[1].page.locator('.rv-jokes p')).toHaveCount(1); // un solo chiste por pregunta
    await expect(screen.locator('#joke p')).toHaveCount(0);
    // marcador cada 3 preguntas, con el ranking de inútiles al lado de las barras
    await screen.waitForSelector('#board.active', { timeout: 40_000 });
    await expect(screen.locator('#qCounter')).toHaveText(/Pregunta 3 \//);
    await expect(screen.locator('#useless .u-row')).toHaveCount(3);
    await expect(screen.locator('#useless .u-row').first()).toContainText('Berto'); // el que falla todo, el peor
    await expect(screen.locator('#boardJoke p')).toHaveCount(0);
    await screen.screenshot({ path: `${SHOTS}/4-marcador.png` });
    await phones[0].page.screenshot({ path: `${SHOTS}/m4-marcador.png` });
  };
  await Promise.all([...phones.map(playerLoop), shotsLoop()]);

  await screen.waitForSelector('#final.active', { timeout: 30_000 });
  await expect(screen.locator('#winner')).toContainText('Polvorones');
  // Carla acierta todas → mínimo 10 puntos por pregunta; si se pierden respuestas, el test lo detecta
  const polv = Number(await screen.locator('.fs', { hasText: 'Polvorones' }).locator('b').textContent());
  expect(polv).toBeGreaterThanOrEqual(questions.length * 10);
  await screen.waitForTimeout(800);
  await screen.screenshot({ path: `${SHOTS}/5-final.png` });
  await expect(phones[2].page.locator('#msgText')).toHaveText('¡CAMPEONES!');
  await expect(phones[0].page.locator('#msgText')).toHaveText('Otra vez será');
  await phones[2].page.screenshot({ path: `${SHOTS}/m4-campeones.png` });
});
