// MÍMICA — ronda de mímica en modo local: frases válidas, móviles del mimo y de los que adivinan, bots y recuento.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { MIME_PHRASES } from '../js/mime-words.js';
import { DRAW_PHRASES, isValidPhrase, contentKeys } from '../js/draw-words.js';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

test('frases de mímica: 3 palabras que cuentan, sin repetir ni pisar las del dibujo', () => {
  expect(MIME_PHRASES.filter((p) => !isValidPhrase(p))).toEqual([]);
  expect(new Set(MIME_PHRASES).size).toBe(MIME_PHRASES.length);
  expect(MIME_PHRASES.filter((p) => DRAW_PHRASES.includes(p))).toEqual([]);
  expect(MIME_PHRASES.length).toBeGreaterThanOrEqual(60);
});

test('mímica con móviles: el mimo ve su frase y las palabras sacadas; el compañero adivina sin lienzo', async ({ context }) => {
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=MIMO&fast&ronda=mimica');
  const plan = [{ name: 'Ana', team: 0 }, { name: 'Berto', team: 0 }, { name: 'Carla', team: 1 }, { name: 'Dani', team: 1 }];
  const phones = [];
  for (const p of plan) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    page.on('dialog', (d) => d.accept());
    await page.goto('/play.html?net=local&room=MIMO');
    await page.fill('#nameIn', p.name);
    await page.locator('.team-btn').nth(p.team).click();
    await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
    phones.push({ page, ...p });
  }
  await screen.selectOption('#mimeTurns', '1');
  await screen.click('#startBtn');
  const [ana, berto, carla] = phones.map((p) => p.page);

  // turno 1: mímica de Ana (Turrones); Berto adivina; Carla (rival) ve la frase y no puede escribir
  await expect(screen.locator('#mime.active')).toBeVisible({ timeout: 20_000 });
  await expect(screen.locator('#mimeWho')).toHaveText('Ana');
  await expect(ana.locator('#msgText')).toHaveText('¡Te toca la mímica!');
  const prompt = await ana.locator('#msgSub b').first().innerText();
  await expect(ana.locator('#vMime.active')).toBeVisible({ timeout: 15_000 });
  await expect(berto.locator('#vWatch.active.mime')).toBeVisible();
  await expect(berto.locator('#wCanvas')).toBeHidden();
  await expect(carla.locator('#vWatch.rival')).toBeVisible();
  await expect(carla.locator('#wForm')).toBeHidden();
  await screen.screenshot({ path: `${SHOTS}/m1-mimica-pantalla.png` });
  await ana.screenshot({ path: `${SHOTS}/m2-mimica-mimo.png` });

  const keys = contentKeys(prompt);
  await berto.fill('#wIn', keys[0]);
  await berto.press('#wIn', 'Enter');
  await expect(berto.locator('#wFb')).toContainText('para ti');
  await expect(ana.locator('#mpMask .mw.ok')).toHaveCount(1); // el mimo ve que ya tienen la 1ª
  await berto.fill('#wIn', `${keys[1]} ${keys[2]}`);
  await berto.press('#wIn', 'Enter');
  await expect(screen.locator('#mimeStamp.on')).toContainText('¡COMPLETA!', { timeout: 10_000 });
  await expect(berto.locator('#msgText')).toContainText('3 palabras');
  await screen.screenshot({ path: `${SHOTS}/m3-mimica-resultado.png` });

  // turno 2: mímica de Carla; nadie acierta → al recuento con 🎭 en el título
  await expect(screen.locator('#mimeWho')).toHaveText('Carla', { timeout: 20_000 });
  await screen.waitForSelector('#tally.active', { timeout: 60_000 });
  await expect(screen.locator('#tKicker')).toContainText('🎭');
  await expect(screen.locator('.t-row')).toHaveCount(4, { timeout: 10_000 });
});

test('bots: la mímica sola con 2 equipos de 3, y suma al total', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/screen.html?net=local&room=MBOT&fast&ronda=mimica&bots=3');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(6);
  await page.click('#startBtn');
  await page.waitForSelector('#mimeStamp.on', { timeout: 60_000 });
  await page.waitForSelector('#tally.active', { timeout: 120_000 });
  await expect(page.locator('.t-row')).toHaveCount(6, { timeout: 10_000 });
  await page.waitForSelector('#final.active', { timeout: 60_000 });
});
