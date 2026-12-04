// A test of the integrity test: does it notice damage? (Core task 3.3, "done when".)
//
// Each case copies apps/broadcast-1965/ into a temporary folder, damages the COPY, and runs the
// same check that integrity.test.mjs runs on the real app. The real data.csv is only ever read.
// A case passes when the check reports the right kind of problem. Some cases re-pin the copy's
// config to the damaged file first, so the build goes on and the later checks get their turn
// instead of stopping at the first mismatch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkApp, REPO } from './check.mjs';
import { readRfc4180 } from '../../shared/test/helpers/rfc4180.mjs';

const ID = 'broadcast-1965';
const REAL = path.join(REPO, 'apps', ID);
const EXPECTED = JSON.parse(readFileSync(path.join(REPO, 'tests', 'integrity', `${ID}.expected.json`), 'utf8'));
const ORIGINAL = readFileSync(path.join(REAL, 'data.csv'));

const scratch = mkdtempSync(path.join(os.tmpdir(), 'archivekit-selfcheck-'));
test.after(() => rmSync(scratch, { recursive: true, force: true }));
let counter = 0;

/** Copy the app, write `bytes` as its data.csv, and (when `repin`) make the config match that file. */
function damagedCopy(bytes, { repin = true } = {}) {
  const dir = path.join(scratch, `case-${counter++}`);
  cpSync(REAL, dir, { recursive: true });
  writeFileSync(path.join(dir, 'data.csv'), bytes);
  if (repin) {
    const configPath = path.join(dir, 'archive.config.json');
    const config = JSON.parse(readFileSync(configPath, 'utf8'));
    config.source.sha256 = createHash('sha256').update(bytes).digest('hex');
    try {
      config.source.expectRows = readRfc4180(bytes.toString('utf8')).length - 1;
    } catch { /* keep the old count: the file is not readable CSV */ }
    writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  }
  return dir;
}

/** The CSV as lines (CRLF-separated). The Broadcast file has no line break inside a cell. */
const lines = () => ORIGINAL.toString('latin1').split('\r\n');
const fromLines = (list) => Buffer.from(list.join('\r\n'), 'latin1');
/** Data row `n` (1-based) is line n, because line 0 is the header. */
const edited = (n, change) => {
  const list = lines();
  list[n] = change(list[n]);
  return fromLines(list);
};

/** Run the check and require a problem that starts with each of `prefixes`. */
function expectProblems(dir, prefixes, options = {}) {
  const { problems } = checkApp({ id: ID, appDir: dir, expected: EXPECTED, ...options });
  for (const prefix of prefixes) {
    assert.ok(problems.some((p) => p.startsWith(`${prefix}:`)), `expected a "${prefix}" problem, got:\n  ${problems.join('\n  ') || '(none)'}`);
  }
  return problems;
}

// ---------------------------------------------------------------------------

test('control: an undamaged copy passes with no problem at all', () => {
  assert.ok(ORIGINAL.length > 30000);
  const dir = damagedCopy(ORIGINAL, { repin: false });
  assert.deepEqual(checkApp({ id: ID, appDir: dir, expected: EXPECTED }).problems, []);
});

test('control: the lines of the file are what the cases below assume', () => {
  const list = lines();
  assert.equal(list.length, 571, 'header, 569 rows, and the empty piece after the last line break');
  assert.equal(list[182], list[183]);
  assert.equal(list[516], 'TIENTSIN,,GOVT,,326.10,920');
  assert.equal(Buffer.from(list.join('\r\n'), 'latin1').equals(ORIGINAL), true);
});

// ---- the file itself ------------------------------------------------------

test('one byte changed in a cell: the SHA-256 and the git blob fail', () => {
  const bytes = edited(300, (line) => line.replace('GOVT', 'GOVX'));
  assert.notEqual(bytes.length, 0);
  expectProblems(damagedCopy(bytes, { repin: true }), ['sha256', 'git blob']);
});

test('one byte changed, config not re-pinned: the build itself refuses it, naming the hash', () => {
  const problems = expectProblems(damagedCopy(edited(300, (line) => line.replace('GOVT', 'GOVX')), { repin: false }), ['sha256', 'build']);
  assert.ok(problems.some((p) => /source\.sha256 mismatch/.test(p)));
});

test('a trailing space added to a cell: caught, so nothing may be trimmed or padded', () => {
  expectProblems(damagedCopy(edited(10, (line) => line.replace(',', ' ,'))), ['sha256', 'git blob']);
});

