import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { boot, byClass, byId, byRole, byTag, hasClass } from './helpers/boot.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';
import { missingText, rowList } from '../runtime/views/data.mjs';

const CITATION = 'Source: ArchiveKit test fixture. Not real data.';
const NOTE = 'Some years are not listed.';
const COLUMN_KEYS = ['title', 'city', 'year', 'note', 'code'];

// ---------------------------------------------------------------------------
// Helpers

const open = async (options = {}) => boot({ hash: '#/data', ...options });
const headings = (main) => byTag(main, 'h3').map((h3) => h3.textContent);
const section = (main, heading) => byClass(main, 'data-section').find((s) => s.querySelector('h3').textContent === heading);
const sectionText = (main, heading) => section(main, heading)?.textContent ?? null;
const dictionaryRows = (main) => byTag(byClass(main, 'dictionary-table')[0], 'tr').slice(1);
const cellsOf = (tr) => tr.childNodes.filter((n) => n.nodeType === 1);
const listItems = (main, heading) => byTag(section(main, heading), 'li');

/** The report numbers worked out again from the independent reading of the CSV. */
function expectedColumn(independentRows, index) {
  const values = independentRows.map((cells) => cells[index]);
  const filled = values.filter((v) => v !== '');
  let longest = { length: 0, row: null };
  values.forEach((v, i) => {
    const length = [...v].length;
    if (v !== '' && length > longest.length) longest = { length, row: i + 1 };
  });
  return { missing: values.length - filled.length, distinct: new Set(filled).size, longest };
}

// ---------------------------------------------------------------------------
// Page

test('page: the heading, the tab title and the sections, in order', async () => {
  const { main, doc } = await open();
  assert.equal(main.querySelector('h2').textContent, 'Data and sources');
  assert.equal(doc.title, 'Data and sources - Third archive');
  assert.deepEqual(headings(main), ['Citation', 'The data', 'Column dictionary', 'Exact duplicate rows', 'Rows with no title']);
  assert.equal(byTag(main, 'h2').length, 1);
  for (const s of byClass(main, 'data-section')) {
    const h3 = s.querySelector('h3');
    assert.equal(s.getAttribute('aria-labelledby'), h3.id, 'each section is named by its own heading');
  }
});

test('page: the first h2 takes focus when the visitor opens it from the list', async () => {
  const { main, win, doc } = await boot();
  win.location.hash = '#/data';
  assert.equal(doc.activeElement, main.querySelector('h2'));
});

test('page: it is built only from meta.json, so a second visit shows the same page', async () => {
  const { main, win } = await open();
  const first = main.textContent;
  win.location.hash = '#/';
  win.location.hash = '#/data';
  assert.equal(main.textContent, first);
});

// ---------------------------------------------------------------------------
// Citation, row count, original file

test('citation: shown as written in the config', async () => {
  const { main } = await open();
  assert.equal(byClass(main, 'data-citation')[0].textContent, CITATION);
});

test('citation: markup, Chinese, quotes and a line break are text and are not changed', async () => {
  const citation = '<b>Source</b> & 《書名》 "quoted"\nsecond line';
  const { main } = await open({ tweak: (meta) => { meta.config.source.citation = citation; } });
  assert.equal(byClass(main, 'data-citation')[0].textContent, citation);
  assert.equal(main.findAll((el) => el.tagName === 'B').length, 0);
});

test('row count: the number of records from the build report', async () => {
  const { main } = await open();
  const facts = byClass(main, 'data-fact').map((f) => [f.querySelector('dt').textContent, f.querySelector('dd').textContent]);
  assert.deepEqual(facts[0], ['Records', '30']);
});

test('row count: a large count has thousands separators, whatever the browser language', async () => {
  const { main } = await open({ tweak: (meta) => { meta.report.rows = 10021; } });
  assert.equal(byClass(main, 'data-fact')[0].querySelector('dd').textContent, '10,021');
});

