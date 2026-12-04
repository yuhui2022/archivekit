// Browser tests for the Broadcast 1965 app (task 3.4; requirements 11.1 to 11.6, 10.x, 9.5, 6.2).
//
// The real build of apps/broadcast-1965/, served from dist/ under /archivekit/ like GitHub Pages.
// Every expected number is worked out here from an independent reading of data.csv
// (shared/test/helpers/rfc4180.mjs), not copied from the page. The few figures the requirements
// state (273 of 569, rows 182 and 183, row 516) are written out as well, so a change in either
// the data or the page fails a test.
//
// Every test also fails on a console error, a page error, a failed request, an HTTP status of 400
// or more, or a request to anything but the site's own origin (tests/e2e/helpers.mjs).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { readRfc4180 } from '../../shared/test/helpers/rfc4180.mjs';
import { test, expect, hash, activeElement, noSideScroll } from './helpers.mjs';

const APP = '/archivekit/apps/broadcast-1965/';
const CSV_PATH = fileURLToPath(new URL('../../apps/broadcast-1965/data.csv', import.meta.url));
const CSV_BYTES = readFileSync(CSV_PATH);
const [HEADERS, ...ROWS] = readRfc4180(CSV_BYTES.toString('utf8'));
const COL = Object.fromEntries(HEADERS.map((name, i) => [name, i]));

/** The citation of requirement 11.6, copied from .kiro/steering/citations.md. The dash is an em dash. */
const CITATION = 'Source: FBIS, Broadcasting Stations of the World 1965, Part I \u2014 data as of 1 March 1965. U.S. government publication, public domain.';

// The four quality notes, as the owner approved them (design.md section 2). The Data page shows each
// one in the row of its column, so they come in column order: City, Station, Ownership, Power (W).
const NOTES = [
  'A city value can contain a comma. It is one value, kept as written.',
  'Exact duplicate rows are kept, not merged. A record with no station name is kept and its station is shown as not listed.',
  'Some records have no ownership entry. They are kept. The Ownership filter has a (not listed) choice that finds them.',
  'Power is not listed for many stations. A record with no power value shows as not listed. It is not zero.',
];

// ---------------------------------------------------------------------------
// What the data says (computed here, not read from the page)

/** The search text of a row: city, station and ownership, lowercased, never joined across columns. */
const haystack = (row) => [row[COL.city], row[COL.station], row[COL.ownership]].map((c) => c.toLowerCase()).join('\u0001');
const containing = (...needles) => ROWS.filter((row) => needles.every((n) => haystack(row).includes(n)));
const isNumber = (cell) => /^-?\d+(\.\d+)?$/.test(cell);
const number = (row, name) => (isNumber(row[COL[name]]) ? Number(row[COL[name]]) : Number.NaN);
/** Record numbers (1-based) of the rows that pass `test`. */
const recordsWhere = (test) => ROWS.flatMap((row, i) => (test(row) ? [i + 1] : []));

/** Record numbers in sort order: numbers by value, missing last in both directions, ties in CSV order. */
function order(name, dir) {
  const ids = ROWS.map((_, i) => i);
  ids.sort((a, b) => {
    const x = number(ROWS[a], name);
    const y = number(ROWS[b], name);
    if (Number.isNaN(x) || Number.isNaN(y)) {
      if (Number.isNaN(x) && Number.isNaN(y)) return a - b;
      return Number.isNaN(x) ? 1 : -1;
    }
    return (dir === 'asc' ? x - y : y - x) || a - b;
  });
  return ids.map((i) => i + 1);
}

// ---------------------------------------------------------------------------
// Helpers on the page

