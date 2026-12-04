// The Data and sources page (task 2.9; requirements 10.1 to 10.4, 2.3, 2.9; design 5.1 and 6.6).
//
// It is built in the browser from meta.json and nothing else:
//   - the numbers come from the build report (`meta.report`),
//   - the explanations (`qualityNotes`) and the citation come from the config,
//   - nothing is typed into the page by hand, so a new archive gets this page with no code.
//
// The page shows, in this order:
//   1. the citation, as written in the config;
//   2. the row count and a link to the original CSV;
//   3. the column dictionary: English label, original header, type, missing, distinct values and
//      the longest value, with each quality note beside the column it is about;
//   4. exact duplicate rows, with their data row numbers (they are kept in the archive);
//   5. rows with no value in the title column;
//   6. rows with non-ASCII characters, for columns the config declares ASCII-only.
//
// Row numbers are data rows, 1-based, header not counted. They are the numbers the record view
// shows ("Data row N of TOTAL"). Nothing here changes a value. A data value is shown as it is
// stored, with the `lang` of its column. "not listed" replaces an empty one on screen only.

import { DATA_FOLDER, META_FILE, StoreError } from '../store.mjs';
import { NOT_LISTED } from './list-model.mjs';

/** A quantity with thousands separators, the same for every browser locale: 10021 is "10,021". */
const count = (n) => n.toLocaleString('en-US');

/** "1 set", "5 sets". */
const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;

