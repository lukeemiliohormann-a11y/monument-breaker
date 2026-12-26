import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
    locale: 'de-DE',
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
});
