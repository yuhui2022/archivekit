import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readCsv } from '../build/csv.mjs';
import { readRfc4180 } from './helpers/rfc4180.mjs';

const BOM = '\uFEFF';
const appCsv = (id) =>
  readFileSync(fileURLToPath(new URL(`../../apps/${id}/data.csv`, import.meta.url)));

// Read bytes with the build reader and the same bytes with the independent reader.
function both(bytes) {
  const { headers, rows } = readCsv(bytes);
  const records = readRfc4180(Buffer.from(bytes).toString('utf8'));
  return { build: [headers, ...rows], independent: records };
}

// Each fixture is built in code, so no git line-ending setting can change it.
const fixtures = [
  { name: 'LF line ends', text: 'a,b\n1,2\n3,4\n', expected: [['a', 'b'], ['1', '2'], ['3', '4']] },
  { name: 'CRLF line ends', text: 'a,b\r\n1,2\r\n3,4\r\n', expected: [['a', 'b'], ['1', '2'], ['3', '4']] },
  { name: 'no final line end', text: 'a,b\n1,2', expected: [['a', 'b'], ['1', '2']] },
  { name: 'UTF-8 BOM is removed', text: `${BOM}a,b\r\n1,2\r\n`, expected: [['a', 'b'], ['1', '2']] },
  { name: 'quoted comma', text: 'city,n\n"Hanoi, North",1\n', expected: [['city', 'n'], ['Hanoi, North', '1']] },
  { name: 'doubled quote', text: 'a,b\n"say ""hi""",2\n', expected: [['a', 'b'], ['say "hi"', '2']] },
  { name: 'bare LF inside a cell in an LF file', text: 'a,b\n"x\ny",2\n', expected: [['a', 'b'], ['x\ny', '2']] },
  { name: 'bare LF inside a cell in a CRLF file', text: 'a,b\r\n"x\ny",2\r\n3,4\r\n', expected: [['a', 'b'], ['x\ny', '2'], ['3', '4']] },
  { name: 'CRLF inside a cell in a CRLF file', text: 'a,b\r\n"x\r\ny",2\r\n', expected: [['a', 'b'], ['x\r\ny', '2']] },
  { name: 'leading zeros stay strings', text: 'id,n\n007,0.50\n00,1e3\n', expected: [['id', 'n'], ['007', '0.50'], ['00', '1e3']] },
  { name: 'Chinese text', text: '刻书者,书名\n高季迪,賦姑蘇雜咏一卷\n', expected: [['刻书者', '书名'], ['高季迪', '賦姑蘇雜咏一卷']] },
  { name: 'empty cells', text: 'a,b,c\n,,\n1,,3\n', expected: [['a', 'b', 'c'], ['', '', ''], ['1', '', '3']] },
  { name: 'spaces are not trimmed', text: 'a,b\n x , y \n', expected: [['a', 'b'], [' x ', ' y ']] },
  { name: 'empty line is skipped', text: 'a,b\n1,2\n\n3,4\n', expected: [['a', 'b'], ['1', '2'], ['3', '4']] },
  { name: 'quoted empty cell', text: 'a,b\n"",2\n', expected: [['a', 'b'], ['', '2']] },
];

for (const { name, text, expected } of fixtures) {
  test(`fixture: ${name}`, () => {
    const { build, independent } = both(Buffer.from(text, 'utf8'));
    assert.deepEqual(build, expected);
    assert.deepEqual(independent, expected);
  });
}

test('readCsv accepts text as well as bytes', () => {
  const { headers, rows } = readCsv('a,b\n1,2\n');
  assert.deepEqual(headers, ['a', 'b']);
  assert.deepEqual(rows, [['1', '2']]);
});

test('ragged row fails in the build reader', () => {
  assert.throws(() => readCsv(Buffer.from('a,b\n1,2,3\n')));
  assert.throws(() => readCsv(Buffer.from('a,b\n1\n')));
});

test('unterminated quote fails in both readers', () => {
  assert.throws(() => readCsv(Buffer.from('a,b\n"1,2\n')));
  assert.throws(() => readRfc4180('a,b\n"1,2\n'));
});

test('empty input fails in the build reader', () => {
  assert.throws(() => readCsv(Buffer.from('')), /no header/);
});

test('Broadcast 1965: both readers agree, 569 rows', () => {
  const { build, independent } = both(appCsv('broadcast-1965'));
  assert.equal(build.length - 1, 569);
  assert.deepEqual(build, independent);
  const city = build[0].indexOf('city');
  assert.ok(city >= 0, 'city header exists');
  assert.equal(build.slice(1).filter((r) => r[city].includes(',')).length, 4);
});

test('Ming Print Index: both readers agree, 10,021 rows, 40 bare-LF cells in 刻书者', () => {
  const { build, independent } = both(appCsv('ming-print-index'));
  assert.equal(build.length - 1, 10021);
  assert.deepEqual(build, independent);
  const col = build[0].indexOf('刻书者');
  assert.ok(col >= 0, '刻书者 header exists');
  const bare = build.slice(1).filter((r) => r[col].includes('\n') && !r[col].includes('\r'));
  assert.equal(bare.length, 40);
  const withLf = build.slice(1).flat().filter((c) => c.includes('\n'));
  assert.equal(withLf.length, 40, 'no other cell holds a line break');
});