test('original file: the link goes to the CSV that the build copied, and downloads it', async () => {
  const { main, footer } = await open();
  const link = byClass(main, 'data-fact')[1].querySelector('a');
  assert.equal(link.textContent, 'Download the original CSV');
  assert.equal(link.getAttribute('href'), 'data/third-archive.csv');
  assert.ok(link.hasAttribute('download'));
  const footerLink = footer.querySelectorAll('a').find((a) => a.textContent === 'Download the original CSV');
  assert.equal(link.getAttribute('href'), footerLink.getAttribute('href'), 'the page and the footer link to the same file');
});

// ---------------------------------------------------------------------------
// Column dictionary

test('dictionary: one row for each column in config order, with the original header beside the English label', async () => {
  const { main } = await open();
  const headers = byTag(byClass(main, 'dictionary-table')[0], 'th').filter((th) => th.getAttribute('scope') === 'col').map((th) => th.textContent);
  assert.deepEqual(headers, ['Label', 'Original header', 'Type', 'Records with no value', 'Different values', 'Longest value', 'Notes']);
  const rows = dictionaryRows(main);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((tr) => cellsOf(tr)[0].textContent), ['Title', 'City', 'Year', 'Note', 'Code']);
  assert.deepEqual(rows.map((tr) => cellsOf(tr)[1].textContent), ['標題', 'city', 'year', 'note', 'code']);
  assert.deepEqual(rows.map((tr) => cellsOf(tr)[2].textContent), ['text', 'category', 'number', 'text', 'text']);
});

test('dictionary: the label is the row header, and every cell has a data-label for the stacked cards', async () => {
  const { main } = await open();
  const table = byClass(main, 'dictionary-table')[0];
  assert.equal(table.getAttribute('aria-labelledby'), 'data-columns-heading');
  assert.equal(byId(main, 'data-columns-heading').textContent, 'Column dictionary');
  for (const tr of dictionaryRows(main)) {
    const cells = cellsOf(tr);
    assert.equal(cells[0].tagName, 'TH');
    assert.equal(cells[0].getAttribute('scope'), 'row');
    cells.forEach((cell) => assert.ok(cell.getAttribute('data-label'), 'data-label'));
    assert.deepEqual(cells.map((c) => c.getAttribute('data-label')), [
      'Label', 'Original header', 'Type', 'Records with no value', 'Different values', 'Longest value', 'Notes',
    ]);
  }
});

test('dictionary: missing, distinct and longest agree with a second reading of the CSV, column by column', async () => {
  const { independentRows } = thirdArchive();
  const { main } = await open();
  const rows = dictionaryRows(main);
  COLUMN_KEYS.forEach((key, index) => {
    const expected = expectedColumn(independentRows, index);
    const cells = cellsOf(rows[index]);
    assert.equal(cells[3].textContent, missingText(expected.missing, 30), `${key} missing`);
    assert.equal(cells[4].textContent, String(expected.distinct), `${key} distinct`);
    const stored = independentRows[expected.longest.row - 1];
    const prefix = `${expected.longest.length === 1 ? '1 character' : `${expected.longest.length} characters`} in data row ${expected.longest.row} (Title: `;
    assert.equal(cells[5].textContent, `${prefix}${stored[0] === '' ? 'not listed' : stored[0]})`, `${key} longest`);
  });
});

test('dictionary: the longest value is a row number and the title of that row, and the 600-character note is found', async () => {
  const { main } = await open();
  const note = cellsOf(dictionaryRows(main)[3])[5];
  assert.equal(note.textContent, '600 characters in data row 15 (Title: Long note row)');
});

