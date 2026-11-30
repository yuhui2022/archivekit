# Structure steering — ArchiveKit

## Layout (do not change without updating design.md)

```text
shared/          # template engine + styles; the only shared code
apps/<name>/     # one folder per app: index.html, config.json, data.csv
docs/            # kiro-usage.md and other notes
.kiro/           # specs, steering, hooks — NEVER in .gitignore
```

## Rules

- All logic lives in `shared/archivekit.js`. App folders contain no JS
  except the one-line `ArchiveKit.init(...)` call in their `index.html`.
- All styling lives in `shared/archivekit.css`. No per-app stylesheets.
- App folders contain exactly: `index.html`, `config.json`, `data.csv`.
- Never commit unpublished research data. The only datasets allowed are
  published sources listed in the README.
- Never add `node_modules`, build output, or editor files to the repo.
