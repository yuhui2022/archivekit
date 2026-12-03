// Emit step of the build (design section 5, requirements 1.1, 2.5 to 2.8, 8.1, 8.7).
//
// Build-time only. It reads an app folder, checks it, and writes static files.
// It parses the CSV to JSON and copies files. Nothing here runs in the browser.
//
//   prepareApp   read and check one app folder (nothing is written)
//   emitApp      write the output of one prepared app
//   emitRoot     write the root files (.nojekyll and the landing page)
//
// Output of one app, under <out>/apps/<id>/:
//   index.html              the runtime shell with the title and description escaped
//   assets/                 shared/runtime/* copied unchanged, plus theme.css if the app has one
//   data/records.json       {"v":1,"headers":[...],"rows":[[...]]}  every cell a string, CSV order
//   data/meta.json          {"config":{...},"report":{...}}
//   data/<id>.csv           the original bytes, copied unchanged
//
// Output is deterministic: no timestamps, no absolute paths, fixed key order,
// LF line endings and UTF-8 without BOM in every file this module generates.
//
// The shell template shared/runtime/index.html may contain three placeholders,
// replaced in a single pass:
//   {{title}}        config.title, HTML-escaped
//   {{description}}  config.description, HTML-escaped
//   {{themeLink}}    a <link> to assets/theme.css when the app has a theme.css, else empty
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { readCsv } from './csv.mjs';
import { FIELDS, validateConfig } from './config.mjs';
import { buildReport, sha256Hex } from './report.mjs';

export const CONFIG_FILE = 'archive.config.json';
export const THEME_FILE = 'theme.css';
export const SHELL_FILE = 'index.html';
export const RECORDS_VERSION = 1;

const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/;
const SHA256_LOWER_HEX = /^[0-9a-f]{64}$/;
const NUMBER_PROBLEMS_PER_COLUMN = 10;
const THEME_LINK = '<link rel="stylesheet" href="assets/theme.css">';

const show = (v) => JSON.stringify(v);
// Plain code-unit order, so results never depend on the machine's locale.
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** A build failure with a list of problems, one line each. */
export class BuildError extends Error {
  /**
   * @param {string} label     What failed, for example "apps/sample".
   * @param {string[]} problems
   */
  constructor(label, problems) {
    super(`${label}: ${problems.length} problem(s)\n${problems.map((p) => `  ${p}`).join('\n')}`);
    this.name = 'BuildError';
    this.label = label;
    this.problems = problems;
  }
}

/** Escape text for an HTML text node or a double-quoted attribute. */
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** True when `id` is usable as an app id (and as a folder name). */
export function isAppId(id) {
  return typeof id === 'string' && APP_ID_PATTERN.test(id);
}

/**
 * List the app folders under `appsDir`.
 * An app is a sub-folder that holds archive.config.json. Other folders are
 * returned in `skipped`, so the caller can tell the user.
 * @returns {{ ids: string[], skipped: string[] }}
 */
export function findApps(appsDir) {
  const ids = [];
  const skipped = [];
  if (!existsSync(appsDir)) return { ids, skipped };
  const names = readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort(byCodeUnit);
  for (const name of names) {
    if (existsSync(path.join(appsDir, name, CONFIG_FILE))) ids.push(name);
    else skipped.push(name);
  }
  return { ids, skipped };
}

/**
 * Read and check one app folder. Writes nothing.
 * Every problem found is reported in one BuildError: config problems (including
 * a header that is not in the CSV), a row-count mismatch, a SHA-256 mismatch,
 * and number cells that are not numbers.
 *
 * @param {string} appDir  Absolute path of the app folder.
 * @param {string} id      The folder name.
 */
