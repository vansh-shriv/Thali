import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;
const FAKES = 3211;
const baseURL = `http://localhost:${PORT}`;

/**
 * Browser tests against the production build. Groq, Google, Open Food Facts and Resend are replaced by
 * tests/e2e/fake-services.mjs, so no keys or network are needed. Data goes to a throwaway local database, or to E2E_DATABASE_URL.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] }, testIgnore: /finder/ },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 850 } },
      testIgnore: /scanner|offline|finder/,
    },
    // Drawing without a graphics card keeps the whole computer busy, so these run when the others are done
    { name: 'finder', use: { ...devices['Pixel 7'] }, testMatch: /finder/, dependencies: ['phone', 'desktop'] },
  ],
  webServer: [
    {
      command: 'node tests/e2e/fake-services.mjs',
      port: FAKES,
      env: { PORT: String(FAKES) },
      reuseExistingServer: false,
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `${baseURL}/api/health`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'pglite:memory',
        MIGRATE_ON_START: '1',
        AUTH_RATE_LIMIT: 'off',
        GROQ_API_KEY: 'test',
        GROQ_BASE_URL: `http://localhost:${FAKES}/openai/v1`,
        OPEN_FOOD_FACTS_URL: `http://localhost:${FAKES}`,
        RESEND_BASE_URL: `http://localhost:${FAKES}`,
        RESEND_API_KEY: 'test',
        EMAIL_FROM: 'Thali <thali@example.com>',
        GOOGLE_CLIENT_ID: 'test',
        GOOGLE_CLIENT_SECRET: 'test',
        FAKE_SERVICES: `http://localhost:${FAKES}`,
        NODE_OPTIONS: `--import=${pathToFileURL(path.resolve('tests/e2e/fake-google.mjs'))}`,
        AI_DAILY_LIMIT: '3',
      },
    },
  ],
});
