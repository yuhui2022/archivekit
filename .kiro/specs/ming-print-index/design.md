# Ming Print Index: app design

**Template spec:** `.kiro/specs/archivekit/` (Core). This design does not restate it. It records the one file this app adds (`archive.config.json`), the one small change it needs in `shared/`, what the build and the Data page will produce from the config, and the checks. Requirements are in `requirements.md` in this folder. The sister spec is `.kiro/specs/broadcast-1965/`.

Status: **DRAFT for owner approval** (Core task 4.1).

## 1. What the app folder holds

```
apps/ming-print-index/
  data.csv                 unchanged, pinned (requirements.md section 1)
  archive.config.json      new, task 4.2
```

No `theme.css`: the default colours of Core task 2.10 are used. No JavaScript, no HTML. This is Core structure rule 1, and `tests/repo-rules.test.mjs` already enforces it.

Outside the app folder this app adds tests: `tests/integrity/ming-print-index.expected.json` and extra checks in `tests/integrity/check.mjs` (task 4.3), and `tests/e2e/ming-print-index.spec.mjs` (task 4.4). It also adds **one generic change to `shared/`**, described in section 6, and `npm run verify:apps` (task 4.6).

## 2. The config

Every label, note and the help text is English. Chinese appears only in the `header` values, in the gloss keys and in the citation, which the language policy allows. The config below is exactly what task 4.2 will write.

```json
{
  "id": "ming-print-index",
  "title": "Ming Print Index",
  "description": "Pinyin title index of Ming-dynasty block-print records.",
  "source": {
    "csv": "data.csv",
    "originalFileName": "MingPrintIndex_10021rows.csv",
    "expectRows": 10021,
    "sha256": "a29d8406468984767ccf3796324873df3c4296afd1d0b8ea8a8518c7ed82c481",
    "citation": "Source: 《全明分省分县刻书考》 (published bibliography of Ming-dynasty imprints), pinyin title index."
  },
  "ui": {
    "searchPlaceholder": "Search title, pinyin, county or printer",
    "helpText": "Titles, counties and printers are stored in traditional Chinese characters, so a search typed in simplified characters finds nothing. Pinyin is lowercase with spaces between syllables. A quoted phrase such as \"pi tan\" is matched exactly, spaces included, so it also matches inside \"pi tang\"."
  },
  "defaultSort": "title_pinyin",
  "columns": [
    { "header": "拼音首字母", "key": "initial",      "label": "Pinyin Initial",          "type": "category", "search": false, "filter": "facet", "sort": true,  "role": "detail-only" },
    { "header": "书名",       "key": "title",        "label": "Title",                   "type": "text",     "search": true,  "filter": null,    "sort": true,  "role": "title",       "lang": "zh-Hant" },
    { "header": "书名拼音",   "key": "title_pinyin", "label": "Title in Pinyin",         "type": "text",     "search": true,  "filter": null,    "sort": true,  "role": "subtitle",    "expectAscii": true },
    { "header": "定位单元",   "key": "section",      "label": "Source Section",          "type": "category", "search": false, "filter": "facet", "sort": true,  "role": "detail-only", "lang": "zh-Hant" },
    { "header": "定位页中文", "key": "page_zh",      "label": "Location Page (Chinese)", "type": "text",     "search": false, "filter": null,    "sort": false, "role": "detail-only", "lang": "zh-Hant" },
    { "header": "定位页",     "key": "page",         "label": "Location Page",           "type": "number",   "search": false, "filter": null,    "sort": true,  "role": "detail-only" },
    { "header": "来源",       "key": "source",       "label": "Source",                  "type": "category", "search": false, "filter": "facet", "sort": true,  "role": "detail-only", "lang": "zh-Hant", "glosses": { "轉寫": "Transcription", "對賬修正": "Reconciliation Correction" } },
    { "header": "县名",       "key": "county",       "label": "County",                  "type": "category", "search": true,  "filter": "facet", "sort": true,  "role": "subtitle",    "lang": "zh-Hant" },
    { "header": "刻书者",     "key": "printer",      "label": "Printer",                 "type": "category", "search": true,  "filter": "facet", "sort": true,  "role": "subtitle",    "lang": "zh-Hant" },
    { "header": "合表行号",   "key": "table_row",    "label": "Combined Table Row No.",  "type": "number",   "search": false, "filter": null,    "sort": true,  "role": "detail-only" },
    { "header": "备注",       "key": "notes",        "label": "Notes",                   "type": "text",     "search": false, "filter": null,    "sort": true,  "role": "subtitle",    "lang": "zh-Hant" }
  ],
  "qualityNotes": [
    { "about": "title_pinyin", "text": "The longest value in this column is an error in the source index, not in the CSV file. It is shown in full, as it is." },
    { "about": "title_pinyin", "text": "Some pinyin values hold characters that are not ASCII, such as Chinese punctuation. They are listed on this page and are not corrected." },
    { "about": "section",      "text": "The province or category section of the source book." },
    { "about": "source",       "text": "Transcription means the row was transcribed from the printed book. Reconciliation Correction means the row was corrected after cross-checking against the combined table. The English words are glosses shown beside the stored value." },
    { "about": "county",       "text": "Some records have no county. Others hold two apostrophes ('') in that place. Both are kept exactly as they are, and the County filter lists each as its own choice." },
    { "about": "printer",      "text": "Some records have no printer. A printer cell can hold a line break, which the record page shows as a line break. All values are kept as they are." }
  ]
}
```

