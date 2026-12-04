import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildStore, CELL_SEPARATOR } from '../runtime/store.mjs';
import { run, parseTerms, QueryError, MAX_FILTERS } from '../runtime/query.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';
import { readRfc4180 } from './helpers/rfc4180.mjs';

const fixtureStore = () => {
  const { records, meta } = thirdArchive();
  return buildStore(records, meta);
};
const ids = (result) => [...result.ids];
// Facet counts as { value: count } for readable assertions.
const named = (store, result, key) => {
  const facet = store.facets.get(key);
  return Object.fromEntries(facet.values.map((value, id) => [value, result.facetCounts.get(key)[id]]));
};

// A small store built by hand. `columns` is [key, type, filter, search].
function mini(columns, rows) {
  const defs = columns.map(([key, type, filter, search]) => ({ key, header: key, type, filter, search }));
  return buildStore(
    { v: 1, headers: defs.map((d) => d.header), rows },
    { config: { columns: defs }, report: {} },
  );
}

// ---- terms ----

test('parseTerms: splits on white space and lowercases Latin text', () => {
  assert.deepEqual(parseTerms('Pi  TAN'), ['pi', 'tan']);
  assert.deepEqual(parseTerms('  a\tb\nc  '), ['a', 'b', 'c']);
  assert.deepEqual(parseTerms(''), []);
  assert.deepEqual(parseTerms('   '), []);
});

test('parseTerms: the ideographic space and the cell separator also separate terms', () => {
  assert.deepEqual(parseTerms('山海\u3000plain'), ['山海', 'plain']);
  assert.deepEqual(parseTerms(`a${CELL_SEPARATOR}b`), ['a', 'b']);
});

test('parseTerms: a value that is not a string gives no terms', () => {
  assert.deepEqual(parseTerms(undefined), []);
  assert.deepEqual(parseTerms(null), []);
  assert.deepEqual(parseTerms(42), []);
});

test('parseTerms: a quoted phrase is one term, with its inner spaces and lowercased', () => {
  assert.deepEqual(parseTerms('"pi tan"'), ['pi tan']);
  assert.deepEqual(parseTerms('"PI Tan"'), ['pi tan']);
  assert.deepEqual(parseTerms('a "b c" d'), ['a', 'b c', 'd']);
  assert.deepEqual(parseTerms('"b c" "d e"'), ['b c', 'd e']);
  assert.deepEqual(parseTerms('"pi  tan"'), ['pi  tan']); // inner spaces are kept as typed
  assert.deepEqual(parseTerms('"山海 經"'), ['山海 經']);
});

test('parseTerms: a quote without a partner is an ordinary character', () => {
  assert.deepEqual(parseTerms('"pi'), ['"pi']);
  assert.deepEqual(parseTerms('pi"'), ['pi"']);
  assert.deepEqual(parseTerms('"pi tan'), ['"pi', 'tan']);
  assert.deepEqual(parseTerms('pi tan"'), ['pi', 'tan"']);
  assert.deepEqual(parseTerms('"'), ['"']);
  assert.deepEqual(parseTerms('""'), ['""']);
  assert.deepEqual(parseTerms('"a" "b'), ['a', '"b']);
});

test('parseTerms: a phrase of only white space is dropped, and the separator never survives in a phrase', () => {
  assert.deepEqual(parseTerms('" " a'), ['a']);
  assert.deepEqual(parseTerms('"\u3000" a'), ['a']);
  assert.deepEqual(parseTerms(`"a${CELL_SEPARATOR}b"`), ['a b']);
});

// ---- empty query ----

test('run: an empty state returns every row in row order', () => {
  const s = fixtureStore();
  for (const state of [undefined, {}, { q: '' }, { q: '  ', facets: {}, ranges: {} }]) {
    const result = run(s, state);
    assert.equal(result.total, 30);
    assert.deepEqual(ids(result), [...Array(30).keys()]);
  }
});

test('run: with no constraint the facet counts equal the whole-archive counts', () => {
  const s = fixtureStore();
  const result = run(s, {});
  assert.deepEqual([...result.facetCounts.get('city')], [...s.facets.get('city').counts]);
  assert.deepEqual(named(s, result, 'city'), {
    Nanjing: 9, Hangzhou: 6, Suzhou: 6, 'Bei, Jing': 4, '': 3, 'Say "hi"': 2,
  });
});

