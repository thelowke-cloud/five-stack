import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  timeout: 2_400_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', trace: 'off', actionTimeout: 20_000 },
  webServer: { command: 'npx vite build --logLevel error && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'phone-390', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true } },
    { name: 'phone-360', use: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true } },
  ],
});