Choices, and why:

- **Labels** are the table in Requirement 12.1, character for character. "Title" is the label of `书名`, "Title in Pinyin" of `书名拼音`, and "Combined Table Row No." ends with a full stop.
- **`key`** is a short ASCII name, so no URL holds a Chinese key (`f.county=…` holds a Chinese value, which is percent-encoded and round-trips).
- **`title`** is `书名`. It is the link cell. The Data page's "longest value" and the duplicate list use its label and its `lang`.
- **`search`** is on for Title, Title in Pinyin, County and Printer only (Requirement 12.2). The haystack is lowercased, so pinyin typed in capitals matches. Chinese is unaffected by lowercasing.
- **`filter: "facet"`** on Pinyin Initial, Source Section, Source, County and Printer (Requirement 12.3). No range filter: no requirement asks for one. Location Page and Combined Table Row No. are `number` so that they sort by value (Requirement 12.4), and they hold only digits or nothing.
- **Roles.** `title` is the link. The table shows `subtitle` columns after it: Title in Pinyin, County, Printer and Notes. Everything else is on the record page and in the filters. See requirements section 5, decision 1 for why Notes is in the table.
- **`sort`** is off for Location Page (Chinese) only. Chinese numerals sorted by character code give no useful order. Sorting by Notes brings the 2,673 records that have one to the top, and that is the nearest thing to a "flag" the template has.
- **`expectAscii: true`** on Title in Pinyin makes the report count the rows with non-ASCII characters (Requirement 2.9), which the Data page lists.
- **`lang: "zh-Hant"`** on every column whose values are traditional Chinese. Not on Pinyin Initial, Title in Pinyin, Location Page or Combined Table Row No. (ASCII or digits).
- **`glosses`** are the two Source values and nothing else. The gloss is a separate element after the value, so the stored text node is unchanged. Source is a facet, so the facet checkbox label shows the gloss too.
- **`defaultSort`** is Title in Pinyin (Core task 4.2), ascending, because the config holds only a key.
- **`pageSize`** is left out (default 50). 10,021 rows make 201 pages.
- **`helpText`** needs the change in section 6.
- **Notes carry no numbers** (Core Requirement 10.4). The first one answers Requirement 12.8's "error in the source index and not in the CSV file". The Data page puts the report's `665 characters in data row 1872 (Title: 高季迪賦姑蘇雜咏一卷)` in the same row, so the note and the figure sit together. The title is not typed into the config. The fifth note says what is in the cells and does not guess why.

