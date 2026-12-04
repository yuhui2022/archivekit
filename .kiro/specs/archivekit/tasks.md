# ArchiveKit: Implementation Plan

Status: **APPROVED** on 2026-12-02. Phase 0 started. Implements `requirements.md` and `design.md` (both approved, with the 2026-12-02 amendments). No application code exists yet.

How to use this list: run each task from the Kiro task list (Requirement 16.4) and tick it here only after its check passes. Tasks marked **[OWNER]** need your account, your login or your decision, and I stop and ask at that point. Tasks marked **[CUT-1]** and **[CUT-2]** are the first and second things to drop if a target time is missed (Export, then phrase search). Nothing else is cut. The performance test (5.2, "Performance: search under 1 second, target 200 ms") stays.

Rules for every task:

- Never edit, clean, deduplicate, trim, translate or truncate any data value, and never edit a `data.csv` (Requirement 2.2, steering `data-integrity.md`).
- English only in UI text, docs, comments and commit messages (Requirement 15.5).
- Code, tests and docs are committed together. Each phase ends with a checkpoint: `npm test` passes, and the phase's commits are pushed with plain `git push` (never force).
- Target times are Beijing time. Deadline: 5 Dec 06:00. Feature freeze: 4 Dec 10:00. Submit by: 4 Dec 22:00.

---

## Phase 0: Repository, steering, first push (target: 2 Dec 19:00)

- [x] 0.1 **[OWNER]** Git identity and login
  - **Done 2026-12-02.** Identity set in the repository's local git config only (not global): `Liu Yuhui <2022210271@stu.sufe.edu.cn>`, confirmed by the owner. Push login (Git Credential Manager) has not been exercised yet. It is first needed at 0.7, and I stop and ask there if it asks for credentials.
  - `gh` is not installed on this machine, so use plain git over HTTPS. Git Credential Manager is configured (`credential.helper=manager`).
  - Run `git config --global user.name` and `user.email`. Both are currently empty.
  - **Stop and ask you** for the name and email to use on commits. The 30 Nov commits on GitHub use `Liu Yuhui <2022210271@stu.sufe.edu.cn>`. I will not guess.
  - Ask you to confirm that `git push` over HTTPS to `yuhui2022/archivekit` works from this machine, by letting Git Credential Manager open its sign-in window on the first push.
  - Done when: `git config user.name` and `user.email` return values and you have confirmed the login method.
  - _Requirements: 15.1_

- [x] 0.2 Protect line endings and set up the project files
  - **Done 2026-12-02.** `.gitattributes`, `.gitignore`, `package.json` and `package-lock.json` created. `LICENSE` restored from the remote, unchanged (MIT, "Copyright (c) 2026 Liu Yuhui"). `npm install` works.
  - Deviation: `csv-parse` is `^7.0.3`, not 5.x, because `npm audit` flagged 5.6.0 (moderate, prototype replacement via the `columns` option). Audit now shows 0 vulnerabilities. The planned options parse both real CSVs correctly (570 and 10,022 rows including the header).
  - `npm test` exits 0 with zero tests until `repo-rules.test.mjs` lands in 1.6. This is the one place where a pass is "empty", and it is known.
  - Create `.gitattributes` first, containing only `*.csv -text`. No other rule, so nothing can touch the CSV bytes.
  - Create `.gitignore` for `node_modules/`, `dist/`, `test-results/`, `playwright-report/`, `*.log`, `.DS_Store`, `Thumbs.db`. It must not exclude `.kiro` or anything in it.
  - Create `package.json` (`"type": "module"`, `"engines": {"node": ">=22"}`). Put `csv-parse`, `@playwright/test` and `@axe-core/playwright` under `devDependencies`. Add scripts: `validate`, `build`, `serve`, `test`, `test:integrity`, `test:e2e`, `lint:lang`, `verify:apps`, `loc`. Scripts whose code does not exist yet print "not implemented" and exit 1, so nothing passes by accident.
  - Fetch the existing MIT `LICENSE` from the remote and keep it unchanged. Check that it has the MIT text and a copyright line you approve.
  - Done when: `git check-attr text apps/broadcast-1965/data.csv` shows `text: unset`, `git check-ignore .kiro` finds nothing, and `npm install` succeeds.
  - _Requirements: 14.5, 15.2, 15.3_

- [x] 0.3 Connect the local folder to the existing remote without overwriting it
  - **Done 2026-12-02.** Local `main` is at `origin/main` (`9b88a9f`). Nothing is staged and no commit of mine exists. `git diff origin/main -- apps/*/data.csv` is empty. Raw and filtered blob hashes are equal for both CSVs: `8bed174f…` and `613eac02…`.
  - **Finding:** the Ming CSV has 40 cells with a bare LF inside a quoted cell, all in `刻书者`. Requirements 1.2, 2.1, 9.1, 14.2, design 6.6 and 8.2, and tasks 1.1, 2.8 and 4.3 are updated. The earlier "40 quoted commas in Ming" was wrong: Ming has no commas, and the 4 quoted commas are in Broadcast `city`.
  - `git init -b main`, add `origin` as `https://github.com/yuhui2022/archivekit.git`, `git fetch origin`.
  - Make the local `main` start from `origin/main` with `git reset --mixed origin/main`. This changes only the index. The working files stay as they are. It runs in a fresh repository with no commits of its own.
  - Run `git status`. Expected: the two `data.csv` files show as **unchanged** (raw bytes equal the remote blobs `8bed174f…` and `613eac02…`). If either shows as modified, stop. Do not commit.
  - Done when: `git diff origin/main --stat -- apps/*/data.csv` is empty.
  - _Requirements: 14.5, 15.1_

- [x] 0.4 **[OWNER]** Confirm what the new layout replaces
  - **Done 2026-12-02. Owner chose option A:** delete all 16 prototype files in the first commits at 0.7, rewrite `.gitignore`. Reason given: the prototype site has no users and about 5 hours of downtime until 1.8 is acceptable. Everything stays in git history.
  - Show you the list from `git status`: files from the 30 Nov prototype that disappear from the working tree or are rewritten. Expected list:
    - deleted: `shared/archivekit.js`, `shared/archivekit.css`, `apps/*/config.json`, `apps/*/index.html`, `.kiro/specs/archivekit-template/*`, `.kiro/hooks/csv-check.json`, `docs/kiro-usage.md`
    - rewritten: `README.md`, `index.html`, `.gitignore`, `.kiro/steering/product.md`, `structure.md`, `tech.md`
  - Everything stays in git history. Nothing is force-pushed.
  - Wait for your "yes". If you want any prototype file kept (for example the prototype spec as history evidence), I keep it and adjust.
  - _Requirements: 15.1, 16.1_

- [x] 0.5 Write the steering files (6) in `.kiro/steering/`
  - **Done 2026-12-02.** All six exist with the planned inclusion modes (`citations.md` uses `fileMatchPattern: ["apps/**", "README.md", "index.html"]`, checked against the Kiro docs). A seventh, manual file `readme-kiro-evidence.md`, replaces the "user triggered" hook (see 0.6).
  - `product.md` (always): purpose, Skeleton Crew claim, the two apps.
  - `tech.md` (always): decisions D1 to D10, Node is build-time only, no `innerHTML`, no new dependency without a spec change.
  - `structure.md` (always): layout from design section 3 and the app-folder rule.
  - `data-integrity.md` (always): the never-alter rule and the quirk list from requirements 1.2.
  - `language-policy.md` (always): English everywhere except data, original headers and the Ming citation.
  - `citations.md` (`fileMatch`: `apps/**`, `README.md`, `index.html`): the two exact citation strings and the three-way licence split, copied verbatim from design section 10.2.
  - Done when: each file exists with the inclusion mode above, and `npm run lint:lang` rules (task 1.5) apply to them.
  - _Requirements: 16.2, 10.5, 15.5_

- [x] 0.6 Create the two hooks that need no other code, with the Kiro hook tool
  - **Done 2026-12-02, with deviations (design 10.3 is updated).** The plan named `readme-kiro-evidence` as a user-triggered hook. This Kiro version has no such event, so it became the manual steering file `#readme-kiro-evidence`. I created `tests-after-task` (`PostTaskExec`, agent prompt) and added `tests-gate-on-stop` (`Stop`, runs `npm test`, exit 1 keeps the agent working). The hook tool wrote them to `d:\KIRO_WORK\.kiro\hooks` (the folder Kiro had open), and I moved them into `ArchiveKit/.kiro/hooks/`.
  - **Not verified:** that either hook fires. Hooks load at session start, so they cannot run in the session that created them. Open Kiro on `d:\KIRO_WORK\ArchiveKit` for the next session. The check "a test edit shows `tests-after-task` firing" moves to the start of Phase 1.
  - `tests-after-task`: after a spec task executes, run `npm test`.
  - `readme-kiro-evidence`: user-triggered. Asks the agent to rebuild the README "How Kiro was used" section from `.kiro/` contents.
  - Confirm the hook file format in this Kiro version. If an event is not available, record the substitute in the hook description.
  - Done when: both files are in `.kiro/hooks/`, and a test edit shows `tests-after-task` firing.
  - _Requirements: 16.3_

- [x] 0.7 First commits and push
  - **Done 2026-12-02.** Commit `f2f7562` holds `.gitattributes` alone. Commit `be3c8bc` holds the spec, steering, hooks, `package.json`, `package-lock.json` and the new `.gitignore`, and removes the 16 prototype files the owner approved (option A). Both used `Liu Yuhui <2022210271@stu.sufe.edu.cn>`. `git push origin main` was a normal push (no force). It needed no credentials: Git Credential Manager already held a login. Verified from a fresh clone of GitHub: `.kiro/` is at the root with all three spec files, `.gitignore` does not mention `.kiro`, and both CSVs match their pinned SHA-256.
  - Note: this machine's shell sometimes prints nothing for git commands. Check state with `git ls-remote`, `git rev-parse` or a fresh clone, never by the lack of an error.
  - Commit 1: `.gitattributes` alone. Commit 2: everything else created so far (steering, hooks, specs, `package.json`, `.gitignore`).
  - Before pushing: `git diff origin/main --stat -- '*.csv'` is empty, and `git ls-files --eol apps` shows `-text` for both CSVs.
  - `git push origin main` (no force).
  - Done when: `https://github.com/yuhui2022/archivekit/tree/main/.kiro/specs/archivekit` shows the three spec files, and the two CSV blob hashes on GitHub are unchanged.
  - _Requirements: 15.1, 15.3, 16.1_

**Checkpoint 0: PASSED 2026-12-02.** Repository reachable, CSVs byte-identical on GitHub, `.kiro` public. One item carries into Phase 1: the two hooks have not been seen firing, because hooks load at session start. Open Kiro on `d:\KIRO_WORK\ArchiveKit` for the next session.

---

## Phase 1: Build pipeline and first deploy (target: 3 Dec 00:00)

- [x] 1.1 CSV reader and independent test reader
  - `shared/build/csv.mjs`: wrap `csv-parse/sync` with `bom: true, trim: false, cast: false, relax_column_count: false, skip_empty_lines: true`. Return headers and rows as strings. This is the only file that imports `csv-parse`.
  - `shared/test/helpers/rfc4180.mjs`: a separate 30-line reader used by tests only.
  - Tests (`csv.test.mjs`): BOM, CRLF, LF, quoted comma, doubled quote, embedded newline (bare LF stays LF, CRLF stays CRLF inside a cell, in a CRLF file), leading zeros, Chinese, empty cells, ragged row fails. Both readers agree on every fixture and on both real CSVs.
  - _Requirements: 2.1, 2.2, 14.1_

- [x] 1.2 Config validator
  - `shared/build/config.mjs` per design section 4, returning every problem with its JSON path.
  - Document the fields in `shared/schema/archive.config.schema.json`.
  - Tests (`config.test.mjs`): a valid config passes, and one invalid fixture per rule fails with the expected path (missing header, duplicate key, no or two `title` columns, `facet` on a number, `range` on a text, bad `defaultSort`, `id` not equal to folder name, bad `pageSize`, unknown field).
  - _Requirements: 1.1 to 1.6, 14.1_

- [x] 1.3 Build report
  - `shared/build/report.mjs`: rows, SHA-256, per-column missing, distinct and longest value (length, row, title of that row), exact duplicates with row numbers, empty-title rows, `expectAscii` counts, warnings.
  - Tests (`report.test.mjs`) on small fixtures, then a check on both real CSVs against the numbers in requirements 1.2.
  - Built behaviour where the spec was silent (owner-approved): "missing" means a cell exactly equal to `'`, so a space counts as a value. `distinct` counts non-empty values only. `maxLength.length` counts characters (code points), not UTF-16 units, and the first row wins a tie. A column with no values gets `maxLength: { length: 0, row: null, title: null }`. The report covers only configured columns; CSV headers the config does not mention appear in `warnings`.
  - _Requirements: 2.3, 2.4, 2.9, 11.5, 12.8_

- [x] 1.4 Emit and CLI
  - `shared/build/emit.mjs` and `cli.mjs`: `validate`, `build --app <id>|--all --out dist`. Write `data/records.json`, `data/meta.json`, the original CSV, the HTML shell with escaped title and description, `assets/` (runtime files copied unchanged), `.nojekyll`, and the root `index.html`.
  - Fail on: row-count mismatch, SHA-256 mismatch, bad number cell, missing header (with messages from the design).
  - Deterministic output: no timestamps, fixed key order, LF, no BOM in JSON.
  - Tests (`emit.test.mjs`): build twice and compare hashes; a failing fixture per failure mode; `dist/…/<id>.csv` is byte-identical to the source.
  - Add `serve.mjs` (`--base /archivekit`).
  - Built behaviour where the spec was silent (pending owner approval):
    - Error wording: `source.expectRows is N but data.csv has M data rows`; `source.sha256 mismatch: the config declares X but data.csv has Y`; `columns[i] "key" (type "number"): row R has "V", which is not a number (...)`. All problems are reported in one pass; number-cell lists are capped at 10 per column.
    - Shell placeholders are `{{title}}`, `{{description}}` and `{{themeLink}}`, replaced in one pass. Task 2.6 must put them in `shared/runtime/index.html`.
    - With neither `--app` nor `--all`, every app is used. `--root <dir>` is an extra option for tests. Exit codes: 0 success, 1 build failure, 2 bad usage. Nothing is written unless every selected app passes.
    - App folders without `archive.config.json` are skipped with a `note:` on stderr, and a missing root `index.html` is a warning. Both exist only until tasks 3.2, 4.2 and 1.8; they should become failures once both apps have configs. A missing `shared/runtime/index.html` is an error when an app is built.
    - Only `<out>/apps/<id>/` is removed before it is rewritten. `--app` must match the app-id pattern.
    - `meta.json` holds the validated config in fixed key order with no defaults added, so the runtime applies `pageSize` 50 and `lang` `en` itself. `records.json` is compact, `meta.json` is indented by 2 spaces, both end with `\n`.
    - The shell template is normalised to LF. Assets and the landing page are byte copies. Dot files and `Thumbs.db` are skipped. `theme.css` is copied into `assets/` and linked.
    - `serve.mjs` also takes `--dir` and `--port`, binds to 127.0.0.1, redirects folders to a trailing slash and refuses path traversal. Tests ran on Node 24, not 22.
  - Order of use (owner-approved): run `npm run build` first, then `npm run serve`. `serve` reads `dist/`, which only `build` creates, and prints "Run npm run build first." when it is missing. Document this order in the README (5.6) and `docs/make-your-own.md` (5.1).
  - _Requirements: 1.1, 2.5 to 2.8, 8.1, 8.7_

