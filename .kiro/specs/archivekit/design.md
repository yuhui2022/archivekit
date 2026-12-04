# ArchiveKit: Design

Status: **APPROVED** on 2026-12-02, with the amendments listed here. Implements `requirements.md`. No application code exists yet.

Amendments after review: build-time-only Node and a static-only test (D2, D10, section 5.2); end-to-end latency gate (section 1.1, section 8); repository `yuhui2022/archivekit` and lowercase URLs (section 7); three-way licence wording (section 10.2); line-ending protection (section 3); cross-app re-verification (section 10.1); revised schedule (section 11).

## 1. Summary of decisions

| # | Decision | Chosen | Main reason |
|---|---|---|---|
| D1 | Front end | Vanilla JavaScript ES modules, no framework, no bundler | Smallest template; the reuse claim is easier to prove with few moving parts |
| D2 | Build | One Node script (Node 22) that reads CSV + config and writes static files. **Build-time only**: it parses the CSV to JSON and copies files, and nothing from it runs in the browser | Same language as the front end; runs on GitHub Actions without setup |
| D3 | Config format | JSON (`archive.config.json`), validated by a hand-written validator | No YAML parser dependency |
| D4 | Search | Lowercased text index, `indexOf` per term, no library | Measured below 1 ms on 10,021 rows |
| D5 | Filters and counts | One bitmask pass per query | Gives facet counts for free, measured below 1 ms |
| D6 | Routing and state | Hash URL (`#/?q=…&f.city=…`) | Works on GitHub Pages with no rewrites |
| D7 | List | Paged table, 50 rows per page | Simple, accessible, linkable |
| D8 | Data page | Rendered in the browser from `meta.json` | One rendering path, no HTML templating at build time |
| D9 | Tests | `node:test` for logic and integrity, Playwright + axe for browser checks | Only two dev dependencies |
| D10 | Runtime dependencies | None. `csv-parse` (7.x, chosen because 5.x has a moderate advisory) is listed under `devDependencies` and is imported only by `shared/build/csv.mjs`. It is never copied into `dist/` | Real CSV parsing is needed: Broadcast has 4 quoted cells with commas, and Ming has 40 quoted cells with a line break inside |

### 1.1 Benchmark (done before choosing D4 and D5)

A throwaway script (not in the repo) loaded the real Ming CSV (10,021 rows) and ran the planned approach: lowercased text index over 4 searchable columns (0.54 MB), `indexOf` per term, a `Uint32Array` fail-mask per row, and facet counts for 5 facets in the same pass. Node 24, median of 30 runs:

| Query | Hits | Median | p95 |
|---|---|---|---|
| 1 Chinese term | 6 | 0.6 ms | 1.0 ms |
| 2 pinyin terms | 63 | 0.5 ms | 0.8 ms |
| Exact phrase `pi tan` | 1 | 0.5 ms | 1.0 ms |
| No query, facet counts only | 10,021 | 0.6 ms | 0.9 ms |
| 1 term + 2 facets selected | 515 | 0.8 ms | 1.1 ms |

Index build took 7 ms.

**These figures measure search logic only.** They exclude fetching and parsing `records.json`, building the index in the browser, and drawing the result rows and facet lists. Drawing is the larger risk for Requirement 3.7: a page has 50 rows plus up to 250 facet checkboxes. The figures therefore do not prove 3.7. The proof is the end-to-end test in section 8.1, which types into the real page in Chromium and times the update. It fails when the median is over 1 second, and reports the median against the 200 ms target.

## 2. Tech stack comparison (D1, D2)

| Option | Fits "lean template" | Risk under the deadline | Control of accessibility and URL state | Footprint | Verdict |
|---|---|---|---|---|---|
| **A. Vanilla ES modules + Node build script** | Best. Whole runtime is about 10 small files | Low. No toolchain to configure. More hand-written DOM code | Full | 1 build dependency | **Chosen** |
| B. Vite + Preact (+ TypeScript) | Good, but adds bundler config, JSX, a dev server and `node_modules` weight | Medium. Multi-app build with a shared source folder needs Vite config work | Full | About 5 to 8 packages | Rejected: the extra tooling is not needed for one list, one detail view and one data page |
| C. Static generator (Eleventy or Astro) | Weak. Pre-rendering 10,021 record pages changes the shape of the output; search still needs client code | Medium to high | Partial | Large | Rejected |
| D. Off-the-shelf (Datasette-Lite, DataTables, Pagefind) | Weak. Datasette-Lite downloads a Python runtime (tens of MB). DataTables needs jQuery and gives little control of CJK, URL state and accessibility. Pagefind indexes HTML pages, not records | Low to build, high to meet the requirements | Weak | Varies | Rejected |
| E. Python builder + vanilla front end | Good | Low, but CI needs Python and Node tooling | Full | pandas or csv module | Rejected: two languages for one small project |

