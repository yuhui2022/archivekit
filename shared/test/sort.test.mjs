import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStore } from '../runtime/store.mjs';
import { run } from '../runtime/query.mjs';
import { sortIds, effectiveSort } from '../runtime/sort.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';
import { ming, mulberry32 } from './helpers/ming.mjs';

const fixtureStore = () => {
  const { records, meta } = thirdArchive();
  return buildStore(records, meta);
};
const all = (store) => Uint32Array.from({ length: store.n }, (_, i) => i);
const order = (store, key, dir, ids = all(store)) => [...sortIds(store, ids, { key, dir })];

// A small store by hand. `columns` is [key, type]. Every column is sortable.
function mini(columns, rows, defaultSort = null) {
  const defs = columns.map(([key, type]) => ({ key, header: key, type, filter: null, search: false, sort: true }));
  return buildStore(
    { v: 1, headers: defs.map((d) => d.header), rows },
    { config: { columns: defs, defaultSort }, report: {} },
  );
}
const column = (values, type = 'text') => mini([['c', type]], values.map((v) => [v]));

// ---- number columns ----

test('sort: numbers sort by value, so 9 comes before 10', () => {
  const s = mini([['n', 'number'], ['t', 'text']], [
    ['10', '10'], ['9', '9'], ['100', '100'], ['2', '2'], ['', ''], ['-5', '-5'],
  ]);
  assert.deepEqual(order(s, 'n', 'asc'), [5, 3, 1, 0, 2, 4]); // -5, 2, 9, 10, 100, missing
  assert.deepEqual(order(s, 'n', 'desc'), [2, 0, 1, 3, 5, 4]); // 100, 10, 9, 2, -5, missing
  // The same values in a text column sort as text: "-5", "10", "100", "2", "9".
  assert.deepEqual(order(s, 't', 'asc'), [5, 0, 2, 3, 1, 4]);
});

test('sort: negative numbers and decimals are ordered by value', () => {
  const s = column(['1.5', '-1.5', '0', '-10', '1.25', '10'], 'number');
  assert.deepEqual(order(s, 'c', 'asc'), [3, 1, 2, 4, 0, 5]);
  assert.deepEqual(order(s, 'c', 'desc'), [5, 0, 4, 2, 1, 3]);
});

test('sort: numbers that are equal keep CSV order, whatever their zeros', () => {
  const s = column(['42', '0042', '41', '042'], 'number');
  assert.deepEqual(order(s, 'c', 'asc'), [2, 0, 1, 3]);
  assert.deepEqual(order(s, 'c', 'desc'), [0, 1, 3, 2]);
});

test('sort: the fixture year column, ascending and descending, with missing last in both', () => {
  const s = fixtureStore();
  assert.deepEqual(order(s, 'year', 'asc'), [
    7, 9, 10, 22, 23, 24, 25, 0, 26, 5, 21, 4, 8, 28, 2, 6, 18, 19, 11, 17, 3, 12, 27, 15, 14, 16,
    1, 13, 20, 29,
  ]);
  assert.deepEqual(order(s, 'year', 'desc'), [
    16, 14, 15, 27, 3, 12, 17, 11, 19, 18, 6, 2, 28, 8, 4, 21, 5, 26, 0, 25, 24, 23, 22, 9, 10, 7,
    1, 13, 20, 29,
  ]);
});

// ---- text columns ----

test('sort: text uses code-unit order, not the locale', () => {
  const s = column(['b', 'B', 'a', 'A']);
  // Upper case comes first in code-unit order. A locale sort would give a, A, b, B.
  assert.deepEqual(order(s, 'c', 'asc'), [3, 1, 2, 0]);
  assert.deepEqual(order(s, 'c', 'desc'), [0, 2, 1, 3]);
});

test('sort: code-unit order puts a character beyond U+FFFF before U+FF21', () => {
  // U+20000 is the code units D840 DC00. U+FF21 is FF21. Code-unit order puts D840 first.
  // Code-point order would put U+FF21 first.
  const s = column(['\uFF21', '\u{20000}', 'z']);
  assert.deepEqual(order(s, 'c', 'asc'), [2, 1, 0]);
});

test('sort: Chinese text is ordered by code unit', () => {
  const s = column(['山', '一', '水', '三']);
  const expected = ['山', '一', '水', '三'].map((v, i) => [v, i]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, i]) => i);
  assert.deepEqual(order(s, 'c', 'asc'), expected);
});

test('sort: an empty cell is missing and sorts last in both directions, with ties in CSV order', () => {
  const s = column(['b', '', 'a', '', 'b', 'a']);
  assert.deepEqual(order(s, 'c', 'asc'), [2, 5, 0, 4, 1, 3]);
  assert.deepEqual(order(s, 'c', 'desc'), [0, 4, 2, 5, 1, 3]);
});

test('sort: a cell with only a space is a value, not a missing value', () => {
  const s = column(['b', ' ', '', 'a']);
  assert.deepEqual(order(s, 'c', 'asc'), [1, 3, 0, 2]);
  assert.deepEqual(order(s, 'c', 'desc'), [0, 3, 1, 2]);
});

