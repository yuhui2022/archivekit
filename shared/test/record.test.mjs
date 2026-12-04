import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { boot, byClass, byId, byTag, hasClass } from './helpers/boot.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';

const CITATION = 'Source: ArchiveKit test fixture. Not real data.';

// ---------------------------------------------------------------------------
// Helpers

const fields = (main) => byClass(main, 'record-field').map((div) => ({
  label: div.querySelector('dt').textContent,
  value: div.querySelector('dd').textContent,
  dd: div.querySelector('dd'),
  dt: div.querySelector('dt'),
}));
const field = (main, label) => fields(main).find((f) => f.label === label);
const heading = (main) => main.querySelector('h2');
const backLink = (main) => byClass(main, 'back-link')[0];
const open = async (n, options = {}) => boot({ hash: `#/r/${n}`, ...options });

// ---------------------------------------------------------------------------
// What a record shows

test('record: the heading is the title, and every column follows with its English label, in config order', async () => {
  const { main } = await open(1);
  assert.equal(heading(main).textContent, '山海經');
  assert.deepEqual(fields(main).map((f) => f.label), ['Title', 'City', 'Year', 'Note', 'Code']);
  assert.deepEqual(fields(main).map((f) => f.value), ['山海經', 'Bei, Jing', '1500', 'plain', '0001']);
});

test('record: it says which data row it is', async () => {
  const { main } = await open(7);
  assert.equal(byClass(main, 'record-position')[0].textContent, 'Data row 7 of 30');
});

test('record: the fields are a description list, one term and one value for each column', async () => {
  const { main } = await open(1);
  const list = main.querySelector('dl');
  assert.equal(list.getAttribute('class'), 'record-fields');
  const groups = byClass(list, 'record-field');
  assert.equal(groups.length, 5);
  for (const group of groups) {
    assert.deepEqual(group.childNodes.map((n) => n.tagName), ['DT', 'DD']);
  }
});

test('record: columns that the table does not show are on the record, and a leading zero is kept', async () => {
  const { main } = await open(10);
  assert.equal(field(main, 'Code').value, '0010');
  assert.equal(field(main, 'Year').value, '0042');
  assert.equal(field(main, 'Note').value, 'leading zero in a number column');
});

