import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readCsv } from '../build/csv.mjs';
import { buildReport, sha256Hex } from '../build/report.mjs';
import { readRfc4180 } from './helpers/rfc4180.mjs';

const appCsv = (id) =>
  readFileSync(fileURLToPath(new URL(`../../apps/${id}/data.csv`, import.meta.url)));

// Build a report from CSV text and a list of [header, key, extras] columns.
function reportFor(text, cols) {
  const bytes = Buffer.from(text, 'utf8');
  const { headers, rows } = readCsv(bytes);
  const config = { columns: cols.map(([header, key, extra = {}]) => ({ header, key, ...extra })) };
  return buildReport({ bytes, headers, rows, config });
}

const small = 'name,kind,n\nAlpha,x,1\nBeta,,22\nAlpha,x,1\n,y,\nBeta,,22\nBeta,,22\n';
const smallCols = [
  ['name', 'name', { role: 'title' }],
  ['kind', 'kind'],
  ['n', 'n'],
];

// ---- small fixtures ----

test('report: row count and SHA-256 of the original bytes', () => {
  const r = reportFor(small, smallCols);
  assert.equal(r.rows, 6);
  assert.equal(r.sha256, createHash('sha256').update(small).digest('hex'));
  assert.equal(sha256Hex(Buffer.from(small)), r.sha256);
});

test('report: missing, distinct and longest value per column', () => {
  const r = reportFor(small, smallCols);
  assert.deepEqual(r.columns.name, { missing: 1, distinct: 2, maxLength: { length: 5, row: 1, title: 'Alpha' } });
  assert.deepEqual(r.columns.kind, { missing: 3, distinct: 2, maxLength: { length: 1, row: 1, title: 'Alpha' } });
  assert.deepEqual(r.columns.n, { missing: 1, distinct: 2, maxLength: { length: 2, row: 2, title: 'Beta' } });
});

