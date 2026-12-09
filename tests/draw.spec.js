// Ronda de dibujo (estilo ahorcado) en modo local: 1 pantalla + 4 móviles (2 + 2).
// Turnos alternos A1, B1, A2, B2; los compañeros escriben la frase; fallos restan; clasificación final.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { DRAW_PHRASES, contentKeys, checkGuess, classifyGuess, isValidPhrase, maskHtml } from '../js/draw-words.js';
import { turnOrder, ingest, scoreTurn, rankPlayers } from '../js/round-draw.js';

const SHOTS = 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

test('frases y validación: todas con 3 palabras, sin tildes ni artículos', () => {
  expect(DRAW_PHRASES.filter((p) => !isValidPhrase(p))).toEqual([]);
  const k = contentKeys('Un reno comiendo salchichas');
  expect(k).toEqual(['reno', 'comiendo', 'salchichas']);
  expect(checkGuess('RENO Comiendo salchichas', k)).toEqual([0, 1, 2]);
  expect(checkGuess('salchichas el reno', k)).toEqual([2, 0]); // orden libre, artículos ignorados
  expect(classifyGuess('reno', k, { 0: true })).toEqual({ got: [], dup: true }); // ya la tiene el equipo: no es fallo
  expect(classifyGuess('salchicha', k)).toEqual({ got: [], dup: false }); // exacto: el nº de letras está a la vista
  expect(contentKeys('Muñeco de nieve derritiéndose')).toEqual(['muneco', 'nieve', 'derritiendose']);
  expect(maskHtml('Papá Noel en calzonas').match(/<i /g)).toHaveLength(16);
});

test('orden alterno, palabra para el primero, fallos y clasificación', () => {
  const A = [['a1', {}], ['a2', {}], ['a3', {}]];
  const B = [['b1', {}], ['b2', {}]];
  expect(turnOrder([A, B, [['solo', {}]]]).map((t) => t.drawer[0])).toEqual(['a1', 'b1', 'a2', 'b2', 'a3', 'b1']);
  const st = { words: {}, fails: {} };
  // x e y aciertan la palabra 0 a la vez: gana el más rápido; y falla dos veces
  let ev = ingest({ x: { found: { 0: 3000 } }, y: { found: { 0: 2000, 1: 5000 }, fails: 2, lastFail: 'pato' } }, st, ['x', 'y', 'z'], 60000);
  expect(ev.map((e) => `${e.t}:${e.id}`)).toEqual(['word:y', 'word:y', 'fail:y', 'fail:y']);
  ev = ingest({ x: { found: { 0: 3000, 2: 9000 } }, y: { found: { 0: 2000, 1: 5000 }, fails: 2 } }, st, ['x', 'y', 'z'], 60000);
  expect(ev).toEqual([{ t: 'word', id: 'x', j: 2, ms: 9000 }]); // solo lo nuevo
  const rows = scoreTurn(st, [['x', { name: 'X' }], ['y', { name: 'Y' }], ['z', { name: 'Z' }]], 60000);
  expect(rows.map((r) => [r.words, r.fails, r.pts])).toEqual([[1, 0, 270], [2, 2, 293 + 283 - 100], [0, 0, 0]]);
  const r = rankPlayers({ p: { pts: 500, fails: 2, ms: [] }, q: { pts: 500, fails: 0, ms: [] }, s: { pts: 900, fails: 9, ms: [] } });
  expect(r.map((x) => x.id)).toEqual(['s', 'q', 'p']);
});

async function send(page, text) {
  await page.fill('#wIn', text);
  await page.press('#wIn', 'Enter');
}

