// Playwright setup (task 2.12). Chromium only. Specs are in tests/e2e/*.spec.mjs.
//
//   npm run test:e2e
//
// The web server builds the fixture archive and serves it (tests/e2e/serve-fixture.mjs).
//
// Browser: in CI, `npx playwright install chromium` provides the browser that this version of
// Playwright expects. On a machine where that download is not available, the config uses the
// installed Google Chrome instead, which is the same engine. Nothing else changes.
import { existsSync } from 'node:fs';
import { defineConfig, devices, chromium } from '@playwright/test';

const PORT = 4173;
const haveChromium = existsSync(chromium.executablePath());

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.mjs',
  outputDir: 'test-results/e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // a flaky test is a bug to fix, not to hide
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: haveChromium ? undefined : 'chrome' },
    },
  ],
  webServer: {
    command: 'node tests/e2e/serve-fixture.mjs',
    url: `http://127.0.0.1:${PORT}/archivekit/apps/third-archive/`,
    reuseExistingServer: false, // always build the current code, never an old server's
    timeout: 60_000,
  },
});