// ---- text search (requirements 3.2 to 3.5) ----

test('run: Latin search is case-insensitive', () => {
  const s = fixtureStore();
  for (const q of ['alpha', 'ALPHA', 'AlPhA']) assert.deepEqual(ids(run(s, { q })), [3, 4, 8]);
});

test('run: Chinese is matched as a substring', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '演義' })), [5, 7]);
  assert.deepEqual(ids(run(s, { q: '義' })), [5, 7]);
});

test('run: Traditional and Simplified forms are not folded together', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '漢書' })), [23, 24]);
  assert.deepEqual(ids(run(s, { q: '汉书' })), [25]);
});

test('run: only searchable columns are searched', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '0010' })), []); // "code" is not searchable
  assert.deepEqual(ids(run(s, { q: '1617' })), []); // "year" is not searchable
  assert.deepEqual(ids(run(s, { q: 'nanjing' })).length, 9); // "city" is searchable
});

test('run: several terms must all match, in any order, in any searchable column', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: 'alpha gamma' })), [3]);
  assert.deepEqual(ids(run(s, { q: 'gamma alpha' })), [3]);
  assert.deepEqual(ids(run(s, { q: 'alpha   beta' })), [3, 4]);
  assert.deepEqual(ids(run(s, { q: '山海 plain' })), [0]);
  assert.deepEqual(ids(run(s, { q: 'jing plain' })), [0]); // city and note
  assert.deepEqual(ids(run(s, { q: 'alpha plain' })), []);
});

test('run: a term never matches across two columns', () => {
  const s = fixtureStore();
  // Row 0: title ends with 經, city starts with "bei". Together they are not in one cell.
  assert.deepEqual(ids(run(s, { q: '經bei' })), []);
  assert.deepEqual(ids(run(s, { q: 'jingplain' })), []);
  // "jing," with its comma is not in row 0 ("bei, jing" has no comma after jing).
  assert.deepEqual(ids(run(s, { q: 'jing, plain' })), []);
  // The separator in the query only splits it into two terms.
  assert.deepEqual(ids(run(s, { q: `經${CELL_SEPARATOR}bei` })), ids(run(s, { q: '經 bei' })));
});

test('run: a quoted phrase matches the exact text, and the same words unquoted match more', () => {
  const s = fixtureStore();
  // Row 3 note "ALPHA Beta gamma". Unquoted, the words may be in any order.
  assert.deepEqual(ids(run(s, { q: 'gamma beta' })), [3]);
  assert.deepEqual(ids(run(s, { q: '"gamma beta"' })), []);
  assert.deepEqual(ids(run(s, { q: '"beta gamma"' })), [3]);
  assert.deepEqual(ids(run(s, { q: '"BETA GAMMA"' })), [3]);
  assert.deepEqual(ids(run(s, { q: '"alpha beta"' })), [3, 4]);
  // Row 15 note "a b c". Unquoted, "a", "b" and "c" match many rows.
  assert.deepEqual(ids(run(s, { q: '"a b c"' })), [15]);
  assert.ok(run(s, { q: 'a b c' }).total > 1);
});

test('run: a phrase and a plain term must both match', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '"alpha beta" gamma' })), [3]);
  assert.deepEqual(ids(run(s, { q: '"alpha beta" plain' })), []);
  assert.deepEqual(ids(run(s, { q: '"alpha beta" "beta gamma"' })), [3]);
});

test('run: a phrase can contain punctuation and Chinese', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '"bei, jing"' })), [0, 11, 17, 22]);
  assert.deepEqual(ids(run(s, { q: '"bei, jing" comma' })), [11]);
  // A quote inside a phrase ends it. `"say "hi"` is the phrase `say ` and the word `hi"`.
  assert.deepEqual(parseTerms('"say "hi"'), ['say ', 'hi"']);
});

test('run: a phrase never matches across two columns', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '經 bei' })), [0]); // two terms, each in its own cell
  assert.deepEqual(ids(run(s, { q: '"經 bei"' })), []); // the phrase would have to span title and city
  assert.deepEqual(ids(run(s, { q: `"經${CELL_SEPARATOR}bei"` })), []);
});