Trade-off accepted with A: UI code is hand-written DOM calls. This is contained by one helper (`dom.mjs`) and a rule that user-visible data is only ever inserted with `textContent`.

Other alternatives considered:

- **YAML config.** Allows comments. Needs a parser. Rejected. JSON fields `description` and `qualityNotes` carry the explanations instead.
- **History API routes.** Cleaner URLs. Do not work on GitHub Pages without a 404 redirect hack. Rejected.
- **Virtualised list.** Fewer page clicks. Harder to link, test and make accessible. Rejected.
- **Search library (MiniSearch, FlexSearch).** Tokenisers split on words, which breaks Chinese substring search (Requirement 3.4). Rejected.
- **One shared copy of runtime files at `dist/shared/`.** Saves bytes. Breaks a single app folder copied on its own, and breaks offline reasoning. Each app output gets its own copy of the runtime (about 40 KB).

## 3. Repository layout

```
ArchiveKit/
├─ .kiro/
│  ├─ specs/   archivekit/  broadcast-1965/  ming-print-index/
│  ├─ steering/
│  └─ hooks/
├─ .github/workflows/pages.yml
├─ apps/
│  ├─ broadcast-1965/   data.csv  archive.config.json  [theme.css]
│  └─ ming-print-index/ data.csv  archive.config.json  [theme.css]
├─ shared/                              ← the template (Core)
│  ├─ build/    cli.mjs config.mjs csv.mjs report.mjs emit.mjs serve.mjs lint-lang.mjs
│  ├─ runtime/  index.html app.mjs store.mjs query.mjs urlstate.mjs dom.mjs
│  │            (export.mjs cut) archive.css  views/{list,record,data}.mjs
│  └─ test/     *.test.mjs  fixtures/{small.csv, third-archive/…}
├─ tests/
│  ├─ integrity/  integrity.test.mjs  broadcast-1965.expected.json  ming-print-index.expected.json
│  ├─ repo-rules.test.mjs
│  └─ e2e/        *.spec.mjs
├─ index.html  README.md  LICENSE  package.json  package-lock.json
├─ .gitattributes                       (`*.csv -text`, so git never rewrites CSV line endings)
├─ playwright.config.mjs  .gitignore            (ignores node_modules, dist, test-results only)
```

**Line endings.** This machine has `core.autocrlf=true`. Without `.gitattributes`, git would convert the CRLF in both CSVs to LF on commit and break the SHA-256 pin (Requirement 14.5). `.gitattributes` is the first file committed. `tests/repo-rules.test.mjs` checks `git hash-object --no-filters` equals `git hash-object` for each CSV, and that each equals the pinned blob hash (`8bed174f…` Broadcast, `613eac02…` Ming), which are also the hashes of the files already on GitHub.

Rules enforced by `tests/repo-rules.test.mjs` (Requirements 13.1, 15.2 to 15.4):

- An app folder contains only `data.csv`, `archive.config.json` and optionally `theme.css`.
- `LICENSE` is the MIT text. `.kiro/` exists and `git check-ignore .kiro` finds no match.
- No `.js`/`.mjs` file exists under `apps/`.

App-specific expectations (known quirks) live in `tests/integrity/`, so the app folders stay clean.

## 4. Dataset config (Requirement 1)

File: `apps/<id>/archive.config.json`. Excerpt for Broadcast 1965:

```json
{
  "id": "broadcast-1965",
  "title": "Broadcast 1965",
  "description": "Chinese broadcast stations listed in FBIS Broadcasting Stations of the World, 1965.",
  "source": {
    "csv": "data.csv",
    "originalFileName": "Broadcast1965_FBIS_569rows.csv",
    "expectRows": 569,
    "sha256": "e03ce14a…c47e74",
    "citation": "Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain."
  },
  "ui": { "searchPlaceholder": "Search city, station or ownership", "pageSize": 50 },
  "defaultSort": null,
  "columns": [
    { "header": "city",    "key": "city",    "label": "City",         "type": "category", "search": true,  "filter": "facet", "sort": true, "role": "subtitle" },
    { "header": "station", "key": "station", "label": "Station",      "type": "text",     "search": true,  "filter": null,    "sort": true, "role": "title" },
    { "header": "power_w", "key": "power_w", "label": "Power (W)",    "type": "number",   "search": false, "filter": "range", "sort": true, "role": "subtitle" }
  ],
  "qualityNotes": []
}
```

Column fields:

