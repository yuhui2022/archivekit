# ArchiveKit

ArchiveKit turns a research CSV and one config file into a searchable, filterable web archive. There is no server. The result is plain HTML, CSS, JavaScript, JSON and CSV files that any static host can serve. It deploys to GitHub Pages.

It is an entry in the Kiroween 2026 **Skeleton Crew** category: a small, reusable skeleton (the template in `shared/`), shown to work by two different archives built on it.

## Live

- Landing page: <https://yuhui2022.github.io/archivekit/>
- Broadcast 1965: <https://yuhui2022.github.io/archivekit/apps/broadcast-1965/>
- Ming Print Index: <https://yuhui2022.github.io/archivekit/apps/ming-print-index/>
- Source code: <https://github.com/yuhui2022/archivekit>

## The claim, and how far it held

The claim: **a new archive needs a CSV and one config file (`archive.config.json`), and no change to shared code.**

| App | Data | Rows | Config |
|---|---|---|---|
| [Broadcast 1965](apps/broadcast-1965/) | Chinese broadcast stations, from FBIS *Broadcasting Stations of the World 1965* | 569 | 28 lines |
| [Ming Print Index](apps/ming-print-index/) | A pinyin title index of Ming-dynasty block-print records | 10,021 | 38 lines |

How far it held, stated exactly:

- Broadcast 1965 was built with a CSV and a config, and no change to the template.
- Ming Print Index needed **one small change to the template**. Its help text has to say that a search typed in simplified Chinese characters finds nothing, and the template had no field for an app's own help text. The change is a generic, optional config field, `ui.helpText` (task 4.1a, [`4c8622c`](https://github.com/yuhui2022/archivekit/commit/4c8622c)). Before and after it, the built Broadcast data files and the rendered HTML of five Broadcast pages were byte-for-byte identical.
- Neither app folder holds any code. Each holds `data.csv` and `archive.config.json`, and a test checks that nothing else can be added.
- A third, tiny archive in [`shared/test/fixtures/third-archive/`](shared/test/fixtures/third-archive/) is built by the same unmodified code and is used by many of the tests.

## Quick start

```
npm ci
npm run build
npm run serve
```

Then open <http://127.0.0.1:8080/archivekit/> (the command prints the address). `npm run serve` serves `dist/` under `/archivekit/`, the way GitHub Pages does, so a link that only works at the site root shows up at once. Run `npm run build` first: `serve` reads `dist/`, which only `build` creates.

**To run the build you need Node.js 22 or later.** The tests were run on Node 24, and the workflow pins Node 24. **To view or host the built site you need no Node.js at all.** `dist/` is plain files, and the page makes no request to anything but its own files. The only dependencies are development tools: `csv-parse` (read by the build only, never copied to `dist/`), Playwright and axe-core.

## Make your own archive

You need a folder name, a CSV and a config. Nothing else, and no code.

1. Make the folder `apps/<id>/`. The id is lowercase letters, digits and hyphens, and it must equal the `id` in the config. Below it is `lighthouses`.
2. Put your CSV in it, named `data.csv`. Never edit the CSV afterwards to "tidy" it: the archive shows every cell exactly as it is.

```csv
name,country,year,note
Eddystone,England,1882,Fourth tower on the reef
Skerryvore,Scotland,1844,
Pharos of Alexandria,Egypt,,Ancient wonder
```

3. Write `apps/<id>/archive.config.json`. It says which header is which column, what to call it in English, and how it behaves.

```json
{
  "id": "lighthouses",
  "title": "Lighthouses",
  "description": "A small example archive of lighthouses.",
  "source": {
    "csv": "data.csv",
    "citation": "Source: the author's own notes."
  },
  "columns": [
    { "header": "name", "key": "name", "label": "Name", "type": "text", "search": true, "filter": null, "sort": true, "role": "title" },
    { "header": "country", "key": "country", "label": "Country", "type": "category", "search": true, "filter": "facet", "sort": true, "role": "subtitle" },
    { "header": "year", "key": "year", "label": "Year built", "type": "number", "search": false, "filter": "range", "sort": true, "role": "subtitle" },
    { "header": "note", "key": "note", "label": "Note", "type": "text", "search": true, "filter": null, "sort": false, "role": "detail-only" }
  ]
}
```

4. Check it, build it, and look at it:

```
npm run validate
npm run build
npm run serve
```

`validate` reports every problem in one pass, each with its place in the config (for example `columns[2].header "year" not found in data.csv`). Your archive is then at `http://127.0.0.1:8080/archivekit/apps/lighthouses/`.