test('run: a quote without a partner is searched as a character', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '"alpha' })), []);
  assert.deepEqual(ids(run(s, { q: 'alpha"' })), []);
  // The term is `"hi`, quote included. Rows 4 and 18 have the city `Say "hi"` and row 5 has `"hi"` in its note.
  assert.deepEqual(ids(run(s, { q: '"hi' })), [4, 5, 18]);
});

test('run: a phrase of only white space is no constraint', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { q: '" " alpha' })), [3, 4, 8]);
  assert.equal(run(s, { q: '" "' }).total, 30);
});

test('run: a line break inside a cell is searchable as it is stored', () => {
  const s = fixtureStore();
  // Row 1 holds "line one\nline two". Both words are in its note.
  assert.deepEqual(ids(run(s, { q: 'line two' })), [1]);
  assert.deepEqual(ids(run(s, { q: 'one' })), [1]);
  // Row 28 holds "song ci\r\nwith CRLF".
  assert.deepEqual(ids(run(s, { q: 'with crlf' })), [28]);
});

test('run: a search with no match returns no rows and zero counts', () => {
  const s = fixtureStore();
  const result = run(s, { q: 'no such text' });
  assert.equal(result.total, 0);
  assert.equal(result.ids.length, 0);
  assert.deepEqual(named(s, result, 'city'), {
    Nanjing: 0, Hangzhou: 0, Suzhou: 0, 'Bei, Jing': 0, '': 0, 'Say "hi"': 0,
  });
});

// ---- facet filters (requirements 4.1, 4.5) ----

test('run: a facet value selects its rows, and values in one facet combine with OR', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { facets: { city: new Set(['Hangzhou']) } })), [5, 7, 14, 21, 26, 29]);
  assert.deepEqual(
    ids(run(s, { facets: { city: new Set(['Hangzhou', 'Bei, Jing']) } })),
    [0, 5, 7, 11, 14, 17, 21, 22, 26, 29],
  );
});

test('run: a facet selection can be a Set or an array', () => {
  const s = fixtureStore();
  assert.deepEqual(
    ids(run(s, { facets: { city: ['Hangzhou'] } })),
    ids(run(s, { facets: { city: new Set(['Hangzhou']) } })),
  );
});

test('run: the empty value selects the rows where the cell is not listed', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { facets: { city: new Set(['']) } })), [12, 13, 27]);
  assert.deepEqual(ids(run(s, { facets: { city: new Set(['', 'Say "hi"']) } })), [4, 12, 13, 18, 27]);
});

test('run: a value with a comma or a quote is selected as one value', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { facets: { city: new Set(['Bei, Jing']) } })), [0, 11, 17, 22]);
  assert.deepEqual(ids(run(s, { facets: { city: new Set(['Say "hi"']) } })), [4, 18]);
  assert.deepEqual(ids(run(s, { facets: { city: new Set(['Bei']) } })), []);
});

test('run: a selected value that does not exist matches no row, and an empty selection is no filter', () => {
  const s = fixtureStore();
  assert.equal(run(s, { facets: { city: new Set(['Atlantis']) } }).total, 0);
  assert.equal(run(s, { facets: { city: new Set(['Atlantis', 'Suzhou']) } }).total, 6);
  assert.equal(run(s, { facets: { city: new Set() } }).total, 30);
  assert.equal(run(s, { facets: { city: [] } }).total, 30);
});

// ---- range filters (requirements 4.2, 4.5) ----

test('run: a range is inclusive and excludes rows with no number', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { ranges: { year: { min: 1600, max: 1700 } } })), [2, 6, 11, 17, 18, 19, 28]);
  // Rows 1, 13, 20 and 29 have no year and never pass a range with a bound.
  const result = run(s, { ranges: { year: { min: -1000, max: 5000 } } });
  assert.equal(result.total, 26);
  for (const row of [1, 13, 20, 29]) assert.ok(!result.ids.includes(row));
});

test('run: a range may have only a minimum or only a maximum', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { ranges: { year: { min: 1800 } } })), [14, 16]);
  assert.deepEqual(ids(run(s, { ranges: { year: { max: 0 } } })), [7]);
  assert.deepEqual(ids(run(s, { ranges: { year: { min: null, max: 42 } } })), [7, 9, 10]);
});

