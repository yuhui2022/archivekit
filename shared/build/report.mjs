// Build report (design section 5.1, requirements 2.3, 2.4, 2.9).
//
// Reads facts about a parsed CSV and changes nothing. Every cell is compared
// as the string it was read as: no trim, no case folding, no normalisation.
// Rows are never removed. Row numbers are data rows, 1-based, header excluded.
//
// The report is deterministic: fixed key order, no timestamps, no paths.
import { createHash } from 'node:crypto';

const NON_ASCII = /[^\x00-\x7F]/;
const show = (v) => JSON.stringify(v);

// Length in characters (code points), so one astral character counts once.
function charLength(text) {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

/**
 * SHA-256 of the raw bytes, as 64 lowercase hex digits.
 * @param {Buffer | Uint8Array | string} bytes
 */
export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Build the report for one dataset.
 *
 * @param {object} input
 * @param {Buffer | Uint8Array} input.bytes  The original CSV bytes (for the SHA-256).
 * @param {string[]} input.headers           Header row from readCsv.
 * @param {string[][]} input.rows            Data rows from readCsv, in file order.
 * @param {{ columns: { header: string, key: string, role?: string, expectAscii?: boolean }[] }} input.config
 *   A config that passed validateConfig (exactly one column with role "title").
 * @returns {{
 *   rows: number,
 *   sha256: string,
 *   columns: Record<string, { missing: number, distinct: number,
 *                             maxLength: { length: number, row: number | null, title: string | null } }>,
 *   duplicates: { rows: number[], title: string }[],
 *   emptyTitleRows: { row: number }[],
 *   nonAscii: Record<string, { count: number, rows: number[] }>,
 *   warnings: string[]
 * }}
 */
export function buildReport({ bytes, headers, rows, config }) {
  const columns = config.columns;
  const indexOf = new Map(); // key -> index of its header in the CSV
  for (const col of columns) {
    const at = headers.indexOf(col.header);
    if (at === -1) throw new Error(`config column ${show(col.key)}: header ${show(col.header)} not found in the CSV`);
    indexOf.set(col.key, at);
  }

  const titleColumns = columns.filter((c) => c.role === 'title');
  if (titleColumns.length !== 1) {
    throw new Error(`config needs exactly one column with role "title" (found ${titleColumns.length})`);
  }
  const titleAt = indexOf.get(titleColumns[0].key);

  // Per-column state.
  const state = columns.map((col) => ({
    col,
    at: indexOf.get(col.key),
    missing: 0,
    values: new Set(),
    maxLength: 0,
    maxRow: null,
    nonAsciiRows: col.expectAscii === true ? [] : null,
  }));

  const groups = new Map(); // JSON of the whole row -> row numbers
  const emptyTitleRows = [];

  rows.forEach((cells, i) => {
    const rowNumber = i + 1;

    const signature = JSON.stringify(cells);
    const group = groups.get(signature);
    if (group) group.push(rowNumber);
    else groups.set(signature, [rowNumber]);

    if (cells[titleAt] === '') emptyTitleRows.push({ row: rowNumber });

    for (const s of state) {
      const value = cells[s.at];
      if (value === '') {
        s.missing++;
        continue;
      }
      s.values.add(value);
      const length = charLength(value);
      if (length > s.maxLength) {
        s.maxLength = length;
        s.maxRow = rowNumber;
      }
      if (s.nonAsciiRows !== null && NON_ASCII.test(value)) s.nonAsciiRows.push(rowNumber);
    }
  });

  const reportColumns = {};
  const nonAscii = {};
  for (const s of state) {
    reportColumns[s.col.key] = {
      missing: s.missing,
      distinct: s.values.size,
      maxLength: {
        length: s.maxLength,
        row: s.maxRow,
        title: s.maxRow === null ? null : rows[s.maxRow - 1][titleAt],
      },
    };
    if (s.nonAsciiRows !== null) nonAscii[s.col.key] = { count: s.nonAsciiRows.length, rows: s.nonAsciiRows };
  }

  const duplicates = [];
  for (const numbers of groups.values()) {
    if (numbers.length > 1) duplicates.push({ rows: numbers, title: rows[numbers[0] - 1][titleAt] });
  }
  duplicates.sort((a, b) => a.rows[0] - b.rows[0]);

  const listed = new Set(columns.map((c) => c.header));
  const warnings = headers
    .filter((h) => !listed.has(h))
    .map((h) => `CSV column ${show(h)} is not in the config`);

  return {
    rows: rows.length,
    sha256: sha256Hex(bytes),
    columns: reportColumns,
    duplicates,
    emptyTitleRows,
    nonAscii,
    warnings,
  };
}
