// Checks on shared/runtime/archive.css (task 2.10; requirements 9.1 to 9.4; design 6.6).
//
// These are checks on the text of the stylesheet. They cannot see what a browser draws, so the
// real-browser checks (task 2.12 and 5.4) still look at the page. What they can do is keep
// the colours, the focus ring, the breakpoints and the class names from drifting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RUNTIME = fileURLToPath(new URL('../runtime/', import.meta.url));
const CSS = readFileSync(`${RUNTIME}archive.css`, 'utf8');

// ---------------------------------------------------------------------------
// Reading the stylesheet

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
const CODE = withoutComments(CSS);

/** The text inside the first `:root { ... }` block, and the stylesheet without it. */
function splitRoot(code) {
  const start = code.indexOf(':root');
  assert.ok(start >= 0, 'the stylesheet has a :root block');
  const open = code.indexOf('{', start);
  const close = code.indexOf('}', open);
  return { root: code.slice(open + 1, close), rest: code.slice(0, start) + code.slice(close + 1) };
}
const { root: ROOT, rest: REST } = splitRoot(CODE);

const tokens = new Map([...ROOT.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const colourTokens = [...tokens.keys()].filter((name) => name.startsWith('--color-'));

// ---------------------------------------------------------------------------
// WCAG contrast

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const colour = (name) => {
  const value = tokens.get(name);
  assert.match(value ?? '', /^#[0-9a-f]{6}$/i, `${name} is a six-digit hex colour`);
  return value;
};

/**
 * Every pair of colours the stylesheet puts together, with the smallest contrast it needs.
 * 4.5 is for text (WCAG 1.4.3). 3 is for borders and the focus ring (WCAG 1.4.11).
 * The comment says where the pair is used.
 */
const PAIRS = [
  ['--color-text', '--color-bg', 4.5], // body text
  ['--color-text', '--color-surface', 4.5], // table head, empty state, record citation, footer
  ['--color-muted', '--color-bg', 4.5], // hints, counts, not listed, glosses, dimmed facet values, placeholder
  ['--color-muted', '--color-surface', 4.5], // the same on a grey panel
  ['--color-accent', '--color-bg', 4.5], // links, pager links
  ['--color-accent', '--color-surface', 4.5], // links in the footer and on a grey panel
  ['--color-accent-contrast', '--color-accent', 4.5], // button text and the page header
  ['--color-error', '--color-bg', 4.5], // error text and the alert heading
  ['--color-error', '--color-surface', 4.5], // error text on a grey panel
  ['--color-mark-text', '--color-mark-bg', 4.5], // highlighted search matches
  ['--color-border', '--color-bg', 3], // input, fieldset and table borders
  ['--color-border', '--color-surface', 3], // borders on a grey panel
  ['--color-focus', '--color-bg', 3], // focus ring on the page
  ['--color-focus', '--color-surface', 3], // focus ring on a grey panel
  ['--color-accent-contrast', '--color-accent', 3], // focus ring in the page header (it uses the light colour)
];

test('contrast: the helper gives the known values', () => {
  assert.equal(contrast('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(contrast('#ffffff', '#ffffff').toFixed(2), '1.00');
  assert.equal(contrast('#767676', '#ffffff').toFixed(2), '4.54'); // the lightest grey that passes 4.5 on white
  assert.ok(contrast('#777777', '#ffffff') < 4.5);
});

test('contrast: every pair of colours the stylesheet uses together passes WCAG 2.1 AA', () => {
  for (const [fg, bg, least] of PAIRS) {
    const ratio = contrast(colour(fg), colour(bg));
    assert.ok(ratio >= least, `${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${least}:1`);
  }
});

test('contrast: every colour token is in at least one pair, so none can escape the check', () => {
  const used = new Set(PAIRS.flat().filter((x) => typeof x === 'string'));
  for (const name of colourTokens) assert.ok(used.has(name), `${name} is not in any contrast pair`);
  for (const name of used) assert.ok(tokens.has(name), `${name} is not defined in :root`);
});

test('contrast: the muted text colour is dimmer than the main text, so dimmed values look dimmer', () => {
  assert.ok(luminance(colour('--color-muted')) > luminance(colour('--color-text')));
});

// ---------------------------------------------------------------------------
// Colours live in custom properties only

test('colour: no colour is written outside the :root block', () => {
  const literal = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/i;
  assert.ok(!literal.test(REST), `a colour literal outside :root: ${REST.match(literal)?.[0]}`);
  const named = /(?:^|[\s:])(?:white|black|red|green|blue|gray|grey|yellow|orange|purple|navy|silver)\s*[;}]/;
  assert.ok(!named.test(REST), 'a named colour outside :root');
});

test('colour: every var() points at a property that :root defines', () => {
  const used = new Set([...CODE.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]));
  assert.ok(used.size > 0);
  for (const name of used) assert.ok(tokens.has(name), `${name} is used but not defined`);
});

test('colour: every property that :root defines is used somewhere', () => {
  for (const name of tokens.keys()) assert.ok(REST.includes(`var(${name}`), `${name} is defined but never used`);
});

// ---------------------------------------------------------------------------
// No outside resources, no web fonts

test('resources: no import, no url(), no web font, no absolute address', () => {
  assert.ok(!/@import/i.test(CODE));
  assert.ok(!/url\(/i.test(CODE));
  assert.ok(!/@font-face/i.test(CODE));
  assert.ok(!/https?:\/\//i.test(CODE));
  assert.ok(!/\/\//.test(CODE.replace(/https?:\/\//g, '')), 'no protocol-relative address');
});

test('fonts: the system CJK font stack from the design, and the body uses it', () => {
  assert.equal(
    tokens.get('--font-body'),
    '"PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", "Source Han Sans TC", system-ui, sans-serif',
  );
  assert.match(REST, /body\s*\{[^}]*font-family:\s*var\(--font-body\)/);
});

// ---------------------------------------------------------------------------
// Focus

test('focus: every focusable thing gets a visible ring, and only <main> is without one', () => {
  assert.match(REST, /:focus-visible\s*\{[^}]*outline:\s*var\(--focus-width\)\s+solid\s+var\(--color-focus\)/);
  const removed = [...REST.matchAll(/([^{}]*)\{[^}]*outline:\s*(?:none|0)\b[^}]*\}/g)].map((m) => m[1].trim());
  assert.deepEqual(removed, ['main:focus-visible']);
  assert.match(REST, /\.site-header a:focus-visible\s*\{[^}]*outline-color:\s*var\(--color-accent-contrast\)/);
  const width = tokens.get('--focus-width');
  assert.ok(parseFloat(width) >= 2, 'the ring is at least 2 px');
});

test('focus: the skip link is off screen until it has focus', () => {
  assert.match(REST, /\.skip-link\s*\{[^}]*top:\s*-\d/);
  assert.match(REST, /\.skip-link:focus\s*\{[^}]*top:\s*0/);
});

// ---------------------------------------------------------------------------
// Layout and narrow screens

test('layout: filters sit in a column from 900 px wide, and the query matches the list view', () => {
  const view = readFileSync(`${RUNTIME}views/list.mjs`, 'utf8');
  assert.match(view, /\(min-width: 900px\)/);
  assert.match(CODE, /@media \(min-width: 900px\)/);
  assert.match(CODE, /@media \(min-width: 900px\)\s*\{[\s\S]*?\.list-view\s*\{[^}]*display:\s*grid/);
});

test('layout: below 600 px the table rows become cards that show their column labels', () => {
  const media = CODE.slice(CODE.indexOf('@media (max-width: 599px)'));
  assert.ok(media.startsWith('@media (max-width: 599px)'));
  assert.match(media, /\.results-table tbody tr[\s\S]*display:\s*block|\.results-table tr[\s\S]*display:\s*block/);
  assert.match(media, /content:\s*attr\(data-label\)/);
  assert.match(media, /\.results-table td:first-child/);
  assert.match(media, /\.dictionary-table td::before/);
});

test('layout: the sort buttons stay reachable in the card layout (the header row is not hidden)', () => {
  const media = CODE.slice(CODE.indexOf('@media (max-width: 599px)'));
  assert.ok(!/\.results-table thead\s*\{[^}]*(?:display:\s*none|clip)/.test(media));
});

test('layout: fieldsets and inputs can shrink, so a long value never widens the page', () => {
  assert.match(REST, /\.facet,\s*\.range\s*\{[^}]*min-width:\s*0/);
  assert.match(REST, /input\[type="search"\],\s*input\[type="text"\]\s*\{[^}]*min-width:\s*0/);
  assert.match(REST, /\.table-region\s*\{[^}]*min-width:\s*0/);
  assert.match(REST, /\.facet-value\s*\{[^}]*min-width:\s*0/);
});

test('layout: a value with no rows under the filters is dimmed with colour, not with opacity', () => {
  assert.match(REST, /\.is-empty[^{]*\{[^}]*color:\s*var\(--color-muted\)/);
  assert.ok(!/opacity:\s*0?\.\d/.test(REST), 'opacity would lower the contrast that the test checks');
});

// ---------------------------------------------------------------------------
// Class names

/** Every class name the runtime writes with class: '...' or class: cond ? '...' : '...'. */
function runtimeClasses() {
  const names = new Set();
  const files = [`${RUNTIME}app.mjs`];
  for (const entry of readdirSync(`${RUNTIME}views`)) files.push(`${RUNTIME}views/${entry}`);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const m of source.matchAll(/class:\s*([^,}]+(?:\?[^,}]+:[^,}]+)?)/g)) {
      for (const str of m[1].matchAll(/'([^']+)'/g)) {
        for (const name of str[1].split(/\s+/)) if (/^[a-z][a-z0-9-]*$/.test(name)) names.add(name);
      }
    }
    for (const m of source.matchAll(/setAttribute\('class',\s*([^)]+)\)/g)) {
      for (const str of m[1].matchAll(/'([^']+)'/g)) for (const name of str[1].split(/\s+/)) if (name) names.add(name);
    }
  }
  return names;
}