test('dictionary: the title of the longest row keeps its language, and an English one has none', async () => {
  const { main } = await open();
  const city = cellsOf(dictionaryRows(main)[1])[5];
  const span = city.querySelector('span');
  assert.equal(span.textContent, '山海經');
  assert.equal(span.getAttribute('lang'), 'zh-Hant');
  const note = cellsOf(dictionaryRows(main)[3])[5].querySelector('span');
  assert.equal(note.getAttribute('lang'), 'zh-Hant', 'the title column is zh-Hant, so every title carries it');
  const english = await open({
    tweak: (meta) => { delete meta.config.columns[0].lang; },
  });
  assert.equal(cellsOf(dictionaryRows(english.main)[3])[5].querySelector('span').hasAttribute('lang'), false);
});

test('dictionary: markup in the title of the longest row is text', async () => {
  const { main } = await open();
  const title = cellsOf(dictionaryRows(main)[0])[5];
  assert.equal(title.textContent, '23 characters in data row 3 (Title: Item <b>bold</b> & more)');
  assert.equal(main.findAll((el) => el.tagName === 'B').length, 0);
});

test('dictionary: the original header has the column language, and a column in English has none', async () => {
  const { main } = await open();
  const rows = dictionaryRows(main);
  assert.equal(cellsOf(rows[0])[1].getAttribute('lang'), 'zh-Hant');
  assert.equal(cellsOf(rows[1])[1].hasAttribute('lang'), false);
});

test('dictionary: a column with no values says so, and a longest row with no title says "not listed"', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.report.columns.code = { missing: 30, distinct: 0, maxLength: { length: 0, row: null, title: null } };
      meta.report.columns.note.maxLength = { length: 600, row: 20, title: '' };
    },
  });
  const rows = dictionaryRows(main);
  assert.equal(cellsOf(rows[4])[5].textContent, 'No values');
  assert.equal(cellsOf(rows[4])[3].textContent, '30 of 30 (100%)');
  const note = cellsOf(rows[3])[5];
  assert.equal(note.textContent, '600 characters in data row 20 (Title: not listed)');
  assert.ok(hasClass(note.querySelector('span'), 'not-listed'));
  assert.equal(note.querySelector('span').hasAttribute('lang'), false);
});

test('missing: the count, the total and the share, and a small share is never shown as none', () => {
  assert.equal(missingText(0, 569), '0');
  assert.equal(missingText(273, 569), '273 of 569 (48%)');
  assert.equal(missingText(1, 2), '1 of 2 (50%)');
  assert.equal(missingText(1, 10021), '1 of 10,021 (<1%)');
  assert.equal(missingText(10020, 10021), '10,020 of 10,021 (>99%)');
  assert.equal(missingText(569, 569), '569 of 569 (100%)');
  assert.equal(missingText(5, 100), '5 of 100 (5%)');
  assert.equal(missingText(1, 100), '1 of 100 (1%)');
  assert.equal(missingText(99, 100), '99 of 100 (99%)');
});

test('missing: the dictionary shows the count with the total', async () => {
  const { main } = await open();
  const year = cellsOf(dictionaryRows(main)[2]);
  assert.equal(year[3].textContent, '4 of 30 (13%)');
  assert.equal(cellsOf(dictionaryRows(main)[4])[3].textContent, '0');
});

// ---------------------------------------------------------------------------
// Quality notes

test('notes: a note from the config sits in the row of the column it is about, and nowhere else', async () => {
  const { main } = await open();
  const rows = dictionaryRows(main);
  const notes = rows.map((tr) => cellsOf(tr)[6].textContent);
  assert.deepEqual(notes, ['', '', NOTE, '', '']);
  assert.ok(hasClass(cellsOf(rows[2])[6].querySelector('p'), 'data-note'));
  assert.equal(main.textContent.split(NOTE).length - 1, 1);
});

