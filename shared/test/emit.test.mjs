import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../build/cli.mjs';
import { BuildError, canonicalConfig, emitApp, emitRoot, escapeHtml, prepareApp, renderShell } from '../build/emit.mjs';
import { readRfc4180 } from './helpers/rfc4180.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/site/', import.meta.url));

const temps = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

// A fresh empty temp folder.
function tempDir() {
  const dir = mkdtempSync(path.join(tmpdir(), 'archivekit-emit-'));
  temps.push(dir);
  return dir;
}

// A temp copy of the fixture site (bytes copied unchanged), for tests that change it.
function siteCopy() {
  const dir = tempDir();
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Run the CLI and capture its output.
function cli(args, cwd = tempDir()) {
  const out = [];
  const err = [];
  const code = run(args, { cwd, out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

// Map of relative path -> SHA-256 for every file under `dir`, in code-unit order.
function treeHashes(dir, prefix = '') {
  const result = {};
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of entries) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(result, treeHashes(path.join(dir, entry.name), `${rel}/`));
    else result[rel] = sha256(readFileSync(path.join(dir, entry.name)));
  }
  return result;
}

const buildFixture = (root, out) => cli(['build', '--root', root, '--out', out]);

// Change the fixture config in a temp copy.
function editConfig(root, change) {
  const file = path.join(root, 'apps', 'sample', 'archive.config.json');
  const config = readJson(file);
  change(config);
  writeFileSync(file, JSON.stringify(config, null, 2));
}

// ---- output and determinism ----

test('emit: the fixture builds, and a second build gives byte-identical files', () => {
  const a = tempDir();
  const b = tempDir();
  const first = buildFixture(FIXTURE, a);
  assert.equal(first.code, 0, first.err);
  assert.equal(buildFixture(FIXTURE, b).code, 0);
  assert.deepEqual(treeHashes(a), treeHashes(b));
  // Building again into the same folder changes nothing either.
  assert.equal(buildFixture(FIXTURE, a).code, 0);
  assert.deepEqual(treeHashes(a), treeHashes(b));
});

test('emit: the output layout matches the design', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  assert.deepEqual(Object.keys(treeHashes(out)), [
    '.nojekyll',
    'apps/sample/assets/app.mjs',
    'apps/sample/assets/archive.css',
    'apps/sample/assets/views/list.mjs',
    'apps/sample/data/meta.json',
    'apps/sample/data/records.json',
    'apps/sample/data/sample.csv',
    'apps/sample/index.html',
    'index.html',
  ]);
  assert.equal(readFileSync(path.join(out, '.nojekyll')).length, 0);
});

test('emit: dist/<id>.csv is byte-identical to the source', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const source = readFileSync(path.join(FIXTURE, 'apps', 'sample', 'data.csv'));
  const copy = readFileSync(path.join(out, 'apps', 'sample', 'data', 'sample.csv'));
  assert.ok(source.equals(copy));
  assert.deepEqual([...copy.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'the BOM of the source is kept');
});

test('emit: assets are the runtime files copied unchanged, and the landing page is copied unchanged', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const runtime = path.join(FIXTURE, 'shared', 'runtime');
  for (const rel of ['app.mjs', 'archive.css', 'views/list.mjs']) {
    assert.ok(readFileSync(path.join(runtime, rel)).equals(readFileSync(path.join(out, 'apps', 'sample', 'assets', rel))), rel);
  }
  assert.ok(readFileSync(path.join(FIXTURE, 'index.html')).equals(readFileSync(path.join(out, 'index.html'))));
});

test('emit: records.json has every cell exactly as an independent reader reads it', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const source = readFileSync(path.join(FIXTURE, 'apps', 'sample', 'data.csv'));
  const expected = readRfc4180(source.toString('utf8'));
  const records = readJson(path.join(out, 'apps', 'sample', 'data', 'records.json'));
  assert.deepEqual(Object.keys(records), ['v', 'headers', 'rows']);
  assert.equal(records.v, 1);
  assert.deepEqual([records.headers, ...records.rows], expected);
  // Spot checks: comma, quote, bare LF, Chinese, leading zeros, empty cell.
  assert.equal(records.rows[0][1], 'Bei, Jing');
  assert.equal(records.rows[1][3], 'line one\nline two');
  assert.equal(records.rows[1][2], '');
  assert.equal(records.rows[3][0], '0042');
  assert.equal(records.rows[3][1], 'Say "hi"');
  assert.equal(records.rows[0][0], '山海經');
  assert.equal(records.headers[0], '标题');
});

