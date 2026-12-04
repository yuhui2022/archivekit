import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStore, loadStore, withDefaults, StoreError,
  DEFAULT_PAGE_SIZE, DEFAULT_LANG, CELL_SEPARATOR,
} from '../runtime/store.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';

const fresh = () => thirdArchive();
const store = () => {
  const { records, meta } = fresh();
  return buildStore(records, meta);
};
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// A tiny archive built by hand, for the cases the fixture does not cover.
function tiny({ columns, rows, headers }) {
  return {
    records: { v: 1, headers, rows },
    meta: { config: { columns }, report: {} },
  };
}

// ---- index sizes ----

test('store: every index has one entry per row', () => {
  const s = store();
  assert.equal(s.n, 30);
  assert.equal(s.rows.length, 30);
  assert.equal(s.haystack.length, 30);
  assert.deepEqual([...s.facets.keys()], ['city']);
  assert.equal(s.facets.get('city').ids.length, 30);
  assert.deepEqual([...s.numbers.keys()], ['year']);
  assert.equal(s.numbers.get('year').length, 30);
});

test('store: only searchable columns are in the search index, in config order', () => {
  const s = store();
  assert.deepEqual(s.searchKeys, ['title', 'city', 'note']);
  assert.equal(s.haystack[0], ['山海經', 'bei, jing', 'plain'].join(CELL_SEPARATOR));
  for (const text of s.haystack) assert.equal(text.split(CELL_SEPARATOR).length, 3);
  // "code" and "year" are not searchable, so their values are not in the index.
  assert.ok(!s.haystack.some((text) => text.includes('0010')));
  assert.ok(!s.haystack.some((text) => text.includes('1617')));
});

test('store: the search index is lowercase, and rows keep their case', () => {
  const s = store();
  assert.equal(s.haystack[3], ['紅樓夢', 'suzhou', 'alpha beta gamma'].join(CELL_SEPARATOR));
  assert.equal(s.cell(3, 'note'), 'ALPHA Beta gamma');
  assert.equal(s.cell(2, 'title'), 'Item <b>bold</b> & more');
  assert.equal(s.haystack[2].split(CELL_SEPARATOR)[0], 'item <b>bold</b> & more');
});

test('store: Chinese is indexed as it is, with no variant folding', () => {
  const s = store();
  const hant = s.haystack.findIndex((text) => text.startsWith('后漢書'));
  const hans = s.haystack.findIndex((text) => text.startsWith('后汉书'));
  assert.ok(hant >= 0 && hans >= 0 && hant !== hans);
  assert.ok(!s.haystack[hant].includes('汉'));
});

// ---- facets ----

test('store: facet dictionary is ordered by frequency, then by code unit', () => {
  const { independentRows } = fresh();
  const s = store();
  const facet = s.facets.get('city');
  const tally = new Map();
  for (const cells of independentRows) tally.set(cells[1], (tally.get(cells[1]) ?? 0) + 1);
  const expected = [...tally.keys()].sort((a, b) => (tally.get(b) - tally.get(a)) || byCodeUnit(a, b));
  assert.deepEqual(facet.values, expected);
  assert.deepEqual([...facet.counts], expected.map((v) => tally.get(v)));
  assert.equal(facet.counts.reduce((a, b) => a + b, 0), 30);
  // A frequency tie is broken by code-unit order.
  assert.ok(new Set(facet.counts).size < facet.counts.length, 'the fixture has a frequency tie');
});

test('store: every row has the ID of its own city value', () => {
  const s = store();
  const facet = s.facets.get('city');
  for (let r = 0; r < s.n; r++) assert.equal(facet.values[facet.ids[r]], s.cell(r, 'city'));
  assert.equal(facet.lookup.get('Suzhou'), facet.values.indexOf('Suzhou'));
});

test('store: a city with a comma or a quote is one value, unchanged', () => {
  const facet = store().facets.get('city');
  assert.ok(facet.values.includes('Bei, Jing'));
  assert.ok(facet.values.includes('Say "hi"'));
});

test('store: an empty cell is its own facet value', () => {
  const s = store();
  const facet = s.facets.get('city');
  assert.equal(facet.values[facet.missingId], '');
  assert.equal(facet.counts[facet.missingId], 3);
  assert.equal(s.report.columns.city.missing, 3);
});

test('store: a facet with no empty cell has missingId -1', () => {
  const { records, meta } = tiny({
    headers: ['k'],
    rows: [['a'], ['b'], ['a']],
    columns: [{ key: 'k', header: 'k', type: 'category', filter: 'facet', search: false }],
  });
  const facet = buildStore(records, meta).facets.get('k');
  assert.equal(facet.missingId, -1);
  assert.deepEqual(facet.values, ['a', 'b']);
});