- [x] 1.5 Language lint and the two hooks that use it
  - `shared/build/lint-lang.mjs` per design section 9. Test with one passing and one failing fixture.
  - Create hooks `validate-config-on-save` (`PostFileSave`, runs `npm run validate`) and `lint-language-on-save` (`PostFileSave`, runs `npm run lint:lang`) with the Kiro hook tool. These give feedback only (design 10.3). Extend `tests-gate-on-stop` so it runs `npm test`, then `npm run validate`, then `npm run lint:lang`, and blocks on any failure. The command is the Node wrapper `node shared/build/gate.mjs` (owner decision: no `&&`, because the hook runner's shell is unknown and Windows PowerShell 5.1 rejects it).
  - Done when: `tests-gate-on-stop` fails on a deliberately broken temporary config, and the hook files exist. Whether the save hooks fire is recorded as observed, not assumed.
  - Built behaviour where the spec was silent (pending owner approval):
    - Fenced code blocks count as backtick spans, so the Ming citation in `citations.md` passes. An unclosed fence or span is not masked, and spans do not cross a blank line.
    - The citation exemption comes from each `apps/*/archive.config.json` `source.citation`, so no Ming string is hard-coded in `shared/`.
    - Config fields scanned: `title`, `description`, every string under `ui`, `columns[].label` and `columns[].glosses` values. A config that is not valid JSON is a failure.
    - Scan scope: every file in `shared/` except `shared/test/`, `README.md` and `.kiro/steering/*.md`. Binary files, `node_modules`, `.git` and `dist` are skipped. No CSV is opened.
    - Ranges are the four in design section 9, BMP only, so ideographs from U+20000 up are not caught.
    - Output is `file:line:col U+XXXX "char" (rule)`, at most 10 per file. Exit codes: 0 clean, 1 violations, 2 bad usage. `--root <dir>` exists for tests.
    - A unit test runs the lint on the real repository, so `npm test` fails if CJK appears outside the allowed places.
    - Hooks: `validate-config-on-save` matches `archive\.config\.json$`; `lint-language-on-save` matches `\.(mjs|css|html|md|json)$`. The gate command is `node shared/build/gate.mjs` (npm script `gate`). The wrapper runs `npm test`, `npm run validate` and `npm run lint:lang` in order through the platform shell, stops at the first failure, names it, writes all output to stderr, and exits 0 or 1 (2 for a bad option). It has no `&&` or `1>&2`, so it does not depend on the shell that starts it. `--root <dir>` exists for tests. `shared/test/gate.test.mjs` uses fake steps and a fake npm project, so it never starts the real suite.
  - Observed, not assumed: the "done when" check ran `node shared/build/gate.mjs` four times with the working directory `d:\KIRO_WORK\ArchiveKit`: from `cmd /c "node shared/build/gate.mjs"` and from `powershell.exe -NoProfile -Command "node shared/build/gate.mjs"` (Windows PowerShell 5.1), each on the clean repository and on a temporary app `apps/zz-temp-broken/` whose only column header is not in its CSV. Clean: exit 0 in both shells, stdout empty, last stderr line `gate: all steps passed`. Broken: exit 1 in both shells, stdout empty, stderr names the step (`gate: FAILED at npm run validate (exit code 1). Later steps were not run.`) and carries the validate message (`columns[0].header "missing_header" not found in data.csv`). The temporary folder was removed in a `finally` block and `Test-Path apps/zz-temp-broken` was False. A clean run takes about 3 seconds, inside the 120 s hook timeout. The real `Stop` hook was not triggered. The save hooks were not observed firing (the tool said they are active from the next session). Open risk: which shell the hook runner uses is still unknown, but the command is now `node shared/build/gate.mjs` with no shell syntax, so it should not matter. Check this when the hooks are first observed.
  - _Requirements: 15.5, 16.3_

- [x] 1.6 Repository rules test, first version
  - `tests/repo-rules.test.mjs`: layout from 15.4, MIT text in `LICENSE`, `.kiro` exists and is not ignored, `.gitattributes` has `*.csv -text`, git blob hashes of both CSVs equal the pinned values, app folders hold only allowed files, no app-specific strings in `shared/runtime` and `shared/build`, no package or `node:` import in `shared/runtime`, no analytics strings.
  - Later tasks extend it (README rules in 5.6).
  - Built behaviour where the spec was silent (pending owner approval):
    - `index.html` and `README.md` are listed in `PENDING_ROOT_FILES`. While one is missing, its layout test is reported as a TODO (visible, not a failure). If it exists, it is checked like any other file. Task 1.7 removes `index.html` from the list and task 5.6 removes `README.md`; after that a missing file fails. `LICENSE`, `shared/` and both app folders are required now.
    - `.gitignore` check: comment lines do not count as mentions, because `.gitignore` itself carries the comment "NOTE: .kiro/ must never be listed here". Only rule lines are checked. `git check-ignore` runs with `--no-index`, so it tests the patterns even for tracked paths (plain `git check-ignore` skips tracked files). It checks `.kiro` and three paths inside it. A self-check builds a temporary repository whose `.gitignore` lists `.kiro/` and confirms the helper reports it as ignored.
    - CSV checks per app: `git check-attr text` says `unset`; `git hash-object --no-filters` equals `git hash-object` equals the pinned blob; the blob in the git index also equals the pinned value. The test also checks that git's top-level folder is this folder.
    - App folders: only `data.csv`, `archive.config.json` and `theme.css`, no sub-folders, `data.csv` present. `archive.config.json` is not required yet (tasks 3.2 and 4.2). No `.js`, `.mjs` or `.cjs` anywhere under `apps/`. `.DS_Store` and `Thumbs.db` are ignored, as in the build.
    - App-specific strings (`shared/build`, `shared/runtime`): case-insensitive with word boundaries for `broadcast`, `ming`, `FBIS`, plus the row 1872 title (written with `\u` escapes; the test confirms it appears in the Ming CSV). "naming", "warning", "mingw" and "BroadcastChannel" do not match. The current `shared/build` has no hit, so no shared file was changed.
    - Imports in `shared/runtime`: only `./` and `../` specifiers are allowed. Package, `node:`, URL, absolute-path and non-literal dynamic specifiers fail, for `import ... from`, `export ... from`, `import 'x'`, `import('x')` and `require('x')`. The scan is textual and does not strip comments, so a comment that spells out an import statement is reported.
    - External URLs in `shared/runtime`: any `http(s)://` URL, and `//host` in `src`, `href` or `url()`, fails unless it starts with an entry in `ALLOWED_EXTERNAL_URLS`. That list holds only the three W3C namespace identifiers (`http://www.w3.org/2000/svg`, `/1999/xhtml`, `/1999/xlink`). A footer link to the repository would need a new entry with a reason.
    - Analytics list (case-insensitive): `google-analytics`, `googletagmanager`, `gtag`, `plausible.io`/`.js`, `matomo`, `piwik`, `_paq`, `cdn.segment.`, `segment.com`/`.io`, `analytics.js`, `hotjar`, `mixpanel`, `doubleclick`, `googlesyndication`, `fullstory`, `posthog`, `clarity.ms`, `umami`, `dataLayer`. Bare "segment", "plausible" and "analytics" are not matched because they are ordinary English words. Scope: `shared/runtime`, root `index.html` if present, and every non-CSV file under `apps/`. CSV files are never opened by a scan.
    - `shared/runtime` does not exist until Phase 2, so the runtime scans cover zero files today. The `shared/build` scan asserts it found files, so it cannot pass vacuously. A live check with a temporary `shared/runtime/` file (node: import, CDN URL, `gtag`, `broadcast`) and a temporary `apps/ming-print-index/app.mjs` made six tests fail. Both were removed afterwards.
    - The `npm test` glob `tests/**/*.test.mjs` already picks the file up; `package.json` is unchanged. `npm test` after this task: 201 tests, 199 pass, 0 fail, 2 TODO (the two pending root files).
  - _Requirements: 13.1, 14.4, 14.5, 15.2 to 15.4, 8.6, 8.7_

- [x] 1.7 Landing page
  - Hand-written root `index.html`: English text, relative links to both apps, no external resources, no inline script or style, a short line per app and a link to the repository.
  - Test: both link targets exist in `apps/` (part of `repo-rules.test.mjs`).
  - Built behaviour where the spec was silent (pending owner approval):
    - Links are `apps/broadcast-1965/` and `apps/ming-print-index/`, no leading slash. They match the dist layout `dist/apps/<id>/` (design 5.1), and the landing page is copied to the dist root, so the same relative path works in the source tree and under `/archivekit/`. The test checks each link equals `apps/<id>/` exactly once, and that `apps/<id>/` and its `data.csv` exist.
    - No Content-Security-Policy meta tag: the design puts it in the app shell only (6.x), not the landing page. No stylesheet: the design names none, and the build copies only `index.html` to the root, so the page is unstyled. A style would need a build change.
    - The page has no `<script>` element at all, not only no inline one. The test rejects script and style elements, `style` and `on*` attributes, `<base>`, absolute paths and any external reference.
    - The repository URL is allowed by a separate list, `LANDING_PAGE_ALLOWED_LINKS`, valid only for `<a href>` on the landing page. `ALLOWED_EXTERNAL_URLS` (runtime files) is unchanged. The repository link is the only external link.
    - `index.html` is removed from `PENDING_ROOT_FILES`, so a missing landing page now fails. `README.md` stays pending (5.6).
    - Extra checks: `lang="en"`, `charset`, viewport, a non-empty title, one `<main>`, one `<h1>`, no CJK characters. The root `index.html` is outside the `lint:lang` scan, so this check lives in the test.
    - The page carries no citation or licence text. The app pages and the README carry those.
    - No build change was needed: `emitRoot` (task 1.4) already copies `index.html` to `dist/`. A build run into a temporary folder produced a byte-identical copy and `.nojekyll`. `npm test`: 208 tests, 207 pass, 0 fail, 1 TODO (`README.md`).
  - _Requirements: 8.4, 8.6_

- [x] 1.8 CI workflow and first deploy of the landing page
  - `.github/workflows/pages.yml` per design section 7: `test` job (`npm ci`, `npm test`, `npm run build`), `deploy` job with `actions/upload-pages-artifact` and `actions/deploy-pages`, permissions `pages: write`, `id-token: write`. At this stage `build` outputs the landing page, and apps are added as their configs land. The e2e step is added in 5.3.
  - Commit and `git push origin main`. Confirm that the commit containing `pages.yml` is on `main`.
  - **[OWNER] Do this right after I tell you the push is done:** on GitHub open `yuhui2022/archivekit` → Settings → Pages → Build and deployment → Source → choose **GitHub Actions**. Do not do it earlier, because the setting has no workflow to run before `pages.yml` is on `main`. I then ask you to re-run the workflow (Actions tab → latest run → Re-run all jobs), or I push an empty commit.
  - Pages is already enabled for the prototype, so the prototype site may be unavailable or stale until the first deploy succeeds.
  - Node version: the development machine runs Node 24.15, and the tests so far have run only on Node 24. Pin `actions/setup-node` in both jobs to the same major version (24), so CI tests what was developed. Record the pinned version in the README. The stated minimum for template users stays Node 22+ (tech rule) until a run on Node 22 is observed.
  - Done when: `https://yuhui2022.github.io/archivekit/` shows the new landing page.
  - Built behaviour where the spec was silent (pending owner approval):
    - Workflow `.github/workflows/pages.yml`, name `Pages`. Triggers: push to `main` and `workflow_dispatch`. Top-level `permissions: contents: read`. Node 24 in both jobs. Design section 7 now says Node 24 as well (aligned on 3 Dec 2026). The Node 22+ minimum for template users (tech rule, design D2 and the README note) is unchanged.
    - `test` job: `actions/checkout`, `actions/setup-node` (`node-version: 24`), `npm ci`, `npm test`, `npm run build`. A comment marks where the e2e step goes in 5.3. No cache step.
    - `deploy` job (`needs: test`): job-level permissions `contents: read`, `pages: write`, `id-token: write`; environment `github-pages` with the page URL. It checks out, runs `npm ci` and `npm run build` again, then `actions/upload-pages-artifact` with `path: dist` and `actions/deploy-pages`. It rebuilds because jobs run on separate machines and `dist/` is not shared. The build is deterministic, so the files are the same ones the test job built. 5.3 may move the upload into the test job so the tested files are the deployed files.
    - Concurrency: group `pages`, `cancel-in-progress: false` (the standard Pages setting; the design is silent).
    - Action versions, current majors checked on the GitHub releases pages on 3 Dec 2026: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5`. Majors, not commit SHAs. One third-party report (an Azure repository, May 2026) says it rolled the two Pages actions from v5 back to v4 after a green run served the wrong content. If the first deploy serves wrong content, try `@v4` for both together.
    - Test added to `tests/repo-rules.test.mjs` (requirement 14.3, "block deployment when any test fails"): `deploy` has `needs: test`, the permissions are `pages: write` and `id-token: write` on `deploy` only, the `test` job has the three run steps, every `uses:` is an `actions/*` action with a version, and no `secrets.` reference. The check is textual (no YAML parser, no new dependency) and has a self-check test.
    - Check at this stage: `npm run build` exits 0 and writes `dist/index.html` and `dist/.nojekyll`; the two apps are skipped with a `note:` because their configs do not exist yet. `dist/` is ignored by git (`.gitignore` line 3).
    - Commits pushed to `origin/main`: `37d9e94` (tasks 1.1 to 1.8: pipeline, lint, landing page, `pages.yml`, tests, hooks) and a second commit that adds only this line to `tasks.md`. Both use `Liu Yuhui <2022210271@stu.sufe.edu.cn>`. `.kiro/specs/archivekit/tasks.meta.json` (Kiro's own task-run log) was left uncommitted; the owner decided it must not be committed, so `.gitignore` now ignores `.kiro/specs/*/tasks.meta.json` (that pattern only).
    - Owner step done 3 Dec 2026: Pages Source is GitHub Actions. An empty commit (`07db494`) triggered Pages run #3, which completed successfully in 34 s (jobs `test` and `deploy`). Live check on 3 Dec 2026: `https://yuhui2022.github.io/archivekit/` returns 200 and serves the new landing page (968 bytes, same as `index.html`). `apps/broadcast-1965/` and `apps/ming-print-index/` return 404 because the app configs do not exist yet (tasks 3.2 and 4.2). That is expected, not a deploy failure. `npm test`: 211 tests, 210 pass, 0 fail, 1 todo (the `README.md` layout check, task 5.6).
  - _Requirements: 8.3, 14.3_

**Checkpoint 1:** `npm test` passes, CI is green, the landing page is live at the lowercase URL.

---

## Phase 2: Runtime in `shared/runtime/` (target: 3 Dec 14:00)

All runtime files are plain browser ES modules. They import no package and no `node:` module. A small fixture archive (`shared/test/fixtures/third-archive/`, 30 rows with Chinese, quoted commas, missing values, a 600-character value and a number column) is the test subject in this phase, so the runtime is verified before any real app exists.

- [x] 2.1 `store.mjs`
  - Fetch `records.json` and `meta.json`. Build the haystack (lowercase, `\u0001` between cells), per-facet value IDs and dictionaries, number arrays with `NaN` for missing.
  - Defaults: `meta.json` carries the validated config with no defaults added (task 1.4), so the runtime applies them. When absent, `ui.pageSize` is 50 and `lang` is `en`. Put this in one function in `store.mjs`, used by the list view (page size) and the record and data views (language).
  - Tests: index sizes, missing handling, values untouched, and the defaults: a meta without `pageSize` gives 50, a meta without `lang` gives `en`, and explicit values are kept.
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/store.mjs` (no imports), `shared/test/store.test.mjs` (32 tests), `shared/test/helpers/third-archive.mjs`, and the fixture `shared/test/fixtures/third-archive/` (`data.csv` with 30 rows, `archive.config.json`). No task created the fixture, so it was added here because 2.1 is the first task that needs it. It has Chinese titles and header, a quoted comma, a quoted quote, a bare LF and a CRLF inside cells, empty cells in `city`, `year` and `note`, one empty title, one exact duplicate pair (rows 10 and 11), a 600-character note, `0042` in the number column, a frequency tie between two cities, and the Traditional/Simplified pair 后漢書 and 后汉书 kept apart. It builds through the real `prepareApp` with the optional `sha256` set.
    - API: `buildStore(records, meta)` is pure. `loadStore(base, fetchImpl)` fetches `records.json` and `meta.json` and calls it. `withDefaults(config)` is the one function for the defaults: `ui.pageSize` 50 and per-column `lang` `en`. The `lang` default is per column because that is where the config puts `lang`. It returns a new object and leaves the input alone.
    - Store fields: `rows` is the same array as in `records.json`. `haystack` is one lowercase string per row, built from searchable columns in config order, each cell lowercased and joined with `\u0001`. `facets` is a `Map` keyed by column key, with `values` (ordered by frequency, then code unit), `counts`, `ids` (`Uint32Array`), `lookup` and `missingId` (the ID of the empty value, or -1). `numbers` is a `Map` of `Float64Array`, `NaN` for an empty cell. They are `Map`s so a column key such as `constructor` cannot hit `Object.prototype`.
    - The empty string is an ordinary facet value in the dictionary and takes its place by frequency. The view shows it as "(not listed)".
    - Row positions inside the store are 0-based. The visitor-facing row number is position + 1.
    - Failures are `StoreError` with a `file` field and a message that starts with the file name: fetch failure with HTTP status, invalid JSON, wrong `v`, ragged row, non-string cell, a config header that is not in `records.json`.
    - `npm test`: 243 tests, 242 pass, 0 fail, 1 todo (`README.md`, task 5.6). `npm run lint:lang` and `npm run build` pass. Both `data.csv` git blob hashes still match the pinned values.
  - _Requirements: 2.2, 3.2_

- [x] 2.2 `query.mjs`: search, filters, facet counts
  - Fail-mask algorithm from design 6.3. Text terms AND-ed, no cross-column match, facet counts with the other filters applied, "(not listed)" facet value, range with and without `missing`.
  - Tests (`query.test.mjs`): each rule above, Chinese substring, case-insensitive Latin, 31-constraint limit message, results equal a naive brute-force implementation on the real Ming data (a property check, 200 random queries).
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/query.mjs` (its only import is `CELL_SEPARATOR` from `store.mjs`) and `shared/test/query.test.mjs` (44 tests).
    - API: `run(store, state)` returns `{ ids, total, facetCounts }`. `ids` is a `Uint32Array` of 0-based row positions in row order. `facetCounts` is a `Map` from column key to a `Uint32Array` indexed by the facet's value ID. `parseTerms(q)` is exported so the list view can highlight the same terms. Sorting is not here: task 2.4 adds it, and until then the order is row order.
    - State read: `q`, `facets` (`{ key: Set | array }`) and `ranges` (`{ key: { min, max, missing } }`). Nothing else is read, so the page number and sort stay with `urlstate.mjs` and the views.
    - Terms: split on white space, the ideographic space U+3000 and the cell separator `\u0001`, then lowercased. A pasted `\u0001` therefore becomes two terms and cannot make a term match across two columns. Quotes are ordinary characters until task 2.3.
    - Range rule: a range with `min` or `max` excludes rows with no number. `missing: true` selects only rows with no number and then ignores `min` and `max`, which is what the "not listed only" box in 2.7 needs. `min` and `max` are inclusive. A bound that is not a finite number is ignored, and a range with no valid bound and no `missing` is no filter. `min` above `max` matches no row.
    - Selections on a column that is not a facet or range filter, and unknown keys, are ignored. A selected facet value that is not in the dictionary matches no row. An empty selection is no filter. State keys are read with `Object.hasOwn`, so a column key such as `constructor` is safe.
    - Filter limit: bit 0 of the row mask is the text constraint and filters take bits 1 to 31, so at most 31 facet and range filters can be active together. Only filters with a real selection count. A 32nd throws `QueryError` with the message "Too many filters are active (32). The limit is 31. Clear some filters and try again." The list view (2.7) shows `error.message`. Filters are numbered in config order, so the order of keys in the state does not change the result.
    - Facet counts are computed for every facet column, selected or not. A row counts for a facet when it passes every constraint except that facet's own.
    - Property check: the 200 random queries use a fixed seed (`20261203`), so every run is the same. The test-local Ming column list is by header position (no Chinese text in the test file) and is not an app config. The reference is plain loops over raw rows, with no search index, masks or IDs. It compares `ids`, `total` and every facet's counts for all five facets. Guards require that at least 120 queries find rows and at least 40 use a facet, 40 a range and 120 text, so the check cannot pass on empty results. Two deliberate bugs (an exclusive lower bound, and counting a facet against its own selection) made 6 and 4 tests fail, then were reverted.
    - Speed, as an early reading only: on 10,021 rows in Node, `run` takes under 1 ms per query (median of 20) and `buildStore` about 19 ms. This is not the end-to-end browser measure that task 5.2 requires.
    - `npm test`: 287 tests, 286 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
  - _Requirements: 3.1 to 3.5, 4.1 to 4.5, 14.1_

- [x] 2.3 **[CUT-2]** Quoted-phrase search
  - Extend the term parser: `"pi tan"` is one phrase term. Unmatched quote is an ordinary character.
  - Tests: phrase vs two terms on the real Ming data.
  - If cut: remove 3.9 from the Ming help text and note it in the README.
  - **Not cut.** Built in one attempt, as the owner's cut condition required (one attempt, skip on a failure or a second retry). Nothing to remove from the Ming help text or the README.
  - Built behaviour where the spec was silent (pending owner approval):
    - Change: `parseTerms` in `shared/runtime/query.mjs` now uses the design 6.3 pattern `/"([^"]+)"|(\S+)/gu`. `run` is unchanged: a phrase is a lowercase term like any other and is matched with `indexOf`.
    - A phrase keeps its inner spaces as typed. `"pi tan"` matches `pi tan` and does not match `pi  tan` (two spaces) or `tan pi`. The phrase is a plain substring, not tied to word boundaries, so `"pi tan"` also matches inside `pi tang`. Both limits come from "exact phrase" in requirement 3.9.
    - A phrase of only white space is dropped, so `" "` is no constraint. `""` has no text between the quotes, so it is read as the ordinary two-character term `""`.
    - A quote inside a phrase ends it: `"say "hi"` is the phrase `say ` and the word `hi"`. This follows from the design pattern.
    - The cell separator `\u0001` is replaced by a space before parsing, so a phrase can never span two columns. `"經 bei"` matches nothing where `經 bei` (two terms) matches row 1 of the fixture.
    - Tests: 11 new tests in `shared/test/query.test.mjs` (now 55). They cover the parser (phrase, unmatched quotes, white space only, separator), fixture rows for phrase against the same words unquoted, a phrase plus a plain term, punctuation, and no cross-column match. On the real Ming data, `"pi tan"` finds fewer rows than `pi tan` as two terms, every phrase hit is also a two-term hit, and 100 seeded random phrase queries (with an optional plain title term and an optional second phrase) equal the plain-loop reference, which is given its terms directly so it does not use `parseTerms`. A mutation that made quotes ordinary characters failed 26 tests, then was reverted.
    - `npm test`: 298 tests, 297 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
    - Open for 2.7 and the Ming help text (4.x): the Data and help wording should say that a phrase is an exact substring, with inner spaces as typed.
  - _Requirements: 3.9_

- [x] 2.4 Sorting
  - Numeric and code-unit text comparison, missing last in both directions, ties by row number.
  - Tests (`sort.test.mjs`): ascending and descending, missing placement, stability, number columns are numeric (`9` before `10`).
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/sort.mjs` (no imports), `shared/test/sort.test.mjs` (29 tests), and `shared/test/helpers/ming.mjs`. The helper holds the test-local Ming column list and the seeded generator that `query.test.mjs` had inline in 2.2. Both test files now import them. The helper is not an app config, and the 55 query tests still pass unchanged.
    - API: `sortIds(store, ids, sort)` returns a new `Uint32Array` and leaves the input alone. `effectiveSort(store, sort)` returns the sort that applies. `run` in `query.mjs` now returns `ids` in that order and adds `sort` to its result (`{ key, dir }` or `null`), so the list view can set `aria-sort` and `export.mjs` gets the same order. A sort is `{ key, dir }`.
    - Rules: numbers by value. Text and category columns by plain UTF-16 code-unit order, never the locale, so `B` comes before `a`, and a character beyond U+FFFF (code units `D840 DC00`) comes before U+FF21. Missing values last in both directions: no number for a number column, an empty cell for a text column. A cell with only a space is a value, not missing. Ties keep CSV order in both directions, and numbers that are equal tie (`42` and `0042`).
    - Default: when the visitor has not chosen a sort, or names a column that is unknown or has `sort: false`, `run` uses the config's `defaultSort` ascending. When that is `null`, unknown or not sortable, the order is CSV order. Any `dir` other than `"desc"` means ascending. The config holds only a column key for `defaultSort`, so a default is always ascending. Tell me if the Ming default (Title in Pinyin) should ever be descending.
    - Method: one key per row. Number columns use the store's number array. Text columns use the rank of the value among the distinct non-empty values in code-unit order. Missing is `NaN`. The keys are cached per store in a `WeakMap`, which is safe because a store never changes after it is built.
    - Tests: hand-written expected orders for the fixture `year`, `title` and `city` columns, both directions. Then, on the real Ming data, all 11 columns in both directions over all 10,021 rows, 40 seeded random subsets and sorts, and the two Ming rows with no page (they sort last), all equal to a plain reference that sorts the cell values themselves. Four deliberate bugs failed 9, 8, 6 and 6 tests (missing first in descending, reversed ties in descending, locale order, numbers sorted as text) and were reverted.
    - Speed, early reading in Node only: sorting all 10,021 Ming rows takes 1.5 to 7.6 ms on the first call (it builds the keys) and about 1 ms afterwards. Not the browser measure of task 5.2.
    - `npm test`: 327 tests, 326 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
  - _Requirements: 5.2_

- [x] 2.5 `urlstate.mjs`
  - `parse` and `serialize` per design 6.2. Unknown keys, bad numbers and out-of-range pages are dropped. Record route `#/r/<n>` keeps list parameters.
  - Tests (`urlstate.test.mjs`): round trip, Chinese values, empty value for "(not listed)", `min..max`, `..max`, `missing`, garbage input.
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/urlstate.mjs` (no imports, no `window` or `location`, so it is testable in Node) and `shared/test/urlstate.test.mjs` (48 tests).
    - API: `parse(hash, schema)` returns `{ view, record, state }` with `view` one of `list`, `record`, `data`. `serialize(route)` returns the hash. `emptyState()`, `schemaFrom(store)` and `fitPage(page, total, pageSize)` are exported. The state has the shape `run` in `query.mjs` reads: `{ q, facets: { key: Set }, ranges: { key: { min?, max?, missing? } }, sort: { key, dir } | null, page }`.
    - Schema: `parse` takes `{ facets, ranges, sortable }`, which `schemaFrom(store)` builds from the store. It reads only those keys, so unknown keys are dropped and nothing from the address can create a property such as `__proto__`. With no schema, only `q` and `p` are read.
    - Drops: an unknown key, an unsortable column, a direction that is not `asc` or `desc`, a range that is not `min..max`, `..max`, `min..` or `missing` (so `1e3..2e3`, `+1..2`, `..`, `MISSING` and numbers too large to be finite are dropped whole), and a page that is not a whole number of 1 or more. A bare `sort=city` means ascending. When a key repeats, the first `q`, `r.<key>`, `sort` and `p` win.
    - Kept on purpose: `min` above `max` (a real query with no results), a facet value that is not in the data (it matches nothing, and the address stays honest), and `q` exactly as typed, including leading and trailing spaces.
    - Pages: `parse` cannot know how many pages exist, because that depends on the results. So `parse` accepts any whole page number from 1 up, and the list view calls `fitPage(page, total, pageSize)` after `run`. A page past the last one gives page 1 (dropped, not moved to the last page).
    - Record: `#/r/<n>` keeps the list parameters after it. `n` must be digits with no leading zero. For anything else (`#/r`, `#/r/abc`, `#/r/0`, `#/r/007`, `#/r/1/2`) the view is `record` with `record: null`, so the view can say "Record not found" with a link back. A number past the last row is returned as it is, and the view decides (design 6.2). `serialize` writes a record route with no usable number as the list address.
    - Other routes: `#/data` is the Data page and carries no list parameters. Any other route is the list view, and its parameters still apply. The leading `#` is optional. An empty address is the list view with nothing set. `parse` never throws, for any input including non-strings.
    - Writing is canonical: the same state always gives the same text. Order is `q`, `f.*`, `r.*`, `sort`, `p`, with facet keys, values and range keys in code-unit order. Defaults are not written: empty `q`, empty selections, ranges with nothing set, no sort, page 1. `sort` is written as `key:dir` with a literal colon, as in the design example. Numbers written with an exponent by `String()` (`1e-7`, `1e21`) are written as digits so they read back. A range with `missing` is written as `missing` and its `min` and `max` are not.
    - Tests: the design example in both directions, each rule above, Chinese, punctuation, line breaks and `__proto__` in values and keys, 500 seeded random states that read back unchanged and write the same text again, 3,000 seeded random strings that never throw and give a route that is stable when written and read again, and an address read against the fixture store that `run` accepts. Seven deliberate bugs (page 0 accepted, facet values not sorted when written, colon percent-encoded, empty range accepted, unknown sort column kept, exponent numbers written as is, `q` trimmed) failed 2, 2, 2, 1, 3, 2 and 2 tests and were reverted.
    - `npm test`: 375 tests, 374 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
    - For 2.6 and 2.7: the router calls `parse(location.hash, schemaFrom(store))`. The list view calls `fitPage`, then writes the page and any later change back with `serialize` and `location.hash`. Typing in the search box should replace the hash (`history.replaceState`) rather than add a history entry for every keystroke. That choice belongs to 2.6, so it is noted here and not decided.
  - _Requirements: 6.1 to 6.3, 5.5_

- [x] 2.6 `dom.mjs`, shell and router (`app.mjs`)
  - `shared/runtime/index.html` is the shell template that `emit.mjs` fills in (task 1.4). It must contain all three placeholders: `{{title}}`, `{{description}}` and `{{themeLink}}`. The build replaces them in one pass, so no `{{` may remain in a built page.
  - `h()` helper with text nodes only. Router for list, record, data. Load and error states (fetch failure names the file), `<noscript>`, focus handling, strict CSP meta tag, all asset URLs relative.
  - Test (`dom.test.mjs` with a minimal DOM stub, or in e2e): text with `<script>` and `&` is shown as text. Also test that a build of the fixture archive contains all three placeholders in the template and leaves none in the built `index.html`.
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/dom.mjs`, `app.mjs`, `index.html` (the shell template), `archive.css` and `views/list.mjs`, `views/record.mjs`, `views/data.mjs`. Tests: `shared/test/dom.test.mjs` (21), `app.test.mjs` (34), `shell.test.mjs` (16), a new rule and its self-check in `tests/repo-rules.test.mjs`, and the helper `shared/test/helpers/dom-stub.mjs` (a small stand-in for `document` and `window`, used by tests only).
    - `h(tag, attributes, ...children)`: strings and numbers become text nodes, so markup in data is shown as characters. The attributes argument is optional. `h()` throws a `TypeError` for: the tags `script`, `style`, `iframe`, `frame`, `frameset`, `object`, `embed`, `applet`, `base`, `link` and `meta`; any `style` attribute (even an empty one, so a conditional style cannot slip in later); an `on<event>` attribute that is not a function (a function becomes a listener); a `javascript:`, `vbscript:` or `data:` URL in `href`, `src`, `action`, `formaction` or `poster` (tabs, line breaks and other control characters are removed before the check, because browsers ignore them in a scheme); a function or object as an ordinary attribute value; and a bad tag or attribute name. `makeH(doc)` builds an `h` for any document, and the default `h` follows `globalThis.document`.
    - New repository rule (`tests/repo-rules.test.mjs`): no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `createContextualFragment`, `DOMParser`, `srcdoc`, `eval`, `new Function`, string `setTimeout` or `setInterval`, or `setAttribute('style')` in any runtime script. The scan is textual, so a comment must not spell these out. A deliberate `innerHTML` in a temporary runtime file failed the rule and was removed.
    - Shell `index.html`: the three placeholders `{{title}}`, `{{description}}` and `{{themeLink}}`; the Content-Security-Policy meta tag exactly as in the design; a module script `assets/app.mjs` and `assets/archive.css` by relative URL; one `h1` (the title, linking to `#/`); a skip link, `main`, an empty `footer`, and a `noscript` message with a link to `../../`. The page starts empty and `app.mjs` writes "Loading the archive." as a status, so the no-script text does not appear beside it. `{{title}}` is used twice (in `<title>` and in the heading). The build replaces both in one pass.
    - Added without being listed: `<link rel="icon" href="data:,">`. Without it every page asks the server for `/favicon.ico`, gets a 404 and writes a console error, which would trip the "no console errors" check planned for 2.12. The CSP already allows `data:` images. `shell.test.mjs` allows this one `data:` URL and no other scheme.
    - Skip link: `href="#main"` would change the address, and the router reads addresses, so a click is handled in `app.mjs`: it stops the default, focuses `<main>` and leaves the address alone.
    - View contract (written at the top of `app.mjs`): each view exports `mount(context)` and returns `{ node, update?, destroy?, focus? }`. The context is `{ store, h, doc, route, navigate, cameFromRecord }`. If the next route has the same view and the view has `update`, the router calls `update(route)` and keeps the elements (so the search box is never replaced, design 6.5). Otherwise it calls `destroy`, mounts the new view and replaces `<main>`.
    - `navigate(route, { replace })`: without `replace` it sets `location.hash`, and `hashchange` shows the view. With `replace: true` it calls `history.replaceState` and then updates the view, so typing in the search box adds no history entry per keystroke (owner decision on 2.5). A test types five characters and checks that history has one entry.
    - Focus: the first view shown never takes focus. After that, opening a record or the Data page focuses its first `h2` (given `tabindex="-1"`). The list view gets focus only if it returns a `focus` element. `cameFromRecord` is the record number just left when the visitor comes back to the list, else null, so task 2.7 can focus that row's link.
    - Errors: a failed load shows `role="alert"` with the heading "The archive could not be loaded", the message (which starts with the file name, for example `meta.json: could not be loaded (HTTP 404)`), and a link to `../../`. The router does not start. A view that throws on mount, on update or on destroy is caught: mount and update errors show "This page could not be shown" with a link to `#/`, and the next address change works. Error text is inserted as text.
    - Footer: `<p class="citation">` holds `source.citation` exactly. Links: "Data and sources" (`#/data`), "Download the original CSV" (`data/<id>.csv`, with `download`), and "All archives" (`../../`). The citation has no `lang` attribute, because it is one string with mixed text. Say so if the Ming citation, which names a Chinese book, should be wrapped.
    - Placeholder views: the three files in `views/` show a heading and "This view is not built yet." (the record placeholder shows "Record not found." for a record with no number). They exist so the router has something to mount. Tasks 2.7, 2.8 and 2.9 replace them. No app is built or deployed until configs exist, so no visitor can see them.
    - `archive.css` holds only `.visually-hidden` and the skip link, because the shell links it. Task 2.10 adds the tokens, layout, table and cards, focus ring and contrast check.
    - Not done here: updating `document.title` per view. Focus moves announce the new view. Say so if you want the title to change too.
    - Real-browser check, run once and not committed (task 2.12 owns the Playwright suite): the built fixture page in Chrome through `serve.mjs` under `/archivekit/`. All 19 checks passed: the page loads with the right title, heading and verbatim citation; footer links; no focus on first load; the Data page opens and takes focus on its `h2`; a record address and an unusable record address; the first Tab reaches the skip link and Enter keeps the address and focuses `<main>`; browser Back restores the list; the CSP blocks an injected inline script; no console errors or failed requests; every response is 200; and a 404 on `meta.json` shows an alert that names the file. This machine's Playwright expects a newer Chromium than the one installed, so the check launched the installed Chrome. Task 2.12 will need `npx playwright install chromium`.
    - Mutation checks: twelve deliberate bugs, each caught and reverted: `style` allowed, `javascript:` allowed, control characters not removed before the URL check, `script` tag allowed, string `on*` allowed, replace adding a history entry, skip link not stopping the default, focus never moving, `cameFromRecord` always null, same view always re-mounted, load error hiding the file name, and `innerHTML` in the runtime.
    - `npm test`: 448 tests, 447 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
  - _Requirements: 8.2, 8.6, 9.1_

- [x] 2.7 `views/list.mjs`: search, filters, results, pager
  - Search box with 50 ms debounce and highlighting, facet fieldsets with the 50-value cap and a find box, range inputs with a "not listed only" checkbox, clear-all control, empty state showing active filters, `role="status"` result count, sortable table headers with `aria-sort`, 50-row pager. Long values wrap (`overflow-wrap: anywhere`).
  - **Carried from 2.3 (owner-approved), done:** the search help says that a quoted phrase is an exact substring and that its spaces are used as typed. The `QueryError` message (more than 31 active filters) is shown as plain text in the result count.
  - **Carried from 2.6 (owner decision, done):** the page title follows the view. See the note below.
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/views/list.mjs` (the page) and `views/list-model.mjs` (the rules, as pure functions with no DOM: highlighting, which facet values are listed, the words for counts and filters, what a click does to the state). Tests: `shared/test/list-model.test.mjs` (31), `list.test.mjs` (75, the real router and the real list view over the fixture, with a 120-value archive and a 32-column archive built in the test), and 3 new title tests in `app.test.mjs`. The test DOM stub gained `insertBefore`, `nextSibling`, a `textContent` setter and `findAll`.
    - Page: an `h2` "Records", the search box in a `role="search"` region, the filters in a `<details>`, and a "Results" `h3`. The result count is a `role="status"` paragraph and it is the only live region on the page.
    - Search: a visible "Search" label, `type="search"`, the help text linked by `aria-describedby`, the placeholder from `ui.searchPlaceholder`. Typing waits 50 ms. Typing and Enter replace the history entry. A change from outside (Back, Clear) updates the box, except while text is waiting to be committed, which is never overwritten. Leaving the page cancels a waiting search.
    - Help text (wording for you to check, in `SEARCH_HELP`): "Type words to find records that contain all of them. Put quotes around words to find that exact text, for example "red apple". A quoted phrase is matched letter for letter, with its spaces as typed, so it can also match inside a longer word." The example is generic because `shared/` may not hold app strings. The Ming pinyin example belongs to task 4.2.
    - Highlighting: only columns that are searchable and shown in the table. Terms and phrases come from `parseTerms`. The pattern is built from escaped terms with the `i` and `u` flags, longest first, so a phrase wins over a shorter term at the same place, and stored text is never lowercased. Marks are `<mark>` elements between text nodes. A gloss is shown after the value and is never marked.
    - Table: a visually hidden `caption` "Search results", `th scope="col"`, the title column first and then the `subtitle` columns in config order. Every `td` has `data-label` (for the stacked cards in 2.10) and a class `cell`. The first cell is a link to `#/r/<n>` with the list parameters and the page that is shown, so Back restores the view. A missing value is the text "not listed" in a `span.not-listed`. A missing title is the link "not listed" followed by a visually hidden "(row N)", so the link has a name. `lang` is set when a column's language is not `en`. A line break inside a value collapses to a space in the table, which is a display choice only.
    - Sorting: a button in each sortable header. A new column starts ascending, the same column flips. Only the sorted column carries `aria-sort`. An indicator (up or down triangle, `aria-hidden`) shows beside the label. After the click, focus returns to the same button. The config default sort is shown in the header too.
    - Facets: one `fieldset` and `legend` per facet. Each value is a checkbox with its count. Values are in dictionary order (most frequent first) and never reorder as filters change. A value with no rows is dimmed (class `is-empty`) and can still be chosen. The empty value is "(not listed)". A gloss from the config is shown after the value. Counts, checked boxes and visible values are updated in place: items that stay are not moved or replaced, so a focused checkbox keeps focus.
    - Facet with more than 50 values: the 50 most frequent, every selected value, every value just toggled, and up to 50 matches of the find box, which searches all values and ignores case. "(not listed)" can be found by typing "not listed". A value the visitor just unchecked stays listed until the find text changes or the filters are cleared, so it does not vanish under the pointer or take keyboard focus with it. A selected value that is not in the data (an address can hold one) is listed last, checked, with count 0, so it can be cleared.
    - Range filters: "From" and "To" boxes (`type="text"`, `inputmode="decimal"`, not `type="number"`, to avoid browser rounding and spinners), a hint "In the data: -3 to 1828." and a "Not listed only" checkbox. Typing waits 50 ms and replaces the history entry. `change` and Enter commit at once. Text that is not a number marks the box `aria-invalid` and shows "Enter a number such as 1500 or -3.5 in To." The address keeps the last good range. A box keeps text that means the same number ("0042" stays as typed). "Not listed only" adds a history entry and turns the two boxes off.
    - Filters panel: open from 900 px wide and closed below that, using `matchMedia` and a listener that is removed when the view is left. Without `matchMedia` it stays open. It is hidden when the archive has no filter columns.
    - Clear: one button, "Clear search and filters". It is off when nothing is set (a sort or a page is not a filter). It clears the search, every facet, every range and every find box, keeps the sort, goes to page 1 and focuses the search box. The same button is in the empty state.
    - Empty state: "No record matches these filters.", the active filters as a list ("Search: zzz", "City: Suzhou, (not listed)", "Year: 1500 to 1600") and the clear button. An archive with no rows says "This archive has no records."
    - Count: "30 records", "3 of 30 records match", "1 of 30 records match", "No records match", "No records". Thousands have a comma.
    - Pager: First, Previous, "Page 2 of 3, records 11 to 20", Next, Last. The links are real addresses, so Ctrl-click and the context menu work. At the ends the unavailable ones are `span` with `aria-disabled`. It is absent when everything fits on one page. A click moves focus to the "Results" heading, because the pager is redrawn and the clicked link would otherwise take focus with it. A click that opens a new tab does not move focus. A search, a filter or a sort goes back to page 1. A page past the last one shows page 1 and leaves the address alone, because the router is mid-mount and a second address change there would nest. Record links carry the page that is shown.
    - After Back from a record, `cameFromRecord` is used: focus goes to that row's link when the row is on the page, and is left alone when it is not.
    - Limit: more than 31 filters show the `QueryError` message ("Too many filters are active (32). The limit is 31. Clear some filters and try again.") in the result count, with no table or pager. Removing one filter, or Clear, brings the results back.
    - Page title (owner decision on 2.6, done): `app.mjs` now sets `document.title` after every mount and update from `instance.title`. The title is "<archive title>" when the view gives none and "<view title> - <archive title>" when it does. The list view gives none, so the tab shows the archive title. The placeholder views give "Data and sources" and "Record N" (or "Record not found"). A view that fails shows "This page could not be shown - <archive title>". Tasks 2.8 and 2.9 must set `title` (see their notes).
    - Router change: the view context now includes `win`, used for `matchMedia`.
    - Stylesheet: `archive.css` gained the wrap rule this task lists (`.cell`, `.facet-value` and `.gloss` use `overflow-wrap: anywhere`) and `.multiline` (`white-space: pre-line`). The rest of the CSS is task 2.10, which must style the classes named here: `list-view`, `search`, `hint`, `filters`, `facet`, `facet-list`, `facet-item` and `is-empty`, `facet-option`, `facet-value`, `facet-count`, `gloss`, `find-label`, `range`, `range-boxes`, `range-missing`, `field-error`, `filter-actions`, `clear-all`, `results`, `result-count`, `table-region`, `results-table`, `cell`, `not-listed`, `sort-button`, `sort-indicator`, `pager`, `pager-link` (`is-disabled`), `pager-position`, `empty-state`, `active-filters`, `visually-hidden`.
    - Mutation checks: sixteen deliberate bugs (regex characters not escaped, longest term not first, find box case-sensitive, find box with no cap, sticky values dropped, facet change keeping the page, clear keeping the search text, sort click never flipping, typing adding history entries, no wait before searching, every header saying `aria-sort`, a page past the end not fitted, non-searchable columns highlighted, the row not focused after Back, facet items rebuilt on every update, and the page title never set). All were caught and reverted. One (non-searchable columns highlighted) first survived, so a test was added for it.
    - Real-browser check, run once and not committed (2.12 owns the Playwright suite): the built fixture and the real 10,021-row Ming CSV with a temporary config in a temp folder, in Chrome through `serve.mjs`. All 20 checks passed: loading and count; typing replaces the address and adds no history entry; marks; the search box keeps focus while typing; Space on a facet checkbox filters and keeps focus; Back undoes it; sort sets `aria-sort` and focus returns to the button; range typing; Back from a record focuses the row; Clear resets and focuses the search box; the empty state; the page title; and no console errors. **axe found no violations at any level** on the list view and on the empty state (without CSS, so contrast is not yet tested; that is 2.10 and 5.4).
    - Early latency reading in that browser (Ming-sized archive, no CSS yet; **not** the task 5.2 gate): from the last keystroke to the updated count and rows, the median was 54 to 67 ms for `pi tan`, `"pi tan"`, `shi`, a Chinese term, `jiang su`, `a` (10,009 matches) and a term with no match, and the slowest single run was 73 ms. That includes the 50 ms wait. Sorting all 10,021 rows by a column took 119 ms in the browser, including Playwright's own overhead. The first view of the 10,021-row archive was ready about 100 to 180 ms after the page loaded, on a local server. The Printer facet (4,441 values) lists 50 items and one find box, and typing one character in it shows 56 items.
    - `npm test`: 557 tests, 556 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
  - _Requirements: 3.1, 3.6, 4.1 to 4.8, 5.1, 5.2, 5.4, 9.1_

- [x] 2.8 `views/record.mjs`
  - Every column with English label, original value (line breaks inside a value shown as line breaks), `lang` attribute, gloss next to a value when configured, "not listed" marker, the citation verbatim, back link that restores the list.
  - **Carried from 2.6 and 2.7 (owner decision):** the view returns `title` so the tab names the page. It is the value of the `title` column for that record (for example the station or the book title), and "Record not found" for a number outside 1 to N or no number. The router writes "<title> - <archive title>". Test it with the real router, as `list.test.mjs` does for the list. The placeholder in `views/record.mjs` already returns "Record N".
  - **Carried from 2.7:** `cameFromRecord` focuses the row's link when the visitor goes Back, which the list view already does. The record view's "Back to results" link must be the list address with the same parameters the record address carried (`#/r/<n>?…` becomes `#/?…`), so the list view gets back the search, filters, sort and page.
  - Done. Both carried items are met: the view returns `title`, and the back link keeps the list parameters.
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/views/record.mjs` (replaces the placeholder), `shared/test/record.test.mjs` (34 tests) and `shared/test/helpers/boot.mjs`. The helper starts the real router and views over the fixture or over test data, and holds the small query helpers (`byClass`, `byId`, `byRole`, `byTag`). `list.test.mjs` now imports it instead of defining its own copies, and two of its expectations changed because the real record view replaced the placeholder: the tab title of record 5 is its title column, and the page says "Data row 4 of 30". The 75 list tests are otherwise unchanged.
    - Page: an `article.record-view` with, in order, the "Back to results" link, an `h2`, "Data row N of TOTAL", a description list, and a "Citation" section. The record number is the data row number (1-based, header not counted), the same number the Data page uses. Each column is one `dt` (the English label) and one `dd` (the value), in config order, and every column is shown, including `detail-only` ones and the title column.
    - Heading: the value of the title column, with that column's `lang`. When the title is missing it reads "Record N" and has no `lang`.
    - Value: the stored text. A missing value is `not listed` in a `span.not-listed` and has no `lang`, because that word is English. A line break in a value is kept in the text and shown as a line break with the `multiline` class (`white-space: pre-line`, in `archive.css`). `record-value` and the record heading wrap long text (`overflow-wrap: anywhere`). A gloss from the config follows its value in its own `span.gloss`, so the value text node is exactly what is stored. A value that is only a gloss key but empty gets no gloss.
    - Citation: the config string, as written, in the record view as well as the footer (requirement 5.6, and 4.4 expects both). It sits under a "Citation" `h3`. The footer and the record show the same text, so a reader and a screen reader meet it twice on a record page. Say if you want it only in one place.
    - Back link: `serialize` of the list route with the record address's own state, so `#/r/15?q=a&p=2` goes back to `#/?q=a&p=2` and unknown parameters are dropped. When the visitor follows it, the list view focuses the row they left (the router passes `cameFromRecord`).
    - Not found: a number outside 1 to N, or an address with no usable number, shows the heading "Record not found", "This archive has no record number 31. Record numbers run from 1 to 30." or "This address has no record number. Record numbers run from 1 to 30.", and the back link. An archive with no rows says "This archive has no records." The tab title is "Record not found - <archive title>". Focus moves to the heading when the visitor arrives from another page.
    - Title: `title` is the title column value, or "Record N", or "Record not found". The router writes "<title> - <archive title>".
    - Not built (not in the spec): links to the previous or next record, and links from a value to the list filtered by that value. Say if you want either.
    - Data check before writing it: neither real CSV has a cell that is only white space, and the Ming CSV has 40 cells with a bare LF and none with a CR, so pre-line shows every real line break as one line break.
    - Tests: the heading, labels and order; every cell of all 30 fixture records compared with a second reading of the CSV (a missing cell is "not listed", the one glossed city value shows its gloss, all others are identical); a note that says "not listed" is shown as written; line breaks (LF and CRLF); a 600-character value; markup and quotes as text; the duplicate pair; `lang`; glosses; the citation as written (with markup characters, Chinese and a line break in it); the back link with and without parameters, and with unknown ones dropped; following it from record 15 on page 2 returns to page 2 with the search text in the box and the row focused; titles; focus; not found for 31, 0, a negative number, text, `007`, `1/2`, a huge number, an empty archive; structure; and the wrap rule in the stylesheet.
    - Mutation checks: eleven deliberate bugs (gloss left out, missing shown as blank, missing shown as 0, no pre-line class, back link dropping the state, no tab title, one record too many, citation left out, `lang` on every value, row off by one, detail-only columns left out). All were caught and reverted.
    - Real-browser check, run once and not committed (2.12 owns the Playwright suite): the built fixture and the real Ming CSV with a temporary config in a temp folder, in Chrome. All 26 checks passed: row 1872 shows the 665-character pinyin value in full and exactly equal to the CSV; the heading and its `lang`; the tab title; labels; a gloss; no horizontal scroll at 1200 px or at 360 px; a Printer cell with a bare LF is two lines tall and its `innerText` has the line break; an empty County shows "not listed"; record 10022 is not found; focus lands on the heading; Shift+Tab from it reaches the back link; Enter on the back link restores the same list and focuses the row; browser Back does the same; markup in a title is text; the citation in the record and in the footer. **axe found no violations** on four fixture record pages (including not found and a missing title) and on the Ming row 1872 page, without the full stylesheet (contrast is 2.10 and 5.4).
    - `npm test`: 591 tests, 590 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
    - For 2.10, style these classes as well: `record-view`, `back`, `back-link`, `record-position`, `record-fields`, `record-field`, `record-label`, `record-value`, `record-citation`. For 2.12, the e2e record test can reuse the checks above.
  - _Requirements: 5.3 to 5.6, 9.4_

- [x] 2.9 `views/data.mjs`: "Data and sources" page
  - From `meta.json`: citation, row count, column dictionary (label, original header, type, missing, distinct, longest), duplicates with row numbers, empty-title rows, non-ASCII counts, `qualityNotes` beside the matching numbers, link to the original CSV.
  - **Carried from 2.6 and 2.7 (owner decision):** the view returns `title: 'Data and sources'`, so the tab reads "Data and sources - <archive title>". The placeholder in `views/data.mjs` already does.
  - Done. The view returns `title` and the tab reads "Data and sources - <archive title>".
  - Built behaviour where the spec was silent (pending owner approval):
    - Files: `shared/runtime/views/data.mjs` (replaces the placeholder), `shared/test/data.test.mjs` (38 tests), and two small shared changes. `DATA_FOLDER` moved from `app.mjs` to `store.mjs` and `app.mjs` re-exports it, so the footer and the Data page build the CSV link from one constant without an import cycle. `archive.css` gained `.data-view` in the existing wrap rule.
    - Page: an `article.data-view` with the `h2` "Data and sources", one sentence ("Every row of the original CSV is in this archive, and every value is shown as supplied."), then five `h3` sections, each named by its heading: "Citation", "The data", "Column dictionary", "Exact duplicate rows", "Rows with no title", and "Non-ASCII characters" only when the report has an ASCII-only column. Everything is read from `meta.json`. No count, row number or note is typed into the view.
    - Citation: the config string as written, in `p.data-citation`. It is the third place it appears (record page, footer, here), as requirement 11.6 and 12.9 ask.
    - "The data": "Records" with the count from the report (10,021 with a separator), and "Original file" with the link "Download the original CSV" to `data/<id>.csv`, the same href and `download` as the footer.
    - Column dictionary: one `table.dictionary-table` row per column in config order. The English label is the row header (`th scope="row"`). Then the original header, the type, "Records with no value", "Different values" and "Longest value". Every cell has `data-label` for the stacked cards in 2.10. A missing count reads `273 of 569 (48%)`, `0` for none, and a share under 1% or over 99% reads `<1%` or `>99%` so it is never rounded to none or all. The longest value reads `665 characters in data row 1872 (Title (Chinese): <title>)`, using the title column's own label and its `lang`, or `not listed` when that row has no title. A column with no values says `No values`.
    - Notes: each `qualityNotes` text sits in the Notes cell of the column it is about, as one paragraph per note, in config order. This is "beside the matching numbers": the note for the 665-character value sits in the same row as the 665. An archive with no notes has no Notes column.
    - Duplicates: "N sets of identical rows. Every row is kept and shown in the archive." and one item per set, for example `Data rows 182 and 183: identical (Station: RADIO PEKING/CHUNGYANG J.K.T.)`. "No exact duplicate rows." when there are none.
    - No title: `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)`. The brackets list the values of the `subtitle` columns for that row that are not empty, so an untitled row can be told apart (requirement 11.5 names the city and frequency). The values carry their column's `lang`. A row with none has no brackets. "Every row has a value in "<label>", the column that names each record." when there are none.
    - Non-ASCII: one item per ASCII-only column, `<label>: 45 rows have non-ASCII characters: data rows …`, with every row number from the report.
    - Header `lang`: the original header takes the `lang` of its column when that is not English. The config has no separate language for a header, so the pinyin column's Chinese header gets none. Say if you want that changed in the config schema.
    - A report that is missing or damaged (no `rows`, no entry for a configured column, no duplicates list, no empty-title list) shows "This page could not be shown" with a message that starts `meta.json:`. The next page still opens.
    - Not built (not in the spec): links from a row number to its record, the SHA-256 of the CSV on the page, and the report's build `warnings`. Say if you want any of them.
    - Tests: the page order and headings; the citation as written (markup, Chinese, line break); the count and a separator; the CSV link equal to the footer's; every dictionary row compared with a second reading of the CSV (missing, distinct, longest); `lang` on headers and titles; markup as text; no values and an untitled longest row; the share rounding; notes in the right row, several notes, no Notes column when there are none, and numbers and text kept apart; duplicates (one, several, three rows, no title, none); untitled rows with their subtitle values (exact text for three rows, one with none); non-ASCII (none, several, one, a column the config no longer has); an empty archive; six kinds of damaged report; focus on the heading; the store left as built; and the wrap rule.
    - Mutation checks: thirty deliberate bugs (a small share shown as 0%, rounding down, zero shown blank, the original header replaced by the label, header `lang` dropped, every note in every row, the Notes column always shown, the citation changed, row numbers off by one, title `lang` dropped, the non-ASCII section always shown, every column in the untitled-row brackets, missing values kept in the brackets, no thousands separator, a wrong CSV path, no `download`, the no-values case removed, the report not checked, a set of three joined wrongly, `data-label` dropped, the label not a row header, no tab title, the count taken from the store, distinct shown as missing, the set count wrong, only one note per column, sections not named by their heading, and "none" shown when there are some). One survived at first (missing values kept in the brackets), so the test now compares exact text for rows that lack a city or a year. All were caught and reverted.
    - Real-browser check, run once and not committed (2.12 owns the Playwright suite): both real CSVs built with temporary configs in a temp folder, in Chrome through `serve.mjs` under `/archivekit/`. All 33 checks passed. Broadcast: `273 of 569 (48%)` for power with its note in the same row, the duplicate at data rows 182 and 183, data row 516 with `City: TIENTSIN; Frequency (kHz): 920`, no non-ASCII section, the CSV link downloads `broadcast-1965.csv`. Ming: `10,021` records, five duplicate pairs at the five pinned rows, 45 rows with non-ASCII pinyin and 45 distinct row numbers listed, the pinyin row `665 characters in data row 1872 (Title (Chinese): 高季迪賦姑蘇雜咏一卷)` with the "error in the source index, not in the CSV file" note in the same row, the citation exact. Opening the page from the footer moves focus to the `h2`, the tab title is right, browser Back returns to the list, no console errors and no response above 399. **axe found no violations** on both pages, without the full stylesheet. The first view was ready in under 3 s on both. At 360 px the page did not scroll sideways even without the stylesheet, but the table is cramped; 2.10 must turn it into cards.
    - `npm test`: 629 tests, 628 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
    - For 2.10, style these classes as well: `data-view`, `data-section`, `data-citation`, `data-facts`, `data-fact`, `dictionary-table` (stacked cards below 600 px, using `data-label`; the first cell is a `th scope="row"`), `data-note`, `data-list`, `not-listed`.
    - For 2.12 and the app tasks (4.x): the e2e Data page test can reuse the checks above. The two real configs must set `expectAscii: true` on the Ming pinyin column, the `subtitle` role on the Broadcast city and frequency columns (for the data row 516 line), and a `qualityNote` about the pinyin column that says the 665-character value is an error in the source index and not in the CSV file (requirement 12.8).
  - _Requirements: 10.1 to 10.4, 2.3_

- [x] 2.10 `archive.css` and design tokens
  - Custom properties for colour, spacing and type. System CJK font stack. Focus ring. Table to stacked cards below 600 px. Dimmed zero-count facet values. No horizontal scroll at 360 px. No external fonts.
  - Colour pairs verified for 4.5:1 contrast with a small script in the test suite.
  - Done. Files: `shared/runtime/archive.css` (rewritten, 660 lines) and `shared/test/css.test.mjs` (20 tests). No view file changed.
  - Built behaviour where the spec was silent (pending owner approval):
    - Tokens: all in one `:root` block, and nowhere else in the file. Eleven colours (`--color-bg`, `-surface`, `-text`, `-muted`, `-border`, `-accent`, `-accent-contrast`, `-focus`, `-error`, `-mark-bg`, `-mark-text`), the font stack, five type sizes, five spacing steps, `--radius`, `--page-width`, `--filters-width`, `--focus-width`. `color-scheme: light` is set, so form controls do not turn dark under a dark system theme while the page stays light. There is no dark theme.
    - Colours: white page, light grey panels (`#f3f3ef`), near-black text (`#1a1a1a`), grey muted text (`#595959`), blue accent (`#0b5cad`), red errors (`#b00020`), pale yellow search highlight. The page header is the accent colour with white text. An app can change these in `theme.css` by setting the properties and nothing else.
    - Contrast: `css.test.mjs` lists 15 pairs of colours that the stylesheet puts together, with 4.5:1 for text and 3:1 for borders and the focus ring. Every pair passes, and a test fails if a colour token is not in any pair, so a new colour cannot skip the check. The lowest text pair is muted text on the grey panel. Dimmed facet values use the muted colour, never opacity, so they keep 4.5:1 and are still readable. A test fails if `opacity` is used.
    - No colour is written outside `:root`, no `url()`, no `@import`, no `@font-face`, no absolute address. Each is a test.
    - Focus: every focusable element gets a 3 px ring in the accent colour, 2 px away. The header link uses a white ring, because the accent ring would vanish on the accent header. `<main>` has no ring, because the skip link moves focus to it and a ring around the whole page does not help. This is the only `outline: none` and a test pins it.
    - Layout: one column up to 899 px, with the filters in a collapsible `<details>` above the results. From 900 px the filters sit in an 18 rem column on the left and the results fill the rest (the list view already opens and closes the `<details>` at that width). The page is at most 72 rem wide.
    - Cards: below 600 px each results row and each Data page dictionary row is a card. A cell shows its `data-label` above its value, except the first cell, which is the title and has none. The sort buttons stay on the page as a row of bordered buttons after the words "Sort by" (the words are CSS text, not in the HTML). The dictionary header row is hidden by the usual clip rule, because every cell carries its label. From 600 px the table is a table again.
    - Facets: a list of at most 16 rem high that scrolls, each option a flex row with the count on the right. A value with no rows is dimmed and can still be chosen.
    - Record: label and value side by side from 600 px, stacked below. The record page keeps the "Citation" section on a grey panel.
    - Not built: print styles, a dark theme, and a style for the `hover` colour of buttons (hover only thickens the underline on links).
    - Tests (`css.test.mjs`): the contrast helper against known values; the 15 pairs; no token outside a pair; muted is dimmer than text; no colour outside `:root`; every `var()` defined and every token used; no outside resources; the font stack and that the body uses it; the focus rule, the single `outline: none`, the header ring and the skip link; the 900 px grid and the 599 px card rules, including `content: attr(data-label)` and the sort buttons staying visible; `min-width: 0` on the parts that must shrink; every class the views write has a rule or a stated reason; the classes that the 2.7, 2.8 and 2.9 notes asked for; the shell classes; and the wrap rule that the three earlier tests read.
    - Mutation checks: 28 deliberate bugs (six colours made too light, a colour literal, a named colour, `@import`, `url()`, a web font, the focus rule removed, `outline: none` on buttons, the header ring in the wrong colour, a 1 px ring, the card breakpoint broken, the card labels removed, the 900 px grid removed, opacity used for dimming, a fieldset that cannot shrink, an unused token and an unused colour, an undefined `var()`, a renamed class rule, a changed font stack, a body that ignores the stack, the wrap rule losing `.data-view`, and the sort header hidden in cards). One survived at first (renaming one of two rules for the pager link), which was an equivalent change because `.pager-link.is-disabled` still named the class. Renaming every use is caught. All were reverted.
    - Real-browser check, run once and not committed (2.12 and 5.4 own the Playwright suite): the fixture and both real CSVs, built with temporary configs in a temp folder, in Chrome through `serve.mjs` under `/archivekit/`. All 44 checks passed. No sideways scroll at 320, 360, 599, 600, 900 and 1280 px on 12 pages (list, search, empty result, record, Data page, for all three archives, including Ming row 1872 with its 665-character pinyin and the fixture's 600-character note). **axe found no violations, with all rules including colour contrast**, on the same 12 pages at 360 px and at 1280 px, and on the Ming list with a search, highlights and dimmed facet values. At 599 px a cell is a block with its label; at 600 px it is a table cell again; the sort buttons are still there. At 900 px the filters are open and left of the results; at 600 px they start closed. The first 8 tab stops each show a ring of at least 2 px and the header link's ring is white. The computed font family is the CJK stack and no web font is loaded. No console error, no response above 399. I also looked at screenshots of the Ming list at 1280 and 360 px and of the Data page at 360 px. After the first look I added the "Sort by" words and the button borders, because at 360 px the sort buttons read as plain text.
    - `npm test`: 649 tests, 648 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
    - For 2.12 and 5.4: the browser checks above can be reused. 5.4 should run axe on the list, record and Data pages of both real apps once their configs exist (tasks 3.2 and 4.2), because the check here used temporary configs.
    - For 4.x and 3.x: an app's `theme.css` may set only custom properties (design 6.6). Pick colours that pass the pairs in `css.test.mjs`. The same test does not read `theme.css`, so 5.4's axe run is the check for a theme.
  - _Requirements: 9.1 to 9.4_

- [x] 2.11 **[CUT-1] CUT on 2026-12-04, not built.** `export.mjs`
  - CSV text from the filtered ids in current order, original headers and all columns, RFC 4180 quoting, CRLF, UTF-8 BOM. Download button on the list view.
  - Tests (`export.test.mjs`): quoting, BOM, CRLF, round trip through the independent reader.
  - If cut: remove Requirement 7 from the demo script and README, and record the cut in `requirements.md` section 4.
  - **Cut (owner decision, 2026-12-04).** The feature freeze (4 Dec, 10:00 Beijing) has passed, time is short, and export is not on the critical path to two live apps. This is the first item in the cut order, as planned. The box is ticked because the cut is recorded, not because anything was built.
  - What this changes:
    - No `shared/runtime/export.mjs`, no `shared/test/export.test.mjs`, no download button on the list view. Nothing in the repository refers to them except the notes in the specs.
    - `requirements.md`: Requirement 7 is marked cut, and section 4 has decision 9. `design.md`: the module table, section 6.7 and the test table say "cut".
    - The README (5.6) must not describe export, and lists "no CSV export of the filtered results" under known limits. The demo script (6.1) never included it.
    - The "Download the original CSV" link in the footer and on the Data page is Requirement 2.6, not Requirement 7, and stays.
    - Code that was written with export in mind stays as it is. `effectiveSort` in `sort.mjs` and the independent RFC 4180 reader in `shared/test/helpers/rfc4180.mjs` are used by other code and tests.
  - _Requirements: 7.1, 7.2 (both cut)_

- [x] 2.12 Playwright setup and runtime smoke test on the fixture archive
  - `playwright.config.mjs` (Chromium only, `webServer` runs `npm run serve`). Install Chromium.
  - `tests/e2e/runtime.spec.mjs` on the fixture archive: search, filter, sort, page, open a record, back, shared URL restores the view, a 600-character value does not widen the page.
  - If Chromium cannot be installed on this machine, run e2e in CI only and record that in the README.
  - Done. `npm run test:e2e` runs 14 tests in about 8 seconds. All pass.
  - Deviations and built behaviour where the spec was silent (pending owner approval):
    - Files: `playwright.config.mjs`, `tests/e2e/serve-fixture.mjs`, `tests/e2e/runtime.spec.mjs`, and `package.json` (`test:e2e` is now `playwright test`). `npm test` does not run the specs, because they are named `.spec.mjs` and the unit glob is `*.test.mjs`. `test-results/` was already in `.gitignore`.
    - **Server is not `npm run serve`.** The fixture lives in `shared/test/fixtures/`, not `apps/`, and `dist/` holds no app until the two real configs exist (tasks 3.2 and 4.2). So `webServer` runs `node tests/e2e/serve-fixture.mjs`. It copies the template runtime and the fixture into `test-results/e2e-site/`, builds them with the real CLI (`build --all --root`), and serves the result under `/archivekit/` on port 4173, the way Pages does. It uses `createStaticServer` from `shared/build/serve.mjs`. The fixture itself is not changed. Only the scratch copy of its config gets `ui.pageSize: 10`, so 30 rows make three pages. `reuseExistingServer` is off, so a run never tests an old build, and a second run while one is open fails with "already used".
    - **Browser.** Playwright 1.65.2 wants Chromium build 1255. This machine has 1254, and `npx playwright install chromium` needs the network, which is down (the proxy at `127.0.0.1:7890` refuses connections). So the config checks whether the expected Chromium exists and, if not, uses the installed Google Chrome (`channel: 'chrome'`). It is the same engine. In CI the install step provides Chromium (task 5.3 adds it) and the fallback is not used. I did not run `playwright install` here.
    - **Expectations come from the data, not the page.** The spec reads the fixture through the independent RFC 4180 reader (`third-archive.mjs`) and works out the counts, the sort order (missing values last in both directions, ties in CSV order), the pages and the data row numbers itself.
    - Every test also fails on a console error, a page error, a failed request, a status of 400 or more, or a request to anything but the site's own origin.
    - The 14 tests: the page loads (title, citation, footer links, 10 rows, "Page 1 of 3", nothing focused); typing narrows the results, adds no history entry per letter, and highlights the match; all words must match and a quoted phrase is exact (`shu han` finds two, `"shu han"` none, `"han shu"` two); a facet value, a range and Clear (with focus back in the search box); a value with no rows is dimmed and still enabled; sort ascending, descending and back, missing values last, only one `aria-sort`, focus on the same button; paging (Next, Last, disabled end, focus on the results heading); a record from page 2 with every column, the heading in focus, Shift+Tab to the back link, Enter back to page 2 with the row focused, and browser Back; a missing value, a gloss, record 31 and `abc` not found; a shared address restores search, sort and page in a new tab; a 600-character value at 360 px and 1280 px on the record, list and Data pages; the Data page from the footer, with focus, and the downloaded CSV equal to the original bytes; the skip link; and the Content-Security-Policy blocking an injected inline script.
    - **One expectation I got wrong first, and the code was right.** A page past the last one (`p=99`) gives page 1, not the last page. That is the behaviour approved in 2.5 and documented in `fitPage`. The test now says so. A second failure was a race in the test (it read the table before the pager click had redrawn it), fixed by waiting for the pager text.
    - Mutation checks: fifteen deliberate bugs in the runtime (missing values sorted first, matches not highlighted, the back link dropping its state, typing adding a history entry, the row not focused after Back, the record showing the wrong row, the gloss left out, the skip link changing the address, the Data page linking the wrong file, long text allowed to widen the page, the Content-Security-Policy removed, the Next link dead, a range minimum ignored, the facet filter dropped from the address, a missing value shown as 0). All were caught and reverted. One survived at first (typing adding a history entry), because Playwright types faster than the 50 ms wait and merged the letters. The test now types with a 120 ms delay.
    - Two of my own preview servers (from the earlier Data page and stylesheet checks) were still running and held port 4173. I found them by command line, stopped them, and checked that no server is left after a normal run.
    - `npm test`: 649 tests, 648 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `build` pass. Both `data.csv` git blob hashes still match the pinned values.
    - Not done here: the CI step (`npx playwright install chromium` and `npm run test:e2e`) is task 5.3. The README note about running e2e is task 5.6: on a machine without the right Chromium, it falls back to Chrome.
  - _Requirements: 3.1, 4.3, 5.x, 6.2, 9.3_

**Checkpoint 2:** unit tests and runtime smoke test pass on the fixture archive. You review the fixture build in a browser.

---

## Phase 3: Broadcast 1965 app (target: 3 Dec 18:00)

- [x] 3.1 **[OWNER]** Write and approve the app spec `.kiro/specs/broadcast-1965/`
  - Create `requirements.md`, `design.md`, `tasks.md`, short. The first lines name `.kiro/specs/archivekit/` as the template spec. Requirements cite Core requirement numbers and add only Requirement 11's acceptance criteria and its test list. No shared code is forked.
  - Wait for your approval before 3.2.
  - **Done 2026-12-04, approved by the owner.** Files: `.kiro/specs/broadcast-1965/requirements.md`, `design.md`, `tasks.md` (commit `9e6c8a8`). Approved with it: table columns Station, City, Power (W), Frequency (kHz); the four quality notes word for word; no glosses, no default sort, no `theme.css`, page size 50, no `expectAscii`; title, description and search placeholder; and a second Playwright server for the real apps in task 3.4. The drafted config was built from the real CSV in a temporary folder outside the repository to check it (569 rows, hash matched, `validate` and `build` passed), and the Data page and record 516 were rendered from that build. Nothing under `apps/` or `shared/` was changed. One correction to this list: `npm run build -- --app broadcast-1965` (task 3.2, "Done when") fails because the `build` script already passes `--all`. Use `node shared/build/cli.mjs build --app broadcast-1965`.
  - _Requirements: 16.1, 11.x_

- [x] 3.2 App config
  - `apps/broadcast-1965/archive.config.json`: the 6 columns, English labels with units (`Power (W)`, `Wavelength (m)`, `Frequency (kHz)`), searchable `city`, `station`, `ownership`, facets for city and ownership, ranges for power, frequency and wavelength, `expectRows: 569`, `sha256` pinned, citation string verbatim.
  - If any needed behaviour is missing, change `shared/` (never the app folder), add a Core test, add a task to the Core list, and run `npm run verify:apps`.
  - **Carried from 2.9 (owner-approved):** the Data page lists an untitled row with the values of its `subtitle` columns, so data row 516 reads `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)` (requirement 11.5). Give the `city` and `freq_khz` columns the `subtitle` role. Add a `qualityNotes` entry about `power_w` that says power is not listed for many records, so the Data page shows it beside the missing count (requirement 11.4). The owner approves the wording. The note is explanation only. The number (273 of 569, 48%) comes from the build report and is not typed into the config.
  - Done when: `npm run build -- --app broadcast-1965` succeeds and the folder holds only the allowed files.
  - **Done 2026-12-04.** The one file added is `apps/broadcast-1965/archive.config.json`, written exactly as the approved block in `.kiro/specs/broadcast-1965/design.md` section 2. The folder holds only `data.csv` and that file. `shared/` and `tests/` are unchanged, so no Core change, no new Core task and no `verify:apps` run was needed.
  - The "Done when" command (`npm run build -- --app broadcast-1965`) fails by design, because the `build` script already passes `--all`. Owner-approved replacement: `node shared/build/cli.mjs build --app broadcast-1965`. The script was not changed.
  - Checks:
    - Config equals the approved design block, compared as parsed JSON. `source.citation` equals the Broadcast string in `.kiro/steering/citations.md` character for character (em dash included).
    - `npm run validate -- --app broadcast-1965`: ok, 569 rows, SHA-256 `e03ce14a…` matches. Both `data.csv` blob hashes still match the pinned values (`8bed174f…`, `613eac02…`) and the SHA-256 is unchanged.
    - `node shared/build/cli.mjs build --app broadcast-1965` and `npm run build` both pass, and their `meta.json` files are byte-identical. `dist/apps/broadcast-1965/data/broadcast-1965.csv` equals `data.csv`. `npm run build` still notes that `ming-print-index` is skipped (no config yet).
    - `npm test`: 649 tests, 648 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` passes (29 files, 9 config fields).
    - Real-browser check on the built app, run once and not committed (task 3.4 owns the permanent tests): Chrome through `serve.mjs`, 39 checks, all passed. Title, 569 records on 12 pages, table columns Station / City / Power (W) / Frequency (kHz), five filters, find box on the 119-value city facet, `GOVT` 513 and `(not listed)` 11 in the ownership facet. A search for `peking` finds 317 (counted from an independent reading of the CSV) and a power value finds nothing. `LHASA, TIBET` selects 4 rows from the address. Ownership `(not listed)` selects 11, power "not listed only" selects 273 and those rows show `not listed`, and 500 to 1600 kHz finds 225. Record 516 and record 182 show the stored values, record 516 has the heading `Record 516` and its tab title. The citation is exact on the footer, the record page and the Data page. The Data page shows `273 of 569 (48%)`, `11 of 569 (2%)`, `1 of 569 (<1%)`, `Data rows 182 and 183: identical (Station: RADIO PEKING/CHUNGYANG J.K.T.)`, `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)`, the four notes and no Non-ASCII section. The CSV download equals the original bytes. **axe found no violations** on the list, a record and the Data page at 360 px and at 1280 px, none of them scrolls sideways, and there was no console error and no response above 399.
  - Not pushed: the proxy at `127.0.0.1:7890` was still down at the last check. Nine commits wait locally.
  - Port note for 3.4: another project on this machine (`d:\Antigravity\iron-horizon\server.mjs`, not mine) listens on port 4173, which `playwright.config.mjs` and `tests/e2e/serve-fixture.mjs` use. While it runs, `npm run test:e2e` fails with "already used". I left that process alone. Moving the e2e servers to a less common port is a one-line change that task 3.4 will make if the owner agrees.
  - _Requirements: 11.1 to 11.3, 11.6, 1.x, 2.7, 2.8_

- [x] 3.3 Integrity expectations and test for Broadcast
  - `tests/integrity/broadcast-1965.expected.json` and `integrity.test.mjs` per design 8.2: pinned SHA-256, 569 rows, 273 empty `power_w`, rows 182 and 183 identical, row 516 has an empty `station` (TIENTSIN, 920 kHz), exactly 4 `city` cells with a comma, independent-reader cell comparison, served CSV byte-identical.
  - Create the hook `integrity-on-data-change` with the Kiro hook tool (`PostFileSave`, runs `npm run test:integrity` when a CSV, config or expectation file is saved). The blocking check is the integrity test inside `npm test`, which `tests-gate-on-stop` runs.
  - Done when: changing one byte in a copy of `data.csv` makes the test fail (checked on a temporary copy, never on the real file).
  - **Done 2026-12-04.** The real `apps/broadcast-1965/data.csv` was only read. Every damaged file below was a copy in the operating system's temp folder, deleted afterwards.
  - Files (all new except `package.json`): `tests/integrity/broadcast-1965.expected.json` (exactly the shape approved in the app design, section 4), `tests/integrity/check.mjs` (the check, a plain function that returns every problem it finds), `tests/integrity/integrity.test.mjs` (runs it on the real app), `tests/integrity/selfcheck.test.mjs` (runs it on damaged copies), `.kiro/hooks/integrity-on-data-change.json`, and `package.json` (`test:integrity` is now `node --test "tests/integrity/*.test.mjs"`). `shared/` is unchanged.
  - What the check does, in order: (1) the SHA-256 and the git blob hash of the file bytes against the pinned values and against the config; (2) an independent reading with `shared/test/helpers/rfc4180.mjs` (not `csv-parse`): row count, headers, shape of each row; (3) the real build (`prepareApp` and `emitApp`) into a temp folder, then `records.json`, `meta.json` and the served CSV are read back from disk: every cell of `records.json` against the independent reading (3,414 cells, each must be a string), the served CSV byte for byte, and the report against the expectations; (4) the quirks counted again from the independent reading: missing counts for all six columns, the exact duplicate rows, the row with no station and its city and frequency, the four `city` cells with a comma, and the four ownership values.
  - `integrity.test.mjs`: 10 tests, grouped by what failed (identity, row count and headers, cells, served CSV, report, quirks, nothing at all). One more test keeps a second copy of the figures the owner confirmed (hashes, 569 rows, 273 empty power, rows 182 and 183, row 516, four commas), so the expectation file cannot be edited alone to match a changed CSV. One reads the requirement facts straight from the independent reading, including that `326.10` keeps its trailing zero.
  - `selfcheck.test.mjs`: 27 tests, all of which feed the same check a damaged copy. The control copy passes with no problem. Caught, each for the right reason: one byte changed (with and without re-pinning the config), a trailing space, LF line endings, a byte order mark, a cut-off end, two rows swapped, a row dropped, the duplicate removed, the duplicate made different, the missing station filled in, a missing power filled in, one comma removed, `326.10` written `326.1`, an ownership value changed, a config pinning another hash or row count, a wrong expectation, and an expectation for another app. A test hook in the check (`afterEmit`, used only here) tampers with the build output on disk: a changed, trimmed, padded or number-typed cell, a dropped or re-ordered row, a changed header, a served CSV with one extra line break, and a report that disagrees with the data. A last test checks that the real file was not touched.
  - Mutation checks on the check itself: nineteen deliberate bugs (the SHA-256, the git blob, the config pin, the row count, the headers, the cells, the read-back from disk, the served CSV, the report, the report counts, the report duplicates, the independent missing count, the duplicates, the empty station, the comma count, the expectation id, a swallowed build failure, a skipped build, the ownership count). Four survived at first (the config pin, the headers, the report's own row count and hash, the ownership count), so a case was added for each. All nineteen are caught now, and the file was restored.
  - Hook: `integrity-on-data-change`, `PostFileSave`, matcher `(data\.csv|archive\.config\.json|\.expected\.json)$`, runs `npm run test:integrity`, timeout 60 s. Created with the Kiro hook tool. It is feedback only, as the design says (no exit-code effect for this trigger), and it loads at the next session start, so I could not watch it fire. The blocking check is the same tests inside `npm test`, which `tests-gate-on-stop` runs (checked: `node shared/build/gate.mjs` reports all steps passed).
  - Checks: `npm run test:integrity`: 37 tests, all pass, about 1 s. `npm test`: 686 tests, 685 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `validate` pass. Both `data.csv` git blob hashes still match the pinned values.
  - For Ming (task 4.3): `check.mjs` is shared. It reads `missing`, `duplicates`, `emptyStationRows`, `commaInCity` and `ownershipValues` only when the expectation file has them. Ming adds its own keys (5 duplicate pairs, 45 non-ASCII pinyin rows, the 665-character value, 40 cells with a bare LF) and the matching checks, and `integrity.test.mjs` gets a `CONFIRMED` entry for it.
  - _Requirements: 14.2, 11.4, 11.5, 16.3_

- [x] 3.4 Browser tests for Broadcast
  - `tests/e2e/broadcast-1965.spec.mjs`: search `peking`, filter by ownership, frequency range, "not listed" for power, record view shows the citation verbatim, Data page shows 273 of 569, the duplicate rows 182 and 183 and the empty-station row 516, footer citation.
  - axe check on list, record and Data views (no serious or critical).
  - **Done 2026-12-04.** `npm run test:e2e` now runs 47 tests in about 20 seconds, all passing: 14 on the fixture (task 2.12) and 33 on Broadcast 1965. No file under `apps/` or `shared/` changed.
  - Files: `tests/e2e/broadcast-1965.spec.mjs` (new, 33 tests), `tests/e2e/helpers.mjs` (new: the shared `test` that fails on console errors, page errors, failed requests, a status of 400 or more and requests outside the site's own origin, and three small helpers), `tests/e2e/ports.mjs` (new), and edits to `playwright.config.mjs`, `tests/e2e/serve-fixture.mjs` and `tests/e2e/runtime.spec.mjs` (it now imports the shared helpers; its 14 tests are otherwise unchanged and pass).
  - **Ports and servers (owner-approved).** Both servers moved off 4173, which another program on this machine uses: the fixture server is on 47311 and the app server on 47312. `playwright.config.mjs` has two projects, `fixture` (runs `runtime.spec.mjs`) and `apps` (runs `broadcast-1965.spec.mjs`; the Ming spec of task 4.4 is added to its `testMatch`), and two web servers: the fixture builder, and `npm run build && npm run serve -- --port 47312`, which serves the real `dist/` under `/archivekit/`. `npx playwright test --project=apps` runs only the apps.
  - The 33 tests, with every expected number worked out from an independent reading of `data.csv`: the list (title, 569 records on 12 pages, the four table columns, five filters, the placeholder, the find box on the 119-value city facet only); a record's six labels and values; search `peking` (317 rows, any case, marks keep the stored case); ownership is searched (`agency`, 42 rows found only there); a word only in a number column finds nothing (`85.71`, `20000`, `920`) and a quoted phrase is exact; ownership `GOVT` 513, `(not listed)` 11, values combine with OR, and with search; `LHASA, TIBET` selects its 4 rows, with `%2C` in the address, and a new tab restores it; frequency range 500 to 1600 (225 rows) with both ends included; a wavelength range with decimals; power range, and "Not listed only" (273 rows, boxes disabled); Clear; `not listed` for power in the table and on the record; sort by frequency both ways and power with the empty values last both ways (page 12); sort by city as plain character order; all 569 record numbers once across 12 pages; rows 182 and 183 identical; row 516 (`not listed (row 516)`, `Record 516`, the stored values, Back restores page 11 and the row's focus); the citation exact in the footer, record and Data page (including the em dash and "public domain"); the footer links; the Data page (`273 of 569 (48%)`, `11 of 569 (2%)`, `1 of 569 (<1%)`, `119` and `4` different values, headers beside labels, duplicates, row 516, no Non-ASCII section, the four notes in the approved wording); the original CSV downloads as the original bytes; a shared address restores search, a filter, a sort and a page in a new tab; axe on the list, record 516 and the Data page at 360 and 1280 px (all rules, none found); no sideways scroll at 320 and 360 px on six addresses; the 360 px card layout; and the 69-character station name on data row 76.
  - Mutation checks: 29 deliberate bugs, 20 in the app's config and 9 in the runtime (the citation without "public domain", the citation with a hyphen, ownership not searched, power searched, station not searched, frequency or ownership moved in or out of the table, no wavelength range, no ownership facet, a changed city label, a power label without its unit, a changed title, a removed or reworded note, page size 25, a default sort, station or frequency not sortable, a changed placeholder, a gloss added, missing values sorted first, a range minimum ignored, "not listed" reworded, a broken card breakpoint, a rounded-down share, the untitled rows left out, the record without its citation, long text allowed to widen the page, a facet click not reaching the address). 27 were caught on the first run. Two survived: "ownership is not searched" (no test searched for a word found only in ownership) and "power is searched". The second was a flaw in my test: it searched `85.71` and then `20000` in the same box, and Playwright read the old "No records match" before the page updated, so a wrong match could hide for 50 ms. The test now empties the box between searches and checks `920` as well, and a new test searches `agency`. Both are caught now, with the other 32 tests passing, and the unchanged control passes 33 of 33. Config and runtime were restored after each run, and `git status` shows no change under `apps/` or `shared/`.
  - Things the tests found about my own work: the Data page lists notes in column order (City, Station, Ownership, Power), not the config order, so the test's list was wrong at first; and two overlapping runs of the suite left servers on the new ports (a run killed by the tool's time limit does not always take its servers with it). I identified them by command line, stopped them, and checked both ports were free before the final run.
  - `npm test`: 686 tests, 685 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `validate` pass. Both `data.csv` git blob hashes still match the pinned values.
  - Not done here: the CI step that installs Chromium and runs `npm run test:e2e` is task 5.3. The README note about the Chrome fallback and the two ports is task 5.6.
  - _Requirements: 11.x, 10.x, 9.5_

- [ ] 3.5 Add to CI and push
  - `build --all` now includes the app. Commit and push. Check the live URL `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/`.
  - _Requirements: 8.2, 8.3_

**Checkpoint 3:** Broadcast 1965 is live, tests pass, you review it.

---

## Phase 4: Ming Print Index app (target: 3 Dec 23:00)

- [x] 4.1 **[OWNER]** Write and approve the app spec `.kiro/specs/ming-print-index/`
  - Same rules as 3.1. App-specific criteria come from Requirement 12: the 11 labels, the two glosses, the 4,441-value Printer facet, the row 1872 report, the simplified-character help text.
  - Wait for your approval before 4.2.
  - **Done 2026-12-04, approved by the owner** (commit `3edd6f5`). Approved with it: table columns Title, Title in Pinyin, County, Printer and Notes (Notes as a column is the accepted workaround for "flag records that have a note", and no new marker field is to be built); `ui.helpText` and its wording; the six quality notes; the `''` County value as a known quirk (720 cells, to be added to the steering quirk list and the integrity test); the defaults (page size 50, `lang: zh-Hant` on seven columns, no range filters, no `theme.css`, Notes not searched, simplified headers tagged `zh-Hant` as a known limit); and the title, description and placeholder. The drafted config was built from the real CSV in a temporary folder outside the repository to check it (10,021 rows, hash matched, `validate` and `build` passed), and the Data page, the list and five records were rendered from that build. Nothing under `apps/` or `shared/` was changed, and no test was added or changed.
  - Findings the owner should see: (1) **the template has no field for an app's help text**, and the Core says the Ming help text states the simplified-character limit, so one small change to `shared/` is proposed as task 4.1a; (2) **720 County cells hold two apostrophes (`''`)**, a data quirk that is not in the owner's list, shown as stored, with a proposal to record it; (3) the template has no marker for "records that have a note" (12.5), so the draft puts Notes in the table; (4) the default sort by pinyin reorders all but 221 of the 10,021 rows relative to the file.
  - _Requirements: 16.1, 12.x_

- [x] 4.1a `ui.helpText`: an app's own help text under the search hint **(approved by the owner with 4.1)**
  - Generic change in `shared/`: an optional `ui.helpText` (1 to 600 characters) in the config, validated, in the schema, and shown as a second hint paragraph in the list view, with the search box described by both. No app-specific string. With no `helpText` nothing changes.
  - Core tests for the config and the list view (see `.kiro/specs/ming-print-index/design.md` section 6 and task M0), mutation-checked. Re-verify the Broadcast app by hand (tests and a before-and-after comparison of its build), because `npm run verify:apps` does not exist until 4.6.
  - Must be done before 4.2, because the Ming config uses it.
  - **Done 2026-12-04.** The one shared change. `apps/` and the two `data.csv` files are untouched.
  - Files: `shared/build/config.mjs` (`helpText` is an allowed `ui` field; it must be a non-empty string of at most `HELP_TEXT_MAX` = 600 characters, counted as characters and not UTF-16 units; the problem is reported at `ui.helpText` in the same pass as the other problems; `ui` fields are written in the order `searchPlaceholder`, `helpText`, `pageSize`), `shared/schema/archive.config.schema.json` (the same limits), `shared/runtime/views/list.mjs` (a second `p.hint` with id `search-help-app` after the Core hint, inserted as text; the search box's `aria-describedby` names both; a missing, empty or non-text value in `meta.json` is ignored). `lint:lang` already walks every `ui.*` field, so the help text cannot hold Chinese characters, and no lint change was needed.
  - Core tests added: `config.test.mjs` (accepted: a sentence, exactly 600 characters, 600 astral characters, markup and a line break, one space; rejected: empty, 601 characters, 601 astral characters, a number, `null`, `true`, an array, an object; optional; alone in `ui`; reported with other problems; the schema's type, `minLength` and `maxLength` equal the validator's), `list.test.mjs` (7 tests: the paragraph and its place in the search region, the `aria-describedby`, text only with markup shown as typed, a long text, no paragraph and an unchanged `aria-describedby` without one, a bad value ignored, gone on a record page and back on return, the same element after a search), `emit.test.mjs` (3 tests: the order of `ui` fields and the text reaching `meta.json` exactly, a config without it unchanged, a 601-character text stops the build and names `ui.helpText`).
  - **The Broadcast app is unchanged.** Before and after the change I built Broadcast in a temp folder and hashed `meta.json`, `records.json`, the CSV, `index.html` and the rendered HTML (with the tab title and footer) of five pages: the list, a searched, filtered, sorted and paged list, records 516 and 182, and the Data page. All nine hashes are identical. The 33 Broadcast and 14 fixture browser tests pass, unchanged except for the three waits below.
  - Mutation checks: 17 deliberate bugs (the field not allowed, the field order changed, an empty text accepted, a non-string accepted, the limit not enforced, off by one, counting UTF-16 units, a limit of 500, the schema with 500 or no minimum, the box described only by the Core hint, the paragraph not a hint, placed first, shown empty, trimmed, with the Core id, always rendered). All were caught and reverted.
  - Checks: `npm test` 712 tests, 711 pass, 0 fail, 1 todo (`README.md`, task 5.6). `lint:lang` and `validate` pass. `npm run test:e2e` 47 of 47, twice in a row. Both `data.csv` blob hashes match the pinned values.
  - **A bug in the list view that this work turned up (not caused by 4.1a): a facet click can be lost.** A browser test failed once: Playwright's `check()` on the Ownership box right after `fill('peking')` did not change the box. I measured it in Chrome with exact timing, 25 tries for each delay, clicking a facet N ms after typing in the search box: at 0 to 40 ms the facet is kept in 25 of 25 tries; at **46 ms it is lost in 19 of 25, at 48 ms in 24 of 25, at 49 ms in 25 of 25**; at 50 ms and later it is kept in 25 of 25. Cause: a facet click sets `location.hash`, and the browser fires `hashchange` a moment later. If the 50 ms search timer fires in that gap, `commitSearch` builds its address from the route it still holds, which has no facet yet, and writes it with `replaceState`, so the facet is dropped from the address and the box un-checks. A person almost never clicks in a 4 ms window, but a fast typist who clicks a filter right after the last letter can hit it. The code is from task 2.7. I did not change it, because it is outside 4.1a. The three browser tests that type and then click a filter now wait for the results to show first, as a person looks at them, with a comment that points here.
  - _Requirements: Core 3.9, section 3 (out of scope: variant matching), 12.x_

- [ ] 4.1b Fix: a facet, range or sort click made 46 to 49 ms after typing in the search box is lost **(proposed, needs the owner's approval)**
  - See the finding in 4.1a. A small change in `shared/runtime/views/list.mjs`: when the view starts a navigation (`go`), it also records the new state as its own current route, so that a search timer that fires before `hashchange` builds on the newest state and not the old one. Alternatives: cancel a pending search timer when another control starts a navigation, with the search text carried into that navigation.
  - Core test: with a fake timer, type, click a facet before the timer fires, let the timer fire before `hashchange`, and expect the facet to stay in the address and the search text to be kept. Then remove the waits in the three browser tests (or keep one test that clicks at once). Mutation-check it. Re-verify both apps.
  - _Requirements: Core 3.1, 4.3, 6.2_

- [ ] 4.2 App config
  - `apps/ming-print-index/archive.config.json`: 11 columns with the exact labels from requirement 12.1, `header` values in Chinese, `lang: zh-Hant` on Chinese text columns, `expectAscii` on `书名拼音`, searchable title, pinyin, county, printer, facets for Pinyin Initial, Source Section, Source, County, Printer, glosses for the two Source values, `qualityNotes` containing the "error in the source index, not in the CSV" statement for the pinyin column, `expectRows: 10021`, `sha256` pinned, citation string verbatim, default sort by Title in Pinyin.
  - **Carried from 2.9 (owner-approved):** `expectAscii: true` on `书名拼音` makes the Data page report the 45 rows with non-ASCII characters in it. The `qualityNotes` entry for `title_pinyin` must say that the 665-character value on data row 1872 is an error in the source index and not in the CSV file (requirement 12.8). The Data page shows it in the same row as the 665. The title (`高季迪賦姑蘇雜咏一卷`) comes from the build report and is not typed into the config. The original header of the pinyin column is Chinese, and the config has no header language, so that header carries no `lang`. That is accepted.
  - Changes the app needs that the template lacks (for example `ui.helpText` for the traditional-character note) go into `shared/` with a Core test. The Broadcast app is then re-verified (task 4.6).
  - **Carried from 2.3 (owner-approved):** the Ming help text covers quoted-phrase search (requirement 3.9). It says that `"pi tan"` is an exact substring with its inner spaces as typed, and that it can match inside `pi tang`. The general sentence is in the list view (2.7). The Ming text gives the pinyin example.
  - _Requirements: 12.1 to 12.6, 12.9_

- [ ] 4.3 Integrity expectations and test for Ming
  - `tests/integrity/ming-print-index.expected.json`: pinned SHA-256, 10,021 rows, the 5 adjacent duplicate pairs, 45 non-ASCII pinyin rows, row 1872 has title `高季迪賦姑蘇雜咏一卷` and a pinyin of exactly 665 characters (SHA-256 of that value pinned), independent-reader comparison of all 110,231 cells, exactly 40 `刻书者` cells with a bare LF kept as bare LF, served CSV byte-identical.
  - _Requirements: 14.2, 12.8_

- [ ] 4.4 Browser tests for Ming
  - `tests/e2e/ming-print-index.spec.mjs`: Chinese search, pinyin search, Printer facet cap with find box, "not listed" for County and Printer, glosses next to the two Source values, labels match the approved table, record 1872 shows the full 665-character value and does not widen the page at 360 px, Data page reports 5 duplicate pairs, 45 non-ASCII rows and the 665-character value with the source-error note, footer and record citation verbatim.
  - axe check on list, record and Data views.
  - _Requirements: 12.x, 10.x, 9.x, 4.8_

- [ ] 4.5 Add to CI and push
  - Check the live URL `https://yuhui2022.github.io/archivekit/apps/ming-print-index/`.
  - _Requirements: 8.2, 8.3_

- [ ] 4.6 Cross-app re-verification
  - Create `npm run verify:apps`: build both apps, run unit, integrity and e2e tests against both.
  - Run it after every `shared/` change made in Phase 4, and once more at the end of the phase. A task that changes `shared/` is not ticked until it passes.
  - Done when: it passes, and `git diff` shows no change under `apps/broadcast-1965/` caused by the Ming work (the Broadcast folder is untouched by Phase 4).
  - _Requirements: 13.1, 13.2_

- [ ] 4.7 Make a missing config and a missing landing page into failures
  - Context: task 1.4 skips an app folder that has no `archive.config.json` (with a `note:` on stderr) and treats a missing root `index.html` as a warning. That was only so the build could run before the apps had configs. It must not stay.
  - Do this only after tasks 3.2, 4.2 and 1.8 have landed, so both apps have configs and the landing page is deployed. In `emit.mjs` and `cli.mjs`:
    - an app folder without `archive.config.json` fails the build and `validate`, with a message naming the folder;
    - a missing root `index.html` fails `build`, with a message naming the file.
  - Tests (`emit.test.mjs`): update the existing skip and warning tests to expect failure (exit 1, nothing written). Add a test that `npm run build` and `npm run validate` on the real repository exit 0 with both apps built.
  - Run `npm run verify:apps`. Update the README and `docs/make-your-own.md` if they mention the skip.
  - Done when: an app folder without a config makes `npm run build` fail, and the real build still passes.
  - _Requirements: 1.1, 2.5 to 2.8, 8.4_

**Checkpoint 4:** both apps live. You review both. Start the video script.

---

## Phase 5: Proof, quality gates, README (target: 4 Dec 10:00, feature freeze)

- [ ] 5.1 Third-archive proof
  - `third-archive.test.mjs`: copy the fixture archive into a temporary `apps/` folder, run the unmodified Core build, assert it produces a working archive, then delete the copy.
  - Write `docs/make-your-own.md` (and put the same steps in the README) and follow it once from a clean folder, timing it. It must take under 15 minutes.
  - _Requirements: 13.2, 13.4_

- [ ] 5.2 **Performance: search under 1 second, target 200 ms** (end-to-end test, kept, minimum version)
  - `tests/e2e/latency.spec.mjs` per design 8.1: load time and 30 keystroke-to-render samples on the Ming app in Chromium. Fail when the median or the load time is over 1,000 ms. Warn over 200 ms. Write `test-results/latency.json`.
  - Record the median, the worst sample and the machine in the README.
  - If search plus rendering is slower than 1 s, fix the cause (render fewer rows or facet items, or update counts in place) before anything else in this phase.
  - Hard gate: under 1 second. Target only: 200 ms.
  - _Requirements: 3.7 (Performance: search under 1 second, target 200 ms)_

- [ ] 5.3 Static-only and sub-path tests
  - `static-only.spec.mjs`: serve `dist/` with `python -m http.server` and run a search and a filter in both apps (no Node server).
  - `subpath.spec.mjs`: serve under `/archivekit/` and load both apps. `offline.spec.mjs`: load, go offline, search and filter still work.
  - `repo-rules.test.mjs` additions: `dist/` has no `node_modules`, `package.json` or `csv-parse`.
  - Add the Playwright step to the CI `test` job, with the Python static server available.
  - _Requirements: 8.2, 8.5, 8.7, 8.8, 14.3_

- [ ] 5.4 Accessibility and responsive pass
  - axe on every view in both apps at 1280 px and 360 px. Keyboard-only walkthrough with a written checklist. Fix serious and critical findings.
  - _Requirements: 9.1 to 9.5_

- [ ] 5.5 Line counts
  - `npm run loc` prints line counts for each app folder (excluding the CSV) and for `shared/`. A test checks that the README table matches.
  - _Requirements: 13.3_

- [ ] 5.6 README
  - Purpose, Skeleton Crew framing, live links (lowercase URLs), the one build command `npm run build` and a note that a template user needs Node 22 to run it but nobody needs Node to view or host the output, "Make your own archive", line-count table, test and latency results, known limits (simplified characters do not match traditional text, no variant folding).
  - **Carried from 2.11 (cut):** do not describe a CSV export of results anywhere in the README. Under known limits, say that the filtered results cannot be downloaded, and that the original CSV can be (Requirement 2.6).
  - **Licence section** with the three statements separately, using the exact wording in design 10.2. It must not contain "MIT covers everything" or "no licence is claimed for either dataset".
  - Both citation strings verbatim.
  - "How Kiro was used": links to every spec, steering file and hook, and what each did, written from what actually happened in this project. Build it with the `readme-kiro-evidence` hook, then edit by hand.
  - Extend `repo-rules.test.mjs`: three licence statements present, banned sentences absent, citations present, build command and Node note present.
  - _Requirements: 10.5, 13.3 to 13.5, 15.6, 15.7, 16.5_

- [ ] 5.7 Cold-start check
  - In a fresh temporary folder: `git clone https://github.com/yuhui2022/archivekit.git`, `npm ci`, `npm test`, `npm run build`, serve `dist/`, and open both apps. Write down every step that needed knowledge outside the README, then fix the README.
  - _Requirements: 13.4, 14.3_

- [ ] 5.8 Final CI and live check
  - Push. Confirm CI is green and both apps and the landing page work at the three lowercase URLs, including a shared record URL and a filtered URL opened in a new tab.
  - Confirm the repository settings: public, MIT shown by GitHub, `.kiro` visible at the root, two app folders under `apps/`.
  - _Requirements: 8.x, 15.1 to 15.4_

**FEATURE FREEZE (4 Dec 10:00):** after this, only bug fixes and submission work.

---

## Phase 6: Submission (target: submit 4 Dec 22:00, deadline 5 Dec 06:00)

- [ ] 6.1 Demo script and recording **[OWNER]**
  - I write a script that fits 2 minutes 30 seconds: both apps, a search and a filter in each, the Data page quirk reports (Broadcast rows 182/183 and 516, Ming row 1872), the "make a third archive from a CSV" step, a glimpse of `.kiro/` (specs, steering, hooks).
  - You record it. The video must be under 3 minutes.
  - _Requirements: 17.3_

- [ ] 6.2 Upload to YouTube **[OWNER]**
  - Set visibility to Public. Check it plays while logged out. Keep the URL.
  - _Requirements: 17.2_

- [ ] 6.3 Write-up and description
  - Text description for Devpost (what, who for, how it works). The Kiro write-up is derived from the README "How Kiro was used" section so the two stay consistent. English only. Licence wording is the three-way split.
  - _Requirements: 17.2, 17.4_

- [ ] 6.4 Pre-submission checklist
  - Verify each Devpost requirement against the live repository: public GitHub repo (not GitLab or Bitbucket), MIT licence, `/.kiro` at the root and not in `.gitignore`, two separate app folders, working GitHub Pages URLs, text description, public YouTube video under 3 minutes, Kiro write-up.
  - Open the repository in a private browser window and check each item.
  - _Requirements: 15.x, 16.x, 17.2_

- [ ] 6.5 Submit **[OWNER]**
  - Submit on Devpost for the Skeleton Crew category by 4 Dec 22:00 Beijing. The deadline is 5 Dec 06:00 Beijing (4 Dec 14:00 PT). The blog post is not part of this plan.
  - _Requirements: 17.1_

---

## Traceability

| Requirement | Tasks |
|---|---|
| 1 Config | 1.2, 1.4, 3.2, 4.2 |
| 2 Ingestion | 1.1, 1.3, 1.4, 3.3, 4.3 |
| 3 Search | 2.1, 2.2, 2.3 (3.9), 2.7, 5.2 (3.7, Performance: search under 1 second, target 200 ms) |
| 4 Filters | 2.2, 2.7 |
| 5 List and record | 2.4, 2.7, 2.8 |
| 6 URL state | 2.5, 2.12 |
| 7 Export | 2.11 (CUT-1, cut on 2026-12-04, not built) |
| 8 Deployment | 1.4, 1.6, 1.7, 1.8, 5.3 |
| 9 Accessibility | 2.6, 2.10, 5.4 |
| 10 Data page and licence | 2.9, 5.6 |
| 11 Broadcast | 3.1 to 3.5 |
| 12 Ming | 4.1 to 4.5 |
| 13 Reuse proof | 1.6, 4.6, 5.1, 5.5, 5.6 |
| 14 Quality gates | 0.2, 1.6, 3.3, 4.3, 5.3, 5.7 |
| 15 Repository | 0.1 to 0.4, 0.7, 1.6, 5.6, 5.8 |
| 16 Kiro usage | 0.5, 0.6, 1.5, 3.1, 3.3, 4.1, 5.6 |
| 17 Submission | 5.8, 6.1 to 6.5 |
