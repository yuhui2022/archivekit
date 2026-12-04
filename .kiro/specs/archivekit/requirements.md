# ArchiveKit: Requirements

Status: **APPROVED** on 2026-12-02, with the corrections recorded in section 4. Design is in `design.md`.

Amended 2026-12-02 after design review: latency gate (3.7), repository URLs (8.2, 17.2), static-only output and build-time-only Node (8.7, 8.8, 13.5), licence wording (10.5, 15.7), line-ending protection (14.5), repository (15.1). Details in section 4.

## 1. Introduction

ArchiveKit is a lean, spec-driven template that turns a research CSV into a searchable, filterable, static web archive. It has no backend and deploys to GitHub Pages.

The template is proven by two apps built on one shared foundation:

| App | Dataset | Source file (original name) | Repo path | Rows |
|---|---|---|---|---|
| **Broadcast 1965** | Chinese broadcast stations, FBIS *Broadcasting Stations of the World 1965* | `Broadcast1965_FBIS_569rows.csv` | `apps/broadcast-1965/data.csv` | 569 |
| **Ming Print Index** | Pinyin title index of Ming-dynasty block-print records | `MingPrintIndex_10021rows.csv` | `apps/ming-print-index/data.csv` | 10,021 |

The claim being tested is: **a new archive needs a CSV and one config file, and no change to shared code.**

### 1.1 Glossary

- **Core**: the shared ArchiveKit code and build tooling in `shared/`.
- **App**: a folder under `apps/` containing one dataset, its config, and its app-specific styling. It builds into one static site.
- **Dataset config**: the single declarative file (`archive.config.json`) an app provides to describe its CSV.
- **Record**: one CSV data row. Its ID is its 1-based data row number (the header is not counted).
- **Facet**: a filter built from the distinct values of a column, shown with counts.
- **Missing value**: an empty cell in the CSV.

### 1.2 Known data characteristics (measured on the supplied files and confirmed by the owner)

Both files parse with no ragged rows. Both need a real CSV parser, for different reasons (measured 2026-12-02):

- Broadcast: 4 quoted cells contain a comma, all in `city`.
- Ming: 40 quoted cells contain a line break inside the cell, all in `刻书者` (for example `繼錦堂` and `商濬` on two lines). Each is a bare LF inside the quotes. The row terminators are CRLF. A reader that splits the file by lines would break these 40 rows. The line break is part of the value and is kept unchanged. No Ming cell contains a comma.

**None of the quirks below may be fixed, removed or hidden.**

**Broadcast 1965** (UTF-8 without BOM, CRLF, English uppercase text, 6 columns)

- `power_w` is empty in 273 of 569 rows (48%).
- 1 exact duplicate row: data rows 182 and 183, `PEKING, RADIO PEKING/CHUNGYANG J.K.T., GOVT, 20000, 85.71, 3500` (3500 kHz).
- 1 row with no station name: data row 516, `TIENTSIN`, 920 kHz.
- `ownership` is empty in 11 rows. `wavelength_m` and `freq_khz` are always present and numeric (218 to 19,260 kHz).

**Ming Print Index** (UTF-8 with BOM, CRLF, 11 columns, simplified-Chinese headers, traditional-character values)

- Columns: `拼音首字母`, `书名`, `书名拼音`, `定位单元`, `定位页中文`, `定位页`, `来源`, `县名`, `刻书者`, `合表行号`, `备注`.
- 5 exact duplicate rows, each an adjacent pair: data rows 2196/2197, 6622/6623, 8334/8335, 9240/9241, 9573/9574.
- 45 rows have non-ASCII characters in the pinyin field `书名拼音`.
- One 10-character title, `高季迪賦姑蘇雜咏一卷` (data row 1872), has a 665-character pinyin value. **This is an error in the source index, not in the CSV file.** It is reported and displayed as-is. The next longest pinyin value has 424 characters.
- Missing values: `县名` 831, `刻书者` 755, `合表行号` 738, `定位页` 2 (and `定位页中文` 2). `备注` is empty in 7,348 rows and holds 105 distinct notes in the other 2,673.
- `定位单元` has 28 distinct values (examples: `浙江`, `福建`, `江蘇家刻`, `釋卷`). `来源` has 2: `轉寫` (9,007 rows) and `對賬修正` (1,014 rows).
- `定位页` and `合表行号` are always digits when present.
- 40 `刻书者` cells contain a bare LF inside the cell (see the paragraph above). Line endings in the file are otherwise CRLF.
- 720 `县名` cells hold the two ASCII apostrophes `''` (`U+0027 U+0027`) and not a county name. It is the third most common County value. Found on 4 Dec 2026 while writing the Ming app spec, and added to this list by the owner the same day.

