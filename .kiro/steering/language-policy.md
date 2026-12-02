---
inclusion: always
---

# Language policy

## English everywhere

All UI text, documentation, code comments, test names, error messages, steering, specs and commit messages are written in English.

## Chinese appears only here

1. Data values in `data.csv` and in files built from it. They stay unchanged.
2. Original CSV headers, stored as the `header` field in `archive.config.json`. The UI shows the English `label`, never the Chinese header (the Data page shows both, side by side).
3. Gloss keys in `archive.config.json`. These are the Chinese data values that an English gloss is attached to.
4. The Ming Print Index citation string, which names a Chinese book. It stays exactly as given in `citations.md`.
5. Tests and fixtures that need Chinese input or expected output, under `tests/` and `shared/test/`.
6. `.kiro/specs/`, where the Chinese data values and headers are quoted inside backticks.

Anywhere else, Chinese text is a mistake. `npm run lint:lang` checks this.

## Writing style

- Plain, short sentences. One idea per sentence. Name the thing, the number and the source.
- No filler, no hype, no "robust", "seamless" or "leverage".
- Labels use the owner's approved English wording. The Ming labels are fixed in requirement 12.1. Do not reword them.
- Do not translate data values. An English gloss may appear next to a value on screen but never replaces it.