| Field | Values | Notes |
|---|---|---|
| `header` | exact CSV header | May contain Chinese. Never shown as the label |
| `key` | `[a-z][a-z0-9_]*`, unique | Used in URLs. Not derived from the header, so Chinese headers need no transliteration |
| `label` | English text | Shown in the UI |
| `type` | `text`, `number`, `category` | `number` cells must match `^-?\d+(\.\d+)?$` or be empty |
| `search` | boolean | Column joins the text index |
| `filter` | `"facet"` (category only), `"range"` (number only), or `null` | |
| `sort` | boolean | |
| `role` | `title`, `subtitle`, `detail-only` | Exactly one `title`. `title` is the link cell, `subtitle` columns appear in the table, `detail-only` appear only on the record |
| `lang` | BCP 47 tag, default `en` | Ming text columns use `zh-Hant`. Pinyin uses `en` |
| `expectAscii` | boolean | Report counts rows with non-ASCII characters (Requirement 2.9) |
| `glosses` | `{ "<value>": "<English gloss>" }` | Display only. Stored values never change |

Top-level `qualityNotes`: `[{ "about": "<column key>", "text": "<English explanation>" }]`. They sit beside the report numbers on the Data page.

Validation (`config.mjs`) returns every problem in one pass, each with the JSON path. It fails on: unknown fields, duplicate `key`, no or several `title` columns, `facet` on a non-category column, `range` on a non-number column, `defaultSort` naming an unsortable column, `id` different from the folder name, `pageSize` outside 10 to 200. Chinese-header example of the message: `columns[3].header "定位单元" not found in data.csv (found: …)`.

## 5. Build pipeline (Requirements 1, 2, 8)

`node shared/build/cli.mjs <validate|build> [--app <id> | --all] [--out dist]`

```
config.json ─┐
             ├─ validate config ─ read CSV bytes ─ check sha256 ─ parse (csv-parse, bom, no trim, no cast)
data.csv ────┘                                                       │
        check headers, row count, number cells ─ build report ─ emit ┘
```

Parser settings: `bom: true`, `trim: false`, `cast: false`, `relax_column_count: false`, `skip_empty_lines: true`. Any ragged row fails the build.

Output (all paths relative so the site works under a sub-path, Requirement 8.2):

```
dist/
├─ index.html  .nojekyll
└─ apps/<id>/
   ├─ index.html            from shared/runtime/index.html, title and description escaped and inserted
   ├─ assets/               app.mjs … archive.css  theme.css (if present)
   └─ data/
      ├─ records.json       {"v":1,"headers":[…],"rows":[["…","…"],…]}  every cell a string, CSV order
      ├─ meta.json          {"config":{…},"report":{…}}
      └─ <id>.csv           the original bytes, copied unchanged
```

### 5.2 Build-time boundary (Requirements 8.7, 8.8, 13.5)

- Node runs only in `npm run build`. It does three things: parse the CSV, write `records.json` and `meta.json`, and copy runtime files, the original CSV and the HTML shell.
- Everything under `shared/runtime/` is browser code with no `import` of any package and no `node:` module. `repo-rules.test.mjs` fails if a runtime file imports a bare specifier, and if `dist/` contains `node_modules`, `csv-parse` or a `package.json`.
- `static-only.spec.mjs` serves `dist/` with `python -m http.server` (not Node, and not `serve.mjs`) and runs a search and a filter in both apps. GitHub-hosted Ubuntu runners include Python, and the owner's machine has it too.
- README documents `npm run build` as the single command. A person using the template needs Node 22 to run it. Nobody needs Node to view or host the output.

Determinism (Requirement 2.5): no timestamps, no absolute paths, object keys written in a fixed order, files written with `\n` and UTF-8 without BOM. A test builds twice and compares hashes.

### 5.1 Build report (Requirements 2.3, 2.4, 2.9, 10.4)

```json
{
  "rows": 569, "sha256": "…",
  "columns": { "power_w": { "missing": 273, "distinct": 8, "maxLength": { "length": 6, "row": 1 } } },
  "duplicates": [ { "rows": [182, 183], "title": "RADIO PEKING/CHUNGYANG J.K.T." } ],
  "emptyTitleRows": [ { "row": 516 } ],
  "nonAscii": { "title_pinyin": { "count": 45, "rows": [ … ] } },
  "warnings": [ "CSV column \"x\" is not in the config" ]
}
```

`nonAscii` appears only for columns with `expectAscii`. `maxLength.title` carries the value of the title column on that row, so the Data page can show the 665-character pinyin row (data row 1872) next to its Chinese title without any hand-typed Chinese in the config. Row numbers are data rows, 1-based, header excluded.

## 6. Runtime (Requirements 3 to 7, 9, 10)

### 6.1 Modules

