// Runtime smoke test on the fixture archive (task 2.12; requirements 3.1, 4.3, 5.x, 6.2, 9.3).
//
// A real browser, the real build and the real runtime, served under /archivekit/ like GitHub
// Pages. The expected numbers are worked out here from an independent reading of the fixture
// CSV (shared/test/helpers/rfc4180.mjs), not copied from the page. The fixture has 30 rows and
// the test server gives it a page size of 10, so there are three pages.
//
// Every test also fails on a console error, a page error, a failed request, an HTTP status of
// 400 or more, or a request to anything but the site's own files.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';
import { thirdArchive } from '../../shared/test/helpers/third-archive.mjs';

const APP = '/archivekit/apps/third-archive/';
const ORIGIN = 'http://127.0.0.1:4173/';
const { independentRows: ROWS } = thirdArchive();
const ID = { title: 0, city: 1, year: 2, note: 3, code: 4 };

const test = base.extend({
  page: async ({ page }, use) => {
    const problems = [];
    page.problems = problems;
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
    page.on('response', (r) => {
      if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
      if (!r.url().startsWith(ORIGIN)) problems.push(`outside request: ${r.url()}`);
    });
    await use(page);
    expect(problems, 'console errors, page errors, failed or outside requests').toEqual([]);
  },
});

// ---------------------------------------------------------------------------
// What the data says (computed here, not read from the page)

const lower = (text) => text.toLowerCase();
/** The search text of a row: the searchable columns (title, city, note), lowercased, never joined across columns. */
const haystack = (row) => [row[ID.title], row[ID.city], row[ID.note]].map(lower).join('\u0001');
/** How many rows contain every one of `needles` (already lowercase). */
const countContaining = (...needles) => ROWS.filter((row) => needles.every((n) => haystack(row).includes(n))).length;
const yearOf = (row) => (/^-?\d+(\.\d+)?$/.test(row[ID.year]) ? Number(row[ID.year]) : Number.NaN);

/** Record numbers (1-based) in sort order: numbers by value, missing last in both directions, ties in CSV order. */
function yearOrder(dir) {
  const ids = ROWS.map((_, i) => i);
  ids.sort((a, b) => {
    const x = yearOf(ROWS[a]);
    const y = yearOf(ROWS[b]);
    if (Number.isNaN(x) || Number.isNaN(y)) {
      if (Number.isNaN(x) && Number.isNaN(y)) return a - b;
      return Number.isNaN(x) ? 1 : -1;
    }
    return (dir === 'asc' ? x - y : y - x) || a - b;
  });
  return ids.map((i) => i + 1);
}
const shownYear = (n) => (ROWS[n - 1][ID.year] === '' ? 'not listed' : ROWS[n - 1][ID.year]);

// ---------------------------------------------------------------------------
// Helpers on the page

