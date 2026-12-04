// Repository rules (Requirements 13.1, 14.4, 14.5, 15.2 to 15.4, 8.6, 8.7).
//
// Run with `npm test`. This file reads the repository as it is on disk and asks git
// about it. It never writes to the repository. CSV files are read as bytes only.
//
// English only, except the row 1872 title below, which is written with \u escapes.
//
// Decision on files owned by later tasks (recorded here because the spec is silent):
//   Requirement 15.4 lists `index.html` and `README.md` at the root. They land in task
//   1.7 (index.html) and task 5.6 (README.md). Until then the suite must not fail on
//   them, so they are listed in PENDING_ROOT_FILES. A pending file that is missing is
//   reported as a TODO test (visible in the output, not a failure). A pending file that
//   exists is checked like any other. Task 1.7 removed `index.html` from the list, so a
//   missing landing page fails now. Task 5.6 removed `README.md` too, so the list is empty
//   and a missing README fails. The README rules are in section 9.
//
// Extension points for later tasks:
//   - `dist/` rules (task 5.3): the marked section at the end of this file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

// ---------------------------------------------------------------------------
// Pinned values
// ---------------------------------------------------------------------------

/** Git blob hashes of the original CSV bytes (Requirement 14.5, steering data-integrity). */
const PINNED_BLOBS = {
  'broadcast-1965': '8bed174f40c537d70e8f95fb68eb56b2ec8eea7f',
  'ming-print-index': '613eac020b333fbd85b0d8ccab9a4f767b7e4942',
};

const APP_IDS = Object.keys(PINNED_BLOBS);

/** Files an app folder may hold (Requirement 13.1, structure rule 1). */
const ALLOWED_APP_FILES = ['data.csv', 'archive.config.json', 'theme.css'];
/** A CSV is required in every app folder. The config is required later (tasks 3.2, 4.2). */
const REQUIRED_APP_FILES = ['data.csv'];
/** Operating-system files that the build also ignores (design 5, emit.mjs). */
const IGNORED_FILE_NAMES = new Set(['.DS_Store', 'Thumbs.db']);

/** Root files owned by later tasks. See the comment at the top of this file. Empty since task 5.6. */
const PENDING_ROOT_FILES = new Set();

/**
 * Where a built app lives under dist/, relative to the site root (design 5.1:
 * `dist/apps/<id>/`). The landing page is copied to the dist root, so its link to an
 * app is this path. No leading slash, so the link works under `/archivekit/`.
 */
const distAppPath = (id) => `apps/${id}/`;

/**
 * External links the landing page may carry. They are allowed only as `<a href>`,
 * never as src, link, script or any other reference.
 * Reason: the landing page links to the source repository (Requirement 8.4, task 1.7).
 */
const LANDING_PAGE_ALLOWED_LINKS = ['https://github.com/yuhui2022/archivekit'];

/** Row 1872 of the Ming CSV (the 665-character pinyin value), written with escapes. */
const ROW_1872_TITLE = '\u9AD8\u5B63\u8FEA\u8CE6\u59D1\u8607\u96DC\u548F\u4E00\u5377';

/**
 * External URLs that are allowed in runtime files. Each entry is a prefix.
 * Namespace identifiers are not network requests: `createElementNS` needs them.
 * To allow a documented link (for example a footer link to the repository), add it
 * here with a reason. Do not add a font, script, stylesheet or API host.
 */
const ALLOWED_EXTERNAL_URLS = [
  'http://www.w3.org/2000/svg', // SVG namespace identifier
  'http://www.w3.org/1999/xhtml', // XHTML namespace identifier
  'http://www.w3.org/1999/xlink', // XLink namespace identifier
];

// ---------------------------------------------------------------------------
// File-system and git helpers
// ---------------------------------------------------------------------------

const abs = (...parts) => path.join(REPO_ROOT, ...parts);

function isFile(rel) {
  try {
    return statSync(abs(rel)).isFile();
  } catch {
    return false;
  }
}

function isDirectory(rel) {
  try {
    return statSync(abs(rel)).isDirectory();
  } catch {
    return false;
  }
}

/** All files below `rel`, as sorted posix paths relative to the repository root. */
function listFiles(rel) {
  const out = [];
  const walk = (dirRel) => {
    let entries;
    try {
      entries = readdirSync(abs(dirRel), { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const child = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) out.push(child);
    }
  };
  walk(rel);
  return out;
}

/** Read a file as text. Returns null for binary files (a NUL byte in the content). */
function readText(rel, root = REPO_ROOT) {
  const bytes = readFileSync(path.join(root, rel));
  if (bytes.includes(0)) return null;
  return bytes.toString('utf8');
}

/** Run git in `cwd`. Returns status, stdout and stderr. Throws only if git cannot start. */
function runGit(args, cwd = REPO_ROOT) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/** Run git and require exit code 0. Returns trimmed stdout. */
function git(args, cwd = REPO_ROOT) {
  const result = runGit(args, cwd);
  assert.equal(result.status, 0, `git ${args.join(' ')} exited with ${result.status}: ${result.stderr}`);
  return result.stdout.trim();
}

/**
 * Whether the .gitignore rules in `cwd` match `target`. `--no-index` makes git test the
 * patterns even for a tracked path, which `git check-ignore` skips by default.
 * Exit code 0 means ignored, 1 means not ignored. Anything else is an error.
 */
function isIgnoredByGit(target, cwd = REPO_ROOT) {
  const result = runGit(['check-ignore', '--no-index', '-v', '--', target], cwd);
  assert.ok(
    result.status === 0 || result.status === 1,
    `git check-ignore ${target} exited with ${result.status}: ${result.stderr}`,
  );
  if (result.status === 1) assert.equal(result.stdout.trim(), '', `git check-ignore printed output for ${target}`);
  return result.status === 0;
}

const normalisePath = (p) => path.resolve(p).replace(/\\/g, '/').toLowerCase();

// ---------------------------------------------------------------------------
// Pure scanning helpers (unit-tested below on small in-memory strings)
// ---------------------------------------------------------------------------

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * Problems with the entry names of one app folder. `entries` are the names of the
 * folder's direct children, as `{ name, isDirectory }`.
 */
function checkAppFolderEntries(entries) {
  const problems = [];
  const names = entries.filter((e) => !IGNORED_FILE_NAMES.has(e.name));
  for (const entry of names) {
    if (entry.isDirectory) problems.push(`unexpected folder "${entry.name}"`);
    else if (!ALLOWED_APP_FILES.includes(entry.name)) problems.push(`unexpected file "${entry.name}"`);
  }
  for (const required of REQUIRED_APP_FILES) {
    if (!names.some((e) => e.name === required && !e.isDirectory)) problems.push(`missing "${required}"`);
  }
  return problems;
}

/** Whether a `.gitattributes` text has a `*.csv` line that sets `-text`. */
function gitattributesHasCsvNoText(text) {
  return text.split(/\r?\n/).some((line) => {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) return false;
    const [pattern, ...attrs] = trimmed.split(/\s+/);
    return pattern === '*.csv' && attrs.includes('-text');
  });
}

/**
 * The one `.gitignore` rule that may mention `.kiro`: Kiro's local task-run log. The owner
 * decided it is never committed. Any other rule that mentions `.kiro` is still an error.
 */
const ALLOWED_KIRO_IGNORE = '.kiro/specs/*/tasks.meta.json';

