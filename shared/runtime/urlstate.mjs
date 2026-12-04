// URL state (design section 6.2, requirements 5.5 and 6.1 to 6.3).
//
// Browser code. It imports nothing and touches no `window`. `parse` turns a
// location hash into a route and a query state. `serialize` turns them back.
// The hash scheme needs no server rewrite, so it works on GitHub Pages.
//
//   List     #/?q=pi+tan&f.city=PEKING&f.city=TIENTSIN&r.freq_khz=500..1600&sort=freq_khz:desc&p=2
//   Record   #/r/182            the list parameters may follow, so "Back to results" restores the view
//   Data     #/data
//
//   q           search text, exactly as typed.
//   f.<key>     one per selected value. An empty value (f.county=) means "not listed".
//   r.<key>     min..max, either side optional (500.., ..1600), or the word missing.
//   sort        <key>:asc or <key>:desc. A bare <key> means ascending.
//   p           page number, 2 or more. Page 1 is not written.
//
// Query strings are read and written with URLSearchParams, so Chinese text and
// punctuation are percent-encoded correctly. Anything that does not fit the
// scheme is dropped without an error: unknown keys, bad numbers, bad pages.
// `parse` never throws, whatever it is given.
//
// The query state has the shape that query.mjs reads:
//   { q, facets: { key: Set<string> }, ranges: { key: { min?, max?, missing? } }, sort, page }
// Ranges hold only the fields that are set. sort is { key, dir } or null.

const EMPTY_SCHEMA = { facets: [], ranges: [], sortable: [] };
const NUMBER = '-?\\d+(?:\\.\\d+)?';
const RANGE_PATTERN = new RegExp(`^(${NUMBER})?\\.\\.(${NUMBER})?$`);
const POSITIVE_INTEGER = /^[1-9]\d*$/;

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** A query state with nothing set. */
export function emptyState() {
  return { q: '', facets: {}, ranges: {}, sort: null, page: 1 };
}

/**
 * The keys that a URL may name, taken from a store. Keys outside these lists
 * are dropped by `parse`.
 * @param {{ facets: Map<string, unknown>, columns: { key: string, filter?: string|null, sort?: boolean }[] }} store
 */
export function schemaFrom(store) {
  return {
    facets: [...store.facets.keys()],
    ranges: store.columns.filter((c) => c.filter === 'range').map((c) => c.key),
    sortable: store.columns.filter((c) => c.sort === true).map((c) => c.key),
  };
}

/**
 * A page number that exists. A page past the last one is dropped, which gives page 1.
 * `parse` cannot know the number of pages, because that depends on the results.
 * @param {number} page
 * @param {number} total     Number of matching rows.
 * @param {number} pageSize
 */
export function fitPage(page, total, pageSize) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return Number.isInteger(page) && page >= 1 && page <= pages ? page : 1;
}

// ---------------------------------------------------------------------------
// Reading

function parseRange(text) {
  if (text === null) return null;
  if (text === 'missing') return { missing: true };
  const match = RANGE_PATTERN.exec(text);
  if (!match) return null;
  const range = {};
  if (match[1] !== undefined) range.min = Number(match[1]);
  if (match[2] !== undefined) range.max = Number(match[2]);
  if (!Object.values(range).every(Number.isFinite)) return null; // "9" followed by 400 digits
  return 'min' in range || 'max' in range ? range : null;
}

function parseSort(text, sortable) {
  if (text === null) return null;
  const at = text.indexOf(':');
  const key = at === -1 ? text : text.slice(0, at);
  const dir = at === -1 ? 'asc' : text.slice(at + 1);
  if (!sortable.includes(key) || (dir !== 'asc' && dir !== 'desc')) return null;
  return { key, dir };
}

function parseQuery(query, schema) {
  const params = new URLSearchParams(query);
  const state = emptyState();
  const q = params.get('q');
  if (q !== null) state.q = q;
  for (const key of schema.facets) {
    const values = params.getAll(`f.${key}`);
    if (values.length > 0) state.facets[key] = new Set(values);
  }
  for (const key of schema.ranges) {
    const range = parseRange(params.get(`r.${key}`));
    if (range !== null) state.ranges[key] = range;
  }
  state.sort = parseSort(params.get('sort'), schema.sortable);
  const page = params.get('p');
  if (page !== null && POSITIVE_INTEGER.test(page) && Number.isSafeInteger(Number(page))) state.page = Number(page);
  return state;
}

