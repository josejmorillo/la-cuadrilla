// Recorrido difícil de los renos (horquillas): geometría válida y el piloto automático llega a la meta.
import { test, expect } from '@playwright/test';
import * as M from '../js/sleigh-core.js';
import { songFor, buildChart, INSTRUMENTS } from '../js/music-core.js';

test('renos difícil: horquillas de 155-180°, tramos sin solaparse y bots en meta', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const track = M.makeTrack(seed, false, 'hard');
    expect(track.hard).toBe(true);
    // giros grandes: la dirección cambia ≥150° dentro de alguna ventana de 60 m
    let maxTurn = 0;
    for (let p = 0; p < track.L - 60; p += 5) maxTurn = Math.max(maxTurn, Math.abs(track.ang(p + 60) - track.ang(p)));
    expect(maxTurn).toBeGreaterThan(150);
    // tramos alejados del camino nunca se pisan
    for (let a = 0; a < track.L; a += 4) for (let b = a + 60; b < track.L; b += 4) {
      const A = track.frame(a); const B = track.frame(b);
      expect(Math.hypot(A.x - B.x, A.y - B.y)).toBeGreaterThan(A.w + B.w + 4);
    }
    const s = M.makeSleigh(seed, 0); M.resetSleigh(s, track); s.status = 'play';
    const rd = M.assignReindeer(['a', 'b', 'c', 'd']); const acc = M.pushStrength(4);
    for (let i = 0; i < 60 * 180 && s.status === 'play'; i++) {
      const wish = M.pilotWish(s, track, 0);
      for (const r of rd) if (M.pushGain(wish, s, r) > 0.4) M.applyThrust(s, r, acc, M.CFG.dt);
      M.step(s, track);
    }
    expect(s.status).toBe('done');
  }
});

test('orquesta difícil: más rápida, más notas y ventanas más estrechas', () => {
  const n = songFor(false); const h = songFor(false, 'hard');
  expect(h.bpm).toBeGreaterThan(n.bpm);
  const notes = (song) => INSTRUMENTS.reduce((a, i) => a + buildChart(song, i.id).filter((x) => !x.warm).length, 0);
  expect(notes(h)).toBeGreaterThan(notes(n) * 1.3);
  expect(buildChart(h, 'zambomba').win.good).toBeLessThan(buildChart(n, 'zambomba').win.good);
});
