import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitApp, prepareApp, escapeHtml } from '../build/emit.mjs';
import { THIRD_ARCHIVE_DIR } from './helpers/third-archive.mjs';

const RUNTIME_DIR = fileURLToPath(new URL('../runtime', import.meta.url));
const TEMPLATE = readFileSync(path.join(RUNTIME_DIR, 'index.html'), 'utf8');
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'";

// Build the fixture archive into a temporary folder. `edit(config)` may change the config.
function buildFixture(t, { theme = false, edit = null } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'archivekit-shell-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const appDir = path.join(root, 'apps', 'third-archive');
  cpSync(THIRD_ARCHIVE_DIR, appDir, { recursive: true });
  if (theme) writeFileSync(path.join(appDir, 'theme.css'), ':root { --accent: #036; }\n');
  if (edit) {
    const file = path.join(appDir, 'archive.config.json');
    const config = JSON.parse(readFileSync(file, 'utf8'));
    edit(config);
    writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  }
  const outDir = path.join(root, 'dist');
  emitApp(prepareApp(appDir, 'third-archive'), { outDir, runtimeDir: RUNTIME_DIR });
  const out = path.join(outDir, 'apps', 'third-archive');
  return { out, html: readFileSync(path.join(out, 'index.html'), 'utf8') };
}

const countOf = (text, needle) => text.split(needle).length - 1;

// ---- the template ----

test('template: it has all three placeholders', () => {
  assert.ok(TEMPLATE.includes('{{title}}'));
  assert.ok(TEMPLATE.includes('{{description}}'));
  assert.equal(countOf(TEMPLATE, '{{themeLink}}'), 1);
  assert.equal(countOf(TEMPLATE, '{{description}}'), 1);
  // Any other placeholder would be left in the page by the build.
  const names = [...TEMPLATE.matchAll(/\{\{(\w*)\}\}/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(names)].sort(), ['description', 'themeLink', 'title']);
});

test('template: the Content-Security-Policy is the one in the design', () => {
  const metas = [...TEMPLATE.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*>/g)];
  assert.equal(metas.length, 1);
  assert.equal(metas[0][1], CSP);
});

test('template: no inline script or style, and no event handler or style attribute', () => {
  assert.equal([...TEMPLATE.matchAll(/<script\b[^>]*>/gi)].filter((m) => !/\bsrc\s*=/.test(m[0])).length, 0);
  for (const m of TEMPLATE.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) assert.equal(m[1].trim(), '');
  assert.ok(!/<style\b/i.test(TEMPLATE));
  assert.ok(!/\sstyle\s*=/i.test(TEMPLATE));
  assert.ok(!/\son[a-z]+\s*=/i.test(TEMPLATE));
  assert.ok(!/javascript:/i.test(TEMPLATE));
});

