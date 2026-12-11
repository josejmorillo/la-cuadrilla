// Recuento con monigotes: con 2, 3 y 4 equipos, pocos o muchos jugadores y distintas pantallas, nada se pisa
// ni se sale (pirámide de cada equipo, barras de la ronda, mejores/peores de la noche y suma final).
import { test, expect } from '@playwright/test';

const SIZES = [[1426, 724], [1280, 720], [1920, 1080], [1024, 768]];
const CASES = [[2, 4], [2, 8], [3, 6], [4, 8], [4, 3]];

for (const [w, h] of SIZES) {
  test(`recuento sin solapes a ${w}×${h}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/screen.html?net=local&room=LAYT');
    await page.waitForFunction(() => document.querySelector('#lobby.active'));
    const out = await page.evaluate(async (cases) => {
      const H = await import('/tests/tally-harness.js');
      const res = {};
      for (const [t, p] of cases) {
        const a = await H.run(t, p);
        const b = await H.run(t, p, true);
        const bad = [...Object.entries(a), ...Object.entries(b).map(([k, v]) => [`final-${k}`, v])].filter(([, v]) => v.length);
        if (bad.length) res[`${t}x${p}`] = Object.fromEntries(bad);
      }
      return res;
    }, CASES);
    expect(out).toEqual({});
  });
}
