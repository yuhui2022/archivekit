import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { start } from '../runtime/app.mjs';
import { SEARCH_HELP, DEBOUNCE_MS } from '../runtime/views/list.mjs';
import { makeDocument, makeWindow } from './helpers/dom-stub.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';
import { boot, byClass, byId, byRole, hasClass, jsonFetch } from './helpers/boot.mjs';

// ---------------------------------------------------------------------------
// Helpers

const fieldset = (root, key) => root.findAll((el) => el.tagName === 'FIELDSET' && el.getAttribute('data-key') === key)[0] ?? null;
const bodyRows = (main) => main.querySelector('tbody').querySelectorAll('tr');
const cellsOf = (row) => row.querySelectorAll('td');
const recordsShown = (main) => bodyRows(main).map((row) => Number(/#\/r\/(\d+)/.exec(row.querySelector('a').getAttribute('href'))[1]));
const statusText = (main) => byRole(main, 'status')[0].textContent;
const items = (set) => byClass(set, 'facet-item').map((li) => ({
  value: byClass(li, 'facet-value')[0].textContent,
  count: byClass(li, 'facet-count')[0].textContent,
  checked: li.querySelector('input').checked,
  empty: hasClass(li, 'is-empty'),
  li,
  input: li.querySelector('input'),
}));
const itemFor = (set, value) => items(set).find((i) => i.value === value);
const searchBox = (main) => byId(main, 'search-input');

/** A fixture archive with a page size of 10, so its 30 rows make 3 pages. */
const tenPerPage = (meta) => { meta.config.ui.pageSize = 10; };

/** A click on a link, as the browser does it: the click event, then the address change. */
function follow(win, link, extra = {}) {
  link.dispatch('click', { button: 0, ...extra });
  win.location.hash = link.getAttribute('href');
}

/** An archive with 120 facet values: "k000" is the most frequent, the rest follow in code-unit order. */
function manyValues() {
  const rows = [];
  for (let k = 0; k < 120; k++) rows.push([`name ${k}`, `k${String(k).padStart(3, '0')}`]);
  rows.push(['extra 1', 'k000'], ['extra 2', 'k000']);
  const columns = [
    { header: 'name', key: 'name', label: 'Name', type: 'text', search: true, filter: null, sort: true, role: 'title' },
    { header: 'kind', key: 'kind', label: 'Kind', type: 'category', search: true, filter: 'facet', sort: true, role: 'subtitle' },
  ];
  return {
    records: { v: 1, headers: ['name', 'kind'], rows },
    meta: {
      config: { id: 'many', title: 'Many', description: 'd', source: { csv: 'data.csv', citation: 'Cite' }, ui: {}, defaultSort: null, columns, qualityNotes: [] },
      report: {},
    },
  };
}

/** An archive with 32 facet columns, for the limit of 31 active filters. */
function wideArchive() {
  const columns = [{ header: 'name', key: 'name', label: 'Name', type: 'text', search: true, filter: null, sort: true, role: 'title' }];
  for (let i = 0; i < 32; i++) {
    columns.push({ header: `c${i}`, key: `c${i}`, label: `Column ${i}`, type: 'category', search: false, filter: 'facet', sort: false, role: 'detail-only' });
  }
  const rows = [0, 1].map((r) => [`row ${r}`, ...Array.from({ length: 32 }, () => 'a')]);
  return {
    records: { v: 1, headers: columns.map((c) => c.header), rows },
    meta: {
      config: { id: 'wide', title: 'Wide', description: 'd', source: { csv: 'data.csv', citation: 'Cite' }, ui: {}, defaultSort: null, columns, qualityNotes: [] },
      report: {},
    },
  };
}

// ---------------------------------------------------------------------------
// The page

test('page: the search region, the filters and the results are all there', async () => {
  const { main } = await boot();
  assert.equal(main.querySelector('h2').textContent, 'Records');
  const search = byRole(main, 'search')[0];
  assert.ok(search);
  assert.ok(search.findAll((el) => el.tagName === 'LABEL' && el.getAttribute('for') === 'search-input').length === 1);
  assert.equal(searchBox(main).getAttribute('type'), 'search');
  assert.equal(searchBox(main).getAttribute('placeholder'), 'Search title, city or note');
  const details = main.querySelector('details');
  assert.equal(details.querySelector('summary').textContent, 'Filters');
  assert.ok(fieldset(main, 'city') && fieldset(main, 'year'));
  assert.equal(fieldset(main, 'title'), null, 'a column with no filter has no panel');
  assert.equal(main.querySelector('h3').textContent, 'Results');
  assert.equal(statusText(main), '30 records');
});

test('page: the result count is the only live region', async () => {
  const { main } = await boot({ hash: '#/?q=zzz' });
  assert.equal(byRole(main, 'status').length, 1);
  assert.equal(main.findAll((el) => el.hasAttribute('aria-live')).length, 0);
  assert.equal(byRole(main, 'alert').length, 0);
});

test('page: the search help says a quoted phrase is an exact substring with its spaces as typed', async () => {
  const { main } = await boot();
  const help = byId(main, 'search-help');
  assert.equal(help.textContent, SEARCH_HELP);
  assert.equal(searchBox(main).getAttribute('aria-describedby'), 'search-help');
  assert.match(SEARCH_HELP, /contain all of them/);
  assert.match(SEARCH_HELP, /exact text/);
  assert.match(SEARCH_HELP, /spaces as typed/);
  assert.match(SEARCH_HELP, /inside a longer word/);
  assert.match(SEARCH_HELP, /"red apple"/);
});

// ---- a control clicked while a search is waiting (task 4.1b) ----
//
// A real browser changes `location.hash` at once and fires `hashchange` a moment later. If the 50 ms
// search timer fires in that gap, the view must build its address from the state it has just sent,
// not from the older one it still holds. These tests use a window that holds `hashchange` back
// (`deferHashchange`) to reproduce the gap. In a browser the gap was found at 46 to 49 ms after the
// last keystroke, where the click was lost in 19 to 25 of 25 tries.

async function typedThenClick(t, click, { deliverFirst = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot({ deferHashchange: true });
  const box = searchBox(main);
  box.value = 'alpha';
  box.dispatch('input');
  t.mock.timers.tick(49); // the 50 ms wait is not over yet
  const entries = win.entries.length;
  click(main);
  assert.equal(win.pendingHashchanges(), 1, 'the click changed the address, and the browser has not said so yet');
  if (deliverFirst) win.deliverHashchange();
  t.mock.timers.tick(1); // the search timer fires now
  win.deliverHashchange();
  return { main, win, box, entries };
}

test('race helper: the test window fires hashchange at once by default, and holds it back only when asked', () => {
  const seen = [];
  const now = makeWindow('');
  now.addEventListener('hashchange', () => seen.push('now'));
  now.location.hash = '#/a';
  assert.deepEqual(seen, ['now']);
  assert.equal(now.pendingHashchanges(), 0);

  const later = makeWindow('', { deferHashchange: true });
  later.addEventListener('hashchange', () => seen.push('later'));
  later.location.hash = '#/b';
  later.location.hash = '#/c';
  assert.equal(later.location.hash, '#/c', 'the address has changed');
  assert.deepEqual(seen, ['now'], 'but nobody has been told');
  assert.equal(later.pendingHashchanges(), 2);
  later.deliverHashchange();
  assert.deepEqual(seen, ['now', 'later', 'later']);
  assert.equal(later.pendingHashchanges(), 0);
  later.location.hash = '#/c'; // no change, no event
  assert.equal(later.pendingHashchanges(), 0);
});

test('race: a facet value checked in the gap before hashchange is kept when the search timer fires', async (t) => {
  const { main, win, box, entries } = await typedThenClick(t, (m) => {
    const input = itemFor(fieldset(m, 'city'), 'Suzhou').input;
    input.checked = true;
    input.dispatch('change');
  });
  assert.equal(win.location.hash, '#/?q=alpha&f.city=Suzhou');
  assert.equal(statusText(main), '2 of 30 records match');
  assert.equal(box.value, 'alpha');
  assert.equal(itemFor(fieldset(main, 'city'), 'Suzhou').input.checked, true, 'the box is still checked');
  assert.equal(win.entries.length, entries + 1, 'the click is one history entry, and the search added none');
});

test('race: a sort clicked in the gap is kept when the search timer fires', async (t) => {
  const { main, win, box } = await typedThenClick(t, (m) => {
    m.querySelector('thead').querySelectorAll('th')[2].querySelector('button').dispatch('click');
  });
  assert.equal(win.location.hash, '#/?q=alpha&sort=year:asc');
  assert.equal(main.querySelector('thead').querySelectorAll('th')[2].getAttribute('aria-sort'), 'ascending');
  assert.equal(box.value, 'alpha');
  assert.equal(statusText(main), '3 of 30 records match');
});

test('race: "Not listed only" on a range, clicked in the gap, is kept when the search timer fires', async (t) => {
  const { main, win } = await boot({ deferHashchange: true });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const box = searchBox(main);
  box.value = 'year';
  box.dispatch('input');
  t.mock.timers.tick(49);
  const missing = byId(main, 'range-year-missing');
  missing.checked = true;
  missing.dispatch('change');
  t.mock.timers.tick(1);
  win.deliverHashchange();
  assert.equal(win.location.hash, '#/?q=year&r.year=missing');
  assert.equal(statusText(main), '2 of 30 records match');
  assert.equal(byId(main, 'range-year-missing').checked, true);
  assert.equal(box.value, 'year');
});

test('race: the same click is kept when hashchange arrives before the timer fires (the usual order)', async (t) => {
  const { main, win, box } = await typedThenClick(t, (m) => {
    const input = itemFor(fieldset(m, 'city'), 'Suzhou').input;
    input.checked = true;
    input.dispatch('change');
  }, { deliverFirst: true });
  assert.equal(win.location.hash, '#/?q=alpha&f.city=Suzhou');
  assert.equal(statusText(main), '2 of 30 records match');
  assert.equal(box.value, 'alpha');
});

test('race: after the click, more typing builds on the filters that were just chosen', async (t) => {
  const { main, win, box } = await typedThenClick(t, (m) => {
    const input = itemFor(fieldset(m, 'city'), 'Suzhou').input;
    input.checked = true;
    input.dispatch('change');
  });
  box.value = 'alpha beta';
  box.dispatch('input');
  t.mock.timers.tick(50);
  assert.equal(win.location.hash, '#/?q=alpha+beta&f.city=Suzhou');
  assert.equal(statusText(main), '1 of 30 records match');
});

test('race: with no click, the search alone commits as before, and a click long after typing is unaffected', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot({ deferHashchange: true });
  const box = searchBox(main);
  box.value = 'alpha';
  box.dispatch('input');
  t.mock.timers.tick(50);
  assert.equal(win.location.hash, '#/?q=alpha');
  const input = itemFor(fieldset(main, 'city'), 'Suzhou').input;
  input.checked = true;
  input.dispatch('change');
  win.deliverHashchange();
  t.mock.timers.tick(200);
  assert.equal(win.location.hash, '#/?q=alpha&f.city=Suzhou');
  assert.equal(statusText(main), '2 of 30 records match');
});

// ---- ui.helpText (task 4.1a) ----

const APP_HELP = 'Values are stored in one script, so a search typed in another finds nothing. A phrase such as "pi tan" is exact.';
const withHelp = (text) => (meta) => { meta.config.ui.helpText = text; };

test('app help: it is a second hint paragraph after the Core one, in the search region, and the box is described by both', async () => {
  const { main } = await boot({ tweak: withHelp(APP_HELP) });
  const region = byRole(main, 'search')[0];
  assert.deepEqual(region.childNodes.map((n) => n.id || n.tagName), ['LABEL', 'search-input', 'search-help', 'search-help-app']);
  const core = byId(main, 'search-help');
  const app = byId(main, 'search-help-app');
  assert.equal(app.tagName, 'P');
  assert.ok(hasClass(app, 'hint'));
  assert.equal(app.textContent, APP_HELP);
  assert.equal(core.textContent, SEARCH_HELP, 'the Core hint is unchanged');
  assert.equal(searchBox(main).getAttribute('aria-describedby'), 'search-help search-help-app');
  assert.equal(byClass(main, 'hint').filter((el) => el.id.startsWith('search-help')).length, 2);
});

test('app help: it is inserted as text, so markup, quotes, ampersands and line breaks are shown as typed', async () => {
  const text = 'Use <b>bold</b> & "quotes".\nSecond line with <img src=x onerror=alert(1)>.';
  const { main } = await boot({ tweak: withHelp(text) });
  assert.equal(byId(main, 'search-help-app').textContent, text);
  assert.equal(main.findAll((el) => el.tagName === 'B' || el.tagName === 'IMG').length, 0);
});

test('app help: a 600-character text is shown whole', async () => {
  const text = `${'word '.repeat(119)}end.`;
  assert.equal(text.length, 599);
  const { main } = await boot({ tweak: withHelp(text) });
  assert.equal(byId(main, 'search-help-app').textContent, text);
});

test('app help: with none in the config there is no second paragraph and the box is described as before', async () => {
  const { main } = await boot();
  assert.equal(byId(main, 'search-help-app'), null);
  assert.equal(searchBox(main).getAttribute('aria-describedby'), 'search-help');
  assert.deepEqual(byRole(main, 'search')[0].childNodes.map((n) => n.id || n.tagName), ['LABEL', 'search-input', 'search-help']);
});

test('app help: an empty or non-text value in meta.json is ignored, with no empty paragraph', async () => {
  for (const bad of ['', null, 5, {}, ['a']]) {
    const { main } = await boot({ tweak: withHelp(bad) });
    assert.equal(byId(main, 'search-help-app'), null, JSON.stringify(bad));
    assert.equal(searchBox(main).getAttribute('aria-describedby'), 'search-help', JSON.stringify(bad));
  }
});

test('app help: it belongs to the list view, so a record page does not show it and the list shows it again on return', async () => {
  const { main, win } = await boot({ tweak: withHelp(APP_HELP) });
  win.location.hash = '#/r/3';
  assert.equal(byId(main, 'search-help-app'), null);
  win.location.hash = '#/data';
  assert.equal(byId(main, 'search-help-app'), null);
  win.location.hash = '#/?q=a';
  assert.equal(byId(main, 'search-help-app').textContent, APP_HELP);
  assert.equal(searchBox(main).value, 'a');
});

test('app help: typing in the box and filtering do not replace or remove it', async () => {
  const { main, win } = await boot({ tweak: withHelp(APP_HELP) });
  const before = byId(main, 'search-help-app');
  win.location.hash = '#/?q=suzhou&p=1';
  assert.equal(byId(main, 'search-help-app'), before, 'the same element, so a screen reader does not hear it again');
});

test('page: with no search placeholder in the config the box has none', async () => {
  const { main } = await boot({ tweak: (meta) => { delete meta.config.ui.searchPlaceholder; } });
  assert.equal(searchBox(main).hasAttribute('placeholder'), false);
});

test('page: the filters start open when the screen is 900 px wide or more, and closed below that', async () => {
  const media = { matches: false, listeners: new Set() };
  const mq = {
    get matches() { return media.matches; },
    addEventListener: (type, fn) => media.listeners.add(fn),
    removeEventListener: (type, fn) => media.listeners.delete(fn),
  };
  const doc = makeDocument();
  const win = makeWindow('');
  win.matchMedia = (query) => { assert.equal(query, '(min-width: 900px)'); return mq; };
  const { records, meta } = thirdArchive();
  await start({ doc, win, fetchImpl: jsonFetch(records, meta) });
  const details = doc.getElementById('main').querySelector('details');
  assert.equal(details.open, false);
  for (const fn of media.listeners) fn({ matches: true });
  assert.equal(details.open, true);
  win.location.hash = '#/data'; // leaving the list removes the listener
  assert.equal(media.listeners.size, 0);
});

test('page: the filters are open when the window cannot tell its width', async () => {
  const { main } = await boot();
  assert.ok(main.querySelector('details').hasAttribute('open'));
});

// ---------------------------------------------------------------------------
// The title

test('title: the page title names the archive, and the view when it has a name', async () => {
  const { doc, win } = await boot();
  assert.equal(doc.title, 'Third archive');
  win.location.hash = '#/data';
  assert.equal(doc.title, 'Data and sources - Third archive');
  win.location.hash = '#/r/5';
  assert.equal(doc.title, '水滸傳 - Third archive'); // the title column of record 5
  win.location.hash = '#/r/abc';
  assert.equal(doc.title, 'Record not found - Third archive');
  win.location.hash = '#/?q=a';
  assert.equal(doc.title, 'Third archive');
});

// ---------------------------------------------------------------------------
// The table

test('table: a caption, column headers with scope, and the shown columns in order', async () => {
  const { main } = await boot();
  const table = main.querySelector('table');
  assert.equal(table.querySelector('caption').textContent, 'Search results');
  assert.ok(hasClass(table.querySelector('caption'), 'visually-hidden'));
  const heads = table.querySelectorAll('th');
  assert.deepEqual(heads.map((th) => th.getAttribute('scope')), ['col', 'col', 'col']);
  assert.deepEqual(heads.map((th) => th.textContent), ['Title', 'City', 'Year']);
  assert.equal(bodyRows(main).length, 30);
  assert.deepEqual(recordsShown(main), Array.from({ length: 30 }, (_, i) => i + 1));
});

test('table: the first cell is a link to the record, and every cell has its label for the small-screen cards', async () => {
  const { main } = await boot();
  const first = cellsOf(bodyRows(main)[0]);
  assert.equal(first[0].querySelector('a').getAttribute('href'), '#/r/1');
  assert.equal(first[0].querySelector('a').textContent, '山海經');
  assert.deepEqual(first.map((td) => td.getAttribute('data-label')), ['Title', 'City', 'Year']);
  assert.deepEqual(first.map((td) => td.textContent), ['山海經', 'Bei, Jing', '1500']);
  assert.ok(first.every((td) => hasClass(td, 'cell')));
});

test('table: Chinese text carries its language, English text does not', async () => {
  const { main } = await boot();
  const first = cellsOf(bodyRows(main)[0]);
  assert.equal(first[0].querySelector('a').getAttribute('lang'), 'zh-Hant');
  assert.equal(first[1].hasAttribute('lang'), false);
});

test('table: a missing value is shown as "not listed", never as blank or 0', async () => {
  const { main } = await boot();
  const rows = bodyRows(main);
  const year = cellsOf(rows[1])[2]; // row 2 has no year
  assert.equal(year.textContent, 'not listed');
  assert.ok(hasClass(year.querySelector('span'), 'not-listed'));
  const city = cellsOf(rows[12])[1]; // row 13 has no city
  assert.equal(city.textContent, 'not listed');
  // Row 20 has no title: the link says so and names the row.
  const link = cellsOf(rows[19])[0].querySelector('a');
  assert.equal(link.textContent, 'not listed (row 20)');
  assert.ok(hasClass(link.querySelectorAll('span')[1], 'visually-hidden'));
  // A real value is never shown as "not listed".
  assert.equal(cellsOf(rows[0])[2].textContent, '1500');
});

test('table: stored text is shown as stored, with leading zeros and markup characters', async () => {
  const { main } = await boot();
  const rows = bodyRows(main);
  assert.equal(cellsOf(rows[9])[2].textContent, '0042');
  assert.equal(cellsOf(rows[2])[0].textContent, 'Item <b>bold</b> & more');
  assert.equal(main.querySelector('table').querySelectorAll('b').length, 0);
  assert.equal(cellsOf(rows[4])[1].textContent, 'Say "hi"');
});

test('table: a duplicate row is listed twice', async () => {
  const { main } = await boot();
  const titles = bodyRows(main).map((row) => cellsOf(row)[0].textContent);
  assert.equal(titles.filter((t) => t === '桃花扇').length, 2);
});

test('table: the rows of a filtered list link to records with the list parameters kept', async () => {
  const { main } = await boot({ hash: '#/?q=alpha&sort=year:desc' });
  assert.deepEqual(recordsShown(main), [4, 9, 5]);
  assert.equal(bodyRows(main)[0].querySelector('a').getAttribute('href'), '#/r/4?q=alpha&sort=year:desc');
});

// ---------------------------------------------------------------------------
// Highlighting

test('highlight: matched text is wrapped in <mark>, with the stored case', async () => {
  const { main } = await boot({ hash: '#/?q=SUZHOU' });
  const marks = main.querySelector('tbody').querySelectorAll('mark');
  assert.equal(marks.length, 6);
  assert.ok(marks.every((m) => m.textContent === 'Suzhou'));
  // The cell holds the marked value, then the gloss from the config (not marked, not part of the value).
  const cell = cellsOf(bodyRows(main)[0])[1];
  assert.equal(cell.childNodes[0].tagName, 'MARK');
  assert.equal(cell.textContent, 'Suzhou (Jiangsu province)');
  assert.equal(byClass(cell, 'gloss')[0].querySelectorAll('mark').length, 0);
});

test('highlight: Chinese, several terms, and a phrase', async () => {
  const one = await boot({ hash: '#/?q=%E5%B1%B1%E6%B5%B7' }); // 山海
  const link = one.main.querySelector('tbody').querySelector('a');
  assert.deepEqual(link.childNodes.map((n) => [n.tagName ?? 'text', n.textContent]), [['MARK', '山海'], ['text', '經']]);

  const two = await boot({ hash: '#/?q=bei+jing' });
  const cell = cellsOf(bodyRows(two.main)[0])[1];
  assert.deepEqual(cell.childNodes.map((n) => n.textContent), ['Bei', ', ', 'Jing']);
  assert.deepEqual(cell.childNodes.map((n) => n.tagName ?? 'text'), ['MARK', 'text', 'MARK']);

  const three = await boot({ hash: '#/?q=%22bei%2C+jing%22' });
  const phrase = cellsOf(bodyRows(three.main)[0])[1];
  assert.deepEqual(phrase.childNodes.map((n) => n.tagName), ['MARK']);
  assert.equal(phrase.childNodes[0].textContent, 'Bei, Jing');
});

test('highlight: a column that is not searchable is never marked, and markup in data is never parsed', async () => {
  const { main } = await boot({ hash: '#/?q=b' });
  // Row 3 title is "Item <b>bold</b> & more". It matches "b" (in "bold" and "<b>").
  const cell = cellsOf(bodyRows(main).find((row) => row.querySelector('a').getAttribute('href').startsWith('#/r/3?')))[0];
  assert.equal(cell.textContent, 'Item <b>bold</b> & more');
  assert.ok(cell.querySelectorAll('mark').length >= 2);
  assert.equal(cell.querySelectorAll('b').length, 0);
  // "year" is not searchable.
  const years = main.querySelector('tbody').findAll((el) => el.tagName === 'TD' && el.getAttribute('data-label') === 'Year');
  assert.ok(years.every((td) => td.querySelectorAll('mark').length === 0));
});

test('highlight: text that matches in a hidden searchable column is not marked in a visible column that is not searchable', async () => {
  // Row 1 gets the note "1500" (searchable, not shown). Its year is also 1500 (not searchable, shown).
  const { main } = await boot({ hash: '#/?q=1500', tweak: (meta, records) => { records.rows[0][3] = '1500'; } });
  assert.equal(statusText(main), '1 of 30 records match');
  const year = cellsOf(bodyRows(main)[0])[2];
  assert.equal(year.textContent, '1500');
  assert.equal(year.querySelectorAll('mark').length, 0);
  assert.equal(main.querySelector('tbody').querySelectorAll('mark').length, 0, 'the match is in a column the table does not show');
});

// ---------------------------------------------------------------------------
// Result count and the empty state

test('count: it follows the search and filters', async () => {
  assert.equal(statusText((await boot({ hash: '#/?q=alpha' })).main), '3 of 30 records match');
  assert.equal(statusText((await boot({ hash: '#/?q=%E5%B1%B1%E6%B5%B7%E7%B6%93' })).main), '1 of 30 records match');
  assert.equal(statusText((await boot({ hash: '#/?f.city=Nanjing' })).main), '9 of 30 records match');
  assert.equal(statusText((await boot({ hash: '#/?r.year=missing' })).main), '4 of 30 records match');
});

test('empty state: a message, the active filters, and a clear button', async () => {
  const { main } = await boot({ hash: '#/?q=zzz&f.city=Suzhou&f.city=&r.year=1500..1600' });
  assert.equal(statusText(main), 'No records match');
  assert.equal(main.querySelector('table'), null);
  const empty = byClass(main, 'empty-state')[0];
  assert.match(empty.textContent, /No record matches these filters\./);
  assert.deepEqual(byClass(empty, 'active-filters')[0].querySelectorAll('li').map((li) => li.textContent), [
    'Search: zzz', 'City: Suzhou, (not listed)', 'Year: 1500 to 1600',
  ]);
  assert.equal(empty.querySelector('button').textContent, 'Clear search and filters');
  assert.equal(byClass(main, 'pager').length, 0);
});

test('empty state: the clear button in it clears the filters and shows the records again', async () => {
  const { main, win } = await boot({ hash: '#/?q=zzz' });
  byClass(main, 'empty-state')[0].querySelector('button').dispatch('click');
  assert.equal(win.location.hash, '#/');
  assert.equal(statusText(main), '30 records');
  assert.equal(searchBox(main).value, '');
});

test('empty state: an archive with no rows says so', async () => {
  const { main } = await boot({ tweak: (meta, records) => { records.rows = []; meta.config.source.expectRows = 0; } });
  assert.equal(statusText(main), 'No records');
  assert.match(byClass(main, 'empty-state')[0].textContent, /This archive has no records\./);
});

// ---------------------------------------------------------------------------
// Typing in the search box

test('search: typing waits 50 ms, replaces the address, adds no history entry and keeps the same box', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot();
  const box = searchBox(main);
  const entries = win.entries.length;
  assert.equal(DEBOUNCE_MS, 50);
  for (const q of ['a', 'al', 'alp', 'alph', 'alpha']) {
    box.value = q;
    box.dispatch('input');
    t.mock.timers.tick(20);
  }
  assert.equal(statusText(main), '30 records', 'nothing yet: each key restarted the wait');
  t.mock.timers.tick(50);
  assert.equal(win.location.hash, '#/?q=alpha');
  assert.equal(win.entries.length, entries, 'no history entry was added');
  assert.equal(statusText(main), '3 of 30 records match');
  assert.equal(searchBox(main), box, 'the search box is the same element');
  assert.equal(box.value, 'alpha');
});

test('search: Enter shows the results at once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot();
  const box = searchBox(main);
  box.value = 'alpha';
  box.dispatch('input');
  box.dispatch('keydown', { key: 'Enter' });
  assert.equal(win.location.hash, '#/?q=alpha');
  t.mock.timers.tick(100); // the waiting timer was cancelled, so nothing more happens
  assert.equal(win.entries.length, 1);
});