const count = (page) => page.locator('.result-count');
const tableRows = (page) => page.locator('.results-table tbody tr');
const cells = (page, n) => page.locator(`.results-table tbody tr td:nth-child(${n})`).allTextContents();
async function recordNumbersShown(page) {
  const hrefs = await page.locator('.results-table tbody tr td:first-child a').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  return hrefs.map((href) => Number(/^#\/r\/(\d+)/.exec(href)[1]));
}
const ownership = (page, name) => page.locator('.facet[data-key="ownership"]').getByRole('checkbox', { name });
const matchText = (n) => `${n} of 569 records match`;

test.beforeEach(async ({ page }) => {
  await page.goto(APP);
  await expect(count(page)).toHaveText('569 records');
});

// ---------------------------------------------------------------------------
// 11.1 The columns, labelled in English with units

test('the list: title, 569 records on 12 pages, the four table columns, five filters, the search hint', async ({ page }) => {
  await expect(page).toHaveTitle('Broadcast 1965');
  await expect(page.locator('h1')).toHaveText('Broadcast 1965');
  await expect(page.locator('.pager-position')).toHaveText('Page 1 of 12, records 1 to 50');
  await expect(tableRows(page)).toHaveCount(50);
  await expect(page.locator('.results-table thead th')).toHaveText(['Station', 'City', 'Power (W)', 'Frequency (kHz)']);
  await expect(page.locator('.filters legend')).toHaveText(['City', 'Ownership', 'Power (W)', 'Wavelength (m)', 'Frequency (kHz)']);
  await expect(page.locator('#search-input')).toHaveAttribute('placeholder', 'Search city, station or ownership');
  await expect(page.locator('#find-city'), 'the 119-value city facet has a find box').toHaveCount(1);
  await expect(page.locator('#find-ownership'), 'the 4-value ownership facet has none').toHaveCount(0);
  expect(await recordNumbersShown(page)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
});

test('a record shows the six columns with their English labels and units, as stored', async ({ page }) => {
  await page.goto(`${APP}#/r/182`);
  await expect(page.locator('.record-label')).toHaveText(['City', 'Station', 'Ownership', 'Power (W)', 'Wavelength (m)', 'Frequency (kHz)']);
  await expect(page.locator('.record-value')).toHaveText(['PEKING', 'RADIO PEKING/CHUNGYANG J.K.T.', 'GOVT', '20000', '85.71', '3500']);
  await expect(page.locator('.record-position')).toHaveText('Data row 182 of 569');
});

// ---------------------------------------------------------------------------
// 11.2 Search: city, station and ownership only

test('search: "peking" finds every row that has it in city, station or ownership, in any case, and highlights it', async ({ page }) => {
  const expected = containing('peking').length;
  expect(expected).toBe(317);
  const search = page.locator('#search-input');
  await search.fill('peking');
  await expect(count(page)).toHaveText(matchText(expected));
  expect(await hash(page)).toBe('#/?q=peking');
  const marks = await page.locator('.results-table mark').allTextContents();
  expect(marks.length).toBeGreaterThan(0);
  expect(marks.every((m) => m.toLowerCase() === 'peking'), 'the text is marked as stored, not lowercased').toBe(true);
  await search.fill('PeKiNg');
  await expect(count(page)).toHaveText(matchText(expected));
});

test('search: ownership is searched too, and a word found only there finds exactly those rows', async ({ page }) => {
  const onlyInOwnership = (word) => ROWS.filter((r) => r[COL.ownership].toLowerCase().includes(word)
    && !r[COL.city].toLowerCase().includes(word) && !r[COL.station].toLowerCase().includes(word));
  const word = 'agency'; // in "CHINA PRESS AGENCY (GOVT)" and in no city or station
  expect(onlyInOwnership(word)).toHaveLength(42);
  expect(containing(word)).toHaveLength(42);
  await page.locator('#search-input').fill(word);
  await expect(count(page)).toHaveText(matchText(42));
  expect(await recordNumbersShown(page)).toEqual(recordsWhere((r) => r[COL.ownership].toLowerCase().includes(word)).slice(0, 50));
  expect(await page.locator('.results-table mark').count(), 'ownership is not a table column, so nothing in the table is marked').toBe(0);
});

test('search: a word that is only in a number column finds nothing, and a quoted phrase is exact', async ({ page }) => {
  const search = page.locator('#search-input');
  // The box is cleared between the two queries. Without that, "No records match" from the first
  // query is still on the page when the second one is typed, and a wrongly found match could hide
  // behind the old text for the 50 ms before the page updates.
  const searchFor = async (text) => {
    await search.fill('');
    await expect(count(page)).toHaveText('569 records');
    await search.fill(text);
  };
  expect(containing('85.71')).toHaveLength(0);
  await searchFor('85.71'); // a wavelength
  await expect(count(page)).toHaveText('No records match');
  await expect(page.locator('.empty-state')).toContainText('No record matches these filters.');
  expect(containing('20000')).toHaveLength(0);
  await searchFor('20000'); // a power
  await expect(count(page)).toHaveText('No records match');
  expect(containing('920')).toHaveLength(0);
  await searchFor('920'); // a frequency
  await expect(count(page)).toHaveText('No records match');
  await search.fill('');
  await expect(count(page)).toHaveText('569 records');

  const phrase = containing('radio peking').length;
  expect(phrase).toBeGreaterThan(0);
  await search.fill('"radio peking"');
  await expect(count(page)).toHaveText(phrase === 569 ? '569 records' : matchText(phrase));
  const reversed = containing('peking radio').length;
  expect(reversed).toBe(0);
  await search.fill('"peking radio"');
  await expect(count(page)).toHaveText('No records match');
  const words = containing('peking', 'radio').length;
  await search.fill('peking radio');
  await expect(count(page)).toHaveText(matchText(words));
});

// ---------------------------------------------------------------------------
// 11.3 Filters: city, ownership, power, frequency, wavelength

test('ownership: a value narrows the list, "(not listed)" finds the 11 rows with none, and values combine with OR', async ({ page }) => {
  const govt = ROWS.filter((r) => r[COL.ownership] === 'GOVT').length;
  const none = ROWS.filter((r) => r[COL.ownership] === '').length;
  expect([govt, none]).toEqual([513, 11]);

  await ownership(page, /^GOVT \d+$/).check();
  await expect(count(page)).toHaveText(matchText(govt));
  expect(await hash(page)).toBe('#/?f.ownership=GOVT');

  await ownership(page, /^\(not listed\) \d+$/).check();
  await expect(count(page)).toHaveText(matchText(govt + none));
  await ownership(page, /^GOVT \d+$/).uncheck();
  await expect(count(page)).toHaveText(matchText(none));
  expect(await hash(page)).toBe('#/?f.ownership=');
  const records = await recordNumbersShown(page);
  expect(records).toEqual(recordsWhere((r) => r[COL.ownership] === ''));
});

test('ownership and search together: both must hold', async ({ page }) => {
  const expected = ROWS.filter((r) => r[COL.ownership] === 'GOVT' && haystack(r).includes('shanghai')).length;
  expect(expected).toBeGreaterThan(0);
  await page.locator('#search-input').fill('shanghai');
  await ownership(page, /^GOVT \d+$/).check(); // at once, with no wait: the click used to be lost (task 4.1b)
  await expect(count(page)).toHaveText(matchText(expected));
  expect(await hash(page)).toBe('#/?q=shanghai&f.ownership=GOVT');
});

test('a filter clicked 40 to 52 ms after typing is never lost, whatever the timing (the race of task 4.1b)', async ({ page }) => {
  // The browser changes the address at once and fires hashchange a moment later. The search timer fires 50 ms
  // after the last keystroke. A click 46 to 49 ms after it used to be lost, because the timer built its address
  // from the older filters. The click is made from inside the page at an exact delay, so the timing is not left
  // to Playwright's own pauses. Before the fix: lost in 19 of 25 tries at 46 ms, 24 of 25 at 48, 25 of 25 at 49.
  const expected = ROWS.filter((r) => r[COL.ownership] === 'GOVT' && haystack(r).includes('peking')).length;
  for (const delay of [0, 30, 40, 46, 47, 48, 49, 50, 51, 52]) {
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.goto(`${APP}#/`);
      await expect(count(page)).toHaveText('569 records');
      await page.evaluate(async (ms) => {
        const input = document.getElementById('search-input');
        input.value = 'peking';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, ms));
        document.querySelector('.facet[data-key="ownership"] input[type="checkbox"]').click();
      }, delay);
      await expect(count(page), `click ${delay} ms after typing, try ${attempt + 1}`).toHaveText(matchText(expected));
      expect(await hash(page), `click ${delay} ms after typing, try ${attempt + 1}`).toBe('#/?q=peking&f.ownership=GOVT');
      await expect(ownership(page, /^GOVT \d+$/)).toBeChecked();
    }
  }
});

