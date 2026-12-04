---
inclusion: always
---

# Data integrity: never alter the data

**Data values stay unchanged, and tests check it.** This rule is stronger than convenience, tidiness and any "obvious" fix.

## Forbidden

Never edit, clean, deduplicate, trim, normalise, translate, truncate, re-encode, re-order, sort, or "correct" any value in any `data.csv`, in `records.json`, or in the exported CSV.

- Never edit `apps/*/data.csv`. Not with a script, a formatter, an editor "fix", a find-and-replace, or a line-ending conversion.
- Never run Prettier, an auto-formatter or a line-ending converter on a `.csv` file.
- Never remove `*.csv -text` from `.gitattributes`.
- Never "fix" a quirk listed below. Report it. Show it as it is.

## What the build may do

Read the bytes, parse them, write every cell as a string exactly as read, copy the original file unchanged, and report facts about it. Display-only changes are allowed when the stored value stays identical (for example, showing "not listed" for an empty cell, or a line break as a line break).

## Pinned CSV identity

| App | SHA-256 | git blob (`git hash-object --no-filters`) |
|---|---|---|
| broadcast-1965 | `e03ce14ae62eb059abdd9c2541aa9c65c7be99414ac67faae07384b500c47e74` | `8bed174f40c537d70e8f95fb68eb56b2ec8eea7f` |
| ming-print-index | `a29d8406468984767ccf3796324873df3c4296afd1d0b8ea8a8518c7ed82c481` | `613eac020b333fbd85b0d8ccab9a4f767b7e4942` |

If a hash differs, stop and tell the owner. Do not commit.

## Known quirks (confirmed by the owner, must remain as they are)

Row numbers are data rows, 1-based, header not counted.

**Broadcast 1965** (569 rows): `power_w` is empty in 273 rows. Rows 182 and 183 are an exact duplicate (`PEKING`, `RADIO PEKING/CHUNGYANG J.K.T.`, 3500 kHz). Row 516 has no station name (`TIENTSIN`, 920 kHz). 4 `city` cells contain a comma.

**Ming Print Index** (10,021 rows): 5 exact duplicate pairs, all adjacent: rows 2196/2197, 6622/6623, 8334/8335, 9240/9241, 9573/9574. 45 rows have non-ASCII characters in the pinyin field. Row 1872, the title `高季迪賦姑蘇雜咏一卷`, has a 665-character pinyin value. This is an error in the source index, not in the CSV file. Display it as it is. 40 `刻书者` cells contain a bare LF inside the cell. They stay as they are. 720 `县名` cells hold two ASCII apostrophes (`''`, `U+0027 U+0027`) and not a county name (added by the owner on 4 Dec 2026). They stay as they are, and the County filter lists `''` as a choice of its own.

## Tests that enforce this

`tests/integrity/` pins the hashes, the row count, every cell (read by an independent reader), and each quirk above. `tests/repo-rules.test.mjs` pins the git blob hashes. A failing integrity test is never fixed by changing the expectation. It is fixed by finding what changed the data.