test('line endings changed from CRLF to LF: caught', () => {
  const lf = Buffer.from(ORIGINAL.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  assert.equal(lf.length, ORIGINAL.length - 570);
  expectProblems(damagedCopy(lf), ['sha256', 'git blob']);
});

test('a byte order mark added: caught', () => {
  expectProblems(damagedCopy(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), ORIGINAL])), ['sha256', 'git blob']);
});

test('the end of the file cut off: caught', () => {
  expectProblems(damagedCopy(ORIGINAL.subarray(0, ORIGINAL.length - 12)), ['sha256', 'git blob']);
});

test('two rows swapped (a re-order): caught by the hash, and the duplicate rows are still found', () => {
  const list = lines();
  [list[100], list[300]] = [list[300], list[100]];
  expectProblems(damagedCopy(fromLines(list)), ['sha256', 'git blob']);
});

// ---- the quirks -----------------------------------------------------------

test('a row dropped: the row count fails', () => {
  const list = lines();
  list.splice(300, 1);
  expectProblems(damagedCopy(fromLines(list)), ['row count', 'sha256']);
});

test('the exact duplicate removed (a "clean-up"): the duplicate check and the row count fail', () => {
  const list = lines();
  list.splice(183, 1);
  expectProblems(damagedCopy(fromLines(list)), ['duplicates', 'row count', 'sha256']);
});

test('the duplicate made different by one digit: the duplicate check fails', () => {
  expectProblems(damagedCopy(edited(183, (line) => line.replace('20000', '20001'))), ['duplicates', 'sha256']);
});

test('the missing station of row 516 filled in: the empty-station and the missing-count checks fail', () => {
  expectProblems(damagedCopy(edited(516, (line) => line.replace('TIENTSIN,,', 'TIENTSIN,SOME STATION,'))), ['empty station', 'missing', 'sha256']);
});

test('a missing power value filled in with a number: the missing count fails', () => {
  const list = lines();
  const n = list.findIndex((line, i) => i > 0 && /^[^,]+,[^,]*,[^,]*,,/.test(line));
  assert.ok(n > 0);
  list[n] = list[n].replace(/^([^,]+,[^,]*,[^,]*,),/, '$10,');
  expectProblems(damagedCopy(fromLines(list)), ['missing', 'sha256']);
});

test('the comma removed from one LHASA, TIBET cell: the comma count fails', () => {
  const text = ORIGINAL.toString('latin1').replace('"LHASA, TIBET"', 'LHASA TIBET');
  expectProblems(damagedCopy(Buffer.from(text, 'latin1')), ['comma in city', 'sha256']);
});

test('a trailing zero dropped from a number (326.10 to 326.1): caught', () => {
  expectProblems(damagedCopy(edited(516, (line) => line.replace('326.10', '326.1'))), ['sha256', 'git blob']);
});

// ---- the build, read back from disk ----------------------------------------

test('a build that changed one cell of records.json: the cell-by-cell check names the cell', () => {
  const dir = damagedCopy(ORIGINAL, { repin: false });
  const problems = expectProblems(dir, ['records.json'], {
    afterEmit: ({ appOut }) => {
      const file = path.join(appOut, 'data', 'records.json');
      const records = JSON.parse(readFileSync(file, 'utf8'));
      records.rows[9][1] = `${records.rows[9][1]}X`;
      writeFileSync(file, JSON.stringify(records));
    },
  });
  assert.ok(problems.some((p) => /data row 10, column station/.test(p)));
});

test('a build that trimmed a cell, dropped a row, or turned a number into a number: all caught', () => {
  const dir = damagedCopy(ORIGINAL, { repin: false });
  const tamper = (change, pattern) => {
    const { problems } = checkApp({
      id: ID, appDir: dir, expected: EXPECTED,
      afterEmit: ({ appOut }) => {
        const file = path.join(appOut, 'data', 'records.json');
        const records = JSON.parse(readFileSync(file, 'utf8'));
        change(records);
        writeFileSync(file, JSON.stringify(records));
      },
    });
    assert.ok(problems.some((p) => pattern.test(p)), `${pattern}: ${problems.join(' | ') || '(none)'}`);
  };
  tamper((r) => { r.rows[515][4] = r.rows[515][4].replace(/0$/, ''); }, /^records\.json: 1 cell/); // 326.10 -> 326.1
  tamper((r) => { r.rows.splice(200, 1); }, /^records\.json: has 568 rows/);
  tamper((r) => { r.rows[3][3] = Number(r.rows[3][3]); }, /^records\.json: 1 cell/); // a string became a number
  tamper((r) => { [r.rows[0], r.rows[1]] = [r.rows[1], r.rows[0]]; }, /^records\.json: /); // re-ordered
  tamper((r) => { r.rows[2][2] = ` ${r.rows[2][2]}`; }, /^records\.json: 1 cell/); // padded
  tamper((r) => { r.headers[0] = 'City'; }, /^records\.json: headers/);
});

