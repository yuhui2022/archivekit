import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeH, h as defaultH, clear } from '../runtime/dom.mjs';
import { makeDocument, toHtml } from './helpers/dom-stub.mjs';

const doc = makeDocument();
const h = makeH(doc);

// ---- data is shown as text ----

test('h: markup in a string child is shown as text, never parsed', () => {
  const evil = '<script>alert(1)</script> & <b>bold</b> <img src=x onerror=alert(2)>';
  const p = h('p', evil);
  assert.equal(p.childNodes.length, 1);
  assert.equal(p.childNodes[0].nodeType, 3);
  assert.equal(p.childNodes[0].data, evil);
  assert.equal(p.querySelectorAll('script').length, 0);
  assert.equal(p.querySelectorAll('b').length, 0);
  assert.equal(p.querySelectorAll('img').length, 0);
  assert.equal(
    toHtml(p),
    '<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;b&gt;bold&lt;/b&gt; &lt;img src=x onerror=alert(2)&gt;</p>',
  );
});

test('h: text is kept exactly, including Chinese, line breaks, spaces and ampersands', () => {
  const values = ['山海經', 'a\nb', 'a\r\nb', '  spaced  ', '&amp;', '&lt;', '\u0000x', '\u3000'];
  for (const value of values) {
    const el = h('span', value);
    assert.equal(el.textContent, value, JSON.stringify(value));
    assert.equal(el.childNodes[0].data, value);
  }
});

test('h: an attribute value with markup is stored as a string and not parsed', () => {
  const a = h('a', { href: '#/?q=<script>', title: '"><script>alert(1)</script>' }, 'x');
  assert.equal(a.getAttribute('title'), '"><script>alert(1)</script>');
  assert.equal(a.querySelectorAll('script').length, 0);
  assert.ok(!toHtml(a).includes('<script>'));
});

// ---- arguments ----

test('h: the attributes argument is optional', () => {
  assert.equal(toHtml(h('p', 'text')), '<p>text</p>');
  assert.equal(toHtml(h('p', 5)), '<p>5</p>');
  assert.equal(toHtml(h('p', h('b', 'x'))), '<p><b>x</b></p>');
  assert.equal(toHtml(h('p', ['a', h('b', 'x')])), '<p>a<b>x</b></p>');
  assert.equal(toHtml(h('p')), '<p></p>');
  assert.equal(toHtml(h('p', undefined, 'x')), '<p>x</p>');
  assert.equal(toHtml(h('p', null, 'x')), '<p>x</p>');
});

test('h: children are flattened and null, undefined, true, false and empty text add nothing', () => {
  const el = h('p', {}, 'a', [['b', [h('i', 'c')]]], null, undefined, true, false, '', 7, 8n);
  assert.equal(toHtml(el), '<p>ab<i>c</i>78</p>');
  assert.equal(el.childNodes.length, 5);
});

test('h: a node child is moved, not copied', () => {
  const inner = h('b', 'x');
  const one = h('p', inner);
  const two = h('p', inner);
  assert.equal(one.childNodes.length, 0);
  assert.equal(two.childNodes[0], inner);
});

test('h: a child that is not text, a number or a node is an error', () => {
  assert.throws(() => h('p', {}, { a: 1 }), TypeError);
  assert.throws(() => h('p', {}, () => 1), TypeError);
  assert.throws(() => h('p', {}, Symbol('x')), TypeError);
});

// ---- attributes ----

test('h: attribute values: strings, numbers, true, and the ones that are left out', () => {
  const el = h('input', {
    type: 'checkbox', id: 'x', 'aria-label': 'Label', 'data-key': 'k', tabindex: -1, maxlength: 0,
    checked: true, disabled: false, hidden: null, title: undefined,
  });
  assert.equal(toHtml(el), '<input type="checkbox" id="x" aria-label="Label" data-key="k" tabindex="-1" maxlength="0" checked=""></input>');
});

test('h: class can be a string or a list, and false entries are skipped', () => {
  assert.equal(h('p', { class: 'a b' }).getAttribute('class'), 'a b');
  assert.equal(h('p', { class: ['a', false, null, 'b', ''] }).getAttribute('class'), 'a b');
  assert.equal(h('p', { class: [] }).getAttribute('class'), '');
});

