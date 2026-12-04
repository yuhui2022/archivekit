# Broadcast 1965: app requirements

**Template spec:** `.kiro/specs/archivekit/` (Core). This spec does not restate it. It cites Core requirement numbers and adds only the acceptance criteria of Core Requirement 11 and the test list for them. The design is in `design.md` and the tasks are in `tasks.md`, both in this folder.

Status: **DRAFT for owner approval** (Core task 3.1). Nothing in `apps/broadcast-1965/` except `data.csv` may be written until the owner approves this spec (Core tasks 3.2 to 3.5 wait).

The app is the first proof of the claim in Core section 1: **a new archive needs a CSV and one config file, and no change to shared code.** The folder `apps/broadcast-1965/` holds `data.csv`, `archive.config.json` and no other file. No shared code is forked or edited for this app. If the build shows that something is missing, the change is made in `shared/` with a Core test, recorded in the Core `tasks.md`, and approved by the owner first.

## 1. The dataset

| | |
|---|---|
| Data | Chinese broadcast stations, FBIS *Broadcasting Stations of the World 1965*, Part I |
| Original file name | `Broadcast1965_FBIS_569rows.csv` |
| Repository path | `apps/broadcast-1965/data.csv` |
| Format | UTF-8 without BOM, CRLF, English uppercase text, 6 columns, 569 data rows |
| SHA-256 | `e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74` |
| git blob | `8bed174f40c537d70e8f95fb68eb56b2ec8eea7f` (`git hash-object --no-filters`) |
| Live address | `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/` |

Measured on 4 Dec 2026 with the independent reader in `shared/test/helpers/rfc4180.mjs`, and equal to Core section 1.2:

| Column | Missing | Distinct | Range or note |
|---|---|---|---|
| `city` | 0 | 119 | 4 cells are `LHASA, TIBET`, with a comma inside one value |
| `station` | 1 | 172 | data row 516 has none |
| `ownership` | 11 | 4 | `GOVT` (513), `CHINA PRESS AGENCY (GOVT)` (42), `CHINESE PEOPLES LIBERATION ARMY (GOVT)` (2), `PEOPLES LIBERATION ARMY (GOVT)` (1) |
| `power_w` | 273 | 7 | 3000 to 270000 |
| `wavelength_m` | 0 | 442 | 15.58 to 1376, written with decimals such as `326.10` |
| `freq_khz` | 0 | 443 | 218 to 19260 |

Known quirks, from the Core data-integrity rule. None may be fixed, removed or hidden:

- `power_w` is empty in 273 of 569 rows (48%).
- Data rows 182 and 183 are an exact duplicate (`PEKING`, `RADIO PEKING/CHUNGYANG J.K.T.`, `GOVT`, `20000`, `85.71`, `3500`).
- Data row 516 has no station name (`TIENTSIN`, `GOVT`, no power, `326.10`, `920`).
- `ownership` is empty in 11 rows.
- 4 `city` cells contain a comma.

## 2. Requirement 11: Broadcast 1965 app (M)

**User story:** As a historian of Chinese radio, I want to explore the 1965 station list, so that I can see where stations were and how they were licensed and tuned.

**Acceptance criteria** (the same wording as Core Requirement 11)

1. THE app SHALL use the columns `city`, `station`, `ownership`, `power_w`, `wavelength_m`, `freq_khz`, labelled in English with units.
2. THE app SHALL search `city`, `station` and `ownership`.
3. THE app SHALL offer filters for city, ownership, power (W), frequency (kHz) and wavelength (m).
4. THE app SHALL show `power_w` as "not listed" when it is empty. The Data page SHALL state that 273 of 569 records (48%) have no power value.
5. THE app SHALL show all 569 supplied rows. The Data page SHALL report, without removing them: the exact duplicate row (data rows 182 and 183), and the row with no station name (data row 516, TIENTSIN, 920 kHz).
6. THE app SHALL show this citation verbatim in the record detail view, the footer, the Data page and the README: **"Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain."**

The citation is copied from `.kiro/steering/citations.md`. The dash is an em dash. In the app it comes only from `source.citation` in the config. It is never typed into code.

## 3. Core requirements that apply, and how