/** Classes that the views write but the stylesheet does not need to style. Each has a reason. */
const UNSTYLED = new Map([
  ['list-view', 'only the 900 px grid rule needs it, and it has one'],
  ['results', 'a plain section; the grid rule names it'],
  ['facet-list', 'styled'],
  ['clear-all', 'a normal button'],
  ['record-view', 'a plain article; its heading wraps through the shared rule'],
  ['data-view', 'styled by the shared wrap rule'],
  ['data-section', 'styled'],
  ['pager-region', 'a plain wrapper'],
  ['dictionary-table', 'styled'],
  ['results-table', 'styled'],
  ['record-citation', 'styled'],
  ['back-link', 'a plain link'],
  ['search', 'styled'],
  ['site-title', 'styled'],
  ['site-header', 'styled'],
  ['site-footer', 'styled'],
  ['footer-links', 'styled'],
  ['citation', 'styled in the footer'],
]);

test('classes: every class the views write has a rule in the stylesheet, or a stated reason not to', () => {
  const missing = [];
  for (const name of runtimeClasses()) {
    const pattern = new RegExp(`\\.${name.replace(/[-]/g, '\\-')}(?![\\w-])`);
    if (!pattern.test(REST) && !UNSTYLED.has(name)) missing.push(name);
  }
  assert.deepEqual(missing, [], `classes with no rule: ${missing.join(', ')}`);
});

