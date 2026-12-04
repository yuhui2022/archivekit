// Playwright setup (tasks 2.12 and 3.4). Chromium only. Specs are in tests/e2e/*.spec.mjs.
//
//   npm run test:e2e                      everything
//   npx playwright test --project=apps    only the real apps
//
// Two web servers start before the tests, on the ports in tests/e2e/ports.mjs:
//   fixture  builds the fixture archive and serves it (tests/e2e/serve-fixture.mjs)
//   apps     runs `npm run build` and then `npm run serve`, so the real apps are tested as built into
//            dist/ and served under /archivekit/, the way GitHub Pages serves them
//
// Browser: in CI, `npx playwright install chromium` provides the browser that this version of
// Playwright expects. On a machine where that download is not available, the config uses the
// installed Google Chrome instead, which is the same engine. Nothing else changes.
import { existsSync } from 'node:fs';
import { defineConfig, devices, chromium } from '@playwright/test';
import { APP_PORT, FIXTURE_PORT } from './tests/e2e/ports.mjs';

const haveChromium = existsSync(chromium.executablePath());
const browser = { ...devices['Desktop Chrome'], channel: haveChromium ? undefined : 'chrome' };

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // a flaky test is a bug to fix, not to hide
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'fixture',
      testMatch: 'runtime.spec.mjs',
      use: { ...browser, baseURL: `http://127.0.0.1:${FIXTURE_PORT}` },
    },
    {
      name: 'apps',
      testMatch: ['broadcast-1965.spec.mjs'],
      use: { ...browser, baseURL: `http://127.0.0.1:${APP_PORT}` },
    },
  ],
  webServer: [
    {
      command: 'node tests/e2e/serve-fixture.mjs',
      url: `http://127.0.0.1:${FIXTURE_PORT}/archivekit/apps/third-archive/`,
      reuseExistingServer: false, // always build the current code, never an old server's
      timeout: 60_000,
    },
    {
      command: `npm run build && npm run serve -- --port ${APP_PORT}`,
      url: `http://127.0.0.1:${APP_PORT}/archivekit/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