/** Non-comment, non-blank `.gitignore` lines that mention `.kiro` (any case), except the allowed one. */
function gitignoreKiroLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#') && /\.kiro/i.test(line) && line !== ALLOWED_KIRO_IGNORE);
}

/**
 * App-specific words. Matching is case-insensitive and needs a word boundary on both
 * sides, so "naming", "warning", "coming" and "mingw" do not match, while
 * "broadcast-1965", "ming-print-index" and "Ming dynasty" do.
 */
const APP_SPECIFIC_RULES = [
  { rule: 'broadcast', regex: /\bbroadcast\b/gi },
  { rule: 'ming', regex: /\bming\b/gi },
  { rule: 'FBIS', regex: /\bfbis\b/gi },
  { rule: 'row 1872 title', regex: new RegExp(ROW_1872_TITLE, 'g') },
];

function findAppSpecificStrings(text) {
  const found = [];
  for (const { rule, regex } of APP_SPECIFIC_RULES) {
    for (const m of text.matchAll(regex)) found.push({ rule, match: m[0], line: lineOf(text, m.index) });
  }
  return found;
}

/**
 * Why an import specifier is not allowed in browser code, or null if it is allowed.
 * Only relative specifiers (`./x.mjs`, `../x.mjs`) are allowed. They keep the site
 * working under any sub-path.
 */
function forbiddenSpecifierReason(specifier) {
  if (specifier.startsWith('./') || specifier.startsWith('../')) return null;
  if (specifier.startsWith('node:')) return 'node: module';
  if (/^[a-z][a-z0-9+.-]*:/i.test(specifier) || specifier.startsWith('//')) return 'URL';
  if (specifier.startsWith('/')) return 'absolute path (breaks sub-path hosting)';
  return 'bare package specifier';
}

/**
 * Imports in JavaScript source that browser code may not use. Covers `import x from`,
 * `export ... from`, side-effect `import 'x'`, dynamic `import('x')` (a non-literal
 * argument is reported too) and `require('x')`.
 *
 * The scan is textual and does not strip comments. A comment that spells out an import
 * statement is reported. Reword the comment.
 */
