// Data store (design section 6.1, requirements 2.2 and 3.2).
//
// Browser code. It imports nothing. `buildStore` is pure: it takes the parsed
// records.json and meta.json and returns the index that query.mjs searches.
// `loadStore` fetches the two files and calls `buildStore`.
//
// The store never changes a stored value. `store.rows` is the array that came
// from records.json, cell for cell. Everything else is an index beside it.
//
// Row numbers inside the store are 0-based positions. The visitor sees the
// 1-based data row number, which is position + 1 (design 6.2, "#/r/182").

export const DEFAULT_PAGE_SIZE = 50;
export const DEFAULT_LANG = 'en';
// Folder of the data files, relative to the app page. The footer and the Data page build the
// link to the original CSV from it: `data/<id>.csv`.
export const DATA_FOLDER = 'data/';
export const RECORDS_FILE = 'records.json';
export const META_FILE = 'meta.json';
export const RECORDS_VERSION = 1;
// Joins the cells of one row in the search index. A search term cannot contain
// it, so a term never matches across two columns (design 6.3).
export const CELL_SEPARATOR = '\u0001';

// Same shape the build accepts for a number column (requirement 1.6).
const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/;

/** A failure to load or read the data. `file` names the file at fault. */
export class StoreError extends Error {
  /**
   * @param {string} file     Name of the file at fault, for example "records.json".
   * @param {string} message  What went wrong, without the file name.
   */
  constructor(file, message) {
    super(`${file}: ${message}`);
    this.name = 'StoreError';
    this.file = file;
  }
}

/**
 * Apply the runtime defaults to the config that meta.json carries.
 * meta.json holds the validated config with no defaults added (task 1.4), so
 * this is the one place that fills them in:
 *   ui.pageSize        50 when absent. The list view reads it.
 *   columns[].lang     "en" when absent. The record and Data views read it.
 * Explicit values are kept. The input is not changed.
 *
 * @param {object} config
 * @returns {object} A new config object.
 */
export function withDefaults(config) {
  const ui = { ...(config.ui ?? {}) };
  if (ui.pageSize === undefined) ui.pageSize = DEFAULT_PAGE_SIZE;
  const columns = (config.columns ?? []).map((col) => (
    col.lang === undefined ? { ...col, lang: DEFAULT_LANG } : { ...col }
  ));
  return { ...config, ui, columns };
}

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function checkRecords(records) {
  const fail = (message) => { throw new StoreError(RECORDS_FILE, message); };
  if (records === null || typeof records !== 'object') fail('must be a JSON object');
  if (records.v !== RECORDS_VERSION) {
    fail(`has format version ${JSON.stringify(records.v)}, expected ${RECORDS_VERSION}`);
  }
  const { headers, rows } = records;
  if (!Array.isArray(headers) || !headers.every((h) => typeof h === 'string')) {
    fail('"headers" must be a list of strings');
  }
  if (!Array.isArray(rows)) fail('"rows" must be a list');
  for (let r = 0; r < rows.length; r++) {
    const cells = rows[r];
    if (!Array.isArray(cells) || cells.length !== headers.length) {
      fail(`row ${r + 1} must be a list of ${headers.length} cells`);
    }
    for (let c = 0; c < cells.length; c++) {
      if (typeof cells[c] !== 'string') fail(`row ${r + 1}, column ${c + 1} is not a string`);
    }
  }
}

function checkMeta(meta, headers) {
  const fail = (message) => { throw new StoreError(META_FILE, message); };
  if (meta === null || typeof meta !== 'object') fail('must be a JSON object');
  const { config } = meta;
  if (config === null || typeof config !== 'object' || !Array.isArray(config.columns)) {
    fail('"config.columns" must be a list');
  }
  config.columns.forEach((col, i) => {
    if (typeof col.key !== 'string' || typeof col.header !== 'string') {
      fail(`config.columns[${i}] needs a "key" and a "header"`);
    }
    if (!headers.includes(col.header)) {
      fail(`config.columns[${i}] header ${JSON.stringify(col.header)} is not a column of ${RECORDS_FILE}`);
    }
  });
}

