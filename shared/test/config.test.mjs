import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateConfig, assertValidConfig, FIELDS, TYPES, ROLES } from '../build/config.mjs';

const HEADERS = ['name', 'area', 'size', '定位单元', 'notes'];
const FOLDER = 'sample-archive';

// A valid config. Each test copies it and breaks one thing.
const base = () => ({
  id: FOLDER,
  title: 'Sample archive',
  description: 'A small archive used only in tests.',
  source: {
    csv: 'data.csv',
    originalFileName: 'sample.csv',
    expectRows: 3,
    sha256: 'a'.repeat(64),
    citation: 'Source: a test fixture.',
  },
  ui: { searchPlaceholder: 'Search the sample', pageSize: 50 },
  defaultSort: 'name',
  columns: [
    { header: 'name', key: 'name', label: 'Name', type: 'text', search: true, filter: null, sort: true, role: 'title' },
    { header: 'area', key: 'area', label: 'Area', type: 'category', search: true, filter: 'facet', sort: true, role: 'subtitle' },
    { header: 'size', key: 'size', label: 'Size', type: 'number', search: false, filter: 'range', sort: true, role: 'subtitle' },
    {
      header: '定位单元', key: 'unit', label: 'Unit', type: 'category', search: false, filter: 'facet', sort: false,
      role: 'detail-only', lang: 'zh-Hant', expectAscii: true, glosses: { 甲: 'first' },
    },
    { header: 'notes', key: 'notes', label: 'Notes', type: 'text', search: true, filter: null, sort: false, role: 'detail-only' },
  ],
  qualityNotes: [{ about: 'size', text: 'Some cells are empty.' }],
});

const ctx = { headers: HEADERS, folder: FOLDER };
const check = (config, context = ctx) => validateConfig(config, context);
const paths = (result) => result.problems.map((p) => p.path);

// Break the base config with `mutate`, then expect a problem at `path` whose message contains `part`.
function expectProblem(name, mutate, path, part) {
  test(name, () => {
    const config = base();
    mutate(config);
    const result = check(config);
    assert.equal(result.ok, false, 'config should be invalid');
    const hit = result.problems.find((p) => p.path === path);
    assert.ok(hit, `expected a problem at ${path}, got: ${paths(result).join(', ') || 'none'}`);
    if (part) assert.ok(hit.message.includes(part), `message ${JSON.stringify(hit.message)} should include ${JSON.stringify(part)}`);
  });
}

test('a valid config passes with no problems and no warnings', () => {
  const result = check(base());
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.ok, true);
});

test('a minimal config passes: optional fields left out', () => {
  const config = {
    id: FOLDER,
    title: 'T',
    description: 'D',
    source: { csv: 'data.csv', citation: 'C' },
    columns: [{ header: 'name', key: 'name', label: 'Name', type: 'text', role: 'title' }],
  };
  const result = check(config, { headers: ['name'], folder: FOLDER });
  assert.deepEqual(result.problems, []);
});

test('the header and folder checks are skipped when the context has neither', () => {
  const config = base();
  config.id = 'any-other-id';
  config.columns[0].header = 'not in any csv';
  assert.equal(check(config, {}).ok, true);
});

test('defaultSort may be null', () => {
  const config = base();
  config.defaultSort = null;
  assert.equal(check(config).ok, true);
});

// ---- rules named in the task ----

expectProblem(
  'missing header: names the header, lists the CSV headers, and gives the column path',
  (c) => { c.columns[3].header = '缺失列'; },
  'columns[3].header',
  '"缺失列" not found in data.csv (found: "name", "area", "size", "定位单元", "notes")',
);