test('run: a range compares numbers, so "0042" is 42 and "-3" is below 0', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { ranges: { year: { min: 42, max: 42 } } })), [9, 10]);
  assert.deepEqual(ids(run(s, { ranges: { year: { min: -3, max: -3 } } })), [7]);
  assert.deepEqual(ids(run(s, { ranges: { year: { min: 1600.25, max: 1600.75 } } })), [2]);
});

test('run: a range with min above max matches nothing', () => {
  assert.equal(run(fixtureStore(), { ranges: { year: { min: 1700, max: 1600 } } }).total, 0);
});

test('run: missing selects only the rows with no number, and ignores min and max', () => {
  const s = fixtureStore();
  assert.deepEqual(ids(run(s, { ranges: { year: { missing: true } } })), [1, 13, 20, 29]);
  assert.deepEqual(ids(run(s, { ranges: { year: { missing: true, min: 1600, max: 1700 } } })), [1, 13, 20, 29]);
});

test('run: a range with no bound and no missing flag is no filter, and bad bounds are ignored', () => {
  const s = fixtureStore();
  for (const range of [{}, { min: null }, { min: NaN }, { max: Infinity }, { min: '1600' }, { missing: false }, null]) {
    assert.equal(run(s, { ranges: { year: range } }).total, 30, JSON.stringify(range));
  }
});

// ---- combined filters (requirement 4.3) ----

test('run: search, facet and range together return only rows that satisfy all of them', () => {
  const s = fixtureStore();
  const state = {
    q: 'a',
    facets: { city: new Set(['Nanjing', 'Suzhou']) },
    ranges: { year: { min: 1590, max: 1700 } },
  };
  const expected = [];
  const { independentRows } = thirdArchive();
  independentRows.forEach((cells, r) => {
    const text = [cells[0], cells[1], cells[3]].map((c) => c.toLowerCase());
    const year = cells[2];
    if (
      text.some((c) => c.includes('a')) &&
      ['Nanjing', 'Suzhou'].includes(cells[1]) &&
      year !== '' && Number(year) >= 1590 && Number(year) <= 1700
    ) expected.push(r);
  });
  assert.ok(expected.length > 0);
  assert.deepEqual(ids(run(s, state)), expected);
});

// ---- facet counts (requirement 4.4) ----

test('run: facet counts follow the search text', () => {
  const s = fixtureStore();
  assert.deepEqual(named(s, run(s, { q: 'alpha' }), 'city'), {
    Nanjing: 0, Hangzhou: 0, Suzhou: 2, 'Bei, Jing': 0, '': 0, 'Say "hi"': 1,
  });
});

test('run: facet counts follow a range filter', () => {
  const s = fixtureStore();
  const result = run(s, { ranges: { year: { min: 1600 } } });
  assert.equal(result.total, 13);
  assert.deepEqual(named(s, result, 'city'), {
    Nanjing: 4, Hangzhou: 1, Suzhou: 3, 'Bei, Jing': 2, '': 2, 'Say "hi"': 1,
  });
});

test('run: a facet\'s own selection is left out of its own counts', () => {
  const s = fixtureStore();
  const state = { facets: { city: new Set(['Nanjing']) }, ranges: { year: { min: 1600 } } };
  const result = run(s, state);
  assert.deepEqual(ids(result), [2, 6, 16, 19]);
  // Same counts as with the range alone: the city selection does not hide the other cities.
  assert.deepEqual(named(s, result, 'city'), named(s, run(s, { ranges: state.ranges }), 'city'));
});

test('run: counts for a facet with no selection follow the other facets', () => {
  const s = mini(
    [['a', 'category', 'facet', false], ['b', 'category', 'facet', false]],
    [['x', 'p'], ['x', 'q'], ['y', 'p'], ['y', 'p'], ['', 'q']],
  );
  const result = run(s, { facets: { a: new Set(['y']) } });
  assert.deepEqual(ids(result), [2, 3]);
  // b has no selection, so its counts follow a: two rows with "p".
  assert.deepEqual(named(s, result, 'b'), { p: 2, q: 0 });
  // a is selected, so its own counts ignore the selection and follow no other filter.
  assert.deepEqual(named(s, result, 'a'), { x: 2, y: 2, '': 1 });
});