test('search: a search goes back to page 1', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot({ hash: '#/?p=3', tweak: tenPerPage });
  assert.match(byClass(main, 'pager-position')[0].textContent, /^Page 3 of 3/);
  const box = searchBox(main);
  box.value = 'a';
  box.dispatch('input');
  t.mock.timers.tick(50);
  assert.equal(win.location.hash, '#/?q=a');
});

test('search: the box shows the search text of an address, and follows Back and Forward', async () => {
  const { main, win } = await boot({ hash: '#/?q=pi+tan' });
  assert.equal(searchBox(main).value, 'pi tan');
  win.location.hash = '#/?q=alpha';
  assert.equal(searchBox(main).value, 'alpha');
  win.location.hash = '#/';
  assert.equal(searchBox(main).value, '');
});

test('search: text typed while an address change arrives is not overwritten', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot();
  const box = searchBox(main);
  box.value = 'typing';
  box.dispatch('input');
  win.location.hash = '#/?sort=city:asc'; // a change from somewhere else, before the wait is over
  assert.equal(box.value, 'typing');
  t.mock.timers.tick(50);
  assert.equal(win.location.hash, '#/?q=typing&sort=city:asc');
});

test('search: leaving the page cancels a search that was waiting', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot();
  const box = searchBox(main);
  box.value = 'late';
  box.dispatch('input');
  win.location.hash = '#/data';
  t.mock.timers.tick(100);
  assert.equal(win.location.hash, '#/data');
});