test('a served CSV that is not the original (one extra line break): caught', () => {
  const dir = damagedCopy(ORIGINAL, { repin: false });
  expectProblems(dir, ['served csv'], {
    afterEmit: ({ appOut }) => {
      const file = path.join(appOut, 'data', `${ID}.csv`);
      writeFileSync(file, Buffer.concat([readFileSync(file), Buffer.from('\r\n')]));
    },
  });
});

test('a report that disagrees with the data: caught', () => {
  const dir = damagedCopy(ORIGINAL, { repin: false });
  const problems = expectProblems(dir, ['report'], {
    afterEmit: ({ appOut }) => {
      const file = path.join(appOut, 'data', 'meta.json');
      const meta = JSON.parse(readFileSync(file, 'utf8'));
      meta.report.columns.power_w.missing = 272;
      meta.report.duplicates = [];
      writeFileSync(file, JSON.stringify(meta));
    },
  });
  assert.ok(problems.some((p) => /missing count for power_w is 272/.test(p)));
  assert.ok(problems.some((p) => /duplicates are \[\]/.test(p)));
});

test('a report whose own row count and hash are wrong: caught', () => {
  const dir = damagedCopy(ORIGINAL, { repin: false });
  const problems = expectProblems(dir, ['report'], {
    afterEmit: ({ appOut }) => {
      const file = path.join(appOut, 'data', 'meta.json');
      const meta = JSON.parse(readFileSync(file, 'utf8'));
      meta.report.rows = 568;
      meta.report.sha256 = '0'.repeat(64);
      writeFileSync(file, JSON.stringify(meta));
    },
  });
  assert.ok(problems.some((p) => /^report: rows is 568/.test(p)));
  assert.ok(problems.some((p) => /^report: sha256 is 0{64}/.test(p)));
});

// ---- the config's pin -----------------------------------------------------

test('a config that pins another hash or another row count than the expectation: caught, with the data itself intact', () => {
  const dir = damagedCopy(ORIGINAL, { repin: false });
  const configPath = path.join(dir, 'archive.config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  config.source.sha256 = createHash('sha256').update('something else').digest('hex');
  config.source.expectRows = 570;
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  const problems = expectProblems(dir, ['config', 'build']);
  assert.ok(problems.some((p) => /^config: source\.sha256 is /.test(p)));
  assert.ok(problems.some((p) => /^config: source\.expectRows is 570/.test(p)));
  assert.ok(!problems.some((p) => /^sha256:/.test(p)), 'the file itself is still the pinned one');
});

// ---- headers and a changed category value ---------------------------------

test('headers that differ from the expectation: caught on their own', () => {
  const wrong = { ...EXPECTED, columns: [...EXPECTED.columns].reverse() };
  const { problems } = checkApp({ id: ID, appDir: REAL, expected: wrong });
  assert.ok(problems.some((p) => p.startsWith('headers:')));
  assert.ok(!problems.some((p) => p.startsWith('sha256:')), 'the data is intact');
});

test('an ownership value changed in one row (GOVT to GOVT.): the value count fails as well as the hash', () => {
  expectProblems(damagedCopy(edited(300, (line) => line.replace('GOVT', 'GOVT.'))), ['ownership values', 'sha256']);
});

// ---- the expectation file -------------------------------------------------

test('an expectation that no longer matches the data is a problem, not a thing to fix by editing it', () => {
  const wrong = { ...EXPECTED, rows: 568, missing: { ...EXPECTED.missing, power_w: 272 } };
  const { problems } = checkApp({ id: ID, appDir: REAL, expected: wrong });
  assert.ok(problems.some((p) => p.startsWith('row count:')));
  assert.ok(problems.some((p) => p.startsWith('missing:')));
  assert.ok(problems.some((p) => p.startsWith('config:')));
});

test('an expectation file for another app is rejected', () => {
  const { problems } = checkApp({ id: ID, appDir: REAL, expected: { ...EXPECTED, id: 'something-else' } });
  assert.ok(problems.some((p) => p.startsWith('expectation:')));
});

test('the real data.csv was not touched by any case above', () => {
  assert.ok(readFileSync(path.join(REAL, 'data.csv')).equals(ORIGINAL));
});