test('record: every cell of every record is shown exactly as stored, checked against a second reading of the CSV', async () => {
  const { independentRows } = thirdArchive();
  const { main, win } = await boot();
  for (let n = 1; n <= 30; n++) {
    win.location.hash = `#/r/${n}`;
    const shown = fields(main);
    assert.equal(shown.length, 5);
    shown.forEach((f, c) => {
      const stored = independentRows[n - 1][c];
      if (stored === '') {
        assert.equal(f.value, 'not listed', `record ${n}, ${f.label}`);
      } else if (f.label === 'City' && stored === 'Suzhou') {
        assert.equal(f.value, 'Suzhou (Jiangsu province)'); // the gloss, after the value
      } else {
        assert.equal(f.value, stored, `record ${n}, ${f.label}`);
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Missing values, line breaks, long values, markup

test('missing: an empty cell is the text "not listed", never blank and never 0', async () => {
  const { main } = await open(2); // no year
  const year = field(main, 'Year');
  assert.equal(year.value, 'not listed');
  assert.ok(hasClass(year.dd.querySelector('span'), 'not-listed'));
  assert.notEqual(year.value, '');
  assert.notEqual(year.value, '0');
  const two = await open(14); // no city and no year
  assert.equal(field(two.main, 'City').value, 'not listed');
  assert.equal(field(two.main, 'Year').value, 'not listed');
  assert.equal(field(two.main, 'Note').value, 'city and year not listed', 'a note that says "not listed" is a real value and is shown as stored');
  const noNote = await open(30); // no note
  assert.equal(field(noNote.main, 'Note').value, 'not listed');
});

test('missing: a missing title gives the heading "Record N" and "not listed" in the Title field', async () => {
  const { main, doc } = await open(20);
  assert.equal(heading(main).textContent, 'Record 20');
  assert.equal(field(main, 'Title').value, 'not listed');
  assert.equal(doc.title, 'Record 20 - Third archive');
  assert.equal(heading(main).hasAttribute('lang'), false, 'the placeholder heading is English');
});

test('line breaks: a line break in a value is kept in the text and the value is shown with pre-line', async () => {
  const lf = await open(2);
  const note = field(lf.main, 'Note');
  assert.equal(note.value, 'line one\nline two');
  assert.ok(hasClass(note.dd, 'multiline'));
  const crlf = await open(29);
  assert.equal(field(crlf.main, 'Note').value, 'song ci\r\nwith CRLF');
});

test('long values: a 600-character value is shown in full', async () => {
  const { main } = await open(15);
  const note = field(main, 'Note').value;
  assert.equal(note.length, 600);
  assert.equal(note, 'abcdefghij'.repeat(60));
  assert.ok(hasClass(field(main, 'Note').dd, 'record-value'));
});

test('markup: text with tags and ampersands is only ever text', async () => {
  const { main, doc } = await open(3);
  assert.equal(heading(main).textContent, 'Item <b>bold</b> & more');
  assert.equal(field(main, 'Title').value, 'Item <b>bold</b> & more');
  assert.equal(main.findAll((el) => el.tagName === 'B').length, 0);
  assert.equal(doc.title, 'Item <b>bold</b> & more - Third archive');
  const quote = await open(5);
  assert.equal(field(quote.main, 'City').value, 'Say "hi"');
});

test('duplicates: both rows of an exact duplicate pair have a record of their own', async () => {
  const { main, win } = await open(10);
  const first = fields(main).map((f) => f.value);
  win.location.hash = '#/r/11';
  assert.equal(byClass(main, 'record-position')[0].textContent, 'Data row 11 of 30');
  assert.deepEqual(fields(main).map((f) => f.value), first);
});

// ---------------------------------------------------------------------------
// Language and glosses

test('lang: Chinese text carries its language, English text does not', async () => {
  const { main } = await open(1);
  assert.equal(heading(main).getAttribute('lang'), 'zh-Hant');
  assert.equal(field(main, 'Title').dd.getAttribute('lang'), 'zh-Hant');
  for (const label of ['City', 'Year', 'Note', 'Code']) assert.equal(field(main, label).dd.hasAttribute('lang'), false, label);
});

test('lang: a missing value has no language, because "not listed" is English', async () => {
  const { main } = await open(20);
  assert.equal(field(main, 'Title').dd.hasAttribute('lang'), false);
});

test('gloss: a gloss from the config follows the value in its own element, and the value stays as stored', async () => {
  const { main } = await open(4); // city Suzhou
  const dd = field(main, 'City').dd;
  assert.equal(dd.childNodes[0].data, 'Suzhou');
  assert.equal(byClass(dd, 'gloss')[0].textContent, '(Jiangsu province)');
  assert.equal(dd.textContent, 'Suzhou (Jiangsu province)');
  const none = await open(1);
  assert.equal(byClass(field(none.main, 'City').dd, 'gloss').length, 0);
});

test('gloss: no gloss is shown for an empty value', async () => {
  const { main } = await boot({
    hash: '#/r/1',
    tweak: (meta, records) => { meta.config.columns.find((c) => c.key === 'city').glosses[''] = 'nothing'; records.rows[0][1] = ''; },
  });
  assert.equal(field(main, 'City').value, 'not listed');
});

// ---------------------------------------------------------------------------
// Citation

test('citation: the record shows the citation from the config as written, and so does the footer', async () => {
  const { main, footer } = await open(1);
  const section = byClass(main, 'record-citation')[0];
  assert.equal(section.getAttribute('aria-labelledby'), 'record-citation-heading');
  assert.equal(byId(section, 'record-citation-heading').textContent, 'Citation');
  assert.equal(section.querySelector('p').textContent, CITATION);
  assert.equal(footer.querySelector('p').textContent, CITATION);
});

test('citation: markup characters, Chinese and line breaks in the citation are shown as written', async () => {
  const citation = '<b>Source</b> & 《書名》 "quoted"\nsecond line';
  const { main } = await boot({ hash: '#/r/1', tweak: (meta) => { meta.config.source.citation = citation; } });
  assert.equal(byClass(main, 'record-citation')[0].querySelector('p').textContent, citation);
  assert.equal(main.findAll((el) => el.tagName === 'B').length, 0);
});

// ---------------------------------------------------------------------------
// Back to results

test('back: the link goes to the list address, and a plain record address goes to "#/"', async () => {
  const { main } = await open(5);
  assert.equal(backLink(main).textContent, 'Back to results');
  assert.equal(backLink(main).getAttribute('href'), '#/');
});

test('back: the link keeps the search, filters, sort and page of the record address', async () => {
  const { main } = await boot({ hash: '#/r/5?p=2&sort=year:desc&r.year=1000..&f.city=Suzhou&f.city=&q=a+b' });
  assert.equal(backLink(main).getAttribute('href'), '#/?q=a+b&f.city=&f.city=Suzhou&r.year=1000..&sort=year:desc&p=2');
});

test('back: unknown parameters in the record address are dropped from the link', async () => {
  const { main } = await boot({ hash: '#/r/5?q=a&utm=1&f.nothing=x&sort=note:asc&p=0' });
  assert.equal(backLink(main).getAttribute('href'), '#/?q=a');
});

test('back: following the link shows the list with the same search, filters and page, and focuses the row left', async () => {
  const { main, win, doc } = await boot({
    hash: '#/r/15?q=a&p=2',
    tweak: (meta) => { meta.config.ui.pageSize = 10; },
  });
  const href = backLink(main).getAttribute('href');
  assert.equal(href, '#/?q=a&p=2');
  win.location.hash = href;
  assert.equal(main.querySelector('h2').textContent, 'Records');
  const search = byId(main, 'search-input');
  assert.equal(search.value, 'a');
  const pager = byClass(main, 'pager-position')[0].textContent;
  assert.match(pager, /^Page 2 of /);
  const focused = doc.activeElement;
  assert.equal(focused.tagName, 'A');
  assert.ok(focused.getAttribute('href').startsWith('#/r/15?'), focused.getAttribute('href'));
});

test('back: opening a record from the list and coming back uses the same address', async () => {
  const { main, win } = await boot({ hash: '#/?q=alpha&sort=year:desc' });
  const link = byTag(main.querySelector('tbody'), 'a')[0];
  win.location.hash = link.getAttribute('href');
  assert.equal(backLink(main).getAttribute('href'), '#/?q=alpha&sort=year:desc');
});

// ---------------------------------------------------------------------------
// Title and focus

test('title: the tab shows the title column of the record, then the archive title', async () => {
  const { doc, win } = await open(1);
  assert.equal(doc.title, '山海經 - Third archive');
  win.location.hash = '#/r/2';
  assert.equal(doc.title, '西遊記 - Third archive');
  win.location.hash = '#/';
  assert.equal(doc.title, 'Third archive');
});

test('focus: opening a record from the list moves focus to its heading', async () => {
  const { main, win, doc } = await boot();
  win.location.hash = '#/r/3';
  assert.equal(doc.activeElement, heading(main));
  assert.equal(doc.activeElement.getAttribute('tabindex'), '-1');
  win.location.hash = '#/r/4';
  assert.equal(doc.activeElement, heading(main));
  assert.equal(heading(main).textContent, '紅樓夢');
});

test('focus: opening a record address directly does not take focus', async () => {
  const { doc } = await open(3);
  assert.equal(doc.activeElement, null);
});

// ---------------------------------------------------------------------------
// Not found

test('not found: a number past the last record says so, with the range and a way back', async () => {
  const { main, doc } = await open(31);
  assert.equal(heading(main).textContent, 'Record not found');
  assert.match(main.textContent, /This archive has no record number 31\. Record numbers run from 1 to 30\./);
  assert.equal(backLink(main).getAttribute('href'), '#/');
  assert.equal(doc.title, 'Record not found - Third archive');
  assert.equal(fields(main).length, 0);
  assert.equal(byClass(main, 'record-citation').length, 0);
});

test('not found: record 30 is the last one and record 31 is not', async () => {
  assert.equal(heading((await open(30)).main).textContent, '急就章');
  assert.equal(heading((await open(31)).main).textContent, 'Record not found');
});

test('not found: no number, zero, a negative number and text all say so', async () => {
  for (const hash of ['#/r', '#/r/abc', '#/r/0', '#/r/-3', '#/r/007', '#/r/1.5', '#/r/1/2']) {
    const { main } = await boot({ hash });
    assert.equal(heading(main).textContent, 'Record not found', hash);
    assert.match(main.textContent, /This address has no record number\. Record numbers run from 1 to 30\./, hash);
  }
});

test('not found: a huge number is not found', async () => {
  const { main } = await open('99999999999999999999');
  assert.equal(heading(main).textContent, 'Record not found');
  assert.match(main.textContent, /This address has no record number\./);
});

test('not found: the link back keeps the search and filters of the address', async () => {
  const { main } = await boot({ hash: '#/r/999?q=a&f.city=Suzhou' });
  assert.equal(backLink(main).getAttribute('href'), '#/?q=a&f.city=Suzhou');
});

test('not found: an archive with no rows says so', async () => {
  const { main } = await boot({
    hash: '#/r/1',
    tweak: (meta, records) => { records.rows = []; meta.config.source.expectRows = 0; },
  });
  assert.equal(heading(main).textContent, 'Record not found');
  assert.match(main.textContent, /This archive has no records\./);
});

test('not found: focus goes to the heading when the visitor arrives from the list', async () => {
  const { main, win, doc } = await boot();
  win.location.hash = '#/r/500';
  assert.equal(doc.activeElement, heading(main));
});

// ---------------------------------------------------------------------------
// Structure and the stylesheet

test('structure: one article, one h2, one h3, and the page order is back link, heading, position, fields, citation', async () => {
  const { main } = await open(1);
  const article = main.querySelector('article');
  assert.equal(article.getAttribute('class'), 'record-view');
  assert.equal(byTag(main, 'h2').length, 1);
  assert.equal(byTag(main, 'h3').length, 1);
  assert.deepEqual(article.childNodes.map((n) => n.tagName), ['P', 'H2', 'P', 'DL', 'SECTION']);
});

test('stylesheet: record values and the record heading wrap long text', () => {
  const css = readFileSync(fileURLToPath(new URL('../runtime/archive.css', import.meta.url)), 'utf8');
  const rule = /(?:^|\})\s*([^{}]*)\{([^{}]*overflow-wrap:\s*anywhere[^{}]*)\}/m.exec(css);
  assert.ok(rule);
  assert.match(rule[1], /\.record-value/);
  assert.match(rule[1], /\.record-view h2/);
});
