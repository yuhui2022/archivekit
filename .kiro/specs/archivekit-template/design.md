# ArchiveKit — Design

Feature: `archivekit-template`. Based on `requirements.md`.

## Repo layout

```text
archivekit/
  .kiro/
    specs/archivekit-template/   # requirements.md, design.md, tasks.md
    steering/                    # product.md, structure.md, tech.md
    hooks/                       # on-save CSV sanity check
  shared/
    archivekit.js                # the template engine (vanilla JS)
    archivekit.css               # the template styles
  apps/
    broadcast-1965/              # index.html, config.json, data.csv
    ming-print-index/            # index.html, config.json, data.csv
  docs/
    kiro-usage.md                # how Kiro was used (written after the Kiro runs)
  index.html                     # landing page linking both apps
  README.md
  LICENSE                        # MIT
  .gitignore                     # never lists .kiro
```

## Config schema

Each app has a `config.json`:

```json
{
  "title": "Broadcast 1965",
  "subtitle": "Chinese broadcast stations listed by FBIS, 1 March 1965",
  "csv": "data.csv",
  "citation": "Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965.",
  "searchable": ["station", "city"],
  "filters": [
    {"column": "ownership", "label": "Ownership"},
    {"column": "band", "label": "Band"}
  ],
  "sortable": ["freq_khz", "power_w"],
  "columns": [
    {"key": "station", "label": "Station"},
    {"key": "city", "label": "City"},
    {"key": "freq_khz", "label": "Freq (kHz)"},
    {"key": "power_w", "label": "Power (W)"},
    {"key": "ownership", "label": "Ownership"}
  ],
  "derive": [
    {"name": "band", "source": "freq_khz", "rule": "mw-if-lte-1600"}
  ],
  "pageSize": 50
}
```

`derive` rules supported by the template: `mw-if-lte-1600` (MW when the
source value is ≤ 1600, else SW). Unknown rules are ignored and the derived
column is left empty.

## Rendering approach

Vanilla JS, no framework, no build step. Each app's `index.html` is a thin
shell: it loads `../../shared/archivekit.css` and
`../../shared/archivekit.js`, then calls `ArchiveKit.init(config)` with its
own config. All logic lives in `shared/archivekit.js`.

- **CSV parsing:** a small hand-written parser handling quoted fields,
  escaped quotes (`""`), CRLF line endings and a UTF-8 BOM.
- **Data flow:** fetch CSV → parse to rows → apply `derive` rules → build
  filter option lists → state `{query, filters, sortKey, sortDir, page}` →
  `applyFilters()` (query substring match + AND filters → sort → slice page)
  → render table body, result count and pagination.
- **Search:** debounced input (~150 ms), case-insensitive substring match
  across the configured searchable columns.
- **Sorting:** numeric when the column is numeric (all non-empty values parse
  as numbers), otherwise natural string sort (`localeCompare` with
  `{numeric: true}`).
- **Pagination:** 50 rows per page; previous/next plus compact page numbers
  (current ± 2, first, last).
- **Detail view:** a panel below the table, filled on row click, showing
  every column of the record plus the citation line; closable.
- **Safety:** all cell values are HTML-escaped before injection.

## Performance (10,000 rows)

- Parse once on load; keep rows in memory; filter/sort in memory.
- Render only the current page (50 rows), never the full table.
- Debounce search input so typing does not re-render on every keystroke.
- No per-row DOM work outside the current page.

## Deployment

GitHub Pages serving from the repo root (`main` branch). Both apps are
reachable as `/apps/broadcast-1965/` and `/apps/ming-print-index/`; the
landing page at `/` links to both. Relative paths (`../../shared/...`) keep
the apps working on any static host.

## Steering and hooks

- **Steering docs** (`product.md`, `structure.md`, `tech.md`): product goal
  and audience, repo layout rules, and the vanilla-JS/no-build constraint.
- **Hook** (`hooks/csv-check.json`): on saving a CSV under `apps/*/`,
  run a sanity check (header present, row count, no empty first column) and
  report failures before the file is committed.

## Open points (for the Kiro run, Dec 2–3)

- Kiro to confirm the `derive` rule set is enough for both apps.
- Kiro to verify the 10,000-row search timing on a real machine.
- Kiro to write `docs/kiro-usage.md` from the actual session, honestly
  describing what Kiro did.