/**
 * Read a location hash.
 *
 * @param {string} hash  For example `location.hash`. The leading "#" is optional.
 * @param {{ facets?: string[], ranges?: string[], sortable?: string[] }} [schema]  See `schemaFrom`.
 * @returns {{ view: 'list' | 'record' | 'data', record: number | null, state: object }}
 *   `record` is the 1-based data row number. For the record view it is null when the
 *   address has no usable number (the view then says "Record not found"). A number
 *   past the last row is returned as it is, and the view decides.
 */
export function parse(hash, schema = EMPTY_SCHEMA) {
  const full = { ...EMPTY_SCHEMA, ...schema };
  const text = typeof hash === 'string' ? hash : '';
  const rest = text.startsWith('#') ? text.slice(1) : text;
  const mark = rest.indexOf('?');
  const path = mark === -1 ? rest : rest.slice(0, mark);
  const query = mark === -1 ? '' : rest.slice(mark + 1);
  const segments = path.split('/').filter((segment) => segment !== '');

  if (segments.length === 1 && segments[0] === 'data') {
    return { view: 'data', record: null, state: emptyState() };
  }
  if (segments[0] === 'r') {
    const id = segments.length === 2 && POSITIVE_INTEGER.test(segments[1]) ? Number(segments[1]) : null;
    return {
      view: 'record',
      record: id !== null && Number.isSafeInteger(id) ? id : null,
      state: parseQuery(query, full),
    };
  }
  return { view: 'list', record: null, state: parseQuery(query, full) };
}

// ---------------------------------------------------------------------------
// Writing

// A number as digits only, so the reader's pattern accepts it. String(1e-7) is "1e-7".
function formatNumber(n) {
  const text = String(n);
  if (!/e/i.test(text)) return text;
  if (Math.abs(n) >= 1) return BigInt(n).toString();
  return n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
}

function formatRange(range) {
  if (range.missing === true) return 'missing';
  const min = Number.isFinite(range.min) ? formatNumber(range.min) : '';
  const max = Number.isFinite(range.max) ? formatNumber(range.max) : '';
  return min === '' && max === '' ? null : `${min}..${max}`;
}

/**
 * Write a route as a location hash. The same state always gives the same text:
 * keys and values are written in code-unit order, and defaults (empty search,
 * no selection, page 1, no sort) are left out.
 *
 * @param {{ view?: string, record?: number | null, state?: object }} route
 * @returns {string} A hash that starts with "#/".
 */
export function serialize(route = {}) {
  if (route.view === 'data') return '#/data';
  const state = { ...emptyState(), ...(route.state ?? {}) };

  const params = new URLSearchParams();
  if (typeof state.q === 'string' && state.q !== '') params.append('q', state.q);
  for (const key of Object.keys(state.facets ?? {}).sort(byCodeUnit)) {
    const values = [...(state.facets[key] ?? [])].sort(byCodeUnit);
    for (const value of values) params.append(`f.${key}`, value);
  }
  for (const key of Object.keys(state.ranges ?? {}).sort(byCodeUnit)) {
    const text = state.ranges[key] ? formatRange(state.ranges[key]) : null;
    if (text !== null) params.append(`r.${key}`, text);
  }
  let query = params.toString();
  // A colon is legal in a query and easier to read than %3A. Keys never contain one.
  if (state.sort && typeof state.sort.key === 'string') {
    const sort = `sort=${encodeURIComponent(state.sort.key)}:${state.sort.dir === 'desc' ? 'desc' : 'asc'}`;
    query = query === '' ? sort : `${query}&${sort}`;
  }
  if (Number.isInteger(state.page) && state.page > 1) {
    query = query === '' ? `p=${state.page}` : `${query}&p=${state.page}`;
  }

  const suffix = query === '' ? '' : `?${query}`;
  if (route.view === 'record' && Number.isInteger(route.record) && route.record >= 1) {
    return `#/r/${route.record}${suffix}`;
  }
  return `#/${suffix}`;
}
