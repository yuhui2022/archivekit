import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, renderFooter, createRouter, VIEWS } from '../runtime/app.mjs';
import { buildStore } from '../runtime/store.mjs';
import { makeH } from '../runtime/dom.mjs';
import { makeDocument, makeWindow, toHtml } from './helpers/dom-stub.mjs';
import { thirdArchive } from './helpers/third-archive.mjs';

const CITATION = 'Source: ArchiveKit test fixture. Not real data.';

// A fetch that serves the fixture's two data files. `override` replaces or removes a file.
function fixtureFetch(override = {}) {
  const { records, meta } = thirdArchive();
  const files = {
    'data/records.json': JSON.stringify(records),
    'data/meta.json': JSON.stringify(meta),
    ...override,
  };
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const body = files[url];
    if (body instanceof Error) throw body;
    if (body === undefined) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => body };
  };
  return { fetchImpl, calls };
}

// Views that record what the router does with them.
function spyViews(log = []) {
  const make = (name, { withUpdate = false, withFocus = false } = {}) => ({
    mount(context) {
      log.push({ event: 'mount', view: name, route: context.route, cameFromRecord: context.cameFromRecord });
      const { h } = context;
      const heading = h('h2', `${name} heading`);
      const link = h('a', { href: '#/' }, 'link');
      const node = h('section', { 'data-view': name }, heading, link);
      const instance = {
        node,
        destroy() { log.push({ event: 'destroy', view: name }); },
      };
      if (withUpdate) {
        instance.update = (route) => log.push({ event: 'update', view: name, route });
      }
      if (withFocus) instance.focus = link;
      instance.context = context;
      log.push({ event: 'instance', view: name, instance });
      return instance;
    },
  });
  return {
    log,
    views: { list: make('list', { withUpdate: true }), record: make('record'), data: make('data') },
    makeFocusing: () => ({ list: make('list', { withUpdate: true, withFocus: true }), record: make('record'), data: make('data') }),
  };
}

const events = (log, kind) => log.filter((e) => e.event === kind);
const lastInstance = (log, view) => events(log, 'instance').filter((e) => e.view === view).at(-1).instance;

async function begin({ hash = '', views, fetchOverride, ...rest } = {}) {
  const doc = makeDocument();
  const win = makeWindow(hash);
  const spy = spyViews();
  const { fetchImpl, calls } = fixtureFetch(fetchOverride);
  const app = await start({ doc, win, fetchImpl, views: views ?? spy.views, ...rest });
  return { doc, win, app, spy, calls, main: doc.getElementById('main'), footer: doc.getElementById('footer') };
}

// ---- loading ----

test('start: shows a loading status while the data loads, then the first view, with no focus move', async () => {
  const doc = makeDocument();
  const win = makeWindow('');
  const spy = spyViews();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { fetchImpl } = fixtureFetch();
  const slow = async (url) => { await gate; return fetchImpl(url); };
  const pending = start({ doc, win, fetchImpl: slow, views: spy.views });
  const main = doc.getElementById('main');
  assert.equal(toHtml(main), '<main id="main" tabindex="-1"><p id="loading" role="status">Loading the archive.</p></main>');
  release();
  const app = await pending;
  assert.ok(app);
  assert.equal(main.querySelector('p'), null);
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'list');
  assert.equal(doc.activeElement, null);
});

test('start: reads data/records.json and data/meta.json', async () => {
  const { calls } = await begin();
  assert.deepEqual(calls.sort(), ['data/meta.json', 'data/records.json']);
});

test('start: removes what was in <main> before, such as the no-script text', async () => {
  const doc = makeDocument();
  const main = doc.getElementById('main');
  main.appendChild(doc.createTextNode('This archive needs JavaScript'));
  const { fetchImpl } = fixtureFetch();
  await start({ doc, win: makeWindow(''), fetchImpl, views: spyViews().views });
  assert.ok(!main.textContent.includes('needs JavaScript'));
});

// ---- load errors ----

