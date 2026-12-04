# Broadcast 1965: app tasks

**Template spec:** `.kiro/specs/archivekit/` (Core). These tasks are the app's slice of Core tasks 3.2 to 3.5. They do not restate the Core. Requirements are in `requirements.md` and the design in `design.md`, both in this folder.

Status: **APPROVED** by the owner on 2026-12-04 (Core task 3.1). B1 to B4 are all done, and the app is live.

Rules for every task (from the Core list, unchanged):

- Never edit, clean, deduplicate, trim, translate or truncate a data value, and never edit `apps/broadcast-1965/data.csv`. Both blob hashes must match before any commit: Broadcast `8bed174f40c537d70e8f95fb68eb56b2ec8eea7f`, Ming `613eac020b333fbd85b0d8ccab9a4f767b7e4942`.
- The app folder holds only `data.csv` and `archive.config.json`. No JavaScript, no HTML, no `theme.css`.
- If the app needs something the template lacks, stop and ask. The change goes in `shared/`, with a Core test and a task in the Core list, then `npm run verify:apps` (task 4.6).
- English only. The citation is copied from `.kiro/steering/citations.md` and appears in the app only through `source.citation`.
- Tick a task here, and in the Core list, only after its check passes.

---

- [x] B1 Config (Core 3.2) **Done 2026-12-04** (evidence in the Core `tasks.md`, task 3.2)
  - Write `apps/broadcast-1965/archive.config.json` exactly as in `design.md` section 2: six columns with the labels `City`, `Station`, `Ownership`, `Power (W)`, `Wavelength (m)`, `Frequency (kHz)`, the roles and filters there, `expectRows: 569`, the pinned `sha256`, the citation verbatim, and the four notes.
  - Done when: `npm run validate -- --app broadcast-1965` and `node shared/build/cli.mjs build --app broadcast-1965 --out <temp folder>` pass (`npm run build -- --app …` does not work: the script already has `--all`, and the CLI rejects both), the folder holds only the two allowed files, `npm test` passes, `lint:lang` passes, and the rendered Data page and record 516 match `design.md` section 3.
  - _Requirements: 11.1 to 11.3, 11.6, Core 1, 2.7, 2.8_

- [x] B2 Integrity expectations and test (Core 3.3) **Done 2026-12-04** (evidence in the Core `tasks.md`, task 3.3)
  - `tests/integrity/broadcast-1965.expected.json` as in `design.md` section 4, and `tests/integrity/integrity.test.mjs` (shared with the Ming app in task 4.3, so write it for a list of apps).
  - Create the hook `integrity-on-data-change` with the Kiro hook tool (`PostFileSave`, runs `npm run test:integrity`), and replace the "not implemented yet" script. The blocking check is the same test inside `npm test`.
  - Done when: the test passes, and a deliberate change to a copy of the CSV (one cell, one dropped row, a trimmed space, a changed line ending) makes it fail, each time for the right reason.
  - _Requirements: 11.4, 11.5, Core 14.2, 16.3_

- [x] B3 Browser tests (Core 3.4) **Done 2026-12-04** (evidence in the Core `tasks.md`, task 3.4)
  - `tests/e2e/broadcast-1965.spec.mjs` with the ten checks in `design.md` section 5, and a second `webServer` entry in `playwright.config.mjs` that runs `npm run build` and `npm run serve`.
  - Done when: the new tests pass, deliberate runtime bugs are caught, and axe finds no serious or critical violation on the list, a record and the Data page at 360 px and 1280 px.
  - _Requirements: 11.x, 10.x, Core 9.5_

- [x] B4 Build in CI, push, live check (Core 3.5) **Done 2026-12-04** (evidence in the Core `tasks.md`, tasks 3.5 and 5.8)
  - `build --all` now includes the app. Push with plain `git push` (the proxy at `127.0.0.1:7890` must be up; do not bypass it). Wait for the Pages run to succeed.
  - Done when: `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/` answers 200, the page shows 569 records, and the footer shows the citation exactly. The landing page still answers 200.
  - _Requirements: Core 8.2, 8.3_

---

## Open points for the owner (also in `requirements.md` section 5)

1. Table columns: Station, City, Power (W), Frequency (kHz). Ownership and Wavelength (m) on the record page and in the filters only.
2. The four quality notes in `design.md` section 2, word for word.
3. No glosses, no default sort, no `theme.css`, default page size 50.
4. Title, description and search placeholder as in `design.md` section 2.
