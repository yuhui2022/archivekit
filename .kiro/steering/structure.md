---
inclusion: always
---

# ArchiveKit: repository structure

The repository root is `ArchiveKit/` locally and `yuhui2022/archivekit` on GitHub.

```
.kiro/            specs/  steering/  hooks/        (committed; never in .gitignore)
.github/workflows/pages.yml
apps/
  broadcast-1965/   data.csv  archive.config.json  [theme.css]
  ming-print-index/ data.csv  archive.config.json  [theme.css]
shared/             the template
  build/            Node build scripts (build-time only)
  runtime/          browser code and CSS
  schema/           config schema
  test/             unit tests and fixtures
tests/              integrity, repo-rules and e2e tests
index.html          landing page
README.md  LICENSE  package.json  .gitattributes  .gitignore
dist/               build output (ignored, never committed)
```

## Rules

1. An app folder contains only `data.csv`, `archive.config.json` and optionally `theme.css`. No JavaScript, no HTML, no copy of shared code.
2. If an app needs something the template lacks, change `shared/`, add a test, and re-verify **both** apps with `npm run verify:apps`. Never fork shared code into an app.
3. `shared/` must contain no app-specific strings (no station names, no Ming titles, no app ids). App-specific expectations live in `tests/integrity/`.
4. Specs live in `.kiro/specs/<name>/`. Core spec: `archivekit`. App specs: `broadcast-1965` and `ming-print-index`. An app spec names the Core spec in its first lines and does not restate it.
5. `.kiro/` must stay in the repository root and out of `.gitignore`.
