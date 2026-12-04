# Ming Print Index: app tasks

**Template spec:** `.kiro/specs/archivekit/` (Core). These tasks are the app's slice of Core tasks 4.1a to 4.6. They do not restate the Core. Requirements are in `requirements.md` and the design in `design.md`, both in this folder.

Status: **APPROVED** by the owner on 2026-12-04 (Core task 4.1). M0, M1 and M4 are done and the app is live. M2 was skipped for time and M3 was not started, both on the owner's instruction. M5 (`verify:apps`) was not built.

Rules for every task (from the Core list, unchanged):

- Never edit, clean, deduplicate, trim, translate or truncate a data value, and never edit `apps/ming-print-index/data.csv`. Both blob hashes must match before any commit: Broadcast `8bed174f40c537d70e8f95fb68eb56b2ec8eea7f`, Ming `613eac020b333fbd85b0d8ccab9a4f767b7e4942`.
- The app folder holds only `data.csv` and `archive.config.json`. No JavaScript, no HTML, no `theme.css`.
- A change to `shared/` needs a Core test, a task in the Core list, and the owner's approval first. After it, the Broadcast app is re-verified.
- English only in labels, notes and the help text. Chinese only in `header` values, gloss keys, the citation and data. The citation is copied from `.kiro/steering/citations.md` and appears in the app only through `source.citation`.
- Tick a task here, and in the Core list, only after its check passes.
- Do not run two Playwright runs at once. Check that ports 47311 and 47312 are free first.

---

- [x] M0 `ui.helpText` in the template (Core 4.1a). **Done 2026-12-04** (evidence in the Core `tasks.md`, task 4.1a)
  - `shared/build/config.mjs` allows `ui.helpText` (optional, a string of 1 to 600 characters, anything else is a problem with its JSON path). `shared/schema/archive.config.schema.json` has it. `shared/runtime/views/list.mjs` shows it as a second `p.hint` under the Core hint, as text, and the search box's `aria-describedby` names both. With no `helpText` the page and the `aria-describedby` are exactly what they are today.
  - Core tests: config (accepted; empty, 601 characters, number and object rejected; other unknown `ui` fields still rejected), list (the paragraph, text only, described by the input; absent means no extra paragraph and an unchanged `aria-describedby`), and a markup test (`<b>` stays text). Mutation-check them.
  - Done when: `npm test` passes, `lint:lang` passes, the 33 Broadcast browser tests and the 14 fixture tests pass unchanged, and the Broadcast `meta.json` is byte-for-byte what it was (compare a build before and after). `npm run verify:apps` does not exist until M5, so this check is run by hand.
  - _Requirements: Core 3.9 and section 3 (out of scope), 12.x_

- [x] M1 Config (Core 4.2) **Done 2026-12-04** (evidence in the Core `tasks.md`, task 4.2)
  - Write `apps/ming-print-index/archive.config.json` exactly as in `design.md` section 2: the 11 columns with the labels of Requirement 12.1, the Chinese headers, the roles, filters and `lang` there, `expectAscii` on Title in Pinyin, the two glosses, `defaultSort: "title_pinyin"`, `expectRows: 10021`, the pinned `sha256`, the citation verbatim, the help text and the six notes.
  - Done when: `npm run validate -- --app ming-print-index` and `node shared/build/cli.mjs build --app ming-print-index --out <temp folder>` pass (`npm run build -- --app …` does not work: the script already has `--all`), the folder holds only the two allowed files, `npm test` and `lint:lang` pass, and the rendered Data page, the list and records 1872, 98, 18 and 7914 match `design.md` section 3.
  - _Requirements: 12.1 to 12.6, 12.9, Core 1, 2.7, 2.8_

- [x] M2 **SKIPPED for time (owner decision, 2026-12-04)** Integrity expectations and test (Core 4.3). See the Core `tasks.md`, task 4.3, for the reason and for what is and is not protected.
  - `tests/integrity/ming-print-index.expected.json` as in `design.md` section 4, the new branches in `tests/integrity/check.mjs`, a `CONFIRMED` entry in `integrity.test.mjs`, and damaged-copy cases in `selfcheck.test.mjs`. The `''` County entry (720 cells) is approved (requirements section 5, decision 4).
  - Done when: the test passes, and each damaged copy in `design.md` section 4 (the 665-character value cut, a bare LF made a CRLF, a bare LF made a space, the BOM removed, a duplicate pair removed, one non-ASCII pinyin character replaced, one `''` emptied) is caught for the right reason. The Broadcast integrity tests still pass. Mutation-check the new branches of `check.mjs`.
  - _Requirements: 12.8, Core 14.2_

- [ ] M3 **NOT STARTED (owner instruction, 2026-12-04)** Browser tests (Core 4.4)
  - `tests/e2e/ming-print-index.spec.mjs` with the 18 checks in `design.md` section 5, and its name added to the `apps` project's `testMatch` in `playwright.config.mjs`.
  - Done when: the new tests pass, deliberate bugs in the config and the runtime are caught (as for Broadcast), axe finds no violation on the list, record 1872 and the Data page at 360 px and 1280 px, and the 33 Broadcast tests and 14 fixture tests still pass.
  - _Requirements: 12.x, Core 10.x, 9.x, 4.8_

- [x] M4 Build in CI, push, live check (Core 4.5) **Done 2026-12-04** (evidence in the Core `tasks.md`, tasks 4.5 and 5.8)
  - `build --all` now builds both apps. Push with plain `git push` (the proxy at `127.0.0.1:7890` must be up; do not bypass it). Wait for the Pages run to succeed.
  - Done when: `https://yuhui2022.github.io/archivekit/apps/ming-print-index/` answers 200, the page shows 10,021 records, the footer shows the citation exactly, the Broadcast app and the landing page still answer 200.
  - _Requirements: Core 8.2, 8.3_

- [ ] M5 Cross-app re-verification (Core 4.6)
  - Create `npm run verify:apps`: build both apps, run unit, integrity and browser tests for both. Run it after every `shared/` change from now on, and once at the end of the phase.
  - Done when: it passes, and a deliberate change to a shared file that breaks one app is caught by it.
  - _Requirements: Core 13.1, 13.2_

---

## Open points for the owner (also in `requirements.md` section 5)

1. Table columns: Title, Title in Pinyin, County, Printer, Notes. Notes is a table column because the template has no other way to flag a record that has one (12.5).
2. `ui.helpText` as one change to `shared/`, and its wording, word for word.
3. The six quality notes in `design.md` section 2, word for word.
4. The 720 County cells that hold two apostrophes: shown as they are, with a note. Add them to the owner's quirk list, the steering file and the integrity test?
5. Defaults: default sort Title in Pinyin, page size 50 (201 pages), `lang: zh-Hant` on seven columns, no range filters, Notes not searched, no `theme.css`.
6. Title, description and search placeholder as in `design.md` section 2.