test('notes: several notes about one column are all shown, in config order, and are text', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.config.qualityNotes.push({ about: 'year', text: 'A second note with <i>markup</i> & 《書》.' });
      meta.config.qualityNotes.push({ about: 'city', text: 'About the city.' });
    },
  });
  const rows = dictionaryRows(main);
  const year = byTag(cellsOf(rows[2])[6], 'p').map((p) => p.textContent);
  assert.deepEqual(year, [NOTE, 'A second note with <i>markup</i> & 《書》.']);
  assert.equal(cellsOf(rows[1])[6].textContent, 'About the city.');
  assert.equal(main.findAll((el) => el.tagName === 'I').length, 0);
});

test('notes: an archive with no notes has no Notes column', async () => {
  const { main } = await open({ tweak: (meta) => { meta.config.qualityNotes = []; } });
  const headers = byTag(byClass(main, 'dictionary-table')[0], 'th').filter((th) => th.getAttribute('scope') === 'col').map((th) => th.textContent);
  assert.deepEqual(headers, ['Label', 'Original header', 'Type', 'Records with no value', 'Different values', 'Longest value']);
  for (const tr of dictionaryRows(main)) assert.equal(cellsOf(tr).length, 6);
  const none = await open({ tweak: (meta) => { delete meta.config.qualityNotes; } });
  assert.equal(dictionaryRows(none.main).length, 5);
});

test('notes: the numbers come from the report and the text from the config, so changing one does not change the other', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.report.columns.year.missing = 7;
      meta.config.qualityNotes[0].text = 'Edited note.';
    },
  });
  const year = cellsOf(dictionaryRows(main)[2]);
  assert.equal(year[3].textContent, '7 of 30 (23%)');
  assert.equal(year[6].textContent, 'Edited note.');
});

// ---------------------------------------------------------------------------
// Duplicate rows

test('rowList: one row, two rows and many rows', () => {
  assert.equal(rowList([182]), 'row 182');
  assert.equal(rowList([182, 183]), 'rows 182 and 183');
  assert.equal(rowList([1, 2, 3, 1872]), 'rows 1, 2, 3 and 1872');
});

test('duplicates: the fixture pair is reported with its data row numbers and its title, and both rows are kept', async () => {
  const { main } = await open();
  assert.match(sectionText(main, 'Exact duplicate rows'), /^Exact duplicate rows1 set of identical rows\. Every row is kept and shown in the archive\./);
  const items = listItems(main, 'Exact duplicate rows');
  assert.deepEqual(items.map((li) => li.textContent), ['Data rows 10 and 11: identical (Title: 桃花扇)']);
  assert.equal(items[0].querySelector('span').getAttribute('lang'), 'zh-Hant');
});

test('duplicates: several sets, a set of three, and a set with no title', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.report.duplicates = [
        { rows: [10, 11], title: 'A' },
        { rows: [3, 4, 5], title: '' },
        { rows: [1872, 1873], title: 'B <b>' },
      ];
    },
  });
  assert.match(sectionText(main, 'Exact duplicate rows'), /3 sets of identical rows\./);
  assert.deepEqual(listItems(main, 'Exact duplicate rows').map((li) => li.textContent), [
    'Data rows 10 and 11: identical (Title: A)',
    'Data rows 3, 4 and 5: identical (Title: not listed)',
    'Data rows 1872 and 1873: identical (Title: B <b>)',
  ]);
  assert.equal(main.findAll((el) => el.tagName === 'B').length, 0);
});

test('duplicates: none is stated, and there is no empty list', async () => {
  const { main } = await open({ tweak: (meta) => { meta.report.duplicates = []; } });
  assert.equal(sectionText(main, 'Exact duplicate rows'), 'Exact duplicate rowsNo exact duplicate rows.');
  assert.equal(byTag(section(main, 'Exact duplicate rows'), 'ul').length, 0);
});

// ---------------------------------------------------------------------------
// Rows with no title