// ---- numbers ----

test('store: a missing number is NaN and a present number is its value', () => {
  const s = store();
  const year = s.numbers.get('year');
  assert.ok(Number.isNaN(year[1]));
  assert.equal(year[0], 1500);
  assert.equal(year[2], 1600.5);
  assert.equal(year[7], -3);
  assert.equal(year[9], 42); // "0042": the value is a number, the stored cell keeps its zeros
  assert.equal(s.cell(9, 'year'), '0042');
});

test('store: the number of NaN entries equals the missing count in the build report', () => {
  const s = store();
  const nan = [...s.numbers.get('year')].filter(Number.isNaN).length;
  assert.equal(nan, 4);
  assert.equal(nan, s.report.columns.year.missing);
});

// ---- values untouched (requirement 2.2) ----

test('store: rows are the records.json rows, and equal a second reading of the CSV', () => {
  const { records, meta, independentRows } = fresh();
  const s = buildStore(records, meta);
  assert.equal(s.rows, records.rows);
  assert.deepEqual(s.rows, independentRows);
});

test('store: building the store does not change the input', () => {
  const { records, meta } = fresh();
  const before = JSON.stringify({ records, meta });
  buildStore(records, meta);
  assert.equal(JSON.stringify({ records, meta }), before);
});

test('store: long values, line breaks, empty cells and markup characters stay as they are', () => {
  const s = store();
  assert.equal(s.cell(14, 'note').length, 600);
  assert.equal(s.cell(1, 'note'), 'line one\nline two');
  assert.equal(s.cell(28, 'note'), 'song ci\r\nwith CRLF');
  assert.equal(s.cell(19, 'title'), '');
  assert.equal(s.cell(2, 'title'), 'Item <b>bold</b> & more');
  assert.equal(s.cell(12, 'city'), '');
});

test('store: an exact duplicate row is kept as two rows', () => {
  const s = store();
  assert.deepEqual(s.rows[9], s.rows[10]);
  assert.notEqual(s.rows[9], s.rows[10]);
  assert.equal(s.n, 30);
});

test('store: columns carry the position of their header in the CSV', () => {
  const s = store();
  assert.deepEqual(s.columns.map((c) => [c.key, c.index]), [
    ['title', 0], ['city', 1], ['year', 2], ['note', 3], ['code', 4],
  ]);
  assert.equal(s.column.get('code').index, 4);
});

test('store: a column key that is also an Object.prototype name works', () => {
  const { records, meta } = tiny({
    headers: ['c'],
    rows: [['x'], ['y']],
    columns: [{ key: 'constructor', header: 'c', type: 'category', filter: 'facet', search: true }],
  });
  const s = buildStore(records, meta);
  assert.equal(s.facets.get('constructor').values.length, 2);
  assert.equal(s.cell(1, 'constructor'), 'y');
  assert.equal(s.facets.has('toString'), false);
});

test('store: an archive with no rows builds empty indexes', () => {
  const { records, meta } = tiny({
    headers: ['t', 'n'],
    rows: [],
    columns: [
      { key: 't', header: 't', type: 'category', filter: 'facet', search: true },
      { key: 'n', header: 'n', type: 'number', filter: 'range', search: false },
    ],
  });
  const s = buildStore(records, meta);
  assert.equal(s.n, 0);
  assert.deepEqual(s.haystack, []);
  assert.equal(s.facets.get('t').values.length, 0);
  assert.equal(s.numbers.get('n').length, 0);
});

// ---- defaults ----

test('defaults: a meta without pageSize gives 50, and an explicit pageSize is kept', () => {
  assert.equal(DEFAULT_PAGE_SIZE, 50);
  assert.equal(withDefaults({ ui: { searchPlaceholder: 'x' }, columns: [] }).ui.pageSize, 50);
  assert.equal(withDefaults({ columns: [] }).ui.pageSize, 50);
  assert.equal(withDefaults({ ui: { pageSize: 25 }, columns: [] }).ui.pageSize, 25);
  assert.equal(withDefaults({ ui: { pageSize: 200 }, columns: [] }).ui.pageSize, 200);
});

test('defaults: a column without lang gives en, and an explicit lang is kept', () => {
  assert.equal(DEFAULT_LANG, 'en');
  const out = withDefaults({ columns: [{ key: 'a' }, { key: 'b', lang: 'zh-Hant' }] });
  assert.deepEqual(out.columns.map((c) => c.lang), ['en', 'zh-Hant']);
});

