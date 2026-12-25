import { defineConfig, devices } from '@playwright/test';

// Browser tests: `npm run e2e`. Starts its own API (:4101, throwaway DB) and app (:4300).
const API_PORT = 4101;
const WEB_PORT = 4300;
const MONGO_URI = process.env['E2E_MONGO_URI'] ?? 'mongodb://localhost:27017/equipment_tracker_e2e';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: process.env['PW_CHANNEL'] ?? 'msedge',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Edge'], viewport: { width: 1280, height: 800 } } }],
  webServer: [
    {
      command: 'node ../backend/src/server.js',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        PORT: String(API_PORT),
        MONGO_URI,
        CLIENT_ORIGIN: `http://localhost:${WEB_PORT}`,
        JWT_SECRET: 'e2e-only-secret-e2e-only-secret-e2e-only',
      },
    },
    {
      command: `npx ng serve --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { BACKEND_URL: `http://localhost:${API_PORT}`, NG_CLI_ANALYTICS: 'false' },
    },
  ],
});