test('city: "LHASA, TIBET" has a comma, selects exactly its 4 rows, and the address restores it in a new tab', async ({ page }) => {
  const lhasa = recordsWhere((r) => r[COL.city] === 'LHASA, TIBET');
  expect(lhasa).toHaveLength(4);
  await page.locator('#find-city').fill('lhasa');
  const box = page.locator('.facet[data-key="city"]').getByRole('checkbox', { name: /^LHASA, TIBET \d+$/ });
  await box.check();
  await expect(count(page)).toHaveText(matchText(4));
  expect(await hash(page)).toBe('#/?f.city=LHASA%2C+TIBET');
  expect(await recordNumbersShown(page)).toEqual(lhasa);
  expect(await cells(page, 2)).toEqual(Array(4).fill('LHASA, TIBET'));

  const second = await page.context().newPage();
  second.on('console', (m) => { if (m.type() === 'error') page.problems.push(`second tab console: ${m.text()}`); });
  await second.goto(page.url());
  await expect(count(second)).toHaveText(matchText(4));
  expect(await recordNumbersShown(second)).toEqual(lhasa);
  await expect(second.locator('.facet[data-key="city"]').getByRole('checkbox', { name: /^LHASA, TIBET \d+$/ })).toBeChecked();
  await second.close();
});

