// Ronda de dibujo (estilo ahorcado) en modo local: 1 pantalla + 4 móviles (2 + 2).
// Turnos alternos A1, B1, A2, B2; los compañeros escriben la frase; fallos restan; clasificación final.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { DRAW_PHRASES, contentKeys, checkGuess, isValidPhrase, maskHtml } from '../js/draw-words.js';
import { turnOrder, scoreTurn, rankPlayers } from '../js/round-draw.js';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

test('frases y validación: todas con 3 palabras, sin tildes ni artículos', () => {
  expect(DRAW_PHRASES.filter((p) => !isValidPhrase(p))).toEqual([]);
  const k = contentKeys('Un reno comiendo salchichas');
  expect(k).toEqual(['reno', 'comiendo', 'salchichas']);
  expect(checkGuess('RENO Comiendo salchichas', k)).toEqual([0, 1, 2]);
  expect(checkGuess('salchichas el reno', k)).toEqual([2, 0]); // orden libre, artículos ignorados
  expect(checkGuess('reno', k, [true, false, false])).toEqual([]); // ya acertada: no cuenta
  expect(checkGuess('salchicha', k)).toEqual([]); // exacto: el nº de letras está a la vista
  expect(contentKeys('Muñeco de nieve derritiéndose')).toEqual(['muneco', 'nieve', 'derritiendose']);
  expect(maskHtml('Papá Noel en calzonas').match(/<i /g)).toHaveLength(16);
});

test('orden alterno, puntos y clasificación', () => {
  const A = [['a1', {}], ['a2', {}], ['a3', {}]];
  const B = [['b1', {}], ['b2', {}]];
  expect(turnOrder([A, B, [['solo', {}]]]).map((t) => t.drawer[0])).toEqual(['a1', 'b1', 'a2', 'b2', 'a3', 'b1']);
  const rows = scoreTurn({ x: { found: [true, true, true], fails: 1, ms: 0 }, y: { found: [true, false, false], fails: 2 } },
    [['x', { name: 'X' }], ['y', { name: 'Y' }], ['z', { name: 'Z' }]], 60000);
  expect(rows.map((r) => r.pts)).toEqual([900, -200, 0]);
  const r = rankPlayers({ p: { pts: 500, fails: 2, ms: [] }, q: { pts: 500, fails: 0, ms: [] }, s: { pts: 900, fails: 9, ms: [] } });
  expect(r.map((x) => x.id)).toEqual(['s', 'q', 'p']);
});

test('ronda de dibujo: turnos alternos, escribir la frase, fallos, rendirse y clasificación', async ({ context }) => {
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=DRAW&fast');

  const plan = [{ name: 'Ana', team: 0 }, { name: 'Berto', team: 0 }, { name: 'Carla', team: 1 }, { name: 'Dani', team: 1 }];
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
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(4);
  await screen.click('[data-round="draw"]'); // botón "Probar ronda ✏️"

  const expected = ['Ana', 'Carla', 'Berto', 'Dani'];
  for (let t = 0; t < expected.length; t++) {
    await screen.waitForSelector('#draw.active');
    await expect(screen.locator('#drawWho')).toHaveText(expected[t]);
    const drawer = phones.find((p) => p.name === expected[t]);
    const mate = phones.find((p) => p.team === drawer.team && p !== drawer);
    const rival = phones.find((p) => p.team !== drawer.team);
    await drawer.page.waitForSelector('#vDraw.active', { timeout: 20_000 });
    const prompt = (await drawer.page.locator('#dpPrompt').innerText()).replace(/^Dibuja\s*/i, '').trim();
    await expect(screen.locator('#drawMask .mw:not(.stop)')).toHaveCount(3);
    await mate.page.waitForSelector('#vWatch.active');
    await expect(mate.page.locator('#wMask .mw:not(.stop)')).toHaveCount(3);
    await rival.page.waitForSelector('#vWatch.active');
    await expect(rival.page.locator('#wSub')).toContainText(prompt);
    await expect(rival.page.locator('#wForm')).toBeHidden();

    if (t === 0) {
      // fallo → bloqueo; luego una palabra suelta; luego la frase entera sin tildes
      await mate.page.fill('#wIn', 'zzzz');
      await mate.page.press('#wIn', 'Enter');
      await expect(mate.page.locator('#wFb')).toContainText('Nada');
      await expect(screen.locator('#drawGuessers')).toContainText('❌×1');
      await mate.page.waitForTimeout(2100);
      const first = contentKeys(prompt)[0];
      await mate.page.fill('#wIn', first);
      await mate.page.press('#wIn', 'Enter');
      await expect(mate.page.locator('#wFb')).toContainText('Te faltan 2');
      await expect(mate.page.locator('#wMask .mw.ok')).toHaveCount(1);
      await screen.screenshot({ path: `${SHOTS}/d1-dibujando.png` });
      await mate.page.screenshot({ path: `${SHOTS}/dm1-adivina.png` });
      await drawer.page.screenshot({ path: `${SHOTS}/dm1-lienzo.png` });
    }
    if (t === 2) {
      await drawer.page.click('#dpPass'); // Berto se rinde
    } else {
      await mate.page.fill('#wIn', plain(prompt).toUpperCase());
      await mate.page.press('#wIn', 'Enter');
      await expect(mate.page.locator('#wFb')).toContainText('Acertado');
    }
    await screen.waitForSelector('#drawStamp.on');
    await expect(screen.locator('#drawStamp')).toContainText(t === 2 ? 'SE RINDE' : 'PLENO');
    if (t === 0) {
      await screen.waitForSelector('#drawJoke p');
      await screen.screenshot({ path: `${SHOTS}/d2-resultado.png` });
      await expect(mate.page.locator('#msgText')).toContainText('Acertado');
      await mate.page.screenshot({ path: `${SHOTS}/dm2-resultado.png` });
    }
  }

  await screen.waitForSelector('#drawRank.active', { timeout: 30_000 });
  await expect(screen.locator('#rankBest li')).toHaveCount(2);
  await expect(screen.locator('#rankWorst li').first()).toContainText('Ana'); // solo el bonus de dibujante
  await screen.waitForSelector('#rankJoke p');
  await screen.screenshot({ path: `${SHOTS}/d3-clasificacion.png` });
  await expect(phones[0].page.locator('#msgText')).toContainText('paquete');
  await phones[0].page.screenshot({ path: `${SHOTS}/dm3-paquete.png` });

  await screen.waitForSelector('#final.active', { timeout: 40_000 });
  await expect(screen.locator('#winner')).not.toBeEmpty();
});

test('bots: 2 equipos de 3 simulados juegan la ronda de dibujo sola', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/screen.html?net=local&room=BOTS&fast&ronda=dibujo&bots=3');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(6);
  await expect(page.locator('.team-col li[data-id]').first()).toContainText('🤖');
  await page.click('#startBtn');
  await page.waitForSelector('#drawStamp.on', { timeout: 60_000 });
  await page.screenshot({ path: `${SHOTS}/b1-resultado-bots.png` });
  await page.waitForSelector('#drawRank.active', { timeout: 120_000 });
  await expect(page.locator('#rankBest li')).toHaveCount(3);
  await expect(page.locator('#rankWorst li')).toHaveCount(3);
  await page.waitForSelector('#rankJoke p');
  await page.screenshot({ path: `${SHOTS}/b2-clasificacion-bots.png` });
  await page.waitForSelector('#final.active', { timeout: 40_000 });
  await page.click('#againBtn');
  await page.click('[data-bots="0"]');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(0);
});
