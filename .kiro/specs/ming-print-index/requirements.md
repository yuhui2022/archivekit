# Ming Print Index: app requirements

**Template spec:** `.kiro/specs/archivekit/` (Core). This spec does not restate it. It cites Core requirement numbers and adds only the acceptance criteria of Core Requirement 12 and the test list for them. The design is in `design.md` and the tasks are in `tasks.md`, both in this folder. The Broadcast 1965 app (`.kiro/specs/broadcast-1965/`) is the first app built on the same template. This is the second.

Status: **DRAFT for owner approval** (Core task 4.1). Nothing in `apps/ming-print-index/` except `data.csv` may be written, and nothing in `shared/` may change, until the owner approves this spec (Core tasks 4.1a to 4.7 wait).

The app is the second proof of the claim in Core section 1: **a new archive needs a CSV and one config file, and no change to shared code.** It is also the honest test of that claim. This dataset has a byte order mark, simplified-Chinese headers, traditional-character values, 10,021 rows, a 4,440-value facet, line breaks inside cells, and one pinyin value of 665 characters. The folder `apps/ming-print-index/` holds `data.csv`, `archive.config.json` and no other file. No shared code is forked.

**One change to `shared/` is needed, and it is asked for here (section 5).** The Core requirements say the Ming app's help text states that simplified characters do not match (Core section 3, out of scope list), and the Core design has no field for an app's own help text. The change is small, goes into `shared/` with a Core test, is recorded as Core task 4.1a, and the Broadcast app is re-verified after it. It does not start until you approve it.

## 1. The dataset

| | |
|---|---|
| Data | Pinyin title index of Ming-dynasty block-print records |
| Original file name | `MingPrintIndex_10021rows.csv` |
| Repository path | `apps/ming-print-index/data.csv` |
| Format | UTF-8 **with** BOM, CRLF row ends, 11 columns, simplified-Chinese headers, traditional-character values, 10,021 data rows, 110,231 cells |
| SHA-256 | `a29d8406468984767ccf3796324873df3c4296afd1d0b8ea8a8518c7ed82c481` |
| git blob | `613eac020b333fbd85b0d8ccab9a4f767b7e4942` (`git hash-object --no-filters`) |
| Live address | `https://yuhui2022.github.io/archivekit/apps/ming-print-index/` |

Measured on 4 Dec 2026 with the independent reader in `shared/test/helpers/rfc4180.mjs`. Everything below equals Core section 1.2, except the one finding marked **new**.

| Column (header, with the label from requirement 12.1) | Missing | Distinct (not empty) | Longest |
|---|---|---|---|
| `拼音首字母` Pinyin Initial | 0 | 23 | 1 |
| `书名` Title | 0 | 8,502 | 67 characters (data row 5333) |
| `书名拼音` Title in Pinyin | 0 | 8,475 | **665 characters (data row 1872)**. The next longest is 424 |
| `定位单元` Source Section | 0 | 28 | 4 |
| `定位页中文` Location Page (Chinese) | 2 | 66 | 3 |
| `定位页` Location Page | 2 | 66 | 3 |
| `来源` Source | 0 | 2 | 4 |
| `县名` County | 831 | 705 (includes the value below) | 7 |
| `刻书者` Printer | 755 | 4,440 | 11 |
| `合表行号` Combined Table Row No. | 738 | 9,283 | 5 |
| `备注` Notes | 7,348 | 105 | 73 |

The Printer facet has 4,440 values and the empty one, so 4,441 choices. The Location Page cells are digits only, with no leading zero. The Combined Table Row No. cells are digits only, with no leading zero. The two Location Page columns are empty in the same two rows (data rows 7914 and 9376). Source has `轉寫` (9,007 rows) and `對賬修正` (1,014 rows). Source Section has 28 values; the largest is `浙江` (1,684 rows). Pinyin Initial has 23 letters; the largest is `X` (1,327 rows).

Known quirks, from the Core data-integrity rule. None may be fixed, removed or hidden:

- 5 exact duplicate rows, each an adjacent pair: data rows 2196/2197, 6622/6623, 8334/8335, 9240/9241, 9573/9574.
- 45 rows have characters other than ASCII in the pinyin field. They are Chinese punctuation and similar signs, for example `。`, `（`, `）`, `，`, `《`, `》`, `、`, `□` and the ideographic space.
- One 10-character title, `高季迪賦姑蘇雜咏一卷` (data row 1872), has a 665-character pinyin value. **This is an error in the source index, not in the CSV file.** It is reported and displayed as it is.
- 40 `刻书者` cells contain a bare LF inside the cell (for example data rows 98, 135 and 194). There is no CR inside any cell. The row ends are CRLF.
- **New, found while writing this spec:** 720 `县名` (County) cells hold the two characters `''` (two ASCII apostrophes, `U+0027 U+0027`) and not a county name. It is the third most common County value (after `建陽縣` 875 and the 831 empty cells). It looks like an empty-value marker from the source. It stays exactly as it is, it shows in the County facet as `''` with the count 720, and a note says what is in the cells (section 5, decision 4). **The owner confirmed it as a known quirk on 4 Dec 2026**, and it is now in the steering file `data-integrity.md` and in the Core requirements 1.2 list. The integrity test pins the count 720 (task 4.3).