export function prepareApp(appDir, id) {
  const label = `apps/${id}`;
  const configPath = path.join(appDir, CONFIG_FILE);
  if (!existsSync(configPath)) throw new BuildError(label, [`${CONFIG_FILE} not found`]);

  let config;
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new BuildError(label, [`${CONFIG_FILE} is not valid JSON: ${error.message}`]);
  }

  // Read the CSV when the config names one we can read.
  const fileProblems = [];
  const csvName = config?.source?.csv;
  let bytes = null;
  let parsed = null;
  if (typeof csvName === 'string' && csvName !== '' && !/[\\/]/.test(csvName)) {
    const csvPath = path.join(appDir, csvName);
    if (!existsSync(csvPath)) {
      fileProblems.push(`source.csv ${show(csvName)} not found in ${label}/`);
    } else {
      bytes = readFileSync(csvPath);
      try {
        parsed = readCsv(bytes);
      } catch (error) {
        fileProblems.push(`${csvName} cannot be read as CSV: ${error.message}`);
      }
    }
  }

  const checked = validateConfig(config, { headers: parsed?.headers, folder: id });
  const problems = checked.problems.map((p) => p.text);
  const badPath = (p) => checked.problems.some((q) => q.path === p);
  problems.push(...fileProblems);

  if (bytes !== null) {
    const declared = config?.source?.sha256;
    if (typeof declared === 'string' && SHA256_LOWER_HEX.test(declared)) {
      const actual = sha256Hex(bytes);
      if (declared !== actual) {
        problems.push(`source.sha256 mismatch: the config declares ${declared} but ${csvName} has ${actual}`);
      }
    }
  }

  if (parsed !== null) {
    const expected = config?.source?.expectRows;
    if (Number.isInteger(expected) && !badPath('source.expectRows') && expected !== parsed.rows.length) {
      problems.push(`source.expectRows is ${expected} but ${csvName} has ${parsed.rows.length} data rows`);
    }

    // Requirement 1.6: a number column holds numbers or empty cells.
    if (checked.ok) {
      config.columns.forEach((col, i) => {
        if (col.type !== 'number') return;
        const at = parsed.headers.indexOf(col.header);
        let count = 0;
        parsed.rows.forEach((cells, r) => {
          const cell = cells[at];
          if (cell === '' || NUMBER_PATTERN.test(cell)) return;
          count++;
          if (count <= NUMBER_PROBLEMS_PER_COLUMN) {
            problems.push(
              `columns[${i}] ${show(col.key)} (type "number"): row ${r + 1} has ${show(cell)}, ` +
              'which is not a number (digits with an optional minus sign and decimal part, or empty)',
            );
          }
        });
        if (count > NUMBER_PROBLEMS_PER_COLUMN) {
          problems.push(
            `columns[${i}] ${show(col.key)} (type "number"): ` +
            `${count - NUMBER_PROBLEMS_PER_COLUMN} more non-numeric cell(s) not listed`,
          );
        }
      });
    }
  }

  if (problems.length > 0) throw new BuildError(label, problems);

  const report = buildReport({ bytes, headers: parsed.headers, rows: parsed.rows, config });
  return {
    id,
    appDir,
    config,
    csvName,
    bytes,
    headers: parsed.headers,
    rows: parsed.rows,
    report,
    hasTheme: existsSync(path.join(appDir, THEME_FILE)),
  };
}

// ---------------------------------------------------------------------------
// Deterministic serialisation

// Rebuild an object with its keys in the order of `order`. Keys not in `order`
// cannot occur in a validated config, but are kept (after the others, sorted).
function orderKeys(obj, order) {
  const out = {};
  for (const key of order) if (key in obj) out[key] = obj[key];
  for (const key of Object.keys(obj).sort(byCodeUnit)) if (!(key in out)) out[key] = obj[key];
  return out;
}

/** The config with its keys in a fixed order, so authoring order does not change the output. */
export function canonicalConfig(config) {
  const out = orderKeys(config, FIELDS.root);
  if (config.source) out.source = orderKeys(config.source, FIELDS.source);
  if (config.ui) out.ui = orderKeys(config.ui, FIELDS.ui);
  if (config.columns) out.columns = config.columns.map((c) => orderKeys(c, FIELDS.column));
  if (config.qualityNotes) out.qualityNotes = config.qualityNotes.map((n) => orderKeys(n, FIELDS.qualityNote));
  return out;
}

