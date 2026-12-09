import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  // pestañas mudas: los tests no suenan (voz, efectos, pedos)
  use: { baseURL: 'http://localhost:5199', launchOptions: { args: ['--mute-audio'] } },
  webServer: { command: 'node tools/serve.mjs 5199', url: 'http://localhost:5199/index.html', reuseExistingServer: true },
});