test('run: the not listed value has its own count', () => {
  const s = fixtureStore();
  const result = run(s, { ranges: { year: { missing: true } } });
  assert.deepEqual(ids(result), [1, 13, 20, 29]);
  assert.deepEqual(named(s, result, 'city'), {
    Nanjing: 1, Hangzhou: 1, Suzhou: 1, 'Bei, Jing': 0, '': 1, 'Say "hi"': 0,
  });
});

test('run: every column that is a facet has counts, selected or not', () => {
  const s = mini(
    [['a', 'category', 'facet', false], ['b', 'category', 'facet', false], ['c', 'category', null, false]],
    [['x', 'p', '1']],
  );
  const result = run(s, { facets: { a: new Set(['x']) } });
  assert.deepEqual([...result.facetCounts.keys()], ['a', 'b']);
});

// ---- ignored and unusual state ----

test('run: selections on columns that are not filters, and unknown keys, are ignored', () => {
  const s = fixtureStore();
  const state = {
    facets: { note: new Set(['plain']), nothing: new Set(['x']), year: new Set(['1500']) },
    ranges: { city: { min: 1 }, nothing: { min: 1 }, code: { missing: true } },
  };
  assert.equal(run(s, state).total, 30);
});

test('run: an inherited property is not read as a selection', () => {
  const s = mini([['constructor', 'category', 'facet', false]], [['a'], ['b']]);
  assert.equal(run(s, { facets: {} }).total, 2);
  assert.equal(run(s, { facets: { constructor: new Set(['a']) } }).total, 1);
});

test('run: the order of keys in the state does not change the result', () => {
  const s = mini(
    [['a', 'category', 'facet', false], ['b', 'category', 'facet', false], ['n', 'number', 'range', false]],
    [['x', 'p', '1'], ['x', 'q', '2'], ['y', 'p', '3'], ['x', 'p', '']],
  );
  const one = run(s, { facets: { a: ['x'], b: ['p'] }, ranges: { n: { min: 1 } } });
  const two = run(s, { ranges: { n: { min: 1 } }, facets: { b: ['p'], a: ['x'] } });
  assert.deepEqual(ids(one), ids(two));
  assert.deepEqual(ids(one), [0]);
  for (const key of ['a', 'b']) assert.deepEqual([...one.facetCounts.get(key)], [...two.facetCounts.get(key)]);
});

test('run: it does not change the state or the store', () => {
  const { records, meta } = thirdArchive();
  const s = buildStore(records, meta);
  const state = Object.freeze({
    q: 'alpha',
    facets: Object.freeze({ city: Object.freeze(new Set(['Suzhou'])) }),
    ranges: Object.freeze({ year: Object.freeze({ min: 1000 }) }),
  });
  const before = JSON.stringify({ records, meta });
  run(s, state);
  assert.equal(JSON.stringify({ records, meta }), before);
  assert.equal(s.rows, records.rows);
});

test('run: an archive with no rows returns nothing', () => {
  const s = mini([['a', 'category', 'facet', true]], []);
  const result = run(s, { q: 'x', facets: { a: ['y'] } });
  assert.equal(result.total, 0);
  assert.equal(result.facetCounts.get('a').length, 0);
});

// ---- the filter limit ----

// 32 facet columns c0 to c31, three rows. Row 0 is "a" everywhere. Row 1 is "b" only in c31.
// Row 2 is "b" only in c1.
function wide() {
  const columns = Array.from({ length: 32 }, (_, i) => [`c${i}`, 'category', 'facet', true]);
  const rows = [0, 1, 2].map((r) => columns.map((_, i) => (
    (r === 1 && i === 31) || (r === 2 && i === 1) ? 'b' : 'a'
  )));
  return mini(columns, rows);
}
const selectA = (keys) => Object.fromEntries(keys.map((key) => [key, new Set(['a'])]));

test('run: 31 filters at once work, including the one on the last mask bit', () => {
  assert.equal(MAX_FILTERS, 31);
  const s = wide();
  const keys = Array.from({ length: 31 }, (_, i) => `c${i + 1}`); // c1 to c31
  const result = run(s, { facets: selectA(keys) });
  assert.deepEqual(ids(result), [0]);
  // c31 owns bit 31. Its counts leave its own selection out, so row 1 counts for "b".
  assert.deepEqual(named(s, result, 'c31'), { a: 1, b: 1 });
  // c1 owns bit 1 and does the same for row 2.
  assert.deepEqual(named(s, result, 'c1'), { a: 1, b: 1 });
  // c0 has no filter. It counts the rows that pass all 31.
  assert.deepEqual(named(s, result, 'c0'), { a: 1 });
});

