// Pure logic for the list view (task 2.7). No DOM, no imports.
//
// views/list.mjs builds the page. The rules that decide what the page says live
// here, so they can be tested on plain values:
//   - which parts of a text to highlight
//   - which values a facet lists
//   - the words for the active filters, the result count and the pager
//   - what a click on a sort button, a facet box or a range does to the state

export const FACET_LIMIT = 50;
export const NOT_LISTED = 'not listed';
export const NOT_LISTED_FACET = '(not listed)';

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const NUMBER_INPUT = /^-?\d+(?:\.\d+)?$/;

// ---------------------------------------------------------------------------
// Highlighting (requirement 3.6, design 6.5)

// Escape only the characters that mean something in a pattern. With the `u` flag an
// escaped letter or dash is an error, so this list is exact.
const escapePattern = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/**
 * A function that splits a text into plain and matched parts.
 * Matching is case-insensitive and finds every term and phrase. The pattern is built
 * from escaped terms with the `i` flag, so the text is never lower-cased and the
 * positions of matches are the positions in the stored text.
 *
 * @param {string[]} terms  Lowercase terms from parseTerms (a phrase is one term).
 * @returns {(text: string) => { text: string, match: boolean }[]}
 */
export function makeHighlighter(terms) {
  const usable = [...new Set(terms.filter((t) => typeof t === 'string' && t !== ''))];
  if (usable.length === 0) return (text) => (text === '' ? [] : [{ text, match: false }]);
  // Longest first, so "pi tan" wins over "pi" where both start at the same place.
  usable.sort((a, b) => b.length - a.length || byCodeUnit(a, b));
  const pattern = new RegExp(usable.map(escapePattern).join('|'), 'giu');
  return (text) => {
    const parts = [];
    let from = 0;
    for (const m of text.matchAll(pattern)) {
      if (m[0] === '') continue;
      if (m.index > from) parts.push({ text: text.slice(from, m.index), match: false });
      parts.push({ text: m[0], match: true });
      from = m.index + m[0].length;
    }
    if (from < text.length) parts.push({ text: text.slice(from), match: false });
    return parts;
  };
}

// ---------------------------------------------------------------------------
// Facet values (requirement 4.8, design 6.4)

/** The text a visitor sees for a facet value. */
export const facetLabel = (value) => (value === '' ? NOT_LISTED_FACET : value);

/**
 * The values a facet lists, in the order of the facet dictionary (most frequent first),
 * so the list does not reorder as filters change.
 *
 * It lists: the `limit` most frequent values, every selected value, every value in
 * `sticky` (values the visitor just toggled, so one that was unchecked does not vanish
 * under the pointer), and up to `limit` values that match `find`. A selected value that
 * is not in the data (an address can hold one) comes last, so the visitor can clear it.
 *
 * @param {object} options
 * @param {{ values: string[], lookup: Map<string, number> }} options.facet
 * @param {Iterable<string>} [options.selected]
 * @param {Iterable<number>} [options.sticky]   Value IDs.
 * @param {string} [options.find]               What the visitor typed in the find box.
 * @param {string[]} [options.lowerLabels]      Lowercase facetLabel of every value, same order as facet.values.
 * @param {number} [options.limit]
 * @returns {{ value: string, id: number }[]}   id is -1 for a selected value that is not in the data.
 */
export function visibleFacetValues({ facet, selected = [], sticky = [], find = '', lowerLabels = null, limit = FACET_LIMIT }) {
  const total = facet.values.length;
  const ids = new Set();
  for (let id = 0; id < Math.min(limit, total); id++) ids.add(id);

  const unknown = [];
  for (const value of new Set(selected)) {
    const id = facet.lookup.get(value);
    if (id === undefined) unknown.push(value);
    else ids.add(id);
  }
  for (const id of sticky) if (Number.isInteger(id) && id >= 0 && id < total) ids.add(id);

  const needle = String(find).toLowerCase();
  if (needle !== '') {
    let matches = 0;
    for (let id = 0; id < total && matches < limit; id++) {
      const label = lowerLabels ? lowerLabels[id] : facetLabel(facet.values[id]).toLowerCase();
      if (label.includes(needle)) {
        ids.add(id);
        matches++;
      }
    }
  }

  const known = [...ids].sort((a, b) => a - b).map((id) => ({ value: facet.values[id], id }));
  unknown.sort(byCodeUnit);
  return [...known, ...unknown.map((value) => ({ value, id: -1 }))];
}

// ---------------------------------------------------------------------------
// Words

/** "569 records", "12 of 569 records match", "No records match", "1 record". */
export function countText(total, all, filtered) {
  const noun = (n) => (n === 1 ? 'record' : 'records');
  if (all === 0) return 'No records';
  if (!filtered) return `${all.toLocaleString('en-US')} ${noun(all)}`;
  if (total === 0) return 'No records match';
  return `${total.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} ${noun(all)} match`;
}

