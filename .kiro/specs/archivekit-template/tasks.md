# ArchiveKit — Tasks

Feature: `archivekit-template`. Each task references the requirement it
satisfies. Check off only when verified in the browser.

## Setup

- [x] Create public repo `archivekit` (MIT licence) — via browser, 2026-11-30
- [x] Copy the two datasets into `apps/*/data.csv` (FBIS 569 rows; keshu ~10,061 rows)
- [x] Write spec: requirements.md, design.md, tasks.md (this file)
- [ ] Write steering docs (`product.md`, `structure.md`, `tech.md`) — Req 11
- [ ] Write the CSV sanity-check hook (`hooks/csv-check.json`) — Req 11
- [ ] Write README.md and the root landing page — Req 10, 11

## Template (`shared/`)

- [ ] `archivekit.js`: CSV parser (quotes, escaped quotes, CRLF, BOM) — Req 1
- [ ] `archivekit.js`: config loading and derived columns (`mw-if-lte-1600`) — Req 1, 8
- [ ] `archivekit.js`: search (debounced, case-insensitive substring) — Req 2
- [ ] `archivekit.js`: filter dropdowns with AND logic — Req 3
- [ ] `archivekit.js`: click-to-sort, numeric vs natural string — Req 4
- [ ] `archivekit.js`: pagination, 50/page, reset to page 1 on change — Req 5
- [ ] `archivekit.js`: detail panel with all columns + citation — Req 6
- [ ] `archivekit.js`: HTML-escaping of all cell values — Req 10
- [ ] `archivekit.css`: finished-product styling (header, search, filters, table, pagination, detail, empty/loading states) — Req 10

## App 1 — Broadcast 1965

- [ ] `apps/broadcast-1965/config.json` (search station+city; filters ownership, band; sort freq_khz, power_w) — Req 7
- [ ] `apps/broadcast-1965/index.html` shell — Req 7
- [ ] Run locally; verify search, both filters, both sorts, pagination, detail view, citation — Req 2–6
- [ ] Deploy to GitHub Pages; verify the live URL — Req 11

## App 2 — Ming Print Index

- [ ] `apps/ming-print-index/config.json` (search 书名+书名拼音； filters 拼音首字母/县名/刻书者； sort 书名拼音） — Req 7
- [ ] `apps/ming-print-index/index.html` shell — Req 7
- [ ] Run locally; verify search (Chinese + pinyin), all three filters, sort, pagination, detail view — Req 2–6
- [ ] Measure search time on the full ~10,000 rows; must be under 1 s — Req 9
- [ ] Deploy to GitHub Pages; verify the live URL — Req 11
- [ ] If the template needed a change for App 2, confirm the change is in `shared/` and re-verify App 1 — Req 7

## Submission readiness

- [ ] Verify the checklist: public repo, MIT licence visible, `/.kiro` at root, `.kiro` NOT in `.gitignore`, two separate app folders, both Pages URLs live, no unpublished data in the repo — Req 11
- [ ] Write `docs/kiro-usage.md` from the actual Kiro session — Req 11
- [ ] Record the <3-min demo video, upload to YouTube (public)
- [ ] Publish the public blog post (Bonus Blog Prize), link it in the submission
- [ ] Submit on Devpost before Fri Dec 5, 2026 06:00 Beijing