test('search: a search with a phrase is read as a phrase', async () => {
  const { main } = await boot({ hash: '#/?q=%22beta+gamma%22' });
  assert.equal(statusText(main), '1 of 30 records match');
  const gamma = await boot({ hash: '#/?q=%22gamma+beta%22' });
  assert.equal(statusText(gamma.main), 'No records match');
});

// ---------------------------------------------------------------------------
// Facets

test('facet: a fieldset with a legend lists each value with its count, most frequent first', async () => {
  const { main } = await boot();
  const city = fieldset(main, 'city');
  assert.equal(city.querySelector('legend').textContent, 'City');
  assert.deepEqual(items(city).map((i) => [i.value, i.count, i.checked, i.empty]), [
    ['Nanjing', '9', false, false],
    ['Hangzhou', '6', false, false],
    ['Suzhou', '6', false, false],
    ['Bei, Jing', '4', false, false],
    ['(not listed)', '3', false, false],
    ['Say "hi"', '2', false, false],
  ]);
  assert.equal(items(city).every((i) => i.input.getAttribute('type') === 'checkbox'), true);
  assert.equal(city.findAll((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'search').length, 0, 'no find box for six values');
});

test('facet: a gloss from the config is shown next to its value', async () => {
  const { main } = await boot();
  const label = itemFor(fieldset(main, 'city'), 'Suzhou').li.querySelector('label');
  assert.equal(byClass(label, 'gloss')[0].textContent, '(Jiangsu province)');
  assert.equal(byClass(itemFor(fieldset(main, 'city'), 'Nanjing').li, 'gloss').length, 0);
  // The stored value is the same text, with no gloss in it.
  assert.equal(byClass(label, 'facet-value')[0].textContent, 'Suzhou');
});

test('facet: checking a value adds a history entry, filters the rows, and keeps the same checkbox', async () => {
  const { main, win } = await boot();
  const box = itemFor(fieldset(main, 'city'), 'Nanjing').input;
  const entries = win.entries.length;
  box.checked = true;
  box.dispatch('change');
  assert.equal(win.location.hash, '#/?f.city=Nanjing');
  assert.equal(win.entries.length, entries + 1);
  assert.equal(statusText(main), '9 of 30 records match');
  assert.equal(itemFor(fieldset(main, 'city'), 'Nanjing').input, box, 'the checkbox was not replaced');
  assert.equal(box.checked, true);
  box.checked = false;
  box.dispatch('change');
  assert.equal(win.location.hash, '#/');
  assert.equal(statusText(main), '30 records');
});

test('facet: several values in one facet are OR, and "(not listed)" selects the empty value', async () => {
  const { main, win } = await boot();
  const city = () => fieldset(main, 'city');
  for (const value of ['Suzhou', '(not listed)']) {
    const box = itemFor(city(), value).input;
    box.checked = true;
    box.dispatch('change');
  }
  assert.equal(win.location.hash, '#/?f.city=&f.city=Suzhou');
  assert.equal(statusText(main), '9 of 30 records match');
  assert.deepEqual(items(city()).filter((i) => i.checked).map((i) => i.value), ['Suzhou', '(not listed)']);
});

test('facet: counts follow the search and the other filters, and a value with no rows is dimmed but still listed', async () => {
  const { main } = await boot({ hash: '#/?q=alpha' });
  const city = fieldset(main, 'city');
  assert.deepEqual(items(city).map((i) => [i.value, i.count, i.empty]), [
    ['Nanjing', '0', true],
    ['Hangzhou', '0', true],
    ['Suzhou', '2', false],
    ['Bei, Jing', '0', true],
    ['(not listed)', '0', true],
    ['Say "hi"', '1', false],
  ]);
  // The dimmed value can still be chosen.
  assert.equal(itemFor(city, 'Nanjing').input.getAttribute('type'), 'checkbox');
});

test('facet: a facet\'s own selection does not change its own counts', async () => {
  const { main } = await boot({ hash: '#/?f.city=Nanjing' });
  assert.deepEqual(items(fieldset(main, 'city')).map((i) => i.count), ['9', '6', '6', '4', '3', '2']);
  const withRange = await boot({ hash: '#/?f.city=Nanjing&r.year=1600..' });
  assert.deepEqual(items(fieldset(withRange.main, 'city')).map((i) => i.count), ['4', '1', '3', '2', '2', '1']);
});

test('facet: counts update in place, without replacing the items', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main } = await boot();
  const before = items(fieldset(main, 'city')).map((i) => i.li);
  const box = searchBox(main);
  box.value = 'alpha';
  box.dispatch('input');
  t.mock.timers.tick(50);
  const after = items(fieldset(main, 'city')).map((i) => i.li);
  assert.equal(after.length, before.length);
  after.forEach((li, i) => assert.equal(li, before[i]));
  assert.equal(items(fieldset(main, 'city'))[2].count, '2');
});

