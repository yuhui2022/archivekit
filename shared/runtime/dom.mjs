// DOM helper (design section 6.5, tech rule "insert data only with text nodes").
//
// Browser code. It imports nothing. Every view builds its page with `h()`.
//
//   h('p', { class: 'note' }, 'Text', h('b', 'bold'), 42, [more, children], null)
//
// What `h()` does with its arguments:
//   - A string or number child becomes a text node, so markup in data is shown
//     as characters and never parsed. An empty string adds nothing.
//   - A node child is added as it is. An array child is flattened. null,
//     undefined, true and false add nothing. Anything else is an error.
//   - The second argument is the attributes when it is a plain object. Any other
//     value there is treated as the first child.
//   - A value of false, null or undefined leaves an attribute out. true writes
//     it with an empty value, as for `disabled`. A `class` array is joined.
//   - An `on<event>` attribute must be a function. It is added as a listener.
//
// What `h()` refuses, with a TypeError, because the page has a strict
// Content-Security-Policy and no inline script or style:
//   - the tags script, style, iframe, frame, frameset, object, embed, applet,
//     base, link and meta;
//   - a `style` attribute;
//   - an `on<event>` attribute that is not a function;
//   - a javascript:, vbscript: or data: URL in href, src, action, formaction or poster;
//   - a function or object as an ordinary attribute value.

const FORBIDDEN_TAGS = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base', 'link', 'meta',
]);
const TAG_PATTERN = /^[a-z][a-z0-9-]*$/;
const ATTRIBUTE_PATTERN = /^[a-z_][a-z0-9_.:-]*$/i;
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);
// Browsers ignore tabs, line breaks and other control characters inside a URL scheme,
// so the check removes them all before it looks at the scheme.
const SCRIPT_URL = /^(?:javascript|vbscript|data):/i;
const NON_PRINTING = /[\u0000-\u0020]/g;

const isAttributes = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && typeof value.nodeType !== 'number';

/**
 * Make an `h` function that builds nodes in `doc`.
 * @param {Document} doc  The browser's `document`, or a stand-in with createElement and createTextNode.
 */
export function makeH(doc) {
  const addChild = (parent, child) => {
    if (child === null || child === undefined || child === true || child === false) return;
    if (Array.isArray(child)) {
      for (const item of child) addChild(parent, item);
    } else if (typeof child === 'string') {
      if (child !== '') parent.appendChild(doc.createTextNode(child));
    } else if (typeof child === 'number' || typeof child === 'bigint') {
      parent.appendChild(doc.createTextNode(String(child)));
    } else if (typeof child === 'object' && typeof child.nodeType === 'number') {
      parent.appendChild(child);
    } else {
      throw new TypeError(`h(): a child must be text, a number or a node (got ${typeof child})`);
    }
  };

  const setAttribute = (element, name, value) => {
    if (!ATTRIBUTE_PATTERN.test(name)) throw new TypeError(`h(): "${name}" is not a valid attribute name`);
    const lower = name.toLowerCase();
    if (lower === 'style') throw new TypeError('h(): the style attribute is not allowed (the page has a strict Content-Security-Policy)');
    if (lower.startsWith('on')) {
      if (value === null || value === undefined || value === false) return;
      if (typeof value !== 'function') throw new TypeError(`h(): ${name} must be a function`);
      element.addEventListener(lower.slice(2), value);
      return;
    }
    if (value === null || value === undefined || value === false) return;
    if (typeof value === 'function' || (typeof value === 'object' && !(lower === 'class' && Array.isArray(value)))) {
      throw new TypeError(`h(): the value of ${name} must be text, a number or a boolean`);
    }
    const text = value === true ? '' : lower === 'class' && Array.isArray(value) ? value.filter(Boolean).join(' ') : String(value);
    if (URL_ATTRIBUTES.has(lower) && SCRIPT_URL.test(text.replace(NON_PRINTING, ''))) {
      throw new TypeError(`h(): ${name} may not hold a javascript:, vbscript: or data: URL`);
    }
    element.setAttribute(name, text);
  };

  return function h(tag, attributes, ...children) {
    if (typeof tag !== 'string' || !TAG_PATTERN.test(tag)) throw new TypeError(`h(): "${String(tag)}" is not a valid tag name`);
    if (FORBIDDEN_TAGS.has(tag)) throw new TypeError(`h(): the <${tag}> tag is not allowed`);
    const element = doc.createElement(tag);
    if (isAttributes(attributes)) {
      for (const [name, value] of Object.entries(attributes)) setAttribute(element, name, value);
    } else {
      children.unshift(attributes);
    }
    for (const child of children) addChild(element, child);
    return element;
  };
}

let cachedDocument = null;
let cachedH = null;

/** `h` bound to the page's `document`. */
export function h(...args) {
  const doc = globalThis.document;
  if (doc !== cachedDocument) {
    cachedH = makeH(doc);
    cachedDocument = doc;
  }
  return cachedH(...args);
}

/** Remove every child of `node`. */
export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}