test('emit: JSON files have no BOM, no CR, a final LF, and meta.json has a fixed key order', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  for (const name of ['records.json', 'meta.json']) {
    const bytes = readFileSync(path.join(out, 'apps', 'sample', 'data', name));
    assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${name} has a BOM`);
    const text = bytes.toString('utf8');
    assert.ok(!text.includes('\r'), `${name} has a CR`);
    assert.ok(text.endsWith('}\n'), `${name} does not end with LF`);
  }
  const meta = readJson(path.join(out, 'apps', 'sample', 'data', 'meta.json'));
  assert.deepEqual(Object.keys(meta), ['config', 'report']);
  assert.deepEqual(Object.keys(meta.config), [
    'id', 'title', 'description', 'source', 'ui', 'defaultSort', 'columns', 'qualityNotes',
  ]);
  assert.deepEqual(Object.keys(meta.report), [
    'rows', 'sha256', 'columns', 'duplicates', 'emptyTitleRows', 'nonAscii', 'warnings',
  ]);
  assert.equal(meta.report.rows, 4);
  assert.equal(meta.report.columns.year.missing, 1);
});

test('emit: meta.json does not depend on the key order the author wrote', () => {
  const reordered = siteCopy();
  editConfig(reordered, (config) => {
    const { columns, source, id, ...rest } = config;
    for (const key of Object.keys(config)) delete config[key];
    Object.assign(config, { columns: columns.map((c) => Object.fromEntries(Object.entries(c).reverse())), ...rest, source: Object.fromEntries(Object.entries(source).reverse()), id });
  });
  const a = tempDir();
  const b = tempDir();
  assert.equal(buildFixture(FIXTURE, a).code, 0);
  assert.equal(buildFixture(reordered, b).code, 0);
  assert.deepEqual(
    readFileSync(path.join(a, 'apps', 'sample', 'data', 'meta.json')),
    readFileSync(path.join(b, 'apps', 'sample', 'data', 'meta.json')),
  );
});

test('emit: ui fields have a fixed order, and ui.helpText reaches meta.json exactly as written', () => {
  const text = 'Line one "quoted" <b>x</b> & more.\nLine two \u{20000}.';
  assert.deepEqual(
    Object.keys(canonicalConfig({ id: 'x', ui: { pageSize: 25, helpText: text, searchPlaceholder: 'S' } }).ui),
    ['searchPlaceholder', 'helpText', 'pageSize'],
  );
  const site = siteCopy();
  editConfig(site, (config) => { config.ui = { pageSize: 25, helpText: text, searchPlaceholder: 'Search' }; });
  const out = tempDir();
  assert.equal(buildFixture(site, out).code, 0);
  const raw = readFileSync(path.join(out, 'apps', 'sample', 'data', 'meta.json'), 'utf8');
  const meta = JSON.parse(raw);
  assert.equal(meta.config.ui.helpText, text);
  assert.deepEqual(Object.keys(meta.config.ui), ['searchPlaceholder', 'helpText', 'pageSize']);
  assert.ok(raw.indexOf('"searchPlaceholder"') < raw.indexOf('"helpText"') && raw.indexOf('"helpText"') < raw.indexOf('"pageSize"'));
});

test('emit: a config with no helpText builds the same meta.json as before the field existed (the ui block is unchanged)', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const meta = JSON.parse(readFileSync(path.join(out, 'apps', 'sample', 'data', 'meta.json'), 'utf8'));
  assert.equal('helpText' in meta.config.ui, false);
});

test('emit: a help text over 600 characters stops the build and names ui.helpText', () => {
  const site = siteCopy();
  editConfig(site, (config) => { config.ui = { ...config.ui, helpText: 'a'.repeat(601) }; });
  const result = buildFixture(site, tempDir());
  assert.notEqual(result.code, 0);
  assert.match(result.err, /ui\.helpText/);
  assert.match(result.err, /at most 600 characters/);
});

test('emit: output holds no absolute path, no timestamp and nothing from node_modules', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const files = Object.keys(treeHashes(out));
  assert.ok(files.every((f) => !f.includes('node_modules') && !f.includes('csv-parse') && f !== 'package.json'));
  const meta = readFileSync(path.join(out, 'apps', 'sample', 'data', 'meta.json'), 'utf8');
  assert.ok(!meta.includes(FIXTURE.replace(/[\\/]$/, '')));
  assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:/.test(meta));
});

// ---- HTML shell ----

test('emit: the shell has an escaped title and description and no inline script or style', () => {
  const root = siteCopy();
  editConfig(root, (c) => {
    c.title = `A <b>"quoted"</b> & 'odd' title {{description}}`;
    c.description = `<script>alert(1)</script> & "more"`;
  });
  const out = tempDir();
  const result = buildFixture(root, out);
  assert.equal(result.code, 0, result.err);
  const html = readFileSync(path.join(out, 'apps', 'sample', 'index.html'), 'utf8');
  assert.ok(html.includes('<title>A &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; &amp; &#39;odd&#39; title {{description}}</title>'));
  assert.ok(html.includes('content="&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;more&quot;"'));
  assert.ok(!html.includes('<script>'), 'raw script tag from the description');
  assert.ok(!html.includes('<b>'));
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(html), 'inline script');
  assert.ok(!/<style/.test(html), 'inline style');
  assert.ok(!html.includes('{{themeLink}}'));
  assert.ok(!html.includes('\r'));
});

test('emit: theme.css is copied and linked only when the app has one', () => {
  const withTheme = siteCopy();
  writeFileSync(path.join(withTheme, 'apps', 'sample', 'theme.css'), ':root { --accent: #000; }\n');
  const a = tempDir();
  assert.equal(buildFixture(withTheme, a).code, 0);
  const html = readFileSync(path.join(a, 'apps', 'sample', 'index.html'), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="assets/theme.css">'));
  assert.ok(existsSync(path.join(a, 'apps', 'sample', 'assets', 'theme.css')));

  const b = tempDir();
  assert.equal(buildFixture(FIXTURE, b).code, 0);
  assert.ok(!readFileSync(path.join(b, 'apps', 'sample', 'index.html'), 'utf8').includes('theme.css'));
  assert.ok(!existsSync(path.join(b, 'apps', 'sample', 'assets', 'theme.css')));
});

test('emit: all URLs in the shell are relative', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const html = readFileSync(path.join(out, 'apps', 'sample', 'index.html'), 'utf8');
  const urls = [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(urls.length >= 2);
  for (const url of urls) assert.ok(!/^([a-z]+:)?\/\//i.test(url) && !url.startsWith('/'), url);
});

test('emit: escapeHtml and renderShell handle each special character once', () => {
  assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  const shell = renderShell('a\r\n{{title}}|{{description}}|{{themeLink}}|{{other}}', { title: '{{description}}', description: '&' }, false);
  assert.equal(shell, 'a\n{{description}}|&amp;||{{other}}');
});

test('emit: canonicalConfig keeps values and orders keys', () => {
  const config = readJson(path.join(FIXTURE, 'apps', 'sample', 'archive.config.json'));
  const shuffled = Object.fromEntries(Object.entries(config).reverse());
  assert.deepEqual(JSON.stringify(canonicalConfig(shuffled)), JSON.stringify(config));
});

// ---- failure modes (each message is checked, and nothing may be written) ----

function failWith(change, expected) {
  const root = siteCopy();
  change(root);
  const out = path.join(tempDir(), 'dist');
  const result = buildFixture(root, out);
  assert.equal(result.code, 1, `expected exit code 1, got ${result.code}: ${result.err}`);
  assert.match(result.err, expected);
  assert.ok(!existsSync(out), 'a failed build wrote output');
  return result;
}

test('emit: fails when a header named in the config is not in the CSV', () => {
  const result = failWith(
    (root) => editConfig(root, (c) => { c.columns[1].header = 'town'; }),
    /columns\[1\]\.header "town" not found in data\.csv \(found: "标题", "city", "year", "note"\)/,
  );
  assert.match(result.err, /error: apps\/sample: /);
});

test('emit: fails when the row count differs from expectRows', () => {
  failWith(
    (root) => editConfig(root, (c) => { c.source.expectRows = 5; }),
    /source\.expectRows is 5 but data\.csv has 4 data rows/,
  );
});

test('emit: fails when the SHA-256 differs from the config', () => {
  const wrong = 'a'.repeat(64);
  failWith(
    (root) => editConfig(root, (c) => { c.source.sha256 = wrong; }),
    new RegExp(`source\\.sha256 mismatch: the config declares ${wrong} but data\\.csv has 61c57ce3`),
  );
});

test('emit: fails when a data byte changes, even if the row count stays the same', () => {
  failWith(
    (root) => {
      const file = path.join(root, 'apps', 'sample', 'data.csv');
      const bytes = readFileSync(file);
      bytes[bytes.length - 3] = bytes[bytes.length - 3] ^ 0x01; // flip one bit in the last row
      writeFileSync(file, bytes);
    },
    /source\.sha256 mismatch/,
  );
});

test('emit: fails on a bad number cell and names the row and value', () => {
  const result = failWith(
    (root) => {
      const file = path.join(root, 'apps', 'sample', 'data.csv');
      writeFileSync(file, readFileSync(file, 'utf8').replace('1600.5', '"1,600"'));
      editConfig(root, (c) => { delete c.source.sha256; });
    },
    /columns\[2\] "year" \(type "number"\): row 3 has "1,600", which is not a number/,
  );
  assert.ok(!/row 1 has/.test(result.err));
});

test('emit: a number cell with a space or letters is bad, an empty cell and a negative decimal are fine', () => {
  const root = siteCopy();
  editConfig(root, (c) => { delete c.source.sha256; });
  const file = path.join(root, 'apps', 'sample', 'data.csv');
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, text.replace('1500', ' 1500').replace('-3', '-3.25'));
  const result = cli(['validate', '--root', root]);
  assert.equal(result.code, 1);
  assert.match(result.err, /row 1 has " 1500"/);
  assert.ok(!/row 4/.test(result.err), 'row 4 (-3.25) is a valid number');
  assert.ok(!/row 2 has/.test(result.err), 'row 2 is empty, which is allowed');
});

test('emit: lists every problem in one pass, and caps the number-cell list per column', () => {
  const root = siteCopy();
  const lines = ['标题,city,year,note'];
  for (let i = 1; i <= 15; i++) lines.push(`T${i},X,bad${i},`);
  writeFileSync(path.join(root, 'apps', 'sample', 'data.csv'), lines.join('\r\n') + '\r\n');
  const result = cli(['validate', '--root', root]);
  assert.equal(result.code, 1);
  assert.match(result.err, /source\.sha256 mismatch/);
  assert.match(result.err, /source\.expectRows is 4 but data\.csv has 15 data rows/);
  assert.match(result.err, /row 10 has "bad10"/);
  assert.ok(!/row 11 has/.test(result.err));
  assert.match(result.err, /5 more non-numeric cell\(s\) not listed/);
});

test('emit: fails clearly on a missing CSV, a bad config file and an unreadable CSV', () => {
  const noCsv = siteCopy();
  rmSync(path.join(noCsv, 'apps', 'sample', 'data.csv'));
  assert.match(cli(['validate', '--root', noCsv]).err, /source\.csv "data\.csv" not found in apps\/sample\//);

  const badJson = siteCopy();
  writeFileSync(path.join(badJson, 'apps', 'sample', 'archive.config.json'), '{ not json');
  assert.match(cli(['validate', '--root', badJson]).err, /archive\.config\.json is not valid JSON/);

  const ragged = siteCopy();
  writeFileSync(path.join(ragged, 'apps', 'sample', 'data.csv'), 'a,b\r\n1\r\n');
  assert.match(cli(['validate', '--root', ragged]).err, /data\.csv cannot be read as CSV/);
});

test('emit: prepareApp throws a BuildError that carries the problem list', () => {
  const root = siteCopy();
  editConfig(root, (c) => { c.source.expectRows = 9; c.id = 'other'; });
  assert.throws(
    () => prepareApp(path.join(root, 'apps', 'sample'), 'sample'),
    (error) => {
      assert.ok(error instanceof BuildError);
      assert.equal(error.problems.length, 2);
      assert.match(error.problems[0], /^id "other" must equal the app folder name "sample"/);
      return true;
    },
  );
});

test('emit: emitApp stops when the runtime has no index.html, before it removes anything', () => {
  const app = prepareApp(path.join(FIXTURE, 'apps', 'sample'), 'sample');
  const out = tempDir();
  const empty = tempDir();
  assert.throws(() => emitApp(app, { outDir: out, runtimeDir: empty }), /runtime shell .* not found/);
  assert.ok(!existsSync(path.join(out, 'apps')));
});

test('emit: an empty runtime folder with only the shell builds an app with an empty assets folder', () => {
  const root = siteCopy();
  rmSync(path.join(root, 'shared', 'runtime', 'app.mjs'));
  rmSync(path.join(root, 'shared', 'runtime', 'archive.css'));
  rmSync(path.join(root, 'shared', 'runtime', 'views'), { recursive: true });
  const out = tempDir();
  assert.equal(buildFixture(root, out).code, 0);
  assert.deepEqual(readdirSync(path.join(out, 'apps', 'sample', 'assets')), []);
});

// ---- CLI ----

test('cli: validate writes nothing and reports each app', () => {
  const result = cli(['validate', '--root', FIXTURE]);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /ok: apps\/sample \(4 rows, sha256 61c57ce3…\)/);
});

test('cli: without a command or with a bad option it prints usage and exits 2', () => {
  assert.equal(cli([]).code, 2);
  const unknownCommand = cli(['deploy']);
  assert.equal(unknownCommand.code, 2);
  assert.match(unknownCommand.err, /unknown command "deploy"/);
  assert.equal(cli(['build', '--bogus']).code, 2);
  assert.equal(cli(['build', '--app']).code, 2);
  assert.equal(cli(['build', '--app', 'x', '--all']).code, 2);
  assert.equal(cli(['validate', '--out', 'x']).code, 2);
  assert.equal(cli(['--help']).code, 0);
});

test('cli: --app builds one app, and rejects an unknown id or a path', () => {
  const out = tempDir();
  const one = cli(['build', '--root', FIXTURE, '--app', 'sample', '--out', out]);
  assert.equal(one.code, 0, one.err);
  assert.match(one.out, /built: apps\/sample/);

  const unknown = cli(['build', '--root', FIXTURE, '--app', 'nope', '--out', out]);
  assert.equal(unknown.code, 1);
  assert.match(unknown.err, /no app with this id \(apps with archive\.config\.json: sample\)/);

  const outside = path.join(tempDir(), 'keep');
  const traversal = cli(['build', '--root', FIXTURE, '--app', '../..', '--out', outside]);
  assert.equal(traversal.code, 1);
  assert.ok(!existsSync(outside));
});

test('cli: --all skips an app folder with no config and says so', () => {
  const root = siteCopy();
  cpSync(path.join(root, 'apps', 'sample'), path.join(root, 'apps', 'draft'), { recursive: true });
  rmSync(path.join(root, 'apps', 'draft', 'archive.config.json'));
  const out = tempDir();
  const result = cli(['build', '--all', '--root', root, '--out', out]);
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /note: apps\/draft skipped \(no archive\.config\.json\)/);
  assert.ok(!existsSync(path.join(out, 'apps', 'draft')));
});

test('cli: a failing app stops the build before any app is written', () => {
  const root = siteCopy();
  cpSync(path.join(root, 'apps', 'sample'), path.join(root, 'apps', 'second'), { recursive: true });
  editConfig(root, () => {}); // keep sample valid
  const secondConfig = path.join(root, 'apps', 'second', 'archive.config.json');
  const config = readJson(secondConfig);
  config.id = 'second';
  config.source.expectRows = 99;
  writeFileSync(secondConfig, JSON.stringify(config));
  const out = path.join(tempDir(), 'dist');
  const result = cli(['build', '--all', '--root', root, '--out', out]);
  assert.equal(result.code, 1);
  assert.match(result.err, /error: apps\/second:/);
  assert.ok(!existsSync(out), 'sample was written although second failed');
});

test('cli: a site with no apps builds the root files and warns about a missing landing page', () => {
  const root = tempDir();
  const out = path.join(root, 'dist');
  const none = cli(['build', '--root', root, '--out', out]);
  assert.equal(none.code, 0, none.err);
  assert.match(none.err, /landing page\) not found/);
  assert.ok(existsSync(path.join(out, '.nojekyll')));
  assert.ok(!existsSync(path.join(out, 'index.html')));
  assert.equal(emitRoot({ outDir: out, landingPage: path.join(FIXTURE, 'index.html') }).landing, true);
});

test('cli: a stale file from an earlier build does not survive a rebuild of the app', () => {
  const out = tempDir();
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  const stale = path.join(out, 'apps', 'sample', 'assets', 'old.js');
  writeFileSync(stale, '// old');
  assert.equal(buildFixture(FIXTURE, out).code, 0);
  assert.ok(!existsSync(stale));
});
