# Broadcast 1965: app design

**Template spec:** `.kiro/specs/archivekit/` (Core). This design does not restate it. It records the one file this app adds (`archive.config.json`), what the build and the Data page will produce from it, and the checks. Requirements are in `requirements.md` in this folder.

Status: **APPROVED** by the owner on 2026-12-04 (Core task 3.1).

## 1. What the app folder holds

```
apps/broadcast-1965/
  data.csv                 unchanged, pinned (requirements.md section 1)
  archive.config.json      new, task 3.2
```

No `theme.css`: the default colours of Core task 2.10 are used. No JavaScript, no HTML. This is Core structure rule 1, and `tests/repo-rules.test.mjs` already enforces it.

Outside the app folder, this app adds only tests: `tests/integrity/broadcast-1965.expected.json` and `tests/integrity/integrity.test.mjs` (task 3.3), and `tests/e2e/broadcast-1965.spec.mjs` (task 3.4). `shared/` is not changed unless the build shows a real gap (section 6).

## 2. The config

All text is English. There is no Chinese anywhere in this app, so `lang` is left at its default `en` and no `glosses` are set.

```json
{
  "id": "broadcast-1965",
  "title": "Broadcast 1965",
  "description": "Chinese broadcast stations listed in FBIS Broadcasting Stations of the World, 1965.",
  "source": {
    "csv": "data.csv",
    "originalFileName": "Broadcast1965_FBIS_569rows.csv",
    "expectRows": 569,
    "sha256": "e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74",
    "citation": "Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain."
  },
  "ui": { "searchPlaceholder": "Search city, station or ownership" },
  "defaultSort": null,
  "columns": [
    { "header": "city",         "key": "city",         "label": "City",            "type": "category", "search": true,  "filter": "facet", "sort": true, "role": "subtitle" },
    { "header": "station",      "key": "station",      "label": "Station",         "type": "text",     "search": true,  "filter": null,    "sort": true, "role": "title" },
    { "header": "ownership",    "key": "ownership",    "label": "Ownership",       "type": "category", "search": true,  "filter": "facet", "sort": true, "role": "detail-only" },
    { "header": "power_w",      "key": "power_w",      "label": "Power (W)",       "type": "number",   "search": false, "filter": "range", "sort": true, "role": "subtitle" },
    { "header": "wavelength_m", "key": "wavelength_m", "label": "Wavelength (m)",  "type": "number",   "search": false, "filter": "range", "sort": true, "role": "detail-only" },
    { "header": "freq_khz",     "key": "freq_khz",     "label": "Frequency (kHz)", "type": "number",   "search": false, "filter": "range", "sort": true, "role": "subtitle" }
  ],
  "qualityNotes": [
    { "about": "station",   "text": "Exact duplicate rows are kept, not merged. A record with no station name is kept and its station is shown as not listed." },
    { "about": "city",      "text": "A city value can contain a comma. It is one value, kept as written." },
    { "about": "ownership", "text": "Some records have no ownership entry. They are kept. The Ownership filter has a (not listed) choice that finds them." },
    { "about": "power_w",   "text": "Power is not listed for many stations. A record with no power value shows as not listed. It is not zero." }
  ]
}
```

Choices, and why:

- **`pageSize` is left out.** The default is 50, which is what Core design 4 shows. 569 rows make 12 pages.
- **`city` is `subtitle`, `station` is `title`, `power_w` and `freq_khz` are `subtitle`.** The table shows Station (link), City, Power (W) and Frequency (kHz). The owner approved on 4 Dec 2026 (task 2.9 note) that city and frequency are `subtitle`, so that the Data page can describe data row 516. `ownership` and `wavelength_m` stay `detail-only`. They are in the search and the filters, and on the record page.
- **Labels with units** are those of Core Requirement 11.1 and task 3.2: `Power (W)`, `Wavelength (m)`, `Frequency (kHz)`.
- **`search`** is on for `city`, `station` and `ownership` only (Requirement 11.2). The number columns are not searched.
- **Filters** (Requirement 11.3): `facet` on `city` and `ownership`, `range` on the three number columns.
- **`sort`** is on for every column, so a visitor can sort by frequency or by city.
- **`description`** is the one in the Core design excerpt. It is also the `<meta name="description">`.
- **No `expectAscii`.** The CSV is all ASCII. A count of zero would add a section to the Data page that no requirement asks for.
- **Notes carry no numbers.** Core Requirement 10.4 says counts come from the build report and explanations from the config, and neither may be hand-edited into the other. So the notes say what a thing means, and the Data page puts the report's number beside them. The owner approved in the task 2.9 note that the Broadcast config carries a note about `power_w`. The wording of all four notes is for the owner to approve here.

## 3. What the Data page will show

Everything comes from `meta.json`. These are the values I expect, measured on the CSV with an independent reader (the integrity test of task 3.3 pins them).

| Part | Expected |
|---|---|
| Citation | the string above, verbatim |
| Records | `569` |
| Original file | link to `data/broadcast-1965.csv` |
| City | `city`, `category`, `0` with no value, 119 different values, longest `18 characters in data row 18 (Station: CHANGCHIAKOU JEN MIN KWANG PO TIEN TAI)`, the comma note |
| Station | `station`, `text`, `1 of 569 (<1%)`, 172 different values, longest `69 characters in data row 76 (…)`, the duplicates note |
| Ownership | `ownership`, `category`, `11 of 569 (2%)`, 4 different values, longest 38 characters in data row 58, the (not listed) note |
| Power (W) | `power_w`, `number`, `273 of 569 (48%)`, 7 different values, longest 6 characters in data row 12, the "not zero" note |
| Wavelength (m) | `wavelength_m`, `number`, `0`, 442 different values, longest 7 characters in data row 76, no note |
| Frequency (kHz) | `freq_khz`, `number`, `0`, 443 different values, longest 5 characters in data row 99, no note |
| Exact duplicate rows | `1 set of identical rows.` and `Data rows 182 and 183: identical (Station: RADIO PEKING/CHUNGYANG J.K.T.)` |
| Rows with no title | `1 row has no value in "Station"` and `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)` |
| Non-ASCII | no section |

How I got this table: I built the config above from the real CSV in a temporary folder outside the repository (569 rows, hash matched, `validate` and `build` passed) and rendered the Data page and record 516 with the real views in the test DOM. Nothing in the repository was written except this spec.

- The untitled-row line lists only non-empty subtitle values. Power is empty on row 516, so it is left out.
- Record 516 reads: heading `Record 516`, City `TIENTSIN`, Station `not listed`, Ownership `GOVT`, Power (W) `not listed`, Wavelength (m) `326.10`, Frequency (kHz) `920`. The tab title is `Record 516 - Broadcast 1965`.
- The "Longest value" figures come from the report. The integrity file (section 4) does not pin them, because no requirement states them. The browser test pins only what Requirement 11 states.

## 4. Integrity expectations (task 3.3)

`tests/integrity/broadcast-1965.expected.json` holds, and nothing else:

```json
{
  "id": "broadcast-1965",
  "sha256": "e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74",
  "gitBlob": "8bed174f40c537d70e8f95fb68eb56b2ec8eea7f",
  "rows": 569,
  "columns": ["city", "station", "ownership", "power_w", "wavelength_m", "freq_khz"],
  "missing": { "power_w": 273, "ownership": 11, "station": 1, "city": 0, "wavelength_m": 0, "freq_khz": 0 },
  "duplicates": [[182, 183]],
  "emptyStationRows": [{ "row": 516, "city": "TIENTSIN", "freq_khz": "920" }],
  "commaInCity": { "count": 4, "value": "LHASA, TIBET" },
  "ownershipValues": 4
}
```

The test:

