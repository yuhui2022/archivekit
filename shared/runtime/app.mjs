// Application entry and router (design sections 6.1, 6.2, 6.5 and 6.6; requirements 6, 8.2, 9.1).
//
// The page shell (index.html) loads this file as a module. It
//   1. shows "Loading the archive." and loads data/records.json and data/meta.json,
//   2. shows a plain error that names the failing file when that fails,
//   3. fills the footer: the citation as written in the config, and three links,
//   4. reads the page address with urlstate.mjs and mounts the matching view,
//   5. follows `hashchange`, and moves keyboard focus when the visitor opens a
//      record or the Data page.
//
// Everything is created with h() from dom.mjs, so data only ever enters the page as text.
// All URLs are relative, so the site works under any sub-path.
//
// View contract. Each file in views/ exports `mount(context)` and returns
//   { node, update?(route), destroy?(), focus? }
//   node       the element to show in <main>.
//   update     optional. Called with the new route when only the route changed and the view
//              is the same (for example a new search text on the list view). The view keeps
//              its own elements, so the search box is never replaced. Without `update`, the
//              view is mounted again.
//   destroy    optional. Called before the view is replaced.
//   focus      optional. The element to focus after the view is shown. Without it, the
//              router focuses the first <h2> of the record and Data views, and leaves focus
//              alone for the list view.
//   title      optional text, read after mount and after every update. The router sets the
//              page title to "<title> - <archive title>", or to the archive title alone.
// The context is { store, h, doc, win, route, navigate, cameFromRecord }:
//   navigate(route, { replace })  writes the address. `replace: true` replaces the current
//                                  history entry. Use it for typing in the search box, so a
//                                  history entry is not added for every keystroke.
//   cameFromRecord                 the record number the visitor just left, when this is the
//                                  list view they came back to, else null.

import { loadStore, DATA_FOLDER } from './store.mjs';
import { parse, serialize, schemaFrom } from './urlstate.mjs';
import { makeH, clear } from './dom.mjs';
import * as listView from './views/list.mjs';
import * as recordView from './views/record.mjs';
import * as dataView from './views/data.mjs';

export const VIEWS = { list: listView, record: recordView, data: dataView };
export { DATA_FOLDER };
const LANDING_PAGE = '../../';

// ---------------------------------------------------------------------------
// Messages

/** Plain text for an error. A StoreError already starts with the name of the file. */
const describe = (error) => (error && typeof error.message === 'string' && error.message !== '' ? error.message : String(error));

function showLoading(main, h) {
  clear(main);
  main.appendChild(h('p', { id: 'loading', role: 'status' }, 'Loading the archive.'));
}

function showLoadError(main, h, error) {
  clear(main);
  main.appendChild(h(
    'div', { role: 'alert' },
    h('h2', 'The archive could not be loaded'),
    h('p', describe(error)),
    h('p', h('a', { href: LANDING_PAGE }, 'All archives')),
  ));
}

function showViewError(main, h, error) {
  clear(main);
  main.appendChild(h(
    'div', { role: 'alert' },
    h('h2', 'This page could not be shown'),
    h('p', describe(error)),
    h('p', h('a', { href: '#/' }, 'Back to the list')),
  ));
}

// ---------------------------------------------------------------------------
// Footer

/**
 * Fill the footer. The citation is the text of `source.citation` exactly as in the config.
 * @param {Element} footer
 * @param {Function} h
 * @param {{ id: string, source: { citation: string } }} config
 */
export function renderFooter(footer, h, config) {
  clear(footer);
  footer.appendChild(h('p', { class: 'citation' }, config.source.citation));
  footer.appendChild(h(
    'ul', { class: 'footer-links' },
    h('li', h('a', { href: '#/data' }, 'Data and sources')),
    h('li', h('a', { href: `${DATA_FOLDER}${config.id}.csv`, download: true }, 'Download the original CSV')),
    h('li', h('a', { href: LANDING_PAGE }, 'All archives')),
  ));
}

// ---------------------------------------------------------------------------
// Router

