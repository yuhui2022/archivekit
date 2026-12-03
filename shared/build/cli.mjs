// Command line for the build (design section 5).
//
//   node shared/build/cli.mjs validate [--app <id> | --all]
//   node shared/build/cli.mjs build    [--app <id> | --all] [--out dist]
//
// With neither --app nor --all, every app is used. `validate` checks the apps
// and writes nothing. `build` checks all selected apps first, and writes
// nothing unless every one of them passes.
//
// Exit codes: 0 success, 1 build failure, 2 wrong command line.
// Build-time only. Nothing here is copied to the deployed site.
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BuildError, CONFIG_FILE, emitApp, emitRoot, findApps, isAppId, prepareApp,
} from './emit.mjs';

const DEFAULT_ROOT = fileURLToPath(new URL('../..', import.meta.url));

const USAGE = `Usage:
  node shared/build/cli.mjs validate [--app <id> | --all]
  node shared/build/cli.mjs build    [--app <id> | --all] [--out <dir>]

Options:
  --app <id>   one app, the name of its folder under apps/
  --all        every folder under apps/ that has archive.config.json (the default)
  --out <dir>  output folder for build (default: dist)
  --root <dir> repository root (default: the folder that holds shared/)
`;

class UsageError extends Error {}

/** Parse the arguments after the command name. */
function parseOptions(args) {
  const options = { app: null, all: false, out: 'dist', root: null };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const value = () => {
      const next = args[++i];
      if (next === undefined || next.startsWith('--')) throw new UsageError(`${arg} needs a value`);
      return next;
    };
    if (arg === '--all') options.all = true;
    else if (arg === '--app') options.app = value();
    else if (arg === '--out') options.out = value();
    else if (arg === '--root') options.root = value();
    else throw new UsageError(`unknown option ${arg}`);
  }
  if (options.all && options.app !== null) throw new UsageError('use --app or --all, not both');
  return options;
}

/**
 * Run the CLI. Returns the exit code. Output goes through `io`, so tests can capture it.
 * @param {string[]} argv  Arguments after "node cli.mjs".
 * @param {{ cwd?: string, out?: (line: string) => void, err?: (line: string) => void }} [io]
 * @returns {number}
 */
export function run(argv, io = {}) {
  const cwd = io.cwd ?? process.cwd();
  const out = io.out ?? ((line) => process.stdout.write(`${line}\n`));
  const err = io.err ?? ((line) => process.stderr.write(`${line}\n`));

  try {
    const [command, ...rest] = argv;
    if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
      (command === undefined ? err : out)(USAGE.trimEnd());
      return command === undefined ? 2 : 0;
    }
    if (command !== 'validate' && command !== 'build') throw new UsageError(`unknown command ${show(command)}`);
    const options = parseOptions(rest);
    if (command === 'validate' && options.out !== 'dist') throw new UsageError('--out applies to build only');

    const root = path.resolve(cwd, options.root ?? DEFAULT_ROOT);
    const appsDir = path.join(root, 'apps');
    const runtimeDir = path.join(root, 'shared', 'runtime');
    const landingPage = path.join(root, 'index.html');

    // Choose the apps.
    const found = findApps(appsDir);
    let ids;
    if (options.app !== null) {
      if (!isAppId(options.app) || !found.ids.includes(options.app)) {
        throw new BuildError(`apps/${options.app}`, [
          `no app with this id (apps with ${CONFIG_FILE}: ${found.ids.join(', ') || 'none'})`,
        ]);
      }
      ids = [options.app];
    } else {
      ids = found.ids;
      for (const name of found.skipped) err(`note: apps/${name} skipped (no archive.config.json)`);
    }

    // Check every app before anything is written.
    const prepared = [];
    const failures = [];
    for (const id of ids) {
      try {
        prepared.push(prepareApp(path.join(appsDir, id), id));
      } catch (error) {
        if (!(error instanceof BuildError)) throw error;
        failures.push(error);
      }
    }
    for (const app of prepared) {
      for (const warning of app.report.warnings) err(`warning: apps/${app.id}: ${warning}`);
    }
    if (failures.length > 0) {
      for (const failure of failures) err(`error: ${failure.message}`);
      return 1;
    }

    if (command === 'validate') {
      for (const app of prepared) {
        out(`ok: apps/${app.id} (${app.report.rows} rows, sha256 ${app.report.sha256.slice(0, 8)}…)`);
      }
      if (prepared.length === 0) out('no apps with archive.config.json found');
      return 0;
    }

    // build
    const outDir = path.resolve(cwd, options.out);
    for (const app of prepared) {
      emitApp(app, { outDir, runtimeDir });
      out(`built: apps/${app.id} -> ${path.join(options.out, 'apps', app.id)}`);
    }
    const { landing } = emitRoot({ outDir, landingPage });
    if (!landing) err('warning: index.html (landing page) not found, so none was copied');
    if (prepared.length === 0) out(`no apps built; wrote the site root to ${options.out}`);
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      err(`error: ${error.message}`);
      err(USAGE.trimEnd());
      return 2;
    }
    if (error instanceof BuildError) {
      err(`error: ${error.message}`);
      return 1;
    }
    throw error;
  }
}

function show(v) {
  return JSON.stringify(v);
}

// Run when started as `node shared/build/cli.mjs`, not when imported by a test.
const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = run(process.argv.slice(2));
}