test('missing header: the full text starts with the path', () => {
  const config = base();
  config.columns[3].header = 'gone';
  const [problem] = check(config).problems;
  assert.match(problem.text, /^columns\[3\]\.header "gone" not found in data\.csv \(found: /);
});

expectProblem('duplicate key', (c) => { c.columns[2].key = 'name'; }, 'columns[2].key', 'duplicate key "name"');

expectProblem(
  'no title column',
  (c) => { c.columns[0].role = 'subtitle'; },
  'columns',
  'exactly one column with role "title"',
);

expectProblem(
  'two title columns: the second one is reported',
  (c) => { c.columns[1].role = 'title'; },
  'columns[1].role',
  'only one is allowed',
);

expectProblem(
  'facet on a number column',
  (c) => { c.columns[2].filter = 'facet'; },
  'columns[2].filter',
  'needs type "category"',
);

expectProblem(
  'range on a text column',
  (c) => { c.columns[0].filter = 'range'; },
  'columns[0].filter',
  'needs type "number"',
);

expectProblem(
  'defaultSort names an unsortable column',
  (c) => { c.defaultSort = 'notes'; },
  'defaultSort',
  'not sortable',
);

expectProblem(
  'defaultSort names an unknown column',
  (c) => { c.defaultSort = 'nope'; },
  'defaultSort',
  'not the key of any column',
);

expectProblem(
  'id differs from the folder name',
  (c) => { c.id = 'other-archive'; },
  'id',
  'must equal the app folder name "sample-archive"',
);

for (const bad of [9, 201, 0, -50, 50.5, '50', null]) {
  expectProblem(
    `pageSize ${JSON.stringify(bad)} is rejected`,
    (c) => { c.ui.pageSize = bad; },
    'ui.pageSize',
    'from 10 to 200',
  );
}

for (const good of [10, 50, 200]) {
  test(`pageSize ${good} is accepted`, () => {
    const config = base();
    config.ui.pageSize = good;
    assert.equal(check(config).ok, true);
  });
}

// ---- unknown fields, at every level ----

expectProblem('unknown top-level field', (c) => { c.colour = 'red'; }, 'colour', 'unknown field');
expectProblem('unknown source field', (c) => { c.source.url = 'x'; }, 'source.url', 'unknown field');
expectProblem('unknown ui field', (c) => { c.ui.theme = 'x'; }, 'ui.theme', 'unknown field');
expectProblem('unknown column field', (c) => { c.columns[1].facet = true; }, 'columns[1].facet', 'unknown field');
expectProblem('unknown quality note field', (c) => { c.qualityNotes[0].level = 'x'; }, 'qualityNotes[0].level', 'unknown field');

// ---- other design rules ----

expectProblem('facet on a text column', (c) => { c.columns[0].filter = 'facet'; }, 'columns[0].filter', 'needs type "category"');
expectProblem('range on a category column', (c) => { c.columns[1].filter = 'range'; }, 'columns[1].filter', 'needs type "number"');
expectProblem('filter value outside facet, range and null', (c) => { c.columns[1].filter = 'dropdown'; }, 'columns[1].filter', 'must be "facet", "range" or null');
expectProblem('type value outside text, number and category', (c) => { c.columns[1].type = 'date'; }, 'columns[1].type', 'must be one of text, number, category');
expectProblem('role value outside the three roles', (c) => { c.columns[1].role = 'hidden'; }, 'columns[1].role', 'must be one of title, subtitle, detail-only');

for (const badKey of ['Name', '1abc', 'a-b', 'a b', '', '_a', 'é']) {
  expectProblem(`key ${JSON.stringify(badKey)} breaks the key pattern`, (c) => { c.columns[2].key = badKey; }, 'columns[2].key');
}

for (const goodKey of ['a', 'a1', 'power_w', 'freq_khz', 'x_9_y']) {
  test(`key ${JSON.stringify(goodKey)} matches the key pattern`, () => {
    const config = base();
    config.columns[2].key = goodKey;
    config.qualityNotes[0].about = goodKey; // the note points at the renamed column
    assert.equal(check(config).ok, true);
  });
}

expectProblem('duplicate header in the config', (c) => { c.columns[4].header = 'name'; }, 'columns[4].header', 'already used by columns[0]');
expectProblem('quality note about an unknown column', (c) => { c.qualityNotes[0].about = 'nope'; }, 'qualityNotes[0].about', 'not the key of any column');
expectProblem('bad language tag', (c) => { c.columns[3].lang = 'zh_Hant'; }, 'columns[3].lang', 'BCP 47');
expectProblem('non-boolean search flag', (c) => { c.columns[0].search = 'yes'; }, 'columns[0].search', 'true or false');
expectProblem('empty gloss text', (c) => { c.columns[3].glosses['甲'] = ''; }, 'columns[3].glosses["甲"]', 'non-empty string');
expectProblem('sha256 of the wrong shape', (c) => { c.source.sha256 = 'ABC'; }, 'source.sha256', '64 lowercase hex');
expectProblem('negative expectRows', (c) => { c.source.expectRows = -1; }, 'source.expectRows');
expectProblem('csv name with a folder part', (c) => { c.source.csv = '../data.csv'; }, 'source.csv', 'no folder');
expectProblem('missing citation', (c) => { delete c.source.citation; }, 'source.citation', 'is required');
expectProblem('missing title', (c) => { delete c.title; }, 'title', 'is required');
expectProblem('missing source', (c) => { delete c.source; }, 'source', 'is required');
expectProblem('missing columns', (c) => { delete c.columns; }, 'columns', 'is required');
expectProblem('empty columns', (c) => { c.columns = []; }, 'columns', 'at least one column');
expectProblem('column that is not an object', (c) => { c.columns[1] = 'area'; }, 'columns[1]', 'must be an object');
expectProblem('id with capitals', (c) => { c.id = 'Sample'; }, 'id');

test('a config that is not an object fails at the root', () => {
  for (const bad of [null, [], 'text', 5]) {
    const result = check(bad);
    assert.equal(result.ok, false);
    assert.deepEqual(paths(result), ['$']);
  }
});

// ---- every problem in one pass ----

test('returns every problem in one pass, each with its own path', () => {
  const config = base();
  config.id = 'wrong';
  config.columns[0].header = 'gone';
  config.columns[2].key = 'name';
  config.qualityNotes[0].about = 'name'; // 'size' is no longer a key once column 2 is renamed
  config.columns[1].filter = 'range';
  config.ui.pageSize = 5;
  config.extra = true;
  const result = check(config);
  assert.deepEqual(
    [...paths(result)].sort(),
    ['columns[0].header', 'columns[1].filter', 'columns[2].key', 'extra', 'id', 'ui.pageSize'].sort(),
  );
});

test('assertValidConfig throws one error that lists every problem', () => {
  const config = base();
  config.id = 'wrong';
  config.columns[0].header = 'gone';
  assert.throws(
    () => assertValidConfig(config, ctx),
    (err) => /2 problem\(s\)/.test(err.message) && err.message.includes('columns[0].header') && /\n {2}id /.test(err.message),
  );
});

test('assertValidConfig returns the warnings for a valid config', () => {
  const config = base();
  const warnings = assertValidConfig(config, { headers: [...HEADERS, 'extra col'], folder: FOLDER });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].text, 'headers[5] CSV column "extra col" is not in the config');
});