test('defaults: withDefaults does not change its input', () => {
  const config = { ui: {}, columns: [{ key: 'a' }] };
  const before = JSON.stringify(config);
  const out = withDefaults(config);
  assert.equal(JSON.stringify(config), before);
  assert.notEqual(out, config);
  assert.notEqual(out.columns[0], config.columns[0]);
});

test('defaults: the fixture meta has neither default, and the store applies both', () => {
  const { records, meta } = fresh();
  assert.equal('pageSize' in meta.config.ui, false);
  assert.ok(meta.config.columns.every((c) => c.key === 'title' || !('lang' in c)));
  const s = buildStore(records, meta);
  assert.equal(s.config.ui.pageSize, 50);
  assert.deepEqual(s.columns.map((c) => c.lang), ['zh-Hant', 'en', 'en', 'en', 'en']);
  assert.equal(meta.config.ui.pageSize, undefined, 'the meta object is not changed');
});

// ---- bad data ----

function expectStoreError(fn, file, pattern) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.file, file);
    assert.ok(error.message.startsWith(`${file}: `), error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
}

test('store: records.json with another format version is refused', () => {
  const { records, meta } = fresh();
  records.v = 2;
  expectStoreError(() => buildStore(records, meta), 'records.json', /version 2/);
});

test('store: a ragged row is refused and named by its number', () => {
  const { records, meta } = fresh();
  records.rows[4].pop();
  expectStoreError(() => buildStore(records, meta), 'records.json', /row 5 /);
});

test('store: a cell that is not a string is refused', () => {
  const { records, meta } = fresh();
  records.rows[2][2] = 1600.5;
  expectStoreError(() => buildStore(records, meta), 'records.json', /row 3, column 3/);
});

test('store: a config header that is not in records.json is refused', () => {
  const { records, meta } = fresh();
  meta.config.columns[1].header = 'town';
  expectStoreError(() => buildStore(records, meta), 'meta.json', /"town"/);
});

test('store: records.json that is not an object, and meta.json without columns, are refused', () => {
  const { records, meta } = fresh();
  expectStoreError(() => buildStore(null, meta), 'records.json');
  expectStoreError(() => buildStore(records, {}), 'meta.json', /columns/);
});

// ---- loading ----

function stubFetch(files) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const hit = files[url];
    if (hit instanceof Error) throw hit;
    if (hit === undefined) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => hit };
  };
  return { fetchImpl, calls };
}

test('loadStore: fetches both files from a relative folder and builds the store', async () => {
  const { records, meta } = fresh();
  const { fetchImpl, calls } = stubFetch({
    'data/records.json': JSON.stringify(records),
    'data/meta.json': JSON.stringify(meta),
  });
  const s = await loadStore('data/', fetchImpl);
  assert.equal(s.n, 30);
  assert.deepEqual(calls.sort(), ['data/meta.json', 'data/records.json']);
});

test('loadStore: a folder without a trailing slash works', async () => {
  const { records, meta } = fresh();
  const { fetchImpl } = stubFetch({
    'data/records.json': JSON.stringify(records),
    'data/meta.json': JSON.stringify(meta),
  });
  assert.equal((await loadStore('data', fetchImpl)).n, 30);
});

test('loadStore: a missing file is reported by name with the HTTP status', async () => {
  const { records } = fresh();
  const { fetchImpl } = stubFetch({ 'data/records.json': JSON.stringify(records) });
  await assert.rejects(loadStore('data/', fetchImpl), (error) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.file, 'meta.json');
    assert.match(error.message, /HTTP 404/);
    return true;
  });
});

test('loadStore: invalid JSON is reported by name', async () => {
  const { meta } = fresh();
  const { fetchImpl } = stubFetch({
    'data/records.json': '{"v":1,',
    'data/meta.json': JSON.stringify(meta),
  });
  await assert.rejects(loadStore('data/', fetchImpl), (error) => {
    assert.equal(error.file, 'records.json');
    assert.match(error.message, /not valid JSON/);
    return true;
  });
});

test('loadStore: a network failure is reported by name', async () => {
  const { records, meta } = fresh();
  const { fetchImpl } = stubFetch({
    'data/records.json': new Error('offline'),
    'data/meta.json': JSON.stringify(meta),
  });
  await assert.rejects(loadStore('data/', fetchImpl), (error) => {
    assert.equal(error.file, 'records.json');
    assert.match(error.message, /offline/);
    return true;
  });
  assert.ok(records);
});
