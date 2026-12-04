---
inclusion: always
---

# ArchiveKit: product

ArchiveKit is a lean, spec-driven template that turns a research CSV into a searchable, filterable, static web archive. It has no backend and deploys to GitHub Pages. It is a Kiroween 2026 entry in the Skeleton Crew category.

## The claim the project must prove

A new archive needs **a CSV and one config file (`archive.config.json`), and no change to shared code.**

Two apps prove it from one foundation:

| App | Data | Rows |
|---|---|---|
| Broadcast 1965 (`apps/broadcast-1965/`) | Chinese broadcast stations, FBIS *Broadcasting Stations of the World 1965* | 569 |
| Ming Print Index (`apps/ming-print-index/`) | Pinyin title index of Ming-dynasty block-print records | 10,021 |

## Where the truth lives

- Requirements: `.kiro/specs/archivekit/requirements.md`
- Design: `.kiro/specs/archivekit/design.md`
- Tasks: `.kiro/specs/archivekit/tasks.md`

Work from the task list. Do not add a feature that is not in the requirements. If one is needed, change the spec first and ask the owner.

## Not in scope

Editing records, accounts, any server feature, translating or correcting data, maps, fuzzy search, Traditional/Simplified folding, importing formats other than CSV.

## Performance: search under 1 second, target 200 ms

Hard gate: under 1 second, measured end to end in a browser. 200 ms is the target only. Refer to it by this name, not by a requirement number.

## Deadline

Submission: Devpost, Skeleton Crew, by 4 Dec 2026 14:00 PT (5 Dec 06:00 Beijing). Feature freeze 4 Dec 10:00 Beijing. Cut order if late: Export first, then phrase search. Never cut the performance test. **On 4 Dec 2026 the owner skipped the performance test (task 5.2) for time, which supersedes this rule. Do not build it now. The README states that there is no automated latency test.** **Export was cut on 4 Dec 2026 by the owner (task 2.11, requirements.md section 4, decision 9). Do not build it, and do not describe it in the README or the demo.**