| Module | Responsibility | Pure (unit-testable) |
|---|---|---|
| `store.mjs` | Fetch `records.json` and `meta.json`. Build the index: lowercased haystack per row, per-facet dictionary and `Uint32Array` of value IDs, `Float64Array` for number columns (`NaN` = missing) | yes (given parsed JSON) |
| `query.mjs` | `run(store, state)` → `{ ids, total, facetCounts }`. Search, filters, sort | yes |
| `urlstate.mjs` | `parse(hash)` and `serialize(state)` | yes |
| `dom.mjs` | `h(tag, attrs, …children)`. Strings become text nodes. No `innerHTML` anywhere | no |
| `views/list.mjs` | Search box, filter panel, results table, pager | no |
| `views/record.mjs` | Record detail, citation, "Back to results" | no |
| `views/data.mjs` | Data and sources page from `meta.json` | no |
| `export.mjs` **(cut, not built)** | Build CSV text from `ids` (RFC 4180 quoting, CRLF, UTF-8 BOM prefix) and trigger download | yes (text building) |
| `app.mjs` | Router, load, error display, focus management | no |

### 6.2 State and URL (Requirement 6)

```
state = { q, facets: { key: Set<value> }, ranges: { key: { min, max, missing } }, sort: { key, dir }, page }
view  = list | record(id) | data
```

| View | Hash |
|---|---|
| List | `#/?q=pi+tan&f.city=PEKING&f.city=TIENTSIN&r.freq_khz=500..1600&sort=freq_khz:desc&p=2` |
| Record | `#/r/182` (the list parameters may follow, so "Back to results" restores the view) |
| Data page | `#/data` |

- `f.<key>` repeats once per selected value. An empty value (`f.county=`) means "not listed".
- `r.<key>` is `min..max`, either side optional (`500..`, `..1600`), or the word `missing`.
- Built with `URLSearchParams`, so Chinese and punctuation are percent-encoded correctly.
- Unknown keys, bad numbers and out-of-range pages are dropped silently. A record ID outside 1 to N shows "Record not found" with a link back.

### 6.3 Query algorithm (Requirements 3 and 4)