test('frequency: a range keeps only the rows inside it, both ends included', async ({ page }) => {
  const inside = recordsWhere((r) => number(r, 'freq_khz') >= 500 && number(r, 'freq_khz') <= 1600);
  expect(inside).toHaveLength(225);
  await page.locator('#range-freq_khz-min').fill('500');
  await page.locator('#range-freq_khz-max').fill('1600');
  await expect(count(page)).toHaveText(matchText(225));
  expect(await hash(page)).toBe('#/?r.freq_khz=500..1600');
  expect(await recordNumbersShown(page)).toEqual(inside.slice(0, 50));
  const shown = (await cells(page, 4)).map(Number);
  expect(shown.every((f) => f >= 500 && f <= 1600)).toBe(true);

  // Both ends are included: the lowest and the highest frequency in the data.
  const frequencies = ROWS.map((r) => number(r, 'freq_khz'));
  const [low, high] = [Math.min(...frequencies), Math.max(...frequencies)];
  expect([low, high]).toEqual([218, 19260]);
  await page.locator('#range-freq_khz-min').fill(String(high));
  await page.locator('#range-freq_khz-max').fill('');
  await expect(count(page)).toHaveText(matchText(ROWS.filter((r) => number(r, 'freq_khz') >= high).length));
});

test('wavelength: a range with decimals works, and a value keeps its trailing zero when shown', async ({ page }) => {
  const inside = recordsWhere((r) => number(r, 'wavelength_m') >= 100.5 && number(r, 'wavelength_m') <= 300);
  expect(inside.length).toBeGreaterThan(0);
  await page.locator('#range-wavelength_m-min').fill('100.5');
  await page.locator('#range-wavelength_m-max').fill('300');
  await expect(count(page)).toHaveText(matchText(inside.length));
  expect(await hash(page)).toBe('#/?r.wavelength_m=100.5..300');
  await expect(page.locator('.range[data-key="wavelength_m"] .hint')).toHaveText('In the data: 15.58 to 1376.');
});

test('power: a range ignores rows with no power, and "Not listed only" finds the 273 that have none', async ({ page }) => {
  const inside = recordsWhere((r) => number(r, 'power_w') >= 20000 && number(r, 'power_w') <= 50000);
  await page.locator('#range-power_w-min').fill('20000');
  await page.locator('#range-power_w-max').fill('50000');
  await expect(count(page)).toHaveText(matchText(inside.length));
  expect((await cells(page, 3)).every((text) => text !== 'not listed')).toBe(true);

  await page.locator('#range-power_w-min').fill('');
  await page.locator('#range-power_w-max').fill('');
  await page.locator('#range-power_w-missing').check();
  await expect(count(page)).toHaveText(matchText(273));
  expect(await hash(page)).toBe('#/?r.power_w=missing');
  await expect(page.locator('#range-power_w-min')).toBeDisabled();
  expect(await recordNumbersShown(page)).toEqual(recordsWhere((r) => r[COL.power_w] === '').slice(0, 50));
  expect((await cells(page, 3)).every((text) => text === 'not listed')).toBe(true);
  await page.locator('#range-power_w-missing').uncheck();
  await expect(count(page)).toHaveText('569 records');
});

