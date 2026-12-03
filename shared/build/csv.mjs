// CSV reader for the build. This is the only file that imports csv-parse.
// Every cell is returned as a string, exactly as read: no trim, no cast,
// no newline translation. A ragged row throws.
import { parse } from 'csv-parse/sync';

/**
 * Parse CSV bytes (Buffer or Uint8Array) or text into headers and rows.
 * Pass bytes when possible so that a UTF-8 BOM is detected and removed.
 * @param {Buffer | Uint8Array | string} input
 * @returns {{ headers: string[], rows: string[][] }}
 */
export function readCsv(input) {
  const source = typeof input === 'string' ? input : Buffer.from(input);
  const records = parse(source, {
    bom: true,
    trim: false,
    cast: false,
    relax_column_count: false,
    skip_empty_lines: true,
  });
  if (records.length === 0) throw new Error('CSV has no header row');
  const [headers, ...rows] = records;
  return { headers, rows };
}