## 2. Requirements

Priority: **M** = must have for submission, **S** = should have.

### Requirement 1: Declarative dataset config (M)

**User story:** As a researcher, I want to describe my CSV in one config file, so that I can build an archive without writing code.

**Acceptance criteria**

1. WHEN an app provides a dataset config, THE Core SHALL build a working archive from the config and the CSV alone.
2. THE dataset config SHALL let each column declare: source header, English display label, type (`text`, `number`, `category`), whether it is searchable, whether it is a filter, whether it is sortable, its role in the result list (`title`, `subtitle`, `detail-only`), and its language tag for display.
3. THE dataset config SHALL hold the app title, description, source citation string and data-quality notes.
4. WHEN a config references a header that is not in the CSV, THE build SHALL fail and name the missing header.
5. WHEN the CSV has a header that the config does not mention, THE build SHALL emit a warning and keep that column in the record detail view.
6. WHEN a `number` column contains a non-numeric, non-empty cell, THE build SHALL fail and report the row number and value.

### Requirement 2: Faithful, reproducible data ingestion (M)

**User story:** As a researcher, I want the archive to show exactly what my CSV says, so that I can cite it.

**Acceptance criteria**

1. THE build SHALL read CSV files with or without a UTF-8 BOM, with CRLF or LF line endings, and with quoted cells that contain commas, quotes or line breaks. A bare LF inside a cell SHALL stay a bare LF, and a CRLF inside a cell SHALL stay a CRLF.
2. THE build SHALL preserve every cell value unchanged. This includes Chinese characters, case, spacing and leading zeros. THE build SHALL NOT translate, normalise, deduplicate, trim, truncate or correct any value.
3. WHEN the build finishes, THE build SHALL write a report with: row count, per-column missing count, per-column distinct count, per-column longest value (length and row), the count and row numbers of exact duplicate rows, and the rows with no value in a column the config marks as `title`.
4. WHEN the CSV contains exact duplicate rows, THE build SHALL keep them and list them in the report.
5. THE build SHALL be deterministic: the same CSV and config produce byte-identical output.
6. THE published site SHALL offer the original, unmodified CSV for download.
7. WHEN the CSV row count differs from the row count declared in the config, THE build SHALL fail.
8. WHEN the config declares a SHA-256 for the CSV and the file's hash differs, THE build SHALL fail. This declaration is optional for new archives and set for both shipped apps.
9. WHEN a column is declared as ASCII-only in the config, THE report SHALL count the rows with non-ASCII characters in it.

### Requirement 3: Full-text search (M)

**User story:** As a visitor, I want to type a word and see matching records instantly, so that I can find things without learning a query language.

**Acceptance criteria**

1. WHEN a visitor types in the search box, THE archive SHALL show matching records and update the result count without a page reload.
2. THE archive SHALL search only columns marked searchable.
3. THE search SHALL be case-insensitive for Latin text.
4. THE search SHALL match Chinese text by substring, without requiring word segmentation.
5. WHEN a visitor enters several space-separated terms, THE archive SHALL return only records that match all terms.
6. THE archive SHALL highlight matched text in the result list.
7. **Performance: search under 1 second, target 200 ms.** WHILE the dataset has up to 10,000 records, THE archive SHOULD show updated results within 200 ms of the last keystroke on a mid-range laptop, and SHALL show them within 1 second. An end-to-end browser test measures the time from the last keystroke to the updated result count and rows in the page. The test reports the median and fails when the median exceeds 1 second. A measurement of the search logic alone does not satisfy this criterion.
8. THE archive SHALL use only static files. It SHALL NOT call any server or third-party API at runtime.
9. (S) WHEN a term is wrapped in double quotes, THE archive SHALL match the exact phrase, so that multi-syllable pinyin such as `"pi tan"` can be searched as one unit.

### Requirement 4: Filters (M)

**User story:** As a visitor, I want to narrow records by category and range, so that I can explore subsets of the dataset.

**Acceptance criteria**