| Core requirement | What it means for this app |
|---|---|
| 1 Config | One `archive.config.json`. Every `header` is in the CSV. `expectRows` is 569 and `sha256` is pinned. The three number columns hold only `^-?\d+(\.\d+)?$` or nothing |
| 2 Ingestion | Every cell is kept as read, including `326.10` and the comma in `LHASA, TIBET`. Duplicates are kept and listed. The original CSV is offered for download |
| 3 Search | Lowercase search over `city`, `station` and `ownership`. Phrase search applies. Under 1 second is the hard gate and 569 rows is far below it |
| 4 Filters | Facets with counts for `city` (119 values, so the find box appears) and `ownership` (4 values and "(not listed)"). Ranges for the three number columns, each with "Not listed only" |
| 5 List and record | Sort on every column, missing values last. Every column is on the record page. A missing value is "not listed", never 0 or blank |
| 6 URL state | Every search, filter, sort and page is in the address. A value with a comma, such as `LHASA, TIBET`, round-trips |
| 8 Deployment | Built by `build --all` into `dist/apps/broadcast-1965/`, deployed by the Pages workflow, relative URLs only |
| 9 Accessibility | axe finds no violations on the list, record and Data pages. No sideways scroll at 360 px |
| 10 Data page | Generated from the config and the build report. Quality counts come from the report. Notes come from the config. The licence split follows Core 10.5.2: the citation says public domain |
| 13 Reuse | The app folder holds only `data.csv` and `archive.config.json`. `shared/` has no string from this app |
| 14 Quality gates | Integrity test (task 3.3), browser tests (task 3.4), CI (task 3.5) |
| 15 Repository | English only in config labels and notes. No Chinese anywhere in this app |
| 16 Kiro usage | This spec, the Core steering files and the hooks are cited in the README "How Kiro was used" section |

Core Requirements 7 (export, cut on 2026-12-04), 12 (Ming), 17 (submission) do not apply here.

## 4. Test list

| Criterion | Test | File | Core task |
|---|---|---|---|
| 11.1 | The config validates and the build succeeds. The record page shows the six English labels with units | `npm run validate`, `tests/e2e/broadcast-1965.spec.mjs` | 3.2, 3.4 |
| 11.2 | A search for `peking` returns the number of rows that contain it in `city`, `station` or `ownership`, counted from the independent reading of the CSV. A word that appears only in `power_w` finds nothing | e2e | 3.4 |
| 11.3 | A facet value for ownership narrows the list. A frequency range narrows it. `LHASA, TIBET` selects exactly 4 rows and survives a reload of the address. "(not listed)" for ownership selects 11 rows | e2e | 3.4 |
| 11.4 | A record with no power shows "not listed". The Data page shows `273 of 569 (48%)` for power, from the report | e2e, integrity | 3.3, 3.4 |
| 11.5 | The integrity test pins 569 rows, rows 182 and 183 identical, row 516 with an empty `station`, `TIENTSIN` and `920`. The Data page lists `Data rows 182 and 183` and `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)` | integrity, e2e | 3.3, 3.4 |
| 11.6 | The citation appears exactly once in each of the record page, the footer and the Data page, equal to the string above | e2e | 3.4 |
| Core 2.2 | SHA-256 and git blob pinned. Every cell of `records.json` equals an independent reading. The served CSV equals `data.csv` byte for byte. Exactly 4 `city` cells contain a comma | integrity | 3.3 |
| Core 9.5 | axe on the list, a record and the Data page: no serious or critical violation | e2e | 3.4 |
| Core 8.2 | The live address answers 200 after the push | manual, then CI | 3.5 |

The README line for 11.6 is checked by task 5.6, not here.

## 5. Decisions for the owner

These are my proposals. Each is written into `design.md`. Please approve or change them.

1. **Table columns.** The list table shows Station (the link), City, Power (W) and Frequency (kHz). Ownership and Wavelength (m) are on the record page and in the filters, not in the table. This is what gives the data row 516 line its city and frequency (the owner approved on 4 Dec 2026 that city and frequency are `subtitle`). Showing Ownership or Wavelength in the table too is a one-word change per column (`detail-only` to `subtitle`), and would add those values to the data row 516 line.
2. **Quality notes.** Four short notes, listed in `design.md` section 2, with no numbers in them (the numbers come from the build report, Core Requirement 10.4). You approved in the task 2.9 note that the Broadcast config has a note about `power_w`. The wording of all four is for you to approve here.
3. **No glosses.** The abbreviation `GOVT` and the old place names are shown as they are. Nothing is expanded or modernised, because the data rule forbids replacing a value and no gloss is asked for.
4. **Order.** No default sort, so the list opens in CSV order. 50 rows a page gives 12 pages.
5. **Text.** Title `Broadcast 1965`. Description `Chinese broadcast stations listed in FBIS Broadcasting Stations of the World, 1965.` Search placeholder `Search city, station or ownership`. The title and description are the ones in the Core design excerpt and on the landing page.
