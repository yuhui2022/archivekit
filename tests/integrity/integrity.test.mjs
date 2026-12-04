// Data-integrity test (Core requirements 2.2, 14.2; Broadcast requirements 11.4 and 11.5).
//
// For every tests/integrity/<id>.expected.json it runs the check in check.mjs on apps/<id>/.
// The rule: data values stay unchanged, and this test checks it. A failure here is never fixed
// by changing an expectation. It is fixed by finding what changed the data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { checkApp, REPO } from './check.mjs';

const HERE = path.join(REPO, 'tests', 'integrity');
const files = readdirSync(HERE).filter((name) => name.endsWith('.expected.json')).sort();

/**
 * The figures that the owner confirmed (steering data-integrity.md and requirements 1.2),
 * written out a second time, here. An expectation file cannot be quietly edited to match a
 * changed CSV, because this table would then disagree with it.
 */
const CONFIRMED = {
  'broadcast-1965': {
    sha256: 'e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74',
    gitBlob: '8bed174f40c537d70e8f95fb68eb56b2ec8eea7f',
    rows: 569,
    emptyPower: 273,
    duplicates: [[182, 183]],
    emptyStationRow: 516,
    commaCells: 4,
  },
};

test('integrity: there is an expectation file, and it is for an app that exists', () => {
  assert.ok(files.length >= 1, 'no tests/integrity/*.expected.json');
  for (const name of files) {
    const id = name.replace(/\.expected\.json$/, '');
    const expected = JSON.parse(readFileSync(path.join(HERE, name), 'utf8'));
    assert.equal(expected.id, id, `${name} names another app`);
    assert.doesNotThrow(() => readFileSync(path.join(REPO, 'apps', id, 'data.csv')), `apps/${id}/data.csv is missing`);
  }
});

for (const name of files) {
  const id = name.replace(/\.expected\.json$/, '');
  const expected = JSON.parse(readFileSync(path.join(HERE, name), 'utf8'));
  const { problems } = checkApp({ id, appDir: path.join(REPO, 'apps', id), expected });
  const about = (...prefixes) => problems.filter((p) => prefixes.some((prefix) => p.startsWith(`${prefix}:`)));
  const none = (list) => assert.deepEqual(list, [], `${id}:\n  ${list.join('\n  ')}`);

  test(`${id}: the file is the pinned one (SHA-256 and git blob), in the config too`, () => {
    none(about('sha256', 'git blob', 'config', 'expectation'));
  });

  test(`${id}: the row count and the headers are as expected`, () => {
    none(about('row count', 'headers', 'row shape', 'independent reader'));
  });

  test(`${id}: records.json equals the independent reading, cell for cell`, () => {
    none(about('records.json', 'build'));
  });

  test(`${id}: the served CSV is byte-identical to data.csv`, () => {
    none(about('served csv'));
  });

  test(`${id}: the build report agrees with the expectations`, () => {
    none(about('report'));
  });

  test(`${id}: every known quirk is still there, unchanged`, () => {
    none(about('missing', 'duplicates', 'empty station', 'comma in city', 'ownership values'));
  });

  test(`${id}: the check finds nothing at all`, () => {
    none(problems);
  });

  const confirmed = CONFIRMED[id];
  if (confirmed) {
    test(`${id}: the expectation file still holds the figures the owner confirmed`, () => {
      assert.equal(expected.sha256, confirmed.sha256);
      assert.equal(expected.gitBlob, confirmed.gitBlob);
      assert.equal(expected.rows, confirmed.rows);
      assert.equal(expected.missing.power_w, confirmed.emptyPower);
      assert.deepEqual(expected.duplicates, confirmed.duplicates);
      assert.equal(expected.emptyStationRows.length, 1);
      assert.equal(expected.emptyStationRows[0].row, confirmed.emptyStationRow);
      assert.equal(expected.commaInCity.count, confirmed.commaCells);
    });
  }
}

test('broadcast-1965: the facts that the requirements state, read straight from the independent reading', async () => {
  const { readRfc4180 } = await import('../../shared/test/helpers/rfc4180.mjs');
  const [headers, ...rows] = readRfc4180(readFileSync(path.join(REPO, 'apps', 'broadcast-1965', 'data.csv'), 'utf8'));
  const col = (name) => rows.map((r) => r[headers.indexOf(name)]);
  assert.equal(rows.length, 569);
  assert.equal(col('power_w').filter((c) => c === '').length, 273, 'requirement 11.4: 273 of 569 have no power');
  assert.deepEqual(rows[181], rows[182], 'requirement 11.5: data rows 182 and 183 are identical');
  assert.deepEqual(rows[181], ['PEKING', 'RADIO PEKING/CHUNGYANG J.K.T.', 'GOVT', '20000', '85.71', '3500']);
  assert.deepEqual(rows[515], ['TIENTSIN', '', 'GOVT', '', '326.10', '920'], 'requirement 11.5: data row 516');
  assert.equal(col('city').filter((c) => c.includes(',')).length, 4);
  assert.equal(col('wavelength_m')[515], '326.10', 'a trailing zero is kept as written');
});
