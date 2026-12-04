// Query engine (design section 6.3, requirements 3.1 to 3.5 and 4.1 to 4.5).
//
// Browser code. Its only import is one constant from store.mjs. `run` is pure: it reads the store that
// store.mjs built and a state object, and returns the matching rows and the
// facet counts. It never changes the store or the state.
//
// Sorting and quoted phrases are separate tasks (2.4 and 2.3). Until they land,
// the result is in row order and a term is a run of non-space characters.
//
// State fields read here (design 6.2). Missing fields mean "no constraint":
//   q       string. Space-separated terms, all of which must match (requirement 3.5).
//   facets  { <column key>: Set<string> } or an array of strings per key.
//           Values in one facet combine with OR. The empty string means "not listed".
//   ranges  { <column key>: { min?, max?, missing? } }
//           min and max are inclusive numbers, either one optional. A row with no
//           number never passes a range that sets min or max.
//           `missing: true` selects only the rows with no number, and then min and max
//           are ignored (the "not listed only" box).
//
// Result:
//   ids          Uint32Array of 0-based row positions, in row order.
//   total        ids.length.
//   facetCounts  Map<column key, Uint32Array>. Index = value ID in store.facets.get(key).
//                Each count is taken with every other active constraint applied,
//                and the facet's own selection left out (requirement 4.4).

import { CELL_SEPARATOR } from './store.mjs';

// Bit 0 of the row mask is the text constraint. Bits 1 to 31 are filters.
export const MAX_FILTERS = 31;
const TEXT_BIT = 1;
const TERM_BREAK = new RegExp(`[\\s${CELL_SEPARATOR}]+`, 'u');

/** Thrown for a query the engine will not run. The message is written for the visitor. */
export class QueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QueryError';
  }
}

/**
 * Split a search string into lowercase terms.
 * Terms are separated by white space (including the ideographic space U+3000).
 * The cell separator is treated as white space too, so a term can never match
 * across two columns.
 * @param {string} q
 * @returns {string[]}
 */
export function parseTerms(q) {
  if (typeof q !== 'string') return [];
  const terms = [];
  for (const piece of q.split(TERM_BREAK)) {
    if (piece !== '') terms.push(piece.toLowerCase());
  }
  return terms;
}

const asList = (selection) => (selection instanceof Set || Array.isArray(selection) ? [...selection] : []);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Work out the active filters, in config order so the result never depends on
 * the order of keys in the state. Selections for a column that is not a facet
 * (or a range) are ignored.
 */
function activeFilters(store, state) {
  const facetState = state.facets && typeof state.facets === 'object' ? state.facets : {};
  const rangeState = state.ranges && typeof state.ranges === 'object' ? state.ranges : {};
  const filters = [];
  for (const col of store.columns) {
    if (col.filter === 'facet' && Object.hasOwn(facetState, col.key)) {
      const facet = store.facets.get(col.key);
      const wanted = asList(facetState[col.key]);
      if (wanted.length === 0) continue;
      // A value that is not in the dictionary matches no row. Only IDs that exist are allowed.
      const allowed = new Uint8Array(facet.values.length);
      for (const value of wanted) {
        const id = facet.lookup.get(value);
        if (id !== undefined) allowed[id] = 1;
      }
      filters.push({ kind: 'facet', key: col.key, allowed });
    } else if (col.filter === 'range' && Object.hasOwn(rangeState, col.key)) {
      const range = rangeState[col.key];
      if (range === null || typeof range !== 'object') continue;
      if (range.missing === true) {
        filters.push({ kind: 'missing', key: col.key });
      } else {
        const min = isNumber(range.min) ? range.min : null;
        const max = isNumber(range.max) ? range.max : null;
        if (min !== null || max !== null) filters.push({ kind: 'range', key: col.key, min, max });
      }
    }
  }
  return filters;
}

/**
 * Run a query.
 *
 * @param {ReturnType<import('./store.mjs').buildStore>} store
 * @param {object} state  See the top of this file. Only q, facets and ranges are read.
 * @returns {{ ids: Uint32Array, total: number, facetCounts: Map<string, Uint32Array> }}
 * @throws {QueryError} when more than MAX_FILTERS facet and range filters are active.
 */
export function run(store, state = {}) {
  const { n } = store;
  const filters = activeFilters(store, state);
  if (filters.length > MAX_FILTERS) {
    throw new QueryError(
      `Too many filters are active (${filters.length}). The limit is ${MAX_FILTERS}. Clear some filters and try again.`,
    );
  }

  // The fail mask: a row's bit is set when the row fails that constraint.
  const mask = new Uint32Array(n);

  const terms = parseTerms(state.q);
  if (terms.length > 0) {
    const { haystack } = store;
    for (let r = 0; r < n; r++) {
      const text = haystack[r];
      for (let t = 0; t < terms.length; t++) {
        if (text.indexOf(terms[t]) === -1) {
          mask[r] |= TEXT_BIT;
          break;
        }
      }
    }
  }

  // Filter k (0-based) owns bit k + 1.
  const bitOf = new Map();
  filters.forEach((filter, k) => {
    const bit = (1 << (k + 1)) >>> 0;
    bitOf.set(filter.key, bit);
    if (filter.kind === 'facet') {
      const { ids } = store.facets.get(filter.key);
      const { allowed } = filter;
      for (let r = 0; r < n; r++) if (allowed[ids[r]] === 0) mask[r] |= bit;
    } else {
      const numbers = store.numbers.get(filter.key);
      if (filter.kind === 'missing') {
        for (let r = 0; r < n; r++) if (!Number.isNaN(numbers[r])) mask[r] |= bit;
      } else {
        const { min, max } = filter;
        for (let r = 0; r < n; r++) {
          const v = numbers[r];
          // NaN fails both comparisons below, so a missing number fails the range.
          if (!(v >= (min ?? -Infinity) && v <= (max ?? Infinity))) mask[r] |= bit;
        }
      }
    }
  });

  let total = 0;
  for (let r = 0; r < n; r++) if (mask[r] === 0) total++;
  const ids = new Uint32Array(total);
  for (let r = 0, i = 0; r < n; r++) if (mask[r] === 0) ids[i++] = r;

  // Counts for every facet column, active or not. A row counts for a facet when
  // it passes every constraint except that facet's own.
  const facetCounts = new Map();
  for (const [key, facet] of store.facets) {
    const own = bitOf.get(key) ?? 0;
    const keep = ~own >>> 0;
    const counts = new Uint32Array(facet.values.length);
    const valueIds = facet.ids;
    for (let r = 0; r < n; r++) if ((mask[r] & keep) === 0) counts[valueIds[r]]++;
    facetCounts.set(key, counts);
  }

  return { ids, total, facetCounts };
}
