// Test helper: the real Ming Print Index CSV, loaded into a runtime store.
//
// The column list below is written for tests only, by header position, so this
// file holds no Chinese header text. It is not an app config: the real Ming
// config belongs to task 4.2. The CSV is read, never written.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildStore } from '../../runtime/store.mjs';
import { readRfc4180 } from './rfc4180.mjs';

export const MING_CSV = fileURLToPath(new URL('../../../apps/ming-print-index/data.csv', import.meta.url));

// [position in the CSV, key, type, filter, searchable]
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

let cache = null;

/**
 * @returns {{ store: object, rows: string[][], columns: object[] }}
 *   `columns` carry `at`, the position of the column in the CSV, beside the config fields.
 *   Every column is sortable. `rows` come from the independent RFC 4180 reader.
 */
export function ming() {
  if (cache) return cache;
  const [headers, ...rows] = readRfc4180(readFileSync(MING_CSV, 'utf8'));
  const columns = MING_COLUMNS.map(([at, key, type, filter, search]) => ({
    at, key, header: headers[at], type, filter, search, sort: true,
  }));
  const store = buildStore(
    { v: 1, headers, rows },
    { config: { columns: columns.map(({ at, ...col }) => col) }, report: {} },
  );
  cache = { store, rows, columns };
  return cache;
}

/** A small seeded generator, so random tests are the same on every run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