test('facet: a value in the address that is not in the data is listed, checked, and can be cleared', async () => {
  const { main, win } = await boot({ hash: '#/?f.city=Atlantis' });
  const city = fieldset(main, 'city');
  const odd = itemFor(city, 'Atlantis');
  assert.ok(odd);
  assert.equal(odd.checked, true);
  assert.equal(odd.count, '0');
  assert.equal(items(city).at(-1).value, 'Atlantis');
  assert.equal(statusText(main), 'No records match');
  odd.input.checked = false;
  odd.input.dispatch('change');
  assert.equal(win.location.hash, '#/');
  assert.equal(statusText(main), '30 records');
  assert.equal(itemFor(fieldset(main, 'city'), 'Atlantis'), undefined);
});

test('facet: Back restores the checkboxes of the earlier address', async () => {
  const { main, win } = await boot({ hash: '#/?f.city=Suzhou' });
  assert.equal(itemFor(fieldset(main, 'city'), 'Suzhou').checked, true);
  win.location.hash = '#/?f.city=Nanjing';
  assert.equal(itemFor(fieldset(main, 'city'), 'Suzhou').checked, false);
  assert.equal(itemFor(fieldset(main, 'city'), 'Nanjing').checked, true);
});

// ---------------------------------------------------------------------------
// A facet with more than 50 values