test('"Clear search and filters" empties the search, the facets and the ranges at once', async ({ page }) => {
  await page.locator('#search-input').fill('peking');
  await ownership(page, /^GOVT \d+$/).check(); // at once (task 4.1b fixed the click being lost here)
  await expect(page.locator('.facet[data-key="ownership"]').getByRole('checkbox', { name: /^GOVT \d+$/ })).toBeChecked();
  await page.locator('#range-freq_khz-min').fill('1000');
  await expect(count(page)).not.toHaveText('569 records');
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(count(page)).toHaveText('569 records');
  expect(await hash(page)).toBe('#/');
  await expect(page.locator('#search-input')).toHaveValue('');
});

// ---------------------------------------------------------------------------
// 11.4 "not listed" for power

test('power: an empty value is "not listed" in the table and on the record, never 0 or blank', async ({ page }) => {
  const first = recordsWhere((r) => r[COL.power_w] === '')[0];
  const shown = await cells(page, 3);
  expect(shown[first - 1]).toBe('not listed');
  expect(shown.every((text) => text !== '' && text !== '0')).toBe(true);
  await page.goto(`${APP}#/r/${first}`);
  await expect(page.locator('.record-value').nth(3)).toHaveText('not listed');
  await expect(page.locator('.record-value').nth(3).locator('.not-listed')).toHaveCount(1);
});

// ---------------------------------------------------------------------------
// Sorting

test('sort: frequency ascending and descending are numeric, and power puts the 273 empty values last both ways', async ({ page }) => {
  const frequency = page.getByRole('button', { name: 'Frequency (kHz)', exact: true });
  await frequency.click();
  await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'ascending');
  expect(await recordNumbersShown(page)).toEqual(order('freq_khz', 'asc').slice(0, 50));
  expect((await cells(page, 4))[0]).toBe('218');
  await frequency.click();
  await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'descending');
  expect(await recordNumbersShown(page)).toEqual(order('freq_khz', 'desc').slice(0, 50));
  expect((await cells(page, 4))[0]).toBe('19260');

  for (const dir of ['asc', 'desc']) {
    await page.goto(`${APP}#/?sort=power_w:${dir}&p=12`);
    await expect(page.locator('.pager-position')).toHaveText('Page 12 of 12, records 551 to 569');
    expect(await recordNumbersShown(page)).toEqual(order('power_w', dir).slice(550));
    expect((await cells(page, 3)).every((text) => text === 'not listed'), `power ${dir}: the last page has only empty values`).toBe(true);
  }
});