test('sort: equal values keep CSV order in both directions', () => {
  const s = column(['x', 'y', 'x', 'y', 'x']);
  assert.deepEqual(order(s, 'c', 'asc'), [0, 2, 4, 1, 3]);
  assert.deepEqual(order(s, 'c', 'desc'), [1, 3, 0, 2, 4]);
});

test('sort: the fixture title column puts Latin before Chinese, and the empty title last', () => {
  const s = fixtureStore();
  const asc = order(s, 'title', 'asc');
  assert.deepEqual(asc.slice(0, 3), [2, 14, 18]); // "Item…", "Long note row", "Ming Almanac"
  assert.equal(asc[29], 19); // the empty title
  const desc = order(s, 'title', 'desc');
  assert.deepEqual(desc.slice(26), [18, 14, 2, 19]);
  assert.equal(desc[29], 19);
  // The two equal titles (rows 9 and 10) stay in CSV order in both directions.
  assert.equal(asc.indexOf(10), asc.indexOf(9) + 1);
  assert.equal(desc.indexOf(10), desc.indexOf(9) + 1);
});

test('sort: a facet (category) column sorts as text', () => {
  const s = fixtureStore();
  const asc = order(s, 'city', 'asc');
  const cities = asc.map((r) => s.cell(r, 'city'));
  assert.deepEqual(cities.slice(0, 4), ['Bei, Jing', 'Bei, Jing', 'Bei, Jing', 'Bei, Jing']);
  assert.deepEqual(cities.slice(-3), ['', '', '']);
  assert.deepEqual(asc.slice(-3), [12, 13, 27]);
});

// ---- the sort argument ----

test('sort: no sort, an unknown key and an unsortable column leave the order as it came', () => {
  const s = fixtureStore();
  const ids = Uint32Array.from([5, 2, 9, 0]);
  for (const sort of [null, undefined, {}, { key: 'nothing' }, { key: 'note', dir: 'desc' }, { key: 'code' }, 'year', { key: 7 }]) {
    assert.deepEqual([...sortIds(s, ids, sort)], [5, 2, 9, 0], JSON.stringify(sort));
  }
});

test('sort: any direction other than desc means asc', () => {
  const s = fixtureStore();
  const asc = order(s, 'year', 'asc');
  for (const dir of [undefined, 'up', 'ASC', 'DESC', '', null]) {
    assert.deepEqual([...sortIds(s, all(s), { key: 'year', dir })], asc, String(dir));
  }
});

test('sort: sortIds returns a new array and does not change its input', () => {
  const s = fixtureStore();
  const ids = Uint32Array.from([5, 2, 9, 0]);
  const sorted = sortIds(s, ids, { key: 'year', dir: 'asc' });
  assert.deepEqual([...ids], [5, 2, 9, 0]);
  assert.notEqual(sorted, ids);
  assert.notEqual(sortIds(s, ids, null), ids);
  assert.deepEqual([...sorted], [9, 0, 5, 2]); // 42, 1500, 1522, 1589... row 2 is 1600.5
});

test('sort: a subset is sorted among its own rows', () => {
  const s = fixtureStore();
  const subset = Uint32Array.from([29, 16, 7, 0, 1]);
  assert.deepEqual(order(s, 'year', 'asc', subset), [7, 0, 16, 1, 29]);
  assert.deepEqual(order(s, 'year', 'desc', subset), [16, 0, 7, 1, 29]);
});

test('sort: repeated calls and separate stores give independent results', () => {
  const a = column(['b', 'a', 'c']);
  const b = column(['c', 'a', 'b']);
  assert.deepEqual(order(a, 'c', 'asc'), [1, 0, 2]);
  assert.deepEqual(order(b, 'c', 'asc'), [1, 2, 0]);
  assert.deepEqual(order(a, 'c', 'asc'), [1, 0, 2]);
  assert.deepEqual(order(a, 'c', 'desc'), [2, 0, 1]);
});

test('sort: an empty result sorts to an empty result', () => {
  const s = fixtureStore();
  assert.equal(sortIds(s, new Uint32Array(0), { key: 'year', dir: 'asc' }).length, 0);
});

// ---- the default sort ----

test('effectiveSort: the visitor\'s sort wins, then the config default, then null', () => {
  const s = mini([['a', 'text'], ['b', 'number']], [['x', '2']], 'b');
  assert.deepEqual(effectiveSort(s, null), { key: 'b', dir: 'asc' });
  assert.deepEqual(effectiveSort(s, { key: 'a', dir: 'desc' }), { key: 'a', dir: 'desc' });
  assert.deepEqual(effectiveSort(s, { key: 'nothing' }), { key: 'b', dir: 'asc' });
  assert.deepEqual(effectiveSort(s, { key: 'a' }), { key: 'a', dir: 'asc' });
  assert.equal(effectiveSort(fixtureStore(), null), null);
});