## 3. What the Data page will show

Everything comes from `meta.json`. These are the values I expect, measured on the CSV with an independent reader. The integrity test of task 4.3 pins them.

**How I got this section:** I built the config above from the real CSV in a temporary folder outside the repository (10,021 rows, hash matched, `validate` and `build` passed), and rendered the Data page, five records and the list with the real views in the test DOM. The one difference from the final config: `ui.helpText` was left out of the draft build, because the field does not exist yet (section 6), and it does not affect the Data page. Nothing in the repository was written except this spec.

| Part | Expected |
|---|---|
| Tab title | `Data and sources - Ming Print Index` |
| Citation | the string above, verbatim, from the config |
| Records | `10,021`, with a link `Download the original CSV` to `data/ming-print-index.csv` |
| Pinyin Initial | `拼音首字母`, `category`, `0` with no value, 23 different values |
| Title | `书名`, `text`, `0`, 8,502 different values, longest `67 characters in data row 5333` |
| Title in Pinyin | `书名拼音`, `text`, `0`, 8,475 different values, longest **`665 characters in data row 1872 (Title: 高季迪賦姑蘇雜咏一卷)`**, with the two notes in the same row |
| Source Section | `定位单元`, `category`, `0`, 28 different values, the section note |
| Location Page (Chinese) | `定位页中文`, `text`, `2 of 10,021 (<1%)`, 66 different values |
| Location Page | `定位页`, `number`, `2 of 10,021 (<1%)`, 66 different values |
| Source | `来源`, `category`, `0`, 2 different values, the gloss note |
| County | `县名`, `category`, `831 of 10,021 (8%)`, 705 different values, the apostrophe note |
| Printer | `刻书者`, `category`, `755 of 10,021 (8%)`, 4,440 different values, longest `11 characters in data row 53`, the line-break note |
| Combined Table Row No. | `合表行号`, `number`, `738 of 10,021 (7%)`, 9,283 different values |
| Notes | `备注`, `text`, `7,348 of 10,021 (73%)`, 105 different values, longest `73 characters in data row 19` |
| Exact duplicate rows | `5 sets of identical rows.` and `Data rows 2196 and 2197: identical (Title: 廣韵五卷)`, `6622 and 6623` (`鐵牛翁遺稿一卷`), `8334 and 8335` (`朽庵集六卷說破浮生夢幻集一卷`), `9240 and 9241` (`岳武遺文六卷`), `9573 and 9574` (`指月錄三十二卷`) |
| Rows with no title | `Every row has a value in "Title", the column that names each record.` |
| Non-ASCII characters | `Title in Pinyin: 45 rows have non-ASCII characters: data rows 237, 309, 352, 367, 409, 758, 843, 1820, 1872, 1914, 2358, 2464, 2555, 2859, 3010, 3222, 3420, 4020, 4160, 5509, 5696, 5813, 5819, 5967, 6449, 6468, 6545, 6735, 6969, 7064, 7135, 7136, 7348, 7504, 7562, 7689, 7733, 8039, 8141, 8387, 9074, 9168, 9253, 9552 and 9613.` |

The Data page covers each item of Requirement 12.8: the 5 duplicate pairs, the 45 non-ASCII rows, and the 665-character value on data row 1872 with the source-error note beside it.

What the other pages show, from the same render:

- **List:** `10,021 records`, `Page 1 of 201, records 1 to 50`, the columns `Title | Title in Pinyin▲ | County | Printer | Notes` (the triangle is the default sort), and five facets: Pinyin Initial 23, Source Section 28, Source 2, County 50 of 706 choices, Printer 50 of 4,441 choices. The first rows are data rows 1, 2 and 3. `a pi da mo shi shen zu lun shi liu juan` comes first in pinyin order.
- **Record 1872:** heading `高季迪賦姑蘇雜咏一卷`, Pinyin Initial `G`, Source Section `江蘇家刻`, Location Page (Chinese) `四四`, Location Page `44`, Source `轉寫 (Transcription)`, County `無錫縣`, Printer `繡石書屋`, Combined Table Row No. `2884`, Notes `對賬：合表書名為印本書名的一部分`, and the 665-character pinyin in full.
- **Record 98:** Printer is `繼錦堂` and `商濬` on two lines, and Notes is `not listed`.
- **Record 18:** County is `''` as stored.
- **Record 7914:** both Location Page fields are `not listed`.
- **Record 1:** Location Page `1`, so numbers keep their stored text (no leading zero in this file).

## 4. Integrity expectations (task 4.3)

`tests/integrity/ming-print-index.expected.json`, in the shape that `check.mjs` already reads, plus the keys below that task 4.3 adds to it:

```json
{
  "id": "ming-print-index",
  "sha256": "a29d8406468984767ccf3796324873df3c4296afd1d0b8ea8a8518c7ed82c481",
  "gitBlob": "613eac020b333fbd85b0d8ccab9a4f767b7e4942",
  "rows": 10021,
  "cells": 110231,
  "columns": ["拼音首字母", "书名", "书名拼音", "定位单元", "定位页中文", "定位页", "来源", "县名", "刻书者", "合表行号", "备注"],
  "bom": true,
  "missing": { "拼音首字母": 0, "书名": 0, "书名拼音": 0, "定位单元": 0, "定位页中文": 2, "定位页": 2, "来源": 0, "县名": 831, "刻书者": 755, "合表行号": 738, "备注": 7348 },
  "duplicates": [[2196, 2197], [6622, 6623], [8334, 8335], [9240, 9241], [9573, 9574]],
  "nonAsciiPinyin": { "count": 45, "firstRows": [237, 309, 352, 367, 409] },
  "longestPinyin": { "row": 1872, "title": "高季迪賦姑蘇雜咏一卷", "length": 665, "valueSha256": "8ef32fb5e6865c1353d2e5177cd99e2d1ed5c2e3f863484c50428bc40660f8a2", "next": 424 },
  "lineBreakCells": { "column": "刻书者", "count": 40, "carriageReturnInside": 0 },
  "apostropheCounty": { "value": "''", "count": 720 },
  "sourceValues": { "轉寫": 9007, "對賬修正": 1014 },
  "printerChoices": 4441
}
```