## 2. Requirement 12: Ming Print Index app (M)

**User story:** As a researcher of Ming printing, I want to look up titles in Chinese or pinyin and filter by place and printer, so that I can trace where works were printed.

**Acceptance criteria** (the same wording as Core Requirement 12)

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

The citation is copied from `.kiro/steering/citations.md`. In the app it comes only from `source.citation` in the config. It is never typed into code. It names a Chinese book, so it holds Chinese characters, which the language policy allows for this one string.

## 3. Core requirements that apply, and how

| Core requirement | What it means for this app |
|---|---|
| 1 Config | One `archive.config.json`. Every `header` is in the CSV (Chinese headers, no transliteration). `expectRows` is 10021 and `sha256` is pinned. Location Page and Combined Table Row No. hold only digits or nothing, so they can be `number` columns |
| 2 Ingestion | Every cell is kept as read: the BOM is not part of the first header, the 40 bare LFs stay bare LFs, the 665-character value is not cut, the 5 duplicates stay, `''` stays. The original CSV, with its BOM, is offered for download byte for byte |
| 3 Search | Lowercase search over Title, Title in Pinyin, County and Printer. Phrase search applies, and the help text gives the pinyin example. Under 1 second is the hard gate (Core task 5.2 measures it on 10,021 rows) |
| 4 Filters | Facets with counts for Pinyin Initial (23), Source Section (28), Source (2), County (706 choices, including "not listed") and Printer (4,441 choices). The Printer and County facets show 50 values and a find box, so no page holds 4,441 checkboxes (Core 4.8) |
| 5 List and record | Sort on the columns that make sense to sort. A missing value is "not listed", never 0 or blank. A line break in a Printer value is a line break on the record and a space in the table |
| 6 URL state | Every search, filter, sort and page is in the address. A Chinese search or facet value round-trips as percent-encoded text |
| 8 Deployment | Built by `build --all` into `dist/apps/ming-print-index/`, deployed by the Pages workflow, relative URLs only |
| 9 Accessibility | `lang="zh-Hant"` on the traditional-character values. System CJK font stack. axe finds no violations. No sideways scroll at 360 px, including on data row 1872 |
| 10 Data page | Generated from the config and the build report. Counts come from the report, explanations from the config. The licence split follows Core 10.5.3: this citation says nothing about licence or public domain |
| 13 Reuse | The app folder holds only `data.csv` and `archive.config.json`. `shared/` has no string from this app. The one shared change (section 5) is generic |
| 14 Quality gates | Integrity test (task 4.3), browser tests (task 4.4), CI (task 4.5), cross-app check (task 4.6) |
| 15 Repository | English only in config labels, notes and the help text. Chinese appears only in `header` values, gloss keys, the citation and data |
| 16 Kiro usage | This spec, the Core steering files and the hooks are cited in the README "How Kiro was used" section |

Core Requirements 7 (export, cut on 2026-12-04), 11 (Broadcast) and 17 (submission) do not apply here.

## 4. Test list