1. THE archive SHALL show a facet for each `category` column marked as a filter, listing distinct values with record counts. Several values in one facet combine with OR.
2. THE archive SHALL show a min/max range filter for each `number` column marked as a filter.
3. WHEN several filters and a search term are active, THE archive SHALL return records that satisfy all of them.
4. WHEN a filter changes, THE archive SHALL update facet counts to reflect the other active filters.
5. THE archive SHALL let a visitor filter for records where a column has a missing value, in every facet and range filter.
6. THE archive SHALL provide a single control that clears all search terms and filters.
7. WHEN no record matches, THE archive SHALL show an empty-state message and the active filters.
8. WHEN a facet has more than 50 distinct values, THE archive SHALL show the 50 most frequent and a type-to-find box that searches all of the facet's values.

### Requirement 5: Results list, sorting and record detail (M)

**User story:** As a visitor, I want to scan results, sort them and open one record, so that I can read the full entry.

**Acceptance criteria**

1. THE archive SHALL show results as a paged list so that 10,000 records do not slow the page.
2. WHEN a visitor chooses a sortable column, THE archive SHALL sort ascending or descending. Number columns SHALL sort numerically, and missing values SHALL sort last in both directions. Ties SHALL keep CSV order.
3. WHEN a visitor opens a record, THE archive SHALL show every column with its English label and its original value.
4. THE archive SHALL show a missing value as an explicit "not listed" marker. It SHALL NOT show it as `0` or as a blank.
5. WHEN a visitor opens a record, THE archive SHALL give it a URL that opens the same record when shared.
6. THE record detail view SHALL show the dataset citation string from the config, verbatim.

### Requirement 6: Shareable state (M)

**User story:** As a researcher, I want to share or cite an exact view, so that others see what I see.

**Acceptance criteria**

1. THE archive SHALL store the search text, filters, sort, page and open record in the page URL.
2. WHEN a visitor opens such a URL, THE archive SHALL restore the same view.
3. THE URL scheme SHALL work on GitHub Pages without server-side rewrites.

### Requirement 7: Export (S) **CUT on 2026-12-04, not built**

**Cut:** the feature freeze passed and time is short, so the owner cut this requirement, as the cut order in `tasks.md` and `design.md` allows (decision 9 in section 4). It stays below for the record. The archive offers no export of filtered results. The original CSV is still offered for download (Requirement 2.6).

**User story:** As a researcher, I want to download what I filtered, so that I can analyse it elsewhere.

**Acceptance criteria**

1. WHEN a visitor chooses export, THE archive SHALL download the currently filtered records as a CSV with the original headers, all original columns and unchanged values, in the current sort order.
2. THE exported CSV SHALL open in Excel with Chinese characters intact.

### Requirement 8: Static deployment (M)

**User story:** As a maintainer, I want to publish with no server, so that hosting is free and permanent.

**Acceptance criteria**

1. THE build SHALL output a folder of static files with no server component.
2. THE site SHALL work when served from a repository sub-path. The live URLs are `https://yuhui2022.github.io/archivekit/`, `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/` and `https://yuhui2022.github.io/archivekit/apps/ming-print-index/`.
3. THE repository SHALL include a GitHub Actions workflow that builds both apps and publishes them to GitHub Pages.
4. THE published site SHALL have a landing page (`index.html` at the repository root) that links to both apps.
5. WHEN the page has loaded, THE archive SHALL keep working with the network disconnected.
6. THE site SHALL load no external fonts, analytics or CDN scripts.
7. THE deployed site SHALL consist only of static HTML, CSS, JavaScript, JSON and CSV files. Node.js and the CSV parser SHALL be used only at build time. The build script's only job is to parse the CSV to JSON and copy files. THE deployed files SHALL NOT include or import `csv-parse` or any other package.
8. THE site SHALL work when served by any static file server. An automated test SHALL serve the built output with a non-Node static server (Python `http.server`) and check that both apps load, search and filter.

### Requirement 9: Accessibility, responsiveness and CJK text (M)

**User story:** As a visitor on any device, I want a readable and usable archive.

**Acceptance criteria**

1. THE archive SHALL be fully usable with a keyboard, with visible focus and labelled controls. A line break inside a cell SHALL be shown as a line break on the record view, and the stored value SHALL NOT change.
2. THE archive SHALL meet WCAG 2.1 AA colour contrast.
3. THE archive SHALL be usable at 360 px viewport width.
4. THE archive SHALL render Chinese characters using a system CJK font stack and SHALL set `lang` attributes on Chinese text (`zh-Hant` for the traditional-character Ming values).
5. THE archive SHALL have no automated accessibility violations at the "serious" or "critical" level in the check defined in the design.

