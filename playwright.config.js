import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  use: { baseURL: 'http://localhost:5199' },
  webServer: { command: 'node tools/serve.mjs 5199', url: 'http://localhost:5199/index.html', reuseExistingServer: true },
});
