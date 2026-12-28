#!/usr/bin/env node
// Zero-dependency Node v26 test & verification suite for Aegis routing generator.
// Run with: node tests/verify.mjs
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_PREFIX = 'https://raw.githubusercontent.com/anten-ka/aegis/main/';
const UPSTREAM_STATS_PATH = '/Users/vitalijlitvinov/Documents/Claude/Projects/aegis/stats.json';

const readText = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

// ═══════════════════════════════════════════════════════════════════════════
// Minimal DOM + Browser Harness for running qrcode.js and app.js in node:vm
// ═══════════════════════════════════════════════════════════════════════════

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, '\u00a0');
}

function camelToKebab(s) {
  return s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

function kebabToCamel(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

class MockEvent {
  constructor(type, init = {}) {
    this.type = String(type);
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = Boolean(init.cancelable);
    this.defaultPrevented = false;
    this.propagationStopped = false;
    this.target = null;
    this.currentTarget = null;
    this.key = init.key ?? '';
    this.code = init.code ?? '';
    this.button = init.button ?? 0;
    this.metaKey = Boolean(init.metaKey);
    this.ctrlKey = Boolean(init.ctrlKey);
    this.shiftKey = Boolean(init.shiftKey);
    this.altKey = Boolean(init.altKey);
  }
  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  stopPropagation() {
    this.propagationStopped = true;
  }
}

class MockEventTarget {
  constructor() {
    this._listeners = new Map();
  }
  addEventListener(type, fn, opts) {
    if (typeof fn !== 'function') return;
    let list = this._listeners.get(type);
    if (!list) {
      list = [];
      this._listeners.set(type, list);
    }
    const once = Boolean(typeof opts === 'object' && opts && opts.once);
    if (!list.some((item) => item.fn === fn)) list.push({ fn, once });
  }
  removeEventListener(type, fn) {
    const list = this._listeners.get(type);
    if (!list) return;
    const idx = list.findIndex((item) => item.fn === fn);
    if (idx >= 0) list.splice(idx, 1);
  }
  _invokeListeners(event) {
    const list = this._listeners.get(event.type);
    if (!list || !list.length) return;
    event.currentTarget = this;
    for (const entry of [...list]) {
      if (entry.once) this.removeEventListener(event.type, entry.fn);
      entry.fn.call(this, event);
    }
  }
  dispatchEvent(event) {
    event.target = this;
    const pathNodes = [];
    let cur = this;
    while (cur) {
      pathNodes.push(cur);
      cur = cur.parentNode || (cur._ownerWindow && cur !== cur._ownerWindow ? cur._ownerWindow : null);
    }
    for (let i = 0; i < pathNodes.length; i++) {
      if (i > 0 && !event.bubbles) break;
      if (event.propagationStopped) break;
      pathNodes[i]._invokeListeners(event);
    }
    return !event.defaultPrevented;
  }
}

class MockNode extends MockEventTarget {
  constructor(nodeType, ownerDocument) {
    super();
    this.nodeType = nodeType;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
  }
  remove() {
    if (this.parentNode) {
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }
  }
  contains(other) {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
}

class MockText extends MockNode {
  constructor(data, ownerDocument) {
    super(3, ownerDocument);
    this.data = String(data);
  }
  get textContent() {
    return this.data;
  }
  set textContent(v) {
    this.data = v == null ? '' : String(v);
  }
}

class MockDocumentFragment extends MockNode {
  constructor(ownerDocument) {
    super(11, ownerDocument);
  }
  append(...nodes) {
    appendNodes(this, nodes);
  }
  appendChild(node) {
    appendNodes(this, [node]);
    return node;
  }
}

function appendNodes(parent, nodes) {
  for (const item of nodes) {
    if (item == null) continue;
    if (item.nodeType === 11) {
      const kids = [...item.childNodes];
      item.childNodes.length = 0;
      for (const k of kids) {
        k.parentNode = parent;
        parent.childNodes.push(k);
      }
      continue;
    }
    const node = item.nodeType ? item : new MockText(String(item), parent.ownerDocument || parent);
    if (node.parentNode) node.remove();
    node.parentNode = parent;
    parent.childNodes.push(node);
  }
}

function splitSelectorList(sel) {
  const parts = [];
  let depthParen = 0;
  let depthBracket = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (quote) {
      if (ch === quote && sel[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depthParen++;
    else if (ch === ')') depthParen--;
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket--;
    else if (ch === ',' && depthParen === 0 && depthBracket === 0) {
      parts.push(sel.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(sel.slice(start).trim());
  return parts.filter(Boolean);
}

function tokenizeComplexSelector(sel) {
  const tokens = [];
  let i = 0;
  const n = sel.length;
  while (i < n) {
    while (i < n && /\s/.test(sel[i])) i++;
    if (i >= n) break;
    if (sel[i] === '>') {
      tokens.push({ combinator: '>' });
      i++;
      continue;
    }
    const start = i;
    let depthParen = 0;
    let depthBracket = 0;
    let quote = null;
    while (i < n) {
      const ch = sel[i];
      if (quote) {
        if (ch === quote && sel[i - 1] !== '\\') quote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(') depthParen++;
      else if (ch === ')') depthParen--;
      else if (ch === '[') depthBracket++;
      else if (ch === ']') depthBracket--;
      else if (depthParen === 0 && depthBracket === 0 && (/\s/.test(ch) || ch === '>')) break;
      i++;
    }
    if (tokens.length && !tokens[tokens.length - 1].combinator) {
      tokens.push({ combinator: ' ' });
    }
    tokens.push({ compound: sel.slice(start, i) });
  }
  return tokens;
}

function matchesCompound(el, compound) {
  if (!el || el.nodeType !== 1) return false;
  let i = 0;
  const n = compound.length;
  while (i < n) {
    const ch = compound[i];
    if (ch === '*') {
      i++;
    } else if (ch === '#') {
      i++;
      const start = i;
      while (i < n && /[a-zA-Z0-9_-]/.test(compound[i])) i++;
      if (el.id !== compound.slice(start, i)) return false;
    } else if (ch === '.') {
      i++;
      const start = i;
      while (i < n && /[a-zA-Z0-9_-]/.test(compound[i])) i++;
      if (!el.classList.contains(compound.slice(start, i))) return false;
    } else if (ch === '[') {
      i++;
      const start = i;
      let quote = null;
      while (i < n) {
        const c = compound[i];
        if (quote) {
          if (c === quote && compound[i - 1] !== '\\') quote = null;
        } else if (c === '"' || c === "'") {
          quote = c;
        } else if (c === ']') {
          break;
        }
        i++;
      }
      const expr = compound.slice(start, i).trim();
      if (compound[i] === ']') i++;
      const m = expr.match(/^([a-zA-Z0-9_:-]+)(?:\s*([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+)))?$/);
      if (!m) return false;
      const attr = m[1].toLowerCase();
      const op = m[2];
      const expected = m[3] ?? m[4] ?? m[5];
      if (!op) {
        if (!el.hasAttribute(attr)) return false;
      } else {
        const actual = el.getAttribute(attr);
        if (actual == null) return false;
        if (op === '=' && actual !== expected) return false;
        if (op === '^=' && !actual.startsWith(expected)) return false;
        if (op === '$=' && !actual.endsWith(expected)) return false;
        if (op === '*=' && !actual.includes(expected)) return false;
        if (op === '~=' && !actual.split(/\s+/).includes(expected)) return false;
        if (op === '|=' && actual !== expected && !actual.startsWith(expected + '-')) return false;
      }
    } else if (ch === ':') {
      i++;
      const start = i;
      while (i < n && /[a-zA-Z0-9-]/.test(compound[i])) i++;
      const pseudo = compound.slice(start, i);
      if (pseudo === 'not' && compound[i] === '(') {
        i++;
        const innerStart = i;
        let depth = 1;
        while (i < n && depth > 0) {
          if (compound[i] === '(') depth++;
          else if (compound[i] === ')') depth--;
          if (depth > 0) i++;
        }
        const inner = compound.slice(innerStart, i);
        if (compound[i] === ')') i++;
        if (matchesSelector(el, inner)) return false;
      } else if (pseudo === 'checked') {
        if (!el.checked) return false;
      } else if (pseudo === 'disabled') {
        if (!el.disabled) return false;
      } else {
        return false;
      }
    } else {
      const start = i;
      while (i < n && /[a-zA-Z0-9_-]/.test(compound[i])) i++;
      const tag = compound.slice(start, i).toLowerCase();
      if (!tag || el.localName !== tag) return false;
    }
  }
  return true;
}

function matchesSingleSelector(el, sel) {
  const tokens = tokenizeComplexSelector(sel);
  if (!tokens.length) return false;
  let ti = tokens.length - 1;
  if (!matchesCompound(el, tokens[ti].compound)) return false;
  ti--;
  let cur = el;
  while (ti >= 0) {
    const comb = tokens[ti].combinator;
    ti--;
    const needed = tokens[ti].compound;
    ti--;
    if (comb === '>') {
      cur = cur.parentNode;
      if (!cur || cur.nodeType !== 1 || !matchesCompound(cur, needed)) return false;
    } else {
      let p = cur.parentNode;
      let matched = null;
      while (p && p.nodeType === 1) {
        if (matchesCompound(p, needed)) {
          matched = p;
          break;
        }
        p = p.parentNode;
      }
      if (!matched) return false;
      cur = matched;
    }
  }
  return true;
}

function matchesSelector(el, selector) {
  for (const part of splitSelectorList(selector)) {
    if (matchesSingleSelector(el, part)) return true;
  }
  return false;
}

function collectElements(root, predicate, limit = Infinity, out = []) {
  for (const child of root.childNodes) {
    if (child.nodeType !== 1) continue;
    if (predicate(child)) {
      out.push(child);
      if (out.length >= limit) return out;
    }
    collectElements(child, predicate, limit, out);
    if (out.length >= limit) return out;
  }
  return out;
}

class MockElement extends MockNode {
  constructor(tagName, ownerDocument, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super(1, ownerDocument);
    this.namespaceURI = namespaceURI;
    this.localName = String(tagName).toLowerCase();
    this.tagName = namespaceURI === 'http://www.w3.org/1999/xhtml' ? this.localName.toUpperCase() : this.localName;
    this._attrs = new Map();
    this._attrNames = new Map();
    this._value = '';
    this._checked = false;
    this._rect = { top: 100, left: 0, right: 400, bottom: 200, width: 400, height: 100 };
    this.offsetHeight = 100;
    this.offsetWidth = 400;

    const self = this;
    this.classList = {
      _list() {
        const raw = self._attrs.get('class') || '';
        return raw.trim() ? raw.trim().split(/\s+/) : [];
      },
      _save(arr) {
        if (arr.length) self._attrs.set('class', arr.join(' '));
        else self._attrs.delete('class');
      },
      contains(c) { return this._list().includes(c); },
      add(...cs) {
        const arr = this._list();
        for (const c of cs) if (c && !arr.includes(c)) arr.push(c);
        this._save(arr);
      },
      remove(...cs) {
        const arr = this._list().filter((c) => !cs.includes(c));
        this._save(arr);
      },
      toggle(c, force) {
        const has = this.contains(c);
        const want = force === undefined ? !has : Boolean(force);
        if (want) this.add(c); else this.remove(c);
        return want;
      },
      [Symbol.iterator]() { return this._list()[Symbol.iterator](); },
    };

    this.dataset = new Proxy({}, {
      get(_, prop) {
        if (typeof prop !== 'string') return undefined;
        const val = self.getAttribute('data-' + camelToKebab(prop));
        return val === null ? undefined : val;
      },
      set(_, prop, val) {
        self.setAttribute('data-' + camelToKebab(String(prop)), String(val));
        return true;
      },
      deleteProperty(_, prop) {
        self.removeAttribute('data-' + camelToKebab(String(prop)));
        return true;
      },
      ownKeys() {
        const keys = [];
        for (const k of self._attrs.keys()) {
          if (k.startsWith('data-')) keys.push(kebabToCamel(k.slice(5)));
        }
        return keys;
      },
      getOwnPropertyDescriptor(_, prop) {
        const attr = 'data-' + camelToKebab(String(prop));
        if (!self._attrs.has(attr)) return undefined;
        return { configurable: true, enumerable: true, value: self._attrs.get(attr) };
      },
    });
  }

  getAttribute(k) {
    const key = String(k).toLowerCase();
    return this._attrs.has(key) ? this._attrs.get(key) : null;
  }
  setAttribute(k, v) {
    const rawKey = String(k);
    const key = rawKey.toLowerCase();
    const val = String(v);
    this._attrs.set(key, val);
    this._attrNames.set(key, rawKey);
    if (key === 'value' && this.localName === 'input') this._value = val;
    if (key === 'checked' && this.localName === 'input') this._checked = true;
  }
  removeAttribute(k) {
    const key = String(k).toLowerCase();
    this._attrs.delete(key);
    this._attrNames.delete(key);
    if (key === 'checked' && this.localName === 'input') this._checked = false;
  }
  hasAttribute(k) {
    return this._attrs.has(String(k).toLowerCase());
  }

  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
  get inert() { return this.hasAttribute('inert'); }
  set inert(v) { if (v) this.setAttribute('inert', ''); else this.removeAttribute('inert'); }
  get open() { return this.hasAttribute('open'); }
  set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
  get tabIndex() {
    const a = this.getAttribute('tabindex');
    if (a != null) return Number(a);
    return (this.localName === 'button' || this.localName === 'a' || this.localName === 'input') ? 0 : -1;
  }
  set tabIndex(v) { this.setAttribute('tabindex', String(v)); }

  get value() { return this._value; }
  set value(v) { this._value = v == null ? '' : String(v); }
  get checked() { return this._checked; }
  set checked(v) { this._checked = Boolean(v); }

  get href() { return this.getAttribute('href') || ''; }
  set href(v) { this.setAttribute('href', v); }
  get src() { return this.getAttribute('src') || ''; }
  set src(v) { this.setAttribute('src', v); }
  get rel() { return this.getAttribute('rel') || ''; }
  set rel(v) { this.setAttribute('rel', v); }
  get title() { return this.getAttribute('title') || ''; }
  set title(v) { this.setAttribute('title', v); }
  get type() { return this.getAttribute('type') || ''; }
  set type(v) { this.setAttribute('type', v); }
  get placeholder() { return this.getAttribute('placeholder') || ''; }
  set placeholder(v) { this.setAttribute('placeholder', v); }
  get download() { return this.getAttribute('download') || ''; }
  set download(v) { this.setAttribute('download', v); }
  get role() { return this.getAttribute('role') || ''; }
  set role(v) { this.setAttribute('role', v); }
  get alt() { return this.getAttribute('alt') || ''; }
  set alt(v) { this.setAttribute('alt', v); }
  get target() { return this.getAttribute('target') || ''; }
  set target(v) { this.setAttribute('target', v); }

  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }

  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(v) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes.length = 0;
    const s = v == null ? '' : String(v);
    if (s !== '') appendNodes(this, [new MockText(s, this.ownerDocument)]);
  }

  append(...nodes) { appendNodes(this, nodes); }
  prepend(...nodes) {
    const tmp = [];
    for (const item of nodes) {
      if (item == null) continue;
      const node = item.nodeType ? item : new MockText(String(item), this.ownerDocument);
      if (node.parentNode) node.remove();
      node.parentNode = this;
      tmp.push(node);
    }
    this.childNodes.unshift(...tmp);
  }
  appendChild(node) { appendNodes(this, [node]); return node; }
  removeChild(node) {
    const idx = this.childNodes.indexOf(node);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }
  replaceChildren(...nodes) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes.length = 0;
    appendNodes(this, nodes);
  }

  matches(sel) { return matchesSelector(this, sel); }
  closest(sel) {
    let cur = this;
    while (cur && cur.nodeType === 1) {
      if (matchesSelector(cur, sel)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelector(sel) {
    return collectElements(this, (el) => matchesSelector(el, sel), 1)[0] || null;
  }
  querySelectorAll(sel) {
    return collectElements(this, (el) => matchesSelector(el, sel));
  }
  getBoundingClientRect() { return { ...this._rect }; }
  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
    this.dispatchEvent(new MockEvent('focus', { bubbles: false }));
    this.dispatchEvent(new MockEvent('focusin', { bubbles: true }));
  }
  blur() {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null;
    this.dispatchEvent(new MockEvent('blur', { bubbles: false }));
  }
  select() {}
  scrollIntoView() {}
  click() {
    if (this.disabled) return;
    const ev = new MockEvent('click', { bubbles: true, cancelable: true, button: 0 });
    this.dispatchEvent(ev);
    if (this.localName === 'a' && this.hasAttribute('download') && this.ownerDocument && typeof this.ownerDocument._onDownloadClick === 'function') {
      this.ownerDocument._onDownloadClick({
        href: this.href,
        download: this.download,
        defaultPrevented: ev.defaultPrevented,
      });
    }
    if (!ev.defaultPrevented && this.localName === 'input' && this.type === 'checkbox') {
      this.checked = !this.checked;
      this.dispatchEvent(new MockEvent('change', { bubbles: true }));
    }
  }
}

class MockDocument extends MockNode {
  constructor() {
    super(9, null);
    this.ownerDocument = this;
    this.documentElement = null;
    this.head = null;
    this.body = null;
    this.activeElement = null;
    this.title = '';
  }
  appendChild(node) {
    appendNodes(this, [node]);
    return node;
  }
  createElement(tag) {
    return new MockElement(tag, this);
  }
  createElementNS(ns, tag) {
    return new MockElement(tag, this, ns);
  }
  createTextNode(text) {
    return new MockText(text, this);
  }
  createDocumentFragment() {
    return new MockDocumentFragment(this);
  }
  getElementById(id) {
    return collectElements(this, (el) => el.id === id, 1)[0] || null;
  }
  querySelector(sel) {
    return collectElements(this, (el) => matchesSelector(el, sel), 1)[0] || null;
  }
  querySelectorAll(sel) {
    return collectElements(this, (el) => matchesSelector(el, sel));
  }
}

function parseHtmlToDocument(html) {
  const doc = new MockDocument();
  const stack = [doc];
  const tokenRe = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][a-zA-Z0-9-]*)\s*>|<([a-zA-Z][a-zA-Z0-9-]*)(\s(?:[^>"']|"[^"]*"|'[^']*')*)?\s*(\/?)>|([^<]+)/gi;
  let m;
  while ((m = tokenRe.exec(html)) !== null) {
    const raw = m[0];
    if (raw.startsWith('<!--') || /^<!doctype/i.test(raw)) continue;
    if (m[1]) {
      const closeTag = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].localName === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (m[2]) {
      const tag = m[2].toLowerCase();
      const attrsStr = m[3] || '';
      const selfClose = Boolean(m[4]);
      const el = doc.createElement(tag);
      const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let am;
      while ((am = attrRe.exec(attrsStr)) !== null) {
        const val = am[2] ?? am[3] ?? am[4] ?? '';
        el.setAttribute(am[1], decodeEntities(val));
      }
      stack[stack.length - 1].appendChild(el);
      if (tag === 'html' && !doc.documentElement) doc.documentElement = el;
      if (tag === 'head' && !doc.head) doc.head = el;
      if (tag === 'body' && !doc.body) doc.body = el;
      if (!selfClose && !VOID_TAGS.has(tag)) stack.push(el);
      continue;
    }
    if (m[5]) {
      const parent = stack[stack.length - 1];
      if (parent.localName === 'title') {
        doc.title = decodeEntities(m[5]);
      }
      parent.appendChild(doc.createTextNode(decodeEntities(m[5])));
    }
  }
  return doc;
}

function escapeXmlText(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(s) {
  return escapeXmlText(s).replace(/"/g, '&quot;');
}

function serializeXmlNode(node, parentNs = null) {
  if (!node) return '';
  if (node.nodeType === 3) return escapeXmlText(node.data);
  if (node.nodeType === 11 || node.nodeType === 9) {
    return node.childNodes.map((c) => serializeXmlNode(c, parentNs)).join('');
  }
  if (node.nodeType !== 1) return '';
  const tag = node.localName;
  const ns = node.namespaceURI || null;
  let out = '<' + tag;
  if (ns && ns !== parentNs && !node.hasAttribute('xmlns')) {
    out += ' xmlns="' + escapeXmlAttr(ns) + '"';
  }
  for (const [k, v] of node._attrs.entries()) {
    const attrName = (node._attrNames && node._attrNames.get(k)) || k;
    out += ' ' + attrName + '="' + escapeXmlAttr(v) + '"';
  }
  if (!node.childNodes.length) return out + '/>';
  out += '>';
  for (const child of node.childNodes) {
    out += serializeXmlNode(child, ns);
  }
  return out + '</' + tag + '>';
}

class MockXMLSerializer {
  serializeToString(node) {
    return serializeXmlNode(node, null);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Fixture & Sandbox Factory
// ═══════════════════════════════════════════════════════════════════════════

const ALL_LIST_KEYS = ['yandex', 'ru-services', 'vk', 'whitelist'];
const ALL_LIST_COMBOS = [];
for (let mask = 1; mask < (1 << ALL_LIST_KEYS.length); mask++) {
  ALL_LIST_COMBOS.push(ALL_LIST_KEYS.filter((_, i) => (mask >> i) & 1).join('_'));
}
const HAPP_DNS_SUFFIXES = ['', '-gg', '-nodns'];

function makeStatsFixture(overrides = {}) {
  const files = {
    'xray/aegis-ip.dat': { core: 'Xray', count: 4192, size: 40045 },
    'xray/aegis-site.dat': { core: 'Xray', count: 990, size: 10245 },
    'mihomo/yandex-ip.txt': { core: 'mihomo', count: 732, size: 13318 },
    'mihomo/yandex-domain.txt': { core: 'mihomo', count: 100, size: 1501 },
    'mihomo/ru-services-ip.txt': { core: 'mihomo', count: 2566, size: 44267 },
    'mihomo/ru-services-domain.txt': { core: 'mihomo', count: 307, size: 6427 },
    'mihomo/vk-ip.txt': { core: 'mihomo', count: 472, size: 8211 },
    'mihomo/vk-domain.txt': { core: 'mihomo', count: 63, size: 873 },
    'mihomo/whitelist-ip.txt': { core: 'mihomo', count: 422, size: 7940 },
    'mihomo/whitelist-domain.txt': { core: 'mihomo', count: 520, size: 9612 },
    'amnezia/yandex.json': { core: 'AmneziaVPN', count: 650, size: 34123 },
    'amnezia/ru-services.json': { core: 'AmneziaVPN', count: 2497, size: 130123 },
    'amnezia/vk.json': { core: 'AmneziaVPN', count: 444, size: 23139 },
    'amnezia/whitelist.json': { core: 'AmneziaVPN', count: 380, size: 19840 },
    'shadowrocket/yandex.list': { core: 'Shadowrocket', count: 832, size: 29987 },
    'shadowrocket/ru-services.list': { core: 'Shadowrocket', count: 2873, size: 103220 },
    'shadowrocket/vk.list': { core: 'Shadowrocket', count: 535, size: 18860 },
    'shadowrocket/whitelist.list': { core: 'Shadowrocket', count: 942, size: 33410 },
    'sing-box/geosite-aegis-yandex.json': { core: 'sing-box', count: 100, size: 2069 },
    'sing-box/geoip-aegis-yandex.json': { core: 'sing-box', count: 732, size: 18504 },
    'sing-box/geosite-aegis-ru-services.json': { core: 'sing-box', count: 307, size: 8030 },
    'sing-box/geoip-aegis-ru-services.json': { core: 'sing-box', count: 2566, size: 62291 },
    'sing-box/geosite-aegis-vk.json': { core: 'sing-box', count: 63, size: 1256 },
    'sing-box/geoip-aegis-vk.json': { core: 'sing-box', count: 472, size: 11577 },
    'sing-box/geosite-aegis-whitelist.json': { core: 'sing-box', count: 520, size: 12180 },
    'sing-box/geoip-aegis-whitelist.json': { core: 'sing-box', count: 422, size: 10420 },
    'lists/yandex-v4.txt': { core: 'list', count: 650, size: 11370 },
    'lists/yandex-v6.txt': { core: 'list', count: 82, size: 1948 },
    'lists/ru-services-v4.txt': { core: 'list', count: 2497, size: 42725 },
    'lists/ru-services-v6.txt': { core: 'list', count: 69, size: 1542 },
    'lists/vk-v4.txt': { core: 'list', count: 444, size: 7596 },
    'lists/vk-v6.txt': { core: 'list', count: 28, size: 615 },
    'lists/whitelist-v4.txt': { core: 'list', count: 380, size: 6520 },
    'lists/whitelist-v6.txt': { core: 'list', count: 42, size: 960 },
  };
  for (const c of ALL_LIST_COMBOS) {
    const parts = c.split('_').length;
    files[`wireguard/${c}-allowedips-compact.txt`] = { core: 'WireGuard / AmneziaWG', count: 381, size: 5204 };
    files[`wireguard/${c}-allowedips-full.txt`] = { core: 'WireGuard / AmneziaWG', count: 6745, size: 132368 };
    for (const act of ['direct', 'block']) {
      for (const suf of HAPP_DNS_SUFFIXES) {
        files[`happ/${c}-${act}${suf}.json`] = { core: 'Happ / INCY', count: parts, size: 540 };
      }
    }
  }
  return {
    format: 1,
    generated: Math.floor(Date.now() / 1000) - 3600,
    lists: {
      yandex: {
        title: 'Яндекс',
        whole: 47,
        point: 730,
        v4: 650,
        v6: 82,
        domains: 100,
        sites: ['yandex.ru', 'yandex@mail', 'yandex@kinopoisk.ru', 'yandex@market'],
        outside: [],
      },
      'ru-services': {
        title: 'Другие сервисы рунета',
        whole: 210,
        point: 2870,
        v4: 2497,
        v6: 69,
        domains: 307,
        sites: ['tbank.ru', 'sberbank.ru', 'ozon.ru', 'gosuslugi.ru'],
        outside: ['mos.ru'],
      },
      vk: {
        title: 'ВК',
        whole: 33,
        point: 519,
        v4: 444,
        v6: 28,
        domains: 63,
        sites: ['vk.com', 'mail.ru', 'mailru@other', 'vk@vkplay.ru', 'aliexpress.ru', 'cian.ru', 'dzen.ru'],
        outside: ['aliexpress.ru', 'cian.ru'],
      },
      whitelist: {
        title: 'RoscomVPN (рунет и банки)',
        whole: 65,
        point: 410,
        v4: 380,
        v6: 42,
        domains: 520,
        sites: ['sberbank.ru', 'tbank.ru', 'vtb.ru', 'gosuslugi.ru', 'nalog.ru'],
        outside: [],
      },
    },
    files,
    ...overrides,
  };
}

const DEFAULT_MIHOMO_FILES = {
  'mihomo/yandex-domain.txt': '+.yandex.ru\n+.ya.ru\n+.xn--d1acpjx3f.xn--p1ai\n+.kinopoisk.ru\n',
  'mihomo/yandex-ip.txt': '77.88.55.242/32\n77.88.0.0/18\n2a02:6b8::/32\n',
  'mihomo/ru-services-domain.txt': '+.tbank.ru\n+.sberbank.ru\n+.ozon.ru\n+.gosuslugi.ru\n+.www.genotek.ru\n+.lk.genotek.ru\n',
  'mihomo/ru-services-ip.txt': '194.186.207.0/24\n',
  'mihomo/vk-domain.txt': '+.vk.com\n+.mail.ru\n+.vkplay.ru\n+.aliexpress.ru\n+.cian.ru\n',
  'mihomo/vk-ip.txt': '87.240.128.0/18\n2a00:1fa0::/32\n',
  'mihomo/whitelist-domain.txt': '+.tbank.ru\n+.sberbank.ru\n+.vtb.ru\n+.gosuslugi.ru\n+.nalog.ru\n',
  'mihomo/whitelist-ip.txt': '194.54.14.0/24\n2a00:1370::/32\n',
};

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((r) => setImmediate(r));
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function createSandbox(opts = {}) {
  const html = readText('index.html');
  const qrcodeSrc = readText('vendor', 'qrcode-generator', 'qrcode.js');
  const appSrc = readText('app.js');

  const doc = parseHtmlToDocument(html);
  const timers = new Set();
  const fetchCalls = [];
  const historyCalls = [];
  const clipboardWriteTextCalls = [];
  const clipboardWriteCalls = [];
  const windowOpenCalls = [];
  const createdObjectUrls = [];
  const revokedObjectUrls = [];
  const scrollToCalls = [];
  const downloadClicks = [];

  doc._onDownloadClick = (entry) => {
    downloadClicks.push(entry);
  };

  const statsData = 'stats' in opts ? opts.stats : makeStatsFixture();
  const mihomoFiles = { ...DEFAULT_MIHOMO_FILES, ...(opts.mihomoFiles || {}) };
  const routeOverrides = opts.routes || {};

  const phoneMode = Boolean(opts.phone || opts.isPhone);
  const mediaState = {
    phone: phoneMode,
    laptop: Boolean(opts.laptop),
    full: opts.full !== undefined ? Boolean(opts.full) : !phoneMode,
    calm: Boolean(opts.calm),
  };
  const mediaListeners = new Map();

  function evalMedia(query) {
    if (query.includes('max-width: 767.98px')) return mediaState.phone;
    if (query.includes('min-width: 1024px') && query.includes('max-width: 1199.98px')) return mediaState.laptop;
    if (query.includes('min-width: 1436px')) return mediaState.full;
    if (query.includes('prefers-reduced-motion')) return mediaState.calm;
    return false;
  }

  function matchMedia(query) {
    const mql = {
      media: query,
      get matches() { return evalMedia(query); },
      addEventListener(type, fn) {
        if (type !== 'change') return;
        let list = mediaListeners.get(query);
        if (!list) { list = []; mediaListeners.set(query, list); }
        list.push(fn);
      },
      removeEventListener(type, fn) {
        const list = mediaListeners.get(query);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      addListener(fn) { this.addEventListener('change', fn); },
      removeListener(fn) { this.removeEventListener('change', fn); },
    };
    return mql;
  }

  function makeStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
      setItem: (k, v) => { map.set(String(k), String(v)); },
      removeItem: (k) => { map.delete(String(k)); },
      clear: () => { map.clear(); },
      get length() { return map.size; },
      key: (i) => [...map.keys()][i] ?? null,
    };
  }

  const location = {
    origin: 'https://aegis-routing.github.io',
    hostname: 'aegis-routing.github.io',
    pathname: opts.pathname || '/',
    search: opts.search ? (opts.search.startsWith('?') ? opts.search : '?' + opts.search) : '',
    hash: opts.hash ? (opts.hash.startsWith('#') ? opts.hash : '#' + opts.hash) : '',
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };

  const history = {
    replaceState(state, title, url) {
      historyCalls.push({ state, title, url });
      if (url != null) {
        const u = new URL(String(url), location.href);
        location.pathname = u.pathname;
        location.search = u.search;
        location.hash = u.hash;
      }
    },
    pushState(state, title, url) {
      this.replaceState(state, title, url);
    },
  };

  class MockClipboardItem {
    constructor(items) {
      this._items = items;
      this.types = Object.keys(items);
      for (const v of Object.values(items)) {
        if (v && typeof v.catch === 'function') v.catch(() => {});
      }
    }
    async getType(type) {
      return await this._items[type];
    }
  }

  let clipboardWriteImpl = opts.clipboardWrite || (async (items) => {
    const resolved = [];
    for (const item of items) {
      const val = await item.getType('text/plain');
      resolved.push(typeof val === 'string' ? val : await val.text());
    }
    return resolved.join('');
  });

  let clipboardWriteTextImpl = opts.clipboardWriteText || (async (text) => String(text));

  const navigatorObj = {
    userAgent: 'Mozilla/5.0',
    clipboard: {
      write(items) {
        clipboardWriteCalls.push({ items });
        try {
          return Promise.resolve(clipboardWriteImpl(items));
        } catch (err) {
          return Promise.reject(err);
        }
      },
      writeText(text) {
        clipboardWriteTextCalls.push(String(text));
        try {
          return Promise.resolve(clipboardWriteTextImpl(text));
        } catch (err) {
          return Promise.reject(err);
        }
      },
    },
  };

  function makeResponse(status, bodyText) {
    const textStr = typeof bodyText === 'string' ? bodyText : JSON.stringify(bodyText);
    return {
      ok: status >= 200 && status < 300,
      status,
      async text() { return textStr; },
      async json() { return vm.runInContext('JSON.parse', ctx)(textStr); },
      async arrayBuffer() { return new TextEncoder().encode(textStr).buffer; },
    };
  }

  let customFetch = opts.fetchHandler || null;

  async function mockFetch(url, init) {
    const urlStr = String(url);
    assert.ok(
      urlStr.startsWith(RAW_PREFIX),
      `Non-allowlisted fetch origin detected at runtime: ${urlStr}`,
    );
    const rel = urlStr.slice(RAW_PREFIX.length);
    fetchCalls.push({ url: urlStr, rel, init });

    if (init && init.signal && init.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (customFetch) {
      const res = await customFetch(rel, urlStr, init, makeResponse);
      if (res !== undefined) return res;
    }

    if (Object.prototype.hasOwnProperty.call(routeOverrides, rel)) {
      const entry = routeOverrides[rel];
      if (typeof entry === 'function') return entry(rel, urlStr, init, makeResponse);
      return makeResponse(entry.status ?? 200, entry.body ?? '');
    }

    if (rel === 'stats.json') {
      return makeResponse(200, statsData);
    }
    if (Object.prototype.hasOwnProperty.call(mihomoFiles, rel)) {
      return makeResponse(200, mihomoFiles[rel]);
    }
    if (rel.startsWith('happ/') && rel.endsWith('.json')) {
      const name = rel.slice(5, -5);
      const isGg = name.endsWith('-gg');
      const isNoDns = name.endsWith('-nodns');
      const baseName = isGg ? name.slice(0, -3) : (isNoDns ? name.slice(0, -6) : name);
      const isBlock = baseName.endsWith('-block');
      const comboName = baseName.replace(/-(?:direct|block)$/, '');
      const cats = comboName.split('_').filter(Boolean);
      const body = {
        Name: 'Aegis: ' + name,
        GlobalProxy: 'true',
        Geoipurl: RAW_PREFIX + 'xray/aegis-ip.dat',
        Geositeurl: RAW_PREFIX + 'xray/aegis-site.dat',
        LastUpdated: String(Math.floor(Date.now() / 1000)),
        DnsHosts: {},
        DirectSites: isBlock ? [] : cats.map((c) => 'geosite:' + c),
        DirectIp: (isBlock ? [] : cats.map((c) => 'geoip:' + c)).concat(['geoip:private']),
        ProxySites: [],
        ProxyIp: [],
        BlockSites: isBlock ? cats.map((c) => 'geosite:' + c) : [],
        BlockIp: isBlock ? cats.map((c) => 'geoip:' + c) : [],
        DomainStrategy: 'IPIfNonMatch',
        FakeDNS: 'false',
      };
      if (!isNoDns) {
        body.RemoteDNSType = 'DoH';
        body.RemoteDNSDomain = isGg ? 'https://dns.google/dns-query' : 'https://cloudflare-dns.com/dns-query';
        body.RemoteDNSIP = isGg ? '8.8.8.8' : '1.1.1.1';
        body.DomesticDNSType = 'DoU';
        body.DomesticDNSDomain = '';
        body.DomesticDNSIP = '77.88.8.8';
      }
      return makeResponse(200, body);
    }
    if (rel.startsWith('wireguard/') && rel.endsWith('.txt')) {
      return makeResponse(200, 'AllowedIPs = 1.0.0.0/8, 2.0.0.0/7, 4.0.0.0/6');
    }
    if (rel.startsWith('xray/') || rel.startsWith('amnezia/') || rel.startsWith('shadowrocket/')) {
      return makeResponse(200, 'mock-binary-or-list-content');
    }
    return makeResponse(404, 'Not Found');
  }

  class MockURL extends URL {
    static createObjectURL(blob) {
      const u = 'blob:aegis-test/' + (createdObjectUrls.length + 1);
      createdObjectUrls.push({ url: u, blob });
      return u;
    }
    static revokeObjectURL(u) {
      revokedObjectUrls.push(u);
    }
  }

  class MockIntersectionObserver {
    constructor(cb) { this.cb = cb; this.targets = []; }
    observe(el) { this.targets.push(el); }
    disconnect() { this.targets.length = 0; }
  }

  class MockResizeObserver {
    constructor(cb) { this.cb = cb; this.targets = []; }
    observe(el) { this.targets.push(el); }
    disconnect() { this.targets.length = 0; }
  }

  const winTarget = new MockEventTarget();
  doc._ownerWindow = winTarget;

  const trackedSetTimeout = (fn, ms, ...args) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn(...args);
    }, ms);
    timers.add(id);
    return id;
  };
  const trackedClearTimeout = (id) => {
    timers.delete(id);
    clearTimeout(id);
  };

  const sandbox = {
    document: doc,
    location,
    history,
    navigator: navigatorObj,
    matchMedia,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    fetch: mockFetch,
    ClipboardItem: opts.disableClipboardItem ? undefined : MockClipboardItem,
    Blob,
    URL: MockURL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    AbortController,
    AbortSignal,
    btoa,
    atob,
    Event: MockEvent,
    KeyboardEvent: MockEvent,
    MouseEvent: MockEvent,
    Node: MockNode,
    Element: MockElement,
    HTMLElement: MockElement,
    XMLSerializer: MockXMLSerializer,
    IntersectionObserver: MockIntersectionObserver,
    ResizeObserver: MockResizeObserver,
    requestAnimationFrame: (cb) => trackedSetTimeout(() => cb(Date.now()), 0),
    cancelAnimationFrame: (id) => trackedClearTimeout(id),
    setTimeout: trackedSetTimeout,
    clearTimeout: trackedClearTimeout,
    queueMicrotask,
    scrollY: 0,
    innerHeight: 900,
    innerWidth: 1440,
    scrollTo: (...args) => { scrollToCalls.push(args); },
    open: (...args) => { windowOpenCalls.push(args); return null; },
    addEventListener: winTarget.addEventListener.bind(winTarget),
    removeEventListener: winTarget.removeEventListener.bind(winTarget),
    dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
    console,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(qrcodeSrc, ctx, { filename: 'vendor/qrcode-generator/qrcode.js' });
  vm.runInContext(appSrc, ctx, { filename: 'app.js' });

  return {
    ctx,
    window: sandbox,
    document: doc,
    $: (id) => doc.getElementById(id),
    fetchCalls,
    historyCalls,
    clipboardWriteCalls,
    clipboardWriteTextCalls,
    windowOpenCalls,
    createdObjectUrls,
    revokedObjectUrls,
    scrollToCalls,
    downloadClicks,
    setFetchHandler(fn) { customFetch = fn; },
    setClipboardWrite(fn) { clipboardWriteImpl = fn; },
    setClipboardWriteText(fn) { clipboardWriteTextImpl = fn; },
    setMedia(patch) {
      Object.assign(mediaState, patch);
      for (const [q, fns] of mediaListeners.entries()) {
        for (const fn of fns) fn({ matches: evalMedia(q), media: q });
      }
    },
    cleanup() {
      for (const id of timers) clearTimeout(id);
      timers.clear();
    },
  };
}

function setLists(env, wanted) {
  const wantSet = new Set(wanted);
  for (const btn of env.$('lists').querySelectorAll('[data-k]')) {
    const isChecked = btn.getAttribute('aria-checked') === 'true';
    const shouldBe = wantSet.has(btn.dataset.k);
    if (isChecked !== shouldBe) btn.click();
  }
}

function selectApp(env, appKey) {
  const btn = env.$('apps').querySelector(`[data-k="${appKey}"]`);
  assert.ok(btn, `App button not found: ${appKey}`);
  btn.click();
}

function selectAction(env, actKey) {
  const btn = env.$('action').querySelector(`[data-k="${actKey}"]`);
  assert.ok(btn, `Action button not found: ${actKey}`);
  btn.click();
}

function setDomIp(env, domVal, ipVal) {
  const boxes = env.$('extra').querySelectorAll('input[type="checkbox"]');
  assert.equal(boxes.length, 2, 'Expected 2 checkboxes (dom, ip) in #extra');
  if (boxes[0].checked !== domVal) {
    boxes[0].checked = domVal;
    boxes[0].dispatchEvent(new MockEvent('change', { bubbles: true }));
  }
  if (boxes[1].checked !== ipVal) {
    boxes[1].checked = ipVal;
    boxes[1].dispatchEvent(new MockEvent('change', { bubbles: true }));
  }
}

function getDnsButton(env, dnsKey) {
  const btn = env.$('extra').querySelector(`[aria-labelledby="seg-dns"] [data-v="${dnsKey}"]`)
    || env.$('extra').querySelector(`[data-v="${dnsKey}"]`);
  assert.ok(btn, `DNS button not found: ${dnsKey}`);
  return btn;
}

function selectDns(env, dnsKey) {
  const btn = getDnsButton(env, dnsKey);
  if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
}

function getDnsPressed(env, dnsKey) {
  return getDnsButton(env, dnsKey).getAttribute('aria-pressed');
}

function findButtonByText(container, pattern) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return container.querySelectorAll('button').find((b) => re.test(b.textContent));
}

async function runLookupQuery(env, query) {
  const input = env.$('lookup-in');
  assert.ok(input, '#lookup-in input must exist');
  input.value = query;
  input.dispatchEvent(new MockEvent('input', { bubbles: true }));
  input.dispatchEvent(new MockEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await flush(12);
  // Allow 80ms debounce if Enter did not trigger immediate evaluation.
  const res = env.$('lookup-res');
  if (res && (res.hidden || /загружа|проверя/i.test(res.textContent))) {
    await sleep(110);
    await flush(12);
  }
  return res;
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Static Security, CSP & .gitignore Gate
// ═══════════════════════════════════════════════════════════════════════════

describe('1. Static Security, CSP & .gitignore Gate', () => {
  const rawHtml = readText('index.html');
  const html = rawHtml.replace(/<!--[\s\S]*?-->/g, '');
  const appJs = readText('app.js');
  const aegisCss = readText('aegis.css');
  const gitignore = readText('.gitignore');

  test('.gitignore ignores _local_aegis', () => {
    const lines = gitignore.split(/\r?\n/).map((line) => line.trim());
    assert.ok(
      lines.some((line) => line === '_local_aegis' || line === '_local_aegis/'),
      '.gitignore must contain _local_aegis',
    );
  });

  test('index.html enforces exact CSP meta policy', () => {
    const cspTag = html.match(/<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/i);
    assert.ok(cspTag, 'CSP <meta> tag is missing from index.html');
    const contentMatch = cspTag[0].match(/content\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    assert.ok(contentMatch, 'CSP <meta> is missing content attribute');
    const content = contentMatch[1] ?? contentMatch[2];
    const directives = content.split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter(Boolean);

    const required = [
      "default-src 'self'",
      "script-src 'self'",
      "connect-src 'self' https://raw.githubusercontent.com",
      "img-src 'self' data:",
      "style-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ];
    for (const dir of required) {
      assert.ok(directives.includes(dir), `CSP missing required directive: ${dir}`);
    }
    assert.ok(!/unsafe-inline|unsafe-eval/i.test(content), 'CSP must not allow unsafe-inline or unsafe-eval');
  });

  test('index.html has zero inline styles, scripts, or event handlers and has required metadata & DOM hooks', () => {
    for (const m of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
      const attrs = m[2];
      assert.ok(!/\sstyle\s*=/i.test(attrs), `Inline style= attribute forbidden in index.html: ${m[0]}`);
      assert.ok(!/\son[a-z]+\s*=/i.test(attrs), `Inline on*= event handler forbidden in index.html: ${m[0]}`);
    }

    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length >= 2, 'Expected vendor qrcode.js and app.js <script> tags');
    for (const [, attrs, body] of scripts) {
      assert.equal(body.trim(), '', 'Inline <script> body is forbidden in index.html');
      const src = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      assert.ok(src, '<script> tag must have src attribute');
      const srcVal = src[1] ?? src[2];
      assert.ok(!/^(?:https?:)?\/\//i.test(srcVal), `External script src forbidden: ${srcVal}`);
    }

    const viewport = html.match(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i);
    assert.ok(viewport && /viewport-fit=cover/i.test(viewport[0]), 'viewport meta must include viewport-fit=cover');

    const canonical = html.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i);
    assert.ok(canonical && /\bhref\s*=\s*["']https:\/\/[^"']+["']/i.test(canonical[0]), 'Missing canonical link');

    const ogTitle = html.match(/<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*>/i);
    assert.ok(ogTitle && /\bcontent\s*=\s*["'][^"']+["']/i.test(ogTitle[0]), 'Missing og:title meta');

    const ogDesc = html.match(/<meta\b[^>]*property\s*=\s*["']og:description["'][^>]*>/i);
    assert.ok(ogDesc && /\bcontent\s*=\s*["'][^"']+["']/i.test(ogDesc[0]), 'Missing og:description meta');

    const ogImage = html.match(/<meta\b[^>]*property\s*=\s*["']og:image["'][^>]*>/i);
    assert.ok(!ogImage || !/https?:/i.test(ogImage[0]), 'External og:image is forbidden');

    const preloadTags = [...html.matchAll(/<link\b[^>]*rel\s*=\s*["']preload["'][^>]*>/gi)].map((m) => m[0]);
    for (const fontFile of ['onest.woff2', 'rubik.woff2']) {
      assert.ok(
        preloadTags.some((t) => t.includes(fontFile) && /\bas\s*=\s*["']font["']/i.test(t)),
        `Missing font preload for ${fontFile}`,
      );
    }

    for (const reqId of [
      'res-acts', 'sr-live', 'flow', 'lookup', 'explorer', 'apps-c-h', 'apps-s-h',
      'presets', 'preset-in', 'share-back', 'share-sheet', 'share-qr',
      'share-url', 'share-code', 'share-btns', 'share-close',
    ]) {
      assert.ok(
        new RegExp(`\\bid\\s*=\\s*["']${reqId}["']`).test(html),
        `index.html missing required element #${reqId}`,
      );
    }

    const doc = parseHtmlToDocument(rawHtml);
    const resEl = doc.getElementById('res');
    const outEl = doc.getElementById('out');
    const flowEl = doc.getElementById('flow');
    const lookupEl = doc.getElementById('lookup');
    const statsCardEl = doc.getElementById('stats-card');
    const explorerEl = doc.getElementById('explorer');
    assert.ok(resEl && flowEl && resEl.contains(flowEl), '#flow must exist inside #res');
    assert.ok(resEl && lookupEl && resEl.contains(lookupEl), '#lookup must exist inside #res');
    assert.ok(statsCardEl && !statsCardEl.contains(lookupEl), '#lookup must not remain inside #stats-card');
    assert.ok(statsCardEl && explorerEl && statsCardEl.contains(explorerEl), '#explorer must exist inside #stats-card');
    const resKids = resEl.children;
    const outIdx = resKids.indexOf(outEl);
    const flowIdx = resKids.indexOf(flowEl);
    const lookupIdx = resKids.indexOf(lookupEl);
    assert.ok(outIdx >= 0 && flowIdx > outIdx && lookupIdx > flowIdx, '#res children must place #out -> #flow -> #lookup in order');

    const outTag = html.match(/<[a-z][a-z0-9-]*\b[^>]*\bid\s*=\s*["']out["'][^>]*>/i);
    assert.ok(outTag, '#out element missing from index.html');
    assert.ok(!/\baria-live\b/i.test(outTag[0]), '#out must NOT have aria-live (use #sr-live instead)');

    const srLiveTag = html.match(/<[a-z][a-z0-9-]*\b[^>]*\bid\s*=\s*["']sr-live["'][^>]*>/i);
    assert.ok(srLiveTag && /\baria-live\s*=\s*["']polite["']/i.test(srLiveTag[0]), '#sr-live must have aria-live="polite"');
  });

  test('every external link in index.html has target="_blank" and rel containing noopener', () => {
    const anchors = [...html.matchAll(/<a\b([^>]*)>/gi)];
    let externalCount = 0;
    for (const [full, attrs] of anchors) {
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      if (!hrefMatch) continue;
      const href = hrefMatch[1] ?? hrefMatch[2];
      assert.ok(!/^http:\/\//i.test(href), `Insecure http:// link in index.html: ${full}`);
      if (/^https:\/\//i.test(href)) {
        externalCount++;
        assert.ok(/\btarget\s*=\s*["']_blank["']/i.test(attrs), `External link missing target="_blank": ${full}`);
        const relMatch = attrs.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        assert.ok(relMatch, `External link missing rel attribute: ${full}`);
        const relTokens = (relMatch[1] ?? relMatch[2]).trim().split(/\s+/);
        assert.ok(relTokens.includes('noopener'), `External link rel must include noopener: ${full}`);
      }
    }
    assert.ok(externalCount > 0, 'Expected external links in index.html');
  });

  test('app.js has zero forbidden DOM/eval/style patterns and zero disallowed origins', () => {
    const forbidden = [
      [/\binnerHTML\b/, 'innerHTML'],
      [/\bouterHTML\b/, 'outerHTML'],
      [/\binsertAdjacentHTML\b/, 'insertAdjacentHTML'],
      [/\bdocument\.write\b/, 'document.write'],
      [/\beval\s*\(/, 'eval('],
      [/\bnew\s+Function\b/, 'new Function'],
      [/\.style\./, '.style.'],
    ];
    for (const [re, name] of forbidden) {
      assert.ok(!re.test(appJs), `app.js must not contain ${name}`);
    }

    // Disallow any http://<host> URL (except the W3C SVG namespace URI and scheme-only 'http://' for IDN URL parsing).
    const badHttpUrls = [...appJs.matchAll(/http:\/\/[^\s'"`)\\]+/gi)]
      .map((m) => m[0])
      .filter((u) => u !== 'http://www.w3.org/2000/svg');
    assert.deepEqual(badHttpUrls, [], `app.js must not contain http:// URLs: ${badHttpUrls.join(', ')}`);

    // Verify PUB/RAW constants and every fetch() call stay strictly within allowlisted origin or local _local_aegis/ ('self').
    assert.ok(
      appJs.includes(`'${RAW_PREFIX}'`) || appJs.includes(`"${RAW_PREFIX}"`),
      'app.js must define allowlisted raw.githubusercontent.com base URL',
    );
    for (const m of appJs.matchAll(/\bfetch(?:WithTimeout)?\s*\(\s*(['"`])([^'"`]+)\1/g)) {
      const target = m[2];
      const isAllowedRaw = target.startsWith(RAW_PREFIX);
      const isLocalSelf = !/^(?:https?:)?\/\//i.test(target) && target.startsWith('_local_aegis/');
      assert.ok(
        isAllowedRaw || isLocalSelf,
        `Disallowed fetch origin in app.js: ${target}`,
      );
    }
    if (appJs.includes('_local_aegis/')) {
      assert.ok(
        appJs.includes('127.0.0.1') && appJs.includes('localhost'),
        '_local_aegis/ relative fetch must be restricted to 127.0.0.1 / localhost',
      );
    }
  });

  test('aegis.css has zero external url(http...) and includes required new CSS rules', () => {
    assert.ok(!/url\(\s*['"]?https?:/i.test(aegisCss), 'aegis.css must not contain external url(http...)');
    assert.ok(!/@import\s+(?:url\(\s*)?['"]?https?:/i.test(aegisCss), 'aegis.css must not @import external URLs');
    for (const token of [
      'env(safe-area-inset-bottom',
      '@media print',
      '.ae-lookup',
      '.ae-sites',
      '.ae-res__bar',
      '.ae-wg-fb',
      '.ae-presets',
      '.ae-preset-in',
      '.ae-share-back',
      '.ae-flow',
      '.ae-nd',
      '.ae-edge__dots',
      '.ae-more',
      '.ae-lookup__try',
      '.ae-verdict',
      '.ae-insp',
      '.ae-insp__top',
      '.ae-insp__lists',
    ]) {
      assert.ok(aegisCss.includes(token), `aegis.css missing required rule/token: ${token}`);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Asset & go DS Icon Mask Integrity Gate
// ═══════════════════════════════════════════════════════════════════════════

describe('2. Asset & go DS Icon Mask Integrity Gate', () => {
  const html = readText('index.html');
  const aegisCss = readText('aegis.css');
  const appJs = readText('app.js');
  const controlsCss = readText('ds', 'css', 'controls.css');
  const tokensCss = readText('ds', 'css', 'tokens.css');

  test('all used go DS .gm--* icons resolve to clean, small SVG assets on disk', () => {
    const SIZE_MODIFIERS = new Set(['sm', 'lg', 'xl', 'xxl']);
    const iconMap = new Map();
    for (const m of controlsCss.matchAll(/\.gm--([a-z0-9-]+)\s*\{[^}]*mask-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      iconMap.set(m[1], m[2]);
    }

    const usedIcons = new Set([
      'check', 'copy', 'link', 'server', 'phone', 'search', 'xmark',
      'refresh', 'info', 'warn', 'clock', 'globe', 'download', 'external', 'chevron-down', 'ok', 'qr',
      'nodes', 'error', 'arrow-right', 'shield',
    ]);

    for (const src of [html, aegisCss, appJs]) {
      for (const m of src.matchAll(/\bgm--([a-z0-9-]+)/g)) {
        if (!SIZE_MODIFIERS.has(m[1])) usedIcons.add(m[1]);
      }
    }
    for (const m of appJs.matchAll(/\b(?:icon|iconCls)\s*\(\s*['"]([a-z0-9-]+)['"]/g)) {
      usedIcons.add(m[1]);
    }
    for (const m of appJs.matchAll(/\b(?:icon|iconCls)\s*\([^?)]*\?\s*['"]([a-z0-9-]+)['"]\s*:\s*['"]([a-z0-9-]+)['"]/g)) {
      usedIcons.add(m[1]);
      usedIcons.add(m[2]);
    }
    for (const m of appJs.matchAll(/\bal(?:Btns)?\s*\(\s*['"][^'"]+['"]\s*,\s*['"]([a-z0-9-]+)['"]/g)) {
      usedIcons.add(m[1]);
    }
    for (const m of appJs.matchAll(/\bchip\s*\(\s*['"]([a-z0-9-]+)['"]/g)) {
      usedIcons.add(m[1]);
    }
    for (const m of appJs.matchAll(/\bicon\s*:\s*['"]([a-z0-9-]+)['"]/g)) {
      usedIcons.add(m[1]);
    }

    for (const name of usedIcons) {
      const relUrl = iconMap.get(name);
      assert.ok(relUrl, `Icon .gm--${name} is not defined in ds/css/controls.css`);
      const svgPath = path.resolve(ROOT, 'ds', 'css', relUrl);
      assert.ok(fs.existsSync(svgPath), `Missing SVG asset for .gm--${name}: ${svgPath}`);
      const stat = fs.statSync(svgPath);
      assert.ok(stat.size > 0 && stat.size < 1500, `SVG ${relUrl} size must be < 1500 bytes (got ${stat.size})`);
      const svg = fs.readFileSync(svgPath, 'utf8');
      assert.ok(!/c2pa/i.test(svg), `SVG ${relUrl} contains forbidden c2pa metadata`);
      assert.ok(!/<metadata\b/i.test(svg), `SVG ${relUrl} contains forbidden <metadata> block`);
    }

    // Also verify every SVG file present in ds/assets/icons/ is clean and compact.
    const iconsDir = path.join(ROOT, 'ds', 'assets', 'icons');
    for (const entry of fs.readdirSync(iconsDir)) {
      if (!entry.endsWith('.svg')) continue;
      const p = path.join(iconsDir, entry);
      const stat = fs.statSync(p);
      assert.ok(stat.size > 0 && stat.size < 1500, `Icon ${entry} size must be < 1500 bytes (got ${stat.size})`);
      const svg = fs.readFileSync(p, 'utf8');
      assert.ok(!/c2pa/i.test(svg), `Icon ${entry} contains forbidden c2pa metadata`);
      assert.ok(!/<metadata\b/i.test(svg), `Icon ${entry} contains forbidden <metadata> block`);
    }
  });

  test('every url(...) asset referenced in aegis.css and ds/css/tokens.css exists on disk', () => {
    const checkUrls = (css, baseDir, label) => {
      let count = 0;
      for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
        const ref = m[1].trim();
        if (ref.startsWith('data:')) continue;
        assert.ok(!/^https?:/i.test(ref), `External URL in ${label}: ${ref}`);
        const resolved = path.resolve(baseDir, ref.split(/[?#]/)[0]);
        assert.ok(fs.existsSync(resolved), `Missing asset referenced by ${label}: ${ref} -> ${resolved}`);
        assert.ok(fs.statSync(resolved).size > 0, `Empty asset referenced by ${label}: ${ref}`);
        count++;
      }
      assert.ok(count > 0, `Expected url(...) asset references in ${label}`);
    };
    checkUrls(aegisCss, ROOT, 'aegis.css');
    checkUrls(tokensCss, path.join(ROOT, 'ds', 'css'), 'ds/css/tokens.css');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. Behavioral DOM & Logic Suite
// ═══════════════════════════════════════════════════════════════════════════

describe('3. Behavioral DOM & Logic Suite', () => {
  test('Boot & All Combinations: 4 lists x 12 apps x actions x dom/ip x xray x wg x dns, QR SVGs, 3X-UI & v2rayNG copies, dl() byte sizes', async () => {
    const env = createSandbox();
    try {
      await flush();

      // Club dog QR SVG generated at boot.
      const dogQrSvg = env.$('dog-qr').querySelector('svg');
      assert.ok(dogQrSvg, 'Club dog must render an <svg> QR code inside #dog-qr');
      assert.ok(dogQrSvg.querySelector('path'), 'Club dog QR <svg> must contain a <path>');

      // All 4 lists mounted in Step 1 including whitelist.
      const listBtns = env.$('lists').querySelectorAll('[data-k]');
      assert.deepEqual(
        listBtns.map((b) => b.dataset.k),
        ALL_LIST_KEYS,
        'Step 1 must mount all 4 lists in canonical order',
      );
      const wlBtn = env.$('lists').querySelector('[data-k="whitelist"]');
      assert.ok(wlBtn && wlBtn.textContent.includes('RoscomVPN (рунет и банки)'), '4th list must be «RoscomVPN (рунет и банки)»');

      // Stats loaded cleanly without warning chip (fresh fixture) and 4 rows.
      assert.equal(env.$('meta').querySelector('.gx-chip--warning'), null, 'Fresh build must not show stale warning chip');
      assert.equal(env.$('stats').querySelectorAll('table.ae-tbl tbody tr').length, 4, 'Stats table must render 4 list rows');

      const ALL_APPS = ['xray', 'mihomo', 'happ', 'incy', 'hiddify', 'karing', 'shadowrocket', 'amnezia', 'wg', '3xui', 'xray-s', 'goinst'];
      const DOMIP_APPS = new Set(['xray', 'mihomo', '3xui', 'xray-s']);
      const DNS_MODES = ['cf', 'gg', 'off'];
      const LIST_SAMPLES = [[], ['yandex'], ['ru-services'], ['vk'], ['whitelist'], ALL_LIST_KEYS];

      for (const lists of LIST_SAMPLES) {
        setLists(env, lists);
        for (const appKey of ALL_APPS) {
          selectApp(env, appKey);
          await flush();
          assert.ok(env.$('out').childNodes.length > 0, `#out empty for app=${appKey} lists=${lists.join(',')}`);

          const dnsList = appKey === 'goinst' ? ['cf'] : DNS_MODES;
          if (appKey === 'goinst') {
            assert.equal(env.$('extra').hidden, true, '#extra (including DNS) must hide on goinst');
          }

          for (const actKey of ['direct', 'block']) {
            selectAction(env, actKey);
            for (const dnsMode of dnsList) {
              if (appKey !== 'goinst') selectDns(env, dnsMode);
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for app=${appKey} act=${actKey} dns=${dnsMode}`);
            }
            if (appKey !== 'goinst') selectDns(env, 'cf');
          }

          if (DOMIP_APPS.has(appKey) && lists.length) {
            for (const [d, ip] of [[true, true], [true, false], [false, true], [false, false]]) {
              setDomIp(env, d, ip);
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for app=${appKey} dom=${d} ip=${ip}`);
            }
            setDomIp(env, true, true);
          }

          if (appKey === 'xray' && lists.length) {
            for (const mode of ['inline', 'ext']) {
              env.$('extra').querySelector(`[data-v="${mode}"]`).click();
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for xray mode=${mode}`);
            }
          }

          if (appKey === 'wg' && lists.length) {
            for (const mode of ['full', 'compact']) {
              env.$('extra').querySelector(`[data-v="${mode}"]`).click();
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for wg mode=${mode}`);
            }
          }
        }
      }

      // Specific feature checks with ['yandex'].
      setLists(env, ['yandex']);

      // Happ QR SVG + deep link.
      selectApp(env, 'happ');
      selectAction(env, 'direct');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.$('out').querySelector('svg'), 'Happ must render an <svg> QR code');
      assert.ok(env.$('out').querySelector('a[href^="happ://routing/onadd/"]'), 'Happ must render happ:// link');

      // INCY QR SVG + deep link.
      selectApp(env, 'incy');
      selectAction(env, 'direct');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.$('out').querySelector('svg'), 'INCY must render an <svg> QR code');
      assert.ok(env.$('out').querySelector('a[href^="incy://autorouting/onadd/"]'), 'INCY must render incy:// link');

      // 3X-UI Step 2 has 3 .gx-kv__copy buttons that copy the row values.
      selectApp(env, '3xui');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      const xuiCopies = env.$('out').querySelectorAll('.gx-kv__copy');
      assert.equal(xuiCopies.length, 3, '3X-UI Step 2 must have 3 .gx-kv__copy buttons (Домены, IP, Outbound Tag)');
      const prevClips = env.clipboardWriteTextCalls.length;
      xuiCopies[0].click();
      await flush();
      assert.equal(env.clipboardWriteTextCalls.length, prevClips + 1, '3X-UI .gx-kv__copy click must copy value');
      assert.equal(env.clipboardWriteTextCalls.at(-1), 'ext:aegis-site.dat:yandex');

      // Xray (ext) Step 1 includes v2rayNG file URLs with .gx-kv__copy buttons and dl() byte sizes.
      selectApp(env, 'xray');
      selectAction(env, 'direct');
      env.$('extra').querySelector('[data-v="ext"]').click();
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      const outText = env.$('out').textContent;
      assert.ok(outText.includes(RAW_PREFIX + 'xray/aegis-ip.dat'), 'Xray (ext) Step 1 must include aegis-ip.dat URL for v2rayNG');
      assert.ok(outText.includes(RAW_PREFIX + 'xray/aegis-site.dat'), 'Xray (ext) Step 1 must include aegis-site.dat URL for v2rayNG');
      const xrayStep1 = env.$('out').querySelector('ol.ae-steps > li.gx-step');
      assert.ok(xrayStep1, 'Xray (ext) must render Step 1 <li class="gx-step">');
      const xrayStep1KvCopies = xrayStep1.querySelectorAll('.gx-kv__copy');
      assert.equal(xrayStep1KvCopies.length, 2, 'Xray (ext) Step 1 must have 2 .gx-kv__copy buttons for v2rayNG URLs');

      const dlBtns = env.$('out').querySelectorAll('a[download]');
      assert.equal(dlBtns.length, 2, 'Xray (ext) Step 1 must have 2 download links');
      for (const a of dlBtns) {
        assert.match(a.textContent, /\(\d+(?:[.,]\d+)?[\s\u00a0]+(?:Б|КБ|МБ)\)/, `dl() label must show human-formatted byte size: ${a.textContent}`);
      }
      const ipDl = dlBtns.find((a) => a.getAttribute('download') === 'aegis-ip.dat');
      const siteDl = dlBtns.find((a) => a.getAttribute('download') === 'aegis-site.dat');
      assert.ok(ipDl, 'Expected download button for aegis-ip.dat');
      assert.ok(siteDl, 'Expected download button for aegis-site.dat');
      assert.match(ipDl.textContent, /39[\s\u00a0]+КБ/, `Expected aegis-ip.dat size ~39 КБ, got: ${ipDl.textContent}`);
      assert.match(siteDl.textContent, /10[\s\u00a0]+КБ/, `Expected aegis-site.dat size ~10 КБ, got: ${siteDl.textContent}`);
    } finally {
      env.cleanup();
    }
  });

  test('Per-App DNS Output (cf / gg / off) & Collapsible .ae-more Details', async () => {
    const env = createSandbox();
    try {
      await flush();
      setLists(env, ['yandex', 'whitelist']);

      const assertHasMore = (label) => {
        const more = env.$('out').querySelector('details.ae-more');
        assert.ok(more, `${label} must include collapsible <details class="ae-more"> for secondary notes/docs`);
        assert.equal(more.open, false, `${label} <details class="ae-more"> must start collapsed`);
      };

      const decodeHappLink = () => {
        const a = env.$('out').querySelector('a[href^="happ://routing/onadd/"]');
        assert.ok(a, 'Expected happ://routing/onadd/ link');
        const b64 = a.getAttribute('href').slice('happ://routing/onadd/'.length);
        return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      };

      // 1. Happ: fetches default .json (cf), -gg.json (gg), -nodns.json (off).
      selectApp(env, 'happ');
      selectAction(env, 'direct');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/yandex_whitelist-direct.json'), 'Happ (cf) must fetch default .json');
      {
        const cfg = decodeHappLink();
        assert.equal(cfg.RemoteDNSIP, '1.1.1.1');
        assert.equal(cfg.DomesticDNSIP, '77.88.8.8');
      }
      assertHasMore('Happ');

      selectDns(env, 'gg');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/yandex_whitelist-direct-gg.json'), 'Happ (gg) must fetch -gg.json');
      {
        const cfg = decodeHappLink();
        assert.equal(cfg.RemoteDNSIP, '8.8.8.8');
        assert.equal(cfg.DomesticDNSIP, '77.88.8.8');
      }

      selectDns(env, 'off');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/yandex_whitelist-direct-nodns.json'), 'Happ (off) must fetch -nodns.json');
      {
        const cfg = decodeHappLink();
        assert.equal(cfg.RemoteDNSIP, undefined, 'Happ (-nodns.json) must omit RemoteDNSIP');
        assert.equal(cfg.DomesticDNSIP, undefined, 'Happ (-nodns.json) must omit DomesticDNSIP');
      }

      selectAction(env, 'block');
      selectDns(env, 'gg');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/yandex_whitelist-block-gg.json'), 'Happ (block + gg) must fetch -block-gg.json');
      selectDns(env, 'off');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/yandex_whitelist-block-nodns.json'), 'Happ (block + off) must fetch -block-nodns.json');

      // 2. INCY: generates matching incy://autorouting/onadd/... URLs.
      selectApp(env, 'incy');
      selectAction(env, 'direct');
      selectDns(env, 'cf');
      await flush();
      assert.ok(
        env.$('out').querySelector(`a[href="incy://autorouting/onadd/${RAW_PREFIX}happ/yandex_whitelist-direct.json"]`),
        'INCY (cf) must generate default .json deep link',
      );
      assertHasMore('INCY');

      selectDns(env, 'gg');
      await flush();
      assert.ok(
        env.$('out').querySelector(`a[href="incy://autorouting/onadd/${RAW_PREFIX}happ/yandex_whitelist-direct-gg.json"]`),
        'INCY (gg) must generate -gg.json deep link',
      );

      selectDns(env, 'off');
      await flush();
      assert.ok(
        env.$('out').querySelector(`a[href="incy://autorouting/onadd/${RAW_PREFIX}happ/yandex_whitelist-direct-nodns.json"]`),
        'INCY (off) must generate -nodns.json deep link',
      );

      // 3. mihomo: dns: + 1.1.1.1 / 8.8.8.8 + 77.88.8.8 nameserver-policy in direct mode, omits dns: when off.
      selectApp(env, 'mihomo');
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      {
        const yaml = env.$('out').querySelector('code').textContent;
        assert.ok(yaml.includes('dns:'), 'mihomo (cf) must include dns: section');
        assert.ok(yaml.includes('1.1.1.1'), 'mihomo (cf) must include 1.1.1.1');
        assert.ok(yaml.includes('nameserver-policy:'), 'mihomo (direct + cf) must include nameserver-policy:');
        assert.ok(yaml.includes('77.88.8.8'), 'mihomo (direct + cf) must include 77.88.8.8');
        assert.ok(yaml.includes('aegis-whitelist-domain'), 'mihomo must include whitelist rule-set');
      }
      assertHasMore('mihomo');

      selectDns(env, 'gg');
      await flush();
      {
        const yaml = env.$('out').querySelector('code').textContent;
        assert.ok(yaml.includes('dns:'), 'mihomo (gg) must include dns: section');
        assert.ok(yaml.includes('8.8.8.8'), 'mihomo (gg) must include 8.8.8.8');
        assert.ok(!yaml.includes('1.1.1.1'), 'mihomo (gg) must not include 1.1.1.1');
        assert.ok(yaml.includes('nameserver-policy:') && yaml.includes('77.88.8.8'), 'mihomo (direct + gg) must keep 77.88.8.8 nameserver-policy');
      }

      selectAction(env, 'block');
      selectDns(env, 'cf');
      await flush();
      {
        const yaml = env.$('out').querySelector('code').textContent;
        assert.ok(yaml.includes('dns:') && yaml.includes('1.1.1.1'), 'mihomo (block + cf) must include dns: + 1.1.1.1');
        assert.ok(!yaml.includes('nameserver-policy:'), 'mihomo (block) must not route blocked lists via direct nameserver-policy');
      }

      selectAction(env, 'direct');
      selectDns(env, 'off');
      await flush();
      {
        const yaml = env.$('out').querySelector('code').textContent;
        assert.ok(!yaml.includes('dns:'), 'mihomo (off) must omit dns: section');
        assert.ok(!yaml.includes('1.1.1.1') && !yaml.includes('8.8.8.8') && !yaml.includes('77.88.8.8'), 'mihomo (off) must omit DNS servers');
        assert.ok(yaml.includes('rule-providers:') && yaml.includes('rules:'), 'mihomo (off) must keep rule-providers and rules');
      }

      // 4. WireGuard: DNS = 1.1.1.1, 1.0.0.1 (cf), DNS = 8.8.8.8, 8.8.4.4 (gg), omits DNS = when off.
      selectApp(env, 'wg');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.$('out').textContent.includes('DNS = 1.1.1.1, 1.0.0.1'), 'WireGuard (cf) must output DNS = 1.1.1.1, 1.0.0.1');
      assertHasMore('WireGuard');

      selectDns(env, 'gg');
      await flush();
      assert.ok(env.$('out').textContent.includes('DNS = 8.8.8.8, 8.8.4.4'), 'WireGuard (gg) must output DNS = 8.8.8.8, 8.8.4.4');
      assert.ok(!env.$('out').textContent.includes('1.1.1.1'), 'WireGuard (gg) must not include 1.1.1.1');

      selectDns(env, 'off');
      await flush();
      assert.ok(!env.$('out').textContent.includes('DNS ='), 'WireGuard (off) must omit DNS =');

      // 5. Xray (client): reflects cf / gg + 77.88.8.8 and omits DNS block when off.
      selectApp(env, 'xray');
      selectAction(env, 'direct');
      env.$('extra').querySelector('[data-v="ext"]').click();
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      {
        const t = env.$('out').textContent;
        assert.ok(t.includes('1.1.1.1') && t.includes('1.0.0.1'), 'Xray (cf) must include 1.1.1.1 and 1.0.0.1');
        assert.ok(t.includes('77.88.8.8'), 'Xray (direct + cf) must include 77.88.8.8');
        assert.ok(t.includes('ext:aegis-site.dat:whitelist'), 'Xray must include whitelist geosite tag');
        const dnsCode = env.$('out').querySelectorAll('code').find((c) => c.textContent.includes('"servers"') || c.textContent.includes('"dns"'));
        assert.ok(dnsCode && dnsCode.textContent.includes('1.1.1.1'), 'Xray (cf) must include DNS config block');
      }
      assertHasMore('Xray');

      selectDns(env, 'gg');
      await flush();
      {
        const t = env.$('out').textContent;
        assert.ok(t.includes('8.8.8.8') && t.includes('8.8.4.4'), 'Xray (gg) must include 8.8.8.8 and 8.8.4.4');
        assert.ok(t.includes('77.88.8.8'), 'Xray (direct + gg) must include 77.88.8.8');
        assert.ok(!t.includes('1.1.1.1'), 'Xray (gg) must not include 1.1.1.1');
      }

      selectDns(env, 'off');
      await flush();
      {
        const t = env.$('out').textContent;
        assert.ok(!t.includes('1.1.1.1') && !t.includes('8.8.8.8') && !t.includes('77.88.8.8'), 'Xray (off) must omit DNS servers');
        const dnsCode = env.$('out').querySelectorAll('code').find((c) => c.textContent.includes('"servers"') || c.textContent.includes('"dns"'));
        assert.equal(dnsCode, undefined, 'Xray (off) must omit DNS config block');
      }

      // 6. Hiddify & Karing: reflect cf / gg + 77.88.8.8 in direct mode and omit DNS when off.
      for (const appKey of ['hiddify', 'karing']) {
        selectApp(env, appKey);
        selectAction(env, 'direct');
        selectDns(env, 'cf');
        await flush();
        {
          const t = env.$('out').textContent;
          assert.ok(t.includes('1.1.1.1') || t.includes('cloudflare-dns.com'), `${appKey} (cf) must reflect Cloudflare DNS`);
          assert.ok(t.includes('77.88.8.8'), `${appKey} (direct + cf) must include 77.88.8.8`);
          assert.ok(t.includes('sing-box/geosite-aegis-whitelist.srs'), `${appKey} must include whitelist .srs rule-set`);
        }
        assertHasMore(appKey);

        selectDns(env, 'gg');
        await flush();
        {
          const t = env.$('out').textContent;
          assert.ok(t.includes('8.8.8.8') || t.includes('dns.google'), `${appKey} (gg) must reflect Google DNS`);
          assert.ok(t.includes('77.88.8.8'), `${appKey} (direct + gg) must include 77.88.8.8`);
          assert.ok(!t.includes('1.1.1.1') && !t.includes('cloudflare-dns.com'), `${appKey} (gg) must omit Cloudflare DNS`);
        }

        selectDns(env, 'off');
        await flush();
        {
          const t = env.$('out').textContent;
          assert.ok(
            !t.includes('1.1.1.1') && !t.includes('8.8.8.8') && !t.includes('77.88.8.8') &&
            !t.includes('cloudflare-dns.com') && !t.includes('dns.google'),
            `${appKey} (off) must omit DNS block`,
          );
        }
      }

      // 7. Shadowrocket: dns-server = ... for cf / gg, omitted for off.
      selectApp(env, 'shadowrocket');
      selectAction(env, 'direct');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.$('out').textContent.includes('1.1.1.1') && env.$('out').textContent.includes('1.0.0.1'), 'Shadowrocket (cf) must reflect 1.1.1.1, 1.0.0.1');
      assert.ok(env.$('out').textContent.includes('dns-server'), 'Shadowrocket (cf) must output dns-server setting');
      assertHasMore('Shadowrocket');

      selectDns(env, 'gg');
      await flush();
      assert.ok(env.$('out').textContent.includes('8.8.8.8') && env.$('out').textContent.includes('8.8.4.4'), 'Shadowrocket (gg) must reflect 8.8.8.8, 8.8.4.4');
      assert.ok(!env.$('out').textContent.includes('1.1.1.1'), 'Shadowrocket (gg) must omit 1.1.1.1');

      selectDns(env, 'off');
      await flush();
      assert.ok(
        !env.$('out').textContent.includes('dns-server') &&
        !env.$('out').textContent.includes('1.1.1.1') &&
        !env.$('out').textContent.includes('8.8.8.8'),
        'Shadowrocket (off) must omit DNS block',
      );

      // 8. AmneziaVPN: reflects cf / gg, omits when off.
      selectApp(env, 'amnezia');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.$('out').textContent.includes('1.1.1.1') && env.$('out').textContent.includes('1.0.0.1'), 'AmneziaVPN (cf) must reflect 1.1.1.1 / 1.0.0.1');
      assertHasMore('AmneziaVPN');

      selectDns(env, 'gg');
      await flush();
      assert.ok(env.$('out').textContent.includes('8.8.8.8') && env.$('out').textContent.includes('8.8.4.4'), 'AmneziaVPN (gg) must reflect 8.8.8.8 / 8.8.4.4');
      assert.ok(!env.$('out').textContent.includes('1.1.1.1'), 'AmneziaVPN (gg) must omit 1.1.1.1');

      selectDns(env, 'off');
      await flush();
      assert.ok(
        !env.$('out').textContent.includes('1.1.1.1') &&
        !env.$('out').textContent.includes('1.0.0.1') &&
        !env.$('out').textContent.includes('8.8.8.8') &&
        !env.$('out').textContent.includes('8.8.4.4'),
        'AmneziaVPN (off) must omit DNS block',
      );

      // 9. 3X-UI & Xray-s: reflect cf / gg server DNS snippet, omit when off.
      for (const appKey of ['3xui', 'xray-s']) {
        selectApp(env, appKey);
        setDomIp(env, true, true);
        selectDns(env, 'cf');
        await flush();
        assert.ok(env.$('out').textContent.includes('1.1.1.1') && env.$('out').textContent.includes('1.0.0.1'), `${appKey} (cf) must reflect 1.1.1.1 / 1.0.0.1`);
        assert.ok(env.$('out').textContent.includes('"servers"'), `${appKey} (cf) must include DNS servers snippet`);
        assertHasMore(appKey);

        selectDns(env, 'gg');
        await flush();
        assert.ok(env.$('out').textContent.includes('8.8.8.8') && env.$('out').textContent.includes('8.8.4.4'), `${appKey} (gg) must reflect 8.8.8.8 / 8.8.4.4`);
        assert.ok(!env.$('out').textContent.includes('1.1.1.1'), `${appKey} (gg) must omit 1.1.1.1`);

        selectDns(env, 'off');
        await flush();
        assert.ok(
          !env.$('out').textContent.includes('1.1.1.1') &&
          !env.$('out').textContent.includes('8.8.8.8') &&
          !env.$('out').textContent.includes('"servers"'),
          `${appKey} (off) must omit DNS block`,
        );
      }
    } finally {
      env.cleanup();
    }
  });

  test('No-Op Re-click & Single-Action Arrow Key Bug Fix', async () => {
    const env = createSandbox();
    try {
      await flush();

      // Re-click already-selected app (Happ, which does an async fetch).
      selectApp(env, 'happ');
      await flush();
      const beforeAppNodes = [...env.$('out').childNodes];
      const beforeAppFetches = env.fetchCalls.length;
      selectApp(env, 'happ');
      await flush();
      assert.equal(env.fetchCalls.length, beforeAppFetches, 'Re-clicking selected app must not trigger extra fetch');
      assert.equal(env.$('out').childNodes.length, beforeAppNodes.length, 'Re-clicking selected app must not rebuild #out');
      beforeAppNodes.forEach((node, idx) => {
        assert.strictEqual(env.$('out').childNodes[idx], node, 'Re-clicking selected app replaced #out child node');
      });

      // Re-click already-selected action.
      const beforeActNodes = [...env.$('out').childNodes];
      const beforeActFetches = env.fetchCalls.length;
      selectAction(env, 'direct');
      await flush();
      assert.equal(env.fetchCalls.length, beforeActFetches, 'Re-clicking selected action must not trigger extra fetch');
      beforeActNodes.forEach((node, idx) => {
        assert.strictEqual(env.$('out').childNodes[idx], node, 'Re-clicking selected action replaced #out child node');
      });

      // Re-click already-selected DNS option.
      const beforeDnsNodes = [...env.$('out').childNodes];
      const beforeDnsFetches = env.fetchCalls.length;
      getDnsButton(env, 'cf').click();
      await flush();
      assert.equal(env.fetchCalls.length, beforeDnsFetches, 'Re-clicking selected DNS must not trigger extra fetch');
      beforeDnsNodes.forEach((node, idx) => {
        assert.strictEqual(env.$('out').childNodes[idx], node, 'Re-clicking selected DNS replaced #out child node');
      });

      // Single-action apps: ArrowRight/ArrowLeft on active action must NOT rebuild #out or fetch.
      for (const [appKey, onlyAct] of [['3xui', 'block'], ['wg', 'direct'], ['amnezia', 'direct']]) {
        selectApp(env, appKey);
        await flush();
        const activeActBtn = env.$('action').querySelector(`[data-k="${onlyAct}"]`);
        const snapNodes = [...env.$('out').childNodes];
        const snapFetches = env.fetchCalls.length;

        for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'Home', 'End']) {
          activeActBtn.dispatchEvent(new MockEvent('keydown', { key, bubbles: true, cancelable: true }));
        }
        await flush();

        assert.equal(env.fetchCalls.length, snapFetches, `Arrow keys on single-action app ${appKey} must not trigger fetch`);
        assert.equal(env.$('out').childNodes.length, snapNodes.length, `Arrow keys on ${appKey} must not rebuild #out`);
        snapNodes.forEach((node, idx) => {
          assert.strictEqual(env.$('out').childNodes[idx], node, `Arrow keys on ${appKey} replaced #out child node`);
        });
      }
    } finally {
      env.cleanup();
    }
  });

  test('NaN & Stale Date Defensive Guards', async () => {
    const staleTimestamp = Math.floor(Date.now() / 1000) - 5 * 86400; // 5 days old (> 3 days)
    const degradedStats = {
      format: 1,
      generated: staleTimestamp,
      lists: {
        yandex: { title: 'Яндекс', whole: undefined, point: null, v4: 'broken', v6: NaN, domains: undefined, sites: [], outside: [] },
        'ru-services': { title: 'Другие сервисы рунета', whole: 10, point: 20, v4: 30, v6: 5, domains: 15, sites: [], outside: [] },
      },
      files: {},
    };
    const env = createSandbox({ stats: degradedStats });
    try {
      await flush();
      const pageText = env.$('page').textContent;
      assert.doesNotMatch(pageText, /не[\s\u00a0]+число|\bNaN\b|Invalid Date/i, `Rendered text leaked NaN/Invalid Date: ${pageText}`);
      const warnChip = env.$('meta').querySelector('.gx-chip--warning');
      assert.ok(warnChip, 'Stale build (>3 days old) must render a .gx-chip--warning chip in #meta');
    } finally {
      env.cleanup();
    }

    // Also guard against invalid/missing generated timestamp.
    const badDateStats = makeStatsFixture({ generated: 'invalid-ts' });
    const env2 = createSandbox({ stats: badDateStats });
    try {
      await flush();
      assert.doesNotMatch(env2.$('page').textContent, /не[\s\u00a0]+число|\bNaN\b|Invalid Date/i);
    } finally {
      env2.cleanup();
    }
  });

  test('Cache, Parallel Fetch & Retry Recovery (stats.json, happ/*.json, mihomo/*.txt)', async () => {
    // 1. Parallel fetch + cache hit on direct <-> block toggle for inlineXray.
    let pendingResolvers = [];
    const env = createSandbox({
      fetchHandler: (rel, _url, _init, makeResponse) => {
        if (rel.startsWith('mihomo/')) {
          return new Promise((resolve) => {
            pendingResolvers.push(() => resolve(makeResponse(200, DEFAULT_MIHOMO_FILES[rel] || '')));
          });
        }
        return undefined;
      },
    });
    try {
      await flush();
      setLists(env, ['yandex', 'ru-services']);
      selectApp(env, 'xray');
      setDomIp(env, true, true);
      env.$('extra').querySelector('[data-v="inline"]').click();
      await flush(3);

      // All 4 mihomo files must be in-flight simultaneously (Promise.all, not sequential await).
      assert.equal(pendingResolvers.length, 4, `Expected 4 parallel mihomo/* fetches, got ${pendingResolvers.length}`);
      for (const resolve of pendingResolvers) resolve();
      pendingResolvers = [];
      await flush();

      const codeEl = env.$('out').querySelector('code');
      assert.ok(codeEl && codeEl.textContent.includes('domain:yandex.ru') && codeEl.textContent.includes('domain:tbank.ru'));
      assert.ok(codeEl.textContent.includes('"outboundTag":"direct"'));

      const fetchesBeforeToggle = env.fetchCalls.length;
      selectAction(env, 'block');
      await flush();
      assert.ok(env.$('out').querySelector('code').textContent.includes('"outboundTag":"block"'));
      selectAction(env, 'direct');
      await flush();
      assert.equal(env.fetchCalls.length, fetchesBeforeToggle, 'Toggling direct <-> block must reuse cached mihomo/* files with zero extra fetches');
    } finally {
      env.cleanup();
    }

    // 2. Retry recovery on HTTP 503 for stats.json, happ/*.json, and mihomo/*.txt.
    let failStats = true;
    let failHapp = true;
    let failMihomo = true;
    const statsFixture = makeStatsFixture();

    const env2 = createSandbox({
      fetchHandler: (rel, _url, _init, makeResponse) => {
        if (rel === 'stats.json' && failStats) return makeResponse(503, 'Service Unavailable');
        if (rel === 'stats.json') return makeResponse(200, statsFixture);
        if (rel.startsWith('happ/') && failHapp) return makeResponse(503, 'Service Unavailable');
        if (rel.startsWith('mihomo/') && failMihomo) return makeResponse(503, 'Service Unavailable');
        return undefined;
      },
    });
    try {
      await flush();

      // stats.json 503 -> Повторить button in #meta (with gx-chip--tag) and #stats -> flip to 200 -> recovers.
      const metaRetry = findButtonByText(env2.$('meta'), 'Повторить');
      const statsRetry = findButtonByText(env2.$('stats'), 'Повторить');
      assert.ok(metaRetry, '#meta error UI must render a Повторить button');
      assert.ok(metaRetry.classList.contains('gx-chip--tag'), '#meta retry button must have .gx-chip--tag to suppress ::before dot');
      assert.ok(statsRetry, '#stats error UI must render a Повторить button');
      failStats = false;
      statsRetry.click();
      await flush();
      assert.equal(env2.$('stats').querySelectorAll('table.ae-tbl tbody tr').length, 4, 'Clicking Повторить must recover stats table');

      // happ/*.json 503 -> Повторить button -> flip to 200 -> recovers.
      selectApp(env2, 'happ');
      await flush();
      const happRetry = findButtonByText(env2.$('out'), 'Повторить');
      assert.ok(happRetry, 'happ/*.json 503 must render a Повторить button');
      failHapp = false;
      happRetry.click();
      await flush();
      assert.ok(env2.$('out').querySelector('a[href^="happ://routing/onadd/"]'), 'Clicking Повторить must recover Happ link');
      assert.ok(env2.$('out').querySelector('svg'), 'Recovered Happ UI must render QR <svg>');

      // mihomo/*.txt 503 in inlineXray -> Повторить button -> flip to 200 -> recovers.
      selectApp(env2, 'xray');
      env2.$('extra').querySelector('[data-v="inline"]').click();
      await flush();
      const mihomoRetry = findButtonByText(env2.$('out'), 'Повторить');
      assert.ok(mihomoRetry, 'mihomo/*.txt 503 in inlineXray must render a Повторить button');
      failMihomo = false;
      mihomoRetry.click();
      await flush();
      const recoveredCode = env2.$('out').querySelector('code');
      assert.ok(recoveredCode && recoveredCode.textContent.includes('domain:yandex.ru'), 'Clicking Повторить must recover inlineXray rule');
    } finally {
      env2.cleanup();
    }
  });

  test('Safari ClipboardItem Async Path & WireGuard Fallback', async () => {
    // 1. Synchronous ClipboardItem + navigator.clipboard.write before fetch resolves.
    let resolveWgFetch = null;
    const wgPayload = 'AllowedIPs = 1.0.0.0/8, 2.0.0.0/7, 4.0.0.0/6';
    let capturedWrittenText = null;

    const env1 = createSandbox({
      fetchHandler: (rel, _url, _init, makeResponse) => {
        if (rel.startsWith('wireguard/')) {
          return new Promise((resolve) => {
            resolveWgFetch = () => resolve(makeResponse(200, wgPayload));
          });
        }
        return undefined;
      },
      clipboardWrite: async (items) => {
        const blob = await items[0].getType('text/plain');
        capturedWrittenText = typeof blob === 'string' ? blob : await blob.text();
      },
    });
    try {
      await flush();
      selectApp(env1, 'wg');
      await flush();
      const copyBtn = findButtonByText(env1.$('out'), 'Копировать строку');
      assert.ok(copyBtn, 'WireGuard Step 2 must have Копировать строку button');

      copyBtn.click();
      // Synchronously BEFORE fetch resolves, navigator.clipboard.write must have been called!
      assert.equal(env1.clipboardWriteCalls.length, 1, 'navigator.clipboard.write must be called synchronously before fetch resolves (Safari activation)');
      const item = env1.clipboardWriteCalls[0].items[0];
      assert.ok(item && item.types.includes('text/plain'), 'ClipboardItem must include text/plain payload');
      assert.ok(typeof resolveWgFetch === 'function', 'WireGuard fetch must have been started');

      resolveWgFetch();
      await flush();
      assert.equal(capturedWrittenText, wgPayload, 'ClipboardItem text/plain Blob must resolve to fetched AllowedIPs line');
      assert.ok(copyBtn.classList.contains('is-done'), 'Copy button must mark is-done after ClipboardItem write succeeds');
    } finally {
      env1.cleanup();
    }

    // 2. Both clipboard.write and writeText reject after successful fetch -> .ae-wg-fb unhides with AllowedIPs code block.
    const env2 = createSandbox({
      clipboardWrite: async (items) => {
        if (items && items[0]) await items[0].getType('text/plain');
        throw new Error('NotAllowedError');
      },
      clipboardWriteText: async () => { throw new Error('NotAllowedError'); },
    });
    try {
      await flush();
      selectApp(env2, 'wg');
      await flush();
      const fb = env2.$('out').querySelector('.ae-wg-fb');
      assert.ok(fb, 'WireGuard Step 2 must contain .ae-wg-fb fallback container');
      assert.equal(fb.hidden, true, '.ae-wg-fb must start hidden');

      const copyBtn = findButtonByText(env2.$('out'), 'Копировать строку');
      copyBtn.click();
      await flush();

      assert.equal(fb.hidden, false, '.ae-wg-fb must unhide when clipboard write fails after successful fetch');
      const fbCode = fb.querySelector('code');
      assert.ok(fbCode && fbCode.textContent.includes('AllowedIPs = '), '.ae-wg-fb must show AllowedIPs = ... code block');
      assert.ok(!copyBtn.classList.contains('is-done'), 'Copy button must not show is-done when clipboard failed');
    } finally {
      env2.cleanup();
    }

    // 3. Fetch itself fails (HTTP 500) -> network error message, NOT 'выделите и скопируйте'.
    const env3 = createSandbox({
      fetchHandler: (rel, _url, _init, makeResponse) => {
        if (rel.startsWith('wireguard/')) return makeResponse(500, 'Internal Server Error');
        return undefined;
      },
    });
    try {
      await flush();
      selectApp(env3, 'wg');
      await flush();
      const copyBtn = findButtonByText(env3.$('out'), 'Копировать строку');
      copyBtn.click();
      await flush();

      assert.match(copyBtn.textContent, /ошибка сети|повторите/i, `Expected network error text, got: ${copyBtn.textContent}`);
      assert.ok(!copyBtn.textContent.includes('выделите и скопируйте'), 'Network error must NOT show clipboard-selection fallback wording');
      const fb = env3.$('out').querySelector('.ae-wg-fb');
      assert.equal(fb.hidden, true, '.ae-wg-fb must stay hidden when fetch itself failed');
    } finally {
      env3.cleanup();
    }
  });

  test('URL Hash Deep-Linking & #share-btn', async () => {
    // 1. #lists=vk&app=3xui -> vk + 3xui + block.
    {
      const env = createSandbox({ hash: '#lists=vk&app=3xui' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="3xui"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
      } finally {
        env.cleanup();
      }
    }

    // 2. #lists=yandex,ru-services&app=happ&act=direct -> both lists + happ + direct, plus #share-btn (#3h).
    {
      const env = createSandbox({ hash: '#lists=yandex,ru-services&app=happ&act=direct' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="happ"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');

        const shareBtn = env.$('share-btn');
        assert.ok(shareBtn, '#share-btn must be mounted in #res-acts');
        assert.ok(env.$('res-acts').contains(shareBtn), '#share-btn must be inside #res-acts');
        shareBtn.click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.length, 1, 'Clicking #share-btn must copy share URL');
        const copiedUrl = env.clipboardWriteTextCalls[0];
        assert.equal(copiedUrl, 'https://aegis-routing.github.io/#3h', `Share URL must be ultra-short #3h: ${copiedUrl}`);
        assert.equal(copiedUrl.length, 35, `Ultra-short share URL must be 35 chars: ${copiedUrl}`);
      } finally {
        env.cleanup();
      }
    }

    // 2b. Legacy URLSearchParams with whitelist and dns=gg -> canonical #8mg.
    {
      const env = createSandbox({ hash: '#lists=whitelist&app=mihomo&dns=gg' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="mihomo"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'gg'), 'true');
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#8mg');
      } finally {
        env.cleanup();
      }
    }

    // 3. #lists=none&app=mihomo -> empty lists message.
    {
      const env = createSandbox({ hash: '#lists=none&app=mihomo' });
      try {
        await flush();
        for (const k of ALL_LIST_KEYS) {
          assert.equal(env.$('lists').querySelector(`[data-k="${k}"]`).getAttribute('aria-checked'), 'false');
        }
        assert.equal(env.$('apps').querySelector('[data-k="mihomo"]').getAttribute('aria-checked'), 'true');
        assert.match(env.$('out').textContent, /Выберите хотя бы один список/i);
      } finally {
        env.cleanup();
      }
    }

    // 4. Static anchors (#res, #flow) -> keep default yandex + xray + direct + cf, plus hashchange + #sr-live checks.
    for (const anchor of ['#res', '#flow']) {
      const env = createSandbox({ hash: anchor });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true', `${anchor} must keep default yandex`);
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="xray"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.$('preset-in').hidden, true, `${anchor} must not trigger incoming preset banner`);
        assert.equal(env.$('sr-live').textContent, '', '#sr-live must remain empty on initial load');

        if (anchor === '#res') {
          // User-initiated selection populates #sr-live and syncs URL via history.replaceState.
          selectApp(env, 'mihomo');
          await flush();
          assert.ok(env.$('sr-live').textContent.includes('mihomo'), '#sr-live must announce concise update on user action');
          assert.equal(env.window.location.hash, '#1m', 'User selection must sync ultra-short URL hash #1m via replaceState');

          // hashchange event re-applies state.
          env.window.location.hash = '#lists=vk&app=wg&wg=full&dns=off';
          env.window.dispatchEvent(new MockEvent('hashchange'));
          await flush();
          assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
          assert.equal(env.$('apps').querySelector('[data-k="wg"]').getAttribute('aria-checked'), 'true');
          assert.equal(env.$('extra').querySelector('[data-v="full"]').getAttribute('aria-pressed'), 'true');
          assert.equal(getDnsPressed(env, 'off'), 'true');
        }
      } finally {
        env.cleanup();
      }
    }

    // 5. Malicious hash -> safely ignores invalid tokens, selects only vk + default xray + cf, zero injection.
    {
      const env = createSandbox({ hash: '#app=<script>&lists=__proto__,constructor,vk&wg=evil&dns=evil' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="xray"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.document.querySelectorAll('script').filter((s) => !s.getAttribute('src')).length, 0);
        assert.equal(({}).vk, undefined);
      } finally {
        env.cleanup();
      }
    }
  });

  test('Ultra-Short Preset Keys: Exhaustive 2,176-State Bijection & Edge Cases', async () => {
    const APP_SPECS = [
      { app: 'xray',         short: 'x', acts: ['direct', 'block'], domip: true,  xrayModes: ['ext', 'inline'], wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'mihomo',       short: 'm', acts: ['direct', 'block'], domip: true,  xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'happ',         short: 'h', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'incy',         short: 'i', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'hiddify',      short: 'd', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'karing',       short: 'k', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'shadowrocket', short: 'r', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'amnezia',      short: 'a', acts: ['direct'],          domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'wg',           short: 'w', acts: ['direct'],          domip: false, xrayModes: [null],            wgModes: ['compact', 'full'], dnsModes: ['cf', 'gg', 'off'] },
      { app: '3xui',         short: '3', acts: ['block'],           domip: true,  xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'xray-s',       short: 's', acts: ['block'],           domip: true,  xrayModes: [null],            wgModes: [null],              dnsModes: ['cf', 'gg', 'off'] },
      { app: 'goinst',       short: 'g', acts: ['block'],           domip: false, xrayModes: [null],            wgModes: [null],              dnsModes: ['cf'] },
    ];

    const states = [];
    for (const spec of APP_SPECS) {
      const domipCombos = spec.domip
        ? [[true, true], [true, false], [false, true], [false, false]]
        : [[true, true]];
      for (let mask = 0; mask < 16; mask++) {
        const lists = ALL_LIST_KEYS.filter((_, idx) => (mask >> idx) & 1);
        for (const act of spec.acts) {
          for (const [dom, ip] of domipCombos) {
            for (const xray of spec.xrayModes) {
              for (const wg of spec.wgModes) {
                for (const dns of spec.dnsModes) {
                  states.push({
                    mask,
                    lists,
                    app: spec.app,
                    short: spec.short,
                    act,
                    domip: spec.domip,
                    dom,
                    ip,
                    xray: xray || 'ext',
                    wg: wg || 'compact',
                    dns,
                  });
                }
              }
            }
          }
        }
      }
    }

    // Exact combinatorial state counts: 1,665 working configs / 1,680 valid presets / 2,176 visible UI states.
    const workingCount = states.filter((s) => s.mask > 0 && s.app !== 'goinst' && (!s.domip || s.dom || s.ip)).length;
    const validPresetCount = states.filter((s) => s.mask > 0 && (!s.domip || s.dom || s.ip)).length;
    assert.equal(workingCount, 1665, `Expected 1665 working rule presets, got ${workingCount}`);
    assert.equal(validPresetCount, 1680, `Expected 1680 valid presets (with goinst), got ${validPresetCount}`);
    assert.equal(states.length, 2176, `Expected 2176 distinct visible UI states, got ${states.length}`);

    const CODE_RE = /^[0-9a-f][xmhidkraw3sg][bdn0ifgo]{0,4}$/;
    const seenCodes = new Map();

    const env = createSandbox();
    try {
      await flush();
      const shareBtn = env.$('share-btn');
      assert.ok(shareBtn, '#share-btn must exist in #res-acts');

      // 1. Drive UI through all 2,176 states and collect canonical ultra-short codes.
      for (const s of states) {
        setLists(env, s.lists);
        selectApp(env, s.app);
        selectAction(env, s.act);
        if (s.domip) setDomIp(env, s.dom, s.ip);
        if (s.app === 'xray') {
          const btn = env.$('extra').querySelector(`[data-v="${s.xray}"]`);
          assert.ok(btn, `Xray mode button not found: ${s.xray}`);
          if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
        }
        if (s.app === 'wg') {
          const btn = env.$('extra').querySelector(`[data-v="${s.wg}"]`);
          assert.ok(btn, `WG mode button not found: ${s.wg}`);
          if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
        }
        if (s.app !== 'goinst') selectDns(env, s.dns);

        const prevCopies = env.clipboardWriteTextCalls.length;
        shareBtn.click();
        await flush(3);
        assert.equal(env.clipboardWriteTextCalls.length, prevCopies + 1, `Expected #share-btn copy for state ${JSON.stringify(s)}`);
        const copiedUrl = env.clipboardWriteTextCalls.at(-1);
        assert.ok(copiedUrl.startsWith('https://aegis-routing.github.io/#'), `Share URL must start with origin + #: ${copiedUrl}`);
        const code = copiedUrl.slice('https://aegis-routing.github.io/#'.length);

        assert.ok(code.length >= 2 && code.length <= 6, `Short code length must be 2..6, got "${code}"`);
        assert.match(code, CODE_RE, `Short code "${code}" does not match ${CODE_RE}`);
        assert.ok(!seenCodes.has(code), `Collision on short code "${code}"`);
        seenCodes.set(code, s);

        const isDefault = s.mask === 1 && s.app === 'xray' && s.act === 'direct' && s.dom && s.ip && s.xray === 'ext' && s.dns === 'cf';
        assert.equal(
          env.window.location.hash,
          isDefault ? '' : '#' + code,
          `location.hash mismatch for state code "${code}"`,
        );
      }

      assert.equal(seenCodes.size, 2176, 'All 2,176 visible UI states must map to 2,176 strictly unique short codes');
      for (const expectedCode of ['1x', '7h', '43', '7wf', '3h', 'fh', 'fhg', 'fho', 'bh', 'f3g', 'fxbig', 'fxbdig', 'fg']) {
        assert.ok(seenCodes.has(expectedCode), `Expected canonical short code #${expectedCode} in bijection set`);
      }

      // 2. Round-trip every single one of the 2,176 short codes via hashchange from a distinct fast sentinel state.
      for (const [code, s] of seenCodes.entries()) {
        let sentinel;
        if (s.mask === 0) {
          sentinel = s.app === 'xray'
            ? (s.dns === 'off' ? '#f30g' : '#f30o')
            : (s.dns === 'off' ? '#fxb0ig' : '#fxb0io');
        } else {
          sentinel = s.app === 'wg'
            ? (s.dns === 'off' ? '#0xb0ig' : '#0xb0io')
            : (s.dns === 'off' ? '#0wfg' : '#0wfo');
        }
        env.window.location.hash = sentinel;
        env.window.dispatchEvent(new MockEvent('hashchange'));

        env.window.location.hash = '#' + code;
        env.window.dispatchEvent(new MockEvent('hashchange'));

        for (const lk of ALL_LIST_KEYS) {
          assert.equal(
            env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'),
            String(s.lists.includes(lk)),
            `Round-trip #${code}: list ${lk} mismatch`,
          );
        }
        assert.equal(
          env.$('apps').querySelector(`[data-k="${s.app}"]`).getAttribute('aria-checked'),
          'true',
          `Round-trip #${code}: app ${s.app} mismatch`,
        );
        assert.equal(
          env.$('action').querySelector(`[data-k="${s.act}"]`).getAttribute('aria-checked'),
          'true',
          `Round-trip #${code}: action ${s.act} mismatch`,
        );
        if (s.domip) {
          const boxes = env.$('extra').querySelectorAll('input[type="checkbox"]');
          assert.equal(boxes[0].checked, s.dom, `Round-trip #${code}: dom mismatch`);
          assert.equal(boxes[1].checked, s.ip, `Round-trip #${code}: ip mismatch`);
        }
        if (s.app === 'xray') {
          assert.equal(
            env.$('extra').querySelector(`[data-v="${s.xray}"]`).getAttribute('aria-pressed'),
            'true',
            `Round-trip #${code}: xray=${s.xray} mismatch`,
          );
        }
        if (s.app === 'wg') {
          assert.equal(
            env.$('extra').querySelector(`[data-v="${s.wg}"]`).getAttribute('aria-pressed'),
            'true',
            `Round-trip #${code}: wg=${s.wg} mismatch`,
          );
        }
        if (s.app !== 'goinst') {
          assert.equal(
            getDnsPressed(env, s.dns),
            'true',
            `Round-trip #${code}: dns=${s.dns} mismatch`,
          );
        } else {
          assert.equal(env.$('extra').hidden, true, `Round-trip #${code}: #extra must be hidden on goinst`);
        }
      }
      await flush();
    } finally {
      env.cleanup();
    }

    // 3. Round-2 compatibility (#7h, #7H, #43, #7wf, #3h) & new 4-list/DNS codes (#fh, #fhg, #fho, #bh, #f3g).
    const namedCodes = [
      { hash: '#7h',  canonical: '7h',  lists: ['yandex', 'ru-services', 'vk'],              app: 'happ', act: 'direct', dns: 'cf' },
      { hash: '#7H',  canonical: '7h',  lists: ['yandex', 'ru-services', 'vk'],              app: 'happ', act: 'direct', dns: 'cf' },
      { hash: '#43',  canonical: '43',  lists: ['vk'],                                       app: '3xui', act: 'block',  dns: 'cf' },
      { hash: '#7wf', canonical: '7wf', lists: ['yandex', 'ru-services', 'vk'],              app: 'wg',   act: 'direct', dns: 'cf', wg: 'full' },
      { hash: '#3h',  canonical: '3h',  lists: ['yandex', 'ru-services'],                    app: 'happ', act: 'direct', dns: 'cf' },
      { hash: '#fh',  canonical: 'fh',  lists: ALL_LIST_KEYS,                                app: 'happ', act: 'direct', dns: 'cf' },
      { hash: '#fhg', canonical: 'fhg', lists: ALL_LIST_KEYS,                                app: 'happ', act: 'direct', dns: 'gg' },
      { hash: '#fho', canonical: 'fho', lists: ALL_LIST_KEYS,                                app: 'happ', act: 'direct', dns: 'off' },
      { hash: '#bh',  canonical: 'bh',  lists: ['yandex', 'ru-services', 'whitelist'],       app: 'happ', act: 'direct', dns: 'cf' },
      { hash: '#f3g', canonical: 'f3g', lists: ALL_LIST_KEYS,                                app: '3xui', act: 'block',  dns: 'gg' },
    ];
    for (const tc of namedCodes) {
      const env = createSandbox({ hash: tc.hash });
      try {
        await flush();
        for (const lk of ALL_LIST_KEYS) {
          assert.equal(
            env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'),
            String(tc.lists.includes(lk)),
            `${tc.hash}: list ${lk} mismatch`,
          );
        }
        assert.equal(env.$('apps').querySelector(`[data-k="${tc.app}"]`).getAttribute('aria-checked'), 'true', `${tc.hash}: app mismatch`);
        assert.equal(env.$('action').querySelector(`[data-k="${tc.act}"]`).getAttribute('aria-checked'), 'true', `${tc.hash}: act mismatch`);
        assert.equal(getDnsPressed(env, tc.dns), 'true', `${tc.hash}: dns mismatch`);
        if (tc.wg) {
          assert.equal(env.$('extra').querySelector(`[data-v="${tc.wg}"]`).getAttribute('aria-pressed'), 'true', `${tc.hash}: wg mismatch`);
        }
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), `https://aegis-routing.github.io/#${tc.canonical}`, `${tc.hash} canonical share URL mismatch`);
      } finally {
        env.cleanup();
      }
    }

    // 4. Edge case: reordered modifiers #fxigb -> #fxbig (canonical [b][d|n|0][i|f][g|o]) and #7xib -> #7xbi.
    {
      const env = createSandbox({ hash: '#fxigb' });
      try {
        await flush();
        for (const lk of ALL_LIST_KEYS) {
          assert.equal(env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'), 'true');
        }
        assert.equal(env.$('apps').querySelector('[data-k="xray"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        const boxes = env.$('extra').querySelectorAll('input[type="checkbox"]');
        assert.equal(boxes[0].checked, true);
        assert.equal(boxes[1].checked, true);
        assert.equal(env.$('extra').querySelector('[data-v="inline"]').getAttribute('aria-pressed'), 'true');
        assert.equal(getDnsPressed(env, 'gg'), 'true');
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#fxbig');
      } finally {
        env.cleanup();
      }
    }

    {
      const env = createSandbox({ hash: '#7xib' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="xray"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('extra').querySelector('[data-v="inline"]').getAttribute('aria-pressed'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#7xbi');
      } finally {
        env.cleanup();
      }
    }

    // 5. Edge case: duplicate/conflicting modifiers (#7xdd, #7xdn, #7xif, #fxgg, #fxgo, #fxoo) safely ignored -> stays default 1x.
    for (const badHash of ['#7xdd', '#7xdn', '#7xif', '#fxgg', '#fxgo', '#fxoo']) {
      const env = createSandbox({ hash: badHash });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true', `${badHash} must keep default yandex`);
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false', `${badHash} must not select ru-services`);
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false', `${badHash} must not select vk`);
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false', `${badHash} must not select whitelist`);
        assert.equal(env.$('apps').querySelector('[data-k="xray"]').getAttribute('aria-checked'), 'true', `${badHash} must keep default xray`);
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true', `${badHash} must keep default direct`);
        const boxes = env.$('extra').querySelectorAll('input[type="checkbox"]');
        assert.equal(boxes[0].checked, true, `${badHash} must keep default dom=true`);
        assert.equal(boxes[1].checked, true, `${badHash} must keep default ip=true`);
        assert.equal(env.$('extra').querySelector('[data-v="ext"]').getAttribute('aria-pressed'), 'true', `${badHash} must keep default xray=ext`);
        assert.equal(getDnsPressed(env, 'cf'), 'true', `${badHash} must keep default dns=cf`);
        assert.equal(env.$('preset-in').hidden, true, `${badHash} must not show incoming preset banner`);
      } finally {
        env.cleanup();
      }
    }

    // 6. Edge case: query-string fallback ?f3, ?43, and ?p=7wf -> loads preset and normalizes search -> '' and hash -> #f3 / #43 / #7wf.
    {
      const env = createSandbox({ search: '?f3' });
      try {
        await flush();
        for (const lk of ALL_LIST_KEYS) {
          assert.equal(env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'), 'true');
        }
        assert.equal(env.$('apps').querySelector('[data-k="3xui"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.window.location.search, '', '?f3 must normalize location.search to empty string via replaceState');
        assert.equal(env.window.location.hash, '#f3', '?f3 must normalize location.hash to #f3 via replaceState');
        assert.ok(env.historyCalls.length >= 1, '?f3 must invoke history.replaceState');
      } finally {
        env.cleanup();
      }
    }

    {
      const env = createSandbox({ search: '?43' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="3xui"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.window.location.search, '', '?43 must normalize location.search to empty string via replaceState');
        assert.equal(env.window.location.hash, '#43', '?43 must normalize location.hash to #43 via replaceState');
        assert.ok(env.historyCalls.length >= 1, '?43 must invoke history.replaceState');
      } finally {
        env.cleanup();
      }
    }

    {
      const env = createSandbox({ search: '?p=7wf' });
      try {
        await flush();
        for (const lk of ['yandex', 'ru-services', 'vk']) {
          assert.equal(env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'), 'true');
        }
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="wg"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('extra').querySelector('[data-v="full"]').getAttribute('aria-pressed'), 'true');
        assert.equal(env.window.location.search, '', '?p=7wf must normalize location.search to empty string via replaceState');
        assert.equal(env.window.location.hash, '#7wf', '?p=7wf must normalize location.hash to #7wf via replaceState');
        assert.ok(env.historyCalls.length >= 1, '?p=7wf must invoke history.replaceState');
      } finally {
        env.cleanup();
      }
    }
  });

  test('Quick Presets Strip, Incoming Preset Banner & Share QR Sheet', async () => {
    // 1. Quick Presets Strip: 6 updated chips (fh, fi, fx, fm, fw, 43) and clicking fh / 43.
    {
      const env = createSandbox();
      try {
        await flush();
        const presetsBox = env.$('presets');
        assert.ok(presetsBox, '#presets container must exist');
        const chips = presetsBox.querySelectorAll('[data-preset]');
        const expectedCodes = ['fh', 'fi', 'fx', 'fm', 'fw', '43'];
        assert.deepEqual(
          chips.map((c) => c.dataset.preset),
          expectedCodes,
          'Expected 6 Round-3 quick preset chips in exact order',
        );
        for (const c of chips) {
          assert.equal(c.getAttribute('aria-pressed'), 'false', `Chip ${c.dataset.preset} should start unpressed on default 1x`);
        }

        const chipFh = chips.find((c) => c.dataset.preset === 'fh');
        assert.ok(chipFh, 'Preset chip fh must exist');
        chipFh.click();
        await flush();
        for (const lk of ALL_LIST_KEYS) {
          assert.equal(env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'), 'true');
        }
        assert.equal(env.$('apps').querySelector('[data-k="happ"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.window.location.hash, '#fh', 'Clicking preset fh must update location.hash to #fh');
        assert.equal(chipFh.getAttribute('aria-pressed'), 'true');

        const chip43 = chips.find((c) => c.dataset.preset === '43');
        assert.ok(chip43, 'Preset chip 43 must exist');
        chip43.click();
        await flush();

        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('apps').querySelector('[data-k="3xui"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.window.location.hash, '#43', 'Clicking preset 43 must update location.hash to #43');

        for (const c of chips) {
          assert.equal(
            c.getAttribute('aria-pressed'),
            c.dataset.preset === '43' ? 'true' : 'false',
            `Chip ${c.dataset.preset} aria-pressed mismatch after clicking 43`,
          );
        }
      } finally {
        env.cleanup();
      }
    }

    // 2. Incoming Preset Banner + Share QR Sheet on desktop boot with #fh.
    {
      const env = createSandbox({ hash: '#fh' });
      try {
        await flush();
        const banner = env.$('preset-in');
        assert.ok(banner, '#preset-in banner must exist');
        assert.equal(banner.hidden, false, '#preset-in must be visible on #fh boot');
        assert.ok(banner.textContent.includes('#fh'), `#preset-in must include #fh: ${banner.textContent}`);
        assert.ok(banner.textContent.includes('Открыт готовый пресет'), `#preset-in must include "Открыт готовый пресет": ${banner.textContent}`);

        // Share QR sheet open, contents, copy, SVG download, and 3 dismissal paths.
        const qrBtn = env.$('qr-btn');
        const shareBack = env.$('share-back');
        const shareSheet = env.$('share-sheet');
        const shareQr = env.$('share-qr');
        const shareCode = env.$('share-code');
        const shareUrl = env.$('share-url');
        const shareCopy = env.$('share-copy');
        const shareDlQr = env.$('share-dl-qr');
        const shareClose = env.$('share-close');

        assert.ok(qrBtn && env.$('res-acts').contains(qrBtn), '#qr-btn must be mounted in #res-acts');
        assert.equal(shareBack.hidden, true, '#share-back must start hidden');
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'false', '#qr-btn must start aria-expanded="false"');

        qrBtn.click();
        await flush();

        assert.equal(shareBack.hidden, false, 'Clicking #qr-btn must open #share-back');
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'true', 'Opening #share-back must set #qr-btn aria-expanded="true"');
        const qrSvgEl = shareQr.querySelector('svg');
        assert.ok(qrSvgEl, '#share-qr must render an <svg> QR code');
        assert.ok(qrSvgEl.querySelector('path'), '#share-qr <svg> must contain a <path>');
        assert.equal(shareCode.textContent, '#fh', '#share-code must display #fh');
        assert.equal(shareUrl.textContent, 'https://aegis-routing.github.io/#fh', '#share-url must display canonical short URL');

        // Copy button inside Share Sheet.
        assert.ok(shareCopy, '#share-copy button must exist inside #share-btns');
        const copiesBefore = env.clipboardWriteTextCalls.length;
        shareCopy.click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.length, copiesBefore + 1, 'Clicking #share-copy must copy share URL');
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#fh');

        // Download QR (.svg) triggers clean SVG Blob download named aegis-fh.svg.
        assert.ok(shareDlQr, '#share-dl-qr button must exist inside #share-btns');
        const urlsBefore = env.createdObjectUrls.length;
        const dlsBefore = env.downloadClicks.length;
        shareDlQr.click();
        await flush();
        assert.equal(env.createdObjectUrls.length, urlsBefore + 1, '#share-dl-qr must create an SVG Blob object URL');
        const created = env.createdObjectUrls.at(-1);
        assert.match(created.blob.type, /^image\/svg\+xml/i, `QR download Blob must have SVG MIME type, got ${created.blob.type}`);
        const svgXml = await created.blob.text();
        assert.ok(svgXml.includes('<svg') && svgXml.includes('</svg>'), `Serialized QR download must contain valid <svg> XML: ${svgXml.slice(0, 120)}`);
        assert.ok(svgXml.includes('xmlns="http://www.w3.org/2000/svg"'), 'Serialized QR SVG must include SVG namespace');
        assert.ok(svgXml.includes('<path'), 'Serialized QR SVG must contain QR <path>');
        assert.equal(env.downloadClicks.length, dlsBefore + 1, '#share-dl-qr must trigger <a download> click');
        const dlEntry = env.downloadClicks.at(-1);
        assert.equal(dlEntry.download, 'aegis-fh.svg', `Expected download filename aegis-fh.svg, got ${dlEntry.download}`);
        assert.equal(dlEntry.href, created.url, 'Download link href must point to created Blob URL');

        // Dismissal 1: Escape key on document.
        env.document.dispatchEvent(new MockEvent('keydown', { key: 'Escape' }));
        await flush();
        assert.equal(shareBack.hidden, true, 'Escape must close #share-back');
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'false', 'Closing with Escape must set aria-expanded="false"');

        // Dismissal 2: backdrop click (clicking inside #share-sheet keeps it open).
        qrBtn.click();
        await flush();
        assert.equal(shareBack.hidden, false);
        shareSheet.click();
        await flush();
        assert.equal(shareBack.hidden, false, 'Clicking inside #share-sheet must NOT close #share-back');
        shareBack.click();
        await flush();
        assert.equal(shareBack.hidden, true, 'Backdrop click on #share-back must close sheet');
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'false', 'Closing via backdrop must set aria-expanded="false"');

        // Dismissal 3: #share-close button.
        qrBtn.click();
        await flush();
        assert.equal(shareBack.hidden, false);
        shareClose.click();
        await flush();
        assert.equal(shareBack.hidden, true, 'Clicking #share-close must close #share-back');
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'false', 'Closing via #share-close must set aria-expanded="false"');

        // Unchecking a list hides #preset-in.
        env.$('lists').querySelector('[data-k="whitelist"]').click();
        await flush();
        assert.equal(banner.hidden, true, 'Unchecking a list must hide #preset-in banner');
      } finally {
        env.cleanup();
      }
    }

    // 3. Phone boot with { isPhone: true, hash: '#fh' } triggers window.scrollTo toward #res.
    {
      const env = createSandbox({ isPhone: true, hash: '#fh' });
      try {
        env.$('res')._rect.top = 720;
        await sleep(20);
        await flush();
        assert.equal(env.$('preset-in').hidden, false, '#preset-in must be visible on phone #fh boot');
        assert.ok(env.scrollToCalls.length >= 1, 'Phone boot with preset hash #fh must trigger window.scrollTo toward #res');
        const firstCall = env.scrollToCalls[0];
        const scrollTop = typeof firstCall[0] === 'object' && firstCall[0] !== null ? firstCall[0].top : firstCall[1];
        assert.ok(
          Number.isFinite(scrollTop) && scrollTop >= 680 && scrollTop <= 720,
          `Phone auto-scroll top must target #res (~708px), got ${JSON.stringify(firstCall)}`,
        );
      } finally {
        env.cleanup();
      }
    }
  });

  test('Kaskad Flow Diagram (#flow) & Live Route/DNS Verdict (#lookup)', async () => {
    const env = createSandbox();
    try {
      await flush();
      const flow = env.$('flow');
      assert.ok(flow, '#flow element must exist');

      // 1. Working default config (yandex + xray + direct + cf) renders Kaskad diagram nodes & edges.
      assert.equal(flow.hidden, false, '#flow must be visible on working config');
      assert.ok(flow.querySelector('.ae-nd--filter'), '#flow must render .ae-nd--filter');
      assert.ok(flow.querySelector('.ae-nd--direct'), '#flow must render .ae-nd--direct in direct mode');
      assert.ok(flow.querySelector('.ae-nd--vpn'), '#flow must render .ae-nd--vpn');
      assert.ok(flow.querySelectorAll('.ae-edge__base').length >= 2, '#flow must render .ae-edge__base paths');
      assert.ok(flow.querySelectorAll('.ae-edge__dots').length >= 2, '#flow must render .ae-edge__dots paths');
      assert.equal(flow.querySelectorAll('.is-dim').length, 0, '#flow must start neutral with zero .is-dim');

      // Block mode renders .ae-nd--block instead of .ae-nd--direct.
      selectAction(env, 'block');
      await flush();
      assert.equal(flow.hidden, false);
      assert.ok(flow.querySelector('.ae-nd--block'), '#flow must render .ae-nd--block in block mode');
      assert.equal(flow.querySelector('.ae-nd--direct'), null, '#flow must not render .ae-nd--direct in block mode');
      selectAction(env, 'direct');

      // Empty lists hides #flow.
      setLists(env, []);
      await flush();
      assert.equal(flow.hidden, true, '#flow must hide when lists is empty');

      // app === 'goinst' hides #flow even with lists selected.
      setLists(env, ['yandex']);
      selectApp(env, 'goinst');
      await flush();
      assert.equal(flow.hidden, true, '#flow must hide when app === "goinst"');

      // Restore working config: yandex + xray + direct + cf.
      selectApp(env, 'xray');
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      assert.equal(flow.hidden, false, '#flow must reappear on working config');

      // 2. Quick sample pills in .ae-lookup__try.
      const tryRow = env.$('lookup').querySelector('.ae-lookup__try');
      assert.ok(tryRow, '#lookup must render .ae-lookup__try quick sample pills row');
      const pills = tryRow.querySelectorAll('button');
      const expectedPills = ['ya.ru', 'gosuslugi.ru', 'tbank.ru', 'vk.com', 'youtube.com'];
      assert.deepEqual(
        pills.map((p) => p.textContent.trim()),
        expectedPills,
        'Quick sample pills in .ae-lookup__try must match expected domains',
      );

      // 3. Query ya.ru (clicking quick sample pill) on selected yandex + direct + cf on xray.
      pills[0].click();
      await flush(12);
      if (env.$('lookup-res').hidden || /загружа|проверя/i.test(env.$('lookup-res').textContent)) {
        await sleep(110);
        await flush(12);
      }
      assert.equal(env.$('lookup-in').value, 'ya.ru', 'Clicking ya.ru pill must fill #lookup-in');
      assert.ok(flow.querySelector('.ae-nd--direct.is-active'), 'ya.ru (matched direct) must mark .ae-nd--direct.is-active');
      assert.ok(flow.querySelector('.ae-nd--vpn.is-dim'), 'ya.ru (matched direct) must mark .ae-nd--vpn.is-dim');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict, 'Lookup result must include .ae-verdict');
        assert.ok(verdict.textContent.includes('77.88.8.8'), `ya.ru verdict must show 77.88.8.8: ${verdict.textContent}`);
        assert.match(verdict.textContent, /напрямую/i, `ya.ru verdict must show напрямую: ${verdict.textContent}`);
      }

      // 4. Query youtube.com (unlisted): activates VPN branch, shows 1.1.1.1 + через VPN; switching to gg shows 8.8.8.8.
      await runLookupQuery(env, 'youtube.com');
      assert.ok(flow.querySelector('.ae-nd--vpn.is-active'), 'youtube.com (unlisted) must mark .ae-nd--vpn.is-active');
      assert.ok(flow.querySelector('.ae-nd--direct.is-dim'), 'youtube.com (unlisted) must mark .ae-nd--direct.is-dim');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict, 'Unlisted youtube.com lookup must include .ae-verdict');
        assert.ok(verdict.textContent.includes('1.1.1.1'), `youtube.com (cf) verdict must show 1.1.1.1: ${verdict.textContent}`);
        assert.match(verdict.textContent, /через[\s\u00a0]+VPN/i, `youtube.com verdict must show через VPN: ${verdict.textContent}`);
      }

      selectDns(env, 'gg');
      await flush(12);
      assert.ok(flow.querySelector('.ae-nd--vpn.is-active'), 'youtube.com (gg) must keep .ae-nd--vpn.is-active');
      assert.ok(flow.querySelector('.ae-nd--direct.is-dim'), 'youtube.com (gg) must keep .ae-nd--direct.is-dim');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('8.8.8.8'), `youtube.com (gg) verdict must show 8.8.8.8: ${verdict && verdict.textContent}`);
        assert.match(verdict.textContent, /через[\s\u00a0]+VPN/i);
      }

      // 5. Query vk.com when vk is unselected (only yandex selected): goes via VPN branch (1.1.1.1 -> 8.8.8.8 on gg).
      selectDns(env, 'cf');
      await runLookupQuery(env, 'vk.com');
      assert.ok(flow.querySelector('.ae-nd--vpn.is-active'), 'vk.com (vk unselected) must mark .ae-nd--vpn.is-active');
      assert.ok(flow.querySelector('.ae-nd--direct.is-dim'), 'vk.com (vk unselected) must mark .ae-nd--direct.is-dim');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict, 'Unselected vk.com lookup must include .ae-verdict');
        assert.ok(verdict.textContent.includes('1.1.1.1'), `vk.com (unselected, cf) verdict must show 1.1.1.1: ${verdict.textContent}`);
        assert.match(verdict.textContent, /через[\s\u00a0]+VPN/i, `vk.com (unselected) verdict must show через VPN: ${verdict.textContent}`);
      }
      selectDns(env, 'gg');
      await flush(12);
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('8.8.8.8'), `vk.com (unselected, gg) verdict must show 8.8.8.8: ${verdict && verdict.textContent}`);
      }

      // 6. 3xui + vk + query vk.com activates .ae-nd--block.is-active and .ae-verdict shows заблокирован.
      setLists(env, ['vk']);
      selectApp(env, '3xui');
      selectDns(env, 'cf');
      await runLookupQuery(env, 'vk.com');
      assert.ok(flow.querySelector('.ae-nd--block.is-active'), '3xui + vk + vk.com must mark .ae-nd--block.is-active');
      assert.ok(flow.querySelector('.ae-nd--vpn.is-dim'), '3xui + vk + vk.com must mark .ae-nd--vpn.is-dim');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict, '3xui + vk + vk.com must include .ae-verdict');
        assert.match(verdict.textContent, /заблокирован/i, `3xui + vk + vk.com verdict must show заблокирован: ${verdict.textContent}`);
      }

      // 7. Clearing #lookup-in resets #flow so neither branch has .is-dim (or .is-active).
      const clearBtn = env.$('lookup-clear');
      assert.ok(clearBtn, '#lookup-clear button must exist');
      clearBtn.click();
      await flush();
      assert.equal(env.$('lookup-in').value, '', 'Clicking #lookup-clear must empty #lookup-in');
      assert.equal(env.$('lookup-res').hidden, true, 'Clearing #lookup-in must hide #lookup-res');
      assert.equal(flow.hidden, false, '#flow must remain visible after clearing #lookup-in');
      assert.equal(flow.querySelectorAll('.is-dim').length, 0, 'Clearing #lookup-in must reset #flow so no branch/edge has .is-dim');
      assert.equal(flow.querySelectorAll('.is-active').length, 0, 'Clearing #lookup-in must reset #flow so no branch has .is-active');
    } finally {
      env.cleanup();
    }
  });

  test('Domain & IPv4/IPv6 CIDR Lookup & Service Explorer', async () => {
    const env = createSandbox();
    try {
      await flush();

      // Lookup queries: hits, misses, CIDR boundaries, IPv6, IDN, URL stripping, invalid input.
      const cases = [
        { q: 'yandex.ru', hit: true, list: 'Яндекс', rule: 'yandex.ru' },
        { q: 'sub.api.tbank.ru', hit: true, list: 'Другие сервисы рунета', rule: 'tbank.ru' },
        { q: 'https://tbank.ru:443/pay?a=1', hit: true, list: 'Другие сервисы рунета', rule: 'tbank.ru' },
        { q: 'яндекс.рф', hit: true, list: 'Яндекс', rule: 'xn--d1acpjx3f.xn--p1ai' },
        { q: 'notyandex.ru', hit: false },
        { q: 'aliexpress.ru', hit: true, list: 'ВК', rule: 'aliexpress.ru', outsideWarn: true },
        { q: '77.88.55.242', hit: true, list: 'Яндекс', rule: '77.88.55.242/32', point: true },
        { q: '77.88.63.255', hit: true, list: 'Яндекс', rule: '77.88.0.0/18' },
        { q: '77.88.64.0', hit: false },
        { q: '140.82.121.4', hit: false },
        { q: '2a02:6b8::1', hit: true, list: 'Яндекс', rule: '2a02:6b8::/32' },
        { q: '2001:db8::1', hit: false },
        { q: 'nalog.ru', hit: true, list: 'RoscomVPN (рунет и банки)', rule: 'nalog.ru' },
        { q: '194.54.14.10', hit: true, list: 'RoscomVPN (рунет и банки)', rule: '194.54.14.0/24' },
      ];

      for (const c of cases) {
        const res = await runLookupQuery(env, c.q);
        assert.equal(res.hidden, false, `Lookup result hidden for query: ${c.q}`);
        const hits = res.querySelectorAll('.ae-match--hit');
        if (c.hit) {
          assert.ok(hits.length >= 1, `Expected hit for query "${c.q}", got: ${res.textContent}`);
          assert.ok(res.textContent.includes(c.list), `Query "${c.q}" must show list "${c.list}", got: ${res.textContent}`);
          assert.ok(res.textContent.includes(c.rule), `Query "${c.q}" must show rule "${c.rule}", got: ${res.textContent}`);
          if (c.outsideWarn) {
            assert.match(res.textContent, /не портал VK/i, `Query "${c.q}" must show "не портал VK" warning`);
            assert.ok(res.querySelector('.gx-chip--warning'), `Query "${c.q}" must include .gx-chip--warning`);
          }
          if (c.point) {
            assert.match(res.textContent, /точечный адрес/i, `Query "${c.q}" must mark /32 as точечный адрес`);
          }
        } else {
          assert.equal(hits.length, 0, `Query "${c.q}" MUST NOT match, got: ${res.textContent}`);
          assert.match(res.textContent, /Нет ни в одном списке/i, `Miss query "${c.q}" must state not found`);
        }
      }

      // Subdomain-only apex miss (e.g. genotek.ru when only +.www.genotek.ru / +.lk.genotek.ru exist) shows subdomain note.
      const subRes = await runLookupQuery(env, 'genotek.ru');
      assert.equal(subRes.hidden, false, 'Subdomain-only miss must display result');
      assert.equal(subRes.querySelectorAll('.ae-match--hit').length, 0, 'genotek.ru apex must remain a miss (not false hit)');
      assert.match(subRes.textContent, /Нет ни в одном списке/i);
      assert.match(subRes.textContent, /поддомен/i, 'Subdomain-only miss must mention matching subdomains');
      assert.ok(subRes.textContent.includes('+.www.genotek.ru'), 'Subdomain-only miss must include sample subdomain rule');
      assert.ok(subRes.textContent.includes('Другие сервисы рунета'), 'Subdomain-only miss must name the list containing subdomains');

      // Invalid queries show hint (neither hit nor "not in any list").
      for (const bad of ['999.1.1.1', 'hello']) {
        const res = await runLookupQuery(env, bad);
        assert.equal(res.hidden, false, `Invalid query "${bad}" must display hint`);
        assert.equal(res.querySelectorAll('.ae-match--hit').length, 0, `Invalid query "${bad}" must not hit`);
        assert.ok(res.textContent.trim().length > 0, `Invalid query "${bad}" must render non-empty hint`);
        assert.doesNotMatch(res.textContent, /Нет ни в одном списке/i, `Invalid query "${bad}" should show input-format hint, not miss`);
      }

      // Clicking 'Выбрать «ВК» в шаге 1' adds vk to Step 1 and updates #out.
      assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false');
      const vkRes = await runLookupQuery(env, 'aliexpress.ru');
      const addVkBtn = findButtonByText(vkRes, /Выбрать[\s\u00a0]+«ВК»[\s\u00a0]+в[\s\u00a0]+шаге[\s\u00a0]+1/);
      assert.ok(addVkBtn, 'Lookup hit for unselected list must render "Выбрать «ВК» в шаге 1" button');
      addVkBtn.click();
      await flush();

      assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true', 'Clicking add-list button must select vk in Step 1');
      assert.ok(env.$('out').textContent.includes('ext:aegis-site.dat:vk'), 'Adding vk from lookup must update #out rules');
      assert.match(env.$('lookup-res').textContent, /Уже[\s\u00a0]+выбран[\s\u00a0]+в[\s\u00a0]+шаге[\s\u00a0]+1/i, 'Lookup result must refresh to "Уже выбран в шаге 1"');

      // Service Explorer renders <details class="ae-sites"> with sites/domains/subnets inspector.
      const explorer = env.$('explorer');
      assert.equal(explorer.hidden, false, '#explorer must unhide after stats.json loads');
      const details = explorer.querySelector('details.ae-sites');
      assert.ok(details, '#explorer must render <details class="ae-sites">');
      assert.ok(details.textContent.includes('RoscomVPN (рунет и банки)'), '#explorer must include whitelist group');
      assert.ok(details.querySelector('.ae-insp__res'), '#explorer must render .ae-insp__res container');
      const getInspChips = () => details.querySelector('.ae-insp__res').querySelectorAll('button.gx-chip');
      const chips = getInspChips();
      assert.ok(chips.length >= 15, `Expected service chips across all 4 lists in #explorer, got ${chips.length}`);

      const aliChip = chips.find((c) => c.textContent.trim() === 'aliexpress.ru');
      assert.ok(aliChip && aliChip.classList.contains('gx-chip--warning'), 'vk.outside chip aliexpress.ru must have .gx-chip--warning');

      const tbankChip = chips.find((c) => c.textContent.trim() === 'tbank.ru');
      assert.ok(tbankChip, 'Expected tbank.ru chip in #explorer');
      tbankChip.click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, 'tbank.ru', 'Clicking explorer chip must populate #lookup-in');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'), 'Clicking explorer chip must trigger lookup and show hit');
      assert.ok(env.$('lookup-res').textContent.includes('Другие сервисы рунета'));

      // Composite chip like vk@vkplay.ru maps to testable domain vkplay.ru.
      const vkPlayChip = chips.find((c) => c.textContent.trim() === 'vk@vkplay.ru');
      assert.ok(vkPlayChip, 'Expected vk@vkplay.ru chip in #explorer');
      vkPlayChip.click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, 'vkplay.ru', 'Clicking vk@vkplay.ru chip must populate vkplay.ru');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'), 'Lookup for vkplay.ru must hit');

      // Domains & Subnets Inspector: select whitelist in Step 1 so whitelist hits activate direct branch + 77.88.8.8 verdict.
      setLists(env, ['whitelist']);
      selectApp(env, 'xray');
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();

      const domainsModeBtn = details.querySelector('[data-exp-mode="domains"]');
      const subnetsModeBtn = details.querySelector('[data-exp-mode="subnets"]');
      const wlFilterBtn = details.querySelector('[data-exp-list="whitelist"]');
      const expSearch = env.$('explorer-q');
      assert.ok(domainsModeBtn, '#explorer must render [data-exp-mode="domains"] button');
      assert.ok(subnetsModeBtn, '#explorer must render [data-exp-mode="subnets"] button');
      assert.ok(wlFilterBtn, '#explorer must render [data-exp-list="whitelist"] filter pill');
      assert.ok(expSearch, '#explorer must render #explorer-q search input');

      // Switch to domains mode + whitelist list filter.
      domainsModeBtn.click();
      wlFilterBtn.click();
      await flush(12);
      assert.equal(domainsModeBtn.getAttribute('aria-pressed'), 'true', 'Domains mode button must be aria-pressed="true"');
      assert.equal(wlFilterBtn.getAttribute('aria-pressed'), 'true', 'Whitelist filter pill must be aria-pressed="true"');

      const wlDomainChips = getInspChips();
      const wlDomainTexts = wlDomainChips.map((c) => c.textContent.trim());
      assert.ok(wlDomainTexts.includes('nalog.ru') && wlDomainTexts.includes('tbank.ru'), `Expected whitelist domain chips from mihomo/whitelist-domain.txt, got: ${wlDomainTexts.join(', ')}`);
      assert.ok(!wlDomainTexts.includes('yandex.ru') && !wlDomainTexts.includes('vk.com'), 'Whitelist domain filter must exclude non-whitelist domains');

      // Filter domain chips via #explorer-q without losing focus, then click narrowed domain chip.
      expSearch.focus();
      expSearch.value = 'nalog';
      expSearch.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      assert.equal(env.document.activeElement, expSearch, 'Filtering via #explorer-q must preserve input focus');
      const narrowedChips = getInspChips();
      assert.deepEqual(
        narrowedChips.map((c) => c.textContent.trim()),
        ['nalog.ru'],
        'Filtering whitelist domains by "nalog" must narrow chips to nalog.ru',
      );

      narrowedChips[0].click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, 'nalog.ru', 'Clicking domain chip must populate #lookup-in');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'), 'Clicking whitelist domain chip must hit in #lookup-res');
      assert.ok(env.$('lookup-res').textContent.includes('RoscomVPN (рунет и банки)'));
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active'), 'Clicking selected whitelist domain chip must activate .ae-nd--direct in #flow');
      assert.ok(env.$('flow').querySelector('.ae-nd--vpn.is-dim'), 'Clicking selected whitelist domain chip must dim .ae-nd--vpn in #flow');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('77.88.8.8') && /напрямую/i.test(verdict.textContent), `Expected direct 77.88.8.8 verdict for nalog.ru, got: ${verdict && verdict.textContent}`);
      }

      // Clear #explorer-q and switch to subnets mode + whitelist filter.
      expSearch.value = '';
      expSearch.dispatchEvent(new MockEvent('input', { bubbles: true }));
      subnetsModeBtn.click();
      await flush(12);
      assert.equal(subnetsModeBtn.getAttribute('aria-pressed'), 'true', 'Subnets mode button must be aria-pressed="true"');

      const subnetChips = getInspChips();
      const subnetTexts = subnetChips.map((c) => c.textContent.trim());
      assert.deepEqual(
        subnetTexts,
        ['194.54.14.0/24', '2a00:1370::/32'],
        `Expected whitelist CIDR chips from mihomo/whitelist-ip.txt, got: ${subnetTexts.join(', ')}`,
      );
      for (const chip of subnetChips) {
        assert.ok(chip.classList.contains('gx-chip--mono'), `Subnet chip "${chip.textContent}" must have .gx-chip--mono class`);
      }

      subnetChips[0].click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, '194.54.14.0/24', 'Clicking subnet chip must populate #lookup-in with CIDR');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'), 'Clicking whitelist subnet chip must hit in #lookup-res');
      assert.ok(env.$('lookup-res').textContent.includes('RoscomVPN (рунет и банки)'), 'Subnet lookup hit must display RoscomVPN (рунет и банки)');
      assert.ok(env.$('lookup-res').textContent.includes('194.54.14.0/24'), 'Subnet lookup hit must display matched CIDR');
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active'), 'Clicking selected whitelist subnet chip must activate .ae-nd--direct in #flow');
      assert.ok(env.$('flow').querySelector('.ae-nd--vpn.is-dim'), 'Clicking selected whitelist subnet chip must dim .ae-nd--vpn in #flow');
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('77.88.8.8') && /напрямую/i.test(verdict.textContent), `Expected direct 77.88.8.8 verdict for 194.54.14.0/24, got: ${verdict && verdict.textContent}`);
      }
    } finally {
      env.cleanup();
    }
  });

  test('Mobile #jump bar syncs on scroll and hides when #res scrolls above viewport', async () => {
    const env = createSandbox({ phone: true });
    try {
      await flush();
      const res = env.$('res');
      const jump = env.$('jump');

      // #res below viewport -> #jump becomes visible on scroll tick.
      res._rect.top = 1200;
      env.window.dispatchEvent(new MockEvent('scroll'));
      await sleep(15);
      await flush();
      assert.equal(jump.hidden, false, '#jump must show on phone when #res is below viewport');

      // Fast scroll past #res to footer (#res above viewport) -> #jump hides.
      res._rect.top = -200;
      env.window.dispatchEvent(new MockEvent('scroll'));
      await sleep(15);
      await flush();
      assert.equal(jump.hidden, true, '#jump must hide on phone when #res is scrolled above viewport');
    } finally {
      env.cleanup();
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. Optional Local Upstream Contract Check
// ═══════════════════════════════════════════════════════════════════════════

describe('4. Optional Local Upstream Contract Check', () => {
  test('all 4 lists, all 15 combos, and all 90 happ/* DNS variant files exist in local upstream stats.json', (t) => {
    if (!fs.existsSync(UPSTREAM_STATS_PATH)) {
      t.skip(`Local upstream stats.json not found at ${UPSTREAM_STATS_PATH}`);
      return;
    }
    const upstream = JSON.parse(fs.readFileSync(UPSTREAM_STATS_PATH, 'utf8'));
    assert.equal(upstream.format, 1, 'Upstream stats.json format must be 1');
    assert.ok(upstream.lists && typeof upstream.lists === 'object', 'Upstream stats.json must have lists map');
    assert.ok(upstream.files && typeof upstream.files === 'object', 'Upstream stats.json must have files map');

    for (const listKey of ALL_LIST_KEYS) {
      const entry = upstream.lists[listKey];
      assert.ok(entry && typeof entry === 'object', `Upstream stats.json missing list "${listKey}"`);
      assert.ok(typeof entry.title === 'string' && entry.title.length > 0, `Upstream list "${listKey}" missing title`);
      assert.ok(Number.isFinite(entry.domains) && entry.domains > 0, `Upstream list "${listKey}" must have domains > 0`);
      assert.ok(Number.isFinite(entry.v4) && entry.v4 > 0, `Upstream list "${listKey}" must have v4 > 0`);
    }
    assert.equal(
      upstream.lists.whitelist.title,
      'RoscomVPN (рунет и банки)',
      'Upstream whitelist title must be «RoscomVPN (рунет и банки)»',
    );

    assert.equal(ALL_LIST_COMBOS.length, 15, 'Expected 15 non-empty 4-list combos');

    const expectedFiles = [
      'xray/aegis-ip.dat',
      'xray/aegis-site.dat',
    ];
    for (const listKey of ALL_LIST_KEYS) {
      expectedFiles.push(
        `mihomo/${listKey}-domain.txt`,
        `mihomo/${listKey}-ip.txt`,
        `amnezia/${listKey}.json`,
        `shadowrocket/${listKey}.list`,
        `sing-box/geosite-aegis-${listKey}.json`,
        `sing-box/geoip-aegis-${listKey}.json`,
        `lists/${listKey}-v4.txt`,
        `lists/${listKey}-v6.txt`,
      );
    }
    const expectedHappFiles = [];
    for (const comboKey of ALL_LIST_COMBOS) {
      expectedFiles.push(
        `wireguard/${comboKey}-allowedips-compact.txt`,
        `wireguard/${comboKey}-allowedips-full.txt`,
      );
      for (const act of ['direct', 'block']) {
        for (const suf of HAPP_DNS_SUFFIXES) {
          const f = `happ/${comboKey}-${act}${suf}.json`;
          expectedFiles.push(f);
          expectedHappFiles.push(f);
        }
      }
    }
    assert.equal(expectedHappFiles.length, 90, 'Expected exactly 90 happ/* DNS variant files (15 combos x 2 actions x 3 DNS)');

    const missing = expectedFiles.filter((f) => !Object.prototype.hasOwnProperty.call(upstream.files, f));
    assert.deepEqual(missing, [], `Upstream stats.json is missing expected files: ${missing.join(', ')}`);
  });
});
