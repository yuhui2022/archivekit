// The data-integrity check (Core requirements 2.2 and 14.2; design 8.2).
//
// `checkApp` takes an app folder and the expectation file for it, and returns every problem it
// finds. It is a plain function so that two tests can use it: integrity.test.mjs runs it on the
// real apps, and selfcheck.test.mjs runs it on mutated copies in a temporary folder to prove it
// notices a change. It never writes to the app folder it is given.
//
// What it does, in order:
//   1. Identity. SHA-256 and git blob hash of the CSV bytes, and the values the config declares.
//   2. An independent reading of the CSV, with the 30-line RFC 4180 reader in
//      shared/test/helpers/rfc4180.mjs (not csv-parse). Row count and headers.
//   3. The real build (prepareApp and emitApp) into a temporary folder. The files it wrote are read
//      back from disk: records.json must equal the independent reading cell for cell, the served
//      CSV must equal the original bytes, and the build report must agree with the expectations.
//   4. The quirks listed in the expectation file, counted again from the independent reading.
//
// Two parsers that agree remove the risk of a shared parser bug. A failing check is never fixed by
// changing the expectation. It is fixed by finding what changed the data.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitApp, prepareApp } from '../../shared/build/emit.mjs';
import { readRfc4180 } from '../../shared/test/helpers/rfc4180.mjs';

export const REPO = fileURLToPath(new URL('../..', import.meta.url));
const RUNTIME_DIR = path.join(REPO, 'shared', 'runtime');
const MAX_CELL_DIFFS = 5;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const short = (text) => (text.length > 60 ? `${JSON.stringify(text.slice(0, 60))}...` : JSON.stringify(text));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
/** The hash `git hash-object --no-filters` gives: SHA-1 of "blob <size>\0" and the bytes. */
const gitBlob = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

/**
 * @param {object} options
 * @param {string} options.id         The app id (the folder name).
 * @param {string} options.appDir     Folder with data.csv and archive.config.json.
 * @param {object} options.expected   The parsed <id>.expected.json.
 * @param {(paths: { appOut: string }) => void} [options.afterEmit]
 *   Test hook. Called after the build has written its files, so the self-check can tamper with
 *   them and prove that the check notices. Never used on the real apps.
 * @returns {{ problems: string[] }}  Each problem starts with the name of the check that found it.
 */
