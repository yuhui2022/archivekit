import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FACET_LIMIT, countText, describeFilters, describeRange, facetLabel, hasActiveFilters, makeHighlighter,
  numberExtent, pageInfo, parseNumberInput, visibleFacetValues, withFacetValue, withPage, withQuery,
  withRange, withSortClick, withoutFilters,
} from '../runtime/views/list-model.mjs';
import { mulberry32 } from './helpers/ming.mjs';

const parts = (terms, text) => makeHighlighter(terms)(text).map((p) => (p.match ? `[${p.text}]` : p.text));

// ---- highlighting ----

test('highlight: no terms or no text', () => {
  assert.deepEqual(makeHighlighter([])('abc'), [{ text: 'abc', match: false }]);
  assert.deepEqual(makeHighlighter([''])('abc'), [{ text: 'abc', match: false }]);
  assert.deepEqual(makeHighlighter(['a'])(''), []);
  assert.deepEqual(makeHighlighter([])(''), []);
  assert.deepEqual(makeHighlighter([undefined, null, 5])('abc'), [{ text: 'abc', match: false }]);
});

test('highlight: matches ignore case and keep the case of the stored text', () => {
  assert.deepEqual(parts(['suzhou'], 'Suzhou and SUZHOU'), ['[Suzhou]', ' and ', '[SUZHOU]']);
  assert.deepEqual(parts(['abc'], 'xAbCx'), ['x', '[AbC]', 'x']);
});

test('highlight: several terms, adjacent matches and repeated matches', () => {
  assert.deepEqual(parts(['a', 'b'], 'xabx'), ['x', '[a]', '[b]', 'x']);
  assert.deepEqual(parts(['pi', 'tan'], 'pi tan pi'), ['[pi]', ' ', '[tan]', ' ', '[pi]']);
  assert.deepEqual(parts(['a'], 'aaa'), ['[a]', '[a]', '[a]']);
  assert.deepEqual(parts(['a', 'a'], 'a'), ['[a]']);
});

test('highlight: at one position the longer term wins', () => {
  assert.deepEqual(parts(['pi', 'pi tan'], 'a pi tan b'), ['a ', '[pi tan]', ' b']);
  assert.deepEqual(parts(['pi tan', 'pi'], 'pi tang'), ['[pi tan]', 'g']);
});

test('highlight: a phrase with spaces matches as one piece', () => {
  assert.deepEqual(parts(['pi tan'], 'a pi tan pi po'), ['a ', '[pi tan]', ' pi po']);
  assert.deepEqual(parts(['pi tan'], 'a pi  tan'), ['a pi  tan']);
});

test('highlight: Chinese text, and characters beyond U+FFFF, are matched whole', () => {
  assert.deepEqual(parts(['山海'], '山海經'), ['[山海]', '經']);
  assert.deepEqual(parts(['經'], '山海經'), ['山海', '[經]']);
  assert.deepEqual(parts(['\u{20000}'], 'a\u{20000}b'), ['a', '[\u{20000}]', 'b']);
});

test('highlight: every character that means something in a pattern is matched as itself', () => {
  for (const c of '\\^$.*+?()[]{}|-/=!<>:,#&%~`\'"@;_ ') {
    assert.deepEqual(parts([c], `a${c}b`), ['a', `[${c}]`, 'b'], JSON.stringify(c));
  }
  assert.deepEqual(parts(['a.c'], 'abc a.c'), ['abc ', '[a.c]']);
  assert.deepEqual(parts(['(x)'], 'x (x)'), ['x ', '[(x)]']);
  assert.deepEqual(parts(['[ab]'], 'a [ab]'), ['a ', '[[ab]]']);
  assert.deepEqual(parts(['a|b'], 'a b a|b'), ['a b ', '[a|b]']);
  assert.deepEqual(parts(['.*'], 'abc.*'), ['abc', '[.*]']);
});

test('highlight: the parts always join back to the stored text, and every match is a term', () => {
  const rand = mulberry32(777);
  const alphabet = 'abAB .,()|[]\\*+?^$';
  const word = (max) => Array.from({ length: 1 + Math.floor(rand() * max) }, () => alphabet[Math.floor(rand() * alphabet.length)]).join('');
  for (let i = 0; i < 300; i++) {
    const text = word(30);
    const terms = Array.from({ length: Math.floor(rand() * 4) }, () => word(3).toLowerCase());
    const out = makeHighlighter(terms)(text);
    assert.equal(out.map((p) => p.text).join(''), text, JSON.stringify({ text, terms }));
    for (const part of out) {
      assert.notEqual(part.text, '');
      if (part.match) assert.ok(terms.includes(part.text.toLowerCase()), JSON.stringify({ text, terms, part }));
    }
    // Two plain parts never touch: the text between matches is one part.
    for (let j = 1; j < out.length; j++) assert.ok(out[j].match || out[j - 1].match);
  }
});

