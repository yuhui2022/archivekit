# Submission material (tasks 6.1, 6.3 and 6.4)

Drafts for the owner, written on 4 Dec 2026. Nothing here is a claim that has not been checked against the repository. The recording, the YouTube upload and the Devpost form are the owner's (tasks 6.1, 6.2, 6.5).

**Deadline:** Devpost, Skeleton Crew, 4 Dec 2026 14:00 PT, which is **5 Dec 2026 06:00 Beijing**. The plan's own target of 22:00 Beijing on 4 Dec is a margin, not the deadline.

**Status of the push: done.** The commits were pushed on 4 Dec 2026 (`132d474..bbea4fa`), Pages run #13 succeeded, and the three live addresses answer. They were checked in Chrome. See task 5.8 in `tasks.md` for the evidence.

---

## 1. Demo script (task 6.1)

**Length:** about 2 minutes 40 seconds. The hard limit is 3 minutes (Requirement 17.2), so there is 20 seconds of room. Read the narration at a normal pace, in English. Keep the browser window at about 1280 px wide with the page zoom at 110%, so the text is readable on YouTube.

**Before recording**

1. Use the live addresses for scenes 1 to 5 (`https://yuhui2022.github.io/archivekit/` and the two app addresses). For the 1:50 scene use the local server, `npm run build` then `npm run serve`, at `http://127.0.0.1:8080/archivekit/`, because that scene builds a new archive. Run both from the machine you record on, with the network route that works for it. The landing page logs one harmless console error (a missing favicon). Do not open the browser's developer tools on it.
2. For the 1:50 scene, make the folder `apps/lighthouses/` from the README example (the CSV and the config in the section "Make your own archive"), and open it in the editor. Have a terminal open in the repository folder. **Delete `apps/lighthouses/` after recording**, and check `git status` is clean, so the demo archive is not committed.
3. Close other tabs, notifications and anything that shows a name or a password.

| Time | Screen | Narration | Do |
|---|---|---|---|
| 0:00 to 0:12 | The landing page | "ArchiveKit turns a research CSV and one config file into a searchable web archive. There is no server. Here are two archives, built on one shared template." | Show the page with the two links. |
| 0:12 to 0:40 | Broadcast 1965, the list | "Broadcast 1965: 569 Chinese radio stations from a US government publication. I search for Peking. I filter by ownership. I set a frequency range. Every search and filter is in the address, so a link restores this view." | Type `peking`. Tick `GOVT` under Ownership. Type `500` in From and `1600` in To under Frequency. Click the address bar so the address is visible. Click **Clear search and filters**. |
| 0:40 to 0:58 | Broadcast 1965, a record, then the Data page | "Row 516 has no station name. The archive shows it as it is: not listed. The Data and sources page reports what is wrong with the data and removes nothing. 273 of 569 stations have no power value. Rows 182 and 183 are an exact duplicate." | Open `#/r/516`. Click **Data and sources** in the footer. Point at `273 of 569 (48%)`, then at `Data rows 182 and 183`, then at `Data row 516 (City: TIENTSIN; Frequency (kHz): 920)`. |
| 0:58 to 1:28 | Ming Print Index, the list | "Ming Print Index: 10,021 records, in Chinese and pinyin. I search the pinyin, and I put a phrase in quotes for an exact match. The help text says that simplified characters will not match these traditional ones. The Printer filter has more than four thousand choices, so it shows fifty and has a find box. The Source values have an English gloss beside the original." | Type `pi tan`, then `"pi tan"`. Point at the help text under the search box. In Printer, type a few letters in the find box. Point at `轉寫 (Transcription)` in Source. |
| 1:28 to 1:50 | Ming Print Index, the Data page | "One title has a pinyin value of 665 characters. That is an error in the source index, not in the CSV file, and the page says so. It is shown in full. The page also reports five duplicate pairs and 45 rows with characters that are not ASCII." | Open the Data page. Point at `665 characters in data row 1872` and the note in the same row, then at the duplicate list, then at the non-ASCII list. |
| 1:50 to 2:20 | The editor and the terminal | "A new archive is a CSV and one config file. This is a CSV of three lighthouses and a short config. I check it, I build it, and here it is." | Show the CSV, then the config. Run `npm run validate` and `npm run build`. Open `http://127.0.0.1:8080/archivekit/apps/lighthouses/` with `npm run serve`. Search `scotland`. |
| 2:20 to 2:35 | The `.kiro` folder | "It was built with Kiro, spec first: three specs, seven steering files and five hooks. Every task was approved and ticked off in the task list." | Show `.kiro/specs`, `.kiro/steering` and `.kiro/hooks` in the editor's file tree. Open one `tasks.md` briefly. |
| 2:35 to 2:40 | The landing page | "ArchiveKit. A CSV, a config, a static archive." | End on the landing page. |

