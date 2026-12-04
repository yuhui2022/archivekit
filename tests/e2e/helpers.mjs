// Shared by the Playwright specs (tasks 2.12, 3.4 and 4.4).
//
// `test` is Playwright's test with one change: after every test it fails when the page had a console
// error, a page error, a failed request, an HTTP status of 400 or more, or a request to anything
// other than the site's own origin. The list is on `page.problems`, so a test that expects an
// error (the Content-Security-Policy test) can check it and then empty it.
import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const origin = `${new URL(baseURL).origin}/`;
    const problems = [];
    page.problems = problems;
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
    page.on('response', (r) => {
      if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
      if (!r.url().startsWith(origin)) problems.push(`outside request: ${r.url()}`);
    });
    await use(page);
    expect(problems, 'console errors, page errors, failed or outside requests').toEqual([]);
  },
});

export { expect };

/** The address hash, for example "#/?q=peking". */
export const hash = (page) => page.evaluate(() => window.location.hash);

/** The focused element, as plain data. */
export const activeElement = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return { tag: el.tagName, id: el.id, text: el.textContent.slice(0, 60), href: el.getAttribute('href'), cls: el.className };
});

/** True when the page is no wider than the window. */
export const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