test('h: a function or an object is not an ordinary attribute value', () => {
  assert.throws(() => h('p', { title: () => 1 }), TypeError);
  assert.throws(() => h('p', { title: { a: 1 } }), TypeError);
  assert.throws(() => h('p', { title: ['a'] }), TypeError);
});

test('h: invalid attribute names are refused', () => {
  for (const name of ['', 'a b', '"x', 'x"', '=x', 'a>b', '<x', '1a', '-a', 'a/b']) {
    assert.throws(() => h('p', { [name]: 'v' }), TypeError, JSON.stringify(name));
  }
});

// ---- events ----

test('h: an on<event> attribute is a listener', () => {
  let count = 0;
  const button = h('button', { onclick: () => { count++; }, onInput: () => { count += 10; } }, 'Go');
  assert.equal(button.hasAttribute('onclick'), false);
  button.dispatch('click');
  button.dispatch('input');
  assert.equal(count, 11);
});

test('h: an on<event> attribute that is a string is refused, and an empty one is skipped', () => {
  assert.throws(() => h('p', { onclick: 'alert(1)' }), TypeError);
  assert.throws(() => h('p', { onerror: 5 }), TypeError);
  assert.throws(() => h('p', { onload: true }), TypeError);
  assert.doesNotThrow(() => h('p', { onclick: null, onchange: undefined, onkeydown: false }));
});

// ---- what the Content-Security-Policy forbids ----

test('h: tags that run or load code are refused', () => {
  for (const tag of ['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base', 'link', 'meta']) {
    assert.throws(() => h(tag), TypeError, tag);
  }
  assert.doesNotThrow(() => h('section'));
});

test('h: invalid tag names are refused', () => {
  for (const tag of ['', 'A', 'div>', 'a b', '1x', '<p', 'p/', undefined, null, 5, {}]) {
    assert.throws(() => h(tag), TypeError, String(tag));
  }
  assert.doesNotThrow(() => h('my-element'));
});

test('h: the style attribute is refused, in any case', () => {
  assert.throws(() => h('p', { style: 'color: red' }), TypeError);
  assert.throws(() => h('p', { STYLE: 'color: red' }), TypeError);
  assert.throws(() => h('p', { Style: 'x' }), TypeError);
  // Even an empty value is refused, so a conditional style cannot slip in later.
  assert.throws(() => h('p', { style: null }), TypeError);
});

test('h: javascript:, vbscript: and data: URLs are refused in URL attributes, however they are written', () => {
  const bad = [
    'javascript:alert(1)', 'JavaScript:alert(1)', '  javascript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)',
    '\u0001javascript:alert(1)', 'vbscript:x', 'data:text/html,<script>1</script>', ' DATA:text/plain,x', 'jav\r\nascript:1',
  ];
  for (const value of bad) {
    for (const name of ['href', 'src', 'action', 'formaction', 'poster', 'HREF']) {
      assert.throws(() => h('a', { [name]: value }), TypeError, `${name}=${JSON.stringify(value)}`);
    }
  }
});

test('h: ordinary relative links, hash links and web links are accepted', () => {
  for (const value of ['#/', '#/data', '#/?q=a', 'data/x.csv', '../../', './a.css', 'https://example.org/', 'mailto:a@b.c', 'database/x', 'javascriptx', '']) {
    assert.doesNotThrow(() => h('a', { href: value }), JSON.stringify(value));
  }
});

test('h: a script-like value in an attribute that is not a URL is only text', () => {
  assert.doesNotThrow(() => h('p', { title: 'javascript:alert(1)', 'aria-label': 'data:x', 'data-x': 'javascript:1' }));
});

// ---- default h and clear ----

test('h (default): builds in the current document and follows a change of document', (t) => {
  const first = makeDocument();
  const second = makeDocument();
  const before = globalThis.document;
  t.after(() => { globalThis.document = before; });
  globalThis.document = first;
  assert.equal(defaultH('p', 'a').ownerDocument, first);
  globalThis.document = second;
  assert.equal(defaultH('p', 'b').ownerDocument, second);
  assert.equal(defaultH('p', { class: 'x' }, '<i>').textContent, '<i>');
});

test('clear: removes every child', () => {
  const el = h('div', h('p', 'a'), 'text', h('p', 'b'));
  assert.equal(el.childNodes.length, 3);
  clear(el);
  assert.equal(el.childNodes.length, 0);
  assert.equal(el.firstChild, null);
  clear(el);
  assert.equal(toHtml(el), '<div></div>');
});