**Things to say exactly, and things not to say**

- Say "a CSV and one config file". Do not say "no change to shared code". The second app needed one small generic field added to the template (`ui.helpText`), and the README says so.
- Do not say that the Ming app has automated tests. It does not (tasks 4.3 and 4.4).
- Do not say anything about downloading the filtered results. That feature was cut. The original CSV does download.
- Do not give a search speed as a promise. Say nothing, or say "it answers as you type".
- The numbers on screen are the ones in the table above. If a number on screen differs, the screen is right, and the narration should follow it.

---

## 2. Devpost text description (task 6.3)

**Title:** ArchiveKit

**Tagline:** A CSV and one config file become a searchable, filterable static web archive.

**What it does**

ArchiveKit is a small template for publishing a research dataset as a website. You give it a CSV and a config file that says which column is which. It builds a static site with search, filters, sorting, a page for each record, and a "Data and sources" page that reports what is odd about the data. There is no server and no database. The result is plain HTML, CSS, JavaScript, JSON and CSV files that GitHub Pages serves for free.

It is shown by two archives built on the same code:

- **Broadcast 1965:** 569 Chinese radio stations from a US government publication, with search over city, station and ownership, and filters for city, ownership, power, wavelength and frequency.
- **Ming Print Index:** 10,021 records from a pinyin index of Ming-dynasty block-print books, searchable in Chinese and pinyin, with five filters (including a Printer filter of 4,441 choices) and an English gloss beside two source values.

**Who it is for**

Researchers and librarians who have a table and want to put it on the web without writing a web application. The data stays theirs: the archive shows every value exactly as it is in the CSV, and the original CSV is offered for download.

**How it works**

- A build script (Node.js, build time only) reads the CSV, checks it against the config, writes the data as JSON, and writes a report of what it found: missing values, exact duplicate rows, rows with no title, rows with non-ASCII characters where the config expects ASCII.
- The browser code is plain ES modules with no framework and no runtime dependency. Every value goes into the page as text, never as HTML. A strict Content-Security-Policy blocks inline scripts.
- Every search, filter, sort and page is in the address, so a link restores the view.
- It meets WCAG colour contrast, works at 360 px wide, and sets `lang` on Chinese text.

**Data is never changed**

The build keeps every cell as read. A test pins the hash of each CSV. The known oddities stay and are reported on each Data page: 273 of 569 stations with no power value, an exact duplicate row, a row with no station name, five duplicate pairs, 45 pinyin values with non-ASCII characters, one 665-character pinyin value that is an error in the source index, and 720 county cells that hold two apostrophes.

**What is not done**

We say what is not done in the README: the Ming app has no automated integrity or browser test (it was checked by hand once), there is no automated latency test, the browser tests do not run in CI yet, the filtered results cannot be downloaded (the original CSV can), and a search typed in simplified Chinese finds nothing in the traditional-character Ming data.

**Built with:** Kiro, JavaScript (ES modules), Node.js (build only), Playwright, axe-core, GitHub Pages.

**Links:** repository `https://github.com/yuhui2022/archivekit`. Live: `https://yuhui2022.github.io/archivekit/`, `https://yuhui2022.github.io/archivekit/apps/broadcast-1965/`, `https://yuhui2022.github.io/archivekit/apps/ming-print-index/`. Video: *(the owner adds the YouTube address)*.

**Licences, kept separate:** code is MIT, and MIT covers the code only, not the data. The Broadcast 1965 data carries its citation, which says the publication is in the public domain. The Ming Print Index data carries its citation, which says nothing about licence, and no licence is claimed for the source book.

---

## 3. Kiro write-up (task 6.3, derived from the README section "How Kiro was used")

*Keep this consistent with the README. If the README section changes, change this text too.*

ArchiveKit was built spec first, with Kiro. The author wrote the brief and approved every step. Kiro's agent wrote the specs, the code and the tests, one task at a time, and stopped for approval after each task.

**Specs.** Three specs in `.kiro/specs/`, each with requirements, design and tasks. One covers the template (17 requirements). One covers each app, and each app spec names the template spec in its first lines and adds only what is particular to the app. Each app spec was checked against the real CSV before it was approved: its config was built in a temporary folder and its pages were rendered with the real code. The task lists are ticked as work was approved, and tasks that were cut or skipped are marked with their reason.

