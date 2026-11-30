# Product steering — ArchiveKit

## What this is

ArchiveKit turns a research CSV into a searchable, filterable static web
archive. No backend, no build step. The audience is researchers (historians,
bibliographers) who have a CSV and want to share it as a usable web page.

## Product rules

- The template is the product. A new app must be shippable by adding only a
  `config.json` and a `data.csv` — never by forking template code.
- Every record is citable: the detail view always shows the source citation.
- Data is presented as-is. Never invent, impute or "fix" values. If a value
  is missing in the source, show it as missing.
- The UI is in English. Data values stay in their original language.
- If a feature works for one app but not the other, it does not ship until
  it works for both (or is explicitly scoped out of the shared template).