for (const [name, override, file, pattern] of [
  ['a missing meta.json', { 'data/meta.json': undefined }, 'meta.json', /HTTP 404/],
  ['a missing records.json', { 'data/records.json': undefined }, 'records.json', /HTTP 404/],
  ['invalid JSON in records.json', { 'data/records.json': '{"v":1,' }, 'records.json', /not valid JSON/],
  ['a network failure', { 'data/meta.json': new Error('offline') }, 'meta.json', /offline/],
  ['records.json in another version', { 'data/records.json': '{"v":9,"headers":[],"rows":[]}' }, 'records.json', /version 9/],
]) {
  test(`start: ${name} shows an alert that names ${file}`, async () => {
    const { app, main, footer, win, spy } = await begin({ fetchOverride: override });
    assert.equal(app, null);
    const alert = main.querySelector('div');
    assert.equal(alert.getAttribute('role'), 'alert');
    assert.ok(alert.textContent.includes(`${file}: `), alert.textContent);
    assert.match(alert.textContent, pattern);
    assert.equal(main.querySelector('h2').textContent, 'The archive could not be loaded');
    assert.equal(main.querySelector('a').getAttribute('href'), '../../');
    assert.equal(footer.childNodes.length, 0);
    // The router never started, so an address change mounts nothing.
    win.location.hash = '#/data';
    assert.equal(spy.log.length, 0);
  });
}

// ---- footer ----

test('footer: the citation is the config text, and there are three links', async () => {
  const { footer } = await begin();
  const citation = footer.querySelector('p');
  assert.equal(citation.getAttribute('class'), 'citation');
  assert.equal(citation.textContent, CITATION);
  const links = footer.querySelectorAll('a').map((a) => [a.textContent, a.getAttribute('href')]);
  assert.deepEqual(links, [
    ['Data and sources', '#/data'],
    ['Download the original CSV', 'data/third-archive.csv'],
    ['All archives', '../../'],
  ]);
  assert.ok(footer.querySelectorAll('a')[1].hasAttribute('download'));
});

test('footer: a citation with markup characters and Chinese is shown as text, unchanged', () => {
  const doc = makeDocument();
  const footer = doc.getElementById('footer');
  const citation = '<b>Source</b> & 《書名》 "quoted"\nsecond line';
  renderFooter(footer, makeH(doc), { id: 'x', source: { citation } });
  assert.equal(footer.querySelector('p').textContent, citation);
  assert.equal(footer.querySelectorAll('b').length, 0);
});

test('footer: drawing it twice replaces it', () => {
  const doc = makeDocument();
  const footer = doc.getElementById('footer');
  const h = makeH(doc);
  renderFooter(footer, h, { id: 'x', source: { citation: 'one' } });
  renderFooter(footer, h, { id: 'x', source: { citation: 'two' } });
  assert.equal(footer.querySelectorAll('p').length, 1);
  assert.equal(footer.querySelector('p').textContent, 'two');
});

// ---- routes ----

test('router: the first view is chosen by the address', async () => {
  for (const [hash, view] of [['', 'list'], ['#/', 'list'], ['#/data', 'data'], ['#/r/12', 'record'], ['#/nothing', 'list']]) {
    const { main } = await begin({ hash });
    assert.equal(main.querySelector('section').getAttribute('data-view'), view, hash);
  }
});

test('router: the view gets the route, read against the store (unknown keys are dropped)', async () => {
  const { spy } = await begin({ hash: '#/?q=a&f.city=Suzhou&f.nothing=x&r.year=1500..&sort=note:asc&p=3' });
  const { route } = events(spy.log, 'mount')[0];
  assert.equal(route.view, 'list');
  assert.equal(route.state.q, 'a');
  assert.deepEqual(Object.keys(route.state.facets), ['city']);
  assert.deepEqual(route.state.ranges, { year: { min: 1500 } });
  assert.equal(route.state.sort, null);
  assert.equal(route.state.page, 3);
});

