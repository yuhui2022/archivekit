// Language policy check (design section 9, requirement 15.5).
//
//   node shared/build/lint-lang.mjs [--root <dir>]
//
// Fails when CJK characters appear where only English is allowed:
//   1. any file in shared/ except shared/test/;
//   2. README.md and .kiro/steering/*.md, outside backtick spans (inline
//      spans and fenced blocks) and outside the exact source citation strings
//      that the app configs declare;
//   3. the config fields title, description, ui.*, columns[].label and
//      columns[].glosses values, in apps/<id>/archive.config.json.
//
// Exempt by design: data.csv (never read), config header values, citation,
// qualityNotes[].text, gloss keys, .kiro/specs/ and tests/.
//
// The scan is read-only. It never opens a CSV, and it never looks in dist/,
// node_modules/ or .git/.
//
// Exit codes: 0 clean, 1 violations found, 2 wrong command line.
// Build-time only. Nothing here is copied to the deployed site.
//
// This file holds no CJK characters. The ranges below are written as escapes.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('../..', import.meta.url));

// Design section 9: U+3400-9FFF, U+F900-FAFF, U+3000-303F, U+FF00-FFEF.
const CJK_ONE = /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
const SKIPPED_DIRS = new Set(['node_modules', '.git', 'dist']);
const MAX_PER_SOURCE = 10;

/**
 * Replace every character of `text` that sits inside a backtick span with a
 * space. Newlines stay, so line numbers do not change.
 *
 * Handles fenced blocks (a line of three or more backticks, closed by a line
 * with at least as many) and inline spans (a run of N backticks up to the next
 * run of exactly N, not across a blank line). An unclosed fence or span is not
 * masked, so a stray backtick cannot hide text.
 */
export function maskBackticks(text) {
  const chars = text.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (chars[k] !== '\n' && chars[k] !== '\r') chars[k] = ' ';
  };
  const runLength = (at) => {
    let n = 0;
    while (text[at + n] === '`') n++;
    return n;
  };
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '`') {
      i++;
      continue;
    }
    const n = runLength(i);

    // Fenced block: the run starts a line (up to 3 spaces of indent).
    const lineStart = text.lastIndexOf('\n', i - 1) + 1;
    if (n >= 3 && /^ {0,3}$/.test(text.slice(lineStart, i))) {
      const openEnd = text.indexOf('\n', i);
      const info = text.slice(i + n, openEnd === -1 ? text.length : openEnd);
      if (openEnd !== -1 && !info.includes('`')) {
        const closer = new RegExp(`^ {0,3}\`{${n},}[ \\t]*\\r?$`);
        let pos = openEnd + 1;
        let closedAt = -1;
        while (pos <= text.length) {
          const next = text.indexOf('\n', pos);
          const end = next === -1 ? text.length : next;
          if (closer.test(text.slice(pos, end))) {
            closedAt = end;
            break;
          }
          if (next === -1) break;
          pos = next + 1;
        }
        if (closedAt !== -1) {
          blank(i, closedAt);
          i = closedAt;
          continue;
        }
      }
    }

    // Inline span: up to the next run of exactly n backticks.
    let j = i + n;
    let close = -1;
    while (j < text.length) {
      if (text[j] === '`') {
        const m = runLength(j);
        if (m === n) {
          close = j;
          break;
        }
        j += m;
      } else {
        j++;
      }
    }
    if (close !== -1 && !/\n[ \t]*\r?\n/.test(text.slice(i, close))) {
      blank(i, close + n);
      i = close + n;
    } else {
      i += n;
    }
  }
  return chars.join('');
}

/** Every CJK character in `text`, with 1-based line and column. */
export function findCjk(text) {
  const found = [];
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') {
      line++;
      lineStart = i + 1;
    } else if (CJK_ONE.test(ch)) {
      found.push({ line, column: i - lineStart + 1, char: ch });
    }
  }
  return found;
}

