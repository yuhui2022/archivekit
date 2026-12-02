---
inclusion: always
---

# ArchiveKit: tech stack and rules

Decided in `.kiro/specs/archivekit/design.md`. Do not change a decision without changing the spec and asking the owner.

## Stack

- **Front end:** plain browser ES modules in `shared/runtime/`. No framework, no bundler, no TypeScript.
- **Build:** one Node 22+ script in `shared/build/`, run with `npm run build`. It is **build-time only**. It parses the CSV to JSON, validates the config, and copies files. Nothing from Node runs in the browser or on the host.
- **Deployed site:** static HTML, CSS, JavaScript, JSON and CSV only. It must work on any static file server, with relative URLs, under a sub-path (`/archivekit/`).
- **Config:** JSON (`archive.config.json`) with a hand-written validator. No YAML.
- **Tests:** `node:test` for logic, integrity and repository rules. Playwright and axe-core for browser checks.

## Dependencies

- Runtime dependencies: **none**. `shared/runtime/` imports no package and no `node:` module.
- `csv-parse` (7.x) is a `devDependency`, imported only by `shared/build/csv.mjs`. It must never appear in `dist/`.
- Do not add a dependency without a spec change and the owner's approval. `npm audit` must show 0 vulnerabilities.

## Code rules

- Insert data into the page only with text nodes (the `h()` helper). **Never use `innerHTML`, `outerHTML` or `insertAdjacentHTML`.**
- No inline `<script>` or `<style>`. The page has a strict Content-Security-Policy.
- No external fonts, CDN scripts, analytics or network calls except to the site's own files.
- Search normalisation is lowercase only, and applies to the search index, never to stored values.
- Sort text by plain code-unit comparison, so results do not depend on the browser's locale.
- Build output must be deterministic: no timestamps, no absolute paths.

## Commands

`npm test` (unit, integrity, repository rules), `npm run build`, `npm run serve`, `npm run test:e2e`, `npm run validate`, `npm run lint:lang`, `npm run verify:apps`, `npm run loc`. Some of these are filled in during Phase 1 and later; a script that prints "not implemented yet" is intentional until its task lands.

## Git

- Remote: `https://github.com/yuhui2022/archivekit.git` (lowercase). Branch `main`. Plain git over HTTPS; `gh` is not installed.
- Commit identity: `Liu Yuhui <2022210271@stu.sufe.edu.cn>`.
- No force-push. No history rewrites. Commit messages in English.
- `.gitattributes` has `*.csv -text`. Never remove it. This machine has `core.autocrlf=true`, which would otherwise change the CSV line endings.