// ---- facet values ----

function makeFacet(count, { empty = false } = {}) {
  const values = Array.from({ length: count }, (_, i) => `v${i}`);
  if (empty) values.splice(3, 0, '');
  return { values, lookup: new Map(values.map((v, i) => [v, i])) };
}
const names = (list) => list.map((e) => e.value);

test('facet values: the 50 most frequent are listed, in dictionary order', () => {
  const facet = makeFacet(200);
  const list = visibleFacetValues({ facet });
  assert.equal(FACET_LIMIT, 50);
  assert.equal(list.length, 50);
  assert.deepEqual(names(list), facet.values.slice(0, 50));
  assert.deepEqual(list.map((e) => e.id), Array.from({ length: 50 }, (_, i) => i));
});

test('facet values: a facet with 50 values or fewer lists all of them', () => {
  assert.equal(visibleFacetValues({ facet: makeFacet(50) }).length, 50);
  assert.equal(visibleFacetValues({ facet: makeFacet(7) }).length, 7);
  assert.equal(visibleFacetValues({ facet: makeFacet(0) }).length, 0);
});

test('facet values: selected values are added, in dictionary order', () => {
  const facet = makeFacet(200);
  const list = visibleFacetValues({ facet, selected: ['v150', 'v70', 'v3'] });
  assert.equal(list.length, 52);
  assert.deepEqual(names(list).slice(-2), ['v70', 'v150']);
});

test('facet values: a selected value that is not in the data comes last and has id -1', () => {
  const facet = makeFacet(60);
  const list = visibleFacetValues({ facet, selected: ['zzz', 'v5', 'nothing', 'aaa'] });
  assert.deepEqual(list.slice(-3), [{ value: 'aaa', id: -1 }, { value: 'nothing', id: -1 }, { value: 'zzz', id: -1 }]);
  assert.equal(list.length, 53);
});

test('facet values: sticky ids stay listed, and ids that do not exist are ignored', () => {
  const facet = makeFacet(200);
  const list = visibleFacetValues({ facet, sticky: [120, 999, -1, 1.5, 'x'] });
  assert.equal(list.length, 51);
  assert.equal(list.at(-1).value, 'v120');
});

test('facet values: the find box searches all values, ignores case, and adds up to 50 matches', () => {
  const facet = makeFacet(200);
  // "v1" matches v1, v10 to v19, v100 to v199: 111 values. Only the first 50 by dictionary order are added.
  const list = visibleFacetValues({ facet, find: 'V1' });
  const extra = names(list).filter((v) => !facet.values.slice(0, 50).includes(v));
  assert.equal(extra.length, FACET_LIMIT - names(list).filter((v) => v.startsWith('v1') && facet.values.indexOf(v) < 50).length);
  assert.ok(names(list).includes('v100'));
  assert.equal(names(list).includes('v199'), false);
  // A narrow find shows exactly its matches on top of the 50.
  assert.deepEqual(names(visibleFacetValues({ facet, find: 'v197' })).slice(-1), ['v197']);
  assert.equal(visibleFacetValues({ facet, find: 'v197' }).length, 51);
  assert.equal(visibleFacetValues({ facet, find: 'no such value' }).length, 50);
});