// ---- warnings (requirement 1.5) ----

test('a CSV header that the config does not mention gives a warning, not a problem', () => {
  const result = check(base(), { headers: [...HEADERS, 'unused'], folder: FOLDER });
  assert.equal(result.ok, true);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].path, 'headers[5]');
});

// ---- the validator is pure ----

test('the validator does not change the config it is given', () => {
  const config = base();
  const copy = structuredClone(config);
  check(config);
  assert.deepEqual(config, copy);
});

// ---- the schema file documents the same fields as the validator ----

test('archive.config.schema.json lists the same fields and values as the validator', () => {
  const schema = JSON.parse(
    readFileSync(fileURLToPath(new URL('../schema/archive.config.schema.json', import.meta.url)), 'utf8'),
  );
  const names = (obj) => Object.keys(obj.properties).sort();
  assert.deepEqual(names(schema), [...FIELDS.root].sort());
  assert.deepEqual(names(schema.properties.source), [...FIELDS.source].sort());
  assert.deepEqual(names(schema.properties.ui), [...FIELDS.ui].sort());
  assert.deepEqual(names(schema.properties.columns.items), [...FIELDS.column].sort());
  assert.deepEqual(names(schema.properties.qualityNotes.items), [...FIELDS.qualityNote].sort());
  assert.deepEqual(schema.properties.columns.items.properties.type.enum, TYPES);
  assert.deepEqual(schema.properties.columns.items.properties.role.enum, ROLES);
});