/**
 * Build the in-memory index.
 *
 * @param {{ v: number, headers: string[], rows: string[][] }} records  Parsed records.json.
 * @param {{ config: object, report?: object }} meta                    Parsed meta.json.
 * @returns {{
 *   config: object, report: object, headers: string[], rows: string[][], n: number,
 *   columns: object[], column: Map<string, object>,
 *   searchKeys: string[], haystack: string[],
 *   facets: Map<string, {key: string, values: string[], counts: Uint32Array,
 *                        ids: Uint32Array, lookup: Map<string, number>, missingId: number}>,
 *   numbers: Map<string, Float64Array>,
 *   cell: (row: number, key: string) => string,
 * }}
 */
export function buildStore(records, meta) {
  checkRecords(records);
  checkMeta(meta, records.headers);
  const { headers, rows } = records;
  const n = rows.length;
  const config = withDefaults(meta.config);

  // Each column gets the position of its header in the CSV.
  const columns = config.columns.map((col) => ({ ...col, index: headers.indexOf(col.header) }));
  const column = new Map(columns.map((col) => [col.key, col]));

  // Search index: one lowercase string per row. Only searchable columns, in
  // config order. Lowercase is applied here and never to a stored value.
  const searchColumns = columns.filter((col) => col.search);
  const haystack = new Array(n);
  for (let r = 0; r < n; r++) {
    const cells = rows[r];
    let text = '';
    for (let s = 0; s < searchColumns.length; s++) {
      if (s > 0) text += CELL_SEPARATOR;
      text += cells[searchColumns[s].index].toLowerCase();
    }
    haystack[r] = text;
  }

  // Facets: a dictionary of distinct values ordered by how often they occur
  // (design 6.4), ties by code-unit order, and one value ID per row.
  // The empty string is a value like any other. The view shows it as "(not listed)".
  const facets = new Map();
  for (const col of columns) {
    if (col.filter !== 'facet') continue;
    const tally = new Map();
    for (let r = 0; r < n; r++) {
      const value = rows[r][col.index];
      tally.set(value, (tally.get(value) ?? 0) + 1);
    }
    const values = [...tally.keys()].sort((a, b) => (tally.get(b) - tally.get(a)) || byCodeUnit(a, b));
    const lookup = new Map(values.map((value, id) => [value, id]));
    const counts = Uint32Array.from(values, (value) => tally.get(value));
    const ids = new Uint32Array(n);
    for (let r = 0; r < n; r++) ids[r] = lookup.get(rows[r][col.index]);
    facets.set(col.key, { key: col.key, values, counts, ids, lookup, missingId: lookup.get('') ?? -1 });
  }

  // Number columns: NaN where the cell is empty (or, which a built archive
  // never has, not a number).
  const numbers = new Map();
  for (const col of columns) {
    if (col.type !== 'number') continue;
    const array = new Float64Array(n);
    for (let r = 0; r < n; r++) {
      const cell = rows[r][col.index];
      array[r] = NUMBER_PATTERN.test(cell) ? Number(cell) : NaN;
    }
    numbers.set(col.key, array);
  }

  return {
    config,
    report: meta.report ?? {},
    headers,
    rows,
    n,
    columns,
    column,
    searchKeys: searchColumns.map((col) => col.key),
    haystack,
    facets,
    numbers,
    /** The stored text of one cell, exactly as in records.json. */
    cell(row, key) {
      return rows[row][column.get(key).index];
    },
  };
}

async function fetchJson(fetchImpl, base, file) {
  let response;
  try {
    response = await fetchImpl(`${base}${file}`);
  } catch (error) {
    throw new StoreError(file, `could not be loaded (${error.message})`);
  }
  if (!response.ok) throw new StoreError(file, `could not be loaded (HTTP ${response.status})`);
  let text;
  try {
    text = await response.text();
  } catch (error) {
    throw new StoreError(file, `could not be read (${error.message})`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new StoreError(file, 'is not valid JSON');
  }
}

/**
 * Fetch records.json and meta.json from `base`, and build the store.
 * Every failure is a StoreError that names the file.
 *
 * @param {string} base  Folder of the two files, with a trailing slash. Relative, for example "data/".
 * @param {(url: string) => Promise<Response>} [fetchImpl]  Defaults to the global `fetch`.
 */
export async function loadStore(base = DATA_FOLDER, fetchImpl = globalThis.fetch) {
  const folder = base === '' || base.endsWith('/') ? base : `${base}/`;
  const [records, meta] = await Promise.all([
    fetchJson(fetchImpl, folder, RECORDS_FILE),
    fetchJson(fetchImpl, folder, META_FILE),
  ]);
  return buildStore(records, meta);
}
