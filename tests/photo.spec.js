// Editor de la foto en el móvil: gestos con dos dedos (pellizco = tamaño, giro) sobre la foto y sobre el
// disfraz, y que el ajuste del disfraz se guarda para "🎭 Cambiar disfraz". Deja una hoja con todos los
// disfraces en test-results/shots/skins.png para revisarlos a ojo.
import { test, expect } from '@playwright/test';
import { SKINS } from '../js/photo-skins.js';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

// una "cara" de mentira para no depender de la cámara
const FACE = `(() => {
  const c = document.createElement('canvas'); c.width = c.height = 400;
  const g = c.getContext('2d');
  g.fillStyle = '#7fb3d5'; g.fillRect(0, 0, 400, 400);
  g.fillStyle = '#e9b98f'; g.beginPath(); g.ellipse(200, 215, 105, 135, 0, 0, 7); g.fill();
  g.fillStyle = '#222'; for (const x of [160, 240]) { g.beginPath(); g.arc(x, 190, 12, 0, 7); g.fill(); }
  g.strokeStyle = '#a33'; g.lineWidth = 8; g.beginPath(); g.arc(200, 260, 40, 0.2, Math.PI - 0.2); g.stroke();
  return c.toDataURL();
})()`;

// dos dedos que se separan y giran alrededor del centro del canvas
async function pinch(page, cdp, { grow = 1.6, turn = 30 } = {}) {
  const b = await page.locator('#phCanvas').boundingBox();
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const at = (r, a) => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  const touch = (type, r, a) => cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ ...at(r, a), id: 1 }, { ...at(r, a + Math.PI), id: 2 }],
  });
  const r0 = 50;
  await touch('touchStart', r0, 0);
  for (let k = 1; k <= 10; k++) await touch('touchMove', r0 * (1 + ((grow - 1) * k) / 10), ((turn * Math.PI) / 180) * (k / 10));
  await touch('touchEnd');
}

test('gestos: pellizcar y girar la foto y el disfraz', async ({ context }) => {
  const screen = await context.newPage();
  await screen.goto('/screen.html?net=local&room=FOTO&fast');
  const page = await context.newPage();
  await page.goto('/play.html?net=local&room=FOTO');
  await page.fill('#nameIn', 'Ana');
  await page.locator('.team-btn').first().click();
  await expect(page.locator('#msgText')).toHaveText('¡Estás dentro!');
  await page.evaluate(`window.__lcPhoto.load(${FACE})`);
  await expect(page.locator('#phEditor')).toBeVisible();
  const cdp = await context.newCDPSession(page);

  // la foto: dos dedos la agrandan y la giran
  await pinch(page, cdp, { grow: 1.6, turn: 30 });
  let st = await page.evaluate(() => window.__lcPhoto.state);
  expect(st.target).toBe('photo');
  expect(st.zoom).toBeGreaterThan(1.4);
  expect(st.rot).toBeGreaterThan(20);
  expect(st.fit.s).toBe(1);

  // el disfraz: se encoge y gira sin tocar la foto
  await page.click('#phTarget [data-t="skin"]');
  await pinch(page, cdp, { grow: 0.7, turn: -20 });
  st = await page.evaluate(() => window.__lcPhoto.state);
  expect(st.fit.s).toBeLessThan(0.8);
  expect(st.fit.r).toBeLessThan(-12);
  expect(st.zoom).toBeGreaterThan(1.4);
  await expect(page.locator('#phRot90')).toBeHidden(); // cuartos de vuelta, solo para la foto

  // el deslizador agranda el disfraz y «Recolocar» lo deja como estaba
  await page.locator('#phZoom').fill('1.8');
  expect((await page.evaluate(() => window.__lcPhoto.state)).fit.s).toBeCloseTo(1.8);
  await page.click('#phReset');
  expect((await page.evaluate(() => window.__lcPhoto.state)).fit).toEqual({ s: 1, x: 0, y: 0, r: 0 });

  // se guarda el ajuste del disfraz y vuelve al cambiar de disfraz
  await page.locator('#phZoom').fill('1.3');
  await page.evaluate(() => window.__lcPhoto.upload());
  await expect(page.locator('#phEditor')).toBeHidden();
  await expect(screen.locator('.team-col li[data-id] img')).toHaveCount(1);
  await page.evaluate(() => window.__lcPhoto.openReskin());
  await expect(page.locator('#phEditor')).toBeVisible();
  st = await page.evaluate(() => window.__lcPhoto.state);
  expect(st.fit.s).toBeCloseTo(1.3);
  expect(st.zoom).toBeGreaterThan(1.4);
});

test('hoja con todos los disfraces', async ({ page }) => {
  await page.goto('/index.html');
  await page.setViewportSize({ width: 1200, height: 700 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(async ({ ids, face }) => {
    const { drawSkin } = await import('/js/photo-skins.js');
    const im = new Image();
    await new Promise((r) => { im.onload = r; im.src = eval(face); });
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;background:#071a14;display:flex;flex-wrap:wrap;gap:10px;padding:10px';
    for (const id of ids) {
      const c = document.createElement('canvas');
      c.width = c.height = 180;
      c.style.cssText = 'border-radius:50%;border:4px solid #000';
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0, 180, 180);
      drawSkin(g, id, 180);
      document.body.append(c);
    }
  }, { ids: SKINS.map((s) => s.id), face: FACE });
  await page.screenshot({ path: 'test-results/shots/skins.png' });
  expect(errors).toEqual([]);
});
