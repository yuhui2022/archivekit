import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGate, STEPS } from '../build/gate.mjs';

const GATE = fileURLToPath(new URL('../build/gate.mjs', import.meta.url));
const tmpRoots = [];

after(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

/** Run the wrapper logic with a fake runner. `failing` lists step names that exit 1. */
function fakeRun(steps, failing = []) {
  const ran = [];
  const out = [];
  const code = runGate(steps, {
    cwd: '.',
    write: (text) => out.push(text),
    run: (step) => {
      ran.push(step.name);
      const fail = failing.includes(step.name);
      return { status: fail ? 1 : 0, output: fail ? `boom from ${step.name}` : `ok from ${step.name}`, error: null };
    },
  });
  return { code, ran, text: out.join('') };
}

const THREE = [
  { name: 'one', command: 'one' },
  { name: 'two', command: 'two' },
  { name: 'three', command: 'three' },
];

test('the default steps are npm test, validate and lint:lang, in that order', () => {
  assert.deepEqual(
    STEPS.map((s) => s.command),
    ['npm test', 'npm run validate', 'npm run lint:lang'],
  );
});

test('runs every step in order and exits 0 when all pass', () => {
  const { code, ran } = fakeRun(THREE);
  assert.equal(code, 0);
  assert.deepEqual(ran, ['one', 'two', 'three']);
});

test('stops at the first failure, names it and exits 1', () => {
  const { code, ran, text } = fakeRun(THREE, ['two']);
  assert.equal(code, 1);
  assert.deepEqual(ran, ['one', 'two']);
  assert.match(text, /FAILED at two/);
  assert.match(text, /boom from two/);
  assert.doesNotMatch(text, /FAILED at one/);
});

test('a first-step failure runs nothing else', () => {
  const { code, ran } = fakeRun(THREE, ['one']);
  assert.equal(code, 1);
  assert.deepEqual(ran, ['one']);
});

test('a step that cannot start counts as a failure', () => {
  const out = [];
  const code = runGate(THREE, {
    write: (t) => out.push(t),
    run: () => ({ status: null, output: '', error: 'spawn failed' }),
  });
  assert.equal(code, 1);
  assert.match(out.join(''), /FAILED at one \(spawn failed\)/);
});

// The next tests start the real wrapper on a temporary project whose npm scripts
// are fakes, so the real suite is never started from inside `npm test`.
function makeProject(failing) {
  const dir = mkdtempSync(path.join(tmpdir(), 'archivekit-gate-'));
  tmpRoots.push(dir);
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'gate-fixture',
      version: '0.0.0',
      private: true,
      scripts: {
        test: 'node step.mjs test',
        validate: 'node step.mjs validate',
        'lint:lang': 'node step.mjs lint',
      },
    }),
  );
  writeFileSync(
    path.join(dir, 'step.mjs'),
    [
      "import { appendFileSync } from 'node:fs';",
      'const name = process.argv[2];',
      "appendFileSync('order.log', name + '\\n');",
      "console.log('stdout of ' + name);",
      "console.error('stderr of ' + name);",
      `process.exit(name === ${JSON.stringify(failing)} ? 1 : 0);`,
    ].join('\n'),
  );
  return dir;
}

function runCli(dir) {
  return spawnSync(process.execPath, [GATE, '--root', dir], { encoding: 'utf8' });
}

test('CLI: all steps pass, exit 0, stdout empty', () => {
  const dir = makeProject('none');
  const r = runCli(dir);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.deepEqual(readFileSync(path.join(dir, 'order.log'), 'utf8').trim().split(/\r?\n/), ['test', 'validate', 'lint']);
});

test('CLI: failure in validate exits 1, skips lint, names the step, writes only to stderr', () => {
  const dir = makeProject('validate');
  const r = runCli(dir);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /FAILED at npm run validate/);
  assert.match(r.stderr, /stdout of validate/);
  assert.match(r.stderr, /stderr of validate/);
  assert.deepEqual(readFileSync(path.join(dir, 'order.log'), 'utf8').trim().split(/\r?\n/), ['test', 'validate']);
});

test('CLI: an unknown option exits 2 and runs nothing', () => {
  const dir = makeProject('none');
  const r = spawnSync(process.execPath, [GATE, '--bogus'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.equal(existsSync(path.join(dir, 'order.log')), false);
});