test('big facet: 50 values and a find box when there are more than 50', async () => {
  const { main } = await boot({ data: manyValues() });
  const kind = fieldset(main, 'kind');
  const list = items(kind);
  assert.equal(list.length, 50);
  assert.deepEqual(list.slice(0, 3).map((i) => [i.value, i.count]), [['k000', '3'], ['k001', '1'], ['k002', '1']]);
  assert.equal(list.at(-1).value, 'k049');
  const find = byId(kind, 'find-kind');
  assert.ok(find);
  assert.equal(kind.findAll((el) => el.tagName === 'LABEL' && el.getAttribute('for') === 'find-kind')[0].textContent, 'Find in Kind');
});

test('big facet: the find box searches all values, ignores case, and does not replace the list', async () => {
  const { main } = await boot({ data: manyValues() });
  const kind = fieldset(main, 'kind');
  const find = byId(kind, 'find-kind');
  const before = items(kind).map((i) => i.li);
  find.value = 'K119';
  find.dispatch('input');
  const list = items(kind);
  assert.equal(list.length, 51);
  assert.equal(list.at(-1).value, 'k119');
  assert.equal(byId(fieldset(main, 'kind'), 'find-kind'), find, 'the find box is the same element');
  list.slice(0, 50).forEach((i, n) => assert.equal(i.li, before[n]));
  find.value = 'k11';
  find.dispatch('input');
  assert.equal(items(kind).length, 60);
  find.value = '';
  find.dispatch('input');
  assert.equal(items(kind).length, 50);
});