/** Where the page sits: `{ page, pages, first, last }`, with first and last as 1-based result positions. */
export function pageInfo(page, total, pageSize) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return { page, pages, first, last };
}

/** Describe a range for the active-filter list. */
export function describeRange(range) {
  if (range.missing === true) return NOT_LISTED;
  const has = (v) => typeof v === 'number' && Number.isFinite(v);
  if (has(range.min) && has(range.max)) return `${range.min} to ${range.max}`;
  if (has(range.min)) return `${range.min} or more`;
  if (has(range.max)) return `${range.max} or less`;
  return null;
}

/**
 * The active filters as lines of text, for the empty state: "Search: pi tan",
 * "City: Nanjing, Suzhou", "Year: 1500 to 1600".
 *
 * @param {{ columns: { key: string, label: string }[] }} store
 * @param {{ q?: string, facets?: object, ranges?: object }} state
 * @returns {string[]}
 */
export function describeFilters(store, state) {
  const lines = [];
  if (typeof state.q === 'string' && state.q.trim() !== '') lines.push(`Search: ${state.q}`);
  for (const col of store.columns) {
    const picked = state.facets && Object.hasOwn(state.facets, col.key) ? [...state.facets[col.key]] : [];
    if (col.filter === 'facet' && picked.length > 0) {
      lines.push(`${col.label}: ${picked.map(facetLabel).join(', ')}`);
    } else if (col.filter === 'range' && state.ranges && Object.hasOwn(state.ranges, col.key)) {
      const text = describeRange(state.ranges[col.key] ?? {});
      if (text !== null) lines.push(`${col.label}: ${text}`);
    }
  }
  return lines;
}

/** True when a search text, a facet value or a range is set. Sort and page are not filters. */
export function hasActiveFilters(state) {
  if (typeof state.q === 'string' && state.q.trim() !== '') return true;
  for (const picked of Object.values(state.facets ?? {})) if ([...picked].length > 0) return true;
  for (const range of Object.values(state.ranges ?? {})) if (range && describeRange(range) !== null) return true;
  return false;
}

// ---------------------------------------------------------------------------
// What a click does to the state. Each function returns a new state and never changes
// its input. Any change to the search, the filters or the sort goes back to page 1.

const copyFacets = (facets) => Object.fromEntries(Object.entries(facets ?? {}).map(([k, v]) => [k, new Set(v)]));
const copyRanges = (ranges) => Object.fromEntries(Object.entries(ranges ?? {}).map(([k, v]) => [k, { ...v }]));

function cloneState(state) {
  return { ...state, facets: copyFacets(state.facets), ranges: copyRanges(state.ranges) };
}

export function withQuery(state, q) {
  return { ...cloneState(state), q, page: 1 };
}

export function withPage(state, page) {
  return { ...cloneState(state), page };
}

/** Select or deselect one facet value. A facet with nothing selected is removed from the state. */
export function withFacetValue(state, key, value, selected) {
  const next = cloneState(state);
  const set = next.facets[key] ?? new Set();
  if (selected) set.add(value);
  else set.delete(value);
  if (set.size === 0) delete next.facets[key];
  else next.facets[key] = set;
  next.page = 1;
  return next;
}

/** Replace the range of one column. A range with nothing set is removed from the state. */
export function withRange(state, key, range) {
  const next = cloneState(state);
  if (range === null || describeRange(range) === null) delete next.ranges[key];
  else next.ranges[key] = range;
  next.page = 1;
  return next;
}

/** Clear the search text, every facet and every range. The sort stays. */
export function withoutFilters(state) {
  return { ...state, q: '', facets: {}, ranges: {}, page: 1 };
}

/** A click on a sort button: a new column starts ascending, the same column flips. */
export function withSortClick(state, applied, key) {
  const dir = applied && applied.key === key && applied.dir === 'asc' ? 'desc' : 'asc';
  return { ...cloneState(state), sort: { key, dir }, page: 1 };
}

/**
 * Read what a visitor typed in a range box.
 * Empty is fine (no bound). Digits with an optional minus sign and decimal part are a number.
 * Anything else is an error, and the box is marked.
 * @returns {{ value: number | null, error: boolean }}
 */
export function parseNumberInput(text) {
  const trimmed = String(text).trim();
  if (trimmed === '') return { value: null, error: false };
  if (!NUMBER_INPUT.test(trimmed)) return { value: null, error: true };
  const value = Number(trimmed);
  return Number.isFinite(value) ? { value, error: false } : { value: null, error: true };
}

/** The smallest and largest number in a column, ignoring missing values. null when there is none. */
export function numberExtent(numbers) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < numbers.length; i++) {
    const v = numbers[i];
    if (v < min) min = v; // NaN fails both comparisons, so a missing value is skipped
    if (v > max) max = v;
  }
  return min === Infinity ? null : { min, max };
}