test('no title: the fixture row is reported with what else the row says', async () => {
  const { independentRows } = thirdArchive();
  const { main } = await open();
  const row = independentRows[19];
  assert.equal(row[0], '', 'data row 20 has no title');
  const city = row[1] === '' ? [] : [`City: ${row[1]}`];
  const year = row[2] === '' ? [] : [`Year: ${row[2]}`];
  const detail = [...city, ...year].join('; ');
  const expected = detail === '' ? 'Data row 20' : `Data row 20 (${detail})`;
  assert.deepEqual(listItems(main, 'Rows with no title').map((li) => li.textContent), [expected]);
  assert.match(sectionText(main, 'Rows with no title'), /1 row has no value in "Title", the column that names each record\. They are kept and shown in the archive\./);
});

test('no title: only the subtitle columns are added, missing ones are skipped, and a row with none has no brackets', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.report.emptyTitleRows = [{ row: 2 }, { row: 14 }, { row: 20 }];
    },
  });
  const { independentRows } = thirdArchive();
  const items = listItems(main, 'Rows with no title').map((li) => li.textContent);
  assert.equal(items.length, 3);
  assert.match(sectionText(main, 'Rows with no title'), /3 rows have no value in "Title"/);
  // Rows 2 and 14 each lack at least one of City and Year, and row 14 lacks both (see the fixture).
  assert.equal(independentRows[1][2], '', 'data row 2 has no year');
  assert.equal(independentRows[13][1] + independentRows[13][2], '', 'data row 14 has no city and no year');
  for (const [i, n] of [[0, 2], [1, 14], [2, 20]]) {
    const row = independentRows[n - 1];
    const parts = [];
    if (row[1] !== '') parts.push(`City: ${row[1]}`);
    if (row[2] !== '') parts.push(`Year: ${row[2]}`);
    const expected = parts.length === 0 ? `Data row ${n}` : `Data row ${n} (${parts.join('; ')})`;
    assert.equal(items[i], expected, `data row ${n}`);
  }
  assert.equal(items[1], 'Data row 14', 'a row with no subtitle value has no brackets');
  const bare = await open({
    tweak: (meta) => {
      meta.config.columns.forEach((c) => { if (c.role === 'subtitle') c.role = 'detail-only'; });
    },
  });
  assert.deepEqual(listItems(bare.main, 'Rows with no title').map((li) => li.textContent), ['Data row 20']);
});

test('no title: none is stated', async () => {
  const { main } = await open({ tweak: (meta) => { meta.report.emptyTitleRows = []; } });
  assert.equal(
    sectionText(main, 'Rows with no title'),
    'Rows with no titleEvery row has a value in "Title", the column that names each record.',
  );
});

test('no title: the sentence names the title column by its English label', async () => {
  const { main } = await open({ tweak: (meta) => { meta.config.columns[0].label = 'Station'; } });
  assert.match(sectionText(main, 'Rows with no title'), /no value in "Station"/);
  assert.match(sectionText(main, 'Exact duplicate rows'), /\(Station: 桃花扇\)/);
});

// ---------------------------------------------------------------------------
// Non-ASCII characters

test('non-ASCII: no section for an archive with no ASCII-only column', async () => {
  const { main } = await open();
  assert.equal(section(main, 'Non-ASCII characters'), undefined);
});

test('non-ASCII: the count and the row numbers for each ASCII-only column', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.config.columns[3].expectAscii = true;
      meta.report.nonAscii = { note: { count: 3, rows: [4, 9, 1872] } };
    },
  });
  assert.match(sectionText(main, 'Non-ASCII characters'), /expected to hold only ASCII characters/);
  assert.deepEqual(listItems(main, 'Non-ASCII characters').map((li) => li.textContent), [
    'Note: 3 rows have non-ASCII characters: data rows 4, 9 and 1872.',
  ]);
});