test('run: 31 filters and a search term work together', () => {
  const s = wide();
  const keys = Array.from({ length: 31 }, (_, i) => `c${i + 1}`);
  assert.deepEqual(ids(run(s, { q: 'a', facets: selectA(keys) })), [0]);
  assert.deepEqual(ids(run(s, { q: 'b', facets: selectA(keys) })), []);
});

test('run: 32 filters are refused with a message that gives the limit', () => {
  const s = wide();
  const keys = Array.from({ length: 32 }, (_, i) => `c${i}`);
  assert.throws(() => run(s, { facets: selectA(keys) }), (error) => {
    assert.ok(error instanceof QueryError);
    assert.match(error.message, /Too many filters are active \(32\)/);
    assert.match(error.message, /limit is 31/);
    return true;
  });
});

test('run: filters with an empty selection do not count towards the limit', () => {
  const s = wide();
  const facets = selectA(Array.from({ length: 31 }, (_, i) => `c${i}`));
  facets.c31 = new Set();
  assert.equal(run(s, { facets }).total, 3 - 1); // row 2 is "b" in c1, so it fails
});

// ---- property check against the real Ming data ----

const MING_CSV = fileURLToPath(new URL('../../apps/ming-print-index/data.csv', import.meta.url));

// A column list written for this test. The real Ming config belongs to task 4.2.
// Columns are taken by position, so this file holds no Chinese header text.
const MING_COLUMNS = [
  [0, 'initial', 'category', 'facet', false],
  [1, 'title', 'text', null, true],
  [2, 'pinyin', 'text', null, true],
  [3, 'section', 'category', 'facet', true],
  [4, 'page_zh', 'text', null, false],
  [5, 'page', 'number', 'range', false],
  [6, 'source', 'category', 'facet', false],
  [7, 'county', 'category', 'facet', true],
  [8, 'printer', 'category', 'facet', true],
  [9, 'row_no', 'number', 'range', false],
  [10, 'note', 'text', null, true],
];

let mingCache = null;
function ming() {
  if (mingCache) return mingCache;
  const [headers, ...rows] = readRfc4180(readFileSync(MING_CSV, 'utf8'));
  const columns = MING_COLUMNS.map(([at, key, type, filter, search]) => ({
    at, key, header: headers[at], type, filter, search,
  }));
  const store = buildStore(
    { v: 1, headers, rows },
    { config: { columns: columns.map(({ at, ...col }) => col) }, report: {} },
  );
  mingCache = { store, rows, columns };
  return mingCache;
}

// The reference: plain loops over the raw rows, with no haystack, no masks and no IDs.
function brute({ rows, columns }, state) {
  // `state.terms` hands the reference its terms directly, so phrase tests do not depend on parseTerms.
  const terms = state.terms ?? (state.q ?? '').split(/\s+/).filter((t) => t !== '').map((t) => t.toLowerCase());
  const searchable = columns.filter((c) => c.search);
  const facetCols = columns.filter((c) => c.filter === 'facet');
  const rangeCols = columns.filter((c) => c.filter === 'range');
  const lower = rows.map((cells) => searchable.map((c) => cells[c.at].toLowerCase()));

  const failsFacet = (r, c) => {
    const picked = state.facets?.[c.key];
    return picked !== undefined && picked.size > 0 && !picked.has(rows[r][c.at]);
  };
  const failsRange = (r, c) => {
    const range = state.ranges?.[c.key];
    if (!range) return false;
    const cell = rows[r][c.at];
    if (range.missing) return cell !== '';
    if (range.min === undefined && range.max === undefined) return false;
    if (cell === '') return true;
    const v = Number(cell);
    return (range.min !== undefined && v < range.min) || (range.max !== undefined && v > range.max);
  };
  const failsText = (r) => !terms.every((t) => lower[r].some((cell) => cell.includes(t)));

  const failsOnly = (r, skip) => (
    failsText(r) ||
    facetCols.some((c) => c !== skip && failsFacet(r, c)) ||
    rangeCols.some((c) => failsRange(r, c))
  );

  const out = [];
  for (let r = 0; r < rows.length; r++) if (!failsOnly(r, null)) out.push(r);
  const counts = new Map();
  for (const c of facetCols) {
    const tally = new Map();
    for (let r = 0; r < rows.length; r++) {
      if (failsOnly(r, c)) continue;
      const cell = rows[r][c.at];
      tally.set(cell, (tally.get(cell) ?? 0) + 1);
    }
    counts.set(c.key, tally);
  }
  return { ids: out, counts };
}

