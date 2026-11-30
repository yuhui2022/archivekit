# Tech steering — ArchiveKit

## Stack

- Vanilla HTML/CSS/JS. No framework, no build step, no npm dependencies.
- Static hosting (GitHub Pages). All paths relative so the apps work on any
  static host.
- ES2019-level JavaScript (no optional chaining beyond what all modern
  browsers support; `fetch` for CSV loading).

## Code rules

- The CSV parser must handle quoted fields, escaped quotes (`""`), CRLF
  line endings and a UTF-8 BOM. Never split CSV rows on a bare comma.
- Every value injected into the DOM must be HTML-escaped.
- Search input is debounced (~150 ms). Only the current page (50 rows) is
  rendered; never render the full table.
- Sorting is numeric when the column is numeric, otherwise natural string
  sort (`localeCompare` with `{numeric: true}`).
- Keep functions small and named after what they do. No clever one-liners
  that the next reader cannot follow.
