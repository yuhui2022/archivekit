// The list view (task 2.7; requirements 3.1, 3.6, 4.1 to 4.8, 5.1, 5.2, 5.4, 9.1; design 6.4 to 6.6).
//
// Search box, filters, result count, results table and pager.
// The rules that decide what to show are in list-model.mjs. This file builds the page.
//
// What is created once and never replaced, so keyboard focus and typing are not lost:
//   the search box, every facet find box, every range box, the facet checkboxes.
// What is replaced on each change: the results table, the empty state and the pager.
// Facet counts, checked boxes and range values are updated in place.
//
// The route holds the whole state. Typing in the search box or a range box replaces the
// current history entry (one entry, not one per keystroke). A click on a facet value, a sort
// button, a pager link or "not listed only" adds an entry, so Back undoes it.

import { run, parseTerms, QueryError } from '../query.mjs';
import { effectiveSort } from '../sort.mjs';
import { fitPage, serialize } from '../urlstate.mjs';
import { clear } from '../dom.mjs';
import {
  FACET_LIMIT, NOT_LISTED, countText, describeFilters, facetLabel, hasActiveFilters, makeHighlighter,
  numberExtent, pageInfo, parseNumberInput, visibleFacetValues, withFacetValue, withPage, withQuery,
  withRange, withSortClick, withoutFilters,
} from './list-model.mjs';

export const DEBOUNCE_MS = 50;
const WIDE_SCREEN = '(min-width: 900px)';

/** The help under the search box. A quoted phrase is an exact substring, spaces as typed (owner-approved wording). */
export const SEARCH_HELP =
  'Type words to find records that contain all of them. '
  + 'Put quotes around words to find that exact text, for example "red apple". '
  + 'A quoted phrase is matched letter for letter, with its spaces as typed, so it can also match inside a longer word.';

const DOWN = '\u25BC';
const UP = '\u25B2';