function findForbiddenImports(source) {
  const found = [];
  const add = (kind, specifier, index) => {
    const reason = forbiddenSpecifierReason(specifier);
    if (reason) found.push({ kind, specifier, reason, line: lineOf(source, index) });
  };

  const fromRe = /(?<![\w$.])(?:import|export)\b[^'"`;()=]*?(?<![\w$.])from\s*(['"])([^'"\n]*)\1/g;
  for (const m of source.matchAll(fromRe)) add('static import', m[2], m.index);

  const sideRe = /(?<![\w$.])import\s*(['"])([^'"\n]*)\1/g;
  for (const m of source.matchAll(sideRe)) add('side-effect import', m[2], m.index);

  const dynamicRe = /(?<![\w$.])import\s*\(\s*([^)]*?)\s*\)/g;
  for (const m of source.matchAll(dynamicRe)) {
    const arg = m[1];
    if (arg === '') continue;
    const literal = /^(['"`])((?:(?!\1)[^\\])*)\1\s*(?:,|$)/.exec(arg);
    if (literal && !literal[2].includes('${')) add('dynamic import', literal[2], m.index);
    else found.push({ kind: 'dynamic import', specifier: arg, reason: 'non-literal specifier', line: lineOf(source, m.index) });
  }

  const requireRe = /(?<![\w$.])require\s*\(\s*(['"])([^'"\n]*)\1/g;
  for (const m of source.matchAll(requireRe)) {
    found.push({ kind: 'require', specifier: m[2], reason: 'CommonJS require', line: lineOf(source, m.index) });
  }
  return found;
}

/** Tracking and analytics services (Requirement 14.4, 8.6). */
const ANALYTICS_RULES = [
  { rule: 'google-analytics', regex: /google-analytics/gi },
  { rule: 'googletagmanager', regex: /googletagmanager/gi },
  { rule: 'gtag', regex: /\bgtag\b/gi },
  { rule: 'plausible', regex: /plausible\.(?:io|js)|plausible\/js/gi },
  { rule: 'matomo', regex: /matomo|piwik|\b_paq\b/gi },
  { rule: 'segment', regex: /cdn\.segment\.|segment\.(?:com|io)|\banalytics\.js\b/gi },
  { rule: 'hotjar', regex: /hotjar/gi },
  { rule: 'mixpanel', regex: /mixpanel/gi },
  { rule: 'other tracker', regex: /doubleclick|googlesyndication|fullstory|posthog|clarity\.ms|\bumami\b|\bdataLayer\b/gi },
];

function findAnalytics(text) {
  const found = [];
  for (const { rule, regex } of ANALYTICS_RULES) {
    for (const m of text.matchAll(regex)) found.push({ rule, match: m[0], line: lineOf(text, m.index) });
  }
  return found;
}

/**
 * Ways to put markup or code into a page from a string. Browser code must use `h()` from
 * dom.mjs, which makes text nodes only (tech rule, design 6.5). The scan is textual and
 * does not strip comments, so a comment must not spell these out.
 */
const UNSAFE_DOM_RULES = [
  { rule: 'innerHTML', regex: /\binnerHTML\b/g },
  { rule: 'outerHTML', regex: /\bouterHTML\b/g },
  { rule: 'insertAdjacentHTML', regex: /\binsertAdjacentHTML\b/g },
  { rule: 'document.write', regex: /\bdocument\s*\.\s*write(?:ln)?\s*\(/g },
  { rule: 'createContextualFragment', regex: /\bcreateContextualFragment\b/g },
  { rule: 'DOMParser', regex: /\bDOMParser\b/g },
  { rule: 'srcdoc', regex: /\bsrcdoc\b/gi },
  { rule: 'eval', regex: /(?<![\w$.])eval\s*\(/g },
  { rule: 'new Function', regex: /\bnew\s+Function\s*\(/g },
  { rule: 'setTimeout with a string', regex: /\bset(?:Timeout|Interval)\s*\(\s*['"`]/g },
  { rule: 'style attribute', regex: /setAttribute\s*\(\s*['"]style['"]/gi },
];

function findUnsafeDom(text) {
  const found = [];
  for (const { rule, regex } of UNSAFE_DOM_RULES) {
    for (const m of text.matchAll(regex)) found.push({ rule, line: lineOf(text, m.index) });
  }
  return found;
}

/** Absolute `http(s)://` URLs, and protocol-relative URLs in `src`, `href` or `url()`. */
function findExternalUrls(text, allowed = ALLOWED_EXTERNAL_URLS) {
  const found = [];
  for (const m of text.matchAll(/https?:\/\/[^\s"'`<>)\]\\]+/gi)) {
    if (!allowed.some((prefix) => m[0].startsWith(prefix))) found.push({ url: m[0], line: lineOf(text, m.index) });
  }
  for (const m of text.matchAll(/(?:\b(?:src|href)\s*=\s*|\burl\(\s*)["']?(\/\/[^\s"')>]+)/gi)) {
    found.push({ url: m[1], line: lineOf(text, m.index) });
  }
  return found;
}

/** Scan every text file in `files` with `scanner(text)`. Returns "file:line: detail" strings. */
function scanFiles(files, scanner, root = REPO_ROOT) {
  const problems = [];
  for (const file of files) {
    const text = readText(file, root);
    if (text === null) continue;
    for (const hit of scanner(text, file)) {
      const { line, ...rest } = hit;
      problems.push(`${file}:${line}: ${JSON.stringify(rest)}`);
    }
  }
  return problems;
}

const isScript = (file) => /\.(?:mjs|js|cjs)$/i.test(file);

// ---------------------------------------------------------------------------
// 1. Layout (Requirement 15.4) and licence (15.2)
// ---------------------------------------------------------------------------

test('git: the repository root is this folder', () => {
  assert.equal(git(['rev-parse', '--is-inside-work-tree']), 'true');
  assert.equal(normalisePath(git(['rev-parse', '--show-toplevel'])), normalisePath(REPO_ROOT));
});

test('layout: shared/, apps/broadcast-1965/ and apps/ming-print-index/ are folders', () => {
  for (const dir of ['shared', 'apps/broadcast-1965', 'apps/ming-print-index']) {
    assert.ok(isDirectory(dir), `${dir}/ is missing`);
  }
});

for (const file of ['LICENSE', 'index.html', 'README.md']) {
  test(`layout: ${file} exists at the repository root`, (t) => {
    const exists = isFile(file);
    if (!exists && PENDING_ROOT_FILES.has(file)) {
      t.todo(`${file} is created by a later task (index.html: 1.7, README.md: 5.6)`);
      return;
    }
    assert.ok(exists, `${file} is missing at the repository root`);
  });
}

test('licence: LICENSE is the MIT text with a copyright line', () => {
  const text = readFileSync(abs('LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(text, /^MIT License\n/, 'first line must be "MIT License"');
  assert.match(text, /^Copyright \(c\) \d{4} \S.*$/m, 'needs a "Copyright (c) <year> <name>" line');
  assert.ok(text.includes('Permission is hereby granted, free of charge, to any person obtaining a copy'));
  assert.ok(text.includes('The above copyright notice and this permission notice shall be included in all'));
  assert.ok(text.includes('THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND'));
});

// ---------------------------------------------------------------------------
// 2. .kiro and .gitignore (Requirement 15.3)
// ---------------------------------------------------------------------------

test('.kiro: the folder exists at the root and holds the three spec files', () => {
  assert.ok(isDirectory('.kiro'), '.kiro/ is missing at the repository root');
  for (const name of ['requirements.md', 'design.md', 'tasks.md']) {
    assert.ok(isFile(`.kiro/specs/archivekit/${name}`), `.kiro/specs/archivekit/${name} is missing`);
  }
});

test('.kiro: git check-ignore finds nothing for .kiro or the files in it', () => {
  for (const target of ['.kiro', '.kiro/specs/archivekit/design.md', '.kiro/specs/archivekit/tasks.md', '.kiro/steering/tech.md', '.kiro/hooks/example.json']) {
    assert.equal(isIgnoredByGit(target), false, `${target} is ignored by git`);
  }
});

test('.kiro: only the task-run log tasks.meta.json is ignored', () => {
  assert.equal(isIgnoredByGit('.kiro/specs/archivekit/tasks.meta.json'), true);
});

test('.kiro: spec files are tracked by git', () => {
  const tracked = git(['ls-files', '--', '.kiro/specs/archivekit']).split('\n').map((s) => s.trim());
  for (const name of ['requirements.md', 'design.md', 'tasks.md']) {
    assert.ok(tracked.includes(`.kiro/specs/archivekit/${name}`), `${name} is not tracked by git`);
  }
});

test('.gitignore: no rule mentions .kiro (comments are not rules)', () => {
  assert.deepEqual(gitignoreKiroLines(readFileSync(abs('.gitignore'), 'utf8')), []);
});

// ---------------------------------------------------------------------------
// 3. Line endings and CSV identity (Requirement 14.5)
// ---------------------------------------------------------------------------

test('.gitattributes: has the line "*.csv -text"', () => {
  assert.ok(gitattributesHasCsvNoText(readFileSync(abs('.gitattributes'), 'utf8')));
});

for (const [id, pinned] of Object.entries(PINNED_BLOBS)) {
  const csv = `apps/${id}/data.csv`;

  test(`git: ${csv} has attribute text unset`, () => {
    const out = git(['check-attr', 'text', '--', csv]);
    assert.match(out, /: text: unset$/, `unexpected check-attr output: ${out}`);
  });

  test(`git: ${csv} blob hash, with and without filters, equals the pinned value`, () => {
    const raw = git(['hash-object', '--no-filters', '--', csv]);
    const filtered = git(['hash-object', '--', csv]);
    assert.match(raw, /^[0-9a-f]{40}$/, `git hash-object --no-filters printed "${raw}"`);
    assert.match(filtered, /^[0-9a-f]{40}$/, `git hash-object printed "${filtered}"`);
    assert.equal(raw, pinned, 'raw bytes differ from the pinned blob. Stop and tell the owner.');
    assert.equal(filtered, raw, 'git filters change the bytes (autocrlf or a missing -text)');
  });

  test(`git: ${csv} in the index equals the pinned blob`, () => {
    const out = git(['ls-files', '-s', '--', csv]);
    const m = /^\d+ ([0-9a-f]{40}) 0\t/.exec(out);
    assert.ok(m, `${csv} is not tracked, or git printed: "${out}"`);
    assert.equal(m[1], pinned);
  });
}

// ---------------------------------------------------------------------------
// 4. App folders (Requirement 13.1, structure rule 1)
// ---------------------------------------------------------------------------

test('apps: every app folder holds only data.csv, archive.config.json and theme.css', () => {
  const appDirs = readdirSync(abs('apps'), { withFileTypes: true });
  const names = appDirs.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const id of APP_IDS) assert.ok(names.includes(id), `apps/${id}/ is missing`);
  const problems = [];
  for (const entry of appDirs) {
    if (!entry.isDirectory()) {
      if (!IGNORED_FILE_NAMES.has(entry.name)) problems.push(`apps/${entry.name}: loose file in apps/`);
      continue;
    }
    const children = readdirSync(abs('apps', entry.name), { withFileTypes: true }).map((c) => ({
      name: c.name,
      isDirectory: c.isDirectory(),
    }));
    for (const p of checkAppFolderEntries(children)) problems.push(`apps/${entry.name}: ${p}`);
  }
  assert.deepEqual(problems, []);
});

test('apps: no .js, .mjs or .cjs file anywhere under apps/', () => {
  assert.deepEqual(listFiles('apps').filter(isScript), []);
});

// ---------------------------------------------------------------------------
// 5. Shared code is generic (Requirement 13.1)
// ---------------------------------------------------------------------------

test('shared: no app-specific strings in shared/runtime and shared/build', () => {
  const buildFiles = listFiles('shared/build');
  // Guard against a vacuous pass: the build folder always has files.
  assert.ok(buildFiles.length > 0, 'shared/build has no files to scan');
  // shared/runtime does not exist until Phase 2. Scanning zero files is correct then.
  const files = [...buildFiles, ...listFiles('shared/runtime')];
  assert.deepEqual(scanFiles(files, findAppSpecificStrings), []);
});

test('shared: the row 1872 title pattern is the real title in the Ming CSV', () => {
  const bytes = readFileSync(abs('apps/ming-print-index/data.csv'));
  assert.ok(bytes.toString('utf8').includes(ROW_1872_TITLE));
});

// ---------------------------------------------------------------------------
// 6. Runtime is plain browser code (Requirement 8.6, 8.7, 14.4)
// ---------------------------------------------------------------------------

test('runtime: no package, node: or non-relative import in shared/runtime', () => {
  // Zero files is correct until Phase 2 creates shared/runtime.
  const files = listFiles('shared/runtime').filter(isScript);
  assert.deepEqual(scanFiles(files, findForbiddenImports), []);
});

test('runtime: no external http(s) URL in shared/runtime except the documented ones', () => {
  assert.deepEqual(scanFiles(listFiles('shared/runtime'), (text) => findExternalUrls(text)), []);
});

test('runtime: no innerHTML, outerHTML, insertAdjacentHTML or other string-to-markup API in shared/runtime', () => {
  const files = listFiles('shared/runtime').filter(isScript);
  // Guard against a vacuous pass: the runtime has had script files since task 2.1.
  assert.ok(files.length > 0, 'shared/runtime has no script files to scan');
  assert.deepEqual(scanFiles(files, findUnsafeDom), []);
});

test('no analytics or tracking strings in shared/runtime, the root index.html or apps/', () => {
  const files = [
    ...listFiles('shared/runtime'),
    ...(isFile('index.html') ? ['index.html'] : []),
    // CSV files are data. They are never opened by a scan, so no data value can fail it.
    ...listFiles('apps').filter((f) => !/\.csv$/i.test(f)),
  ];
  assert.deepEqual(scanFiles(files, findAnalytics), []);
});

// ---------------------------------------------------------------------------
// 7. Self-checks: each helper passes a good input and fails a bad one
// ---------------------------------------------------------------------------

test('self-check: checkAppFolderEntries', () => {
  const file = (name) => ({ name, isDirectory: false });
  assert.deepEqual(checkAppFolderEntries([file('data.csv')]), []);
  assert.deepEqual(checkAppFolderEntries([file('data.csv'), file('archive.config.json'), file('theme.css')]), []);
  assert.deepEqual(checkAppFolderEntries([file('data.csv'), file('Thumbs.db')]), []);
  assert.deepEqual(checkAppFolderEntries([file('data.csv'), file('app.mjs')]), ['unexpected file "app.mjs"']);
  assert.deepEqual(checkAppFolderEntries([file('data.csv'), file('index.html')]), ['unexpected file "index.html"']);
  assert.deepEqual(checkAppFolderEntries([file('data.csv'), { name: 'src', isDirectory: true }]), ['unexpected folder "src"']);
  assert.deepEqual(checkAppFolderEntries([file('archive.config.json')]), ['missing "data.csv"']);
});

test('self-check: gitattributesHasCsvNoText and gitignoreKiroLines', () => {
  assert.equal(gitattributesHasCsvNoText('*.csv -text\n'), true);
  assert.equal(gitattributesHasCsvNoText('# c\r\n*.csv   -text  \r\n'), true);
  assert.equal(gitattributesHasCsvNoText('*.csv text\n'), false);
  assert.equal(gitattributesHasCsvNoText('# *.csv -text\n'), false);
  assert.equal(gitattributesHasCsvNoText('*.txt -text\n'), false);
  assert.equal(gitattributesHasCsvNoText(''), false);

  assert.deepEqual(gitignoreKiroLines('node_modules/\n# NOTE: .kiro/ must never be listed here.\n'), []);
  assert.deepEqual(gitignoreKiroLines('dist/\n.kiro/\n'), ['.kiro/']);
  assert.deepEqual(gitignoreKiroLines('  .KIRO/specs\n'), ['.KIRO/specs']);
  assert.deepEqual(gitignoreKiroLines('.kiro/specs/*/tasks.meta.json\n'), []);
  assert.deepEqual(gitignoreKiroLines('.kiro/specs/*\n'), ['.kiro/specs/*']);
});

test('self-check: isIgnoredByGit detects an ignored .kiro in a temporary repository', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'archivekit-ignore-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(runGit(['init', '-q'], dir).status, 0);
  // A rule that ends in "/" only matches folders that exist, so create them first.
  mkdirSync(path.join(dir, 'node_modules'));
  mkdirSync(path.join(dir, '.kiro', 'specs'), { recursive: true });
  writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n');
  assert.equal(isIgnoredByGit('.kiro', dir), false);
  assert.equal(isIgnoredByGit('node_modules', dir), true);
  writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.kiro/\n');
  assert.equal(isIgnoredByGit('.kiro', dir), true);
  assert.equal(isIgnoredByGit('.kiro/specs/x.md', dir), true);
});

test('self-check: findAppSpecificStrings', () => {
  const bad = (text) => findAppSpecificStrings(text).map((h) => h.rule);
  assert.deepEqual(bad('const name = "broadcast-1965";'), ['broadcast']);
  assert.deepEqual(bad('apps/ming-print-index'), ['ming']);
  assert.deepEqual(bad('See FBIS.'), ['FBIS']);
  assert.deepEqual(bad('fbis and Ming Dynasty'), ['ming', 'FBIS']);
  assert.deepEqual(bad(`title ${ROW_1872_TITLE}`), ['row 1872 title']);
  assert.equal(findAppSpecificStrings('a\nb\nbroadcast')[0].line, 3);
  // Words that only contain the letters must pass.
  assert.deepEqual(bad('naming warning coming mingw64 Mingle timing'), []);
  assert.deepEqual(bad('BroadcastChannel rebroadcast'), []);
});

test('self-check: findForbiddenImports rejects packages, node: modules and bad paths', () => {
  const reasons = (src) => findForbiddenImports(src).map((h) => `${h.kind}:${h.specifier}:${h.reason}`);

  assert.deepEqual(reasons("import { parse } from 'csv-parse/sync';"), ['static import:csv-parse/sync:bare package specifier']);
  assert.deepEqual(reasons('import fs from "node:fs";'), ['static import:node:fs:node: module']);
  assert.deepEqual(reasons("import * as ns from 'lodash'"), ['static import:lodash:bare package specifier']);
  assert.deepEqual(reasons("import a, { b,\n  c } from 'pkg';"), ['static import:pkg:bare package specifier']);
  assert.deepEqual(reasons("export * from 'pkg';"), ['static import:pkg:bare package specifier']);
  assert.deepEqual(reasons("export { x } from 'node:path';"), ['static import:node:path:node: module']);
  assert.deepEqual(reasons("import{a}from'pkg'"), ['static import:pkg:bare package specifier']);
  assert.deepEqual(reasons("import 'polyfill';"), ['side-effect import:polyfill:bare package specifier']);
  assert.deepEqual(reasons("const m = await import('node:fs');"), ['dynamic import:node:fs:node: module']);
  assert.deepEqual(reasons('const m = await import("pkg");'), ['dynamic import:pkg:bare package specifier']);
  assert.deepEqual(reasons('const m = await import(name);'), ['dynamic import:name:non-literal specifier']);
  assert.deepEqual(reasons('const m = await import(`./x/${name}.mjs`);'), ['dynamic import:`./x/${name}.mjs`:non-literal specifier']);
  assert.deepEqual(reasons("import x from '/shared/x.mjs';"), ['static import:/shared/x.mjs:absolute path (breaks sub-path hosting)']);
  assert.deepEqual(reasons("import x from 'https://cdn.example.com/x.mjs';"), ['static import:https://cdn.example.com/x.mjs:URL']);
  assert.deepEqual(reasons("const x = require('fs');"), ['require:fs:CommonJS require']);
  assert.equal(findForbiddenImports("\n\nimport 'pkg';")[0].line, 3);

  // Relative imports, other uses of the word "from" and import.meta are fine.
  assert.deepEqual(reasons("import { h } from './dom.mjs';"), []);
  assert.deepEqual(reasons("import { h } from '../dom.mjs';\nexport { q } from './query.mjs';"), []);
  assert.deepEqual(reasons("import './side.mjs';"), []);
  assert.deepEqual(reasons("const m = await import('./views/list.mjs');"), []);
  assert.deepEqual(reasons("export const letters = Array.from('abc');"), []);
  assert.deepEqual(reasons("const url = new URL('./records.json', import.meta.url);"), []);
  assert.deepEqual(reasons('const important = 1; reimport(x);'), []);
});

test('self-check: findUnsafeDom', () => {
  const rules = (text) => findUnsafeDom(text).map((h) => h.rule);
  assert.deepEqual(rules('el.innerHTML = x;'), ['innerHTML']);
  assert.deepEqual(rules('el.outerHTML = x; el.insertAdjacentHTML("beforeend", x);'), ['outerHTML', 'insertAdjacentHTML']);
  assert.deepEqual(rules('document.write(x); document . writeln(y)'), ['document.write', 'document.write']);
  assert.deepEqual(rules('range.createContextualFragment(x); new DOMParser()'), ['createContextualFragment', 'DOMParser']);
  assert.deepEqual(rules('eval("1"); new Function("return 1")'), ['eval', 'new Function']);
  assert.deepEqual(rules('setTimeout("run()", 5); setInterval(`x`, 5)'), ['setTimeout with a string', 'setTimeout with a string']);
  assert.deepEqual(rules("el.setAttribute('style', 'color: red')"), ['style attribute']);
  assert.deepEqual(rules('<iframe srcdoc="x">'), ['srcdoc']);
  assert.equal(findUnsafeDom('a\nb\nel.innerHTML = 1')[0].line, 3);
  // Safe code passes.
  assert.deepEqual(rules('el.textContent = x; el.appendChild(doc.createTextNode(x)); setTimeout(fn, 50);'), []);
  assert.deepEqual(rules('const evaluate = 1; medieval(2); obj.eval(3); retrieval = 4;'), []);
  assert.deepEqual(rules('el.setAttribute("class", "a"); const writer = document.writer;'), []);
});

test('self-check: findAnalytics', () => {
  const rules = (text) => findAnalytics(text).map((h) => h.rule);
  assert.deepEqual(rules('<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>'), ['googletagmanager', 'gtag']);
  assert.deepEqual(rules('window.dataLayer = []; gtag("js", new Date());'), ['gtag', 'other tracker']);
  assert.deepEqual(rules('<script defer src="https://plausible.io/js/script.js">'), ['plausible']);
  assert.deepEqual(rules('var _paq = []; // Matomo'), ['matomo', 'matomo']);
  assert.deepEqual(rules('hotjar mixpanel google-analytics cdn.segment.com'), ['google-analytics', 'segment', 'hotjar', 'mixpanel']);
  assert.equal(findAnalytics('\n\nHotjar')[0].line, 3);
  // Ordinary words must pass.
  assert.deepEqual(rules('A plausible value. A path segment. Data analytics is not used.'), []);
});

test('self-check: findExternalUrls', () => {
  const urls = (text) => findExternalUrls(text).map((h) => h.url);
  assert.deepEqual(urls('fetch("https://api.example.com/x")'), ['https://api.example.com/x']);
  assert.deepEqual(urls("a { background: url('http://example.com/a.png') }"), ['http://example.com/a.png']);
  assert.deepEqual(urls('<link href="//cdn.example.com/a.css">'), ['//cdn.example.com/a.css']);
  assert.deepEqual(urls('@import url(//fonts.example.com/css);'), ['//fonts.example.com/css']);
  assert.equal(findExternalUrls('\nhttp://x.example/')[0].line, 2);
  // Namespaces, relative URLs and a documented link pass.
  assert.deepEqual(urls("document.createElementNS('http://www.w3.org/2000/svg', 'svg')"), []);
  assert.deepEqual(urls('<a href="./data/records.json">'), []);
  assert.deepEqual(urls('const re = /^https?:\\/\\//;'), []);
  assert.deepEqual(
    findExternalUrls('See https://github.com/yuhui2022/archivekit for the code', ['https://github.com/yuhui2022/archivekit']),
    [],
  );
});

test('self-check: scanFiles skips binary files and reports file:line', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'archivekit-scan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'bad.mjs'), "// ok\nimport x from 'pkg';\n");
  writeFileSync(path.join(dir, 'binary.bin'), Buffer.from([0x00, 0x69, 0x6d, 0x70]));
  const problems = scanFiles(['bad.mjs', 'binary.bin'], findForbiddenImports, dir);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].startsWith('bad.mjs:2: '), problems[0]);
});

// ---------------------------------------------------------------------------
// 8. Landing page (Requirements 8.4, 8.6, task 1.7)
// ---------------------------------------------------------------------------

/** Tags in an HTML text, as `{ name, attrs: Map, line }`. Comments are blanked first. */
function parseTags(html) {
  const text = html.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
  const tags = [];
  for (const m of text.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attrs = new Map();
    for (const a of m[2].matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs.set(a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? '');
    }
    tags.push({ name: m[1].toLowerCase(), attrs, line: lineOf(text, m.index) });
  }
  return tags;
}

const REFERENCE_ATTRIBUTES = ['src', 'href', 'srcset', 'action', 'formaction', 'data', 'poster', 'xlink:href'];

/** Problems that make a hand-written page unsafe under the strict policy (8.6, 14.4). */
function findLandingPageProblems(html, allowedLinks = LANDING_PAGE_ALLOWED_LINKS) {
  const problems = [];
  for (const tag of parseTags(html)) {
    const where = `line ${tag.line} <${tag.name}>`;
    if (tag.name === 'script') problems.push(`${where}: script element`);
    if (tag.name === 'style') problems.push(`${where}: style element`);
    if (tag.name === 'base') problems.push(`${where}: base element changes relative links`);
    if (tag.attrs.has('style')) problems.push(`${where}: style attribute`);
    for (const name of tag.attrs.keys()) {
      if (/^on/.test(name)) problems.push(`${where}: event handler attribute "${name}"`);
    }
    for (const name of REFERENCE_ATTRIBUTES) {
      if (!tag.attrs.has(name)) continue;
      const value = tag.attrs.get(name).trim();
      if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) {
        const isLink = tag.name === 'a' && name === 'href' && allowedLinks.includes(value);
        // The empty icon `data:,` stops the browser from asking for /favicon.ico. Same rule as the app shell.
        const isEmptyIcon = tag.name === 'link' && name === 'href' && value === 'data:,' && /(^|\s)icon(\s|$)/i.test(tag.attrs.get('rel') ?? '');
        const allowed = isLink || isEmptyIcon;
        if (!allowed) problems.push(`${where}: external reference ${name}="${value}"`);
      } else if (value.startsWith('/')) {
        problems.push(`${where}: absolute path ${name}="${value}" breaks sub-path hosting`);
      }
    }
  }
  for (const hit of findExternalUrls(html, allowedLinks)) problems.push(`line ${hit.line}: external URL ${hit.url}`);
  return problems;
}

/** Problems with the document basics: language, charset, viewport, title, landmarks. */
function findLandingPageBasicsProblems(html) {
  const problems = [];
  const tags = parseTags(html);
  const first = (name) => tags.find((t) => t.name === name);
  if (!/^\s*<!doctype html>/i.test(html)) problems.push('missing <!DOCTYPE html>');
  if (first('html')?.attrs.get('lang') !== 'en') problems.push('<html> needs lang="en"');
  if (!tags.some((t) => t.name === 'meta' && /^utf-8$/i.test(t.attrs.get('charset') ?? ''))) {
    problems.push('missing <meta charset="utf-8">');
  }
  if (!tags.some((t) => t.name === 'meta' && t.attrs.get('name') === 'viewport')) problems.push('missing viewport meta');
  if (!/<title>\s*\S[^<]*<\/title>/i.test(html)) problems.push('missing or empty <title>');
  // Without an icon link the browser requests /favicon.ico from the site root and gets a 404.
  if (!tags.some((t) => t.name === 'link' && /(^|\s)icon(\s|$)/i.test(t.attrs.get('rel') ?? '') && t.attrs.get('href') === 'data:,')) {
    problems.push('missing <link rel="icon" href="data:,">');
  }
  if (tags.filter((t) => t.name === 'main').length !== 1) problems.push('needs exactly one <main>');
  if (tags.filter((t) => t.name === 'h1').length !== 1) problems.push('needs exactly one <h1>');
  if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(html)) problems.push('contains CJK characters (English only)');
  return problems;
}

/** The `href` values of the `<a>` elements. */
const anchorHrefs = (html) => parseTags(html).filter((t) => t.name === 'a' && t.attrs.has('href')).map((t) => t.attrs.get('href'));

test('landing page: document basics (language, charset, viewport, title, landmarks)', () => {
  assert.deepEqual(findLandingPageBasicsProblems(readFileSync(abs('index.html'), 'utf8')), []);
});

test('landing page: no script, style, external resource or absolute path', () => {
  assert.deepEqual(findLandingPageProblems(readFileSync(abs('index.html'), 'utf8')), []);
});

test('landing page: links to both apps with the dist path, and each source folder exists in apps/', () => {
  const hrefs = anchorHrefs(readFileSync(abs('index.html'), 'utf8'));
  for (const id of APP_IDS) {
    // Link path matches the built layout dist/apps/<id>/ (design 5.1), once and only once.
    assert.equal(hrefs.filter((h) => h === distAppPath(id)).length, 1, `index.html needs exactly one link to ${distAppPath(id)}`);
    // The source folder exists, so the build can create that dist folder.
    assert.ok(isDirectory(`apps/${id}`), `apps/${id}/ is missing`);
    assert.ok(isFile(`apps/${id}/data.csv`), `apps/${id}/data.csv is missing`);
  }
});

test('landing page: every relative link points into apps/ at a folder that exists', () => {
  const relative = anchorHrefs(readFileSync(abs('index.html'), 'utf8')).filter((h) => !/^[a-z][a-z0-9+.-]*:/i.test(h));
  assert.ok(relative.length >= APP_IDS.length);
  for (const href of relative) {
    const m = /^apps\/([^/]+)\/$/.exec(href);
    assert.ok(m, `unexpected relative link "${href}". Expected apps/<id>/`);
    assert.ok(isDirectory(`apps/${m[1]}`), `apps/${m[1]}/ does not exist`);
  }
});

test('landing page: links to the repository, and that is the only external link', () => {
  const external = anchorHrefs(readFileSync(abs('index.html'), 'utf8')).filter((h) => /^[a-z][a-z0-9+.-]*:/i.test(h));
  assert.deepEqual(external, LANDING_PAGE_ALLOWED_LINKS);
});

test('self-check: findLandingPageProblems', () => {
  const bad = (html) => findLandingPageProblems(html).length;
  const ok = '<a href="apps/x/">x</a> <a href="https://github.com/yuhui2022/archivekit">repo</a> <a href="#top">top</a>';
  assert.equal(bad(ok), 0);
  assert.equal(bad('<script>1</script>'), 1);
  assert.equal(bad('<script src="a.js"></script>'), 1);
  assert.equal(bad('<style>p{}</style>'), 1);
  assert.equal(bad('<p style="color:red">x</p>'), 1);
  assert.equal(bad('<a onclick="x()" href="apps/x/">x</a>'), 1);
  assert.equal(bad('<base href="apps/">'), 1);
  assert.equal(bad('<a href="/apps/x/">x</a>'), 1);
  assert.equal(bad('<a href="//example.com/">x</a>') >= 1, true);
  assert.equal(bad('<a href="mailto:a@example.com">x</a>'), 1);
  // The repository URL is allowed in <a href> only.
  assert.equal(bad('<link rel="stylesheet" href="https://github.com/yuhui2022/archivekit">') >= 1, true);
  assert.equal(bad('<img src="https://github.com/yuhui2022/archivekit">') >= 1, true);
  assert.equal(bad('<a href="https://example.com/">x</a>') >= 1, true);
  assert.equal(bad('<p>See https://example.com/ here</p>'), 1);
  assert.equal(bad('<!-- <script>1</script> --><p>ok</p>'), 0);
  // Only the empty icon may be a non-http reference in a <link>.
  assert.equal(bad('<link rel="icon" href="data:,">'), 0);
  assert.equal(bad('<link rel="shortcut icon" href="data:,">'), 0);
  assert.equal(bad('<link rel="icon" href="data:image/png;base64,AAAA">'), 1);
  assert.equal(bad('<link rel="stylesheet" href="data:,">'), 1);
  assert.equal(bad('<link rel="icon" href="/favicon.ico">'), 1);
  assert.equal(bad('<link rel="icon" href="https://example.com/i.ico">') >= 1, true);
  assert.equal(bad('<a href="data:,">x</a>'), 1);
});

test('self-check: findLandingPageBasicsProblems', () => {
  const good =
    '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<link rel="icon" href="data:,"><title>T</title></head><body><main><h1>H</h1></main></body></html>';
  assert.deepEqual(findLandingPageBasicsProblems(good), []);
  assert.equal(findLandingPageBasicsProblems(good.replace('<link rel="icon" href="data:,">', '')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('href="data:,"', 'href="icon.ico"')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('rel="icon"', 'rel="stylesheet"')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace(' lang="en"', '')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('<meta charset="utf-8">', '')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace(/<meta name="viewport"[^>]*>/, '')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('<title>T</title>', '<title> </title>')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('<main>', '<div>').replace('</main>', '</div>')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('<h1>H</h1>', '')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('>H<', '>\u4E2D<')).length, 1);
  assert.equal(findLandingPageBasicsProblems(good.replace('<!DOCTYPE html>', '')).length, 1);
});

// ---------------------------------------------------------------------------
// 8. CI workflow (task 1.8, requirement 14.3, design section 7)
// ---------------------------------------------------------------------------

const WORKFLOW_FILE = '.github/workflows/pages.yml';

// The workflow is plain YAML and this repository has no YAML parser (no new dependency),
// so the checks are textual. They look at the job named in `job` and nothing else.
function workflowJobBlock(text, job) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l === `  ${job}:`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^ {2}\S/.test(lines[i]) || /^\S/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

function findWorkflowProblems(text) {
  const problems = [];
  if (!/^on:\s*$/m.test(text) || !/^ {2}push:\s*$/m.test(text) || !/branches:\s*\[main\]/.test(text)) {
    problems.push('the workflow must run on push to main');
  }
  if (!/^ {2}workflow_dispatch:/m.test(text)) problems.push('the workflow must allow workflow_dispatch');
  const test = workflowJobBlock(text, 'test');
  const deploy = workflowJobBlock(text, 'deploy');
  if (test === null) problems.push('job "test" is missing');
  if (deploy === null) problems.push('job "deploy" is missing');
  if (test !== null) {
    for (const step of ['npm ci', 'npm test', 'npm run build']) {
      if (!new RegExp(`run:\\s*${step}\\s*$`, 'm').test(test)) problems.push(`job "test" lacks "run: ${step}"`);
    }
  }
  if (deploy !== null) {
    if (!/^ {4}needs:\s*test\s*$/m.test(deploy)) problems.push('job "deploy" must have "needs: test"');
    if (!/^ {6}pages:\s*write\s*$/m.test(deploy)) problems.push('job "deploy" lacks "pages: write"');
    if (!/^ {6}id-token:\s*write\s*$/m.test(deploy)) problems.push('job "deploy" lacks "id-token: write"');
    if (!/uses:\s*actions\/upload-pages-artifact@/.test(deploy)) problems.push('job "deploy" lacks upload-pages-artifact');
    if (!/uses:\s*actions\/deploy-pages@/.test(deploy)) problems.push('job "deploy" lacks deploy-pages');
  }
  // Write permissions belong to the deploy job only.
  if (test !== null && /:\s*write\b/.test(test)) problems.push('job "test" must not have write permissions');
  const topLevel = text.split(/^jobs:/m)[0];
  if (/:\s*write\b/.test(topLevel)) problems.push('top-level permissions must not grant write access');
  // Only first-party actions, each pinned to a version.
  for (const m of text.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)) {
    if (!/^actions\/[\w.-]+@\S+$/.test(m[1])) problems.push(`action "${m[1]}" is not an actions/* action with a version`);
  }
  if (/\$\{\{\s*secrets\./.test(text)) problems.push('the workflow must not read secrets');
  return problems;
}

test('workflow: pages.yml runs the tests before it deploys, with the required permissions', () => {
  assert.ok(isFile(WORKFLOW_FILE), `${WORKFLOW_FILE} is missing`);
  assert.deepEqual(findWorkflowProblems(readText(WORKFLOW_FILE)), []);
});

test('self-check: findWorkflowProblems', () => {
  const good = readText(WORKFLOW_FILE).replace(/\r\n/g, '\n');
  assert.deepEqual(findWorkflowProblems(good), []);
  const count = (text) => findWorkflowProblems(text).length;
  assert.ok(count(good.replace('    needs: test\n', '')) >= 1);
  assert.ok(count(good.replace('      pages: write\n', '')) >= 1);
  assert.ok(count(good.replace('      id-token: write\n', '')) >= 1);
  assert.ok(count(good.replace('      - run: npm test\n', '')) >= 1);
  assert.ok(count(good.replace('actions/deploy-pages@v5', 'someone/deploy@v1')) >= 1);
  assert.ok(count(good.replace('actions/checkout@v7', 'actions/checkout')) >= 1);
  assert.ok(count(good.replace('permissions:\n  contents: read', 'permissions:\n  contents: write')) >= 1);
  assert.ok(count(`${good}\n# ` + '${{ secrets.TOKEN }}') >= 1);
  assert.ok(count('') >= 1);
});

// ---------------------------------------------------------------------------
// 9. README rules (task 5.6; requirements 10.5, 13.5, 15.6, 15.7)
// ---------------------------------------------------------------------------

/** The two citation strings, as `.kiro/steering/citations.md` holds them (one fenced block under each heading). */
function citationsFromSteering(text) {
  const block = (heading) => {
    const match = new RegExp(`## ${heading}\\s+\`\`\`\\r?\\n([^\\r\\n]+)\\r?\\n\`\`\``).exec(text);
    return match ? match[1] : null;
  }
  return { broadcast: block('Broadcast 1965'), ming: block('Ming Print Index') };
}

/** The two sentences that must never be written (steering citations.md, design 10.2). Whitespace and case are ignored. */
const BANNED_SENTENCES = ['MIT covers everything', 'no licence is claimed for either dataset'];
function findBannedSentences(text) {
  const flat = text.replace(/\s+/g, ' ').toLowerCase();
  return BANNED_SENTENCES.filter((sentence) => flat.includes(sentence.toLowerCase()));
}

/** The part of the README under the licence statement that starts with `startsWith`, up to the next statement or heading. */
function licenceStatement(readme, startsWith) {
  const start = readme.indexOf(startsWith);
  if (start === -1) return null;
  const rest = readme.slice(start + startsWith.length);
  const end = rest.search(/\n\d\. \*\*|\n#{1,6} |\nEach citation/);
  return startsWith + (end === -1 ? rest : rest.slice(0, end));
}

/** Everything the README must say about licences. Returns a list of problems. */
function licenceProblems(readme, citations) {
  const problems = [];
  const code = 'Code in this repository is MIT licensed. MIT covers the code only, not the data.';
  if (!readme.includes(code)) problems.push(`missing the code statement: "${code}"`);
  const broadcast = licenceStatement(readme, '2. **Broadcast 1965 data.**');
  if (broadcast === null) problems.push('missing the Broadcast 1965 data statement');
  else {
    if (!broadcast.includes(citations.broadcast)) problems.push('the Broadcast statement does not hold the Broadcast citation');
    if (!/public domain/.test(broadcast)) problems.push('the Broadcast statement lost the phrase "public domain"');
  }
  const ming = licenceStatement(readme, '3. **Ming Print Index data.**');
  if (ming === null) problems.push('missing the Ming Print Index data statement');
  else {
    if (!ming.includes(citations.ming)) problems.push('the Ming statement does not hold the Ming citation');
    const claim = 'It says nothing about licence or public domain, and no licence is claimed for the source book.';
    if (!ming.includes(claim)) problems.push(`the Ming statement lost: "${claim}"`);
    const withoutDenial = ming.replace(claim, '').replace(citations.ming, '');
    if (/public domain|licensed|released|creative commons|\bcc[- ]by\b/i.test(withoutDenial)) {
      problems.push('the Ming statement describes the data or the book as public domain or under a licence');
    }
  }
  return problems;
}

/** The build command and the Node note (requirement 13.5). */
function buildNoteProblems(readme) {
  const problems = [];
  if (!readme.includes('npm run build')) problems.push('missing the build command `npm run build`');
  if (!/you need Node\.js 22 or later/.test(readme)) problems.push('missing: building needs Node.js 22 or later');
  if (!/you need no Node\.js at all/.test(readme)) problems.push('missing: viewing or hosting the built site needs no Node.js');
  return problems;
}

/** Relative links in a Markdown text that do not point at a file or folder. `exists` takes a path from the repository root. */
function brokenRelativeLinks(markdown, exists) {
  const broken = [];
  for (const match of markdown.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)) {
    const target = decodeURIComponent(match[1].split('#')[0]).replace(/\/$/, '');
    if (target !== '' && !exists(target)) broken.push(match[1]);
  }
  return broken;
}

const CITATIONS = citationsFromSteering(readText('.kiro/steering/citations.md'));
const README = isFile('README.md') ? readText('README.md') : null;

test('readme: the two citation strings are read from the steering file', () => {
  assert.equal(
    CITATIONS.broadcast,
    'Source: FBIS, Broadcasting Stations of the World 1965, Part I \u2014 data as of 1 March 1965. U.S. government publication, public domain.',
  );
  assert.equal(
    CITATIONS.ming,
    'Source: \u300A\u5168\u660E\u5206\u7701\u5206\u53BF\u523B\u4E66\u8003\u300B (published bibliography of Ming-dynasty imprints), pinyin title index.',
  );
});

test('readme: it exists and holds both citation strings verbatim', () => {
  assert.ok(README !== null, 'README.md is missing');
  assert.ok(README.includes(CITATIONS.broadcast), 'the Broadcast 1965 citation is missing or changed');
  assert.ok(README.includes(CITATIONS.ming), 'the Ming Print Index citation is missing or changed');
});

for (const id of APP_IDS) {
  test(`readme: the citation in apps/${id}/archive.config.json is the steering string, character for character`, () => {
    const config = JSON.parse(readText(`apps/${id}/archive.config.json`));
    const expected = id === 'broadcast-1965' ? CITATIONS.broadcast : CITATIONS.ming;
    assert.equal(config.source.citation, expected);
  });
}

test('readme: the three licence statements are there, kept separate, and the Ming one claims nothing', () => {
  assert.deepEqual(licenceProblems(README ?? '', CITATIONS), []);
});

test('readme: the banned sentences are not in the README or in any tracked source, doc or test file', () => {
  assert.ok(README !== null);
  assert.deepEqual(findBannedSentences(README), []);
  // The steering file, the specs and this file name the sentences in order to forbid them.
  const mayQuote = (file) => file === 'tests/repo-rules.test.mjs' || file === '.kiro/steering/citations.md' || file.startsWith('.kiro/specs/');
  const textFile = /\.(md|mjs|js|json|html|css|yml|yaml|txt)$/i;
  const found = [];
  for (const file of git(['ls-files']).split('\n').filter(Boolean)) {
    if (mayQuote(file) || !textFile.test(file) || !isFile(file)) continue;
    const text = readText(file);
    if (text !== null && findBannedSentences(text).length > 0) found.push(file);
  }
  assert.deepEqual(found, []);
});

test('readme: the build command and the Node note are there', () => {
  assert.deepEqual(buildNoteProblems(README ?? ''), []);
});

test('readme: a planned download of the filtered results is not described, and the limit is stated', () => {
  assert.ok(README !== null);
  assert.ok(!/\bexport/i.test(README), 'the README must not describe an export');
  assert.ok(/filtered results cannot be downloaded/i.test(README));
  assert.ok(/The original CSV can/.test(README));
});

test('readme: the live addresses are the three lowercase Pages addresses, and the repository address', () => {
  assert.ok(README !== null);
  for (const url of [
    'https://yuhui2022.github.io/archivekit/',
    'https://yuhui2022.github.io/archivekit/apps/broadcast-1965/',
    'https://yuhui2022.github.io/archivekit/apps/ming-print-index/',
    'https://github.com/yuhui2022/archivekit',
  ]) {
    assert.ok(README.includes(url), `missing ${url}`);
  }
  for (const [url] of README.matchAll(/https?:\/\/[^\s)>`]*(?:github\.io|github\.com)[^\s)>`]*/g)) {
    assert.equal(url, url.toLowerCase(), `${url} has capital letters`);
  }
});

test('readme: every relative link points at a file or a folder that exists', () => {
  assert.ok(README !== null);
  assert.deepEqual(brokenRelativeLinks(README, (rel) => isFile(rel) || isDirectory(rel)), []);
});

test('readme: it lists every spec, steering file and hook that is in the repository', () => {
  assert.ok(README !== null);
  for (const spec of readdirSync(abs('.kiro/specs'), { withFileTypes: true }).filter((e) => e.isDirectory())) {
    assert.ok(README.includes(`.kiro/specs/${spec.name}/`), `the spec ${spec.name} is not in the README`);
  }
  for (const file of readdirSync(abs('.kiro/steering')).filter((f) => f.endsWith('.md'))) {
    assert.ok(README.includes(`.kiro/steering/${file}`), `the steering file ${file} is not in the README`);
  }
  for (const file of readdirSync(abs('.kiro/hooks')).filter((f) => f.endsWith('.json'))) {
    assert.ok(README.includes(`.kiro/hooks/${file}`), `the hook ${file} is not in the README`);
  }
});

test('readme: no placeholder was left in it', () => {
  assert.ok(README !== null);
  assert.ok(!/\b[A-Z]{2,}(?:_[A-Z]+)+\b/.test(README), 'an UPPER_CASE_PLACEHOLDER is left in the README');
  assert.ok(!/\b(TODO|TBD|FIXME|lorem ipsum)\b/i.test(README));
});

test('readme: it says plainly what is not tested for Ming Print Index and for speed', () => {
  assert.ok(README !== null);
  assert.match(README, /Ming Print Index has no automated integrity test and no automated browser test/);
  assert.match(README, /no automated latency test yet/);
});

test('self-check: the README helpers notice what they are meant to notice', () => {
  const good = [
    'Node: To run the build you need Node.js 22 or later. To view or host it you need no Node.js at all. `npm run build`.',
  ].join('\n');
  assert.deepEqual(buildNoteProblems(good), []);
  assert.equal(buildNoteProblems('npm run build').length, 2);
  assert.equal(buildNoteProblems('you need Node.js 22 or later, and you need no Node.js at all').length, 1);

  assert.deepEqual(findBannedSentences('Fine.'), []);
  assert.deepEqual(findBannedSentences('So MIT  covers\neverything here'), ['MIT covers everything']);
  assert.deepEqual(findBannedSentences('No licence is claimed for either dataset.'), ['no licence is claimed for either dataset']);
  assert.deepEqual(findBannedSentences('MIT covers the code only, not the data.'), []);

  const cites = { broadcast: 'Source: B, public domain.', ming: 'Source: M.' };
  const readme = [
    'Code in this repository is MIT licensed. MIT covers the code only, not the data.',
    '',
    '2. **Broadcast 1965 data.** It uses this citation:',
    '',
    '   > Source: B, public domain.',
    '',
    '3. **Ming Print Index data.** It uses this citation. It says nothing about licence or public domain, and no licence is claimed for the source book.',
    '',
    '   > Source: M.',
    '',
    'Each citation is shown.',
  ].join('\n');
  assert.deepEqual(licenceProblems(readme, cites), []);
  assert.ok(licenceProblems(readme.replace('MIT covers the code only, not the data.', ''), cites).length >= 1);
  assert.ok(licenceProblems(readme.replace('> Source: B, public domain.', '> Source: B.'), cites).length >= 1);
  assert.ok(licenceProblems(readme.replace('3. **Ming Print Index data.** It uses', '3. **Ming Print Index data.** The data is public domain. It uses'), cites).length >= 1);
  assert.ok(licenceProblems(readme.replace('and no licence is claimed for the source book', 'and it is fine'), cites).length >= 1);
  assert.ok(licenceProblems(readme.replace('3. **Ming Print Index data.**', '3. **Ming**'), cites).length >= 1);

  assert.deepEqual(brokenRelativeLinks('[a](x/y.md) [b](https://e.com) [c](#top) [d](z/)', (p) => p === 'x/y.md' || p === 'z'), []);
  assert.deepEqual(brokenRelativeLinks('[a](nope.md#part) [b](ok.md)', (p) => p === 'ok.md'), ['nope.md#part']);

  assert.deepEqual(citationsFromSteering('## Broadcast 1965\n\n```\nX\n```\n\n## Ming Print Index\n\n```\nY\n```\n'), { broadcast: 'X', ming: 'Y' });
});

// ---------------------------------------------------------------------------
// 10. Rules added by later tasks go below this line
// ---------------------------------------------------------------------------
// Task 5.3: dist/ has no node_modules, package.json or csv-parse.