5. Commit and push. The workflow in [`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs the tests, builds every app and publishes `dist/`.

What the config fields mean:

| Field | Values |
|---|---|
| `header` | The exact header in the CSV. It may be in any language. It is never shown as the label. |
| `key` | A short name, lowercase letters, digits and underscores. It is used in addresses. |
| `label` | The English text shown for the column. |
| `type` | `text`, `number` (digits with an optional minus and decimals, or empty) or `category`. |
| `search` | `true` puts the column in the search. |
| `filter` | `"facet"` (a category column, shown as checkboxes with counts), `"range"` (a number column) or `null`. |
| `sort` | `true` lets a visitor sort by the column. |
| `role` | Exactly one `title` (the link to the record). `subtitle` columns are in the list table. `detail-only` columns are on the record page. |

Optional: `lang` (a language tag for a column's text), `expectAscii`, `glosses` (an English note shown after a value, never replacing it), `qualityNotes`, `ui.searchPlaceholder`, `ui.helpText`, `ui.pageSize`, `defaultSort`, `source.expectRows` and `source.sha256` (the build fails if the file does not match them). The full list is in [`shared/schema/archive.config.schema.json`](shared/schema/archive.config.schema.json). An app may also add a `theme.css` that overrides the colour variables at the top of [`shared/runtime/archive.css`](shared/runtime/archive.css). No check enforces that it sets nothing else.

## What an archive has

- **A list** with search over the columns you choose, facet and range filters with counts, sorting on any column, 50 rows a page, and a link on each row to its record. Every search, filter, sort and page is in the address, so a link restores the view.
- **A record page** with every column, its English label and the value as stored. An empty value reads "not listed", never 0 or blank. A line break inside a value is shown as a line break.
- **A "Data and sources" page**, generated at build time from the data and the config: the citation, the row count, a dictionary of the columns with the original header beside the English label, how many values are missing, the exact duplicate rows with their row numbers, rows with no title, and rows with non-ASCII characters in a column that should be ASCII. Your notes from `qualityNotes` sit in the row of the column they are about.
- The original CSV, byte for byte, as a download.

Search is lowercase only and matches text inside a value. A quoted phrase such as `"pi tan"` must match exactly, spaces included, so it also matches inside a longer word.

## Checks that exist today

| Check | How to run it | What it covers |
|---|---|---|
| Unit and repository tests | `npm test` | 733 tests, all passing. The query engine, sorting, address handling, every view in a test DOM, the build, the stylesheet's colour contrast, and rules about the repository itself. |
| Data integrity, Broadcast 1965 only | `npm run test:integrity` | The file's SHA-256 and git blob hash, every cell of the built data read against a second, independent CSV reader, the served CSV byte for byte, and each known quirk. 37 tests, which include 27 that feed it damaged copies and require it to notice. |
| Browser tests | `npm run test:e2e` | 48 tests in Chrome: 14 on the small fixture archive and 34 on Broadcast 1965 (search, filters, sorting, paging, records, the Data page, a shared address, axe on three pages at 360 px and 1280 px, no sideways scroll, a click-timing check). |
| Language check | `npm run lint:lang` | Chinese appears only where it is data, a header, a gloss key, or the Ming citation. Everything else is English. |
| Config check | `npm run validate` | Every app's config against its CSV. |

The browser tests need Chromium (`npx playwright install chromium`) or an installed Google Chrome, which the config falls back to. They build the fixture and the real apps into `test-results/` and `dist/` and serve them on ports 47311 and 47312. The tests were written test-first, and each set was checked by putting deliberate bugs in the code and confirming a test fails (for example 30 bugs for the Data page, 28 for the stylesheet, 29 for Broadcast, 19 for the integrity check itself). Where a bug survived, the test was fixed, and the notes in [`tasks.md`](.kiro/specs/archivekit/tasks.md) say which.

The Pages workflow runs `npm test` and `npm run build` before it deploys, and a failing test blocks the deployment. It does **not** run the browser tests yet.

## Speed

The requirement is that a search answers in under 1 second, with 200 ms as the target. There is **no automated latency test yet**. What was measured, once, by hand: Chrome 158 on Windows 11, an Intel Core Ultra 9 285H with 31 GB of memory, a local server, the Ming app with all 10,021 rows. Twelve searches (Chinese and pinyin terms, phrases, a one-letter search that matches 10,009 rows, a term with no match) each took 65 to 90 ms from typing to the updated result count, including the 50 ms the page waits after the last keystroke and the test tool's own overhead. The first view was ready 283 ms after the page was opened. These are one machine and one run. They are not a gate.

## Known limits

- **Simplified Chinese does not match traditional text.** The Ming values are traditional characters, so a search typed in simplified characters finds nothing (`书` finds 0 records, `書` finds 955). There is no variant folding. The Ming page says so.
- **The filtered results cannot be downloaded.** The original CSV can, from the footer and from the Data page. A download of the filtered results was planned and cut after the feature freeze.
- **Ming Print Index has no automated integrity test and no automated browser test.** They were planned and skipped for time. Its data was checked once by hand on 4 Dec 2026 (every cell of the built data against the independent reader, the five known quirks, the served CSV with its byte order mark, 55 checks in Chrome including axe). Those checks were not kept. What does protect it today is the git blob hash pinned in `tests/repo-rules.test.mjs`, and the SHA-256 and row count declared in its config, which the build enforces.
- **The speed requirement is not covered by a test** (see "Speed").
- **Not everything in CI.** The workflow does not run the browser tests, and there is no test that serves `dist/` with a non-Node server. `npm run verify:apps` and `npm run loc` are placeholders that print "not implemented yet".
- **A small timing bug is known and left alone.** With a filter active, typing in the search box and then clicking "Clear search and filters" within 50 ms brings the typed text back (a typed range bound too). It needs the filter on, then typing, then the click inside that window. It is recorded as proposed task 4.1c in [`tasks.md`](.kiro/specs/archivekit/tasks.md).
- **Chinese headers are tagged by their column's language.** The Ming headers are simplified characters and the values are traditional, and the Data page tags a header with its column's `lang`, so the headers carry `zh-Hant`. The config has no separate language for a header. The pinyin column's header carries none.
- `theme.css` is supported and neither app uses it.

## Data and licences

The data is shown unchanged. The build reads the bytes, parses them, and writes every cell as a string exactly as read. Nothing is edited, trimmed, deduplicated, translated or corrected, and a test pins the git blob hash of each CSV. These quirks are real, are reported on each Data page, and stay as they are:

- **Broadcast 1965:** the power is empty in 273 of 569 rows (48%). Data rows 182 and 183 are an exact duplicate. Data row 516 has no station name (`TIENTSIN`, 920 kHz). Four `city` cells contain a comma (`LHASA, TIBET`).
- **Ming Print Index:** five exact duplicate pairs (rows 2196/2197, 6622/6623, 8334/8335, 9240/9241, 9573/9574). 45 rows have characters other than ASCII in the pinyin field. Row 1872 (`高季迪賦姑蘇雜咏一卷`) has a 665-character pinyin value, which is an error in the source index and not in the CSV file. 40 `刻书者` cells contain a line break. 720 `县名` cells hold two apostrophes (`''`) and no county name.

There are three licence statements, and they are kept separate.

1. **Code.** Code in this repository is MIT licensed. MIT covers the code only, not the data. See [`LICENSE`](LICENSE).
2. **Broadcast 1965 data.** It uses this citation, which says the publication is in the public domain, and the phrase stays:

   > Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain.

3. **Ming Print Index data.** It uses this citation. It says nothing about licence or public domain, and no licence is claimed for the source book. The data is shown with the citation only.

   > Source: 《全明分省分县刻书考》 (published bibliography of Ming-dynasty imprints), pinyin title index.

Each citation is shown in the footer, on every record page and on the Data page of its app, and it comes from `source.citation` in the app's config.

## How Kiro was used

The project was built with Kiro, spec first. The author wrote the brief and approved every step. Kiro's agent wrote the specs, the code and the tests, one task at a time, and stopped for approval after each. This section lists what is in the repository and what it did. Everything here can be checked in the linked files and commits.

### Specs

Three specs, each with `requirements.md`, `design.md` and `tasks.md`. The counts are the ticked and open `- [ ]` items in each `tasks.md`.

| Spec | What it covers | Tasks |
|---|---|---|
| [`archivekit`](.kiro/specs/archivekit/) ([requirements](.kiro/specs/archivekit/requirements.md), [design](.kiro/specs/archivekit/design.md), [tasks](.kiro/specs/archivekit/tasks.md)) | The template: 17 requirements, the build, the runtime, tests and submission. | 41 ticked, 14 open |
| [`broadcast-1965`](.kiro/specs/broadcast-1965/) ([requirements](.kiro/specs/broadcast-1965/requirements.md), [design](.kiro/specs/broadcast-1965/design.md), [tasks](.kiro/specs/broadcast-1965/tasks.md)) | The first app: its config, filters, the Data page figures, and the browser tests. | 4 ticked, 0 open |
| [`ming-print-index`](.kiro/specs/ming-print-index/) ([requirements](.kiro/specs/ming-print-index/requirements.md), [design](.kiro/specs/ming-print-index/design.md), [tasks](.kiro/specs/ming-print-index/tasks.md)) | The second app: the 11 labels, the glosses, the 4,441-choice Printer facet, the row 1872 report. | 4 ticked, 2 open |

The task counts are as of writing. A ticked task is not always a built one: the template spec ticks task 2.11 (cut) and tasks 4.3 and 5.2 (skipped for time), each with its reason written under it, and the Ming spec ticks its integrity task (M2) the same way. The open ones include task 4.4 (the Ming browser tests, not started) and the phase 6 tasks that are the author's to do.

The two app specs name the template spec in their first lines and add only what is particular to the app. Each was written and approved before its app was built, and each was checked against the real CSV first: the drafted config was built in a temporary folder and its pages rendered with the real code before the owner saw it.

### Steering files

Seven files in [`.kiro/steering/`](.kiro/steering/). Six are always included or included for matching files, and one is used by hand.

| File | Inclusion | What it did |
|---|---|---|
| [`product.md`](.kiro/steering/product.md) | always | Fixed the scope and the cut order, and was the reference when one planned feature was cut after the freeze. |
| [`tech.md`](.kiro/steering/tech.md) | always | Set the stack (plain ES modules, no framework, no runtime dependency) and the rule never to use `innerHTML`. Tests in `tests/repo-rules.test.mjs` scan the runtime for it. |
| [`structure.md`](.kiro/steering/structure.md) | always | Set the layout and the rule that an app folder holds only data and a config. A test checks both, and that `shared/` holds no string from either app. |
| [`data-integrity.md`](.kiro/steering/data-integrity.md) | always | Pinned the SHA-256 and git blob of both CSVs and listed the known quirks. The integrity test and the blob check come from it. The `''` County quirk was added to it on 4 Dec 2026. |
| [`language-policy.md`](.kiro/steering/language-policy.md) | always | Kept the interface English and Chinese to data only. `npm run lint:lang` enforces it. |
| [`citations.md`](.kiro/steering/citations.md) | files matching `apps/**`, `README.md`, `index.html` | Holds the two citation strings and the three-way licence split. A test compares this README and both app configs with it. |
| [`readme-kiro-evidence.md`](.kiro/steering/readme-kiro-evidence.md) | by hand (`#readme-kiro-evidence`) | The rules this section follows. It is a steering file and not a hook, because this Kiro version has no manual trigger event. |

### Hooks

Five hooks in [`.kiro/hooks/`](.kiro/hooks/).

| Hook | Trigger | Runs | What it checks |
|---|---|---|---|
| [`tests-gate-on-stop`](.kiro/hooks/tests-gate-on-stop.json) | `Stop` | `node shared/build/gate.mjs` | `npm test`, then `npm run validate`, then `npm run lint:lang`, stopping at the first failure. The only hook that can block anything. |
| [`tests-after-task`](.kiro/hooks/tests-after-task.json) | `PostTaskExec` | an agent prompt | Asks the agent to run the tests and check both CSV hashes before ticking a task. |
| [`validate-config-on-save`](.kiro/hooks/validate-config-on-save.json) | `PostFileSave` on `archive.config.json` | `npm run validate` | Each config against its CSV. |
| [`lint-language-on-save`](.kiro/hooks/lint-language-on-save.json) | `PostFileSave` on `.mjs`, `.css`, `.html`, `.md`, `.json` | `npm run lint:lang` | That Chinese stays out of the interface. |
| [`integrity-on-data-change`](.kiro/hooks/integrity-on-data-change.json) | `PostFileSave` on a CSV, a config or an expectation file | `npm run test:integrity` | The Broadcast integrity tests. |

What is recorded about them: the commands they run were run by hand during development and pass, and `node shared/build/gate.mjs` was run on its own several times. What is **not** recorded is whether each hook fired by itself in a Kiro session, so this README does not claim that. For the save hooks Kiro lists no effect for an exit code, so they give feedback and cannot block. A hook loads at the start of a session, so a hook created during a session did not run in that session.

### What it did in practice

- **A line-ending bug caught before it happened.** The machine has `core.autocrlf=true`, which would rewrite the CRLF line endings of both CSVs on commit and break their hashes. The commit that protects them, [`f2f7562`](https://github.com/yuhui2022/archivekit/commit/f2f7562), was made before any other file of the new layout: it adds `.gitattributes` with `*.csv -text`. A test pins the blob hashes.
- **A wrong count found and corrected.** An early draft said the Ming file had 40 quoted commas. Reading it for the parser showed it has no commas, and 40 cells with a line break inside, all in `刻书者`. The correction is recorded in task 0.3 of [`tasks.md`](.kiro/specs/archivekit/tasks.md), and the whole build was designed around real CSV parsing because of it.
- **A dependency changed.** `npm audit` flagged `csv-parse` 5.6.0, so the project uses 7.x (task 0.2).
- **A plan that did not match the tool.** The first design assumed hook events ("user triggered", "file edited") that this Kiro version does not have. Design section 10.3 records the change: the hooks above, and the manual steering file.
- **Tests that checked the tests.** After each feature, deliberate bugs were put into the code one at a time and a test had to fail. The first run often found a gap: a missing test for searching the ownership column, a test that read stale text, a check that compared the wrong thing. Each was fixed before the task was ticked. The counts are in [`tasks.md`](.kiro/specs/archivekit/tasks.md), for example 19 bugs for the integrity check ([`befc0c9`](https://github.com/yuhui2022/archivekit/commit/befc0c9)).
- **A real bug found by a browser test.** A filter clicked 46 to 49 ms after typing in the search box was lost, because the search timer fired between the click and the browser's `hashchange`. It was measured at exact timings, fixed in one line, and a test clicks at 30 timings to keep it fixed ([`1c5d97b`](https://github.com/yuhui2022/archivekit/commit/1c5d97b)).
- **A data quirk the owner had not listed.** While writing the Ming spec, 720 County cells holding two apostrophes turned up. It was shown as it is, reported, and added to the quirk list ([`3edd6f5`](https://github.com/yuhui2022/archivekit/commit/3edd6f5), [`fca64ea`](https://github.com/yuhui2022/archivekit/commit/fca64ea)).
- **Scope cut on purpose.** One planned feature was cut after the freeze ([`87eee1c`](https://github.com/yuhui2022/archivekit/commit/87eee1c)), the Ming integrity and browser tests were skipped for time, and a small Clear-button bug was recorded and left alone. All three are in the task list and in "Known limits" above.
- **A deployment failure that was not the code.** Pages run #12 passed its tests and its build and then failed at the deploy step, with "No artifacts named github-pages were found", although the upload step had reported success. The workflow file was unchanged from the runs before it.

### What did not work, or needed correction

- Two of the things above were wrong in a draft and were corrected: the 40 quoted commas, and the hook events.
- Three browser tests were wrong, not the code: one expected a page past the last page to show the last page (it shows page 1, as designed in task 2.5); one listed the Data page notes in the order of the config, while the page lists them in column order; and one searched two terms in the same box and read the old result before the page updated.
- Timing caused two failures. One was a test reading stale text. The other was a real bug in the page (above).
- Cutting scope was recorded, not hidden: the task list marks each cut or skipped task with its reason, and "Known limits" repeats them.

## Repository

| Path | What it is |
|---|---|
| `apps/broadcast-1965/`, `apps/ming-print-index/` | One folder per archive: `data.csv` and `archive.config.json`. |
| `shared/runtime/` | The browser code and the stylesheet (12 files). No framework and no dependency. |
| `shared/build/` | The build: it reads the CSV, checks the config, writes the report and copies files. Build-time only. |
| `shared/schema/` | The config schema. |
| `shared/test/` | Unit tests, helpers and the small third archive. |
| `tests/` | Integrity tests, repository rules and the browser tests. |
| `.kiro/` | The specs, steering files and hooks described above. It is committed and never ignored. |
| `.github/workflows/pages.yml` | Tests, build and publish to GitHub Pages. |
| `index.html` | The landing page. |

Line counts, measured with a short script on 4 Dec 2026, counting every line (blank lines and comments included) and leaving out the CSV files. There is no `npm run loc` yet, so this table is not checked by a test and may go out of date.

| Part | Lines | Files |
|---|---|---|
| `apps/broadcast-1965/` (config) | 28 | 1 |
| `apps/ming-print-index/` (config) | 38 | 1 |
| `shared/runtime/` | 2,859 | 12 |
| `shared/build/` | 1,504 | 8 |
| `shared/schema/` | 166 | 1 |
| Tests (`shared/test/` and `tests/`) | 9,827 | 43 |