1. Hashes `data.csv` and compares it with the file and with `source.sha256` in the config.
2. Reads the CSV with the independent RFC 4180 reader and compares every cell with `records.json` from the real build (2 parsers agree).
3. Checks each line of the file above against the independent reading, and against the build report.
4. Checks that `dist/apps/broadcast-1965/data/broadcast-1965.csv` equals `data.csv` byte for byte.

A failing integrity test is never fixed by editing the expectation. It is fixed by finding what changed the data.

## 5. Browser test (task 3.4)

`tests/e2e/broadcast-1965.spec.mjs`, against the built app under `/archivekit/apps/broadcast-1965/`. The expected numbers are worked out in the spec from the independent reading, as in `runtime.spec.mjs`.

1. **Search `peking`:** the count equals the rows whose `city`, `station` or `ownership` contains `peking`. A word that is only in a number column finds nothing.
2. **Ownership filter:** choose `GOVT`, then `(not listed)`, and check the counts (513 and 11 are pinned by the integrity file).
3. **City filter with a comma:** `LHASA, TIBET` selects 4 rows, and the address restores it in a new tab.
4. **Frequency range:** a range such as 500 to 1600 gives the count worked out from the CSV.
5. **Power:** a record with no power shows `not listed`. The "Not listed only" box on Power (W) finds 273 rows.
6. **Record page:** shows the six labels with units and the citation verbatim.
7. **Data page:** `273 of 569 (48%)` for power, `Data rows 182 and 183`, `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)`, the citation verbatim, and the original CSV link downloads the original bytes.
8. **Footer:** the citation verbatim on the list page.
9. **axe** on the list, a record and the Data page, at 360 px and at 1280 px: no serious or critical violation (the full rule set is run, as in task 2.10).
10. **No sideways scroll** at 360 px on those three pages.

The harness is `playwright.config.mjs`. Today its only web server serves the fixture. For the real app, task 3.4 adds a second `webServer` entry that runs `npm run build` and then `npm run serve` (port 8080, under `/archivekit/`, as Pages does). That is the original task text for 2.12, which the fixture could not use until an app config existed. The fixture test keeps its scratch server. The Ming spec (task 4.4) reuses the same second server.

## 6. Where shared code could be missing

I checked these against the current `shared/` and expect no change. If a build or test shows otherwise, I stop and ask before editing `shared/`.

| Concern | Finding |
|---|---|
| A facet value with a comma | `urlstate` writes `f.city=LHASA%2C+TIBET` and reads it back, checked on 4 Dec 2026 |
| 119 city values | the facet shows 50 and a find box (`FACET_LIMIT`), as for the 4,441 Ming printers |
| `326.10` in a number column | passes `^-?\d+(\.\d+)?$`. The cell is shown as stored, with its trailing zero |
| An empty `ownership` | facet value `(not listed)` selects the 11 rows |
| A record with no station | heading `Record 516`, the Station field `not listed`, link text `not listed (row 516)` in the table |
| Row 516's line on the Data page | uses `subtitle` columns, built in task 2.9 |
| No app-specific text in `shared/` | `repo-rules.test.mjs` checks it. This app adds none |

The line `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)` depends on `power_w` being empty on that row, which it is.

## 7. How it is verified, in order

1. `npm run validate` and `npm run build` pass (task 3.2). To build only this app, use `node shared/build/cli.mjs build --app broadcast-1965`. The wording `npm run build -- --app broadcast-1965` in Core task 3.2 fails, because the `build` script already passes `--all`.
2. `npm test` passes, with the new integrity test (task 3.3).
3. `npm run test:e2e` passes for this app, with axe (task 3.4).
4. Push. The Pages run succeeds and `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/` answers 200 (task 3.5). The proxy at `127.0.0.1:7890` must be up for this step.
5. After task 4.2 changes anything in `shared/`, `npm run verify:apps` re-checks this app (task 4.6).