1. Parse `q` into terms with `/"([^"]+)"|(\S+)/g`, lowercase them. A quoted term is an exact phrase (3.9). An unmatched quote is treated as an ordinary character.
2. Allocate `mask = new Uint32Array(N)`. Bit 0 is the text constraint. Each active facet or range filter gets the next bit (up to 31 constraints).
3. One pass over all rows sets a bit when the row fails that constraint. Text: any term not found with `indexOf` in the row's haystack. Cells are joined with `\u0001` so a term cannot match across two columns.
4. Results are rows with `mask === 0`.
5. Facet `f` count for value `v` = rows where `(mask & ~bit(f)) === 0` and the row has value `v`. This is the standard "count with the other filters applied" rule (4.4), and it is computed in the same pass.
6. Missing values: facet value ID for `""` is its own entry, shown as "(not listed)" (4.5). A range filter with `missing` selects rows where the cell is empty. A range with min or max set excludes rows with no value.
7. Sort (5.2): numbers by value, text by plain UTF-16 code-unit comparison (`<`, so results do not depend on the browser's locale), missing last in both directions, ties by ascending row number.

Search normalisation is lowercase only and applies to the index, never to stored values. There is no Chinese variant folding (see Out of scope).

### 6.4 Facet list behaviour (Requirement 4.8)

Values are ordered by global frequency, computed once at load, so the list does not reorder as filters change. Each facet shows its 50 most frequent values, plus any selected values, plus up to 50 matches of what the visitor types in the facet's own find box (which searches all values). Counts are updated in place, and a value with count 0 stays visible but dimmed. Ming "Printer" has 4,441 values and "County" has 706, so this path is exercised by real data.

### 6.5 Rendering and safety

- All data is inserted through `h()` as text nodes. Highlighting splits text into text nodes and `<mark>` elements. The matcher uses an escaped regular expression with the `i` flag, so lower-casing cannot shift character positions.
- A `<meta http-equiv="Content-Security-Policy">` in the shell: `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'`. No inline scripts or styles anywhere.
- Rendering is a full re-render of the results region on each state change, except the search input, which is never replaced. Facet counts update in place.
- Search input is debounced by 50 ms.
- Failure cases: fetch error or invalid JSON shows a plain message with the failing file name. `<noscript>` explains that JavaScript is needed.

### 6.6 UI and accessibility (Requirement 9)

- Landmarks: skip link, `header`, `main`, `footer`. One `h1`. Search is a `role="search"` region with a visible label.
- Results are a real `<table>` with `<caption>` (visually hidden), `<th scope="col">` and sort buttons that set `aria-sort`. The first cell is a link to the record.
- Result count lives in a `role="status"` element. It is the only live region.
- Facets are `<fieldset>` + `<legend>` with checkboxes. Filters sit in a left column from 900 px wide, and in a collapsible `<details>` below that.
- At 360 px the table rows become stacked cards (CSS only; labels come from `data-label`).
- On opening a record or the Data page, focus moves to its `h2`. "Back to results" returns focus to the row's link.
- A line break inside a value is shown with CSS `white-space: pre-line` on the record view and in facet labels. In the results table it collapses to a space, which is only a display choice. `records.json` keeps the exact characters, and the export writes them back inside quotes.
- Chinese text gets `lang` from the column config (`zh-Hant` for Ming). Font stack: `"PingFang TC","Microsoft JhengHei","Noto Sans CJK TC","Source Han Sans TC",system-ui,sans-serif`. No web fonts.
- CSS custom properties hold all colours. Both apps' accent colours are chosen to be at least 4.5:1 on their background. `theme.css` can override the variables only.
- Footer on every view: the citation (verbatim), a link to the Data page, a link to the original CSV, and a link back to the landing page.

### 6.7 Export (Requirement 7) **CUT on 2026-12-04, not built**

Kept for the record. The owner cut Requirement 7 after the feature freeze (requirements.md section 4, decision 9; task 2.11). There is no `export.mjs`, no export test and no download button. The design was:

`ids` in current order → header row from `meta.headers` (original CSV headers) → rows from `records.json` → quote a cell if it contains `"`, `,`, CR or LF → CRLF line ends → prepend `\uFEFF`. Test: parse the export with `csv-parse` and compare to the matching source rows.

## 7. Deployment (Requirement 8)

`.github/workflows/pages.yml`, triggered on push to `main` and manual dispatch:

1. `test` job: checkout, Node 24, `npm ci`, `npm test`, `npm run build`, install Chromium, `npm run test:e2e`.
2. `deploy` job (needs `test`): upload `dist/` with `actions/upload-pages-artifact`, deploy with `actions/deploy-pages`. Permissions: `pages: write`, `id-token: write`.

A failing test therefore blocks deployment (14.3). One manual step for the owner: Settings → Pages → Source: GitHub Actions.

Local preview: `npm run serve` runs `shared/build/serve.mjs`, a 40-line static server with `--base /archivekit` to mimic the Pages sub-path. It is a development convenience only. The deployed site never uses it. Opening `dist/index.html` from the file system does not work, because browsers block ES modules on `file://`. The README says so.

Repository and URLs: the repository is the existing `yuhui2022/archivekit` (lowercase). The workflow lives on `main`. Live URLs:

- `https://yuhui2022.github.io/archivekit/`
- `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/`
- `https://yuhui2022.github.io/archivekit/apps/ming-print-index/`

The repository already has a prototype from 30 Nov and a live Pages site. The new layout is pushed as ordinary commits on top of `main`. The prototype stays in git history. The old files that the new layout replaces are listed in task 0.4. No force-push.

Pages source: the owner sets Settings → Pages → Source to "GitHub Actions" **after the commit that adds `.github/workflows/pages.yml` is on `main`** (task 1.8). Before that moment the setting has no workflow to run. Pages is already enabled on this repository for the prototype, so the live prototype site may be unavailable or stale between switching the source and the first successful deploy. I have not verified which.

Landing page: the hand-written root `index.html` copied into `dist/`. It links to `apps/broadcast-1965/` and `apps/ming-print-index/` with relative URLs. A repo-rules test checks that each link target exists in `apps/`.

## 8. Test plan and traceability

| Requirement | Test | Type |
|---|---|---|
| 1.x | `config.test.mjs`: valid configs pass. One invalid fixture per rule in section 4 fails with the expected path | unit |
| 2.1, 2.2 | `csv.test.mjs`: BOM, CRLF, LF, quoted commas, quotes, embedded newline, leading zeros, Chinese. Parse then re-serialise equals input values | unit |
| 2.3 to 2.9 | `report.test.mjs`, `emit.test.mjs` (build twice, compare hashes), `integrity.test.mjs` | unit + integrity |
| 3.1 to 3.5, 3.9 | `query.test.mjs`: case, Chinese substring, multi-term AND, phrase, no cross-column match | unit |
| 3.7 | `latency.spec.mjs` (section 8.1): end-to-end in Chromium on the Ming app. Fails when the median exceeds 1,000 ms. Reports the median against the 200 ms target | e2e |
| 4.x | `query.test.mjs`: counts with other filters applied, missing choice, range with and without missing, 50-value cap with find box | unit |
| 5.2 | `sort.test.mjs`: numeric order, missing last both ways, stable ties | unit |
| 5.3 to 5.6, 6.x | `urlstate.test.mjs`: round trip, Chinese values, bad input dropped. `record.spec.mjs`: record URL, citation shown | unit + e2e |
| 7.x | `export.test.mjs`: quoting, BOM, CRLF, round trip (cut, not built) | unit |
| 8.2 | `subpath.spec.mjs`: serve `dist/` under `/archivekit/`, both apps load | e2e |
| 8.7 | `repo-rules.test.mjs`: runtime files import no package and no `node:` module. `dist/` has no `node_modules`, `package.json` or `csv-parse` | unit |
| 8.8 | `static-only.spec.mjs`: serve `dist/` with Python `http.server`, then search and filter in both apps | e2e |
| 8.5 | `offline.spec.mjs`: load, `setOffline(true)`, search and filter still work | e2e |
| 8.6, 14.4 | `repo-rules.test.mjs`: no `http(s)://` in runtime files except documented links, no analytics strings | unit |
| 9.x | `a11y.spec.mjs`: axe on list, record and data views of both apps, fail on `serious` or `critical`. Viewport 360 px has no horizontal scroll | e2e |
| 10.x, 11.x, 12.x | `data-page.spec.mjs`: each quirk and citation appears on the Data page. Labels and glosses match the approved table | e2e |
| 13.2 | `third-archive.test.mjs`: build `shared/test/fixtures/third-archive/` with an unmodified Core and check output | unit |
| 14.2 | `integrity.test.mjs` + `<id>.expected.json` (see below) | integrity |
| 13.1, 13.5 | `repo-rules.test.mjs`: app folders hold only the allowed files. README names `npm run build` and Node. `shared/runtime` and `shared/build` contain no app-specific strings (`broadcast`, `ming`, `FBIS`, the row 1872 title) | unit |
| 14.5 | `repo-rules.test.mjs`: `.gitattributes` has `*.csv -text`. `git hash-object` equals `git hash-object --no-filters` equals the pinned blob hash for each CSV | unit |
| 15.x, 10.5 | `repo-rules.test.mjs`: layout, MIT text, `.kiro` not ignored. README has the three licence statements, both citation strings, and neither banned sentence ("MIT covers everything", "no licence is claimed for either dataset") | unit |
| 15.7 | covered by the row above | unit |
| English only | `npm run lint:lang` (see section 9) | lint |

### 8.1 End-to-end test: "Performance: search under 1 second, target 200 ms" (Requirement 3.7)

This test is kept even if other items are cut. The minimum version is about 40 lines of Playwright.

1. Serve `dist/` and open the Ming app. Record the time from navigation start until the result count shows 10,021. This is the load time.
2. Clear the box. For each of 3 queries (`江蘇`, `pi tan`, `juan`), 10 times: record `t0`, type the query with `keyboard.type` (no delay), wait until the result count element shows the final number **and** the first result row has rendered, record `t1`. Clear the box and wait for 10,021 again.
3. Report the median and the worst of the 30 samples, and the load time. Write them to the job log and to `test-results/latency.json`.
4. **Fail** when the median is over 1,000 ms or the load time is over 1,000 ms. **Warn** when the median is over 200 ms.

Timing includes debounce (50 ms), search, the facet pass and the DOM update, so it measures what a visitor sees. Headless CI machines are slower than a laptop, so the hard gate is the 1 s figure, and the README quotes the measured median together with the machine it was measured on.

### 8.2 Data-integrity test (Requirements 2.2, 14.2)

The rule is: **Chinese and all other data values stay unchanged, and a test checks it.** For each app:

1. SHA-256 of `data.csv` equals the pinned value in `<id>.expected.json` and in `source.sha256`.
2. The test re-reads `data.csv` with its own 30-line RFC 4180 reader (not `csv-parse`), builds `records.json` with the real build, and asserts equal row count and equal cells, row by row. Two independent parsers agreeing removes the risk of a shared parser bug.
3. The quirks in requirements section 1.2 are asserted from `<id>.expected.json`:
   - Broadcast: 569 rows; 273 empty `power_w`; rows 182 and 183 identical; row 516 has an empty `station`; exactly 4 `city` cells that contain a comma.
   - Ming: 10,021 rows; the 5 adjacent duplicate pairs; 45 rows with non-ASCII pinyin; exactly 40 `刻书者` cells that contain a bare LF (and no CR) inside the cell, in both `records.json` and the exported CSV (export was cut, so in `records.json` and the served CSV); exactly 720 `县名` cells equal to the two ASCII apostrophes `''`; data row 1872 has title `高季迪賦姑蘇雜咏一卷` and a pinyin value of exactly 665 characters (the test pins its SHA-256, so any truncation fails).
4. The served copy `dist/apps/<id>/data/<id>.csv` is byte-identical to `data.csv`.

## 9. Language policy check (Requirement 15.5)

`npm run lint:lang` fails when CJK characters (`\u3400–\u9fff`, `\uf900–\ufaff`, `\u3000–\u303f`, `\uff00–\uffef`) appear in:

- any file in `shared/` except `shared/test/`;
- `README.md` and `.kiro/steering/*.md`, outside backtick spans and outside the exact Ming citation string;
- the config fields `title`, `description`, `ui.*`, `label`, gloss values.

Exempt by design: `data.csv`, config `header` values, `citation`, `qualityNotes[].text`, gloss keys, `.kiro/specs/`, `tests/`. Commit messages follow the rule by convention.

## 10. Kiro usage plan (Requirement 16)

### 10.1 Specs

| Spec | Scope | When created |
|---|---|---|
| `.kiro/specs/archivekit/` | Core (the template): Requirements 1 to 10, 13 to 17 | Done (requirements, design), tasks next |
| `.kiro/specs/broadcast-1965/` | Requirement 11: config, filters, Data page quirks, e2e checks | Before building the app |
| `.kiro/specs/ming-print-index/` | Requirement 12: 11-column label table, glosses, 4,441-value printer facet, 665-character row | Before building the app |

The two app specs are short. Each is written, and approved by the owner, just before that app is built. Rules for both:

1. The app spec's first lines name `.kiro/specs/archivekit/` as the template spec and cite its requirement numbers. It adds only app-specific acceptance criteria.
2. An app spec SHALL NOT fork shared code. An app folder contains only `data.csv`, `archive.config.json` and optional `theme.css`.
3. When an app needs something the template lacks, the change is made in `shared/`, covered by a Core test, and recorded as a task in the Core `tasks.md`.
4. After every change to `shared/` made while building the second app, `npm run verify:apps` is run. It builds both apps, runs all unit and integrity tests, and runs the e2e suite against both apps. The task is not ticked until it passes for both.
5. `repo-rules.test.mjs` checks that `shared/runtime` and `shared/build` contain no app-specific strings.

### 10.2 Steering (`.kiro/steering/`)

| File | Inclusion | Content |
|---|---|---|
| `product.md` | always | Purpose, the Skeleton Crew claim, the two apps |
| `tech.md` | always | Decisions D1 to D10, "no new dependency without a spec change", no `innerHTML` |
| `structure.md` | always | Repository layout and the app-folder rule from section 3 |
| `data-integrity.md` | always | Never edit, clean, deduplicate, trim, translate or truncate data values. Never edit `data.csv`. Quirk list from requirements 1.2 |
| `language-policy.md` | always | English UI, docs, comments and commit messages. Chinese only in data, headers and the Ming citation |
| `citations.md` | `fileMatch` on `apps/**`, `README.md`, `index.html` | The two exact citation strings, and the three-way licence split below |

The three-way licence split, as written in `citations.md` and in the README:

1. **Code** in this repository is MIT licensed. MIT covers the code only, not the data.
2. **Broadcast 1965 data** uses the citation "Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain." The phrase "public domain" stays.
3. **Ming Print Index data** uses the citation "Source: 《全明分省分县刻书考》 (published bibliography of Ming-dynasty imprints), pinyin title index." It says nothing about licence or public domain, and no licence is claimed for the source book.

Banned sentences, checked by a test: "MIT covers everything" and "no licence is claimed for either dataset".

### 10.3 Hooks (`.kiro/hooks/`)

Format confirmed on 2026-12-02 from the Kiro hook tool: a JSON file `.kiro/hooks/<id>.json` with `version: "v1"` and a `hooks` array. Triggers are PascalCase (`PostFileSave`, `PostTaskExec`, `Stop`, and others). An action is either a `command` or an `agent` prompt. The first draft of this section assumed a "user triggered" event and "file edited" events. Neither exists in this Kiro version, so the plan changed:

| Hook file | Trigger | Action | Can it block? |
|---|---|---|---|
| `tests-after-task` | `PostTaskExec` | agent prompt: run `npm test`, run `verify:apps` after any `shared/` change, check the two CSV hashes, tick the task only if all pass | No (a prompt) |
| `tests-gate-on-stop` | `Stop` | command: `npm test`, extended in 1.4 and 1.5 to `npm test && npm run validate && npm run lint:lang` | **Yes.** Exit 1 keeps the agent working, with the failure as the reason |
| `validate-config-on-save` | `PostFileSave`, matcher `archive\.config\.json$` | command: `npm run validate` | No. For this trigger the documentation lists no effect for an exit code |
| `integrity-on-data-change` | `PostFileSave`, matcher `(data\.csv\|archive\.config\.json\|\.expected\.json)$` | command: `npm run test:integrity` | No. Same reason |
| `lint-language-on-save` | `PostFileSave`, matcher `\.(mjs\|css\|html\|md\|json)$` | command: `npm run lint:lang` | No. Same reason |

Consequences:

- The `Stop` gate is the one that enforces anything. Integrity tests live in `tests/integrity/*.test.mjs`, so `npm test` already includes them. The save-time hooks give early feedback in the Kiro session only.
- The "regenerate the README Kiro section" idea cannot be a hook, because there is no manual trigger. It is the manual steering file `.kiro/steering/readme-kiro-evidence.md`, which the owner invokes with `#readme-kiro-evidence` in chat.
- Hooks load at session start. A hook created in a session does not run until the next session, so I cannot show one firing in the session that created it. The README will state what was observed, and will not claim more.
- Hook commands run from the workspace root, so Kiro must be opened on `ArchiveKit/` for `npm test` to find `package.json`. The hook tool wrote its first two files to `d:\KIRO_WORK\.kiro\hooks` (the folder Kiro had open) and I moved them into the repo.

## 11. Schedule and risks

**Time.** The deadline is 5 Dec 06:00 Beijing (4 Dec 14:00 PT). At 2 Dec 16:00 Beijing, **about 62 hours** remain. An earlier version of this design said 38 hours. That was an arithmetic error and is corrected here. The work estimate is about 25 hours of effort, which is tight once the owner's review steps, account steps, sleep and the video are counted. The plan therefore sets target times and a feature freeze.

| Phase | Content | Effort | Target done (Beijing) |
|---|---|---|---|
| 0 | `git init` on top of the existing remote, `.gitattributes`, `.gitignore`, `package.json`, LICENSE check, steering, hooks, first push | 1.5 h | 2 Dec 19:00 |
| 1 | Build pipeline, unit tests, CI workflow, first deploy of the landing page | 4.5 h | 3 Dec 00:00 |
| 2 | Runtime: `store`, `query`, `urlstate`, views, CSS, unit tests | 8 h | 3 Dec 14:00 |
| 3 | Broadcast app: its spec, config, e2e | 2 h | 3 Dec 18:00 |
| 4 | Ming app: its spec, config, e2e, integrity test, cross-app re-verification | 3 h | 3 Dec 23:00 |
| 5 | Third-archive proof, latency test, static-only test, README, final CI | 3.5 h | 4 Dec 10:00 **feature freeze** |
| 6 | Demo video (under 3 min), YouTube upload, Devpost text, Kiro write-up, submit | 3 h | 4 Dec 22:00 (submit) |

After the freeze only bug fixes and submission work are allowed. Submission target is 4 Dec 22:00 Beijing, which leaves 8 hours before the deadline.

Cut order if a target is missed: **7 (export) first, then 3.9 (phrase search)**. The latency test is **not** cut. The minimum version (section 8.1) stays. Never cut: 2, 10, 11, 12, 14.2, 14.5, 15, 16, 17.

| Risk | Effect | Mitigation |
|---|---|---|
| Facet UI with 4,441 values is slow or unusable | Ming app unusable for Printer | Cap at 50 values plus find box (6.4). Benchmark already covers counting |
| Hooks cannot run commands in this Kiro version | Weaker Kiro evidence | Use `askAgent` hooks that run the same npm script |
| Playwright download fails on the owner's machine | No local e2e | Run e2e only in CI as the fallback |
| `gh` is not installed and git has no identity or login on this machine | The first push fails | Phase 0 uses plain git over HTTPS. Task 0.1 stops and asks the owner for a git identity and a GitHub login (Git Credential Manager is present) before any push |
| `core.autocrlf=true` rewrites the CSVs on commit | The SHA-256 pin breaks and the data is silently changed | `.gitattributes` with `*.csv -text` is the first commit. A test checks the blob hashes (14.5) |
| The remote already has a prototype with a different layout and a live site | A careless push is rejected, or overwrites history | Fetch first, commit on top of `origin/main`, no force-push. Task 0.4 lists the replaced files for the owner to confirm |
| GitHub Pages source is not set to "GitHub Actions" | The workflow runs but does not deploy | The owner sets it right after the commit with `pages.yml` is on `main` (task 1.8) |
| The YouTube upload and Devpost form need the owner's accounts | Blocks submission | Marked **[OWNER]** in `tasks.md`. Scheduled for 4 Dec, with 8 hours spare |
| Simplified-character search returns nothing on traditional data | Confusing for some users | Help text on the Ming app says values are traditional. Listed as out of scope |
| Row 1872 has a 665-character pinyin cell | Breaks layout | CSS `overflow-wrap: anywhere` in table and detail. Value is never truncated in the data |

## 12. Assumptions to confirm

Settled by the owner on 2026-12-02:

1. **Repository** is `yuhui2022/archivekit` (lowercase), already created. No new repository. Live URLs are lowercase (section 7).
2. **Licences** are the three-way split in section 10.2. My earlier reading was wrong and is replaced.
3. **Node** is accepted as a build-time step only (section 5.2).
4. **Specs:** the two app specs are separate from this one, as in section 10.1.
5. **Cut order:** export first, then phrase search. The latency test stays.

Still assumed, change if wrong:

1. `theme.css` is optional and may override colour variables only.
2. The prototype on GitHub (`shared/archivekit.js`, per-app `config.json` and `index.html`, spec `archivekit-template`, its three steering files, hook `csv-check.json`, `docs/kiro-usage.md`) is replaced by the new layout in a normal commit. The prototype's history stays in git. Task 0.4 asks you to confirm before that commit.
3. The prototype's `docs/kiro-usage.md` says the Kiro runs happen on 2 to 3 Dec. The new README "How Kiro was used" section replaces it. It is written from what happens in this project.