test('big facet: a selected value outside the first 50 stays listed, and counts follow filters', async () => {
  const { main, win } = await boot({ data: manyValues() });
  const kind = () => fieldset(main, 'kind');
  const find = byId(kind(), 'find-kind');
  find.value = 'k110';
  find.dispatch('input');
  const box = itemFor(kind(), 'k110').input;
  box.checked = true;
  box.dispatch('change');
  assert.equal(win.location.hash, '#/?f.kind=k110');
  find.value = '';
  find.dispatch('input');
  assert.equal(items(kind()).length, 51, 'the selected value is still listed');
  assert.equal(itemFor(kind(), 'k110').checked, true);
  assert.equal(itemFor(kind(), 'k110').count, '1');
  assert.equal(itemFor(kind(), 'k000').count, '3', 'its own selection does not change the other counts');
});

test('big facet: a value that was just unchecked stays under the pointer, and keeps keyboard focus', async () => {
  const { main, doc } = await boot({ data: manyValues(), hash: '#/?f.kind=k110' });
  const kind = () => fieldset(main, 'kind');
  const box = itemFor(kind(), 'k110').input;
  box.focus();
  box.checked = false;
  box.dispatch('change');
  assert.equal(doc.activeElement, box);
  assert.ok(box.parentNode, 'the checkbox is still on the page');
  assert.equal(itemFor(kind(), 'k110').checked, false);
  // The next find, or a clear, lets it go.
  byId(kind(), 'find-kind').value = 'k0';
  byId(kind(), 'find-kind').dispatch('input');
  assert.equal(itemFor(kind(), 'k110'), undefined);
});

test('big facet: checkboxes that stay listed are not moved, so a focused one keeps focus', async () => {
  const { main, doc, win } = await boot({ data: manyValues() });
  const kind = () => fieldset(main, 'kind');
  const box = itemFor(kind(), 'k005').input;
  box.focus();
  box.checked = true;
  box.dispatch('change');
  assert.equal(win.location.hash, '#/?f.kind=k005');
  assert.equal(doc.activeElement, box);
});

// ---------------------------------------------------------------------------
// Range filters

test('range: a fieldset with a legend, a hint with the range in the data, two boxes and a not-listed box', async () => {
  const { main } = await boot();
  const year = fieldset(main, 'year');
  assert.equal(year.querySelector('legend').textContent, 'Year');
  assert.equal(byClass(year, 'hint')[0].textContent, 'In the data: -3 to 1828.');
  assert.equal(byId(year, 'range-year-min').value, '');
  assert.equal(byId(year, 'range-year-max').value, '');
  const labels = year.querySelectorAll('label').map((l) => [l.getAttribute('for'), l.textContent.trim()]);
  assert.deepEqual(labels, [
    ['range-year-min', 'From'], ['range-year-max', 'To'], ['range-year-missing', 'Not listed only'],
  ]);
});

test('range: typing a bound replaces the address after the wait, with no history entry', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot();
  const min = byId(main, 'range-year-min');
  const entries = win.entries.length;
  min.value = '1600';
  min.dispatch('input');
  assert.equal(win.location.hash, '', 'nothing is written before the wait is over');
  t.mock.timers.tick(50);
  assert.equal(win.location.hash, '#/?r.year=1600..');
  assert.equal(win.entries.length, entries);
  assert.equal(statusText(main), '13 of 30 records match');
  const max = byId(main, 'range-year-max');
  max.value = '1700';
  max.dispatch('change');
  assert.equal(win.location.hash, '#/?r.year=1600..1700');
  assert.equal(statusText(main), '7 of 30 records match');
  assert.equal(byId(main, 'range-year-min'), min, 'the box is the same element');
});

test('range: a box that is not a number is marked, explained, and does not change the address', async () => {
  const { main, win } = await boot({ hash: '#/?r.year=1500..1600' });
  const max = byId(main, 'range-year-max');
  max.value = 'abc';
  max.dispatch('change');
  assert.equal(max.getAttribute('aria-invalid'), 'true');
  assert.equal(byId(main, 'range-year-min').hasAttribute('aria-invalid'), false);
  assert.match(byId(main, 'range-year-error').textContent, /Enter a number such as 1500 or -3\.5 in To\./);
  assert.equal(win.location.hash, '#/?r.year=1500..1600');
  max.value = '1700';
  max.dispatch('change');
  assert.equal(max.hasAttribute('aria-invalid'), false);
  assert.equal(byId(main, 'range-year-error').textContent, '');
  assert.equal(win.location.hash, '#/?r.year=1500..1700');
});

test('range: the boxes show the range of the address, and follow Back', async () => {
  const { main, win } = await boot({ hash: '#/?r.year=1500..1600' });
  assert.equal(byId(main, 'range-year-min').value, '1500');
  assert.equal(byId(main, 'range-year-max').value, '1600');
  win.location.hash = '#/?r.year=..1700';
  assert.equal(byId(main, 'range-year-min').value, '');
  assert.equal(byId(main, 'range-year-max').value, '1700');
  win.location.hash = '#/';
  assert.equal(byId(main, 'range-year-max').value, '');
});

test('range: a box keeps text that means the same number', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { main, win } = await boot();
  const min = byId(main, 'range-year-min');
  min.value = '0042';
  min.dispatch('change');
  assert.equal(win.location.hash, '#/?r.year=42..');
  assert.equal(min.value, '0042');
});

test('range: "Not listed only" adds a history entry, shows only rows with no number, and turns the boxes off', async () => {
  const { main, win } = await boot();
  const missing = byId(main, 'range-year-missing');
  const entries = win.entries.length;
  missing.checked = true;
  missing.dispatch('change');
  assert.equal(win.location.hash, '#/?r.year=missing');
  assert.equal(win.entries.length, entries + 1);
  assert.equal(statusText(main), '4 of 30 records match');
  assert.deepEqual(recordsShown(main), [2, 14, 21, 30]);
  assert.equal(byId(main, 'range-year-min').disabled, true);
  assert.equal(byId(main, 'range-year-max').disabled, true);
  missing.checked = false;
  missing.dispatch('change');
  assert.equal(win.location.hash, '#/');
  assert.equal(byId(main, 'range-year-min').disabled, false);
  assert.equal(statusText(main), '30 records');
});

test('range: the hint says so when a column has no values', async () => {
  const { main } = await boot({ tweak: (meta, records) => { records.rows.forEach((row) => { row[2] = ''; }); } });
  assert.equal(byClass(fieldset(main, 'year'), 'hint')[0].textContent, 'No values in the data.');
});

// ---------------------------------------------------------------------------
// Clear all