test('non-ASCII: one row, none, and a column the config no longer has', async () => {
  const { main } = await open({
    tweak: (meta) => {
      meta.report.nonAscii = { note: { count: 1, rows: [7] }, code: { count: 0, rows: [] }, gone: { count: 2, rows: [1, 2] } };
    },
  });
  assert.deepEqual(listItems(main, 'Non-ASCII characters').map((li) => li.textContent), [
    'Note: 1 row has non-ASCII characters: data row 7.',
    'Code: No rows have non-ASCII characters.',
    'gone: 2 rows have non-ASCII characters: data rows 1 and 2.',
  ]);
});

// ---------------------------------------------------------------------------
// Empty archive and damaged reports

test('empty archive: every count is zero and nothing is invented', async () => {
  const { main } = await open({
    tweak: (meta, records) => {
      records.rows = [];
      meta.config.source.expectRows = 0;
      meta.report.rows = 0;
      for (const key of COLUMN_KEYS) meta.report.columns[key] = { missing: 0, distinct: 0, maxLength: { length: 0, row: null, title: null } };
      meta.report.duplicates = [];
      meta.report.emptyTitleRows = [];
    },
  });
  assert.equal(byClass(main, 'data-fact')[0].querySelector('dd').textContent, '0');
  for (const tr of dictionaryRows(main)) {
    const cells = cellsOf(tr);
    assert.equal(cells[3].textContent, '0');
    assert.equal(cells[4].textContent, '0');
    assert.equal(cells[5].textContent, 'No values');
  }
});

test('a report that is missing or damaged shows the error page with the file name, and the next page still works', async () => {
  const cases = [
    ['has no report', (meta) => { delete meta.report; }, /meta\.json: has no build report/],
    ['has no columns', (meta) => { delete meta.report.columns; }, /meta\.json: the build report has no "columns"/],
    ['lacks a column', (meta) => { delete meta.report.columns.year; }, /meta\.json: the build report has no usable entry for column "year"/],
    ['has no duplicates', (meta) => { delete meta.report.duplicates; }, /meta\.json: the build report has no "duplicates" list/],
    ['has no empty-title list', (meta) => { delete meta.report.emptyTitleRows; }, /meta\.json: the build report has no "emptyTitleRows" list/],
    ['has a bad nonAscii', (meta) => { meta.report.nonAscii = []; }, /meta\.json: the build report "nonAscii" must be an object/],
  ];
  for (const [name, tweak, pattern] of cases) {
    const { main, win, doc } = await open({ tweak });
    const alert = byRole(main, 'alert')[0];
    assert.ok(alert, name);
    assert.equal(alert.querySelector('h2').textContent, 'This page could not be shown', name);
    assert.match(alert.textContent, pattern, name);
    win.location.hash = '#/';
    assert.equal(main.querySelector('h2').textContent, 'Records', `${name}: the list still opens`);
    assert.equal(doc.title, 'Third archive');
  }
});

// ---------------------------------------------------------------------------
// Safety and style

test('data: the page never changes the store, and uses no markup from data', async () => {
  const { app, main } = await open({
    tweak: (meta) => { meta.config.source.citation = '<script>x</script> & more'; },
  });
  assert.equal(byTag(main, 'script').length, 0);
  assert.equal(byClass(main, 'data-citation')[0].textContent, '<script>x</script> & more');
  const { records } = thirdArchive();
  assert.deepEqual(app.store.rows, records.rows, 'every stored cell is as built');
});

test('data: the view file uses no innerHTML and no inline style', () => {
  const source = readFileSync(fileURLToPath(new URL('../runtime/views/data.mjs', import.meta.url)), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(source));
  assert.ok(!/\bstyle\b/.test(source.replace(/\/\/.*$/gm, '')));
});

test('css: long text in the Data page wraps instead of widening the page', () => {
  const css = readFileSync(fileURLToPath(new URL('../runtime/archive.css', import.meta.url)), 'utf8');
  const rule = css.match(/([^{}]*)\{[^}]*overflow-wrap:\s*anywhere[^}]*\}/)[1];
  assert.match(rule, /\.data-view/);
});
