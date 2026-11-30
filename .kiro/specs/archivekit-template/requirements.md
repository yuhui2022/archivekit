# ArchiveKit — Requirements

Feature: `archivekit-template`. Kiroween 2026, Skeleton Crew category.

## Overview

ArchiveKit is a lean, spec-driven template that turns any research CSV into a
searchable, filterable static web archive. No backend, no build step, no
framework. One shared template (`shared/`) plus a small JSON config and a CSV
per app. Two demo apps prove the template: Broadcast 1965 and Ming Print
Index.

## Requirements

### Req 1 — Template from config + CSV

The template SHALL render any CSV as a searchable web explorer from a small
JSON config file naming the CSV file, the searchable columns, the filter
columns, the sortable columns, the display columns, and the source citation.

- WHEN a config names a CSV and its columns, THEN the app renders a working
  explorer without any per-app code changes.
- WHEN the config is invalid or the CSV fails to load, THEN the page shows a
  readable error state instead of a blank page.

### Req 2 — Full-text search

The template SHALL provide full-text search across the configured searchable
columns, updating results as the user types.

- WHEN the user types in the search box, THEN results narrow to rows
  containing the query as a substring in any searchable column
  (case-insensitive), debounced at ~150 ms.
- WHEN the query is empty, THEN all rows are shown (subject to filters).
- WHEN no rows match, THEN an empty state names the query and offers a reset.

### Req 3 — Filters (AND logic)

The template SHALL provide one dropdown per configured filter column.

- WHEN the user picks a value in a filter, THEN results narrow to rows with
  that exact value in that column.
- WHEN several filters are set, THEN they combine with AND logic.
- WHEN a filter column has a derived value (see Req 8), THEN the dropdown
  lists the derived values.

### Req 4 — Sorting

The template SHALL sort by clicking a column header on sortable columns.

- WHEN the user clicks a sortable header, THEN rows sort by that column
  (ascending first, descending on second click).
- WHEN the column is numeric, THEN sorting is numeric; otherwise it is a
  natural string sort.

### Req 5 — Pagination

The template SHALL paginate results at 50 rows per page.

- WHEN results exceed one page, THEN previous/next controls and page numbers
  appear, showing the current page and total pages.
- WHEN the user changes search, filters or sorting, THEN the view resets to
  page 1.

### Req 6 — Detail view and citation

The template SHALL show a detail view for a clicked row, including every
column and the source citation.

- WHEN the user clicks a row, THEN a detail panel shows all columns of that
  record plus the configured citation line.
- WHEN the detail panel is open, THEN the user can close it and return to
  the table.

### Req 7 — Two apps from one template

Both demo apps SHALL work from the same template code with only their own
config and CSV changed.

- WHEN App 2 is built, THEN no per-app code fork is introduced; any template
  change needed by App 2 is made in `shared/` and App 1 is re-verified.
- WHEN the repo is inspected, THEN the two apps live in two separate folders
  (`apps/broadcast-1965/`, `apps/ming-print-index/`).

### Req 8 — Derived columns

The template SHALL support derived columns defined in the config.

- WHEN a config declares a derived column (e.g. `band` from `freq_khz`,
  MW when ≤ 1600 kHz, else SW), THEN the derived value is computed for every
  row and is usable as a filter and display column.

### Req 9 — Performance

The template SHALL stay fast on the ~10,000-row dataset.

- WHEN the user searches the Ming Print Index (~10,000 rows), THEN results
  appear in under 1 second on a normal laptop.
- WHEN the page loads, THEN the initial render completes without blocking
  the browser.

### Req 10 — Product polish

The template SHALL look like a finished product, not a demo sketch.

- WHEN the page renders, THEN it has consistent typography and spacing, a
  visible result count, a loading state, and an empty state.
- WHEN cell values contain special characters, THEN they are escaped and
  cannot break the page layout.

### Req 11 — Repo and submission shape

The repo SHALL satisfy the Kiroween 2026 submission requirements.

- WHEN the repo is inspected, THEN it is public, has an MIT licence, has
  `/.kiro` at the root, and `.kiro` is NOT in `.gitignore`.
- WHEN the repo is inspected, THEN it contains no unpublished research data
  (no county panel, signal or fertility files).