test('router: a record address gives the record number, or null when it has none', async () => {
  assert.equal(events((await begin({ hash: '#/r/182' })).spy.log, 'mount')[0].route.record, 182);
  assert.equal(events((await begin({ hash: '#/r/abc' })).spy.log, 'mount')[0].route.record, null);
});

test('router: an address change mounts the new view, and removes the old one', async () => {
  const { win, main, spy } = await begin();
  win.location.hash = '#/data';
  assert.equal(main.querySelectorAll('section').length, 1);
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'data');
  assert.deepEqual(events(spy.log, 'destroy').map((e) => e.view), ['list']);
  win.location.hash = '#/r/3';
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'record');
  assert.deepEqual(events(spy.log, 'destroy').map((e) => e.view), ['list', 'data']);
});

// ---- page title ----

test('title: the archive title alone when a view has no name of its own, and "<view> - <archive>" when it has', async () => {
  const log = [];
  const named = (title) => ({
    mount({ h }) {
      const instance = { node: h('section', h('h2', 'x')), title };
      log.push(instance);
      return instance;
    },
  });
  const views = { list: named(undefined), record: named('Record 7'), data: named('Data and sources') };
  const { win, doc } = await begin({ views });
  assert.equal(doc.title, 'Third archive');
  win.location.hash = '#/data';
  assert.equal(doc.title, 'Data and sources - Third archive');
  win.location.hash = '#/r/7';
  assert.equal(doc.title, 'Record 7 - Third archive');
  win.location.hash = '#/';
  assert.equal(doc.title, 'Third archive');
});

test('title: it is read again after an update, so a view can rename itself', async () => {
  const state = { title: 'one' };
  const views = {
    ...spyViews().views,
    list: {
      mount({ h }) {
        return { node: h('section', h('h2', 'x')), get title() { return state.title; }, update() { state.title = 'two'; } };
      },
    },
  };
  const { win, doc } = await begin({ views });
  assert.equal(doc.title, 'one - Third archive');
  win.location.hash = '#/?q=a';
  assert.equal(doc.title, 'two - Third archive');
});

test('title: a view that fails is named in the title, and the next view sets its own', async () => {
  const views = { ...spyViews().views, record: { mount() { throw new Error('x'); } } };
  const { win, doc } = await begin({ views });
  win.location.hash = '#/r/1';
  assert.equal(doc.title, 'This page could not be shown - Third archive');
  win.location.hash = '#/data';
  assert.equal(doc.title, 'Third archive');
});

// ---- focus ----

test('focus: opening a record or the Data page moves focus to its h2', async () => {
  const { win, doc, main } = await begin();
  assert.equal(doc.activeElement, null);
  win.location.hash = '#/data';
  assert.equal(doc.activeElement, main.querySelector('h2'));
  assert.equal(doc.activeElement.getAttribute('tabindex'), '-1');
  assert.equal(doc.activeElement.textContent, 'data heading');
  win.location.hash = '#/r/5';
  assert.equal(doc.activeElement, main.querySelector('h2'));
  assert.equal(doc.activeElement.textContent, 'record heading');
});

test('focus: moving from one record to another focuses the new record\'s h2', async () => {
  const { win, doc, main, spy } = await begin({ hash: '#/r/1' });
  assert.equal(doc.activeElement, null); // the first view never takes focus
  win.location.hash = '#/r/2';
  assert.equal(events(spy.log, 'mount').length, 2);
  assert.equal(doc.activeElement, main.querySelector('h2'));
});

test('focus: the list view keeps focus where it is, unless the view names an element', async () => {
  const plain = await begin({ hash: '#/data' });
  const marker = plain.doc.getElementById('skip-link');
  marker.focus();
  plain.win.location.hash = '#/';
  assert.equal(plain.main.querySelector('section').getAttribute('data-view'), 'list');
  assert.equal(plain.doc.activeElement, marker, 'the router did not move focus');

  const spy = spyViews();
  const named = await begin({ hash: '#/data', views: spy.makeFocusing() });
  named.win.location.hash = '#/';
  assert.equal(named.doc.activeElement, named.main.querySelector('a'));
});

