// Build the fixture archive and serve it, for the Playwright smoke test (task 2.12).
//
//   node tests/e2e/serve-fixture.mjs
//
// Playwright starts this through `webServer` in playwright.config.mjs.
//
// Why not `npm run serve`: the fixture archive lives in shared/test/fixtures/, not in apps/,
// and dist/ holds no app until the two real configs exist. So this script copies the template
// runtime and the fixture into a scratch folder, builds it with the real build command, and
// serves the result under /archivekit/ the way GitHub Pages does. Nothing is written outside
// test-results/, which git ignores. The fixture itself is not changed. Only the scratch copy
// of its config gets a page size of 10, so that 30 rows make three pages.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticServer } from '../../shared/build/serve.mjs';
import { FIXTURE_PORT } from './ports.mjs';

export const PORT = FIXTURE_PORT;
export const BASE = '/archivekit';
export const APP_PATH = `${BASE}/apps/third-archive/`;

const repo = fileURLToPath(new URL('../..', import.meta.url));
const scratch = path.join(repo, 'test-results', 'e2e-site');
const root = path.join(scratch, 'root');
const out = path.join(scratch, 'dist');

rmSync(scratch, { recursive: true, force: true });
mkdirSync(path.join(root, 'apps'), { recursive: true });
cpSync(path.join(repo, 'shared', 'runtime'), path.join(root, 'shared', 'runtime'), { recursive: true });
cpSync(path.join(repo, 'index.html'), path.join(root, 'index.html'));
cpSync(path.join(repo, 'shared', 'test', 'fixtures', 'third-archive'), path.join(root, 'apps', 'third-archive'), { recursive: true });

const configPath = path.join(root, 'apps', 'third-archive', 'archive.config.json');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
config.ui = { ...config.ui, pageSize: 10 };
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

const build = spawnSync(
  process.execPath,
  [path.join(repo, 'shared', 'build', 'cli.mjs'), 'build', '--all', '--out', out, '--root', root],
  { encoding: 'utf8' },
);
if (build.status !== 0) {
  console.error(build.stdout, build.stderr);
  process.exit(build.status ?? 1);
}

const server = createStaticServer({ root: out, base: BASE });
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Serving the fixture archive at http://127.0.0.1:${PORT}${APP_PATH}`);
});