test('sort: the station and city columns sort as text, by plain character order', async ({ page }) => {
  await page.getByRole('button', { name: 'City', exact: true }).click();
  const shown = await cells(page, 2);
  const sortedCities = [...ROWS.map((r) => r[COL.city])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  expect(shown).toEqual(sortedCities.slice(0, 50));
});

// ---------------------------------------------------------------------------
// 11.5 All 569 rows, the duplicate and the row with no station

test('all 569 rows are there: 12 pages, the last one with 19 rows, and every record number once', async ({ page }) => {
  const seen = [];
  for (let p = 1; p <= 12; p++) {
    await page.goto(`${APP}#/${p === 1 ? '' : `?p=${p}`}`);
    await expect(page.locator('.pager-position')).toContainText(`Page ${p} of 12`);
    seen.push(...(await recordNumbersShown(page)));
  }
  expect(seen).toEqual(Array.from({ length: 569 }, (_, i) => i + 1));
});

test('rows 182 and 183 are an exact duplicate, and each has its own record', async ({ page }) => {
  expect(ROWS[181]).toEqual(ROWS[182]);
  const values = [];
  for (const n of [182, 183]) {
    await page.goto(`${APP}#/r/${n}`);
    await expect(page.locator('.record-position')).toHaveText(`Data row ${n} of 569`);
    values.push(await page.locator('.record-value').allTextContents());
  }
  expect(values[0]).toEqual(values[1]);
  expect(values[0]).toEqual(ROWS[181]);
});

test('row 516 has no station: "not listed (row 516)" in the table, "Record 516" as the heading, and the other values as stored', async ({ page }) => {
  expect(ROWS[515]).toEqual(['TIENTSIN', '', 'GOVT', '', '326.10', '920']);
  await page.goto(`${APP}#/?p=11`);
  const link = page.getByRole('link', { name: 'not listed (row 516)' });
  await expect(link).toHaveCount(1);
  await link.click();
  expect(await hash(page)).toBe('#/r/516?p=11');
  await expect(page.locator('.record-view h2')).toHaveText('Record 516');
  await expect(page).toHaveTitle('Record 516 - Broadcast 1965');
  await expect(page.locator('.record-value')).toHaveText(['TIENTSIN', 'not listed', 'GOVT', 'not listed', '326.10', '920']);
  expect((await activeElement(page)).tag).toBe('H2');
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(page.locator('.pager-position')).toContainText('Page 11 of 12');
  expect((await activeElement(page)).href).toMatch(/^#\/r\/516/);
});

// ---------------------------------------------------------------------------
// 11.6 The citation, verbatim, in the record, the footer and the Data page

test('the citation is exact in the footer of the list, in the record page and its footer, and on the Data page', async ({ page }) => {
  expect(CITATION).toContain('public domain.');
  await expect(page.locator('.site-footer .citation')).toHaveText(CITATION);

  await page.goto(`${APP}#/r/1`);
  await expect(page.locator('.record-citation p')).toHaveText(CITATION);
  await expect(page.locator('.site-footer .citation')).toHaveText(CITATION);
  await expect(page.locator('.record-citation')).toHaveCount(1);

  await page.goto(`${APP}#/data`);
  await expect(page.locator('.data-citation')).toHaveText(CITATION);
  await expect(page.locator('.site-footer .citation')).toHaveText(CITATION);
});

test('the footer links: the Data page, the original CSV, and all archives', async ({ page }) => {
  await expect(page.locator('.footer-links a')).toHaveText(['Data and sources', 'Download the original CSV', 'All archives']);
  await expect(page.locator('.footer-links a').nth(1)).toHaveAttribute('href', 'data/broadcast-1965.csv');
  await expect(page.locator('.footer-links a').nth(2)).toHaveAttribute('href', '../../');
});

// ---------------------------------------------------------------------------
// The Data page (requirements 10.x, 11.4, 11.5)

test('the Data page: 273 of 569 (48%) have no power, the duplicate, the row with no station, and the four notes', async ({ page }) => {
  await page.getByRole('link', { name: 'Data and sources' }).click();
  await expect(page.locator('.data-view h2')).toHaveText('Data and sources');
  await expect(page).toHaveTitle('Data and sources - Broadcast 1965');
  expect((await activeElement(page)).tag).toBe('H2');
  await expect(page.locator('.data-fact').first()).toContainText('569');

  const row = (label) => page.locator(`.dictionary-table tbody tr:has(th:text-is("${label}")) td`);
  await expect(row('Power (W)').nth(2)).toHaveText('273 of 569 (48%)');
  await expect(row('Ownership').nth(2)).toHaveText('11 of 569 (2%)');
  await expect(row('Station').nth(2)).toHaveText('1 of 569 (<1%)');
  for (const label of ['City', 'Wavelength (m)', 'Frequency (kHz)']) await expect(row(label).nth(2)).toHaveText('0');
  await expect(row('City').nth(3)).toHaveText('119');
  await expect(row('Ownership').nth(3)).toHaveText('4');

  // Original headers sit beside the English labels.
  await expect(page.locator('.dictionary-table tbody th')).toHaveText(['City', 'Station', 'Ownership', 'Power (W)', 'Wavelength (m)', 'Frequency (kHz)']);
  await expect(page.locator('.dictionary-table tbody tr td:nth-child(2)')).toHaveText(HEADERS);

  await expect(page.locator('.data-section:has(h3:text-is("Exact duplicate rows")) li')).toHaveText([
    'Data rows 182 and 183: identical (Station: RADIO PEKING/CHUNGYANG J.K.T.)',
  ]);
  await expect(page.locator('.data-section:has(h3:text-is("Rows with no title")) li')).toHaveText([
    'Data row 516 (City: TIENTSIN; Frequency (kHz): 920)',
  ]);
  await expect(page.locator('h3:text-is("Non-ASCII characters")')).toHaveCount(0);
  await expect(page.locator('.data-note')).toHaveText(NOTES);
});

test('the Data page: the original CSV downloads as the original bytes', async ({ page }) => {
  await page.goto(`${APP}#/data`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.data-fact a').click()]);
  expect(download.suggestedFilename()).toBe('broadcast-1965.csv');
  expect(readFileSync(await download.path()).equals(CSV_BYTES), 'the downloaded CSV is the original bytes').toBe(true);
});

// ---------------------------------------------------------------------------
// URL state

test('a shared address restores search, a filter, a sort and a page in a new tab', async ({ page }) => {
  await page.locator('#search-input').fill('peking');
  await ownership(page, /^GOVT \d+$/).check(); // at once, with no wait (task 4.1b)
  const frequency = page.getByRole('button', { name: 'Frequency (kHz)', exact: true });
  await frequency.click();
  await frequency.click();
  await page.getByRole('link', { name: 'Next' }).click();
  const expected = ROWS.filter((r) => r[COL.ownership] === 'GOVT' && haystack(r).includes('peking')).length;
  await expect(count(page)).toHaveText(matchText(expected));
  await expect(page.locator('.pager-position')).toContainText('Page 2 of');
  expect(await hash(page)).toBe('#/?q=peking&f.ownership=GOVT&sort=freq_khz:desc&p=2');

  const second = await page.context().newPage();
  second.on('console', (m) => { if (m.type() === 'error') page.problems.push(`second tab console: ${m.text()}`); });
  await second.goto(page.url());
  await expect(second.locator('#search-input')).toHaveValue('peking');
  await expect(count(second)).toHaveText(matchText(expected));
  await expect(ownership(second, /^GOVT \d+$/)).toBeChecked();
  await expect(second.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'descending');
  await expect(second.locator('.pager-position')).toHaveText(await page.locator('.pager-position').textContent());
  expect(await recordNumbersShown(second)).toEqual(await recordNumbersShown(page));
  await second.close();
});

// ---------------------------------------------------------------------------
// Accessibility and narrow screens (requirements 9.3 and 9.5)

const VIEWS = [
  ['the list', ''],
  ['a record with no station (row 516)', '#/r/516'],
  ['the Data page', '#/data'],
];

for (const width of [360, 1280]) {
  for (const [name, address] of VIEWS) {
    test(`axe finds no violation on ${name} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${APP}${address}`);
      await expect(page.locator('main > *').first()).toBeVisible();
      const result = await new AxeBuilder({ page }).analyze();
      expect(result.violations.map((v) => `${v.id} [${v.impact}] on ${v.nodes.length} element(s): ${v.nodes[0].html.slice(0, 100)}`)).toEqual([]);
    });
  }
}

for (const width of [320, 360]) {
  test(`nothing scrolls sideways at ${width} px: the list, a record, the Data page and a filtered list`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const address of ['', '#/r/516', '#/r/76', '#/data', '#/?f.city=LHASA%2C+TIBET', '#/?q=zzzz']) {
      await page.goto(`${APP}${address}`);
      await expect(page.locator('main > *').first()).toBeVisible();
      expect(await noSideScroll(page), `${address || '#/'} at ${width} px`).toBe(true);
    }
  });
}

test('at 360 px a table row is a card with its labels, and the sort buttons stay', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(APP);
  await expect(count(page)).toHaveText('569 records');
  await expect(page.locator('.results-table thead .sort-button')).toHaveCount(4);
  const display = await page.locator('.results-table tbody tr td').first().evaluate((td) => getComputedStyle(td).display);
  expect(display).toBe('block');
  const label = await page.locator('.results-table tbody tr td:nth-child(3)').first().evaluate((td) => getComputedStyle(td, '::before').content);
  expect(label).toBe('"Power (W)"');
});

test('a long station name wraps instead of widening the page (data row 76, 69 characters)', async ({ page }) => {
  const longest = Math.max(...ROWS.map((r) => r[COL.station].length));
  expect(ROWS[75][COL.station].length).toBe(longest);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${APP}#/r/76`);
  await expect(page.locator('.record-value').nth(1)).toHaveText(ROWS[75][COL.station]);
  expect(await noSideScroll(page)).toBe(true);
});
