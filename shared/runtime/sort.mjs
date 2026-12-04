// Sorting (design section 6.3 step 7, requirement 5.2).
//
// Browser code. It imports nothing. The functions are pure: they read the store
// and return a new array. The only thing kept between calls is a cache of sort
// keys per store, which is safe because a store never changes after it is built.
//
// Rules:
//   - Number columns sort by value, so 9 comes before 10.
//   - Text and category columns sort by plain UTF-16 code-unit order (`<`), never
//     by the browser's locale, so "B" comes before "a" on every machine.
//   - A missing value (an empty cell, or no number) sorts last in both directions.
//   - Rows that compare equal keep CSV order (ascending row number), in both
//     directions. "0042" and "42" are equal numbers.
//   - A cell that holds only a space is not missing. It is a value and sorts first.
//
// A sort is `{ key, dir }` with dir "asc" or "desc". Anything else for dir means "asc".

const keyCache = new WeakMap();

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * One number per row that orders the rows of a column. NaN marks a missing value.
 * Number columns use their number array. Text columns use the rank of the value
 * among the distinct non-empty values in code-unit order, so equal text has an equal key.
 */
function keysFor(store, col) {
  let perStore = keyCache.get(store);
  if (!perStore) {
    perStore = new Map();
    keyCache.set(store, perStore);
  }
  const cached = perStore.get(col.key);
  if (cached) return cached;

  let keys;
  if (col.type === 'number') {
    keys = store.numbers.get(col.key);
  } else {
    const { rows, n } = store;
    const distinct = new Set();
    for (let r = 0; r < n; r++) {
      const cell = rows[r][col.index];
      if (cell !== '') distinct.add(cell);
    }
    const rank = new Map([...distinct].sort(byCodeUnit).map((value, i) => [value, i]));
    keys = new Float64Array(n);
    for (let r = 0; r < n; r++) {
      const cell = rows[r][col.index];
      keys[r] = cell === '' ? NaN : rank.get(cell);
    }
  }
  perStore.set(col.key, keys);
  return keys;
}

/** The column a sort names, when the config lets the visitor sort by it. */
function sortableColumn(store, key) {
  if (typeof key !== 'string') return null;
  const col = store.column.get(key);
  return col && col.sort === true ? col : null;
}

/**
 * The sort that applies: the visitor's sort when it names a sortable column,
 * else the config's `defaultSort` (ascending) when it names one, else null
 * (CSV order).
 *
 * @param {object} store
 * @param {{ key: string, dir?: string } | null | undefined} sort
 * @returns {{ key: string, dir: 'asc' | 'desc' } | null}
 */
export function effectiveSort(store, sort) {
  if (sort && typeof sort === 'object') {
    const col = sortableColumn(store, sort.key);
    if (col) return { key: col.key, dir: sort.dir === 'desc' ? 'desc' : 'asc' };
  }
  const fallback = sortableColumn(store, store.config.defaultSort);
  return fallback ? { key: fallback.key, dir: 'asc' } : null;
}

/**
 * Order row positions by a sort. The input array is not changed.
 * With no sort that applies, the rows keep the order they came in.
 *
 * @param {object} store
 * @param {Uint32Array} ids  0-based row positions.
 * @param {{ key: string, dir?: string } | null | undefined} sort  Run through effectiveSort.
 * @returns {Uint32Array} A new array.
 */
export function sortIds(store, ids, sort) {
  const applied = effectiveSort(store, sort);
  const out = ids.slice();
  if (applied === null) return out;
  const keys = keysFor(store, store.column.get(applied.key));
  if (applied.dir === 'desc') {
    return out.sort((a, b) => {
      const ka = keys[a];
      const kb = keys[b];
      const missingA = ka !== ka;
      const missingB = kb !== kb;
      if (missingA || missingB) return missingA === missingB ? a - b : missingA ? 1 : -1;
      return (kb - ka) || (a - b);
    });
  }
  return out.sort((a, b) => {
    const ka = keys[a];
    const kb = keys[b];
    const missingA = ka !== ka;
    const missingB = kb !== kb;
    if (missingA || missingB) return missingA === missingB ? a - b : missingA ? 1 : -1;
    return (ka - kb) || (a - b);
  });
}
