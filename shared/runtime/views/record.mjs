// The record view (task 2.8; requirements 5.3 to 5.6, 9.1, 9.4; design 6.2 and 6.6).
//
// One record, with every column of the config: its English label and its value as stored.
//
//   - A missing value is the text "not listed", never a blank and never 0 (5.4).
//   - A line break inside a value is shown as a line break, with CSS `white-space: pre-line`.
//     The stored text is not changed (9.1).
//   - `lang` comes from the column config, so Chinese text is read in the right language (9.4).
//   - A gloss from the config is shown after its value, in its own element, and is never
//     part of the value.
//   - The dataset citation from the config is shown as written (5.6).
//   - "Back to results" goes to the list address with the same search, filters, sort and
//     page that this record address carried, so the visitor lands on the view they left.
//     The list view then focuses the row they came from.
//   - A record number outside 1 to N, or no number at all, shows "Record not found" (design 6.2).
//
// The record number is the data row number, 1-based, with the header row not counted. It is
// the same number the Data page uses for duplicates and the longest value.
//
// The view gives the router a `title`: the value of the title column, or "Record N" when that
// is missing, or "Record not found". The router adds the archive title.

import { serialize } from '../urlstate.mjs';
import { NOT_LISTED } from './list-model.mjs';

/** Text for a stored value, as nodes: "not listed" for an empty one, else the text and any gloss. */
function valueNodes(h, col, text) {
  if (text === '') return [h('span', { class: 'not-listed' }, NOT_LISTED)];
  const glosses = col.glosses ?? {};
  const nodes = [text];
  if (Object.hasOwn(glosses, text)) nodes.push(' ', h('span', { class: 'gloss' }, `(${glosses[text]})`));
  return nodes;
}

export function mount(context) {
  const { store, h, route } = context;
  const config = store.config;
  const back = serialize({ view: 'list', state: route.state });
  const backLink = h('p', { class: 'back' }, h('a', { class: 'back-link', href: back }, 'Back to results'));

  const number = route.record;
  if (number === null || number < 1 || number > store.n) {
    const reason = number === null
      ? 'This address has no record number.'
      : `This archive has no record number ${number}.`;
    const range = store.n === 0 ? 'This archive has no records.' : `Record numbers run from 1 to ${store.n}.`;
    return {
      title: 'Record not found',
      node: h(
        'article', { class: 'record-view' },
        backLink,
        h('h2', 'Record not found'),
        h('p', `${reason} ${range}`),
      ),
    };
  }

  const row = number - 1;
  const titleColumn = store.columns.find((c) => c.role === 'title');
  const titleText = store.cell(row, titleColumn.key);
  const heading = titleText === '' ? `Record ${number}` : titleText;
  const langOf = (col) => (col.lang && col.lang !== 'en' ? col.lang : null);

  const fields = store.columns.map((col) => {
    const text = store.cell(row, col.key);
    return h(
      'div', { class: 'record-field' },
      h('dt', { class: 'record-label' }, col.label),
      h('dd', { class: 'record-value multiline', lang: text === '' ? null : langOf(col) }, valueNodes(h, col, text)),
    );
  });

  return {
    title: heading,
    node: h(
      'article', { class: 'record-view' },
      backLink,
      h('h2', { lang: titleText === '' ? null : langOf(titleColumn) }, heading),
      h('p', { class: 'record-position' }, `Data row ${number} of ${store.n}`),
      h('dl', { class: 'record-fields' }, fields),
      h(
        'section', { class: 'record-citation', 'aria-labelledby': 'record-citation-heading' },
        h('h3', { id: 'record-citation-heading' }, 'Citation'),
        h('p', config.source.citation),
      ),
    ),
  };
}