// A small seeded generator, so the 200 queries are the same on every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomState({ rows, columns }, rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const randomRow = () => pick(rows);
  const searchable = columns.filter((c) => c.search);
  const state = { q: '', facets: {}, ranges: {} };

  // Text: 0 to 3 terms, cut from one row so that several terms can match together.
  const termCount = pick([0, 1, 1, 2, 2, 3]);
  const row = randomRow();
  const terms = [];
  for (let i = 0; i < termCount; i++) {
    const cell = row[pick(searchable).at];
    if (cell === '') continue;
    const chars = [...cell];
    const length = 1 + Math.floor(rand() * 3);
    const start = Math.floor(rand() * Math.max(1, chars.length - length + 1));
    let term = chars.slice(start, start + length).join('').trim();
    if (term === '' || /\s/.test(term)) term = chars.slice(start, start + length).join('').replace(/\s+/g, '');
    if (term === '') continue;
    terms.push(rand() < 0.25 ? term.toUpperCase() : term);
  }
  if (rand() < 0.05) terms.push('zzzqx');
  state.q = terms.join(rand() < 0.2 ? '  ' : ' ');

  for (const c of columns.filter((col) => col.filter === 'facet')) {
    if (rand() > 0.25) continue;
    // One value comes from the row the text terms were cut from, so the filters can be satisfied together.
    const picked = new Set([row[c.at]]);
    const howMany = Math.floor(rand() * 3);
    for (let i = 0; i < howMany; i++) picked.add(randomRow()[c.at]);
    if (rand() < 0.05) picked.add('no such value');
    state.facets[c.key] = picked;
  }
  for (const c of columns.filter((col) => col.filter === 'range')) {
    if (rand() > 0.25) continue;
    const a = Number(row[c.at] || 0);
    const b = Number(randomRow()[c.at] || 0);
    const kind = rand();
    if (kind < 0.15) state.ranges[c.key] = { missing: true };
    else if (kind < 0.3) state.ranges[c.key] = { min: Math.min(a, b) };
    else if (kind < 0.45) state.ranges[c.key] = { max: Math.max(a, b) };
    else state.ranges[c.key] = { min: Math.min(a, b), max: Math.max(a, b) };
  }
  return state;
}

test('Ming data: 10,021 rows, the test-local column list builds, and key sizes are as measured', () => {
  const { store } = ming();
  assert.equal(store.n, 10021);
  // Distinct values include the empty value (design 6.4: Printer 4,441, County 706).
  assert.equal(store.facets.get('printer').values.length, 4441);
  assert.equal(store.facets.get('county').values.length, 706);
});

test('Ming data: results and facet counts equal a brute-force version on 200 random queries', () => {
  const data = ming();
  const rand = mulberry32(20261203);
  const facetCols = data.columns.filter((c) => c.filter === 'facet');
  let nonEmpty = 0;
  let withFacet = 0;
  let withRange = 0;
  let withText = 0;
  for (let i = 0; i < 200; i++) {
    const state = randomState(data, rand);
    const expected = brute(data, state);
    const actual = run(data.store, state);
    assert.deepEqual([...actual.ids], expected.ids, `query ${i}: ${JSON.stringify(state, (k, v) => (v instanceof Set ? [...v] : v))}`);
    assert.equal(actual.total, expected.ids.length);
    for (const c of facetCols) {
      const facet = data.store.facets.get(c.key);
      const tally = expected.counts.get(c.key);
      const wanted = facet.values.map((value) => tally.get(value) ?? 0);
      assert.deepEqual([...actual.facetCounts.get(c.key)], wanted, `query ${i}, facet ${c.key}`);
    }
    if (actual.total > 0) nonEmpty++;
    if (Object.keys(state.facets).length > 0) withFacet++;
    if (Object.keys(state.ranges).length > 0) withRange++;
    if (state.q !== '') withText++;
  }
  // The check is not vacuous: queries of every kind ran, and most found rows.
  assert.ok(nonEmpty >= 120, `only ${nonEmpty} queries found rows`);
  assert.ok(withFacet >= 40, `only ${withFacet} queries used a facet`);
  assert.ok(withRange >= 40, `only ${withRange} queries used a range`);
  assert.ok(withText >= 120, `only ${withText} queries used text`);
});