### Requirement 10: Provenance and data-quality page (M)

**User story:** As a reader, I want to know where the data came from and how reliable it is, so that I can judge it.

**Acceptance criteria**

1. EACH app SHALL have a "Data and sources" page generated from the dataset config and the build report.
2. THE page SHALL show: the citation string, row count, a column dictionary (label, original header, type, missing count), and the data-quality notes.
3. THE column dictionary SHALL show the original header next to the English label.
4. THE data-quality counts SHALL come from the build report. Explanatory notes SHALL come from the config. Neither SHALL be hand-edited into generated output.
5. THE archive SHALL show citation strings exactly as given in the config. Licence statements SHALL follow this three-way split, and nothing else about licences SHALL be stated:
   1. **Code** in the repository is MIT licensed. The MIT licence covers the code only, not the data.
   2. **Broadcast 1965 data:** the citation in 11.6, which says the publication is public domain. That phrase SHALL NOT be removed or reworded.
   3. **Ming Print Index data:** the citation in 12.9, which says nothing about licence or public domain. No licence is claimed for the source book. The data is shown with the citation only.

### Requirement 11: Broadcast 1965 app (M)

**User story:** As a historian of Chinese radio, I want to explore the 1965 station list, so that I can see where stations were and how they were licensed and tuned.

**Acceptance criteria**

1. THE app SHALL use the columns `city`, `station`, `ownership`, `power_w`, `wavelength_m`, `freq_khz`, labelled in English with units.
2. THE app SHALL search `city`, `station` and `ownership`.
3. THE app SHALL offer filters for city, ownership, power (W), frequency (kHz) and wavelength (m).
4. THE app SHALL show `power_w` as "not listed" when it is empty. The Data page SHALL state that 273 of 569 records (48%) have no power value.
5. THE app SHALL show all 569 supplied rows. The Data page SHALL report, without removing them: the exact duplicate row (data rows 182 and 183), and the row with no station name (data row 516, TIENTSIN, 920 kHz).
6. THE app SHALL show this citation verbatim in the record detail view, the footer, the Data page and the README: **"Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain."**

### Requirement 12: Ming Print Index app (M)

**User story:** As a researcher of Ming printing, I want to look up titles in Chinese or pinyin and filter by place and printer, so that I can trace where works were printed.

**Acceptance criteria**

1. THE app SHALL show English UI labels for the 11 Chinese headers using exactly the labels in the table below, and SHALL keep all cell values in their original Chinese or pinyin.

   | Header | English label | Note |
   |---|---|---|
   | 拼音首字母 | Pinyin Initial | |
   | 书名 | Title | |
   | 书名拼音 | Title in Pinyin | |
   | 定位单元 | Source Section | The province or category section of the source book, e.g. 浙江, 福建, 江蘇家刻, 釋卷 |
   | 定位页中文 | Location Page (Chinese) | |
   | 定位页 | Location Page | |
   | 来源 | Source | |
   | 县名 | County | |
   | 刻书者 | Printer | |
   | 合表行号 | Combined Table Row No. | |
   | 备注 | Notes | |

2. THE app SHALL search by Chinese title (`书名`), pinyin title (`书名拼音`), county (`县名`) and printer (`刻书者`).
3. THE app SHALL offer filters for Pinyin Initial, Source Section, Source, County and Printer, including the "not listed" choice from Requirement 4.5 so that records with no county or no printer can be found.
4. THE app SHALL show Location Page as a number and keep Location Page (Chinese) visible on the record.
5. THE app SHALL show Notes on the record and flag records that have one.
6. THE app SHALL show an English gloss next to the two Source values without changing the stored value: `轉寫` = "Transcription" (row transcribed from the printed book), `對賬修正` = "Reconciliation Correction" (row corrected after cross-checking against the combined table).
7. THE app SHALL stay responsive on all 10,021 rows and meet Requirement 3.7.
8. THE Data page SHALL report, without correcting them: the 5 duplicate row pairs, the 45 rows with non-ASCII characters in the pinyin field, and the 665-character pinyin value on `高季迪賦姑蘇雜咏一卷` (data row 1872), with the note that this is an error in the source index and not in the CSV file.
9. THE app SHALL show this citation verbatim in the record detail view, the footer, the Data page and the README: **"Source: 《全明分省分县刻书考》 (published bibliography of Ming-dynasty imprints), pinyin title index."** THE app SHALL NOT describe the data or the book as public domain, and SHALL NOT claim a licence for the book.