const rows = (page) => page.locator('.results-table tbody tr');
const rowLinks = (page) => page.locator('.results-table tbody tr td:first-child a');
const count = (page) => page.locator('.result-count');
const hash = (page) => page.evaluate(() => window.location.hash);
const activeElement = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return { tag: el.tagName, id: el.id, text: el.textContent.slice(0, 60), href: el.getAttribute('href'), cls: el.className };
});
async function recordNumbersShown(page) {
  const hrefs = await rowLinks(page).evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  return hrefs.map((href) => Number(/^#\/r\/(\d+)/.exec(href)[1]));
}
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.beforeEach(async ({ page }) => {
  await page.goto(APP);
  await expect(count(page)).toHaveText('30 records');
});

// ---------------------------------------------------------------------------

test('the archive loads: title, citation, footer links and the first page of three', async ({ page }) => {
  await expect(page).toHaveTitle('Third archive');
  await expect(page.locator('h1')).toHaveText('Third archive');
  await expect(page.locator('.site-footer .citation')).toHaveText('Source: ArchiveKit test fixture. Not real data.');
  await expect(page.locator('.footer-links a')).toHaveText(['Data and sources', 'Download the original CSV', 'All archives']);
  await expect(rows(page)).toHaveCount(10);
  await expect(page.locator('.pager-position')).toHaveText('Page 1 of 3, records 1 to 10');
  expect(await recordNumbersShown(page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const hasFocus = await activeElement(page);
  expect(hasFocus.tag, 'nothing takes focus on first load').toBe('BODY');
});

test('search: typing narrows the results, adds no history entry, and highlights the match', async ({ page }) => {
  const before = await page.evaluate(() => window.history.length);
  // A delay longer than the 50 ms wait, so each letter is searched on its own, as when a person types.
  await page.locator('#search-input').pressSequentially('suzhou', { delay: 120 });
  const expected = countContaining('suzhou');
  expect(expected).toBeGreaterThan(0);
  await expect(count(page)).toHaveText(`${expected} of 30 records match`);
  expect(await hash(page)).toBe('#/?q=suzhou');
  expect(await page.evaluate(() => window.history.length), 'typing six letters did not add six entries').toBeLessThanOrEqual(before + 1);
  const marks = await page.locator('.results-table mark').allTextContents();
  expect(marks.length).toBeGreaterThan(0);
  expect(marks.every((m) => m.toLowerCase() === 'suzhou')).toBe(true);
});

test('search: all words must match, and a quoted phrase must match exactly', async ({ page }) => {
  const search = page.locator('#search-input');
  await search.fill('shu han');
  await expect(count(page)).toHaveText(`${countContaining('shu', 'han')} of 30 records match`);
  expect(countContaining('shu', 'han')).toBe(2);
  await search.fill('"shu han"');
  expect(countContaining('shu han')).toBe(0);
  await expect(count(page)).toHaveText('No records match');
  await expect(page.locator('.empty-state')).toContainText('No record matches these filters.');
  await search.fill('"han shu"');
  await expect(count(page)).toHaveText(`${countContaining('han shu')} of 30 records match`);
});

test('filters: a value narrows the results, a range narrows them more, and Clear brings everything back', async ({ page }) => {
  const suzhou = ROWS.filter((r) => r[ID.city] === 'Suzhou');
  await page.getByRole('checkbox', { name: /^Suzhou/ }).check();
  await expect(count(page)).toHaveText(`${suzhou.length} of 30 records match`);
  expect(await hash(page)).toContain('f.city=Suzhou');

  const from1600 = suzhou.filter((r) => yearOf(r) >= 1600).length;
  await page.locator('#range-year-min').fill('1600');
  await expect(count(page)).toHaveText(`${from1600} of 30 records match`);
  expect(await hash(page)).toContain('r.year=1600..');

  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(count(page)).toHaveText('30 records');
  expect(await hash(page)).not.toContain('f.city');
  expect(await hash(page)).not.toContain('r.year');
  await expect(page.locator('#search-input')).toBeFocused();
});

test('filters: a value with no cities left is dimmed but can still be chosen', async ({ page }) => {
  await page.locator('#search-input').fill('hangzhou');
  await expect(count(page)).toHaveText(`${countContaining('hangzhou')} of 30 records match`);
  const dimmed = page.locator('.facet[data-key="city"] .facet-item.is-empty');
  expect(await dimmed.count()).toBeGreaterThan(0);
  await expect(dimmed.first().locator('input')).toBeEnabled();
});

test('sort: a click sorts ascending, a second click reverses, missing values stay last', async ({ page }) => {
  const year = page.getByRole('button', { name: 'Year', exact: true });
  const yearCells = () => page.locator('.results-table tbody tr td:nth-child(3)').allTextContents();

  await year.click();
  await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'ascending');
  expect(await hash(page)).toContain('sort=year');
  expect(await yearCells()).toEqual(yearOrder('asc').slice(0, 10).map(shownYear));
  expect((await activeElement(page)).cls, 'focus stays on the sort button').toContain('sort-button');

  await year.click();
  await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'descending');
  expect(await yearCells()).toEqual(yearOrder('desc').slice(0, 10).map(shownYear));
  expect(await recordNumbersShown(page)).toEqual(yearOrder('desc').slice(0, 10));

  await page.getByRole('link', { name: 'Last' }).click();
  await expect(page.locator('.pager-position')).toContainText('Page 3 of 3');
  const lastPage = await yearCells();
  expect(lastPage).toEqual(yearOrder('desc').slice(20, 30).map(shownYear));
  // Rows 2, 14, 21 and 30 have no year. They come last, in CSV order, in both directions.
  expect(lastPage.slice(-4)).toEqual(['not listed', 'not listed', 'not listed', 'not listed']);
  expect(yearOrder('desc').slice(-4)).toEqual([2, 14, 21, 30]);
  expect(await page.locator('th[aria-sort]').count(), 'only one header carries aria-sort').toBe(1);
});

test('paging: next, last, a disabled end, and a page past the end is fitted', async ({ page }) => {
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.locator('.pager-position')).toHaveText('Page 2 of 3, records 11 to 20');
  expect(await hash(page)).toBe('#/?p=2');
  expect(await recordNumbersShown(page)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  expect((await activeElement(page)).id, 'focus moves to the results heading').toBe('results-heading');

  await page.getByRole('link', { name: 'Last' }).click();
  await expect(page.locator('.pager-position')).toHaveText('Page 3 of 3, records 21 to 30');
  await expect(page.locator('.pager .is-disabled')).toHaveText(['Next', 'Last']);

  // A page past the end is dropped, which gives page 1 (task 2.5). So are a bad number and an unknown key.
  await page.goto(`${APP}#/?p=99`);
  await expect(page.locator('.pager-position')).toHaveText('Page 1 of 3, records 1 to 10');
  await page.getByRole('link', { name: 'Last' }).click();
  await expect(page.locator('.pager-position')).toHaveText('Page 3 of 3, records 21 to 30');
  await page.goto(`${APP}#/?p=abc&zzz=1`);
  await expect(page.locator('.pager-position')).toHaveText('Page 1 of 3, records 1 to 10');
});

test('record: opens from the list with every column, and "Back to results" restores page, search and row focus', async ({ page }) => {
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.locator('.pager-position')).toContainText('Page 2 of 3');
  const link = rowLinks(page).first();
  const title = ROWS[10][ID.title];
  await link.click();

  expect(await hash(page)).toMatch(/^#\/r\/11\?p=2$/);
  await expect(page.locator('.record-view h2')).toHaveText(title);
  await expect(page.locator('.record-position')).toHaveText('Data row 11 of 30');
  await expect(page.locator('.record-label')).toHaveText(['Title', 'City', 'Year', 'Note', 'Code']);
  await expect(page.locator('.record-value').nth(ID.code)).toHaveText(ROWS[10][ID.code]);
  await expect(page).toHaveTitle(`${title} - Third archive`);
  expect((await activeElement(page)).tag, 'focus lands on the heading').toBe('H2');

  await page.keyboard.press('Shift+Tab');
  expect((await activeElement(page)).cls).toContain('back-link');
  await page.keyboard.press('Enter');
  expect(await hash(page)).toBe('#/?p=2');
  await expect(page.locator('.pager-position')).toContainText('Page 2 of 3');
  expect((await activeElement(page)).href, 'the row the visitor left has focus').toMatch(/^#\/r\/11/);

  await rowLinks(page).first().click();
  await expect(page.locator('.record-view h2')).toHaveText(title);
  await page.goBack();
  await expect(page.locator('.pager-position')).toContainText('Page 2 of 3');
  expect((await activeElement(page)).href).toMatch(/^#\/r\/11/);
});

test('record: a missing value is "not listed", a gloss follows its value, and a bad number is not found', async ({ page }) => {
  await page.goto(`${APP}#/r/14`); // no city and no year
  await expect(page.locator('.record-value').nth(ID.city)).toHaveText('not listed');
  await expect(page.locator('.record-value').nth(ID.year)).toHaveText('not listed');
  await page.goto(`${APP}#/r/4`); // Suzhou has a gloss in the config
  await expect(page.locator('.record-value').nth(ID.city)).toHaveText('Suzhou (Jiangsu province)');
  await page.goto(`${APP}#/r/31`);
  await expect(page.locator('.record-view h2')).toHaveText('Record not found');
  await expect(page.locator('.record-view')).toContainText('Record numbers run from 1 to 30.');
  await page.goto(`${APP}#/r/abc`);
  await expect(page.locator('.record-view h2')).toHaveText('Record not found');
});

test('a shared address restores the whole view in a new tab', async ({ page }) => {
  await page.locator('#search-input').fill('a');
  const expected = ROWS.filter((r) => haystack(r).includes('a')).length;
  await expect(count(page)).toHaveText(`${expected} of 30 records match`);
  const year = page.getByRole('button', { name: 'Year', exact: true });
  await year.click();
  await year.click();
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.locator('.pager-position')).toContainText('Page 2 of');
  expect(await hash(page)).toBe('#/?q=a&sort=year:desc&p=2');

  const second = await page.context().newPage();
  second.on('console', (m) => { if (m.type() === 'error') page.problems.push(`second tab console: ${m.text()}`); });
  await second.goto(page.url());
  await expect(second.locator('#search-input')).toHaveValue('a');
  await expect(count(second)).toHaveText(`${expected} of 30 records match`);
  await expect(second.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'descending');
  await expect(second.locator('th[aria-sort]')).toContainText('Year');
  await expect(second.locator('.pager-position')).toHaveText(await page.locator('.pager-position').textContent());
  expect(await recordNumbersShown(second)).toEqual(await recordNumbersShown(page));
  await second.close();
});

test('a 600-character value does not widen the page at 360 px or at 1280 px', async ({ page }) => {
  const note = ROWS[14][ID.note];
  expect(note.length).toBe(600);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${APP}#/r/15`);
    await expect(page.locator('.record-value').nth(ID.note)).toHaveText(note);
    expect(await noSideScroll(page), `record 15 at ${width} px`).toBe(true);
    await page.goto(`${APP}#/data`);
    await expect(page.locator('.data-view h2')).toBeVisible();
    expect(await noSideScroll(page), `Data page at ${width} px`).toBe(true);
    await page.goto(APP);
    await expect(count(page)).toHaveText('30 records');
    expect(await noSideScroll(page), `list at ${width} px`).toBe(true);
  }
});

test('the Data page opens from the footer, takes focus, and offers the original CSV byte for byte', async ({ page }) => {
  await page.getByRole('link', { name: 'Data and sources' }).click();
  await expect(page.locator('.data-view h2')).toHaveText('Data and sources');
  await expect(page).toHaveTitle('Data and sources - Third archive');
  expect((await activeElement(page)).tag).toBe('H2');
  await expect(page.locator('.data-citation')).toHaveText('Source: ArchiveKit test fixture. Not real data.');
  await expect(page.locator('.data-fact').first()).toContainText('30');
  await expect(page.locator('.data-list').first()).toContainText('Data rows 10 and 11');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.data-fact a').click(),
  ]);
  expect(download.suggestedFilename()).toBe('third-archive.csv');
  const served = readFileSync(await download.path());
  const original = readFileSync(fileURLToPath(new URL('../../shared/test/fixtures/third-archive/data.csv', import.meta.url)));
  expect(served.equals(original), 'the downloaded CSV is the original bytes').toBe(true);
});

test('keyboard: the skip link comes first and moves focus to the page without changing the address', async ({ page }) => {
  await page.goto(`${APP}#/?q=keep`);
  await expect(page.locator('#search-input')).toHaveValue('keep');
  await page.keyboard.press('Tab');
  expect((await activeElement(page)).id).toBe('skip-link');
  await page.keyboard.press('Enter');
  expect((await activeElement(page)).id).toBe('main');
  expect(await hash(page)).toBe('#/?q=keep');
  await expect(page.locator('#search-input')).toHaveValue('keep');
});

test('the strict Content-Security-Policy blocks an injected inline script', async ({ page }) => {
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__injected = true';
    document.head.appendChild(script);
  });
  expect(await page.evaluate(() => window.__injected)).toBeUndefined();
  // The browser reports the blocked script as a console error. That is the expected result here.
  expect(page.problems.some((p) => /Content Security Policy|inline script/i.test(p))).toBe(true);
  page.problems.length = 0;
});
