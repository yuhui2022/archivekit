// Test helper: the third-archive fixture, built by the real build code.
//
// It returns the same data the build writes to records.json and meta.json,
// after a JSON round trip, so runtime tests see what a browser would see.
// It also returns the CSV text and the rows read by the independent RFC 4180
// reader, so tests can compare the runtime with a second reading of the file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canonicalConfig, prepareApp, RECORDS_VERSION } from '../../build/emit.mjs';
import { readRfc4180 } from './rfc4180.mjs';

export const THIRD_ARCHIVE_DIR = fileURLToPath(new URL('../fixtures/third-archive', import.meta.url));

/** @returns {{ records: object, meta: object, csvText: string, independentRows: string[][] }} */
export function thirdArchive() {
  const app = prepareApp(THIRD_ARCHIVE_DIR, 'third-archive');
  const records = JSON.parse(JSON.stringify({ v: RECORDS_VERSION, headers: app.headers, rows: app.rows }));
  const meta = JSON.parse(JSON.stringify({ config: canonicalConfig(app.config), report: app.report }));
  const csvText = readFileSync(`${THIRD_ARCHIVE_DIR}/data.csv`, 'utf8');
  const [, ...independentRows] = readRfc4180(csvText);
  return { records, meta, csvText, independentRows };
}