/**
 * @param {object} options
 * @param {object} options.store     From buildStore.
 * @param {Document} options.doc
 * @param {Window} options.win       Needs `location.hash`, `history.replaceState` and `addEventListener`.
 * @param {Element} options.main     The element the views are shown in.
 * @param {object} [options.views]   { list, record, data }, each with `mount`.
 */
export function createRouter({ store, doc, win, main, views = VIEWS }) {
  const h = makeH(doc);
  const schema = schemaFrom(store);
  let current = null; // { view, instance, route }
  let shown = false; // false until the first view is on the page, so the first view does not take focus

  // The tab title names the archive, and the view when it has a name of its own:
  // "Data and sources - <archive title>", or the title of the open record.
  const siteTitle = store.config.title;
  function setTitle(viewTitle) {
    doc.title = typeof viewTitle === 'string' && viewTitle !== '' ? `${viewTitle} - ${siteTitle}` : siteTitle;
  }

  function navigate(route, { replace = false } = {}) {
    const hash = serialize(route);
    if (replace) {
      win.history.replaceState(null, '', hash);
      handle();
    } else {
      win.location.hash = hash; // the browser then fires `hashchange`
    }
  }

  function focusAfterMount(route, instance) {
    let target = instance.focus ?? null;
    if (!target && (route.view === 'record' || route.view === 'data')) target = instance.node.querySelector('h2');
    if (!target) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
  }

  function handle() {
    const route = parse(win.location.hash, schema);
    const previous = current;

    // Same view, and the view can take a new route: update it and keep its elements.
    if (previous && previous.view === route.view && typeof previous.instance.update === 'function') {
      previous.route = route;
      try {
        previous.instance.update(route);
        setTitle(previous.instance.title);
      } catch (error) {
        current = null;
        showViewError(main, h, error);
        setTitle('This page could not be shown');
      }
      return;
    }

    if (previous && typeof previous.instance.destroy === 'function') {
      try {
        previous.instance.destroy();
      } catch {
        // A view that fails while it is removed must not stop the next view from showing.
      }
    }
    current = null;

    const cameFromRecord = previous && previous.view === 'record' && route.view === 'list' ? previous.route.record : null;
    const context = { store, h, doc, win, route, navigate, cameFromRecord };
    let instance;
    try {
      instance = views[route.view].mount(context);
    } catch (error) {
      showViewError(main, h, error);
      setTitle('This page could not be shown');
      shown = true;
      return;
    }
    clear(main);
    main.appendChild(instance.node);
    current = { view: route.view, instance, route };
    setTitle(instance.title);
    if (shown) focusAfterMount(route, instance);
    shown = true;
  }

  return { handle, navigate };
}

// ---------------------------------------------------------------------------
// Start

/**
 * Load the data and start the router.
 * Returns { store, router }, or null when the data could not be loaded.
 */
export async function start({
  doc = globalThis.document,
  win = globalThis.window,
  fetchImpl = (url) => globalThis.fetch(url),
  views = VIEWS,
  dataFolder = DATA_FOLDER,
} = {}) {
  const h = makeH(doc);
  const main = doc.getElementById('main');
  const footer = doc.getElementById('footer');

  // The skip link points at #main, which is also how the router reads addresses. Handle the
  // click here, so the address does not change and the search and filters are not lost.
  const skip = doc.getElementById('skip-link');
  if (skip) {
    skip.addEventListener('click', (event) => {
      event.preventDefault();
      main.focus();
    });
  }

  showLoading(main, h);
  let store;
  try {
    store = await loadStore(dataFolder, fetchImpl);
  } catch (error) {
    showLoadError(main, h, error);
    return null;
  }

  renderFooter(footer, h, store.config);
  const router = createRouter({ store, doc, win, main, views });
  win.addEventListener('hashchange', () => router.handle());
  router.handle();
  return { store, router };
}

// In a browser the shell starts the app. Tests import this file in Node, where there is no document.
if (typeof document !== 'undefined' && typeof window !== 'undefined' && document.getElementById('main')) {
  start();
}