/** "row 3", "rows 3 and 9", "rows 3, 9 and 20". Row numbers are identifiers, so they have no separators. */
export function rowList(rows) {
  const list = rows.map(String);
  if (list.length === 1) return `row ${list[0]}`;
  return `rows ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/**
 * How many records have no value, as text: "0", or "273 of 569 (48%)".
 * A share that rounds to 0% or 100% is shown as "<1%" or ">99%", so it is never claimed to be none or all.
 */
export function missingText(missing, total) {
  if (missing === 0) return '0';
  const share = (missing / total) * 100;
  let percent;
  if (missing === total) percent = '100%';
  else if (share < 1) percent = '<1%';
  else if (share > 99) percent = '>99%';
  else percent = `${Math.round(share)}%`;
  return `${count(missing)} of ${count(total)} (${percent})`;
}

/**
 * Check that the build report has the parts this page reads. The build always writes them, so a
 * failure means meta.json was edited or came from another build. The message names the file, as
 * every other load failure does, and the router shows it.
 */
function checkReport(report, columns) {
  const fail = (message) => { throw new StoreError(META_FILE, message); };
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(report) || !Number.isInteger(report.rows)) fail('has no build report ("report.rows")');
  if (!isObject(report.columns)) fail('the build report has no "columns"');
  for (const col of columns) {
    const entry = report.columns[col.key];
    if (!isObject(entry) || !Number.isInteger(entry.missing) || !Number.isInteger(entry.distinct) || !isObject(entry.maxLength)) {
      fail(`the build report has no usable entry for column "${col.key}"`);
    }
  }
  if (!Array.isArray(report.duplicates)) fail('the build report has no "duplicates" list');
  if (!Array.isArray(report.emptyTitleRows)) fail('the build report has no "emptyTitleRows" list');
  if (report.nonAscii !== undefined && !isObject(report.nonAscii)) fail('the build report "nonAscii" must be an object');
}

export function mount(context) {
  const { store, h } = context;
  const { config, report } = store;
  checkReport(report, store.columns);

  const total = report.rows;
  const titleColumn = store.columns.find((c) => c.role === 'title');
  const langOf = (col) => (col.lang && col.lang !== 'en' ? col.lang : null);

  /** A stored title: the text with its column's `lang`, or "not listed". */
  const titleValue = (text) => (text === ''
    ? h('span', { class: 'not-listed' }, NOT_LISTED)
    : h('span', { lang: langOf(titleColumn) }, text));

  /** "(Title: ...)", naming the title column by its English label. */
  const titleNote = (text) => ['(', `${titleColumn.label}: `, titleValue(text), ')'];

  /** One section with a heading. The heading names the section for assistive technology. */
  const section = (name, heading, ...children) => h(
    'section', { class: 'data-section', 'aria-labelledby': `data-${name}-heading` },
    h('h3', { id: `data-${name}-heading` }, heading),
    children,
  );

  // ---- Citation, row count and the original file ----

  const citation = section('citation', 'Citation', h('p', { class: 'data-citation' }, config.source.citation));

  const facts = section(
    'file', 'The data',
    h(
      'dl', { class: 'data-facts' },
      h('div', { class: 'data-fact' }, h('dt', 'Records'), h('dd', count(total))),
      h(
        'div', { class: 'data-fact' },
        h('dt', 'Original file'),
        h('dd', h('a', { href: `${DATA_FOLDER}${config.id}.csv`, download: true }, 'Download the original CSV')),
      ),
    ),
  );

  // ---- Column dictionary ----

  const notes = config.qualityNotes ?? [];
  const hasNotes = notes.length > 0;
  const headings = ['Label', 'Original header', 'Type', 'Records with no value', 'Different values', 'Longest value'];
  if (hasNotes) headings.push('Notes');

  const longestCell = (entry) => {
    const { length, row, title } = entry.maxLength;
    if (!length || row === null || row === undefined) return 'No values';
    return [`${plural(length, 'character', 'characters')} in data row ${row} `, titleNote(title ?? '')];
  };

  const dictionaryRows = store.columns.map((col) => {
    const entry = report.columns[col.key];
    const cells = [
      h('th', { scope: 'row', class: 'cell', 'data-label': headings[0] }, col.label),
      h('td', { class: 'cell', 'data-label': headings[1], lang: langOf(col) }, col.header),
      h('td', { class: 'cell', 'data-label': headings[2] }, col.type),
      h('td', { class: 'cell', 'data-label': headings[3] }, missingText(entry.missing, total)),
      h('td', { class: 'cell', 'data-label': headings[4] }, count(entry.distinct)),
      h('td', { class: 'cell', 'data-label': headings[5] }, longestCell(entry)),
    ];
    if (hasNotes) {
      const mine = notes.filter((note) => note.about === col.key);
      cells.push(h('td', { class: 'cell', 'data-label': headings[6] }, mine.map((note) => h('p', { class: 'data-note' }, note.text))));
    }
    return h('tr', cells);
  });

  const dictionary = section(
    'columns', 'Column dictionary',
    h('p', 'Each column of the CSV, with the English label this site uses and the original header. Counts come from the build.'),
    h(
      'table', { class: 'dictionary-table', 'aria-labelledby': 'data-columns-heading' },
      h('thead', h('tr', headings.map((text) => h('th', { scope: 'col' }, text)))),
      h('tbody', dictionaryRows),
    ),
  );

  // ---- Exact duplicate rows ----

  const duplicates = report.duplicates;
  const duplicateSection = section(
    'duplicates', 'Exact duplicate rows',
    duplicates.length === 0
      ? h('p', 'No exact duplicate rows.')
      : [
        h('p', `${plural(duplicates.length, 'set', 'sets')} of identical rows. Every row is kept and shown in the archive.`),
        h('ul', { class: 'data-list' }, duplicates.map((group) => h(
          'li',
          `Data ${rowList(group.rows)}: identical `,
          titleNote(group.title ?? ''),
        ))),
      ],
  );

  // ---- Rows with no title ----

  const emptyTitleRows = report.emptyTitleRows;
  const subtitles = store.columns.filter((c) => c.role === 'subtitle');
  /** "(City: TIENTSIN; Frequency (kHz): 920)": what else the row says, so it can be told apart. */
  const rowDetail = (rowNumber) => {
    const parts = [];
    for (const col of subtitles) {
      const text = store.cell(rowNumber - 1, col.key);
      if (text !== '') parts.push([`${col.label}: `, h('span', { lang: langOf(col) }, text)]);
    }
    if (parts.length === 0) return null;
    const joined = [];
    parts.forEach((part, i) => { if (i > 0) joined.push('; '); joined.push(part); });
    return [' (', joined, ')'];
  };
  const emptyTitleSection = section(
    'untitled', 'Rows with no title',
    emptyTitleRows.length === 0
      ? h('p', `Every row has a value in "${titleColumn.label}", the column that names each record.`)
      : [
        h('p', `${plural(emptyTitleRows.length, 'row has', 'rows have')} no value in "${titleColumn.label}", the column that names each record. They are kept and shown in the archive.`),
        h('ul', { class: 'data-list' }, emptyTitleRows.map((item) => h('li', `Data row ${item.row}`, rowDetail(item.row)))),
      ],
  );

  // ---- Non-ASCII characters in columns declared ASCII-only ----

  const nonAscii = Object.entries(report.nonAscii ?? {});
  const nonAsciiSection = nonAscii.length === 0 ? null : section(
    'non-ascii', 'Non-ASCII characters',
    h('p', 'These columns are expected to hold only ASCII characters. The rows that hold other characters are listed here. They are shown as they are in the CSV.'),
    h('ul', { class: 'data-list' }, nonAscii.map(([key, item]) => {
      const col = store.column.get(key);
      const label = col ? col.label : key;
      const found = item.count === 0
        ? 'No rows have non-ASCII characters.'
        : `${plural(item.count, 'row has', 'rows have')} non-ASCII characters: data ${rowList(item.rows)}.`;
      return h('li', `${label}: ${found}`);
    })),
  );

  return {
    title: 'Data and sources',
    node: h(
      'article', { class: 'data-view' },
      h('h2', 'Data and sources'),
      h('p', 'Every row of the original CSV is in this archive, and every value is shown as supplied.'),
      citation,
      facts,
      dictionary,
      duplicateSection,
      emptyTitleSection,
      nonAsciiSection,
    ),
  };
}