test('template: the page has a language, one h1, a skip link, main, a footer and a no-script message', () => {
  assert.match(TEMPLATE, /^<!doctype html>\s*<html lang="en">/i);
  assert.equal(countOf(TEMPLATE, '<h1'), 1);
  assert.match(TEMPLATE, /<a class="skip-link" href="#main" id="skip-link">/);
  assert.match(TEMPLATE, /<main id="main" tabindex="-1">/);
  assert.match(TEMPLATE, /<footer id="footer"/);
  assert.match(TEMPLATE, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  assert.match(TEMPLATE, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
});

test('template: the script is a module loaded from the assets folder by a relative URL', () => {
  const scripts = [...TEMPLATE.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
  assert.deepEqual(scripts, ['<script type="module" src="assets/app.mjs">']);
});

// ---- a built page ----

test('build: the placeholders are replaced and none is left', (t) => {
  const { html } = buildFixture(t);
  assert.ok(!html.includes('{{'), 'a placeholder is left in the page');
  assert.ok(!html.includes('}}'));
  assert.ok(html.includes('<title>Third archive</title>'));
  assert.match(html, /<meta name="description" content="A small fixture archive that proves the template works for a dataset it was not written for\.">/);
  assert.ok(html.includes('<h1 class="site-title"><a href="#/">Third archive</a></h1>'));
});

test('build: a title and description with markup characters are escaped, in the title, the heading and the attribute', (t) => {
  const title = 'Tom & Jerry <Archive> "Q" \'s';
  const description = 'A "quoted" <b>description</b> & more';
  const { html } = buildFixture(t, { edit: (config) => { config.title = title; config.description = description; } });
  assert.ok(html.includes(`<title>${escapeHtml(title)}</title>`));
  assert.ok(html.includes(`<a href="#/">${escapeHtml(title)}</a>`));
  assert.ok(html.includes(`content="${escapeHtml(description)}"`));
  assert.ok(!html.includes('<Archive>'));
  assert.ok(!html.includes('<b>description</b>'));
  assert.ok(!html.includes('{{'));
});

test('build: a title that contains a placeholder name is shown as typed', (t) => {
  const { html } = buildFixture(t, { edit: (config) => { config.title = 'A {{description}} B'; } });
  assert.ok(html.includes('<title>A {{description}} B</title>'));
});

test('build: the Content-Security-Policy is in the built page', (t) => {
  const { html } = buildFixture(t);
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`));
});

test('build: without a theme there is no theme link, and with one it comes after archive.css', (t) => {
  assert.ok(!buildFixture(t).html.includes('theme.css'));
  const { html, out } = buildFixture(t, { theme: true });
  const main = html.indexOf('href="assets/archive.css"');
  const theme = html.indexOf('<link rel="stylesheet" href="assets/theme.css">');
  assert.ok(main > 0 && theme > main);
  assert.ok(existsSync(path.join(out, 'assets', 'theme.css')));
});

test('build: every URL in the built page is relative to the page', (t) => {
  const { html } = buildFixture(t);
  const urls = [...html.matchAll(/\b(?:href|src|action)="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(urls.length >= 5);
  for (const url of urls) {
    // `data:,` is the empty icon: it stops the browser from asking the server for /favicon.ico.
    if (url === 'data:,') continue;
    assert.ok(!/^[a-z][a-z0-9+.-]*:/i.test(url), `URL with a scheme: ${url}`);
    assert.ok(!url.startsWith('/'), `absolute path: ${url}`);
  }
  assert.ok(urls.includes('data:,'), 'the empty icon is in the page');
});

test('build: the stylesheet, the script and everything the script imports are in the output', (t) => {
  const { html, out } = buildFixture(t);
  const assets = [...html.matchAll(/\b(?:href|src)="(assets\/[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(assets, ['assets/archive.css', 'assets/app.mjs']);

  // Follow the relative imports from app.mjs. Each one must exist in the built folder.
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(existsSync(file), `missing ${path.relative(out, file)}`);
    const source = readFileSync(file, 'utf8');
    for (const m of source.matchAll(/(?:^|\n)\s*(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1|(?:^|\n)\s*import\s*(['"])([^'"]+)\3/g)) {
      const specifier = m[2] ?? m[4];
      assert.ok(specifier.startsWith('./') || specifier.startsWith('../'), `${path.relative(out, file)} imports ${specifier}`);
      visit(path.resolve(path.dirname(file), specifier));
    }
  };
  visit(path.join(out, 'assets', 'app.mjs'));
  // Reached from app.mjs today. query.mjs and sort.mjs join the graph when the list view uses them (task 2.7).
  for (const name of ['app', 'dom', 'store', 'urlstate']) assert.ok(seen.has(path.join(out, 'assets', `${name}.mjs`)), name);
  for (const name of ['list', 'record', 'data']) assert.ok(seen.has(path.join(out, 'assets', 'views', `${name}.mjs`)), name);
  // Copied whether or not anything imports them yet.
  for (const name of ['query', 'sort']) assert.ok(existsSync(path.join(out, 'assets', `${name}.mjs`)), name);
});

test('build: the shell template itself is not copied into assets', (t) => {
  const { out } = buildFixture(t);
  assert.ok(!existsSync(path.join(out, 'assets', 'index.html')));
  const names = readdirSync(path.join(out, 'assets'));
  assert.ok(names.includes('archive.css'));
  assert.ok(!names.some((n) => n.startsWith('.')));
});

test('build: the data files are in place, and the CSV is the original bytes', (t) => {
  const { out } = buildFixture(t);
  assert.ok(existsSync(path.join(out, 'data', 'records.json')));
  assert.ok(existsSync(path.join(out, 'data', 'meta.json')));
  const original = readFileSync(path.join(THIRD_ARCHIVE_DIR, 'data.csv'));
  assert.ok(readFileSync(path.join(out, 'data', 'third-archive.csv')).equals(original));
});

test('build: nothing in the output is a package, node_modules or csv-parse', (t) => {
  const { out } = buildFixture(t);
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
  ));
  for (const file of walk(out)) {
    assert.ok(!/node_modules|package\.json|package-lock/.test(file), file);
    if (/\.(mjs|js|html|css)$/.test(file)) assert.ok(!readFileSync(file, 'utf8').includes('csv-parse'), file);
  }
});

test('build: building twice gives the same page', (t) => {
  assert.equal(buildFixture(t).html, buildFixture(t).html);
});