**Steering.** Seven files in `.kiro/steering/`: product scope and the cut order; the tech stack and the rule never to use `innerHTML`; the repository layout; the data-integrity rules with the pinned hashes and the known quirks; the language policy; the two exact citation strings; and one manual file that sets the rules for the README section. Tests in the repository enforce several of them.

**Hooks.** Five hooks in `.kiro/hooks/`: a gate that runs the tests, the config validation and the language check when the agent stops; a prompt after each spec task; and three that run on save (config validation, the language check, the data-integrity test). The commands they run were run by hand and pass. We did not record whether each hook fired by itself, so we make no claim about that.

**What it did in practice.**

- It found that the machine's `core.autocrlf=true` would rewrite the CSV line endings and break their hashes, and the first commit of the new layout protected them with `.gitattributes`.
- It found that an early count was wrong: the Ming file has 40 cells with a line break inside, not 40 quoted commas. The build was designed around a real CSV parser because of it.
- Every feature was checked by putting deliberate bugs into the code one at a time and requiring a test to fail: 30 for the Data page, 28 for the stylesheet, 19 for the integrity check, 29 for the Broadcast browser tests. Where a bug survived, the test was fixed.
- A browser test found a real bug: a filter clicked 46 to 49 milliseconds after typing in the search box was lost. It was measured at exact timings, fixed in one line, and kept fixed by a test that clicks at 30 timings.
- Reading the Ming data for its spec turned up 720 county cells holding two apostrophes, which nobody had listed. They were shown as they are, reported, and added to the quirk list.

**What did not work.** The first design assumed hook events that this Kiro version does not have. Three browser tests were wrong, not the code. Planned work was cut or skipped for time and recorded: the export of filtered results, the Ming integrity and browser tests, and a fix for a rare timing bug in the Clear button. The README lists them under "Known limits".

---

## 4. Pre-submission checklist (task 6.4)

Checked on 4 Dec 2026, after the push, against the local repository, the GitHub API and the live site.

| Item (Requirements 15 and 17) | Status |
|---|---|
| The repository is public on GitHub, not GitLab or Bitbucket, and is `yuhui2022/archivekit` | Yes. The GitHub API reports public, default branch `main`, licence MIT. Still open it once in a private browser window. |
| What the public repository shows is the finished project | Yes. `main` on GitHub is the same commit as the local `main`, and `README.md` on `main` is the new one. |
| An MIT `LICENSE` file at the root | Yes. A test checks it. |
| A `.kiro` folder at the root, and `.gitignore` does not exclude it | Yes. A test checks it. |
| `shared/`, `apps/broadcast-1965/`, `apps/ming-print-index/`, `index.html`, `README.md` and `LICENSE` at the root | Yes. A test checks it. |
| English in the interface, docs, commit messages and comments | Yes. `npm run lint:lang` checks it. Commit messages follow it by convention. |
| The README states the purpose, the Skeleton Crew framing, the live links, how Kiro was used, the three licence statements, and neither banned sentence | Yes. Tests check the statements, the banned sentences and the two citation strings. |
| Both citation strings exact in each app | Yes. A test checks both configs against the steering file. |
| Working GitHub Pages addresses for both apps | Yes. Pages run #13 (commit `bbea4fa`) succeeded. Run #12 had failed at the deploy step with "No artifacts named github-pages were found"; the failure was transient and did not repeat. The three addresses answer, and the live CSVs are byte-identical to the pinned files. |
| The Pages source is set to "GitHub Actions" | Done by the owner on 3 Dec (runs #10 and #11 deployed). Confirm in the repository settings. |
| A text description | Draft in section 2. |
| A demo video under 3 minutes, public on YouTube | The owner records and uploads it (tasks 6.1 and 6.2). Script in section 1. Check it plays while logged out. |
| A write-up of how Kiro was used | Draft in section 3. |
| The video shows both apps, a search and a filter in each, the Data page reports, and the "make a third archive" step | Covered by the script: both apps and their searches and filters from 0:12 to 1:28, the Data pages at 0:40 and 1:28, and the third archive at 1:50. |

**Remaining steps, in this order**

1. Done: Pages run #13 is green.
2. Done: the three addresses answer and show their records. A record address and a filtered address were opened in a new tab.
3. Open the repository in a private browser window: public, MIT shown by GitHub, `.kiro` visible at the root, two folders under `apps/`. (The API already reports this; the private window is the owner's final look.)
4. Record, upload, then paste the YouTube address into the Devpost form and into section 2.
5. Submit on Devpost, Skeleton Crew, before 5 Dec 06:00 Beijing.