test('clear all: it is off when nothing is set, and a sort or a page does not turn it on', async () => {
  const none = await boot();
  assert.equal(byClass(none.main, 'clear-all')[0].disabled, true);
  const sorted = await boot({ hash: '#/?sort=year:asc&p=1' });
  assert.equal(byClass(sorted.main, 'clear-all')[0].disabled, true);
  const searched = await boot({ hash: '#/?q=a' });
  assert.equal(byClass(searched.main, 'clear-all')[0].disabled, false);
  assert.equal(byClass((await boot({ hash: '#/?f.city=' })).main, 'clear-all')[0].disabled, false);
  assert.equal(byClass((await boot({ hash: '#/?r.year=missing' })).main, 'clear-all')[0].disabled, false);
});

test('clear all: one click clears the search, every facet and every range, keeps the sort, and focuses the search box', async () => {
  const { main, win, doc } = await boot({ hash: '#/?q=a&f.city=Suzhou&r.year=1500..&sort=year:desc' });
  const button = byClass(main, 'clear-all')[0];
  button.dispatch('click');
  assert.equal(win.location.hash, '#/?sort=year:desc');
  assert.equal(searchBox(main).value, '');
  assert.equal(itemFor(fieldset(main, 'city'), 'Suzhou').checked, false);
  assert.equal(byId(main, 'range-year-min').value, '');
  assert.equal(statusText(main), '30 records');
  assert.equal(button.disabled, true);
  assert.equal(doc.activeElement, searchBox(main));
});

test('clear all: it also empties the find box of a big facet', async () => {
  const { main } = await boot({ data: manyValues(), hash: '#/?f.kind=k110' });
  const find = byId(fieldset(main, 'kind'), 'find-kind');
  find.value = 'k1';
  find.dispatch('input');
  byClass(main, 'clear-all')[0].dispatch('click');
  assert.equal(byId(fieldset(main, 'kind'), 'find-kind').value, '');
  assert.equal(items(fieldset(main, 'kind')).length, 50);
});

// ---------------------------------------------------------------------------
// Sorting

test('sort: sortable columns have a button in the header, and the others do not', async () => {
  const { main } = await boot();
  const heads = main.querySelector('thead').querySelectorAll('th');
  assert.deepEqual(heads.map((th) => th.querySelectorAll('button').length), [1, 1, 1]);
  assert.equal(heads.some((th) => th.hasAttribute('aria-sort')), false, 'no sort is applied by default');
  const noSort = await boot({ tweak: (meta) => { meta.config.columns.find((c) => c.key === 'year').sort = false; } });
  const years = noSort.main.querySelector('thead').querySelectorAll('th')[2];
  assert.equal(years.querySelectorAll('button').length, 0);
  assert.equal(years.textContent, 'Year');
});

test('sort: a click sorts ascending, a second click descending, and the header says which', async () => {
  const { main, win } = await boot();
  const yearHead = () => main.querySelector('thead').querySelectorAll('th')[2];
  const entries = win.entries.length;
  yearHead().querySelector('button').dispatch('click');
  assert.equal(win.location.hash, '#/?sort=year:asc');
  assert.equal(win.entries.length, entries + 1);
  assert.equal(yearHead().getAttribute('aria-sort'), 'ascending');
  assert.equal(byClass(yearHead(), 'sort-indicator')[0].textContent, '\u25B2');
  assert.equal(byClass(yearHead(), 'sort-indicator')[0].getAttribute('aria-hidden'), 'true');
  assert.deepEqual(recordsShown(main).slice(0, 4), [8, 10, 11, 23]); // -3, 42, 42, 1400
  assert.deepEqual(recordsShown(main).slice(-4), [2, 14, 21, 30]); // the rows with no year are last
  yearHead().querySelector('button').dispatch('click');
  assert.equal(win.location.hash, '#/?sort=year:desc');
  assert.equal(yearHead().getAttribute('aria-sort'), 'descending');
  assert.equal(byClass(yearHead(), 'sort-indicator')[0].textContent, '\u25BC');
  assert.deepEqual(recordsShown(main).slice(0, 2), [17, 15]);
  assert.deepEqual(recordsShown(main).slice(-4), [2, 14, 21, 30], 'missing is last in both directions');
});

test('sort: only the sorted column carries aria-sort, and another column starts ascending', async () => {
  const { main } = await boot({ hash: '#/?sort=year:desc' });
  const heads = () => main.querySelector('thead').querySelectorAll('th');
  assert.deepEqual(heads().map((th) => th.getAttribute('aria-sort')), [null, null, 'descending']);
  heads()[1].querySelector('button').dispatch('click');
  assert.deepEqual(heads().map((th) => th.getAttribute('aria-sort')), [null, 'ascending', null]);
});

test('sort: a sort goes back to page 1, and keeps the filters', async () => {
  const { main, win } = await boot({ hash: '#/?q=a&p=2', tweak: tenPerPage });
  main.querySelector('thead').querySelectorAll('th')[0].querySelector('button').dispatch('click');
  assert.equal(win.location.hash, '#/?q=a&sort=title:asc');
});

test('sort: after the click the same button has keyboard focus again', async () => {
  const { main, doc } = await boot();
  const button = () => main.querySelector('thead').querySelectorAll('th')[1].querySelector('button');
  button().dispatch('click');
  assert.equal(doc.activeElement, button());
  assert.equal(button().parentNode.getAttribute('aria-sort'), 'ascending');
});

test('sort: the config default sort is shown in the header', async () => {
  const { main } = await boot({ tweak: (meta) => { meta.config.defaultSort = 'city'; } });
  assert.equal(main.querySelector('thead').querySelectorAll('th')[1].getAttribute('aria-sort'), 'ascending');
  // The first click on that column flips it.
  main.querySelector('thead').querySelectorAll('th')[1].querySelector('button').dispatch('click');
  assert.equal(main.querySelector('thead').querySelectorAll('th')[1].getAttribute('aria-sort'), 'descending');
});

// ---------------------------------------------------------------------------
// Pager

test('pager: there is none when everything fits on one page', async () => {
  const { main } = await boot();
  assert.equal(byClass(main, 'pager').length, 0);
});

test('pager: page size comes from the config, and the pager says where you are', async () => {
  const { main } = await boot({ tweak: tenPerPage });
  assert.equal(bodyRows(main).length, 10);
  const pager = byClass(main, 'pager')[0];
  assert.equal(pager.tagName, 'NAV');
  assert.equal(pager.getAttribute('aria-label'), 'Pages');
  assert.equal(byClass(pager, 'pager-position')[0].textContent, 'Page 1 of 3, records 1 to 10');
});

test('pager: First and Previous are not links on the first page, and Next and Last are', async () => {
  const { main } = await boot({ tweak: tenPerPage });
  const pager = byClass(main, 'pager')[0];
  const links = byClass(pager, 'pager-link').map((el) => [el.textContent, el.tagName, el.getAttribute('href'), el.getAttribute('aria-disabled')]);
  assert.deepEqual(links, [
    ['First', 'SPAN', null, 'true'],
    ['Previous', 'SPAN', null, 'true'],
    ['Next', 'A', '#/?p=2', null],
    ['Last', 'A', '#/?p=3', null],
  ]);
});

