import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStore } from '../runtime/store.mjs';
import { run } from '../runtime/query.mjs';
import { parse, serialize, emptyState, schemaFrom, fitPage } from '../runtime/urlstate.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';
import { mulberry32 } from './helpers/ming.mjs';

// The keys a URL may name, as the design example uses them.
const schema = {
  facets: ['city', 'county'],
  ranges: ['freq_khz', 'year'],
  sortable: ['freq_khz', 'city', 'title'],
};
const list = (state) => ({ view: 'list', record: null, state });
const withState = (changes) => ({ ...emptyState(), ...changes });

// ---- the design example ----

test('parse: the example address from the design', () => {
  const route = parse('#/?q=pi+tan&f.city=PEKING&f.city=TIENTSIN&r.freq_khz=500..1600&sort=freq_khz:desc&p=2', schema);
  assert.deepEqual(route, list({
    q: 'pi tan',
    facets: { city: new Set(['PEKING', 'TIENTSIN']) },
    ranges: { freq_khz: { min: 500, max: 1600 } },
    sort: { key: 'freq_khz', dir: 'desc' },
    page: 2,
  }));
});

test('serialize: the same state gives the same address as the design example', () => {
  const hash = serialize(list({
    q: 'pi tan',
    facets: { city: new Set(['TIENTSIN', 'PEKING']) },
    ranges: { freq_khz: { min: 500, max: 1600 } },
    sort: { key: 'freq_khz', dir: 'desc' },
    page: 2,
  }));
  assert.equal(hash, '#/?q=pi+tan&f.city=PEKING&f.city=TIENTSIN&r.freq_khz=500..1600&sort=freq_khz:desc&p=2');
});

// ---- empty state and the three views ----

test('parse: an empty address is the list view with nothing set', () => {
  for (const hash of ['', '#', '#/', '/', '#/?', '#?', '#//']) {
    assert.deepEqual(parse(hash, schema), list(emptyState()), JSON.stringify(hash));
  }
});

test('serialize: the empty list state is "#/", and defaults are not written', () => {
  assert.equal(serialize(list(emptyState())), '#/');
  assert.equal(serialize(), '#/');
  assert.equal(serialize({}), '#/');
  const state = withState({
    q: '', facets: { city: new Set() }, ranges: { year: {} }, sort: null, page: 1,
  });
  assert.equal(serialize(list(state)), '#/');
});

test('parse and serialize: the Data page is "#/data"', () => {
  assert.deepEqual(parse('#/data', schema), { view: 'data', record: null, state: emptyState() });
  assert.deepEqual(parse('#/data/', schema).view, 'data');
  assert.equal(serialize({ view: 'data' }), '#/data');
  // List parameters are not carried to the Data page.
  assert.deepEqual(parse('#/data?q=x', schema).state, emptyState());
  assert.equal(serialize({ view: 'data', state: withState({ q: 'x' }) }), '#/data');
});

test('parse: a record address keeps the list parameters that follow it', () => {
  const route = parse('#/r/182?q=pi+tan&f.city=PEKING&p=3', schema);
  assert.equal(route.view, 'record');
  assert.equal(route.record, 182);
  assert.deepEqual(route.state, withState({ q: 'pi tan', facets: { city: new Set(['PEKING']) }, page: 3 }));
  assert.equal(parse('#/r/182', schema).record, 182);
  assert.deepEqual(parse('#/r/182', schema).state, emptyState());
});

test('serialize: a record address is "#/r/<n>" followed by the list parameters', () => {
  assert.equal(serialize({ view: 'record', record: 182 }), '#/r/182');
  assert.equal(
    serialize({ view: 'record', record: 182, state: withState({ q: 'pi tan', page: 3 }) }),
    '#/r/182?q=pi+tan&p=3',
  );
});

