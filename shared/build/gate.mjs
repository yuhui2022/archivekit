// Stop-hook gate: run the checks in order and stop at the first failure.
//
//   node shared/build/gate.mjs [--root <dir>]
//
// Steps: npm test, npm run validate, npm run lint:lang.
// Exit codes: 0 all steps passed, 1 a step failed, 2 wrong command line.
//
// All output goes to stderr, because the Stop hook reads stderr as the reason
// it gives the agent. Nothing is written to stdout. The output of each step
// (its stdout and its stderr) is forwarded to stderr after the step ends.
//
// npm runs through the platform shell (cmd.exe on Windows, sh elsewhere) with
// a fixed command string, so this file does not depend on `&&`, `1>&2` or any
// other syntax of the shell that started it.
//
// Build-time only. Nothing here is copied to the deployed site.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('../..', import.meta.url));

export const STEPS = [
  { name: 'npm test', command: 'npm test' },
  { name: 'npm run validate', command: 'npm run validate' },
  { name: 'npm run lint:lang', command: 'npm run lint:lang' },
];

/** Run one step through the platform shell and capture its output. */
function spawnStep(step, cwd) {
  const result = spawnSync(step.command, {
    cwd,
    shell: true,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: result.status,
    output: (result.stdout ?? '') + (result.stderr ?? ''),
    error: result.error ? result.error.message : null,
  };
}

/**
 * Run `steps` in order. Stop at the first step that does not exit 0.
 * Returns 0 when every step passed and 1 otherwise.
 *
 * @param {{name: string, command: string}[]} steps
 * @param {{cwd?: string, write?: (text: string) => void, run?: Function}} [io]
 */
export function runGate(steps, io = {}) {
  const cwd = io.cwd ?? DEFAULT_ROOT;
  const write = io.write ?? ((text) => process.stderr.write(text));
  const run = io.run ?? spawnStep;
  for (const step of steps) {
    write(`gate: running ${step.name}\n`);
    const result = run(step, cwd);
    if (result.output) write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
    if (result.status !== 0) {
      const why = result.error ?? `exit code ${result.status}`;
      write(`gate: FAILED at ${step.name} (${why}). Later steps were not run.\n`);
      return 1;
    }
  }
  write('gate: all steps passed\n');
  return 0;
}

function main(argv) {
  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && i + 1 < argv.length) root = path.resolve(argv[++i]);
    else {
      process.stderr.write('usage: node shared/build/gate.mjs [--root <dir>]\n');
      return 2;
    }
  }
  return runGate(STEPS, { cwd: root });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
