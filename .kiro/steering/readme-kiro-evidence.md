---
inclusion: manual
---

# Rebuild the README "How Kiro was used" section

Use this file by typing `#readme-kiro-evidence` in chat. It replaces the "user triggered" hook in the design, because this Kiro version has no such hook event.

## Task

Rewrite the section "How Kiro was used" in `README.md`, and nothing else in the README. Build it from what is actually in the repository, not from the plan.

1. List every spec in `.kiro/specs/` with a link to its `requirements.md`, `design.md` and `tasks.md`. State how many tasks are ticked in each `tasks.md`.
2. List every steering file in `.kiro/steering/` with its inclusion mode and one sentence on what it prevented or enforced.
3. List every hook in `.kiro/hooks/` with its trigger and command, and one sentence on what it checks.
4. Say what each of these did in practice, using real examples from the git history. For example: the integrity test that pins the CSV hashes, the `.gitattributes` fix found because the machine has `core.autocrlf=true`, the 40 line-break cells found while building the CSV reader, and the `csv-parse` upgrade after `npm audit`.
5. State what did not work or needed correction. Do not hide it. Examples: a hook event that does not exist in this Kiro version, a number that was wrong in an earlier spec draft.

## Rules

- English only. Plain sentences. Count and name things; do not use adjectives as evidence.
- Every claim must be checkable: link to the file or commit.
- Do not describe anything that did not happen. If a hook has not fired yet, say so.
- The same text is the basis for the Devpost write-up (requirement 17.4). Keep it consistent with the README.
