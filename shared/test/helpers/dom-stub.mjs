// Test helper: a small stand-in for the browser's document and window.
//
// It supports only what dom.mjs and app.mjs use: elements with attributes,
// children and listeners, text nodes, getElementById, a tag selector,
// focus tracking, and a window with a hash that fires `hashchange`.
// It is not a DOM. The browser tests (task 2.12) check the real thing.

class StubText {
  constructor(data) {
    this.nodeType = 3;
    this.data = data;
    this.parentNode = null;
  }

  get textContent() {
    return this.data;
  }
}

class StubElement {
  constructor(doc, tag) {
    this.nodeType = 1;
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
    this.attributes = new Map();
    this.childNodes = [];
    this.parentNode = null;
    this.listeners = new Map();
  }

  get firstChild() {
    return this.childNodes[0] ?? null;
  }

  get id() {
    return this.attributes.get('id') ?? '';
  }

  get textContent() {
    return this.childNodes.map((child) => child.textContent).join('');
  }

  /** Like the browser: setting text replaces every child with one text node (none for ""). */
  set textContent(value) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    if (String(value) !== '') this.appendChild(this.ownerDocument.createTextNode(String(value)));
  }

  get nextSibling() {
    const siblings = this.parentNode ? this.parentNode.childNodes : [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  insertBefore(child, reference) {
    if (reference === null || reference === undefined) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const at = this.childNodes.indexOf(reference);
    if (at === -1) throw new Error('insertBefore: the reference is not a child');
    child.parentNode = this;
    this.childNodes.splice(at, 0, child);
    return child;
  }

  /** Every element below this one for which `test(element)` is true, in document order. */
  findAll(test) {
    const found = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        if (test(child)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  removeChild(child) {
    const at = this.childNodes.indexOf(child);
    if (at === -1) throw new Error('removeChild: not a child');
    this.childNodes.splice(at, 1);
    child.parentNode = null;
    return child;
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  /** Call the listeners for `type`. Returns the event, so a test can read `defaultPrevented`. */
  dispatch(type, extra = {}) {
    const event = {
      type,
      target: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...extra,
    };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
    return event;
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  /** Tag selectors only: "h2", "a". */
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector) {
    const tag = selector.toUpperCase();
    const found = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        if (child.tagName === tag) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  findById(id) {
    if (this.id === id) return this;
    for (const child of this.childNodes) {
      if (child.nodeType !== 1) continue;
      const hit = child.findById(id);
      if (hit) return hit;
    }
    return null;
  }
}

class StubDocument {
  constructor() {
    this.activeElement = null;
    this.body = new StubElement(this, 'body');
  }

  createElement(tag) {
    return new StubElement(this, tag);
  }

  createTextNode(data) {
    return new StubText(String(data));
  }

  getElementById(id) {
    return this.body.findById(id);
  }
}

/** A document with the parts of the page shell that app.mjs looks for. */
export function makeDocument() {
  const doc = new StubDocument();
  const add = (parent, tag, attrs = {}) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  };
  add(doc.body, 'a', { id: 'skip-link', href: '#main' });
  add(doc.body, 'main', { id: 'main', tabindex: '-1' });
  add(doc.body, 'footer', { id: 'footer' });
  return doc;
}

/**
 * A window with `location.hash`, `history.replaceState` and `addEventListener`.
 * Setting `location.hash` to a new value adds a history entry and fires
 * `hashchange` straight away (a browser fires it a moment later).
 * `replaceState` changes the hash without an entry and without an event.
 */
export function makeWindow(initialHash = '', { deferHashchange = false } = {}) {
  const listeners = [];
  let queued = 0; // hashchange events that a browser has not delivered yet
  const deliver = () => {
    while (queued > 0) {
      queued--;
      for (const listener of listeners) listener({ type: 'hashchange' });
    }
  };
  const win = {
    entries: [initialHash],
    /**
     * Only with `deferHashchange`: the number of events waiting, and a way to deliver them. A real
     * browser changes `location.hash` at once and fires `hashchange` a moment later, and code that runs
     * in that gap sees the new hash but has not been told. Tests use this to reproduce that gap.
     */
    pendingHashchanges: () => queued,
    deliverHashchange: deliver,
    location: {
      get hash() { return win.entries[win.entries.length - 1]; },
      set hash(value) {
        const next = value.startsWith('#') ? value : `#${value}`;
        if (next === win.location.hash) return;
        win.entries.push(next);
        if (deferHashchange) queued++;
        else for (const listener of listeners) listener({ type: 'hashchange' });
      },
    },
    history: {
      replaceState(_state, _title, url) {
        win.entries[win.entries.length - 1] = url.startsWith('#') ? url : `#${url}`;
      },
    },
    addEventListener(type, listener) {
      if (type === 'hashchange') listeners.push(listener);
    },
  };
  return win;
}

/** HTML-like text of a node, with text escaped. Only for asserting in tests. */
export function toHtml(node) {
  if (node.nodeType === 3) {
    return node.data.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  const attrs = [...node.attributes]
    .map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`)
    .join('');
  const tag = node.tagName.toLowerCase();
  return `<${tag}${attrs}>${node.childNodes.map(toHtml).join('')}</${tag}>`;
}