test('facet values: the list keeps dictionary order when find matches are mixed in', () => {
  const facet = makeFacet(200);
  const ids = visibleFacetValues({ facet, find: 'v19', selected: ['v60'] }).map((e) => e.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
});

test('facet values: the empty value is found as "(not listed)"', () => {
  const facet = makeFacet(100, { empty: true });
  assert.equal(facetLabel(''), '(not listed)');
  assert.equal(facetLabel('x'), 'x');
  // The empty value is id 3, so it is already in the first 50. Make it fall outside.
  const far = { values: [...makeFacet(80).values, ''], lookup: new Map() };
  far.values.forEach((v, i) => far.lookup.set(v, i));
  assert.ok(!names(visibleFacetValues({ facet: far })).includes(''));
  assert.ok(names(visibleFacetValues({ facet: far, find: 'not listed' })).includes(''));
  assert.ok(names(visibleFacetValues({ facet: far, find: '(NOT' })).includes(''));
  assert.ok(names(visibleFacetValues({ facet, find: 'x' })).length >= 50);
});

test('facet values: precomputed lowercase labels give the same list', () => {
  const facet = makeFacet(200, { empty: true });
  const lowerLabels = facet.values.map((v) => facetLabel(v).toLowerCase());
  for (const find of ['v1', 'V19', 'not', 'zzz', '']) {
    assert.deepEqual(visibleFacetValues({ facet, find, lowerLabels }), visibleFacetValues({ facet, find }), find);
  }
});

test('facet values: a smaller limit is honoured', () => {
  assert.equal(visibleFacetValues({ facet: makeFacet(100), limit: 5 }).length, 5);
  assert.equal(visibleFacetValues({ facet: makeFacet(100), limit: 5, find: 'v9' }).length, 5 + 5);
});

// ---- words ----

test('countText: the result count in words', () => {
  assert.equal(countText(30, 30, false), '30 records');
  assert.equal(countText(1, 1, false), '1 record');
  assert.equal(countText(0, 0, false), 'No records');
  assert.equal(countText(10021, 10021, false), '10,021 records');
  assert.equal(countText(3, 30, true), '3 of 30 records match');
  assert.equal(countText(1, 30, true), '1 of 30 records match');
  assert.equal(countText(0, 30, true), 'No records match');
  assert.equal(countText(1200, 10021, true), '1,200 of 10,021 records match');
});

test('pageInfo: pages and the positions on a page', () => {
  assert.deepEqual(pageInfo(1, 0, 50), { page: 1, pages: 1, first: 0, last: 0 });
  assert.deepEqual(pageInfo(1, 30, 50), { page: 1, pages: 1, first: 1, last: 30 });
  assert.deepEqual(pageInfo(1, 51, 50), { page: 1, pages: 2, first: 1, last: 50 });
  assert.deepEqual(pageInfo(2, 51, 50), { page: 2, pages: 2, first: 51, last: 51 });
  assert.deepEqual(pageInfo(201, 10021, 50), { page: 201, pages: 201, first: 10001, last: 10021 });
});

test('describeRange: the words for a range', () => {
  assert.equal(describeRange({ min: 1, max: 2 }), '1 to 2');
  assert.equal(describeRange({ min: 1 }), '1 or more');
  assert.equal(describeRange({ max: 2 }), '2 or less');
  assert.equal(describeRange({ missing: true }), 'not listed');
  assert.equal(describeRange({ missing: true, min: 1 }), 'not listed');
  assert.equal(describeRange({}), null);
  assert.equal(describeRange({ min: NaN }), null);
  assert.equal(describeRange({ min: 0, max: 0 }), '0 to 0');
});

const store = {
  columns: [
    { key: 'title', label: 'Title', filter: null },
    { key: 'city', label: 'City', filter: 'facet' },
    { key: 'year', label: 'Year', filter: 'range' },
  ],
};

test('describeFilters: one line for each active filter, in column order', () => {
  const state = {
    q: 'pi tan',
    facets: { city: new Set(['Nanjing', '', 'Suzhou']) },
    ranges: { year: { min: 1500, max: 1600 } },
  };
  assert.deepEqual(describeFilters(store, state), [
    'Search: pi tan', 'City: Nanjing, (not listed), Suzhou', 'Year: 1500 to 1600',
  ]);
  assert.deepEqual(describeFilters(store, { q: '', facets: {}, ranges: {} }), []);
  assert.deepEqual(describeFilters(store, { q: '   ', facets: { city: new Set() }, ranges: { year: {} } }), []);
  assert.deepEqual(describeFilters(store, { ranges: { year: { missing: true } } }), ['Year: not listed']);
  // A key that is not a filter column is not described.
  assert.deepEqual(describeFilters(store, { facets: { title: new Set(['x']) }, ranges: { city: { min: 1 } } }), []);
});

test('hasActiveFilters: search, facets and ranges count, sort and page do not', () => {
  assert.equal(hasActiveFilters({ q: '', facets: {}, ranges: {}, sort: { key: 'a', dir: 'asc' }, page: 3 }), false);
  assert.equal(hasActiveFilters({ q: ' ', facets: {}, ranges: {} }), false);
  assert.equal(hasActiveFilters({ q: 'a', facets: {}, ranges: {} }), true);
  assert.equal(hasActiveFilters({ q: '', facets: { a: new Set(['']) }, ranges: {} }), true);
  assert.equal(hasActiveFilters({ q: '', facets: { a: new Set() }, ranges: {} }), false);
  assert.equal(hasActiveFilters({ q: '', facets: {}, ranges: { a: { missing: true } } }), true);
  assert.equal(hasActiveFilters({ q: '', facets: {}, ranges: { a: {} } }), false);
});

// ---- state changes ----

const base = () => ({
  q: 'a', facets: { city: new Set(['X']) }, ranges: { year: { min: 1 } }, sort: { key: 'year', dir: 'asc' }, page: 4,
});

test('state: every change returns a new state and leaves the old one alone', () => {
  const s = base();
  const before = JSON.stringify(s, (k, v) => (v instanceof Set ? [...v] : v));
  const results = [
    withQuery(s, 'b'), withPage(s, 2), withFacetValue(s, 'city', 'Y', true), withFacetValue(s, 'city', 'X', false),
    withRange(s, 'year', { max: 2 }), withRange(s, 'year', null), withoutFilters(s), withSortClick(s, s.sort, 'city'),
  ];
  assert.equal(JSON.stringify(s, (k, v) => (v instanceof Set ? [...v] : v)), before);
  for (const r of results) assert.notEqual(r, s);
  assert.notEqual(withQuery(s, 'b').facets.city, s.facets.city);
});

test('state: a change to the search, a filter or the sort goes back to page 1, a page change does not', () => {
  const s = base();
  assert.equal(withQuery(s, 'b').page, 1);
  assert.equal(withFacetValue(s, 'city', 'Y', true).page, 1);
  assert.equal(withRange(s, 'year', { max: 2 }).page, 1);
  assert.equal(withoutFilters(s).page, 1);
  assert.equal(withSortClick(s, s.sort, 'city').page, 1);
  assert.equal(withPage(s, 9).page, 9);
  assert.equal(withPage(s, 9).q, 'a');
});

test('state: facet values are added and removed, and an empty facet is removed from the state', () => {
  const s = base();
  assert.deepEqual([...withFacetValue(s, 'city', 'Y', true).facets.city].sort(), ['X', 'Y']);
  assert.deepEqual(withFacetValue(s, 'city', 'X', false).facets, {});
  assert.deepEqual([...withFacetValue({ ...s, facets: {} }, 'city', '', true).facets.city], ['']);
  assert.deepEqual(withFacetValue(s, 'city', 'Z', false).facets.city.size, 1);
});

test('state: a range is replaced, and a range with nothing set is removed', () => {
  const s = base();
  assert.deepEqual(withRange(s, 'year', { min: 5, max: 6 }).ranges, { year: { min: 5, max: 6 } });
  assert.deepEqual(withRange(s, 'year', { missing: true }).ranges, { year: { missing: true } });
  assert.deepEqual(withRange(s, 'year', {}).ranges, {});
  assert.deepEqual(withRange(s, 'year', null).ranges, {});
});

test('state: clearing the filters keeps the sort', () => {
  const cleared = withoutFilters(base());
  assert.deepEqual(cleared, { q: '', facets: {}, ranges: {}, sort: { key: 'year', dir: 'asc' }, page: 1 });
});

test('state: a click on a sort button starts a new column ascending and flips the same column', () => {
  const s = { ...base(), sort: null };
  assert.deepEqual(withSortClick(s, null, 'city').sort, { key: 'city', dir: 'asc' });
  assert.deepEqual(withSortClick(s, { key: 'city', dir: 'asc' }, 'city').sort, { key: 'city', dir: 'desc' });
  assert.deepEqual(withSortClick(s, { key: 'city', dir: 'desc' }, 'city').sort, { key: 'city', dir: 'asc' });
  assert.deepEqual(withSortClick(s, { key: 'city', dir: 'desc' }, 'year').sort, { key: 'year', dir: 'asc' });
});

// ---- number boxes ----

test('parseNumberInput: empty is no bound, a number is a number, anything else is an error', () => {
  assert.deepEqual(parseNumberInput(''), { value: null, error: false });
  assert.deepEqual(parseNumberInput('   '), { value: null, error: false });
  assert.deepEqual(parseNumberInput('1500'), { value: 1500, error: false });
  assert.deepEqual(parseNumberInput(' 1500 '), { value: 1500, error: false });
  assert.deepEqual(parseNumberInput('-3.5'), { value: -3.5, error: false });
  assert.deepEqual(parseNumberInput('0042'), { value: 42, error: false });
  for (const bad of ['abc', '1,5', '1e3', '+1', '1.', '.5', '--1', '1 2', '1500a', 'NaN', '9'.repeat(400)]) {
    assert.deepEqual(parseNumberInput(bad), { value: null, error: true }, bad);
  }
});

test('numberExtent: smallest and largest, ignoring missing values', () => {
  assert.deepEqual(numberExtent(Float64Array.from([3, NaN, -1, 7.5, NaN])), { min: -1, max: 7.5 });
  assert.deepEqual(numberExtent(Float64Array.from([5])), { min: 5, max: 5 });
  assert.equal(numberExtent(Float64Array.from([NaN, NaN])), null);
  assert.equal(numberExtent(new Float64Array(0)), null);
});