const hex = (ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

/** All files under `dir`, in sorted order, as paths relative to `root` with "/" separators. */
function listFiles(root, dir, skip) {
  const files = [];
  const visit = (current) => {
    const entries = readdirSync(current, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (entry.isDirectory()) {
        if (SKIPPED_DIRS.has(entry.name) || skip(rel)) continue;
        visit(full);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  };
  if (existsSync(dir) && statSync(dir).isDirectory()) visit(dir);
  return files;
}

/** Read a file as text. Returns null for a binary file (one that holds a NUL byte). */
function readText(file) {
  const buffer = readFileSync(file);
  if (buffer.includes(0)) return null;
  return buffer.toString('utf8');
}

/** The config fields that must be English, as [json path, string] pairs. */
function englishConfigStrings(config) {
  const pairs = [];
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const walk = (value, at) => {
    if (typeof value === 'string') pairs.push([at, value]);
    else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${at}[${i}]`));
    else if (isObject(value)) for (const [k, v] of Object.entries(value)) walk(v, `${at}.${k}`);
  };
  if (!isObject(config)) return pairs;
  for (const name of ['title', 'description']) {
    if (typeof config[name] === 'string') pairs.push([name, config[name]]);
  }
  if ('ui' in config) walk(config.ui, 'ui');
  if (Array.isArray(config.columns)) {
    config.columns.forEach((col, i) => {
      if (!isObject(col)) return;
      if (typeof col.label === 'string') pairs.push([`columns[${i}].label`, col.label]);
      if (isObject(col.glosses)) {
        for (const [key, gloss] of Object.entries(col.glosses)) {
          if (typeof gloss === 'string') pairs.push([`columns[${i}].glosses[${JSON.stringify(key)}]`, gloss]);
        }
      }
    });
  }
  return pairs;
}

/**
 * Run the check on a repository root.
 * @param {string} root
 * @returns {{ ok: boolean, violations: { file: string, where: string, char: string, rule: string }[],
 *             problems: string[], filesChecked: number, fieldsChecked: number }}
 */
export function lintLanguage(root) {
  const violations = [];
  const problems = [];
  let filesChecked = 0;
  let fieldsChecked = 0;

  // Config files first: they give the citation strings that markdown may quote.
  const appsDir = path.join(root, 'apps');
  const configs = [];
  if (existsSync(appsDir)) {
    const appFolders = readdirSync(appsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    for (const name of appFolders) {
      const file = path.join(appsDir, name, 'archive.config.json');
      if (!existsSync(file)) continue;
      const rel = `apps/${name}/archive.config.json`;
      try {
        configs.push({ rel, config: JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) });
      } catch (error) {
        problems.push(`${rel}: cannot read as JSON (${error.message})`);
      }
    }
  }
  const citations = [];
  for (const { config } of configs) {
    const c = config?.source?.citation;
    if (typeof c === 'string' && c.length > 0) citations.push(c);
  }

  // 1. shared/ except shared/test/
  const sharedDir = path.join(root, 'shared');
  for (const rel of listFiles(root, sharedDir, (r) => r === 'shared/test')) {
    const text = readText(path.join(root, rel));
    if (text === null) continue;
    filesChecked++;
    for (const hit of findCjk(text)) {
      violations.push({
        file: rel, where: `${hit.line}:${hit.column}`, char: hit.char,
        rule: 'shared/ must hold no CJK outside shared/test/',
      });
    }
  }

  // 2. README.md and .kiro/steering/*.md, outside backtick spans and citation strings
  const markdown = ['README.md'];
  const steeringDir = path.join(root, '.kiro', 'steering');
  if (existsSync(steeringDir)) {
    for (const rel of listFiles(root, steeringDir, () => true)) {
      if (rel.endsWith('.md')) markdown.push(rel);
    }
  }
  for (const rel of markdown) {
    const full = path.join(root, rel);
    if (!existsSync(full)) continue;
    let text = readText(full);
    if (text === null) continue;
    filesChecked++;
    for (const citation of citations) text = text.split(citation).join(' '.repeat(citation.length));
    for (const hit of findCjk(maskBackticks(text))) {
      violations.push({
        file: rel, where: `${hit.line}:${hit.column}`, char: hit.char,
        rule: 'CJK allowed only inside backticks or in an exact config citation',
      });
    }
  }

  // 3. English config fields
  for (const { rel, config } of configs) {
    filesChecked++;
    for (const [at, value] of englishConfigStrings(config)) {
      fieldsChecked++;
      const first = findCjk(value)[0];
      if (first) {
        violations.push({
          file: rel, where: at, char: first.char,
          rule: 'this config field must be English',
        });
      }
    }
  }

  return { ok: violations.length === 0 && problems.length === 0, violations, problems, filesChecked, fieldsChecked };
}

const USAGE = 'Usage: node shared/build/lint-lang.mjs [--root <dir>]';

/**
 * Run the CLI. Returns the exit code.
 * @param {string[]} argv
 * @param {{ cwd?: string, out?: (line: string) => void, err?: (line: string) => void }} [io]
 */
export function run(argv, io = {}) {
  const cwd = io.cwd ?? process.cwd();
  const out = io.out ?? ((line) => process.stdout.write(`${line}\n`));
  const err = io.err ?? ((line) => process.stderr.write(`${line}\n`));

  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) {
      root = path.resolve(cwd, argv[++i]);
    } else {
      err(`error: unknown or incomplete option ${JSON.stringify(argv[i])}`);
      err(USAGE);
      return 2;
    }
  }

  const result = lintLanguage(root);
  if (result.ok) {
    out(`ok: language check passed (${result.filesChecked} files, ${result.fieldsChecked} config fields)`);
    return 0;
  }

  for (const problem of result.problems) err(`error: ${problem}`);
  const shown = new Map();
  for (const v of result.violations) {
    const key = v.file;
    const count = (shown.get(key) ?? 0) + 1;
    shown.set(key, count);
    if (count <= MAX_PER_SOURCE) {
      err(`error: ${v.file}:${v.where} ${hex(v.char)} "${v.char}" (${v.rule})`);
    } else if (count === MAX_PER_SOURCE + 1) {
      err(`error: ${v.file}: more CJK characters not listed`);
    }
  }
  err(`language check failed: ${result.violations.length} CJK character(s), ${result.problems.length} unreadable config(s)`);
  return 1;
}

// Run when started as `node shared/build/lint-lang.mjs`, not when imported by a test.
const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = run(process.argv.slice(2));
}
