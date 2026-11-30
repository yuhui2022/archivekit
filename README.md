# ArchiveKit

A lean, spec-driven template that turns any research CSV into a searchable,
filterable static web archive. No backend, no build step, no framework.

Built for **Kiroween 2026** (Skeleton Crew category): a skeleton code
template, shown with two distinct applications built from the same
foundation.

## Live demos

- **Broadcast 1965** — <https://yuhui2022.github.io/archivekit/apps/broadcast-1965/>
- **Ming Print Index** — <https://yuhui2022.github.io/archivekit/apps/ming-print-index/>

## The two demo apps

| App | Data | Rows | Source |
| --- | --- | --- | --- |
| Broadcast 1965 | Chinese broadcast stations, 1 March 1965 | 569 | FBIS, *Broadcasting Stations of the World 1965*, Part I (US government publication, public domain) |
| Ming Print Index | Pinyin title index of Ming-dynasty block-print records | ~10,000 | 《全明分省分县刻书考》 (published bibliography) |

Both datasets are from published sources. No unpublished research data is in
this repo.

## Use the template with your own CSV

1. Copy `apps/broadcast-1965/` to `apps/<your-app>/`.
2. Replace `data.csv` with your CSV (first row = headers).
3. Edit `config.json`: set `title`, `subtitle`, `citation`, and name the
   `searchable`, `filters`, `sortable` and `columns` (each a column header
   from your CSV). Optional `derive` rules compute a column from another
   (e.g. `band` from `freq_khz`: MW when ≤ 1600 kHz, else SW).
4. Serve the repo over HTTP (GitHub Pages, or locally with
   `python3 -m http.server`) and open `apps/<your-app>/`.

What you get: full-text search (as you type), dropdown filters (AND logic),
click-to-sort headers, 50-row pagination, a detail view with every column
plus the source citation, and a result count. The ~10,000-row demo stays
under 1 second per search on a normal laptop.

## How it was built (Kiro)

The spec lives in `.kiro/specs/archivekit-template/` (`requirements.md`,
`design.md`, `tasks.md`); steering docs in `.kiro/steering/`; a CSV
sanity-check hook in `.kiro/hooks/`. The implementation was driven by the
spec through Kiro agent runs (see `docs/kiro-usage.md` for the honest
session record, written after the runs).

## Licence

MIT. See `LICENSE`.