### Requirement 13: Template reuse proof (M)

**User story:** As a hackathon judge, I want evidence that the foundation is reusable, so that I can credit the Skeleton Crew category.

**Acceptance criteria**

1. EACH app folder SHALL contain only: its CSV, its dataset config, and optional styling tokens. Neither app SHALL contain a copy of Core code.
2. WHEN a third CSV and config are added in a new folder, THE build SHALL produce a working archive with no change to Core. A test using a small fixture CSV SHALL verify this.
3. THE README SHALL report the line count of each app folder (excluding the CSV) and of Core.
4. THE README SHALL include a step-by-step "Make your own archive" guide that a reader can follow in under 15 minutes.
5. THE README SHALL give the one build command (`npm run build`) and state that a person using the template needs Node.js to run it, but needs no Node.js to view or host the built site.

### Requirement 14: Quality gates (M)

**User story:** As a maintainer, I want automated checks, so that regressions are caught before publishing.

**Acceptance criteria**

1. THE repository SHALL have automated tests for: config validation, CSV parsing (BOM, CRLF, quoted commas), search, filters, sorting, URL state, and missing-value handling.
2. THE repository SHALL have a data-integrity test per app. It SHALL assert that: the SHA-256 of `data.csv` equals the pinned value; the built data has the same row count and every cell value identical to an independent re-read of the CSV; and every known quirk in section 1.2 is still present and unchanged. This includes the duplicate rows, the empty-station row, the 665-character pinyin value in data row 1872, the 4 `city` cells with a comma in Broadcast, and the 40 `刻书者` cells with a bare LF inside the cell in Ming.
3. THE CI workflow SHALL run the tests and block deployment when any test fails.
4. THE repository SHALL contain no secrets and no tracking code.
5. THE repository SHALL stop git from changing the line endings of any CSV file (`.gitattributes` with `*.csv -text`). A test SHALL check that the git blob hash of each `data.csv` equals the pinned value: `8bed174f40c537d70e8f95fb68eb56b2ec8eea7f` (Broadcast) and `613eac020b333fbd85b0d8ccab9a4f767b7e4942` (Ming). These are the hashes of the original bytes, and they match the files already on GitHub.

### Requirement 15: Repository and submission rules (M)

**User story:** As the entrant, I want the repository to meet the competition rules, so that the entry is eligible.

**Acceptance criteria**

1. THE repository SHALL be public on GitHub (not GitLab or Bitbucket). It is the existing repository `yuhui2022/archivekit` (lowercase). No new repository SHALL be created, and history SHALL NOT be rewritten or force-pushed.
2. THE repository SHALL contain an MIT `LICENSE` file at the root.
3. THE repository SHALL contain a `.kiro` folder at its root (`ArchiveKit/.kiro`). THE `.gitignore` SHALL NOT exclude `.kiro` or any file in it.
4. THE repository SHALL have this layout: `shared/` (the template), `apps/broadcast-1965/` and `apps/ming-print-index/` (the two separate app folders), and `index.html`, `README.md` and `LICENSE` at the root.
5. ALL UI text, documentation, commit messages and code comments SHALL be in English. Data values, original CSV headers and the Ming citation string (which names a Chinese book) SHALL stay unchanged.
6. THE README SHALL state the project purpose, the Skeleton Crew framing, live demo links, and how Kiro was used.
7. THE README SHALL state the three licence statements of Requirement 10.5 separately: code is MIT and MIT covers the code only; the Broadcast 1965 data carries its citation, which says public domain; the Ming Print Index data carries its citation with no licence claim. THE README SHALL NOT say that MIT covers everything, and SHALL NOT say that no licence is claimed for either dataset. A test checks the README for both banned sentences and for the two citation strings.

### Requirement 16: Visible, substantial Kiro usage (M)

**User story:** As a judge, I want to see how Kiro shaped the project, so that I can verify real use of Kiro.

**Acceptance criteria**

