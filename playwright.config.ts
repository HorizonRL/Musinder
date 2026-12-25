import { defineConfig, devices } from '@playwright/test';

// Uses a browser that is already installed: Edge on Windows, Chrome elsewhere.
const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');

const port = Number(process.env.PW_PORT ?? 4173);

export default defineConfig({
  testDir: 'e2e',
  timeout: 20_000,
  fullyParallel: true,
  workers: 3,
  use: { baseURL: `http://127.0.0.1:${port}`, channel, actionTimeout: 5_000, trace: 'retain-on-failure' },
  projects: [
    { name: 'extension', testMatch: 'extension.spec.ts' },
    { name: 'app', testMatch: 'app-window.spec.ts' },
    { name: 'desktop', testMatch: 'app.spec.ts', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', testMatch: 'app.spec.ts', use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: {
    command: `npx vite preview --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});