test('report: the first row wins a length tie, and title is the title column of that row', () => {
  const r = reportFor('t,v\nfirst,abc\nsecond,xyz\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.columns.v.maxLength, { length: 3, row: 1, title: 'first' });
});

test('report: length counts characters, not UTF-16 units', () => {
  const r = reportFor('t,v\nx,\u{20000}\u{20001}\nyy,abc\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.columns.v.maxLength, { length: 3, row: 2, title: 'yy' });
});

test('report: a column with no value has length 0 and no row', () => {
  const r = reportFor('t,v\na,\nb,\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.columns.v, { missing: 2, distinct: 0, maxLength: { length: 0, row: null, title: null } });
});

test('report: spaces are a value, not missing, and values are not trimmed or case-folded', () => {
  const r = reportFor('t,v\na, \nb,A\nc,a\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.equal(r.columns.v.missing, 0);
  assert.equal(r.columns.v.distinct, 3);
});

test('report: exact duplicates list every row of each group, in row order', () => {
  const r = reportFor(small, smallCols);
  assert.deepEqual(r.duplicates, [
    { rows: [1, 3], title: 'Alpha' },
    { rows: [2, 5, 6], title: 'Beta' },
  ]);
});

test('report: rows that differ only by case or spaces are not duplicates', () => {
  const r = reportFor('t,v\na,1\nA,1\na ,1\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.duplicates, []);
  assert.equal(r.rows, 3);
});

test('report: no duplicates gives an empty list', () => {
  const r = reportFor('t\na\nb\n', [['t', 't', { role: 'title' }]]);
  assert.deepEqual(r.duplicates, []);
});

test('report: a duplicate row with an empty title has an empty title string', () => {
  const r = reportFor('t,v\n,1\n,1\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.duplicates, [{ rows: [1, 2], title: '' }]);
  assert.deepEqual(r.emptyTitleRows, [{ row: 1 }, { row: 2 }]);
});

test('report: empty-title rows are listed, and a space is not an empty title', () => {
  const r = reportFor('t,v\na,1\n,2\n ,3\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.emptyTitleRows, [{ row: 2 }]);
});

test('report: nonAscii appears only for expectAscii columns, with count and rows', () => {
  const text = 't,p,q\na,plain,é\nb,caf\u00e9,é\nc,ok,é\nd,\u4e2d,é\n';
  const r = reportFor(text, [
    ['t', 't', { role: 'title' }],
    ['p', 'p', { expectAscii: true }],
    ['q', 'q'],
  ]);
  assert.deepEqual(r.nonAscii, { p: { count: 2, rows: [2, 4] } });
});

test('report: expectAscii with no hit gives count 0 and no rows', () => {
  const r = reportFor('t,p\na,x\n', [['t', 't', { role: 'title' }], ['p', 'p', { expectAscii: true }]]);
  assert.deepEqual(r.nonAscii, { p: { count: 0, rows: [] } });
});

test('report: no expectAscii column gives an empty nonAscii object', () => {
  const r = reportFor('t\na\n', [['t', 't', { role: 'title' }]]);
  assert.deepEqual(r.nonAscii, {});
});

test('report: warns about CSV headers the config does not mention', () => {
  const r = reportFor('t,extra,more\na,1,2\n', [['t', 't', { role: 'title' }]]);
  assert.deepEqual(r.warnings, ['CSV column "extra" is not in the config', 'CSV column "more" is not in the config']);
  assert.deepEqual(Object.keys(r.columns), ['t']);
});

test('report: no warnings when every header is configured', () => {
  assert.deepEqual(reportFor(small, smallCols).warnings, []);
});

test('report: a config header that is not in the CSV throws', () => {
  assert.throws(() => reportFor('t\na\n', [['t', 't', { role: 'title' }], ['gone', 'gone']]), /"gone" not found/);
});

test('report: needs exactly one title column', () => {
  assert.throws(() => reportFor('t\na\n', [['t', 't']]), /exactly one column with role "title"/);
});

test('report: key order is fixed and the output is repeatable', () => {
  const a = reportFor(small, smallCols);
  const b = reportFor(small, smallCols);
  assert.deepEqual(Object.keys(a), ['rows', 'sha256', 'columns', 'duplicates', 'emptyTitleRows', 'nonAscii', 'warnings']);
  assert.deepEqual(Object.keys(a.columns), ['name', 'kind', 'n']);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('report: does not change its input', () => {
  const bytes = Buffer.from(small, 'utf8');
  const { headers, rows } = readCsv(bytes);
  const before = JSON.stringify({ headers, rows });
  buildReport({ bytes, headers, rows, config: { columns: smallCols.map(([header, key, e = {}]) => ({ header, key, ...e })) } });
  assert.equal(JSON.stringify({ headers, rows }), before);
  assert.equal(rows.length, 6);
});

test('report: a bare LF inside a cell is one value and counts as its own characters', () => {
  const r = reportFor('t,v\na,"x\ny"\n', [['t', 't', { role: 'title' }], ['v', 'v']]);
  assert.deepEqual(r.columns.v.maxLength, { length: 3, row: 1, title: 'a' });
});

// ---- the two real CSVs (requirements 1.2, 11.5, 12.8) ----
// Real configs come with tasks 3.2 and 4.2. These tests define the columns from
// the CSV headers. Chinese appears here only because it is test input.

const BROADCAST_SHA = 'e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74';
const MING_SHA = 'a29d8406468984767ccf3796324873df3c4296afd1d0b8ea8a8518c7ed82c481';

const broadcastColumns = [
  ['city', 'city'],
  ['station', 'station', { role: 'title' }],
  ['ownership', 'ownership'],
  ['power_w', 'power_w'],
  ['wavelength_m', 'wavelength_m'],
  ['freq_khz', 'freq_khz'],
];

const mingColumns = [
  ['拼音首字母', 'initial'],
  ['书名', 'title', { role: 'title' }],
  ['书名拼音', 'pinyin', { expectAscii: true }],
  ['定位单元', 'section'],
  ['定位页中文', 'page_zh'],
  ['定位页', 'page'],
  ['来源', 'source'],
  ['县名', 'county'],
  ['刻书者', 'printer'],
  ['合表行号', 'table_row'],
  ['备注', 'note'],
];

function realReport(id, cols) {
  const bytes = appCsv(id);
  const { headers, rows } = readCsv(bytes);
  const config = { columns: cols.map(([header, key, extra = {}]) => ({ header, key, ...extra })) };
  return { bytes, headers, rows, report: buildReport({ bytes, headers, rows, config }) };
}

test('real Broadcast 1965: report matches requirements 1.2 and 11.5', () => {
  const { report: r, bytes } = realReport('broadcast-1965', broadcastColumns);
  assert.equal(r.sha256, BROADCAST_SHA);
  assert.equal(sha256Hex(bytes), BROADCAST_SHA);
  assert.equal(r.rows, 569);
  assert.equal(r.columns.power_w.missing, 273);
  assert.equal(r.columns.ownership.missing, 11);
  assert.equal(r.columns.wavelength_m.missing, 0);
  assert.equal(r.columns.freq_khz.missing, 0);
  assert.deepEqual(r.duplicates, [{ rows: [182, 183], title: 'RADIO PEKING/CHUNGYANG J.K.T.' }]);
  assert.deepEqual(r.emptyTitleRows, [{ row: 516 }]);
  assert.deepEqual(r.nonAscii, {});
  assert.deepEqual(r.warnings, []);
});

test('real Broadcast 1965: row 516 is TIENTSIN at 920 kHz and the report agrees with the independent reader', () => {
  const { rows } = realReport('broadcast-1965', broadcastColumns);
  assert.equal(rows[515][0], 'TIENTSIN');
  assert.equal(rows[515][5], '920');
  const independent = readRfc4180(appCsv('broadcast-1965').toString('utf8')).slice(1);
  assert.deepEqual(rows, independent);
  assert.equal(independent.filter((row) => row[3] === '').length, 273);
});

test('real Ming Print Index: report matches requirements 1.2 and 12.8', () => {
  const { report: r, bytes } = realReport('ming-print-index', mingColumns);
  assert.equal(r.sha256, MING_SHA);
  assert.equal(sha256Hex(bytes), MING_SHA);
  assert.equal(r.rows, 10021);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.emptyTitleRows, []);

  assert.deepEqual(
    r.duplicates.map((d) => d.rows),
    [[2196, 2197], [6622, 6623], [8334, 8335], [9240, 9241], [9573, 9574]],
  );

  assert.equal(r.nonAscii.pinyin.count, 45);
  assert.equal(r.nonAscii.pinyin.rows.length, 45);
  assert.deepEqual(Object.keys(r.nonAscii), ['pinyin']);

  assert.deepEqual(r.columns.pinyin.maxLength, { length: 665, row: 1872, title: '高季迪賦姑蘇雜咏一卷' });

  assert.equal(r.columns.county.missing, 831);
  assert.equal(r.columns.printer.missing, 755);
  assert.equal(r.columns.table_row.missing, 738);
  assert.equal(r.columns.page.missing, 2);
  assert.equal(r.columns.page_zh.missing, 2);
  assert.equal(r.columns.note.missing, 7348);
  assert.equal(r.columns.note.distinct, 105);
  assert.equal(r.columns.section.distinct, 28);
  assert.equal(r.columns.source.distinct, 2);
});

test('real Ming Print Index: the second-longest pinyin value has 424 characters', () => {
  const { rows } = realReport('ming-print-index', mingColumns);
  const lengths = rows.map((row) => [...row[2]].length).sort((a, b) => b - a);
  assert.equal(lengths[0], 665);
  assert.equal(lengths[1], 424);
});

test('real Ming Print Index: the report agrees with the independent reader', () => {
  const { rows } = realReport('ming-print-index', mingColumns);
  const independent = readRfc4180(appCsv('ming-print-index').toString('utf8')).slice(1);
  assert.deepEqual(rows, independent);
  assert.equal(independent.filter((row) => /[^\x00-\x7F]/.test(row[2])).length, 45);
  assert.equal(independent.filter((row) => row[8].includes('\n')).length, 40);
});