1. THE repository SHALL contain specs in `.kiro/specs/` with requirements, design and tasks for ArchiveKit Core and for each app. This document is the first of them.
2. THE repository SHALL contain steering files in `.kiro/steering/` that cover at least: product purpose, tech stack, repository structure, data-integrity rules (never alter values), citations (exact strings), and language policy (English UI, unchanged Chinese data).
3. THE repository SHALL contain hooks in `.kiro/hooks/` that run real checks, covering at least: validating a dataset config when it is saved, and running the data-integrity check when a CSV or config changes.
4. THE implementation tasks SHALL be executed from the Kiro task list, and completed tasks SHALL be ticked in `tasks.md`.
5. THE README SHALL include a "How Kiro was used" section that links to each spec, steering file and hook, and states what each one did.

### Requirement 17: Devpost submission deliverables (M)

**User story:** As the entrant, I want every required deliverable ready before the deadline, so that the entry is not disqualified.

**Acceptance criteria**

1. THE entry SHALL be submitted on Devpost for the Skeleton Crew category by **4 Dec 2026, 14:00 PT (5 Dec 2026, 06:00 Beijing)**.
2. THE submission SHALL include: the public GitHub repository URL (`https://github.com/yuhui2022/archivekit`), the working GitHub Pages URLs for both apps (listed in 8.2), a text description, a demo video under 3 minutes that is public on YouTube, and a write-up of how Kiro was used.
3. THE demo video SHALL show: both apps, a search and a filter in each, the Data page quirk reports, and the "make a third archive from a CSV" step.
4. THE Kiro write-up SHALL be derived from the README "How Kiro was used" section so the two stay consistent.
5. THE public blog post is optional (Bonus Blog Prize only) and is not a deliverable of this spec.

## 3. Out of scope

- Editing records in the browser, user accounts, comments or any server-side feature.
- Translating, correcting, deduplicating or enriching the data values.
- Maps, geocoding, relevance ranking and fuzzy matching.
- Traditional/simplified Chinese variant matching. The Ming values are traditional, so a search typed in simplified characters will not match them. This is a known limitation and is stated in the Ming app's help text.
- Importing formats other than CSV.
- Displaying scanned page images.
- Derived columns (the earlier prototype on GitHub had them).
- The optional blog post.

## 4. Decisions recorded

1. **Repository root** is `d:\KIRO_WORK\ArchiveKit`. The `.kiro` folder is at `ArchiveKit\.kiro`. The CSVs were moved to `apps/broadcast-1965/data.csv` and `apps/ming-print-index/data.csv`. SHA-256 checked before and after the move:
   - Broadcast: `e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74`
   - Ming: `a29d8406468984767ccf3796324873df3c4296afd1d0b8ea8a8518c7ed82c481`
2. **Citations and licences** are the two strings in 11.6 and 12.9, with the three-way licence split in 10.5. This replaces my earlier reading ("no licence stated for the data beyond the citation"), which the owner corrected. The FBIS citation does call the data public domain and keeps that phrase. The Ming citation says nothing about licence.
3. **Ming labels** are the table in 12.1. My earlier proposed labels are discarded.
4. **Competition rules** are Requirement 17.
5. **Tech stack** is decided in `design.md`. Node.js is accepted as a build-time tool only (8.7, 8.8, 13.5).
6. **Repository** is the existing `yuhui2022/archivekit` (lowercase), created 30 Nov 2026. It already holds a prototype (a `shared/archivekit.js` template, per-app `config.json`, a spec at `.kiro/specs/archivekit-template/`, three steering files and one hook). The new layout is committed on top as a normal commit. No force-push and no new repository (15.1). The prototype's spec, steering, hook and `docs/kiro-usage.md` are kept in git history and replaced in the working tree by the new ones; the replacement is listed in task 0.4 for the owner to confirm.
7. **Performance: search under 1 second, target 200 ms.** This is the owner's under-1-second search requirement from the original brief. It matches Req 9 of the prototype spec on GitHub, and it is not Requirement 8 here (8 is deployment). It is criterion 3.7 in this spec. Under 1 second is the hard gate. 200 ms is the target only. Other documents refer to it by this name, so a change in numbering cannot confuse it.
8. **Line endings.** This machine has `core.autocrlf=true`, which would rewrite CRLF to LF in the CSVs on commit. Requirement 14.5 prevents that.
9. **Requirement 7 (export) is cut**, by the owner, on 4 Dec 2026, after the feature freeze (10:00 Beijing). Reason: time, and export is not on the critical path to two live apps. It was the first item in the cut order. Task 2.11 is closed as cut. The README does not describe export and lists it under known limits, and the demo script does not show it. Requirement 2.6 (download of the original CSV) is a different requirement and stays. The phrase search (3.9) is not cut.