test('effectiveSort: a default that names an unsortable or unknown column is ignored', () => {
  const unsortable = buildStore(
    { v: 1, headers: ['a'], rows: [['x']] },
    { config: { columns: [{ key: 'a', header: 'a', type: 'text', sort: false }], defaultSort: 'a' }, report: {} },
  );
  assert.equal(effectiveSort(unsortable, null), null);
  const unknown = mini([['a', 'text']], [['x']], 'zzz');
  assert.equal(effectiveSort(unknown, null), null);
});

test('sort: the config default orders the rows when the visitor has not chosen a sort', () => {
  const s = mini([['a', 'text']], [['c'], ['a'], ['b']], 'a');
  assert.deepEqual([...sortIds(s, all(s), null)], [1, 2, 0]);
  assert.deepEqual([...sortIds(s, all(s), { key: 'a', dir: 'desc' })], [0, 2, 1]);
});

// ---- through run() ----

test('run: results come back in the order of the sort, and report the sort that applied', () => {
  const s = fixtureStore();
  const result = run(s, { sort: { key: 'year', dir: 'desc' }, facets: { city: new Set(['Nanjing']) } });
  assert.deepEqual([...result.ids], [16, 19, 6, 2, 24, 23, 9, 10, 1]);
  assert.equal(result.total, 9);
  assert.deepEqual(result.sort, { key: 'year', dir: 'desc' });
});

test('run: with no sort the rows are in CSV order and sort is null', () => {
  const result = run(fixtureStore(), { q: 'alpha' });
  assert.deepEqual([...result.ids], [3, 4, 8]);
  assert.equal(result.sort, null);
});

test('run: the sort does not change the total or the facet counts', () => {
  const s = fixtureStore();
  const plain = run(s, { ranges: { year: { min: 1600 } } });
  const sorted = run(s, { ranges: { year: { min: 1600 } }, sort: { key: 'title', dir: 'desc' } });
  assert.equal(sorted.total, plain.total);
  assert.deepEqual([...sorted.facetCounts.get('city')], [...plain.facetCounts.get('city')]);
  assert.deepEqual([...sorted.ids].sort((a, b) => a - b), [...plain.ids]);
});

test('run: a config default sort applies to a query with no sort', () => {
  const s = mini([['a', 'text']], [['c'], ['a'], ['b'], ['']], 'a');
  const result = run(s, {});
  assert.deepEqual([...result.ids], [1, 2, 0, 3]);
  assert.deepEqual(result.sort, { key: 'a', dir: 'asc' });
});

// ---- property check against the real Ming data ----

// The reference: sort an array of row positions with the cell values themselves.
function reference(data, key, dir, ids) {
  const col = data.columns.find((c) => c.key === key);
  const value = (r) => {
    const cell = data.rows[r][col.at];
    if (cell === '') return null;
    return col.type === 'number' ? Number(cell) : cell;
  };
  const sign = dir === 'desc' ? -1 : 1;
  return [...ids].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || vb === null) return va === vb ? a - b : va === null ? 1 : -1;
    if (va < vb) return -sign;
    if (va > vb) return sign;
    return a - b;
  });
}

test('Ming data: every column, both directions, over all 10,021 rows, equals a plain reference sort', () => {
  const data = ming();
  const everything = all(data.store);
  for (const col of data.columns) {
    for (const dir of ['asc', 'desc']) {
      assert.deepEqual(order(data.store, col.key, dir), reference(data, col.key, dir, everything), `${col.key} ${dir}`);
    }
  }
});

test('Ming data: 40 seeded random subsets and sorts equal the plain reference', () => {
  const data = ming();
  const rand = mulberry32(20261204);
  for (let i = 0; i < 40; i++) {
    const col = data.columns[Math.floor(rand() * data.columns.length)];
    const dir = rand() < 0.5 ? 'asc' : 'desc';
    const keep = rand();
    const ids = Uint32Array.from({ length: data.store.n }, (_, r) => r).filter(() => rand() < keep);
    assert.deepEqual(order(data.store, col.key, dir, ids), reference(data, col.key, dir, ids), `${col.key} ${dir} #${i}`);
  }
});

test('Ming data: the page column is numeric, with the two rows that have no page last', () => {
  const data = ming();
  const asc = order(data.store, 'page', 'asc');
  const values = asc.map((r) => data.rows[r][data.columns.find((c) => c.key === 'page').at]);
  assert.deepEqual(values.slice(-2), ['', '']);
  const numbers = values.slice(0, -2).map(Number);
  for (let i = 1; i < numbers.length; i++) assert.ok(numbers[i - 1] <= numbers[i]);
  assert.equal(numbers[0], Math.min(...numbers));
  // Text order would put "10" before "2". Numeric order does not.
  assert.ok(values.indexOf('2') < values.indexOf('10'));
});

test('Ming data: run() with a sort on the 665-character pinyin row keeps that row findable', () => {
  const data = ming();
  const result = run(data.store, { sort: { key: 'pinyin', dir: 'asc' } });
  assert.equal(result.total, 10021);
  assert.ok(result.ids.includes(1871));
});