test('parse: a record address with no usable number gives record null', () => {
  for (const hash of ['#/r', '#/r/', '#/r/abc', '#/r/0', '#/r/-5', '#/r/1.5', '#/r/007', '#/r/1/2', '#/r/', '#/r/99999999999999999999']) {
    const route = parse(hash, schema);
    assert.equal(route.view, 'record', hash);
    assert.equal(route.record, null, hash);
  }
});

test('parse: a record number past the last row is returned as it is, for the view to refuse', () => {
  assert.equal(parse('#/r/999999', schema).record, 999999);
});

test('serialize: a record route with no usable number falls back to the list address', () => {
  for (const record of [null, undefined, 0, -1, 1.5, '12', NaN]) {
    assert.equal(serialize({ view: 'record', record, state: withState({ q: 'a' }) }), '#/?q=a', String(record));
  }
});

test('parse: an unknown route is the list view, and its parameters still apply', () => {
  assert.deepEqual(parse('#/nothing', schema), list(emptyState()));
  assert.deepEqual(parse('#/nothing?q=a', schema), list(withState({ q: 'a' })));
  assert.equal(parse('#/data/more', schema).view, 'list');
});

test('parse: the leading # is optional', () => {
  assert.deepEqual(parse('/?q=a', schema), parse('#/?q=a', schema));
  assert.deepEqual(parse('r/5', schema), parse('#/r/5', schema));
});

// ---- search text ----

test('q: plus and %20 are both a space, and the text is kept exactly as typed', () => {
  assert.equal(parse('#/?q=a+b', schema).state.q, 'a b');
  assert.equal(parse('#/?q=a%20b', schema).state.q, 'a b');
  assert.equal(parse('#/?q=%20a%20%20b%20', schema).state.q, ' a  b ');
  assert.equal(parse('#/?q=%22pi+tan%22', schema).state.q, '"pi tan"');
  assert.equal(parse('#/?q=', schema).state.q, '');
});