test('focus: the first view shown does not take focus even when it names an element', async () => {
  const spy = spyViews();
  const { doc } = await begin({ views: spy.makeFocusing() });
  assert.equal(doc.activeElement, null);
});

test('focus: the skip link focuses <main> and leaves the address alone', async () => {
  const { doc, win, main } = await begin({ hash: '#/?q=keep' });
  const before = win.entries.slice();
  const event = doc.getElementById('skip-link').dispatch('click');
  assert.equal(event.defaultPrevented, true);
  assert.equal(doc.activeElement, main);
  assert.deepEqual(win.entries, before);
});

// ---- update, replace and history ----

test('update: a change that keeps the same view calls update and keeps the elements', async () => {
  const { win, main, spy } = await begin({ hash: '#/?q=a' });
  const node = main.querySelector('section');
  win.location.hash = '#/?q=ab';
  assert.equal(events(spy.log, 'mount').length, 1);
  assert.equal(events(spy.log, 'update').length, 1);
  assert.equal(events(spy.log, 'update')[0].route.state.q, 'ab');
  assert.equal(main.querySelector('section'), node);
  assert.equal(events(spy.log, 'destroy').length, 0);
});

test('update: a view with no update function is mounted again', async () => {
  const { win, spy } = await begin({ hash: '#/r/1' });
  win.location.hash = '#/r/2';
  assert.equal(events(spy.log, 'mount').length, 2);
  assert.equal(events(spy.log, 'destroy').length, 1);
});

test('navigate: a pushed address adds a history entry and the view updates', async () => {
  const { win, spy } = await begin();
  const { context } = lastInstance(spy.log, 'list');
  context.navigate({ view: 'list', state: { q: 'pi tan', facets: {}, ranges: {}, sort: null, page: 1 } });
  assert.equal(win.entries.length, 2);
  assert.equal(win.location.hash, '#/?q=pi+tan');
  assert.equal(events(spy.log, 'update').at(-1).route.state.q, 'pi tan');
});

test('navigate: replace changes the address without a new history entry, and the view updates', async () => {
  const { win, spy } = await begin();
  const { context } = lastInstance(spy.log, 'list');
  for (const q of ['p', 'pi', 'pi t', 'pi ta', 'pi tan']) {
    context.navigate({ view: 'list', state: { q, facets: {}, ranges: {}, sort: null, page: 1 } }, { replace: true });
  }
  assert.equal(win.entries.length, 1, 'typing adds no history entries');
  assert.equal(win.location.hash, '#/?q=pi+tan');
  assert.equal(events(spy.log, 'update').length, 5);
  assert.equal(events(spy.log, 'update').at(-1).route.state.q, 'pi tan');
  assert.equal(events(spy.log, 'mount').length, 1);
});

test('navigate: opening a record from the list is a pushed address that keeps the list parameters', async () => {
  const { win, spy } = await begin({ hash: '#/?q=a&p=2' });
  const { context } = lastInstance(spy.log, 'list');
  context.navigate({ view: 'record', record: 7, state: context.route.state });
  assert.equal(win.location.hash, '#/r/7?q=a&p=2');
  assert.equal(win.entries.length, 2);
  assert.equal(events(spy.log, 'mount').at(-1).view, 'record');
  assert.equal(events(spy.log, 'mount').at(-1).route.record, 7);
});

test('navigate: the browser back button (an address change) restores the earlier view', async () => {
  const { win, main } = await begin({ hash: '#/?q=a' });
  win.location.hash = '#/r/2?q=a';
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'record');
  win.location.hash = '#/?q=a'; // what Back does
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'list');
});

// ---- coming back from a record ----

test('cameFromRecord: the list view is told which record the visitor just left', async () => {
  const { win, spy } = await begin({ hash: '#/?q=a' });
  assert.equal(events(spy.log, 'mount')[0].cameFromRecord, null);
  win.location.hash = '#/r/42?q=a';
  win.location.hash = '#/?q=a';
  assert.equal(events(spy.log, 'mount').at(-1).view, 'list');
  assert.equal(events(spy.log, 'mount').at(-1).cameFromRecord, 42);
});