test('classes: the classes that the 2.7, 2.8 and 2.9 notes ask 2.10 to style all have a rule', () => {
  const asked = [
    'list-view', 'search', 'hint', 'filters', 'facet', 'facet-list', 'facet-item', 'is-empty', 'facet-option',
    'facet-value', 'facet-count', 'gloss', 'find-label', 'range', 'range-boxes', 'range-missing', 'field-error',
    'filter-actions', 'result-count', 'table-region', 'results-table', 'cell', 'not-listed', 'sort-button',
    'sort-indicator', 'pager', 'pager-link', 'pager-position', 'empty-state', 'active-filters', 'multiline',
    'record-view', 'back', 'record-position', 'record-fields', 'record-field', 'record-label', 'record-value',
    'record-citation', 'data-view', 'data-section', 'data-citation', 'data-facts', 'data-fact', 'dictionary-table',
    'data-note', 'data-list', 'visually-hidden', 'skip-link',
  ];
  const absent = asked.filter((name) => !new RegExp(`\\.${name}(?![\\w-])`).test(CODE));
  assert.deepEqual(absent, []);
});

test('classes: the page shell classes in the template are styled', () => {
  const template = readFileSync(`${RUNTIME}index.html`, 'utf8');
  const names = new Set([...template.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  assert.ok(names.has('site-header') && names.has('site-title') && names.has('site-footer') && names.has('skip-link'));
  for (const name of names) assert.match(CODE, new RegExp(`\\.${name}(?![\\w-])`), name);
});

// ---------------------------------------------------------------------------
// Existing rules that earlier tasks rely on

test('wrap: the first rule that wraps long text still names the cells, facet values, glosses, records and the Data page', () => {
  const rule = /(?:^|\})\s*([^{}]*)\{([^{}]*overflow-wrap:\s*anywhere[^{}]*)\}/m.exec(CODE);
  assert.ok(rule);
  for (const name of ['.cell', '.facet-value', '.gloss', '.record-value', '.record-view h2', '.data-view']) {
    assert.ok(rule[1].includes(name), name);
  }
  assert.match(CODE, /\.multiline\s*\{[^}]*white-space:\s*pre-line/);
});
