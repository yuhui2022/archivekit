import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCjk, lintLanguage, maskBackticks, run } from '../build/lint-lang.mjs';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const tmpRoots = [];

after(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

const CITATION = 'Source: 《全明分省分县刻书考》 (published bibliography), pinyin title index.';

/** Write `files` (relative path -> text) into a fresh temporary repository root. */
function makeRoot(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'archivekit-lang-'));
  tmpRoots.push(root);
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

function config(overrides = {}) {
  return JSON.stringify({
    id: 'sample',
    title: 'Sample',
    description: 'An English description.',
    source: { csv: 'data.csv', citation: CITATION },
    ui: { searchPlaceholder: 'Search titles' },
    columns: [
      { header: '书名', key: 'title', label: 'Title', type: 'text', role: 'title' },
      { header: '来源', key: 'source', label: 'Source', type: 'category', glosses: { 轉寫: 'Transcription' } },
    ],
    qualityNotes: [{ about: 'title', text: '一个说明 in a quality note.' }],
    ...overrides,
  });
}

function runLint(root) {
  const out = [];
  const err = [];
  const code = run(['--root', root], { out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

// ---- the passing fixture ----

const passingFiles = {
  'shared/build/tool.mjs': '// English only.\nexport const a = 1;\n',
  'shared/runtime/page.html': '<p>Hello</p>\n',
  'shared/test/uses-chinese.test.mjs': "const x = '书名';\n", // exempt: shared/test/
  'README.md': [
    '# Sample',
    'Inline `书名` is fine, and so is a double-tick ``刻书者`` span.',
    '',
    '```',
    '书名拼音',
    '```',
    '',
    CITATION,
    '',
  ].join('\n'),
  '.kiro/steering/note.md': 'The header `来源` is original.\n',
  '.kiro/specs/spec/requirements.md': '拼音首字母 is quoted here.\n', // exempt
  'tests/data.test.mjs': "const x = '书名';\n", // exempt
  'apps/sample/data.csv': '书名,来源\n高季迪,轉寫\n',
  'apps/sample/archive.config.json': config(),
  'dist/page.html': '<p>书名</p>\n', // never scanned
  'node_modules/pkg/index.js': "// 书名\n", // never scanned
  '.git/info.txt': '书名\n', // never scanned
};

test('passing fixture: exit 0 with an ok line', () => {
  const root = makeRoot(passingFiles);
  const csvBefore = readFileSync(path.join(root, 'apps/sample/data.csv'));
  const result = runLint(root);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^ok: language check passed/);
  assert.equal(result.err, '');
  // read-only: the CSV is untouched
  assert.ok(readFileSync(path.join(root, 'apps/sample/data.csv')).equals(csvBefore));
});

// ---- the failing fixtures ----

test('failing fixture: CJK in shared/, README, steering and English config fields', () => {
  const root = makeRoot({
    ...passingFiles,
    'shared/runtime/bad.mjs': '// line one\nconst s = "x书";\n',
    'README.md': 'Plain text with 书名 outside backticks.\n',
    '.kiro/steering/bad.md': 'Unclosed `tick and 书名 here.\n',
    'apps/sample/archive.config.json': config({
      title: '示例',
      ui: { searchPlaceholder: '搜索' },
      columns: [
        { header: '书名', key: 'title', label: '书名', type: 'text', role: 'title' },
        { header: '来源', key: 'source', label: 'Source', type: 'category', glosses: { 轉寫: '轉寫' } },
      ],
    }),
  });
  const result = runLint(root);
  assert.equal(result.code, 1);
  assert.match(result.err, /shared\/runtime\/bad\.mjs:2:13 U\+4E66/);
  assert.match(result.err, /README\.md:1:17 U\+4E66/);
  assert.match(result.err, /\.kiro\/steering\/bad\.md:1:/);
  assert.match(result.err, /archive\.config\.json:title /);
  assert.match(result.err, /archive\.config\.json:ui\.searchPlaceholder /);
  assert.match(result.err, /archive\.config\.json:columns\[0\]\.label /);
  assert.match(result.err, /archive\.config\.json:columns\[1\]\.glosses\["/);
  // exempt places stay quiet
  assert.doesNotMatch(result.err, /^error: (shared\/test|\.kiro\/specs|tests|apps\/sample\/data\.csv|dist|node_modules|\.git)\//m);
  assert.match(result.err, /language check failed/);
});

test('failing fixture: a config that is not valid JSON is reported', () => {
  const root = makeRoot({ 'apps/broken/archive.config.json': '{ not json' });
  const result = lintLanguage(root);
  assert.equal(result.ok, false);
  assert.match(result.problems[0], /apps\/broken\/archive\.config\.json: cannot read as JSON/);
  assert.equal(runLint(root).code, 1);
});

test('exempt config fields do not fail: header, citation, quality note, gloss key', () => {
  const root = makeRoot({ 'apps/sample/archive.config.json': config() });
  assert.deepEqual(lintLanguage(root).violations, []);
});

// ---- helpers ----

test('maskBackticks hides inline spans and fenced blocks but keeps line numbers', () => {
  const text = 'a `书` b\n```js\n书\n```\n书 c\n';
  const masked = maskBackticks(text);
  assert.equal(masked.length, text.length);
  assert.deepEqual(findCjk(masked).map((h) => h.line), [5]);
});

test('maskBackticks leaves an unclosed span or fence visible', () => {
  assert.equal(findCjk(maskBackticks('open ` 书\n')).length, 1);
  assert.equal(findCjk(maskBackticks('```\n书\n')).length, 1);
  assert.equal(findCjk(maskBackticks('`a\n\n书`')).length, 1); // not across a blank line
});

test('findCjk covers the four ranges of design section 9', () => {
  for (const ch of ['\u3400', '\u9fff', '\uf900', '\ufaff', '\u3000', '\u303f', '\uff00', '\uffef']) {
    assert.equal(findCjk(`a${ch}b`).length, 1, `U+${ch.charCodeAt(0).toString(16)}`);
  }
  for (const ch of ['\u33ff', '\ua000', '\u2026', '\u2014', 'é', '\uf8ff', '\ufb00']) {
    assert.equal(findCjk(ch).length, 0, `U+${ch.charCodeAt(0).toString(16)}`);
  }
});

test('the real repository passes the language check', () => {
  const result = lintLanguage(REPO_ROOT);
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.problems, []);
});

test('lint-lang.mjs itself holds no CJK character', () => {
  const source = readFileSync(path.join(REPO_ROOT, 'shared/build/lint-lang.mjs'), 'utf8');
  assert.deepEqual(findCjk(source), []);
});

test('an unknown option exits with 2', () => {
  const err = [];
  assert.equal(run(['--nope'], { err: (l) => err.push(l) }), 2);
  assert.match(err.join('\n'), /Usage/);
});