test('cameFromRecord: it is null when the visitor came from the Data page or went record to record', async () => {
  const { win, spy } = await begin({ hash: '#/data' });
  win.location.hash = '#/';
  assert.equal(events(spy.log, 'mount').at(-1).cameFromRecord, null);
  win.location.hash = '#/r/1';
  win.location.hash = '#/r/2';
  assert.equal(events(spy.log, 'mount').at(-1).cameFromRecord, null);
  win.location.hash = '#/data';
  win.location.hash = '#/';
  assert.equal(events(spy.log, 'mount').at(-1).cameFromRecord, null);
});

// ---- errors in views ----

test('errors: a view that throws on mount shows an alert, and the next address works', async () => {
  const spy = spyViews();
  const views = { ...spy.views, record: { mount() { throw new Error('record broke'); } } };
  const { win, main } = await begin({ hash: '#/r/1', views });
  const alert = main.querySelector('div');
  assert.equal(alert.getAttribute('role'), 'alert');
  assert.ok(alert.textContent.includes('record broke'));
  assert.equal(main.querySelector('h2').textContent, 'This page could not be shown');
  assert.equal(main.querySelector('a').getAttribute('href'), '#/');
  win.location.hash = '#/data';
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'data');
});

test('errors: a view that throws on update shows an alert, and the next change mounts it again', async () => {
  let mounts = 0;
  const views = {
    ...spyViews().views,
    list: {
      mount({ h }) {
        mounts++;
        return { node: h('section', { 'data-view': 'list' }, h('h2', 'x')), update() { throw new Error('update broke'); } };
      },
    },
  };
  const { win, main } = await begin({ hash: '#/', views });
  win.location.hash = '#/?q=a';
  assert.ok(main.textContent.includes('update broke'));
  win.location.hash = '#/?q=ab';
  assert.equal(mounts, 2);
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'list');
});

test('errors: a view whose destroy throws does not stop the next view', async () => {
  const views = {
    ...spyViews().views,
    list: { mount({ h }) { return { node: h('section', 'list'), destroy() { throw new Error('destroy broke'); } }; } },
  };
  const { win, main } = await begin({ hash: '#/', views });
  win.location.hash = '#/data';
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'data');
});

test('errors: text in an error message is shown as text', async () => {
  const views = { ...spyViews().views, data: { mount() { throw new Error('<img src=x onerror=alert(1)> & more'); } } };
  const { main } = await begin({ hash: '#/data', views });
  assert.equal(main.querySelectorAll('img').length, 0);
  assert.ok(main.textContent.includes('<img src=x onerror=alert(1)> & more'));
});

// ---- the real placeholder views ----

test('the views that ship with the router mount against the fixture store', async () => {
  const doc = makeDocument();
  const win = makeWindow('#/data');
  const { fetchImpl } = fixtureFetch();
  const app = await start({ doc, win, fetchImpl });
  assert.ok(app);
  assert.equal(doc.getElementById('main').querySelector('h2').textContent, 'Data and sources');
  win.location.hash = '#/';
  assert.equal(doc.getElementById('main').querySelector('h2').textContent, 'Records');
  win.location.hash = '#/r/abc';
  assert.ok(doc.getElementById('main').textContent.includes('Record not found'));
  assert.deepEqual(Object.keys(VIEWS), ['list', 'record', 'data']);
});

test('createRouter: can be built on its own with a store', () => {
  const { records, meta } = thirdArchive();
  const store = buildStore(records, meta);
  const doc = makeDocument();
  const win = makeWindow('#/data');
  const main = doc.getElementById('main');
  const router = createRouter({ store, doc, win, main, views: spyViews().views });
  assert.equal(typeof router.handle, 'function');
  assert.equal(typeof router.navigate, 'function');
  router.handle();
  assert.equal(main.querySelector('section').getAttribute('data-view'), 'data');
});