test('q: characters that mean something in an address are encoded and survive', () => {
  const q = 'a&b=c#d?e+f%g/h"i';
  const hash = serialize(list(withState({ q })));
  assert.ok(!/[#?].*[#?]/.test(hash.slice(2)), hash);
  assert.equal(parse(hash, schema).state.q, q);
  assert.equal(hash, '#/?q=a%26b%3Dc%23d%3Fe%2Bf%25g%2Fh%22i');
});

test('q: the first q wins when it is repeated', () => {
  assert.equal(parse('#/?q=a&q=b', schema).state.q, 'a');
});

test('q: Chinese text is percent-encoded and comes back unchanged', () => {
  const q = '山海經 紅樓夢';
  const hash = serialize(list(withState({ q })));
  assert.equal(hash, '#/?q=%E5%B1%B1%E6%B5%B7%E7%B6%93+%E7%B4%85%E6%A8%93%E5%A4%A2');
  assert.equal(parse(hash, schema).state.q, q);
  // Typed straight into the address bar, without encoding, it reads the same.
  assert.equal(parse(`#/?q=${q}`, schema).state.q, q);
});

// ---- facets ----

test('f: each selected value is its own parameter and they become a set', () => {
  const state = parse('#/?f.city=A&f.city=B&f.city=A&f.county=X', schema).state;
  assert.deepEqual(state.facets, { city: new Set(['A', 'B']), county: new Set(['X']) });
});

test('f: an empty value means "not listed" and round trips', () => {
  const state = parse('#/?f.county=', schema).state;
  assert.deepEqual(state.facets, { county: new Set(['']) });
  assert.equal(serialize(list(state)), '#/?f.county=');
  const both = parse('#/?f.county=&f.county=X', schema).state;
  assert.deepEqual(both.facets.county, new Set(['', 'X']));
  assert.equal(serialize(list(both)), '#/?f.county=&f.county=X');
});

test('f: Chinese values, commas, quotes and line breaks survive', () => {
  const values = new Set(['京口（鎮江市）', 'Bei, Jing', 'Say "hi"', '繼錦堂\n商濬', '', ' ', 'a=b&c']);
  const hash = serialize(list(withState({ facets: { city: values } })));
  assert.deepEqual(parse(hash, schema).state.facets.city, values);
});

test('f: a key that is not in the schema is dropped', () => {
  const state = parse('#/?f.nothing=A&f.city=B&f.__proto__=C&f.constructor=D&f.=E', schema).state;
  assert.deepEqual(state.facets, { city: new Set(['B']) });
  assert.equal(Object.getPrototypeOf(state.facets), Object.prototype);
  assert.equal(({}).polluted, undefined);
});

test('f: a key named like an Object.prototype member works when the schema has it', () => {
  const odd = { facets: ['constructor'] };
  const state = parse('#/?f.constructor=D', odd).state;
  assert.deepEqual(Object.keys(state.facets), ['constructor']);
  assert.deepEqual(state.facets.constructor, new Set(['D']));
});

test('f: values are written in code-unit order, whatever order they were chosen in', () => {
  const a = serialize(list(withState({ facets: { city: new Set(['b', 'a', 'C']) } })));
  const b = serialize(list(withState({ facets: { city: new Set(['C', 'a', 'b']) } })));
  assert.equal(a, b);
  assert.equal(a, '#/?f.city=C&f.city=a&f.city=b');
});

// ---- ranges ----

test('r: min..max, ..max, min.. and missing', () => {
  assert.deepEqual(parse('#/?r.year=500..1600', schema).state.ranges, { year: { min: 500, max: 1600 } });
  assert.deepEqual(parse('#/?r.year=..1600', schema).state.ranges, { year: { max: 1600 } });
  assert.deepEqual(parse('#/?r.year=500..', schema).state.ranges, { year: { min: 500 } });
  assert.deepEqual(parse('#/?r.year=missing', schema).state.ranges, { year: { missing: true } });
});

test('r: negative numbers and decimals', () => {
  assert.deepEqual(parse('#/?r.year=-3..-1', schema).state.ranges, { year: { min: -3, max: -1 } });
  assert.deepEqual(parse('#/?r.year=1.5..2.25', schema).state.ranges, { year: { min: 1.5, max: 2.25 } });
  assert.deepEqual(parse('#/?r.year=-0.5..', schema).state.ranges, { year: { min: -0.5 } });
});

test('r: ranges are written in the same forms', () => {
  const ranges = (r) => serialize(list(withState({ ranges: r })));
  assert.equal(ranges({ year: { min: 500, max: 1600 } }), '#/?r.year=500..1600');
  assert.equal(ranges({ year: { max: 1600 } }), '#/?r.year=..1600');
  assert.equal(ranges({ year: { min: 500 } }), '#/?r.year=500..');
  assert.equal(ranges({ year: { missing: true } }), '#/?r.year=missing');
  assert.equal(ranges({ year: { missing: true, min: 5 } }), '#/?r.year=missing');
  assert.equal(ranges({ year: { min: -1.5, max: 0 } }), '#/?r.year=-1.5..0');
  assert.equal(ranges({ year: { min: 1, max: 1 }, freq_khz: { min: 2 } }), '#/?r.freq_khz=2..&r.year=1..1');
});

test('r: a range that says nothing is not written', () => {
  const ranges = (r) => serialize(list(withState({ ranges: r })));
  for (const range of [{}, { min: null }, { min: NaN, max: Infinity }, { min: undefined }, { missing: false }, null]) {
    assert.equal(ranges({ year: range }), '#/', JSON.stringify(range));
  }
});

test('r: bad numbers drop the whole range', () => {
  for (const value of ['abc', '1..x', 'x..1', '..', '1', '1...5', '1.5.5..2', '1e3..2e3', '+1..2', ' 1..2', '1 ..2', 'MISSING', 'missing ', '', '9'.repeat(400) + '..']) {
    assert.deepEqual(parse(`#/?r.year=${encodeURIComponent(value)}`, schema).state.ranges, {}, JSON.stringify(value));
  }
});

test('r: min above max is kept, because it is a real (empty) query', () => {
  assert.deepEqual(parse('#/?r.year=9..1', schema).state.ranges, { year: { min: 9, max: 1 } });
});

test('r: a key that is not in the schema is dropped', () => {
  assert.deepEqual(parse('#/?r.city=1..2&r.nothing=1..2&r.year=1..2', schema).state.ranges, { year: { min: 1, max: 2 } });
});

test('r: numbers that String() writes with an exponent are written as digits and come back', () => {
  const tiny = serialize(list(withState({ ranges: { year: { min: 1e-7 } } })));
  assert.equal(tiny, '#/?r.year=0.0000001..');
  assert.equal(parse(tiny, schema).state.ranges.year.min, 1e-7);
  const huge = serialize(list(withState({ ranges: { year: { max: 1e21 } } })));
  assert.equal(huge, '#/?r.year=..1000000000000000000000');
  assert.equal(parse(huge, schema).state.ranges.year.max, 1e21);
});

test('r: the first r parameter for a key wins', () => {
  assert.deepEqual(parse('#/?r.year=1..2&r.year=3..4', schema).state.ranges, { year: { min: 1, max: 2 } });
});

// ---- sort ----

test('sort: key:dir, and a bare key means ascending', () => {
  assert.deepEqual(parse('#/?sort=city:desc', schema).state.sort, { key: 'city', dir: 'desc' });
  assert.deepEqual(parse('#/?sort=city:asc', schema).state.sort, { key: 'city', dir: 'asc' });
  assert.deepEqual(parse('#/?sort=city', schema).state.sort, { key: 'city', dir: 'asc' });
  assert.deepEqual(parse('#/?sort=city%3Adesc', schema).state.sort, { key: 'city', dir: 'desc' });
});

test('sort: the colon is written as a colon', () => {
  assert.equal(serialize(list(withState({ sort: { key: 'city', dir: 'desc' } }))), '#/?sort=city:desc');
  assert.equal(serialize(list(withState({ sort: { key: 'city', dir: 'asc' } }))), '#/?sort=city:asc');
  assert.equal(serialize(list(withState({ sort: { key: 'city', dir: 'sideways' } }))), '#/?sort=city:asc');
});

test('sort: an unknown column, a bad direction or an empty value is dropped', () => {
  for (const value of ['nothing:asc', 'year:asc', 'city:up', 'city:DESC', 'city:', ':desc', '', 'city:desc:x', 'city desc']) {
    assert.equal(parse(`#/?sort=${encodeURIComponent(value)}`, schema).state.sort, null, JSON.stringify(value));
  }
});

// ---- page ----

test('p: a whole number of 2 or more, and page 1 is not written', () => {
  assert.equal(parse('#/?p=2', schema).state.page, 2);
  assert.equal(parse('#/?p=120', schema).state.page, 120);
  assert.equal(parse('#/?p=1', schema).state.page, 1);
  assert.equal(serialize(list(withState({ page: 1 }))), '#/');
  assert.equal(serialize(list(withState({ page: 7 }))), '#/?p=7');
});

test('p: zero, negative, fractional, text and huge pages are dropped to page 1', () => {
  for (const value of ['0', '-1', '1.5', '2e3', 'abc', '', '02', ' 2', '2 ', '+2', '99999999999999999999']) {
    assert.equal(parse(`#/?p=${encodeURIComponent(value)}`, schema).state.page, 1, JSON.stringify(value));
  }
});

test('serialize: a page that is not a whole number above 1 is not written', () => {
  for (const page of [0, -3, 1.5, NaN, '2', null, undefined, Infinity]) {
    assert.equal(serialize(list(withState({ page }))), '#/', String(page));
  }
});

test('fitPage: a page past the last page is dropped to page 1', () => {
  assert.equal(fitPage(1, 0, 50), 1);
  assert.equal(fitPage(2, 0, 50), 1);
  assert.equal(fitPage(1, 50, 50), 1);
  assert.equal(fitPage(2, 50, 50), 1);
  assert.equal(fitPage(2, 51, 50), 2);
  assert.equal(fitPage(3, 51, 50), 1);
  assert.equal(fitPage(201, 10021, 50), 201);
  assert.equal(fitPage(202, 10021, 50), 1);
  assert.equal(fitPage(0, 100, 50), 1);
  assert.equal(fitPage(1.5, 100, 50), 1);
  assert.equal(fitPage(NaN, 100, 50), 1);
});

// ---- unknown keys and garbage ----

test('unknown parameters are dropped, and known ones beside them are kept', () => {
  const state = parse('#/?utm=1&q=a&zzz&=1&f.city=B&&&p=2&sort=city:desc&x.y=1', schema).state;
  assert.deepEqual(state, withState({
    q: 'a', facets: { city: new Set(['B']) }, sort: { key: 'city', dir: 'desc' }, page: 2,
  }));
});

test('without a schema every key is unknown, but q and p still work', () => {
  assert.deepEqual(parse('#/?q=a&f.city=B&r.year=1..2&sort=city&p=3'), list(withState({ q: 'a', page: 3 })));
});

test('garbage input never throws and gives a usable route', () => {
  const hashes = [
    undefined, null, 42, {}, [], true, '%', '%%%', '#%E0%A4%A', '#/?q=%E0%A4%A', '#/?%', '#/?=', '#/?&&&', '#/?f.city',
    '#/r/%', '#/r/%00', '#/?q=\u0000', '#/?sort=%', '####', '??', '#/?#/?#/?', 'x'.repeat(100000), `#/?q=${'a'.repeat(100000)}`,
  ];
  for (const hash of hashes) {
    const route = parse(hash, schema);
    assert.ok(['list', 'record', 'data'].includes(route.view));
    assert.equal(typeof route.state.q, 'string');
    assert.ok(Number.isInteger(route.state.page) && route.state.page >= 1);
    assert.equal(typeof serialize(route), 'string');
  }
});

test('garbage input: 3,000 random strings never throw, and what comes out is stable', () => {
  const rand = mulberry32(20261205);
  const alphabet = ['#', '/', '?', '&', '=', '.', ':', '+', '%', '"', '-', ' ', 'r', 'f', 'q', 'p', 'a', '1', '9', '0', 'e', '..', 'missing', 'sort', 'city', 'year', 'f.city', 'r.year', '山', '\n', '%E5', '%2', '\u0000'];
  for (let i = 0; i < 3000; i++) {
    let hash = '';
    for (let j = Math.floor(rand() * 14); j >= 0; j--) hash += alphabet[Math.floor(rand() * alphabet.length)];
    const route = parse(hash, schema);
    const again = parse(serialize(route), schema);
    // Writing what was read and reading it again gives the same route. The one
    // exception is a record route with no usable number: it is written as the list address.
    const expected = route.view === 'record' && route.record === null ? { ...route, view: 'list' } : route;
    assert.deepEqual(again, expected, JSON.stringify(hash));
    assert.equal(serialize(again), serialize(route));
  }
});

// ---- round trip ----

test('round trip: a full state is read back unchanged', () => {
  const route = {
    view: 'list',
    record: null,
    state: {
      q: '"pi tan" 山海',
      facets: { city: new Set(['PEKING', '', 'a,b']), county: new Set(['京口（鎮江市）']) },
      ranges: { freq_khz: { min: 500, max: 1600 }, year: { missing: true } },
      sort: { key: 'title', dir: 'desc' },
      page: 12,
    },
  };
  assert.deepEqual(parse(serialize(route), schema), route);
});

test('round trip: 500 seeded random states are read back unchanged, and writing is stable', () => {
  const rand = mulberry32(31415926);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const texts = ['', 'a', 'pi tan', '"pi tan"', '山海經', 'a&b=c', '100%', 'x+y', ' ', '\n', '京口（鎮江市）', 'a#b?c', 'ü', '😀'];
  const numbers = [0, 1, -1, 42, 1500, 1600.5, -3.25, 0.001, 1e-7, 123456789012, 1e21];
  for (let i = 0; i < 500; i++) {
    const state = emptyState();
    state.q = pick(texts);
    if (rand() < 0.5) state.facets.city = new Set([pick(texts), pick(texts)]);
    if (rand() < 0.3) state.facets.county = new Set([pick(texts)]);
    for (const key of ['freq_khz', 'year']) {
      const kind = rand();
      if (kind < 0.25) continue;
      if (kind < 0.4) state.ranges[key] = { missing: true };
      else if (kind < 0.55) state.ranges[key] = { min: pick(numbers) };
      else if (kind < 0.7) state.ranges[key] = { max: pick(numbers) };
      else state.ranges[key] = { min: pick(numbers), max: pick(numbers) };
    }
    if (rand() < 0.5) state.sort = { key: pick(schema.sortable), dir: pick(['asc', 'desc']) };
    state.page = rand() < 0.5 ? 1 : 2 + Math.floor(rand() * 300);
    const view = pick(['list', 'list', 'record']);
    const route = { view, record: view === 'record' ? 1 + Math.floor(rand() * 10021) : null, state };
    const hash = serialize(route);
    assert.deepEqual(parse(hash, schema), route, hash);
    assert.equal(serialize(parse(hash, schema)), hash);
  }
});

test('round trip: a state with an empty selection or an empty range comes back without it', () => {
  const state = withState({ facets: { city: new Set() }, ranges: { year: {} }, q: 'a' });
  assert.deepEqual(parse(serialize(list(state)), schema), list(withState({ q: 'a' })));
});

// ---- with a real store and query.run ----

test('schemaFrom: the filter, range and sortable keys of the fixture store', () => {
  const { records, meta } = thirdArchive();
  assert.deepEqual(schemaFrom(buildStore(records, meta)), {
    facets: ['city'],
    ranges: ['year'],
    sortable: ['title', 'city', 'year'],
  });
});

test('an address read against a real store gives a state that run() accepts', () => {
  const { records, meta } = thirdArchive();
  const store = buildStore(records, meta);
  const sch = schemaFrom(store);

  const one = parse('#/?q=alpha&f.city=Suzhou&r.year=1500..1700&sort=year:desc', sch);
  assert.deepEqual([...run(store, one.state).ids], [8]);

  const two = parse('#/?q=alpha&sort=year:desc', sch);
  assert.deepEqual([...run(store, two.state).ids], [3, 8, 4]);

  const three = parse('#/?f.city=&r.year=missing&f.nothing=x&sort=note:asc', sch);
  assert.deepEqual(Object.keys(three.state.facets), ['city']);
  assert.equal(three.state.sort, null); // "note" is not sortable
  assert.deepEqual([...run(store, three.state).ids], [13]); // the one row with no city and no year
});

test('an address written from a state that run() produced reads back to the same results', () => {
  const { records, meta } = thirdArchive();
  const store = buildStore(records, meta);
  const sch = schemaFrom(store);
  const state = withState({
    q: 'a',
    facets: { city: new Set(['Nanjing', 'Bei, Jing']) },
    ranges: { year: { min: 1400, max: 1700 } },
    sort: { key: 'title', dir: 'desc' },
  });
  const direct = run(store, state);
  const viaUrl = run(store, parse(serialize(list(state)), sch).state);
  assert.deepEqual([...viaUrl.ids], [...direct.ids]);
  assert.ok(direct.total > 0);
});