// JSON text: LF line endings, a final newline, no BOM. JSON.stringify escapes
// every CR and LF inside a value, so a cell's line break survives exactly.
const jsonText = (value, indent) => `${JSON.stringify(value, null, indent)}\n`;

/** Fill the shell template. One pass, so a title that contains "{{description}}" stays as typed. */
export function renderShell(template, config, hasTheme) {
  const values = {
    title: escapeHtml(config.title),
    description: escapeHtml(config.description),
    themeLink: hasTheme ? THEME_LINK : '',
  };
  return template
    .replace(/\r\n?/g, '\n')
    .replace(/\{\{(title|description|themeLink)\}\}/g, (_, name) => values[name]);
}

// ---------------------------------------------------------------------------
// Writing

function writeText(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text, 'utf8');
}

// Copy a folder byte for byte. Entries are visited in code-unit order.
// `skip(relativePath)` leaves a file out. Dot files are never copied.
function copyTree(from, to, skip = () => false, prefix = '') {
  mkdirSync(to, { recursive: true });
  const entries = readdirSync(from, { withFileTypes: true }).sort((a, b) => byCodeUnit(a.name, b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'Thumbs.db') continue;
    const rel = prefix + entry.name;
    if (entry.isDirectory()) copyTree(path.join(from, entry.name), path.join(to, entry.name), skip, `${rel}/`);
    else if (entry.isFile() && !skip(rel)) copyFileSync(path.join(from, entry.name), path.join(to, entry.name));
  }
}

/**
 * Write the output of one prepared app to `<outDir>/apps/<id>/`.
 * The folder is removed first, so a file from an earlier build cannot linger.
 *
 * @param {ReturnType<typeof prepareApp>} app
 * @param {{ outDir: string, runtimeDir: string }} options
 */
export function emitApp(app, { outDir, runtimeDir }) {
  const label = `apps/${app.id}`;
  const shellPath = path.join(runtimeDir, SHELL_FILE);
  if (!existsSync(shellPath) || !statSync(shellPath).isFile()) {
    throw new BuildError(label, [`runtime shell ${shellPath} not found`]);
  }
  if (!isAppId(app.id)) throw new BuildError(label, [`${show(app.id)} is not a valid app id`]);

  const appOut = path.join(outDir, 'apps', app.id);
  rmSync(appOut, { recursive: true, force: true });

  writeText(
    path.join(appOut, 'data', 'records.json'),
    jsonText({ v: RECORDS_VERSION, headers: app.headers, rows: app.rows }),
  );
  writeText(
    path.join(appOut, 'data', 'meta.json'),
    jsonText({ config: canonicalConfig(app.config), report: app.report }, 2),
  );
  writeFileSync(path.join(appOut, 'data', `${app.id}.csv`), app.bytes); // the original bytes

  writeText(
    path.join(appOut, SHELL_FILE),
    renderShell(readFileSync(shellPath, 'utf8'), app.config, app.hasTheme),
  );

  copyTree(runtimeDir, path.join(appOut, 'assets'), (rel) => rel === SHELL_FILE);
  if (app.hasTheme) copyFileSync(path.join(app.appDir, THEME_FILE), path.join(appOut, 'assets', THEME_FILE));
}

/**
 * Write `.nojekyll` and copy the landing page to the output root.
 * @returns {{ landing: boolean }} false when there is no landing page to copy.
 */
export function emitRoot({ outDir, landingPage }) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, '.nojekyll'), '');
  if (existsSync(landingPage)) {
    copyFileSync(landingPage, path.join(outDir, 'index.html'));
    return { landing: true };
  }
  return { landing: false };
}