export function mount(context) {
  const { store, h, doc, navigate } = context;
  const win = context.win ?? null;
  let route = context.route;
  const config = store.config;
  const pageSize = config.ui.pageSize;
  const titleColumn = store.columns.find((c) => c.role === 'title');
  const shownColumns = [titleColumn, ...store.columns.filter((c) => c.role === 'subtitle')];
  const cleanups = [];
  let timer = null;
  let pendingFocus = null; // 'results' or 'sort:<key>': what to focus after the next render
  const recordLinks = new Map(); // record number -> link, for the row the visitor just came back from

  const langOf = (col) => (col.lang && col.lang !== 'en' ? col.lang : null);

  /** Go to a new state. `focus` names what to focus once the page has been redrawn. */
  function go(state, { replace = false, focus = null } = {}) {
    pendingFocus = focus;
    // Keep the state just sent as this view's own current state, at once. A browser changes the address
    // now and fires `hashchange` a moment later. If the search timer (or a range timer) fires in that gap,
    // it builds its address from `route.state`, and with the older state it would write the old filters
    // back and drop this change (task 4.1b). `update()` replaces this with the real route when it arrives.
    route = { ...route, state };
    navigate({ view: 'list', record: null, state }, { replace });
  }

  // ---------------------------------------------------------------------
  // Search box

  // An app may add its own paragraph of help under the Core hint (config `ui.helpText`, task 4.1a).
  // It is inserted as text. Without it the page is exactly what it was.
  const appHelp = typeof config.ui.helpText === 'string' && config.ui.helpText !== '' ? config.ui.helpText : null;

  const searchInput = h('input', {
    type: 'search',
    id: 'search-input',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: config.ui.searchPlaceholder,
    'aria-describedby': appHelp === null ? 'search-help' : 'search-help search-help-app',
  });
  searchInput.value = route.state.q;

  function commitSearch() {
    if (timer !== null) globalThis.clearTimeout(timer);
    timer = null;
    if (searchInput.value === route.state.q) return;
    go(withQuery(route.state, searchInput.value), { replace: true });
  }
  searchInput.addEventListener('input', () => {
    if (timer !== null) globalThis.clearTimeout(timer);
    timer = globalThis.setTimeout(commitSearch, DEBOUNCE_MS);
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commitSearch();
  });

  const searchRegion = h(
    'div', { role: 'search', class: 'search' },
    h('label', { for: 'search-input' }, 'Search'),
    searchInput,
    h('p', { id: 'search-help', class: 'hint' }, SEARCH_HELP),
    appHelp === null ? null : h('p', { id: 'search-help-app', class: 'hint' }, appHelp),
  );

  // ---------------------------------------------------------------------
  // Facets

  function createFacet(col) {
    const facet = store.facets.get(col.key);
    const hasFind = facet.values.length > FACET_LIMIT;
    const glosses = col.glosses ?? {};
    const sticky = new Set();
    const items = new Map(); // value -> { li, input, count }
    let find = '';
    let lowerLabels = null;
    let selected = new Set();
    let counts = null;

    const list = h('ul', { class: 'facet-list' });
    const findInput = hasFind ? h('input', { type: 'search', id: `find-${col.key}`, autocomplete: 'off' }) : null;
    if (findInput) findInput.value = '';
    const fieldset = h(
      'fieldset', { class: 'facet', 'data-key': col.key },
      h('legend', col.label),
      hasFind ? h('label', { class: 'find-label', for: `find-${col.key}` }, `Find in ${col.label}`) : null,
      findInput,
      list,
    );

    function createItem({ value, id }) {
      const input = h('input', { type: 'checkbox' });
      input.checked = false;
      const countEl = h('span', { class: 'facet-count' }, '');
      const lang = langOf(col);
      const label = h(
        'label', { class: 'facet-option' },
        input,
        ' ',
        h('span', { class: value.includes('\n') ? 'facet-value multiline' : 'facet-value', lang }, facetLabel(value)),
        Object.hasOwn(glosses, value) ? [' ', h('span', { class: 'gloss' }, `(${glosses[value]})`)] : null,
        ' ',
        countEl,
      );
      const li = h('li', { class: 'facet-item' }, label);
      input.addEventListener('change', () => {
        const known = facet.lookup.get(value);
        if (known !== undefined) sticky.add(known);
        go(withFacetValue(route.state, col.key, value, input.checked));
      });
      return { li, input, countEl };
    }

    function sync(state, newCounts) {
      selected = new Set(state.facets && Object.hasOwn(state.facets, col.key) ? state.facets[col.key] : []);
      if (newCounts) counts = newCounts;
      if (hasFind && lowerLabels === null) lowerLabels = facet.values.map((v) => facetLabel(v).toLowerCase());
      const wanted = visibleFacetValues({ facet, selected, sticky: [...sticky], find, lowerLabels });

      // Take out what is no longer listed, then put new items in their place. Items that stay
      // are not moved, so a focused checkbox keeps focus.
      const keep = new Set(wanted.map((w) => w.value));
      for (const [value, item] of items) {
        if (!keep.has(value) && item.li.parentNode === list) list.removeChild(item.li);
      }
      let cursor = list.firstChild;
      for (const entry of wanted) {
        let item = items.get(entry.value);
        if (!item) {
          item = createItem(entry);
          items.set(entry.value, item);
        }
        if (cursor === item.li) cursor = cursor.nextSibling;
        else list.insertBefore(item.li, cursor);
      }

      for (const entry of wanted) {
        const item = items.get(entry.value);
        const n = entry.id >= 0 && counts ? counts[entry.id] : 0;
        item.input.checked = selected.has(entry.value);
        item.countEl.textContent = String(n);
        item.li.setAttribute('class', n === 0 ? 'facet-item is-empty' : 'facet-item');
      }
    }

    if (findInput) {
      findInput.addEventListener('input', () => {
        find = findInput.value;
        sticky.clear();
        sync(route.state, null);
      });
    }
    return { fieldset, sync, resetFind() { find = ''; sticky.clear(); if (findInput) findInput.value = ''; } };
  }

  // ---------------------------------------------------------------------
  // Range filters

  function createRange(col) {
    const extent = numberExtent(store.numbers.get(col.key));
    const minInput = h('input', { type: 'text', inputmode: 'decimal', id: `range-${col.key}-min`, autocomplete: 'off' });
    const maxInput = h('input', { type: 'text', inputmode: 'decimal', id: `range-${col.key}-max`, autocomplete: 'off' });
    const missingInput = h('input', { type: 'checkbox', id: `range-${col.key}-missing` });
    minInput.value = '';
    maxInput.value = '';
    missingInput.checked = false;
    const message = h('p', { class: 'field-error', id: `range-${col.key}-error` }, '');
    let rangeTimer = null;

    const fieldset = h(
      'fieldset', { class: 'range', 'data-key': col.key },
      h('legend', col.label),
      h('p', { class: 'hint' }, extent ? `In the data: ${extent.min} to ${extent.max}.` : 'No values in the data.'),
      h('div', { class: 'range-boxes' },
        h('label', { for: `range-${col.key}-min` }, 'From'), minInput,
        h('label', { for: `range-${col.key}-max` }, 'To'), maxInput),
      h('label', { class: 'range-missing', for: `range-${col.key}-missing` }, missingInput, ' Not listed only'),
      message,
    );

    function mark(input, bad) {
      if (bad) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }

    function commit() {
      if (rangeTimer !== null) globalThis.clearTimeout(rangeTimer);
      rangeTimer = null;
      const lo = parseNumberInput(minInput.value);
      const hi = parseNumberInput(maxInput.value);
      mark(minInput, lo.error);
      mark(maxInput, hi.error);
      if (lo.error || hi.error) {
        message.textContent = `Enter a number such as 1500 or -3.5 in ${[lo.error ? 'From' : null, hi.error ? 'To' : null].filter(Boolean).join(' and ')}.`;
        return; // the address keeps the last good range
      }
      message.textContent = '';
      const range = {};
      if (lo.value !== null) range.min = lo.value;
      if (hi.value !== null) range.max = hi.value;
      const current = route.state.ranges && Object.hasOwn(route.state.ranges, col.key) ? route.state.ranges[col.key] : {};
      if ((current.min ?? null) === (range.min ?? null) && (current.max ?? null) === (range.max ?? null) && !current.missing) return;
      go(withRange(route.state, col.key, range), { replace: true });
    }
    for (const input of [minInput, maxInput]) {
      input.addEventListener('input', () => {
        if (rangeTimer !== null) globalThis.clearTimeout(rangeTimer);
        rangeTimer = globalThis.setTimeout(commit, DEBOUNCE_MS);
      });
      input.addEventListener('change', commit);
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') commit(); });
    }
    missingInput.addEventListener('change', () => {
      go(withRange(route.state, col.key, missingInput.checked ? { missing: true } : null));
    });
    cleanups.push(() => { if (rangeTimer !== null) globalThis.clearTimeout(rangeTimer); });

    // Show the state in the boxes. A box the visitor is typing in keeps its text when it
    // already means the same number ("0042" and 42).
    function sync(state) {
      const range = state.ranges && Object.hasOwn(state.ranges, col.key) ? state.ranges[col.key] : {};
      const missing = range.missing === true;
      missingInput.checked = missing;
      minInput.disabled = missing;
      maxInput.disabled = missing;
      // Leave the boxes alone while an edit is waiting to be committed, or the visitor's typing is lost.
      const show = (input, value) => {
        const typed = parseNumberInput(input.value);
        if (missing || value === undefined) {
          // No bound: empty the box, except text the visitor typed that is not a number yet.
          if (input.value !== '' && (missing || !typed.error)) input.value = '';
        } else if (typed.value !== value) {
          input.value = String(value);
        }
      };
      if (rangeTimer === null) {
        show(minInput, range.min);
        show(maxInput, range.max);
      }
      if (missing) {
        mark(minInput, false);
        mark(maxInput, false);
        message.textContent = '';
      }
    }
    return { fieldset, sync };
  }

  // ---------------------------------------------------------------------
  // Filter panel

  const facetPanels = [];
  const rangePanels = [];
  const filterParts = [];
  for (const col of store.columns) {
    if (col.filter === 'facet') {
      const panel = createFacet(col);
      facetPanels.push({ col, panel });
      filterParts.push(panel.fieldset);
    } else if (col.filter === 'range') {
      const panel = createRange(col);
      rangePanels.push({ col, panel });
      filterParts.push(panel.fieldset);
    }
  }

  const clearButton = h('button', { type: 'button', class: 'clear-all' }, 'Clear search and filters');
  clearButton.disabled = true;
  function clearAll() {
    for (const { panel } of facetPanels) panel.resetFind();
    go(withoutFilters(route.state));
    searchInput.focus();
  }
  clearButton.addEventListener('click', clearAll);

  const filters = h(
    'details', { class: 'filters', open: true },
    h('summary', 'Filters'),
    filterParts,
    h('div', { class: 'filter-actions' }, clearButton),
  );
  // From 900 px wide the filters sit open in a column. Below that they start closed.
  if (win && typeof win.matchMedia === 'function') {
    const query = win.matchMedia(WIDE_SCREEN);
    filters.open = query.matches;
    if (typeof query.addEventListener === 'function') {
      const onChange = (event) => { filters.open = event.matches; };
      query.addEventListener('change', onChange);
      cleanups.push(() => query.removeEventListener('change', onChange));
    }
  }
  if (filterParts.length === 0) filters.setAttribute('hidden', '');

  // ---------------------------------------------------------------------
  // Results

  const resultsHeading = h('h3', { id: 'results-heading', tabindex: '-1' }, 'Results');
  const status = h('p', { class: 'result-count', role: 'status' }, '');
  const tableRegion = h('div', { class: 'table-region' });
  const pagerRegion = h('div', { class: 'pager-region' });
  const results = h('section', { class: 'results', 'aria-labelledby': 'results-heading' }, resultsHeading, status, tableRegion, pagerRegion);

  function valueNodes(col, text, highlight) {
    const nodes = [];
    if (text === '') {
      nodes.push(h('span', { class: 'not-listed' }, NOT_LISTED));
    } else if (col.search) {
      for (const part of highlight(text)) nodes.push(part.match ? h('mark', part.text) : part.text);
    } else {
      nodes.push(text);
    }
    const glosses = col.glosses ?? {};
    if (text !== '' && Object.hasOwn(glosses, text)) nodes.push(' ', h('span', { class: 'gloss' }, `(${glosses[text]})`));
    return nodes;
  }

  function sortHeader(col, applied) {
    if (!col.sort) return { th: h('th', { scope: 'col' }, col.label), button: null };
    const active = applied && applied.key === col.key;
    const button = h(
      'button', { type: 'button', class: 'sort-button' },
      col.label,
      active ? h('span', { class: 'sort-indicator', 'aria-hidden': 'true' }, applied.dir === 'desc' ? DOWN : UP) : null,
    );
    button.addEventListener('click', () => go(withSortClick(route.state, applied, col.key), { focus: `sort:${col.key}` }));
    const th = h('th', { scope: 'col', 'aria-sort': active ? (applied.dir === 'desc' ? 'descending' : 'ascending') : null }, button);
    return { th, button };
  }

  function buildTable(state, ids, applied, highlight, page) {
    const sortButtons = new Map();
    const headCells = shownColumns.map((col) => {
      const { th, button } = sortHeader(col, applied);
      if (button) sortButtons.set(col.key, button);
      return th;
    });

    recordLinks.clear();
    const start = (page - 1) * pageSize;
    const rows = [];
    for (let i = start; i < Math.min(ids.length, start + pageSize); i++) {
      const id = ids[i];
      const recordNumber = id + 1;
      const cells = shownColumns.map((col, c) => {
        const text = store.cell(id, col.key);
        const lang = langOf(col);
        if (c === 0) {
          const link = h(
            'a',
            { href: serialize({ view: 'record', record: recordNumber, state: { ...state, page } }), lang },
            valueNodes(col, text, highlight),
            text === '' ? h('span', { class: 'visually-hidden' }, ` (row ${recordNumber})`) : null,
          );
          recordLinks.set(recordNumber, link);
          return h('td', { class: 'cell', 'data-label': col.label }, link);
        }
        return h('td', { class: 'cell', 'data-label': col.label, lang }, valueNodes(col, text, highlight));
      });
      rows.push(h('tr', cells));
    }
    const table = h(
      'table', { class: 'results-table' },
      h('caption', { class: 'visually-hidden' }, 'Search results'),
      h('thead', h('tr', headCells)),
      h('tbody', rows),
    );
    return { table, sortButtons };
  }

  function buildPager(state, total, page) {
    const info = pageInfo(page, total, pageSize);
    if (info.pages <= 1) return null;
    const link = (label, target) => {
      if (target < 1 || target > info.pages || target === page) {
        return h('span', { class: 'pager-link is-disabled', 'aria-disabled': 'true' }, label);
      }
      const a = h('a', { class: 'pager-link', href: serialize({ view: 'list', state: withPage(state, target) }) }, label);
      a.addEventListener('click', (event) => {
        // A click that opens a new tab or window leaves this page alone, so focus must not move.
        if (event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        pendingFocus = 'results';
      });
      return a;
    };
    return h(
      'nav', { class: 'pager', 'aria-label': 'Pages' },
      link('First', 1),
      link('Previous', page - 1),
      h('span', { class: 'pager-position' }, `Page ${info.page} of ${info.pages}, records ${info.first} to ${info.last}`),
      link('Next', page + 1),
      link('Last', info.pages),
    );
  }

  function buildEmptyState(state) {
    const lines = describeFilters(store, state);
    if (lines.length === 0) return h('div', { class: 'empty-state' }, h('p', 'This archive has no records.'));
    const button = h('button', { type: 'button', class: 'clear-all' }, 'Clear search and filters');
    button.addEventListener('click', clearAll);
    return h(
      'div', { class: 'empty-state' },
      h('p', 'No record matches these filters.'),
      h('p', 'Active filters:'),
      h('ul', { class: 'active-filters' }, lines.map((line) => h('li', line))),
      button,
    );
  }

  // ---------------------------------------------------------------------
  // Drawing

  function render() {
    const state = route.state;
    let result = null;
    let failure = null;
    try {
      result = run(store, state);
    } catch (error) {
      if (!(error instanceof QueryError)) throw error;
      failure = error;
    }

    // What to focus after this draw. Read once, so a draw that stops early cannot leave it set.
    const focusTarget = pendingFocus;
    pendingFocus = null;

    // Controls. After an error the facets keep their last counts.
    if (searchInput.value !== state.q && timer === null) searchInput.value = state.q;
    for (const { col, panel } of facetPanels) panel.sync(state, result ? result.facetCounts.get(col.key) : null);
    for (const { panel } of rangePanels) panel.sync(state);
    clearButton.disabled = !hasActiveFilters(state);

    // Results
    clear(tableRegion);
    clear(pagerRegion);
    if (failure) {
      status.textContent = failure.message;
      return;
    }
    const filtered = hasActiveFilters(state);
    status.textContent = countText(result.total, store.n, filtered);
    if (result.total === 0) {
      recordLinks.clear();
      tableRegion.appendChild(buildEmptyState(state));
      return;
    }
    const page = fitPage(state.page, result.total, pageSize);
    const highlight = makeHighlighter(parseTerms(state.q));
    const { table, sortButtons } = buildTable(state, result.ids, effectiveSort(store, state.sort), highlight, page);
    tableRegion.appendChild(table);
    const pager = buildPager(state, result.total, page);
    if (pager) pagerRegion.appendChild(pager);

    if (focusTarget === 'results') resultsHeading.focus();
    else if (typeof focusTarget === 'string' && focusTarget.startsWith('sort:')) {
      const button = sortButtons.get(focusTarget.slice(5));
      if (button) button.focus();
    }
  }

  const node = h(
    'section', { class: 'list-view' },
    h('h2', 'Records'),
    searchRegion,
    filters,
    results,
  );

  render();

  return {
    node,
    // The row the visitor came back from, when it is on this page.
    focus: context.cameFromRecord !== null && context.cameFromRecord !== undefined
      ? recordLinks.get(context.cameFromRecord) ?? null
      : null,
    update(next) {
      route = next;
      render();
    },
    destroy() {
      if (timer !== null) globalThis.clearTimeout(timer);
      timer = null;
      for (const cleanup of cleanups) cleanup();
    },
  };
}