export function checkApp({ id, appDir, expected, afterEmit = null }) {
  const problems = [];
  const add = (check, text) => problems.push(`${check}: ${text}`);

  if (expected.id !== id) add('expectation', `the file is for ${JSON.stringify(expected.id)}, not ${JSON.stringify(id)}`);

  // 1. Identity -------------------------------------------------------------
  let bytes;
  try {
    bytes = readFileSync(path.join(appDir, 'data.csv'));
  } catch (error) {
    add('data.csv', `cannot be read (${error.message})`);
    return { problems };
  }
  const actualSha = sha256(bytes);
  if (actualSha !== expected.sha256) add('sha256', `data.csv is ${actualSha}, the pinned value is ${expected.sha256}`);
  const actualBlob = gitBlob(bytes);
  if (actualBlob !== expected.gitBlob) add('git blob', `data.csv is ${actualBlob}, the pinned value is ${expected.gitBlob}`);

  let config = null;
  try {
    config = JSON.parse(readFileSync(path.join(appDir, 'archive.config.json'), 'utf8'));
    if (config.source?.sha256 !== expected.sha256) add('config', `source.sha256 is ${config.source?.sha256}, the pinned value is ${expected.sha256}`);
    if (config.source?.expectRows !== expected.rows) add('config', `source.expectRows is ${config.source?.expectRows}, expected ${expected.rows}`);
  } catch (error) {
    add('config', `archive.config.json cannot be read (${error.message})`);
  }

  // 2. Independent reading -------------------------------------------------
  let headers;
  let rows;
  try {
    [headers, ...rows] = readRfc4180(bytes.toString('utf8'));
  } catch (error) {
    add('independent reader', error.message);
    return { problems };
  }
  if (rows.length !== expected.rows) add('row count', `data.csv has ${rows.length} data rows, expected ${expected.rows}`);
  if (!same(headers, expected.columns)) add('headers', `${JSON.stringify(headers)}, expected ${JSON.stringify(expected.columns)}`);
  rows.forEach((cells, i) => {
    if (cells.length !== headers.length) add('row shape', `data row ${i + 1} has ${cells.length} cells, the header has ${headers.length}`);
  });
  const at = (name) => headers.indexOf(name);
  const column = (name) => rows.map((cells) => cells[at(name)]);

  // 3. The real build, read back from disk ----------------------------------
  let scratch = null;
  try {
    scratch = mkdtempSync(path.join(os.tmpdir(), 'archivekit-integrity-'));
    const app = prepareApp(appDir, id);
    emitApp(app, { outDir: scratch, runtimeDir: RUNTIME_DIR });
    const appOut = path.join(scratch, 'apps', id);
    if (afterEmit) afterEmit({ appOut });

    const records = JSON.parse(readFileSync(path.join(appOut, 'data', 'records.json'), 'utf8'));
    const meta = JSON.parse(readFileSync(path.join(appOut, 'data', 'meta.json'), 'utf8'));
    const served = readFileSync(path.join(appOut, 'data', `${id}.csv`));

    if (records.v !== 1) add('records.json', `format version is ${records.v}, expected 1`);
    if (!same(records.headers, headers)) add('records.json', `headers are ${JSON.stringify(records.headers)}, the CSV has ${JSON.stringify(headers)}`);
    if (!Array.isArray(records.rows) || records.rows.length !== rows.length) {
      add('records.json', `has ${records.rows?.length} rows, the CSV has ${rows.length}`);
    } else {
      let wrong = 0;
      const shown = [];
      rows.forEach((cells, r) => {
        const built = records.rows[r];
        cells.forEach((cell, c) => {
          if (built[c] === cell && typeof built[c] === 'string') return;
          wrong++;
          if (shown.length < MAX_CELL_DIFFS) shown.push(`data row ${r + 1}, column ${headers[c]}: stored ${short(String(built[c]))}, CSV has ${short(cell)}`);
        });
        if (built.length !== cells.length) {
          wrong++;
          if (shown.length < MAX_CELL_DIFFS) shown.push(`data row ${r + 1} has ${built.length} cells, the CSV has ${cells.length}`);
        }
      });
      if (wrong > 0) add('records.json', `${wrong} cell(s) differ from the independent reading. ${shown.join('; ')}`);
    }

    if (!served.equals(bytes)) add('served csv', `${id}.csv in the built site is not byte-identical to data.csv`);

    const report = meta.report ?? {};
    if (report.rows !== expected.rows) add('report', `rows is ${report.rows}, expected ${expected.rows}`);
    if (report.sha256 !== expected.sha256) add('report', `sha256 is ${report.sha256}, the pinned value is ${expected.sha256}`);
    for (const [key, count] of Object.entries(expected.missing ?? {})) {
      const reported = report.columns?.[key]?.missing;
      if (reported !== count) add('report', `missing count for ${key} is ${reported}, expected ${count}`);
    }
    if (expected.duplicates && !same((report.duplicates ?? []).map((d) => d.rows), expected.duplicates)) {
      add('report', `duplicates are ${JSON.stringify((report.duplicates ?? []).map((d) => d.rows))}, expected ${JSON.stringify(expected.duplicates)}`);
    }
    if (expected.emptyStationRows && !same((report.emptyTitleRows ?? []).map((x) => x.row), expected.emptyStationRows.map((x) => x.row))) {
      add('report', `rows with no title are ${JSON.stringify((report.emptyTitleRows ?? []).map((x) => x.row))}, expected ${JSON.stringify(expected.emptyStationRows.map((x) => x.row))}`);
    }
  } catch (error) {
    add('build', error.message);
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }

  // 4. The quirks, counted again from the independent reading ----------------
  for (const [key, count] of Object.entries(expected.missing ?? {})) {
    if (at(key) === -1) { add('missing', `column ${key} is not in the CSV`); continue; }
    const actual = column(key).filter((cell) => cell === '').length;
    if (actual !== count) add('missing', `${key} has ${actual} empty cells, expected ${count}`);
  }

  if (expected.duplicates) {
    const groups = new Map();
    rows.forEach((cells, i) => {
      const key = JSON.stringify(cells);
      groups.set(key, [...(groups.get(key) ?? []), i + 1]);
    });
    const actual = [...groups.values()].filter((numbers) => numbers.length > 1);
    if (!same(actual, expected.duplicates)) add('duplicates', `exact duplicate rows are ${JSON.stringify(actual)}, expected ${JSON.stringify(expected.duplicates)}`);
  }

  if (expected.emptyStationRows) {
    const actual = column('station').flatMap((cell, i) => (cell === '' ? [i + 1] : []));
    const wanted = expected.emptyStationRows.map((entry) => entry.row);
    if (!same(actual, wanted)) add('empty station', `rows with no station are ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`);
    for (const { row, ...others } of expected.emptyStationRows) {
      for (const [name, value] of Object.entries(others)) {
        const stored = rows[row - 1]?.[at(name)];
        if (stored !== value) add('empty station', `data row ${row}, column ${name} is ${JSON.stringify(stored)}, expected ${JSON.stringify(value)}`);
      }
    }
  }

  if (expected.commaInCity) {
    const withComma = column('city').filter((cell) => cell.includes(','));
    if (withComma.length !== expected.commaInCity.count) add('comma in city', `${withComma.length} city cells contain a comma, expected ${expected.commaInCity.count}`);
    for (const cell of withComma) {
      if (cell !== expected.commaInCity.value) add('comma in city', `a city cell with a comma is ${JSON.stringify(cell)}, expected ${JSON.stringify(expected.commaInCity.value)}`);
    }
  }

  if (expected.ownershipValues !== undefined) {
    const distinct = new Set(column('ownership').filter((cell) => cell !== '')).size;
    if (distinct !== expected.ownershipValues) add('ownership values', `${distinct} different ownership values, expected ${expected.ownershipValues}`);
  }

  return { problems };
}