What changes in `check.mjs` (a test file, not `shared/`): the existing checks read `missing`, `duplicates`, `emptyStationRows`, `commaInCity` and `ownershipValues` only when the file has them. Task 4.3 adds a branch for each new key, each recounted from the independent reading: `bom` (the file starts with `EF BB BF`, and the build's first header has none), `cells` (rows times columns), `nonAsciiPinyin` (count and first rows), `longestPinyin` (row, title, length in characters, SHA-256 of the value, and that the next longest is 424), `lineBreakCells` (count of cells with a bare LF in the column, none with a CR inside, and the LF kept in `records.json`), `apostropheCounty` (count of cells equal to two apostrophes), `sourceValues` and `printerChoices`. The existing `missing` check is keyed by header for Ming, where Broadcast's was keyed by the same word. A matching `CONFIRMED` entry goes into `integrity.test.mjs` and matching damaged-copy cases into `selfcheck.test.mjs`: the 665-character value cut short, a bare LF turned into a CRLF, a bare LF turned into a space, the BOM removed, one of the 5 pairs removed, one non-ASCII pinyin character replaced, one `''` turned into an empty cell.

Two of these are new relative to the Core design (8.2): `bom` and `apostropheCounty`. The owner approved the `''` entry on 4 Dec 2026 (decision 4 in `requirements.md`).

A failing integrity test is never fixed by editing the expectation. It is fixed by finding what changed the data.

## 5. Browser test (task 4.4)

`tests/e2e/ming-print-index.spec.mjs`, in the `apps` project, against the built app under `/archivekit/apps/ming-print-index/` on port 47312. The expected numbers are worked out in the spec from the independent reading, as in the Broadcast spec. The `apps` project's `testMatch` gets the new file.

1. **The list:** title, `10,021 records`, 201 pages, the table columns (Title, Title in Pinyin, County, Printer, Notes), five filters, the placeholder, the two help paragraphs (the Core's and the Ming one, word for word), and that the list opens sorted by Title in Pinyin.
2. **Labels:** a record shows the 11 labels exactly as in Requirement 12.1, in order. The Data page shows the 11 Chinese headers beside them.
3. **Chinese search:** a title term finds the rows counted from the data, the matches are marked, and the address holds the term percent-encoded and restores it in a new tab.
4. **Pinyin search:** `pi tan` as two words (63 rows), `"pi tan"` as a phrase (1 row), and `"pi tang"` (0 rows). A phrase that stops part-way through a syllable still matches, for example `"yi ju"` inside `yi juan`, with the count worked out from the data. Capitals match.
5. **Simplified characters:** a simplified `书` finds nothing, and the help text says so. The traditional `書` finds 955 rows. (The Chinese characters are in the test, which the language policy allows.)
6. **County and Printer search:** each finds the rows counted from the data. A word that is only in Notes (`對賬`, in 1,915 notes) or only in Source Section (`藩府`) finds nothing, because neither column is searched.
7. **Facets:** each of the five narrows the list with the right count. Printer shows 50 values and a find box. A printer found through the box can be chosen, and the address restores it. A Printer value with a line break shows its two lines in the facet.
8. **"Not listed":** County 831, Printer 755. `''` in County selects 720.
9. **Source glosses:** `轉寫 (Transcription)` and `對賬修正 (Reconciliation Correction)` in the facet and on the record, and the stored value is the text node.
10. **Location Page:** sorts by value (9 before 10). Location Page (Chinese) is on the record. Both are `not listed` on data rows 7914 and 9376.
11. **Notes:** a record with a note shows it, the Notes column of the list shows it, and sorting by Notes puts the 2,673 rows with a note first.
12. **Data row 1872:** the record shows all 665 characters, equal to the CSV. The table row wraps. No sideways scroll at 320 or 360 px on the record, the Data page, and the list at the page that holds row 1872.
13. **Line break:** data row 98 shows its Printer on two lines on the record and as one line in the table, and the stored value keeps the LF.
14. **Data page:** the 5 duplicate pairs with their rows, the 45 non-ASCII rows with their row numbers, `665 characters in data row 1872 (Title: 高季迪賦姑蘇雜咏一卷)` with both notes beside it, the counts in section 3, the six notes in the approved wording, and the original CSV downloading as the original bytes, BOM included.
15. **Citation:** exact in the footer, the record page and the Data page. No page contains "public domain", "licence" or "license".
16. **`lang`:** `zh-Hant` on Title, County, Printer, Notes and Source values and on the record heading. None on the pinyin, the labels, or "not listed".
17. **axe** on the list, a record (row 1872) and the Data page at 360 px and 1280 px, all rules, no violation.
18. **Responsiveness smoke:** the list is usable within a few seconds of load, and a search answers quickly on 10,021 rows. The hard gate and the measured figures are task 5.2's.

## 6. The one change to `shared/`: `ui.helpText` (Core task 4.1a)

**Why.** Core section 3 and the risk table say the Ming app's help text tells visitors that simplified characters do not match traditional text. The Core has a fixed search hint (`SEARCH_HELP` in `list.mjs`) and no way for an app to add to it. Hard-coding the Ming text in `shared/` is forbidden (no app-specific strings), so the template needs a generic field.

**What.** An optional field `ui.helpText`: a non-empty string of at most 600 characters. When present, the list view shows it as a second paragraph (`p.hint`) under the Core hint, and the search box's `aria-describedby` names both paragraphs. When absent, the page is exactly what it is now, so the Broadcast app and the fixture do not change.

**Files.** `shared/build/config.mjs` (allow and check the field), `shared/schema/archive.config.schema.json`, `shared/runtime/views/list.mjs` (the paragraph and the `aria-describedby`), and Core tests: a config test (accepted, empty string rejected, too long rejected, wrong type rejected, unknown `ui` fields still rejected), a list test (the paragraph is there, is text only, is described by the input; absent means no extra paragraph and the same `aria-describedby` as today), and a stylesheet class check that `.hint` already covers it. `lint:lang` already covers `ui.*`, so the help text cannot hold Chinese characters. A markup test checks that `<b>` in the text is shown as text.

**Safety.** The text goes in through `h()` as a text node. No `innerHTML`. No new dependency.

**After it.** `npm run verify:apps` (task 4.6) builds both apps and runs every test for both. The Broadcast `meta.json` and page are byte-for-byte the same as before the change, which the integrity test and the 33 Broadcast browser tests confirm.

**If you say no.** The Ming app has no help text about simplified characters. The Core requirement says it should. The alternative is to put the sentence in the Ming app's Data page as a quality note about Title. That needs no code change, but the visitor sees it only if they open the Data page.

## 7. Where shared code could be missing

I checked these against the current `shared/` and the real CSV. Only the first is a gap.

| Concern | Finding |
|---|---|
| An app's own help text | **Gap.** No field exists. Section 6 |
| The BOM | `csv.mjs` strips it. The first header is `拼音首字母`, not `\uFEFF拼音首字母` (checked by `shared/test/csv.test.mjs` and by the real build) |
| 40 bare LFs inside Printer cells | The RFC 4180 reader and `csv-parse` both keep them. The record view shows them as line breaks (`multiline`), the table collapses them, the facet label shows them as line breaks. Tested in tasks 2.7 and 2.8 |
| A Printer facet with 4,441 choices | 50 are listed and a find box filters the rest (Core 4.8, task 2.7). The first view of the 10,021-row archive was ready in about 100 to 180 ms in the earlier check |
| A 665-character pinyin cell | Wraps in the table, the record and the Data page (`overflow-wrap: anywhere`). The 360 px check in task 2.8 used this very row |
| Chinese in the address | `urlstate` percent-encodes it with `URLSearchParams`. Round trip checked for a comma value in the Broadcast app, and for Chinese in the Core tests |
| `''` as a facet value | An ordinary non-empty string. It is listed and filtered like any other. Its label in the facet is `''` |
| Default sort on 10,021 rows | `sort.mjs` sorts by a precomputed rank. About 120 ms in the earlier browser check |
| `lang` | Set per column from the config. The Data page uses it for the header too (accepted limit, requirements section 5, decision 5) |

## 8. How it is verified, in order

1. Owner approves this spec. Core task 4.1a (`ui.helpText`) is built and tested, with `verify:apps` once it exists (task 4.6 creates it, so until then the Broadcast tests are run by hand).
2. `npm run validate` and `npm run build` pass with the new config (task 4.2). To build only this app, use `node shared/build/cli.mjs build --app ming-print-index`.
3. `npm test` passes, with the Ming integrity test and its damaged-copy cases (task 4.3).
4. `npm run test:e2e` passes for both apps, with axe (task 4.4).
5. Push. The Pages run succeeds and `https://yuhui2022.github.io/archivekit/apps/ming-print-index/` answers 200 (task 4.5). The proxy at `127.0.0.1:7890` must be up for this step.
6. `npm run verify:apps` passes (task 4.6) and is run again after any later change to `shared/`.