test('ronda de dibujo: palabras compartidas, avisos, fallos, rendirse y clasificación', async ({ context }) => {
  const screen = await context.newPage();
  await screen.setViewportSize({ width: 1280, height: 720 });
  await screen.goto('/screen.html?net=local&room=DRAW&fast');

  const plan = [{ name: 'Ana', team: 0 }, { name: 'Berto', team: 0 }, { name: 'Eva', team: 0 }, { name: 'Carla', team: 1 }, { name: 'Dani', team: 1 }];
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
  const ph = (n) => phones.find((p) => p.name === n).page;
  await expect(screen.locator('.team-col li[data-id]')).toHaveCount(5);
  await screen.click('[data-round="draw"]'); // botón "Probar ronda ✏️"

  // A1, B1, A2, B2, A3, B1 (el equipo pequeño repite)
  const expected = ['Ana', 'Carla', 'Berto', 'Dani', 'Eva', 'Carla'];
  for (let t = 0; t < expected.length; t++) {
    await screen.waitForSelector('#draw.active');
    await expect(screen.locator('#drawWho')).toHaveText(expected[t]);
    const drawer = phones.find((p) => p.name === expected[t]);
    const mates = phones.filter((p) => p.team === drawer.team && p !== drawer);
    const rival = phones.find((p) => p.team !== drawer.team);
    await drawer.page.waitForSelector('#vDraw.active', { timeout: 20_000 });
    const prompt = (await drawer.page.locator('#dpPrompt').innerText()).replace(/^Dibuja\s*/i, '').trim();
    const keys = contentKeys(prompt);
    await expect(drawer.page.locator('#dpTimer')).toContainText('⏱');
    await mates[0].page.waitForSelector('#vWatch.active');
    await rival.page.waitForSelector('#vWatch.active');
    await expect(rival.page.locator('#wSub')).toContainText(prompt);
    await expect(rival.page.locator('#wForm')).toBeHidden();

    if (t === 0) {
      const [berto, eva] = [ph('Berto'), ph('Eva')];
      // Berto falla → todo el equipo se entera
      await send(berto, 'zzzz');
      await expect(berto.locator('#wFb')).toContainText('Nada');
      await expect(eva.locator('#pToast .toast.fail')).toBeVisible();
      await expect(screen.locator('#drawGuessers')).toContainText('❌×1');
      // Eva saca la primera palabra → se rellena para Berto y para el rival, con aviso
      await send(eva, keys[0]);
      await expect(eva.locator('#wFb')).toContainText('para ti');
      await expect(berto.locator('#wMask .mw.ok')).toHaveCount(1);
      await expect(berto.locator('#pToast .toast.word')).toContainText('Eva');
      await expect(rival.page.locator('#wMask .mw.ok')).toHaveCount(1);
      await expect(screen.locator('#drawMask .mw.ok')).toHaveCount(1);
      await screen.waitForTimeout(300);
      await screen.screenshot({ path: `${SHOTS}/d1-dibujando.png` });
      await berto.screenshot({ path: `${SHOTS}/dm1-aviso.png` });
      await drawer.page.screenshot({ path: `${SHOTS}/dm1-lienzo.png` });
      // Berto repite la de Eva: no es fallo
      await berto.waitForTimeout(2100);
      await send(berto, keys[0]);
      await expect(berto.locator('#wFb')).toContainText('ya la tenéis');
      await send(berto, `${keys[1]} ${keys[2]}`);
      await expect(berto.locator('#wFb')).toContainText('Frase completa');
    } else if (t === 2) {
      await drawer.page.click('#dpPass'); // Berto se rinde
    } else {
      await send(mates[0].page, plain(prompt).toUpperCase());
      await expect(mates[0].page.locator('#wFb')).toContainText('Frase completa');
    }
    await screen.waitForSelector('#drawStamp.on');
    await expect(screen.locator('#drawStamp')).toContainText(t === 2 ? 'SE RINDE' : 'COMPLETA');
    if (t === 0) {
      await screen.waitForTimeout(400); await expect(screen.locator('#drawJoke p')).toHaveCount(0); // con voz: chiste solo hablado
      await expect(screen.locator('#drawGuessers li', { hasText: 'Eva' })).toContainText('🟩×1');
      await expect(screen.locator('#drawGuessers li', { hasText: 'Berto' })).toContainText('🟩×2');
      await screen.screenshot({ path: `${SHOTS}/d2-resultado.png` });
      await ph('Berto').screenshot({ path: `${SHOTS}/dm2-resultado.png` });
    }
  }

  await screen.waitForSelector('#drawRank.active', { timeout: 30_000 });
  await expect(screen.locator('#rankBest li').first()).toContainText('Dani');
  await screen.waitForTimeout(400); await expect(screen.locator('#rankJoke p')).toHaveCount(0); // con voz: chiste solo hablado
  await screen.screenshot({ path: `${SHOTS}/d3-clasificacion.png` });
  await expect(ph('Dani').locator('#msgText')).toContainText('mejor');

  await screen.waitForSelector('#final.active', { timeout: 40_000 });
  await expect(screen.locator('#winner')).not.toBeEmpty();
});

test('Esc dos veces: corta la partida y vuelve al lobby con los mismos jugadores', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/screen.html?net=local&room=ESCA&fast&ronda=dibujo&bots=2');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(4);
  await page.click('#startBtn');
  await page.waitForSelector('#draw.active', { timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.esc-hint')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForSelector('#lobby.active', { timeout: 15_000 });
  await expect(page).toHaveURL(/room=ESCA/);
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(4);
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
  await page.waitForTimeout(400); await expect(page.locator('#rankJoke p')).toHaveCount(0); // con voz: chiste solo hablado
  await page.screenshot({ path: `${SHOTS}/b2-clasificacion-bots.png` });
  await page.waitForSelector('#final.active', { timeout: 40_000 });
  await page.click('#againBtn');
  await page.click('[data-bots="0"]');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(0);
});

test('prueba rápida: 1 dibujo por equipo → solo 2 turnos', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/screen.html?net=local&room=RAPI&fast&ronda=dibujo&bots=3');
  await expect(page.locator('.team-col li[data-id]')).toHaveCount(6);
  await page.selectOption('#drawTurns', '1');
  await page.click('#startBtn');
  await expect(page.locator('#drawTeam .turn-n')).toHaveText('Dibujo 1 / 2', { timeout: 30_000 });
  await page.waitForSelector('#drawRank.active', { timeout: 60_000 });
});