test('Ming data: Chinese and pinyin terms find rows, and a search can narrow to nothing', () => {
  const data = ming();
  const chinese = run(data.store, { q: data.rows[0][1].slice(0, 2) });
  assert.ok(chinese.ids.includes(0));
  const pinyin = run(data.store, { q: 'PI TAN' });
  assert.ok(pinyin.total > 0);
  assert.deepEqual([...pinyin.ids], brute(data, { q: 'PI TAN' }).ids);
  assert.equal(run(data.store, { q: 'zzzqx' }).total, 0);
});

test('Ming data: "pi tan" as a phrase finds fewer rows than pi and tan as two terms', () => {
  const data = ming();
  const phrase = run(data.store, { q: '"pi tan"' });
  const two = run(data.store, { q: 'pi tan' });
  assert.deepEqual([...phrase.ids], brute(data, { terms: ['pi tan'] }).ids);
  assert.deepEqual([...two.ids], brute(data, { terms: ['pi', 'tan'] }).ids);
  assert.ok(phrase.total > 0);
  assert.ok(phrase.total < two.total, `phrase ${phrase.total}, two terms ${two.total}`);
  // Every phrase hit is also a two-term hit.
  const all = new Set(two.ids);
  for (const id of phrase.ids) assert.ok(all.has(id));
  // The first Ming row for 阿毗曇毗婆沙論 has "a pi tan pi po sha lun ba shi er juan" and must be found.
  const row = data.rows.findIndex((cells) => cells[2].startsWith('a pi tan pi po sha lun'));
  assert.ok(row >= 0 && phrase.ids.includes(row));
  // The same two syllables in the other order are a different phrase.
  assert.deepEqual([...run(data.store, { q: '"tan pi"' }).ids], brute(data, { terms: ['tan pi'] }).ids);
});

test('Ming data: 100 random phrase queries equal a brute-force version', () => {
  const data = ming();
  const rand = mulberry32(4120261);
  const pinyinAt = data.columns.find((c) => c.key === 'pinyin').at;
  const titleAt = data.columns.find((c) => c.key === 'title').at;
  let tested = 0;
  while (tested < 100) {
    const r = Math.floor(rand() * data.rows.length);
    const syllables = data.rows[r][pinyinAt].split(' ').filter((t) => t !== '');
    if (syllables.length < 3) continue;
    const length = 2 + Math.floor(rand() * Math.min(3, syllables.length - 1));
    const start = Math.floor(rand() * (syllables.length - length + 1));
    let words = syllables.slice(start, start + length);
    const reversed = rand() < 0.15;
    if (reversed) words = [...words].reverse();
    const terms = [words.join(' ')];
    const parts = [`"${terms[0]}"`];
    if (rand() < 0.3) { // add a plain term from the title
      const chars = [...data.rows[r][titleAt]];
      const term = chars.slice(0, 1 + Math.floor(rand() * 2)).join('');
      if (term !== '' && !/\s/.test(term)) { terms.push(term.toLowerCase()); parts.push(term); }
    }
    if (rand() < 0.25) { // add a second phrase from the same pinyin value
      const two = syllables.slice(0, 2).join(' ');
      terms.push(two);
      parts.push(`"${two}"`);
    }
    const q = parts.join(' ');
    const actual = run(data.store, { q });
    const expected = brute(data, { terms }).ids;
    assert.deepEqual([...actual.ids], expected, `query ${tested}: ${q}`);
    // Unless the syllables were reversed, the row the phrase came from must be found.
    if (!reversed) assert.ok(actual.ids.includes(r), `row ${r + 1} must match its own phrase: ${q}`);
    tested++;
  }
});

test('Ming data: the 665-character pinyin value in row 1872 is searchable', () => {
  const data = ming();
  const long = data.rows[1871][2];
  assert.equal(long.length, 665);
  const tail = long.slice(-12).trim().split(/\s+/).slice(-2).join(' ');
  assert.ok(run(data.store, { q: tail }).ids.includes(1871));
});