test('pager: Next shows the next ten rows and moves focus to the results heading', async () => {
  const { main, win, doc } = await boot({ tweak: tenPerPage });
  const next = byClass(main, 'pager-link').find((el) => el.textContent === 'Next');
  follow(win, next);
  assert.equal(byClass(main, 'pager-position')[0].textContent, 'Page 2 of 3, records 11 to 20');
  assert.deepEqual(recordsShown(main), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((n) => n));
  assert.equal(doc.activeElement, byId(main, 'results-heading'));
  const links = byClass(main, 'pager-link').map((el) => [el.textContent, el.tagName]);
  assert.deepEqual(links, [['First', 'A'], ['Previous', 'A'], ['Next', 'A'], ['Last', 'A']]);
});

test('pager: a click that opens a new tab does not move focus', async () => {
  const { main, win, doc } = await boot({ tweak: tenPerPage });
  const next = byClass(main, 'pager-link').find((el) => el.textContent === 'Next');
  follow(win, next, { ctrlKey: true });
  assert.notEqual(doc.activeElement, byId(main, 'results-heading'));
});

test('pager: the last page can be short', async () => {
  const { main } = await boot({ hash: '#/?p=3', tweak: (meta) => { meta.config.ui.pageSize = 12; } });
  assert.equal(byClass(main, 'pager-position')[0].textContent, 'Page 3 of 3, records 25 to 30');
  assert.equal(bodyRows(main).length, 6);
  const links = byClass(main, 'pager-link').map((el) => [el.textContent, el.tagName]);
  assert.deepEqual(links, [['First', 'A'], ['Previous', 'A'], ['Next', 'SPAN'], ['Last', 'SPAN']]);
});

test('pager: a page past the last one shows page 1, and record links carry the page that is shown', async () => {
  const { main, win } = await boot({ hash: '#/?q=a&p=99', tweak: tenPerPage });
  assert.match(byClass(main, 'pager-position')[0].textContent, /^Page 1 of \d+/);
  assert.equal(bodyRows(main)[0].querySelector('a').getAttribute('href'), '#/r/1?q=a');
  assert.equal(win.location.hash, '#/?q=a&p=99', 'the address is left alone');
});

test('pager: record links keep the page, so Back to results returns to it', async () => {
  const { main } = await boot({ hash: '#/?p=2', tweak: tenPerPage });
  assert.equal(bodyRows(main)[0].querySelector('a').getAttribute('href'), '#/r/11?p=2');
});

test('pager: paging does not add anything but an address change, and the search box is the same element', async () => {
  const { main, win } = await boot({ tweak: tenPerPage });
  const box = searchBox(main);
  follow(win, byClass(main, 'pager-link').find((el) => el.textContent === 'Last'));
  assert.equal(searchBox(main), box);
  assert.equal(byClass(main, 'pager-position')[0].textContent, 'Page 3 of 3, records 21 to 30');
});

// ---------------------------------------------------------------------------
// Coming back from a record

test('back from a record: focus goes to the row the visitor came from', async () => {
  const { main, win, doc } = await boot({ hash: '#/?q=a' });
  const link = bodyRows(main).map((row) => row.querySelector('a')).find((a) => a.getAttribute('href').startsWith('#/r/4?'));
  assert.ok(link);
  win.location.hash = link.getAttribute('href');
  assert.match(main.textContent, /Data row 4 of 30/);
  win.location.hash = '#/?q=a'; // what Back to results does
  const again = bodyRows(main).map((row) => row.querySelector('a')).find((a) => a.getAttribute('href').startsWith('#/r/4?'));
  assert.equal(doc.activeElement, again);
});

test('back from a record: when the row is not on the page, focus is not moved', async () => {
  const { main, win, doc } = await boot({ hash: '#/?p=2', tweak: tenPerPage });
  win.location.hash = '#/r/15?p=2';
  const recordHeading = doc.activeElement;
  assert.equal(recordHeading.tagName, 'H2');
  win.location.hash = '#/?p=1'; // record 15 is on page 2, so there is no row to focus on page 1
  assert.equal(byClass(main, 'pager-position')[0].textContent, 'Page 1 of 3, records 1 to 10');
  assert.equal(doc.activeElement, recordHeading, 'focus was not moved by the list view');
  assert.ok(!bodyRows(main).some((row) => row.querySelector('a') === doc.activeElement));
});

// ---------------------------------------------------------------------------
// The limit of 31 filters

test('limit: more than 31 filters show the message in the result count, and no table', async () => {
  const hash = `#/?${Array.from({ length: 32 }, (_, i) => `f.c${i}=a`).join('&')}`;
  const { main } = await boot({ data: wideArchive(), hash });
  assert.equal(statusText(main), 'Too many filters are active (32). The limit is 31. Clear some filters and try again.');
  assert.equal(main.querySelector('table'), null);
  assert.equal(byClass(main, 'pager').length, 0);
  assert.equal(byClass(main, 'empty-state').length, 0);
  assert.equal(byRole(main, 'status').length, 1, 'the message is in the one live region');
});

test('limit: 31 filters work, and removing one filter from 32 brings the results back', async () => {
  const keys = Array.from({ length: 32 }, (_, i) => `c${i}`);
  const { main, win } = await boot({ data: wideArchive(), hash: `#/?${keys.slice(0, 31).map((k) => `f.${k}=a`).join('&')}` });
  assert.equal(statusText(main), '2 of 2 records match');
  win.location.hash = `#/?${keys.map((k) => `f.${k}=a`).join('&')}`;
  assert.match(statusText(main), /^Too many filters/);
  win.location.hash = `#/?${keys.slice(0, 31).map((k) => `f.${k}=a`).join('&')}`;
  assert.equal(statusText(main), '2 of 2 records match');
  assert.ok(main.querySelector('table'));
});

test('limit: Clear search and filters works after the limit message', async () => {
  const hash = `#/?${Array.from({ length: 32 }, (_, i) => `f.c${i}=a`).join('&')}`;
  const { main, win } = await boot({ data: wideArchive(), hash });
  byClass(main, 'clear-all')[0].dispatch('click');
  assert.equal(win.location.hash, '#/');
  assert.equal(statusText(main), '2 records');
});

// ---------------------------------------------------------------------------
// Safety and the stylesheet

test('safety: text in data and in the address is only ever text', async () => {
  const q = encodeURIComponent('<img src=x onerror=alert(1)>');
  const { main } = await boot({ hash: `#/?q=${q}&f.city=${encodeURIComponent('<script>x</script>')}` });
  assert.equal(main.findAll((el) => ['IMG', 'SCRIPT'].includes(el.tagName)).length, 0);
  assert.equal(searchBox(main).value, '<img src=x onerror=alert(1)>');
  assert.match(main.textContent, /Search: <img src=x onerror=alert\(1\)>/);
  assert.match(main.textContent, /City: <script>x<\/script>/);
});

test('stylesheet: long values wrap in table cells and facet labels', () => {
  const css = readFileSync(fileURLToPath(new URL('../runtime/archive.css', import.meta.url)), 'utf8');
  const rule = /(?:^|\})\s*([^{}]*)\{([^{}]*overflow-wrap:\s*anywhere[^{}]*)\}/m.exec(css);
  assert.ok(rule, 'a rule with overflow-wrap: anywhere');
  assert.match(rule[1], /\.cell/);
  assert.match(rule[1], /\.facet-value/);
  assert.match(css, /\.multiline\s*\{[^}]*white-space:\s*pre-line/);
});
