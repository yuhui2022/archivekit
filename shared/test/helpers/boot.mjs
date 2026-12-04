// Test helper: start the real app (router and views) in the test DOM, over the fixture
// archive or over data a test builds itself. Used by the view tests.
import { start } from '../../runtime/app.mjs';
import { makeDocument, makeWindow } from './dom-stub.mjs';
import { thirdArchive } from './third-archive.mjs';

export const hasClass = (el, name) => (el.getAttribute('class') ?? '').split(/\s+/).includes(name);
export const byClass = (root, name) => root.findAll((el) => hasClass(el, name));
export const byId = (root, id) => root.findAll((el) => el.id === id)[0] ?? null;
export const byRole = (root, role) => root.findAll((el) => el.getAttribute('role') === role);
export const byTag = (root, tag) => root.findAll((el) => el.tagName === tag.toUpperCase());

/** A fetch that serves `records` and `meta` as the two data files. */
export function jsonFetch(records, meta) {
  return async (url) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(url.endsWith('records.json') ? records : meta),
  });
}

/**
 * Start the real app with the real views on the fixture, or on `data` ({ records, meta }).
 * `tweak(meta, records)` may change the data before it is served.
 * @returns {Promise<{ doc, win, app, main, footer }>}
 */
export async function boot({ hash = '', tweak = null, data = null, deferHashchange = false } = {}) {
  const { records, meta } = data ?? thirdArchive();
  if (tweak) tweak(meta, records);
  const doc = makeDocument();
  const win = makeWindow(hash, { deferHashchange });
  const app = await start({ doc, win, fetchImpl: jsonFetch(records, meta) });
  return { doc, win, app, main: doc.getElementById('main'), footer: doc.getElementById('footer') };
}