| Criterion | Test | File | Core task |
|---|---|---|---|
| 12.1 | The config validates and the build succeeds with the 11 headers. The record page shows the 11 labels exactly as in the table, in column order, with every value as stored. The Data page shows each Chinese header beside its English label | `npm run validate`, e2e | 4.2, 4.4 |
| 12.2 | A Chinese title term, a pinyin term (`"pi tan"` as a phrase, 1 row, and as two words, 63 rows), a county and a printer each find the number of rows counted from the independent reading. A word that is only in Notes (`對賬`) or only in Source Section (`藩府`) finds nothing | e2e | 4.4 |
| 12.3 | Each of the five facets narrows the list. Printer shows 50 values and a find box, and a printer found through the box can be selected. "(not listed)" selects 831 County rows and 755 Printer rows. `''` selects 720 rows | e2e | 4.4 |
| 12.4 | Location Page sorts as a number (9 before 10). Location Page (Chinese) is on the record, and both are empty on data rows 7914 and 9376 and show "not listed" | e2e | 4.4 |
| 12.5 | A record with a note shows it. The list shows the Notes column, and the 2,673 rows with a note are the ones that show text | e2e | 4.4 |
| 12.6 | Both Source values have their gloss after the value, in the table filter, on the record. The stored value is the text node. No gloss on an empty value | e2e | 4.4 |
| 12.7 | The list is ready and a search answers within the gate on 10,021 rows. The measured figures are Core task 5.2's | e2e smoke here, 5.2 for the gate | 4.4, 5.2 |
| 12.8 | The Data page lists the 5 duplicate pairs, the 45 rows with non-ASCII pinyin, and `665 characters in data row 1872 (Title: 高季迪賦姑蘇雜咏一卷)` with the source-error note beside it. The record for row 1872 shows all 665 characters, equal to the CSV, and does not widen the page at 360 px | integrity, e2e | 4.3, 4.4 |
| 12.9 | The citation is exact on the record page, the footer and the Data page. No page contains "public domain" or a licence statement for the book | e2e | 4.4 |
| Core 2.2 | SHA-256 and git blob pinned. All 110,231 cells equal an independent reading. The served CSV equals `data.csv`, BOM included. The 5 pairs, the 45 rows, the 665-character value (its SHA-256 pinned), the 40 bare LFs and the 720 `''` cells are all still there | integrity | 4.3 |
| Core 9.4 | The traditional-character values carry `lang="zh-Hant"`. The pinyin and the labels do not | e2e | 4.4 |
| Core 9.5 | axe on the list, a record and the Data page: no serious or critical violation | e2e | 4.4 |
| Core 8.2 | The live address answers 200 after the push | manual, then CI | 4.5 |
| Core 13.1, 13.2 | After the shared change, `npm run verify:apps` builds both apps and runs unit, integrity and browser tests for both | `verify:apps` | 4.6 |

The README line for 12.9 is checked by task 5.6, not here.

## 5. Decisions for the owner

These are my proposals. Each is written into `design.md`. Please approve or change them.

1. **Table columns, and what "flag records that have one" means (12.5).** The list table shows Title (the link), Title in Pinyin, County, Printer and Notes. Source Section, Source, the two Location Page columns, Pinyin Initial and Combined Table Row No. are on the record and in the filters only. The Core template has no marker for "this record has a note". The only way to flag it without changing shared code is a Notes column in the table, where a row with a note shows it and a row without one shows "not listed" (7,348 rows). That reads oddly but is the same word the Core uses for every empty value. Other choices: show Notes only on the record (12.5 then has no list-level flag), or add a marker to the Core (more shared code, after the freeze).
2. **Help text (the one change to `shared/`, Core task 4.1a).** A new optional config field `ui.helpText` is shown as a second paragraph under the Core's search hint. The Ming text, for your approval word for word:

   > Titles, counties and printers are stored in traditional Chinese characters, so a search typed in simplified characters finds nothing. Pinyin is lowercase with spaces between syllables. A quoted phrase such as "pi tan" is matched exactly, spaces included, so it also matches inside "pi tang".

   It has no Chinese characters, because the language policy allows none in `ui.*`. Measured: a simplified `书` finds 0 records and a traditional `書` finds 955; `"pi tan"` as a phrase finds 1, and `pi` finds 526.
3. **Quality notes (six), word for word in `design.md` section 2,** with no numbers. They cover the 665-character value (the sentence you asked for), the non-ASCII characters in pinyin, what the two Source values mean, what Source Section means, the `''` County value, and the empty and line-break Printer cells.
4. **The `''` County value.** Shown as it is. The note says it is two apostrophes in the source, kept as they are, and that it stands where no county name is given. I do not know that last part for certain, so the wording is "appears where no county name is given" and you may change it. Please also say whether to add it to the quirk list in `.kiro/steering/data-integrity.md` and to the integrity test (task 4.3). I recommend yes, with the count 720.
5. **Defaults.**
   - Default sort: Title in Pinyin, ascending (Core task 4.2). The CSV order and the pinyin order agree for only 221 of the 10,021 rows, so the list opens in a different order from the file. Record numbers do not change.
   - Page size 50, which gives 201 pages. No `theme.css`. No glosses except the two Source values.
   - `lang: zh-Hant` on Title, Source Section, Location Page (Chinese), Source, County, Printer and Notes. Not on Pinyin Initial, Title in Pinyin, Location Page and Combined Table Row No.
   - Location Page and Combined Table Row No. are `number` columns, sortable, with no range filter (12.3 lists none). Notes is not searched (12.2 lists four columns).
   - **A known limit I am accepting:** the Chinese headers are simplified, and the Data page tags the header of a column with that column's `lang`, so the simplified header `书名` carries `zh-Hant`. The browser picks a Traditional font for it, which is harmless for these characters. The Core design has no separate language for headers (accepted in the task 2.9 note for the pinyin header).
6. **Text.** Title `Ming Print Index`. Description `Pinyin title index of Ming-dynasty block-print records.` Search placeholder `Search title, pinyin, county or printer`. The title and description are the ones on the landing page.
