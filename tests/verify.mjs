#!/usr/bin/env node
// Zero-dependency Node v26 test & verification suite for Aegis routing generator & Universal Combiner.
// Run with: node tests/verify.mjs
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_PREFIX = 'https://raw.githubusercontent.com/anten-ka/aegis/main/';
const UPSTREAM_ROOT = '/Users/vitalijlitvinov/Documents/Claude/Projects/aegis';
const UPSTREAM_STATS_PATH = path.join(UPSTREAM_ROOT, 'stats.json');

const readText = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const fileExists = (...parts) => fs.existsSync(path.join(ROOT, ...parts));

// ═══════════════════════════════════════════════════════════════════════════
// Minimal DOM + Browser Harness for running qrcode.js, configurator.js, app.js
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
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get nextElementSibling() {
    if (!this.parentNode) return null;
    const kids = this.parentNode.childNodes;
    for (let i = kids.indexOf(this) + 1; i >= 1 && i < kids.length; i++) {
      if (kids[i].nodeType === 1) return kids[i];
    }
    return null;
  }
  get previousElementSibling() {
    if (!this.parentNode) return null;
    const kids = this.parentNode.childNodes;
    for (let i = kids.indexOf(this) - 1; i >= 0; i--) {
      if (kids[i].nodeType === 1) return kids[i];
    }
    return null;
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
    this._valueTouched = false;
    this._checked = false;
    this.files = [];
    this.selectionStart = 0;
    this.selectionEnd = 0;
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
    if (key === 'value' && (this.localName === 'input' || this.localName === 'textarea')) {
      this._value = val;
      this._valueTouched = true;
    }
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
  get readOnly() { return this.hasAttribute('readonly'); }
  set readOnly(v) { if (v) this.setAttribute('readonly', ''); else this.removeAttribute('readonly'); }
  get tabIndex() {
    const a = this.getAttribute('tabindex');
    if (a != null) return Number(a);
    return (this.localName === 'button' || this.localName === 'a' || this.localName === 'input' || this.localName === 'textarea' || this.localName === 'select') ? 0 : -1;
  }
  set tabIndex(v) { this.setAttribute('tabindex', String(v)); }

  get value() {
    if (this.localName === 'textarea' && !this._valueTouched && this.childNodes.length) {
      return this.textContent;
    }
    return this._value;
  }
  set value(v) {
    this._valueTouched = true;
    this._value = v == null ? '' : String(v);
  }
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
  get accept() { return this.getAttribute('accept') || ''; }
  set accept(v) { this.setAttribute('accept', v); }
  get rows() { return Number(this.getAttribute('rows') || 0); }
  set rows(v) { this.setAttribute('rows', String(v)); }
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
  insertBefore(node, refNode) {
    if (!refNode) return this.appendChild(node);
    const idx = this.childNodes.indexOf(refNode);
    if (idx < 0) return this.appendChild(node);
    if (node.nodeType === 11) {
      const kids = [...node.childNodes];
      node.childNodes.length = 0;
      for (const k of kids) k.parentNode = this;
      this.childNodes.splice(idx, 0, ...kids);
      return node;
    }
    if (node.parentNode) node.remove();
    node.parentNode = this;
    this.childNodes.splice(idx, 0, node);
    return node;
  }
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
  select() {
    this.selectionStart = 0;
    this.selectionEnd = this.value.length;
  }
  setSelectionRange(start, end) {
    this.selectionStart = Number(start) || 0;
    this.selectionEnd = Number(end) || 0;
  }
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

class MockFileReader {
  constructor() {
    this.result = null;
    this.error = null;
    this.onload = null;
    this.onerror = null;
    this._listeners = new Map();
  }
  addEventListener(type, fn) {
    if (typeof fn !== 'function') return;
    let list = this._listeners.get(type);
    if (!list) { list = []; this._listeners.set(type, list); }
    list.push(fn);
  }
  readAsText(file) {
    Promise.resolve().then(async () => {
      try {
        const txt = typeof file === 'string'
          ? file
          : (file && typeof file.text === 'function' ? await file.text() : String(file?.content ?? ''));
        this.result = txt;
        const ev = { target: this };
        if (typeof this.onload === 'function') this.onload(ev);
        for (const fn of (this._listeners.get('load') || [])) fn(ev);
      } catch (err) {
        this.error = err;
        const ev = { target: this, error: err };
        if (typeof this.onerror === 'function') this.onerror(ev);
        for (const fn of (this._listeners.get('error') || [])) fn(ev);
      }
    });
  }
}

class MockFile extends Blob {
  constructor(parts, name, opts = {}) {
    super(parts, opts);
    this.name = String(name || 'file.conf');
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
// Wave-1 Contract Constants, Fixture & Sandbox Factories
// ═══════════════════════════════════════════════════════════════════════════

const ALL_LIST_KEYS = ['yandex', 'ru-services', 'vk', 'whitelist'];
const ALL_LIST_COMBOS = [];
for (let mask = 1; mask < (1 << ALL_LIST_KEYS.length); mask++) {
  ALL_LIST_COMBOS.push(ALL_LIST_KEYS.filter((_, i) => (mask >> i) & 1).join('_'));
}
const HAPP_DNS_SUFFIXES = ['', '-gg', '-nodns'];

const TEST_DNS_PROVIDERS = {
  cf: { label: 'Cloudflare', v4: ['1.1.1.1', '1.0.0.1'], doh: 'https://cloudflare-dns.com/dns-query' },
  gg: { label: 'Google', v4: ['8.8.8.8', '8.8.4.4'], doh: 'https://dns.google/dns-query' },
};

const PLAT_KEYS = ['ios', 'android', 'windows', 'macos', 'linux', 'router', 'server'];
const PLAT_LABELS = {
  ios: 'iPhone и iPad',
  android: 'Android',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  router: 'Роутеры',
  server: 'Сервер',
};
const ROUTER_BRAND_KEYS = ['all', 'keenetic', 'openwrt', 'other'];
const ROUTER_BRAND_LABELS = {
  all: 'Все',
  keenetic: 'Keenetic / Netcraze',
  openwrt: 'OpenWrt',
  other: 'Другой (WireGuard)',
};
const DEFAULT_PLAT = {
  happ: 'ios',
  incy: 'ios',
  shadowrocket: 'ios',
  hiddify: 'android',
  karing: 'android',
  xray: 'windows',
  mihomo: 'windows',
  amnezia: 'windows',
  wg: 'windows',
  xkeen: 'router',
  'xkeen-mihomo': 'router',
  'openwrt-xray': 'router',
  v2raya: 'router',
  podkop: 'router',
  '3xui': 'server',
  'xray-s': 'server',
  goinst: 'server',
};
const PLAT_SHORT = { ios: 'p', android: 'a', windows: 'w', macos: 'm', linux: 'l', router: 't' };
const CATALOG_APPS = {
  ios: ['happ', 'incy', 'shadowrocket', 'karing', 'hiddify', 'wg', 'amnezia'],
  android: ['happ', 'incy', 'xray', 'mihomo', 'hiddify', 'karing', 'wg', 'amnezia'],
  windows: ['xray', 'mihomo', 'happ', 'hiddify', 'karing', 'incy', 'wg', 'amnezia'],
  macos: ['happ', 'mihomo', 'xray', 'karing', 'hiddify', 'shadowrocket', 'wg', 'amnezia'],
  linux: ['mihomo', 'xray', 'v2raya', 'hiddify', 'wg', 'amnezia'],
  router: [
    { app: 'xkeen', flavor: null, brand: 'keenetic' },
    { app: 'xkeen-mihomo', flavor: 'xkeen', brand: 'keenetic' },
    { app: 'xkeen-mihomo', flavor: 'openwrt', brand: 'openwrt' },
    { app: 'openwrt-xray', flavor: null, brand: 'openwrt' },
    { app: 'v2raya', flavor: null, brand: 'openwrt' },
    { app: 'podkop', flavor: null, brand: 'openwrt' },
    { app: 'wg', flavor: null, brand: 'other' },
  ],
  server: ['3xui', 'xray-s', 'goinst'],
};

const APP_ICONS_13 = [
  'happ.png',
  'incy.png',
  'hiddify.png',
  'karing.png',
  'shadowrocket.png',
  'v2rayn.png',
  'v2rayng.png',
  'amneziavpn.png',
  'wireguard.png',
  'xkeen.png',
  'openwrt.png',
  'v2raya.png',
  'singbox.png',
];

function stripJsComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function loadAegisCfg() {
  assert.ok(fileExists('configurator.js'), 'configurator.js must exist at repository root');
  const src = readText('configurator.js');
  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    console,
    fetch: () => { throw new assert.AssertionError({ message: 'configurator.js must NEVER call fetch()' }); },
    XMLHttpRequest: function ForbiddenXHR() { throw new assert.AssertionError({ message: 'configurator.js must NEVER use XMLHttpRequest' }); },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(src, ctx, { filename: 'configurator.js' });
  return {
    cfg: mod.exports,
    windowCfg: sandbox.window.AegisCfg,
    globalCfg: sandbox.globalThis.AegisCfg,
  };
}

function extractFileMap(res) {
  const map = new Map();
  if (!res) return map;
  const list = Array.isArray(res) ? res : (Array.isArray(res.files) ? res.files : null);
  if (list) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const name = item.name || item.filename;
      if (name) map.set(name, item.content ?? '');
    }
    return map;
  }
  const obj = (res.files && typeof res.files === 'object') ? res.files : res;
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'warnings' || k === 'errors' || k === 'ok' || k === 'suggestCore') continue;
    if (typeof v === 'string') map.set(k, v);
    else if (v && typeof v === 'object' && typeof v.content === 'string') map.set(k, v.content);
  }
  return map;
}

function extractTextResult(res) {
  if (typeof res === 'string') return res;
  if (!res || typeof res !== 'object') return '';
  if (typeof res.content === 'string') return res.content;
  if (typeof res.yaml === 'string') return res.yaml;
  if (typeof res.json === 'string') return res.json;
  if (res.config && typeof res.config === 'object') return JSON.stringify(res.config, null, 2);
  return '';
}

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
  'mihomo/geoblock-domain.txt': '+.youtube.com\n+.youtu.be\n+.chatgpt.com\n+.openai.com\n+.claude.ai\n+.discord.com\n+.instagram.com\n',
  'mihomo/geoblock-ip.txt': '91.108.56.0/22\n149.154.160.0/20\n2001:67c:4e8::/48\n',
  'mihomo/refilter-domain.txt': '+.youtube.com\n+.discord.com\n+.blocked-refilter.example\n',
  'mihomo/refilter-ip.txt': '198.51.100.0/24\n',
  'mihomo/bypass-domain.txt': '+.youtube.com\n+.youtu.be\n+.chatgpt.com\n+.openai.com\n+.claude.ai\n+.discord.com\n+.instagram.com\n+.blocked-refilter.example\n',
  'mihomo/bypass-ip.txt': '91.108.56.0/22\n149.154.160.0/20\n198.51.100.0/24\n2001:67c:4e8::/48\n',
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
  assert.ok(fileExists('configurator.js'), 'configurator.js must exist before booting sandbox');
  const configuratorSrc = readText('configurator.js');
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
    userAgent: opts.userAgent || 'Mozilla/5.0',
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
    const isSameOriginSetup = urlStr === './scripts/aegis-xkeen-setup.sh';
    assert.ok(
      urlStr.startsWith(RAW_PREFIX) || isSameOriginSetup,
      `Non-allowlisted fetch origin detected at runtime: ${urlStr}`,
    );
    if (isSameOriginSetup) {
      const rel = 'scripts/aegis-xkeen-setup.sh';
      fetchCalls.push({ url: urlStr, rel, init });
      if (init && init.signal && init.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (customFetch) {
        const res = await customFetch(rel, urlStr, init, makeResponse);
        if (res !== undefined) return res;
      }
      return makeResponse(200, readText('scripts', 'aegis-xkeen-setup.sh'));
    }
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
      const isProxy = baseName.endsWith('-proxy');
      const isBlock = baseName.endsWith('-block');
      const comboName = baseName.replace(/-(?:direct|block|proxy)$/, '');
      const cats = comboName.split('_').filter(Boolean);
      const body = {
        Name: 'Aegis: ' + name,
        GlobalProxy: isProxy ? 'false' : 'true',
        Geoipurl: RAW_PREFIX + 'xray/aegis-ip.dat',
        Geositeurl: RAW_PREFIX + 'xray/aegis-site.dat',
        LastUpdated: String(Math.floor(Date.now() / 1000)),
        DnsHosts: {},
        DirectSites: (isBlock || isProxy) ? [] : cats.map((c) => 'geosite:' + c),
        DirectIp: ((isBlock || isProxy) ? [] : cats.map((c) => 'geoip:' + c)).concat(['geoip:private']),
        ProxySites: isProxy ? cats.map((c) => 'geosite:' + c) : [],
        ProxyIp: isProxy ? cats.map((c) => 'geoip:' + c) : [],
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
      if (rel.endsWith('-proxy-ips.txt')) {
        return makeResponse(200, 'AllowedIPs = 91.108.56.0/22, 149.154.160.0/20, 2001:67c:4e8::/48');
      }
      return makeResponse(200, 'AllowedIPs = 1.0.0.0/8, 2.0.0.0/7, 4.0.0.0/6');
    }
    if ((rel.startsWith('v2raya/') || rel.startsWith('presets/v2raya/')) && rel.endsWith('.txt')) {
      const isProxy = /proxy/.test(rel);
      const isBlock = /block/.test(rel);
      if (isProxy) {
        const lines = [
          `# Aegis RoutingA (${rel})`,
          'default: direct',
          'ip("10.0.0.0/8", "192.168.0.0/16") -> direct',
          'ip("fc00::/7", "fe80::/10", "::1/128") -> direct',
          'ip("77.88.8.8/32", "77.88.8.1/32") -> direct',
          'ip("1.1.1.1/32", "1.0.0.1/32") -> proxy',
          'domain(domain: youtube.com, domain: chatgpt.com) -> proxy',
          'ip("91.108.56.0/22", "2001:67c:4e8::/48") -> proxy',
          '',
        ];
        return makeResponse(200, lines.join('\n'));
      }
      const act = isBlock ? 'block' : 'direct';
      const lines = [
        `# Aegis RoutingA (${rel})`,
        'default: proxy',
        'ip("10.0.0.0/8", "192.168.0.0/16") -> direct',
        'ip("fc00::/7", "fe80::/10", "::1/128") -> direct',
        ...(isBlock ? [] : ['ip("77.88.8.8/32", "77.88.8.1/32") -> direct']),
        `domain(domain: yandex.ru, domain: ya.ru) -> ${act}`,
        `ip("77.88.0.0/18", "2a02:6b8::/32") -> ${act}`,
        '',
      ];
      return makeResponse(200, lines.join('\n'));
    }
    if (rel.startsWith('presets/') || rel.startsWith('xray/') || rel.startsWith('amnezia/') || rel.startsWith('shadowrocket/')) {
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
    File: MockFile,
    FileReader: MockFileReader,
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
  vm.runInContext(configuratorSrc, ctx, { filename: 'configurator.js' });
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

// ── DOM Interaction Helpers for Wave-1 Kaskad K-3 Catalog & Configurator ──

function setLists(env, wanted) {
  const wantSet = new Set(wanted);
  const btns = env.$('lists').querySelectorAll('[data-k]');
  // First click any desired list that is unchecked (handles group switching cleanly).
  for (const btn of btns) {
    if (wantSet.has(btn.dataset.k) && btn.getAttribute('aria-checked') !== 'true') btn.click();
  }
  // Then uncheck any checked list that is not desired.
  for (const btn of btns) {
    if (!wantSet.has(btn.dataset.k) && btn.getAttribute('aria-checked') === 'true') btn.click();
  }
}

function findPlatBtn(env, platKey) {
  const bar = env.$('plat-bar');
  assert.ok(bar, '#plat-bar must exist');
  const byData = bar.querySelector(`[data-plat="${platKey}"]`) || bar.querySelector(`[data-k="${platKey}"]`);
  if (byData) return byData;
  const label = PLAT_LABELS[platKey];
  return bar.querySelectorAll('[role="radio"]').find((b) => b.textContent.trim() === label) || null;
}

function selectPlat(env, platKey) {
  const btn = findPlatBtn(env, platKey);
  assert.ok(btn, `Platform button not found: ${platKey}`);
  if (btn.getAttribute('aria-checked') !== 'true') btn.click();
}

function getSelectedPlat(env) {
  for (const pk of PLAT_KEYS) {
    const b = findPlatBtn(env, pk);
    if (b && b.getAttribute('aria-checked') === 'true') return pk;
  }
  return null;
}

function assertSelectedPlat(env, platKey, msg) {
  const btn = findPlatBtn(env, platKey);
  assert.ok(btn, `Platform button not found: ${platKey}`);
  assert.equal(btn.getAttribute('aria-checked'), 'true', msg || `Expected platform ${platKey} to be aria-checked="true"`);
}

function findRouterBrandBtn(env, brandKey) {
  const bar = env.$('router-bar');
  assert.ok(bar, '#router-bar must exist');
  const byData = bar.querySelector(`[data-brand="${brandKey}"]`)
    || bar.querySelector(`[data-router="${brandKey}"]`)
    || bar.querySelector(`[data-k="${brandKey}"]`);
  if (byData) return byData;
  const label = ROUTER_BRAND_LABELS[brandKey];
  return bar.querySelectorAll('[role="radio"]').find((b) => b.textContent.trim() === label) || null;
}

function selectRouterBrand(env, brandKey) {
  const btn = findRouterBrandBtn(env, brandKey);
  assert.ok(btn, `Router brand button not found: ${brandKey}`);
  if (btn.getAttribute('aria-checked') !== 'true') btn.click();
}

function getVisibleAppRows(env) {
  const list = env.$('app-list');
  assert.ok(list, '#app-list must exist');
  return list.querySelectorAll('.ae-cat__row').filter((row) => !row.hidden && !row.closest('[hidden]'));
}

function matchRowApp(row, appKey, flavor = null) {
  const btn = row.querySelector('[role="radio"]') || row.querySelector('.ae-cat__main');
  const keyAttr = (btn && (btn.dataset.app || btn.dataset.k)) || row.dataset.app || row.dataset.k;
  const flavorAttr = (btn && btn.dataset.flavor) || row.dataset.flavor || null;
  if (keyAttr) {
    if (keyAttr !== appKey) return false;
    if (flavor) {
      if (flavorAttr) return flavorAttr === flavor;
      const txt = row.textContent;
      return flavor === 'openwrt' ? /OpenWrt/i.test(txt) : (/Keenetic|XKeen/i.test(txt) && !/OpenWrt/i.test(txt));
    }
    return true;
  }
  const txt = row.textContent;
  if (appKey === 'mihomo' && /XKeen|OpenWrt/i.test(txt)) return false;
  if (appKey === 'xray' && /XKeen|на сервере/i.test(txt)) return false;
  const patterns = {
    xray: /\b(?:v2rayN|v2rayNG|Xray-core|V2RayU)\b/i,
    mihomo: /\b(?:FlClash|Clash Verge|Clash Meta|mihomo)\b/i,
    happ: /\bHapp\b/i,
    incy: /\bINCY\b/i,
    hiddify: /\bHiddify\b/i,
    karing: /\bKaring\b/i,
    shadowrocket: /\bShadowrocket\b/i,
    amnezia: /\bAmneziaVPN\b/i,
    wg: /\bWireGuard\b/i,
    xkeen: /XKeen\s*\(Xray\)/i,
    'xkeen-mihomo': flavor === 'openwrt' ? /OpenWrt/i : /XKeen\s*\(mihomo\)/i,
    'openwrt-xray': /OpenWrt\s*·\s*Xray/i,
    v2raya: /\bv2rayA\b/i,
    podkop: /\bPodkop\b/i,
    '3xui': /\b3X-UI\b/i,
    'xray-s': /Xray на сервере/i,
    goinst: /goInstaller/i,
  };
  const re = patterns[appKey];
  return re ? re.test(txt) : false;
}

function findAppRow(env, appKey, flavor = null) {
  return getVisibleAppRows(env).find((row) => matchRowApp(row, appKey, flavor)) || null;
}

function findAppBtn(env, appKey, flavor = null) {
  const row = findAppRow(env, appKey, flavor);
  if (!row) return null;
  return row.querySelector('[role="radio"]') || row.querySelector('.ae-cat__main');
}

function selectApp(env, appKey, opts = {}) {
  const flavor = opts.flavor || (appKey === 'xkeen-mihomo' ? 'xkeen' : null);
  if (opts.plat) {
    selectPlat(env, opts.plat);
  }
  if (getSelectedPlat(env) === 'router' && !findAppBtn(env, appKey, flavor)) {
    const allBtn = findRouterBrandBtn(env, 'all');
    if (allBtn && allBtn.getAttribute('aria-checked') !== 'true') allBtn.click();
  }
  let btn = findAppBtn(env, appKey, flavor);
  if (!btn && !opts.plat) {
    const targetPlat = DEFAULT_PLAT[appKey];
    assert.ok(targetPlat, `Unknown app key (no DEFAULT_PLAT): ${appKey}`);
    selectPlat(env, targetPlat);
    if (targetPlat === 'router') {
      const allBtn = findRouterBrandBtn(env, 'all');
      if (allBtn && allBtn.getAttribute('aria-checked') !== 'true') allBtn.click();
    }
    btn = findAppBtn(env, appKey, flavor);
  }
  assert.ok(btn, `App radio button not found in #app-list: ${appKey}${flavor ? ':' + flavor : ''}`);
  btn.click();
}

function assertSelectedApp(env, appKey, flavor = null, msg) {
  const effectiveFlavor = flavor || (appKey === 'xkeen-mihomo' ? 'xkeen' : null);
  const row = findAppRow(env, appKey, effectiveFlavor);
  assert.ok(row, msg || `Expected visible row for app=${appKey}${effectiveFlavor ? ':' + effectiveFlavor : ''} in #app-list`);
  const btn = row.querySelector('[role="radio"]') || row.querySelector('.ae-cat__main');
  assert.ok(btn, `Expected [role="radio"] button inside row for ${appKey}`);
  assert.equal(btn.getAttribute('aria-checked'), 'true', msg || `Expected app=${appKey}${effectiveFlavor ? ':' + effectiveFlavor : ''} aria-checked="true"`);
  assert.ok(row.classList.contains('is-on'), msg || `Expected active row for ${appKey} to have .is-on class`);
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

function selectXrayMode(env, mode) {
  const btn = env.$('extra').querySelector(`[aria-labelledby="seg-xray"] [data-v="${mode}"]`)
    || env.$('extra').querySelector(`[data-v="${mode}"]`);
  assert.ok(btn, `Xray mode button not found: ${mode}`);
  if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
}

function selectWgMode(env, mode) {
  const btn = env.$('extra').querySelector(`[aria-labelledby="seg-wg"] [data-v="${mode}"]`)
    || env.$('extra').querySelector(`[data-v="${mode}"]`);
  assert.ok(btn, `WG mode button not found: ${mode}`);
  if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
}

function selectXkeenCfgMode(env, mode) {
  const btn = env.$('out').querySelector(`.ae-cfg__mode [data-cfg-v="${mode}"]`);
  assert.ok(btn, `XKeen mode button not found: [data-cfg-v="${mode}"]`);
  if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
}

function selectXkeenInbound(env, mode) {
  let btn = env.$('out').querySelector(`[data-inb="${mode}"]`);
  if (!btn && env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="full"]')) {
    selectXkeenCfgMode(env, 'full');
    btn = env.$('out').querySelector(`[data-inb="${mode}"]`);
  }
  assert.ok(btn, `XKeen inbound button not found: [data-inb="${mode}"]`);
  if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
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

function findClickableByText(container, pattern) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return container.querySelectorAll('button, a').find((b) => re.test(b.textContent));
}

function findDownloadControl(outEl, filename) {
  const esc = filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const dlBoxes = outEl.querySelectorAll('.ae-cfg__dl, .ae-cfg__dl-main, .ae-cfg__dl-grid, .ae-cfg__dl-dat');
  for (const dlBox of dlBoxes) {
    const inDl = dlBox.querySelectorAll('button:not([role="tab"]), a').find((b) => new RegExp(esc, 'i').test(b.textContent));
    if (inDl) return inDl;
  }
  const nonTabs = outEl.querySelectorAll('button:not([role="tab"]), a');
  return nonTabs.find((b) => new RegExp(`Скачать[^\\n]*${esc}`, 'i').test(b.textContent))
    || nonTabs.find((b) => new RegExp(esc, 'i').test(b.textContent));
}

async function getLastDownloadedText(env) {
  const dlEntry = env.downloadClicks.at(-1);
  assert.ok(dlEntry, 'Expected a recorded download click');
  const blobEntry = env.createdObjectUrls.find((x) => x.url === dlEntry.href);
  assert.ok(blobEntry && blobEntry.blob, `Expected Blob for download ${dlEntry.download} (${dlEntry.href})`);
  return { filename: dlEntry.download, text: await blobEntry.blob.text(), blob: blobEntry.blob };
}

function assertNoSecretLeak(env, secrets, contextLabel) {
  const hash = env.window.location.hash || '';
  const search = env.window.location.search || '';
  const shareUrlEl = env.$('share-url');
  const shareUrlText = shareUrlEl ? shareUrlEl.textContent : '';
  const permEl = env.$('out') ? env.$('out').querySelector('.ae-perm') : null;
  const permText = permEl ? permEl.textContent : '';
  const hubEl = env.$('presets-hub');
  const hubText = hubEl ? hubEl.textContent : '';
  const historyUrls = env.historyCalls.map((c) => String(c.url || '')).join('\n');
  const fetchUrls = env.fetchCalls.map((c) => c.url).join('\n');
  const localDump = [];
  for (let i = 0; i < env.window.localStorage.length; i++) {
    const k = env.window.localStorage.key(i);
    localDump.push(k + '=' + env.window.localStorage.getItem(k));
  }
  const sessionDump = [];
  for (let i = 0; i < env.window.sessionStorage.length; i++) {
    const k = env.window.sessionStorage.key(i);
    sessionDump.push(k + '=' + env.window.sessionStorage.getItem(k));
  }
  const surfaces = [
    ['location.hash', hash],
    ['location.search', search],
    ['#share-url', shareUrlText],
    ['.ae-perm', permText],
    ['#presets-hub', hubText],
    ['history.replaceState', historyUrls],
    ['fetch URLs', fetchUrls],
    ['localStorage', localDump.join('\n')],
    ['sessionStorage', sessionDump.join('\n')],
  ];
  for (const secret of secrets) {
    for (const [surfaceName, content] of surfaces) {
      assert.ok(
        !content.includes(secret),
        `[${contextLabel}] Secret "${secret}" leaked into ${surfaceName}: ${content}`,
      );
    }
  }
}

async function runLookupQuery(env, query) {
  const input = env.$('lookup-in');
  assert.ok(input, '#lookup-in input must exist');
  input.value = query;
  input.dispatchEvent(new MockEvent('input', { bubbles: true }));
  input.dispatchEvent(new MockEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await flush(12);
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
    assert.equal(directives.length, required.length, `CSP must keep exact directives unchanged, got: ${content}`);
    assert.ok(!/unsafe-inline|unsafe-eval/i.test(content), 'CSP must not allow unsafe-inline or unsafe-eval');
  });

  test('index.html has zero inline styles/scripts/handlers, loads configurator.js before app.js, and has Step 2 catalog IDs', () => {
    for (const m of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
      const attrs = m[2];
      assert.ok(!/\sstyle\s*=/i.test(attrs), `Inline style= attribute forbidden in index.html: ${m[0]}`);
      assert.ok(!/\son[a-z]+\s*=/i.test(attrs), `Inline on*= event handler forbidden in index.html: ${m[0]}`);
    }

    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length >= 3, 'Expected qrcode.js, configurator.js, and app.js <script> tags');
    const scriptSrcs = [];
    for (const [, attrs, body] of scripts) {
      assert.equal(body.trim(), '', 'Inline <script> body is forbidden in index.html');
      const src = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      assert.ok(src, '<script> tag must have src attribute');
      const srcVal = src[1] ?? src[2];
      assert.ok(!/^(?:https?:)?\/\//i.test(srcVal), `External script src forbidden: ${srcVal}`);
      scriptSrcs.push(srcVal);
    }
    const cfgIdx = scriptSrcs.findIndex((s) => s.split('?')[0] === 'configurator.js');
    const appIdx = scriptSrcs.findIndex((s) => s.split('?')[0] === 'app.js');
    assert.ok(cfgIdx >= 0, 'index.html must load <script src="configurator.js"></script>');
    assert.ok(appIdx >= 0, 'index.html must load <script src="app.js"></script>');
    assert.ok(cfgIdx < appIdx, '<script src="configurator.js"> must be loaded BEFORE <script src="app.js">');
    assert.match(scriptSrcs[cfgIdx], /\?v=[A-Za-z0-9._-]+$/, 'configurator.js tag must carry ?v= cache-buster');
    assert.match(scriptSrcs[appIdx], /\?v=[A-Za-z0-9._-]+$/, 'app.js tag must carry ?v= cache-buster');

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
      'plat-bar', 'router-bar', 'router-bar-wrap', 'app-list',
      'res-acts', 'sr-live', 'flow', 'lookup', 'explorer', 'presets-hub-slot',
      'presets', 'preset-in', 'share-back', 'share-sheet', 'share-qr',
      'share-url', 'share-code', 'share-btns', 'share-close',
    ]) {
      assert.ok(
        new RegExp(`\\bid\\s*=\\s*["']${reqId}["']`).test(html),
        `index.html missing required element #${reqId}`,
      );
    }

    const doc = parseHtmlToDocument(rawHtml);
    assert.equal(doc.getElementById('mode-bar'), null, '#mode-bar must NOT exist in index.html (lists-first wizard)');
    const s1El = doc.getElementById('s1');
    const listsEl = doc.getElementById('lists');
    assert.ok(s1El && listsEl && listsEl.classList.contains('ae-list-groups'), '#lists must use .ae-list-groups inside #s1');
    const s3El = doc.getElementById('s3');
    const actionEl = doc.getElementById('action');
    assert.ok(s3El && s3El.textContent.includes('куда направить отмеченное'), '#s3 must label direction ("куда направить отмеченное")');
    assert.ok(actionEl && actionEl.classList.contains('ae-grid--3'), '#action must use .ae-grid--3 for 3 direction tiles');
    const s2El = doc.getElementById('s2');
    assert.ok(s2El && s2El.contains(doc.getElementById('plat-bar')), '#plat-bar must exist inside #s2');
    assert.ok(s2El && s2El.contains(doc.getElementById('router-bar-wrap')), '#router-bar-wrap must exist inside #s2');
    assert.ok(s2El && s2El.contains(doc.getElementById('router-bar')), '#router-bar must exist inside #s2');
    assert.ok(s2El && s2El.contains(doc.getElementById('app-list')), '#app-list must exist inside #s2');

    const resEl = doc.getElementById('res');
    const outEl = doc.getElementById('out');
    const flowEl = doc.getElementById('flow');
    const lookupEl = doc.getElementById('lookup');
    const statsCardEl = doc.getElementById('stats-card');
    const explorerEl = doc.getElementById('explorer');
    const hubSlotEl = doc.getElementById('presets-hub-slot');
    assert.ok(resEl && flowEl && resEl.contains(flowEl), '#flow must exist inside #res');
    assert.ok(resEl && lookupEl && resEl.contains(lookupEl), '#lookup must exist inside #res');
    assert.ok(statsCardEl && !statsCardEl.contains(lookupEl), '#lookup must not remain inside #stats-card');
    assert.ok(statsCardEl && explorerEl && statsCardEl.contains(explorerEl), '#explorer must exist inside #stats-card');
    assert.ok(statsCardEl && hubSlotEl && statsCardEl.contains(hubSlotEl), '#presets-hub-slot must exist inside #stats-card');
    const statsKids = statsCardEl.children;
    assert.ok(statsKids.indexOf(hubSlotEl) > statsKids.indexOf(explorerEl), '#presets-hub-slot must appear after #explorer inside #stats-card');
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

  test('app.js and configurator.js have zero forbidden DOM/eval/style patterns, zero disallowed origins, and zero network calls in configurator.js', () => {
    assert.ok(fileExists('configurator.js'), 'configurator.js must exist at repository root');
    const configuratorJs = readText('configurator.js');

    const forbidden = [
      [/\binnerHTML\b/, 'innerHTML'],
      [/\bouterHTML\b/, 'outerHTML'],
      [/\binsertAdjacentHTML\b/, 'insertAdjacentHTML'],
      [/\bdocument\.write\b/, 'document.write'],
      [/\beval\s*\(/, 'eval('],
      [/\bnew\s+Function\b/, 'new Function'],
      [/\.style\./, '.style.'],
    ];
    for (const [fileLabel, src] of [['app.js', appJs], ['configurator.js', configuratorJs]]) {
      for (const [re, name] of forbidden) {
        assert.ok(!re.test(src), `${fileLabel} must not contain ${name}`);
      }
    }

    // Zero network calls allowed in configurator.js (strictly offline pure parser/generator).
    const cfgCode = stripJsComments(configuratorJs);
    const forbiddenNet = [
      [/\bfetch\s*\(/, 'fetch('],
      [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
      [/\bWebSocket\b/, 'WebSocket'],
      [/\bEventSource\b/, 'EventSource'],
      [/\bsendBeacon\s*\(/, 'sendBeacon('],
      [/\bimportScripts\s*\(/, 'importScripts('],
    ];
    for (const [re, name] of forbiddenNet) {
      assert.ok(!re.test(cfgCode), `configurator.js must have zero network calls (found ${name})`);
    }

    // Disallow any http://<host> URL in app.js (except W3C SVG namespace URI and bare scheme).
    const badHttpUrls = [...appJs.matchAll(/http:\/\/[^\s'"`)\\]+/gi)]
      .map((m) => m[0])
      .filter((u) => u !== 'http://www.w3.org/2000/svg');
    assert.deepEqual(badHttpUrls, [], `app.js must not contain http:// URLs: ${badHttpUrls.join(', ')}`);

    // Verify PUB/RAW constants and every fetch() call in app.js stay strictly within allowlisted origin,
    // exact same-origin ./scripts/aegis-xkeen-setup.sh, or localhost-only _local_aegis/.
    assert.ok(
      appJs.includes(`'${RAW_PREFIX}'`) || appJs.includes(`"${RAW_PREFIX}"`),
      'app.js must define allowlisted raw.githubusercontent.com base URL',
    );
    const setupRelMatches = [...appJs.matchAll(/\bXKEEN_SETUP_REL\s*=\s*(['"`])([^'"`]+)\1/g)];
    assert.equal(setupRelMatches.length, 1, 'app.js must define XKEEN_SETUP_REL exactly once');
    assert.equal(
      setupRelMatches[0][2],
      './scripts/aegis-xkeen-setup.sh',
      'XKEEN_SETUP_REL must strictly equal ./scripts/aegis-xkeen-setup.sh',
    );
    for (const m of appJs.matchAll(/\bfetch(?:WithTimeout)?\s*\(\s*(['"`])([^'"`]+)\1/g)) {
      const target = m[2];
      const isAllowedRaw = target.startsWith(RAW_PREFIX);
      const isLocalSelf = !/^(?:https?:)?\/\//i.test(target) && target.startsWith('_local_aegis/');
      const isSameOriginSetup = target === './scripts/aegis-xkeen-setup.sh';
      assert.ok(
        isAllowedRaw || isLocalSelf || isSameOriginSetup,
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

  test('aegis.css has zero external url(http...) and includes required Wave-1 catalog & configurator CSS rules', () => {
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
      '.ae-plats',
      '.ae-plat-chip',
      '.ae-cat',
      '.ae-cat__row',
      '.ae-cat__rec',
      '.ae-cfg',
      '.ae-cfg__in',
      '.ae-cfg__subopt',
      '.ae-list-groups',
      '.ae-list-grp',
      '.ae-list-grp__head',
      '.ae-list-grp__logic',
      '.ae-grid--3',
      '.ae-perm',
      '.ae-hub',
    ]) {
      assert.ok(aegisCss.includes(token), `aegis.css missing required rule/token: ${token}`);
    }
    assert.ok(!/\.ae-mode\b/.test(aegisCss), 'aegis.css must remove obsolete .ae-mode rules');
    assert.ok(!/color\s*:\s*var\(--accent-soft/.test(aegisCss), 'aegis.css must never use translucent --accent-soft as text color');
    assert.match(aegisCss, /\.ae-list-grp\.is-active\s+\.ae-list-grp__logic\s*\{[^}]*color\s*:\s*var\(--accent-text\)/, '.ae-list-grp.is-active .ae-list-grp__logic must use --accent-text for readable contrast');
  });

  test('Wave-2 (#11): aegis.css masks .ae-cfg__in.is-masked without filter: blur and scopes with :not(:placeholder-shown)', () => {
    const cssNoComments = aegisCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const maskedRules = [...cssNoComments.matchAll(/([^{}]*\.ae-cfg__in\.is-masked[^{}]*)\{([^}]*)\}/g)];
    assert.ok(maskedRules.length >= 1, 'aegis.css must define at least one .ae-cfg__in.is-masked rule');
    for (const [fullRule, selector, body] of maskedRules) {
      assert.ok(
        !/filter\s*:\s*blur\s*\(/i.test(body),
        `aegis.css must NOT apply filter: blur(...) to .ae-cfg__in.is-masked: ${fullRule.trim()}`,
      );
      assert.ok(
        selector.includes(':not(:placeholder-shown)'),
        `aegis.css .ae-cfg__in.is-masked selector must scope with :not(:placeholder-shown): ${selector.trim()}`,
      );
    }
  });

  test('Wave-3 (#85 #1, #3, #4): aegis.css gates — phone download grid min-content, nowrap result heading, and .ae-share-back z-index >= 60', () => {
    const cssNoComments = aegisCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const normalizeSel = (s) => s.replace(/'/g, '"').replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ').trim();
    const rules = [];
    const parseCssBlock = (src, inPrint = false) => {
      let i = 0;
      const n = src.length;
      while (i < n) {
        while (i < n && /\s/.test(src[i])) i++;
        if (i >= n) break;
        const headerStart = i;
        let quote = null;
        while (i < n) {
          const ch = src[i];
          if (quote) {
            if (ch === quote && src[i - 1] !== '\\') quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '{' || ch === ';') {
            break;
          }
          i++;
        }
        if (i >= n) break;
        if (src[i] === ';') {
          i++;
          continue;
        }
        const header = src.slice(headerStart, i).trim();
        i++;
        const bodyStart = i;
        let depth = 1;
        quote = null;
        while (i < n && depth > 0) {
          const ch = src[i];
          if (quote) {
            if (ch === quote && src[i - 1] !== '\\') quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '{') {
            depth++;
          } else if (ch === '}') {
            depth--;
            if (depth === 0) break;
          }
          i++;
        }
        const body = src.slice(bodyStart, i).trim();
        if (src[i] === '}') i++;

        if (header.startsWith('@')) {
          const nextInPrint = inPrint || /^@media\b[^{]*\bprint\b/i.test(header);
          if (!/^@keyframes\b/i.test(header)) {
            parseCssBlock(body, nextInPrint);
          }
        } else if (!inPrint) {
          const selectors = header.split(',').map(normalizeSel).filter(Boolean);
          rules.push({ header, selectors, body });
        }
      }
    };
    parseCssBlock(cssNoComments, false);

    // #85 #1: [data-device="phone"] .ae-cfg__dl-grid > .ga-btn must include min-width: min-content and avoid percentage pill crushing
    const dlGridPhoneRules = rules.filter((r) => r.selectors.includes('[data-device="phone"] .ae-cfg__dl-grid > .ga-btn'));
    assert.ok(
      dlGridPhoneRules.length >= 1,
      'aegis.css must define [data-device="phone"] .ae-cfg__dl-grid > .ga-btn',
    );
    const dlGridDecls = dlGridPhoneRules.map((r) => r.body).join('; ');
    assert.match(
      dlGridDecls,
      /\bmin-width\s*:\s*min-content\b/i,
      `[data-device="phone"] .ae-cfg__dl-grid > .ga-btn must declare min-width: min-content, got: ${dlGridDecls}`,
    );
    assert.doesNotMatch(
      dlGridDecls,
      /\bflex\s*:[^;]*(?:calc\(\s*50%|46%)/i,
      `[data-device="phone"] .ae-cfg__dl-grid > .ga-btn must not crush pills with 50%/46% flex-basis: ${dlGridDecls}`,
    );

    const dlDatPhoneRules = rules.filter((r) => r.selectors.includes('[data-device="phone"] .ae-cfg__dl-dat > .ga-btn'));
    assert.ok(
      dlDatPhoneRules.length >= 1,
      'aegis.css must define [data-device="phone"] .ae-cfg__dl-dat > .ga-btn',
    );
    const dlDatDecls = dlDatPhoneRules.map((r) => r.body).join('; ');
    assert.doesNotMatch(
      dlDatDecls,
      /\bflex\s*:[^;]*(?:calc\(\s*50%|46%)/i,
      `[data-device="phone"] .ae-cfg__dl-dat > .ga-btn must not crush pills with 50%/46% flex-basis: ${dlDatDecls}`,
    );

    // #85 #3: .ae-res__t > .ae-h must enforce flex-wrap: nowrap so long headings stay beside #res-ic
    const resHeadingRules = rules.filter((r) => r.selectors.includes('.ae-res__t > .ae-h') || r.selectors.includes('.ae-res__t .ae-h'));
    assert.ok(
      resHeadingRules.length >= 1,
      'aegis.css must define .ae-res__t > .ae-h (or equivalent) rule',
    );
    const resHeadingDecls = resHeadingRules.map((r) => r.body).join('; ');
    assert.match(
      resHeadingDecls,
      /\bflex-wrap\s*:\s*nowrap\b/i,
      `.ae-res__t > .ae-h must declare flex-wrap: nowrap, got: ${resHeadingDecls}`,
    );

    // #85 #4: .ae-share-back must have z-index >= 60 and strictly above .ae-dog-tab
    const collectZIndex = (pred) => {
      const vals = [];
      for (const r of rules) {
        if (!r.selectors.some(pred)) continue;
        for (const m of r.body.matchAll(/\bz-index\s*:\s*(-?\d+)\b/gi)) {
          vals.push(Number(m[1]));
        }
      }
      return vals;
    };
    const shareBackZList = collectZIndex((s) => s === '.ae-share-back' || s.endsWith('.ae-share-back'));
    assert.ok(
      shareBackZList.length >= 1,
      'aegis.css must define numeric z-index on .ae-share-back',
    );
    const shareBackZ = shareBackZList.at(-1);
    assert.ok(
      Number.isFinite(shareBackZ) && shareBackZ >= 60,
      `.ae-share-back z-index must be >= 60, got: ${shareBackZ}`,
    );
    const dogTabZList = collectZIndex((s) => s === '.ae-dog-tab' || s.endsWith('.ae-dog-tab'));
    if (dogTabZList.length > 0) {
      const dogTabZ = dogTabZList.at(-1);
      assert.ok(
        shareBackZ > dogTabZ,
        `.ae-share-back z-index (${shareBackZ}) must be strictly greater than .ae-dog-tab z-index (${dogTabZ})`,
      );
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Asset, App Icons & go DS Icon Mask Integrity Gate
// ═══════════════════════════════════════════════════════════════════════════

describe('2. Asset, App Icons & go DS Icon Mask Integrity Gate', () => {
  const html = readText('index.html');
  const aegisCss = readText('aegis.css');
  const appJs = readText('app.js');
  const controlsCss = readText('ds', 'css', 'controls.css');
  const tokensCss = readText('ds', 'css', 'tokens.css');

  test('all 13 app icons in assets/apps/ exist on disk, are valid PNGs, and are < 12 KB', () => {
    const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(APP_ICONS_13.length, 13, 'Expected 13 app icons (including v2raya.png and singbox.png)');
    assert.ok(APP_ICONS_13.includes('v2raya.png') && APP_ICONS_13.includes('singbox.png'), 'Icon list must include v2raya.png and singbox.png');
    for (const name of APP_ICONS_13) {
      const iconPath = path.join(ROOT, 'assets', 'apps', name);
      assert.ok(fs.existsSync(iconPath), `Missing app icon: assets/apps/${name}`);
      const stat = fs.statSync(iconPath);
      assert.ok(stat.size > 0 && stat.size < 12 * 1024, `App icon assets/apps/${name} size must be < 12 KB (got ${stat.size} B)`);
      const buf = fs.readFileSync(iconPath);
      assert.ok(buf.subarray(0, 8).equals(PNG_SIG), `App icon assets/apps/${name} must be a valid PNG file`);
    }
    const referencedIcons = new Set([...appJs.matchAll(/assets\/apps\/([a-z0-9._-]+\.png)/gi)].map((m) => m[1]));
    for (const name of referencedIcons) {
      assert.ok(APP_ICONS_13.includes(name), `app.js references unlisted icon assets/apps/${name}`);
    }
  });

  test('Wave-2 (#1): xkeen.png, v2rayn.png, and v2rayng.png reject Wave-1 bad SHA-256 hashes, are valid PNGs, and are < 12 KB', () => {
    const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const REJECTED_WAVE1_ICON_HASHES = new Set([
      'edff7d6f4507c874513ab5c61fb0efc1e04fe2129e8632ed51b248be2b566ae2', // Wave-1 38e2663 assets/apps/xkeen.png (jameszeroX personal avatar)
      'fa1a671ab3647d684907cdefc35c323b091aff18e33a691b0c093671f8d025d7', // Wave-1 38e2663 assets/apps/v2rayn.png & v2rayng.png (2dust GitHub identicon)
    ]);

    for (const name of ['xkeen.png', 'v2rayn.png', 'v2rayng.png']) {
      const iconPath = path.join(ROOT, 'assets', 'apps', name);
      assert.ok(fs.existsSync(iconPath), `Missing icon: assets/apps/${name}`);
      const stat = fs.statSync(iconPath);
      assert.ok(stat.size > 0 && stat.size < 12 * 1024, `Icon assets/apps/${name} must be < 12 KB (got ${stat.size} B)`);
      const buf = fs.readFileSync(iconPath);
      assert.ok(buf.subarray(0, 8).equals(PNG_SIG), `Icon assets/apps/${name} must be a valid PNG file`);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      assert.ok(
        !REJECTED_WAVE1_ICON_HASHES.has(sha256),
        `Icon assets/apps/${name} still matches rejected Wave-1 bad file SHA-256 (${sha256})`,
      );
    }
  });

  test('all used go DS .gm--* icons (including key, file, eye, eye-off) resolve to clean, small SVG assets on disk', () => {
    const SIZE_MODIFIERS = new Set(['sm', 'lg', 'xl', 'xxl']);
    const iconMap = new Map();
    for (const m of controlsCss.matchAll(/\.gm--([a-z0-9-]+)\s*\{[^}]*(?:mask-image|mask)\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      iconMap.set(m[1], { relUrl: m[2], svgPath: path.resolve(ROOT, 'ds', 'css', m[2]) });
    }
    for (const m of aegisCss.matchAll(/\.gm--([a-z0-9-]+)\s*\{[^}]*(?:mask-image|mask)\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      iconMap.set(m[1], { relUrl: m[2], svgPath: path.resolve(ROOT, m[2]) });
    }

    const usedIcons = new Set([
      'check', 'copy', 'link', 'server', 'phone', 'search', 'xmark',
      'refresh', 'info', 'warn', 'clock', 'globe', 'download', 'external', 'chevron-down', 'ok', 'qr',
      'nodes', 'error', 'arrow-right', 'shield',
      'key', 'file', 'eye', 'eye-off',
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
      const entry = iconMap.get(name);
      assert.ok(entry, `Icon .gm--${name} is not defined in ds/css/controls.css or aegis.css`);
      assert.ok(fs.existsSync(entry.svgPath), `Missing SVG asset for .gm--${name}: ${entry.svgPath}`);
      const stat = fs.statSync(entry.svgPath);
      assert.ok(stat.size > 0 && stat.size < 1500, `SVG ${entry.relUrl} size must be < 1500 bytes (got ${stat.size})`);
      const svg = fs.readFileSync(entry.svgPath, 'utf8');
      assert.ok(!/c2pa/i.test(svg), `SVG ${entry.relUrl} contains forbidden c2pa metadata`);
      assert.ok(!/<metadata\b/i.test(svg), `SVG ${entry.relUrl} contains forbidden <metadata> block`);
    }

    // Verify every SVG file present in ds/assets/icons/ is clean and compact.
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
// 3. Comprehensive configurator.js (AegisCfg) Unit Test Suite
// ═══════════════════════════════════════════════════════════════════════════

describe('3. configurator.js (AegisCfg) Unit Test Suite', () => {
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

  const SAMPLE_VLESS_REALITY_TCP =
    'vless://11111111-2222-3333-4444-555555555555@vpn.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=PublicKeyReality1234567890&sid=a1b2c3d4&spx=%2Fhello&fp=chrome&sni=gateway.icloud.com#My%20Reality';
  const SAMPLE_VLESS_XHTTP =
    'vless://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee@xhttp.example.com:443?type=xhttp&mode=auto&path=%2Fx&host=cdn.example.com&security=reality&pbk=XhttpPubKey987654321&sid=cafe&fp=chrome&sni=example.com&flow=xtls-rprx-vision#XHTTP-Node';
  const SAMPLE_TROJAN =
    'trojan://SuperSecretTrojan99@trojan.example.com:443?security=tls&sni=trojan.example.com&alpn=h2,http%2F1.1&fp=chrome#TrojanTLS';
  const SAMPLE_HY2 =
    'hy2://Hy2SecretPass99@hy2.example.com:8443?sni=hy2.example.com&obfs=salamander&obfs-password=ObfsSecret77&insecure=1#HY2-Node';
  const SAMPLE_TUIC =
    'tuic://77777777-8888-9999-aaaa-bbbbbbbbbbbb:TuicPass42@tuic.example.com:443?congestion_control=bbr&udp_relay_mode=native&sni=tuic.example.com&alpn=h3#TUIC-Node';
  const SAMPLE_SUB_URL =
    'https://sub.example.com/api/v1/client/subscribe?token=SubSecretToken999';

  test('exports AegisCfg identically on window, globalThis, and module.exports with full API surface', () => {
    const { cfg, windowCfg, globalCfg } = loadAegisCfg();
    assert.ok(cfg && typeof cfg === 'object', 'module.exports must expose AegisCfg object');
    assert.strictEqual(windowCfg, cfg, 'window.AegisCfg must reference the same object as module.exports');
    assert.strictEqual(globalCfg, cfg, 'globalThis.AegisCfg must reference the same object as module.exports');
    for (const fnName of [
      'extractInputs',
      'parseProxyUri',
      'maskSecretSummary',
      'toXrayOutbound',
      'toMihomoProxy',
      'toSingBoxOutbound',
      'toYaml',
      'buildXkeenInbounds',
      'buildXkeenConfigJson',
      'buildXkeenFiles',
      'buildOpenWrtUpdaterScript',
      'buildOpenWrtXrayFiles',
      'buildV2rayARules',
      'buildXrayClientConfig',
      'buildMihomoConfig',
      'buildSingBoxConfig',
      'mergeWireGuardConf',
      'buildWireGuardSkeleton',
      'buildServerRoutingFile',
    ]) {
      assert.equal(typeof cfg[fnName], 'function', `AegisCfg.${fnName} must be a function`);
    }
  });

  test('VLESS Reality TCP (xtls-rprx-vision, pbk, sid, spx, fp, sni) -> valid Xray outbound & Mihomo proxy', () => {
    const { cfg } = loadAegisCfg();
    const parsed = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP);
    assert.equal(parsed.ok, true, `parseProxyUri failed: ${parsed.error}`);
    const n = parsed.node;
    assert.equal(n.proto, 'vless');
    assert.equal(n.uuid, '11111111-2222-3333-4444-555555555555');
    assert.equal(n.host, 'vpn.example.com');
    assert.equal(n.port, 443);
    assert.equal(n.ipv6, false);
    assert.equal(n.security, 'reality');
    assert.equal(n.flow, 'xtls-rprx-vision');
    assert.equal(n.sni, 'gateway.icloud.com');
    assert.equal(n.fp, 'chrome');
    assert.equal(n.reality.pbk, 'PublicKeyReality1234567890');
    assert.equal(n.reality.sid, 'a1b2c3d4');
    assert.equal(n.reality.spx, '/hello');
    assert.equal(n.remark, 'My Reality');

    const xr = cfg.toXrayOutbound(n, 'proxy');
    assert.equal(xr.ok, true, `toXrayOutbound failed: ${xr.error}`);
    const ob = xr.outbound;
    assert.ok(ob, 'toXrayOutbound must return outbound');
    assert.equal(ob.tag, 'proxy');
    assert.equal(ob.protocol, 'vless');
    assert.equal(ob.settings.vnext, undefined, 'Xray v26+ VLESS must use flat settings (no settings.vnext)');
    assert.equal(ob.settings.address, 'vpn.example.com');
    assert.equal(ob.settings.port, 443);
    assert.equal(ob.settings.id, '11111111-2222-3333-4444-555555555555');
    assert.equal(ob.settings.encryption, 'none');
    assert.equal(ob.settings.flow, 'xtls-rprx-vision');
    assert.equal(ob.streamSettings.network, 'tcp');
    assert.equal(ob.streamSettings.security, 'reality');
    assert.equal(ob.streamSettings.realitySettings.serverName, 'gateway.icloud.com');
    assert.equal(ob.streamSettings.realitySettings.fingerprint, 'chrome');
    assert.equal(ob.streamSettings.realitySettings.publicKey, 'PublicKeyReality1234567890');
    assert.equal(ob.streamSettings.realitySettings.shortId, 'a1b2c3d4');
    assert.equal(ob.streamSettings.realitySettings.spiderX, '/hello');
    assert.equal(ob.streamSettings.realitySettings.show, false);

    const mh = cfg.toMihomoProxy(n, 'proxy-1');
    assert.equal(mh.ok, true, `toMihomoProxy failed: ${mh.error}`);
    const p = mh.proxy;
    assert.ok(p, 'toMihomoProxy must return proxy');
    assert.equal(p.name, 'proxy-1');
    assert.equal(p.type, 'vless');
    assert.equal(p.server, 'vpn.example.com');
    assert.equal(p.port, 443);
    assert.equal(p.uuid, '11111111-2222-3333-4444-555555555555');
    assert.equal(p.udp, true);
    assert.equal(p.tls, true);
    assert.equal(p.flow, 'xtls-rprx-vision');
    assert.equal(p.servername, 'gateway.icloud.com');
    assert.equal(p['client-fingerprint'], 'chrome');
    assert.equal(p['reality-opts']['public-key'], 'PublicKeyReality1234567890');
    assert.equal(p['reality-opts']['short-id'], 'a1b2c3d4');
  });

  test('VLESS Reality XHTTP strips flow with warning in Xray and rejects with suggestCore=xray in Mihomo', () => {
    const { cfg } = loadAegisCfg();
    const parsed = cfg.parseProxyUri(SAMPLE_VLESS_XHTTP);
    assert.equal(parsed.ok, true, `parseProxyUri XHTTP failed: ${parsed.error}`);

    const xr = cfg.toXrayOutbound(parsed.node, 'proxy');
    assert.equal(xr.ok, true, `toXrayOutbound XHTTP failed: ${xr.error}`);
    const ob = xr.outbound;
    assert.equal(ob.streamSettings.network, 'xhttp');
    assert.ok(ob.streamSettings.xhttpSettings, 'Xray XHTTP outbound must emit xhttpSettings');
    assert.equal(ob.streamSettings.xhttpSettings.path, '/x');
    assert.equal(ob.streamSettings.xhttpSettings.mode, 'auto');
    assert.equal(ob.settings.vnext, undefined, 'Xray v26+ XHTTP must use flat settings (no settings.vnext)');
    assert.ok(!ob.settings.flow, `Xray must strip flow on xhttp, got: ${ob.settings.flow}`);
    const warns = [...(xr.warnings || []), ...(parsed.node.warnings || [])];
    assert.ok(warns.length > 0, 'Stripping flow on xhttp must emit a diagnostic warning');
    assert.match(warns.join(' '), /flow|vision|xhttp/i, `Warning must explain stripped flow: ${warns.join('; ')}`);

    const mh = cfg.toMihomoProxy(parsed.node, 'proxy');
    assert.equal(mh.ok, false, 'Mihomo must reject XHTTP transport');
    assert.equal(mh.suggestCore, 'xray', 'Mihomo XHTTP rejection must set suggestCore="xray"');
    assert.ok(typeof mh.error === 'string' && mh.error.length > 0);

    // splithttp alias must also normalize to xhttp in Xray and suggest xray in Mihomo.
    const splitUri = SAMPLE_VLESS_XHTTP.replace('type=xhttp', 'type=splithttp');
    const sp = cfg.parseProxyUri(splitUri);
    assert.equal(sp.ok, true);
    const sxr = cfg.toXrayOutbound(sp.node, 'proxy');
    assert.equal(sxr.ok, true);
    assert.equal(sxr.outbound.streamSettings.network, 'xhttp');
    assert.ok(sxr.outbound.streamSettings.xhttpSettings);
    assert.equal(cfg.toMihomoProxy(sp.node, 'proxy').suggestCore, 'xray');
  });

  test('VLESS WS/gRPC, IPv6 bracketed host, VMess JSON/URL, Trojan, Shadowsocks SIP002/legacy/SS-2022, HY2, TUIC & subscription', () => {
    const { cfg } = loadAegisCfg();

    // 1. VLESS TLS WS
    {
      const r = cfg.parseProxyUri('vless://22222222-3333-4444-5555-666666666666@ws.example.com:443?type=ws&security=tls&path=%2Fws&host=ws.example.com&sni=ws.example.com&alpn=http%2F1.1&fp=firefox#WS');
      assert.equal(r.ok, true);
      const xr = cfg.toXrayOutbound(r.node, 'proxy');
      assert.equal(xr.ok, true);
      assert.equal(xr.outbound.streamSettings.network, 'ws');
      assert.equal(xr.outbound.streamSettings.security, 'tls');
      assert.equal(xr.outbound.streamSettings.wsSettings.path, '/ws');
      assert.equal(xr.outbound.streamSettings.tlsSettings.serverName, 'ws.example.com');
      const mh = cfg.toMihomoProxy(r.node, 'proxy');
      assert.equal(mh.ok, true);
      assert.equal(mh.proxy.network, 'ws');
      assert.equal(mh.proxy['ws-opts'].path, '/ws');
      assert.equal(mh.proxy.tls, true);
    }

    // 2. VLESS gRPC
    {
      const r = cfg.parseProxyUri('vless://33333333-4444-5555-6666-777777777777@grpc.example.com:443?type=grpc&security=tls&serviceName=mygrpc&mode=multi&sni=grpc.example.com#GRPC');
      assert.equal(r.ok, true);
      const xr = cfg.toXrayOutbound(r.node, 'proxy');
      assert.equal(xr.ok, true);
      assert.equal(xr.outbound.streamSettings.network, 'grpc');
      assert.equal(xr.outbound.streamSettings.grpcSettings.serviceName, 'mygrpc');
      assert.equal(xr.outbound.streamSettings.grpcSettings.multiMode, true);
      const mh = cfg.toMihomoProxy(r.node, 'proxy');
      assert.equal(mh.ok, true);
      assert.equal(mh.proxy.network, 'grpc');
      assert.equal(mh.proxy['grpc-opts']['grpc-service-name'], 'mygrpc');
    }

    // 3. IPv6 bracketed host [2001:db8::1]:443
    {
      const r = cfg.parseProxyUri('vless://44444444-5555-6666-7777-888888888888@[2001:db8::1]:443?type=tcp&security=reality&pbk=IPv6PubKey12345&sni=example.com#IPv6');
      assert.equal(r.ok, true, `IPv6 parseProxyUri failed: ${r.error}`);
      assert.equal(r.node.host, '2001:db8::1');
      assert.equal(r.node.port, 443);
      assert.equal(r.node.ipv6, true);
      const xr = cfg.toXrayOutbound(r.node, 'proxy');
      assert.equal(xr.ok, true);
      assert.equal(xr.outbound.settings.vnext, undefined, 'Xray v26+ IPv6 VLESS must use flat settings (no settings.vnext)');
      assert.equal(xr.outbound.settings.address, '2001:db8::1');
      assert.equal(xr.outbound.settings.port, 443);
      const mh = cfg.toMihomoProxy(r.node, 'proxy');
      assert.equal(mh.ok, true);
      assert.equal(mh.proxy.server, '2001:db8::1');
    }

    // 4. VMess Base64 JSON & URL style
    {
      const vmessJson = b64(JSON.stringify({
        v: '2', ps: 'VMess JSON', add: 'vmess.example.com', port: '443',
        id: '55555555-6666-7777-8888-999999999999', aid: '0', scy: 'auto',
        net: 'ws', type: 'none', host: 'vmess.example.com', path: '/vm',
        tls: 'tls', sni: 'vmess.example.com', fp: 'chrome',
      }));
      const rJson = cfg.parseProxyUri('vmess://' + vmessJson);
      assert.equal(rJson.ok, true, `VMess Base64 JSON failed: ${rJson.error}`);
      assert.equal(rJson.node.proto, 'vmess');
      assert.equal(rJson.node.host, 'vmess.example.com');
      assert.equal(rJson.node.port, 443);
      assert.equal(rJson.node.net, 'ws');
      assert.equal(rJson.node.security, 'tls');
      assert.equal(cfg.toXrayOutbound(rJson.node, 'proxy').ok, true);
      assert.equal(cfg.toMihomoProxy(rJson.node, 'proxy').ok, true);

      const rUrl = cfg.parseProxyUri('vmess://66666666-7777-8888-9999-aaaaaaaaaaaa@vmurl.example.com:8443?security=tls&type=tcp&sni=vmurl.example.com#VMessURL');
      assert.equal(rUrl.ok, true, `VMess URL style failed: ${rUrl.error}`);
      assert.equal(rUrl.node.proto, 'vmess');
      assert.equal(rUrl.node.uuid, '66666666-7777-8888-9999-aaaaaaaaaaaa');
      assert.equal(rUrl.node.host, 'vmurl.example.com');
      assert.equal(rUrl.node.port, 8443);
      assert.equal(cfg.toXrayOutbound(rUrl.node, 'proxy').ok, true);
      assert.equal(cfg.toMihomoProxy(rUrl.node, 'proxy').ok, true);
    }

    // 5. Trojan TLS
    {
      const r = cfg.parseProxyUri(SAMPLE_TROJAN);
      assert.equal(r.ok, true);
      assert.equal(r.node.proto, 'trojan');
      assert.equal(r.node.password, 'SuperSecretTrojan99');
      const xr = cfg.toXrayOutbound(r.node, 'proxy');
      assert.equal(xr.ok, true);
      assert.equal(xr.outbound.protocol, 'trojan');
      assert.equal(xr.outbound.settings.servers, undefined, 'Xray v26+ Trojan must use flat settings (no settings.servers)');
      assert.equal(xr.outbound.settings.address, 'trojan.example.com');
      assert.equal(xr.outbound.settings.port, 443);
      assert.equal(xr.outbound.settings.password, 'SuperSecretTrojan99');
      const mh = cfg.toMihomoProxy(r.node, 'proxy');
      assert.equal(mh.ok, true);
      assert.equal(mh.proxy.type, 'trojan');
      assert.equal(mh.proxy.password, 'SuperSecretTrojan99');
    }

    // 6. Shadowsocks SIP002, Legacy, and SS-2022 (with ':' inside password)
    {
      const sip = cfg.parseProxyUri(`ss://${b64('chacha20-ietf-poly1305:my-ss-pass')}@ss1.example.com:8388#SS-SIP002`);
      assert.equal(sip.ok, true, `SS SIP002 failed: ${sip.error}`);
      assert.equal(sip.node.method, 'chacha20-ietf-poly1305');
      assert.equal(sip.node.password, 'my-ss-pass');
      assert.equal(sip.node.host, 'ss1.example.com');
      assert.equal(sip.node.port, 8388);
      assert.equal(cfg.toXrayOutbound(sip.node, 'proxy').ok, true);
      assert.equal(cfg.toMihomoProxy(sip.node, 'proxy').ok, true);

      const leg = cfg.parseProxyUri(`ss://${b64('aes-256-gcm:legacy-pass@ss2.example.com:9388')}#SS-Legacy`);
      assert.equal(leg.ok, true, `SS Legacy failed: ${leg.error}`);
      assert.equal(leg.node.method, 'aes-256-gcm');
      assert.equal(leg.node.password, 'legacy-pass');
      assert.equal(leg.node.host, 'ss2.example.com');
      assert.equal(leg.node.port, 9388);
      assert.equal(cfg.toXrayOutbound(leg.node, 'proxy').ok, true);
      assert.equal(cfg.toMihomoProxy(leg.node, 'proxy').ok, true);

      const ss2022Plain = cfg.parseProxyUri('ss://2022-blake3-aes-256-gcm:serverKeyPart1:userKeyPart2@ss2022.example.com:443#SS2022');
      assert.equal(ss2022Plain.ok, true, `SS-2022 plain failed: ${ss2022Plain.error}`);
      assert.equal(ss2022Plain.node.method, '2022-blake3-aes-256-gcm');
      assert.equal(ss2022Plain.node.password, 'serverKeyPart1:userKeyPart2');

      const ss2022B64 = cfg.parseProxyUri(`ss://${b64('2022-blake3-aes-256-gcm:serverKeyPart1:userKeyPart2')}@ss2022.example.com:443#SS2022B64`);
      assert.equal(ss2022B64.ok, true, `SS-2022 base64 failed: ${ss2022B64.error}`);
      assert.equal(ss2022B64.node.method, '2022-blake3-aes-256-gcm');
      assert.equal(ss2022B64.node.password, 'serverKeyPart1:userKeyPart2');
      const ssXr = cfg.toXrayOutbound(ss2022B64.node, 'proxy');
      assert.equal(ssXr.ok, true);
      assert.equal(ssXr.outbound.settings.servers, undefined, 'Xray v26+ Shadowsocks must use flat settings (no settings.servers)');
      assert.equal(ssXr.outbound.settings.address, 'ss2022.example.com');
      assert.equal(ssXr.outbound.settings.port, 443);
      assert.equal(ssXr.outbound.settings.method, '2022-blake3-aes-256-gcm');
      assert.equal(ssXr.outbound.settings.password, 'serverKeyPart1:userKeyPart2');
      assert.equal(cfg.toMihomoProxy(ss2022B64.node, 'proxy').proxy.password, 'serverKeyPart1:userKeyPart2');
    }

    // 7. Hysteria2 (hy2://)
    {
      const r = cfg.parseProxyUri(SAMPLE_HY2);
      assert.equal(r.ok, true, `HY2 parseProxyUri failed: ${r.error}`);
      assert.equal(r.node.password, 'Hy2SecretPass99');
      assert.equal(r.node.host, 'hy2.example.com');
      assert.equal(r.node.port, 8443);
      const xr = cfg.toXrayOutbound(r.node, 'proxy');
      assert.equal(xr.ok, false, 'Xray must reject hy2://');
      assert.equal(xr.suggestCore, 'mihomo');
      const mh = cfg.toMihomoProxy(r.node, 'proxy');
      assert.equal(mh.ok, true, `Mihomo HY2 failed: ${mh.error}`);
      assert.equal(mh.proxy.type, 'hysteria2');
      assert.equal(mh.proxy.password, 'Hy2SecretPass99');
      assert.equal(mh.proxy.obfs, 'salamander');
      assert.equal(mh.proxy['obfs-password'], 'ObfsSecret77');
      assert.equal(mh.proxy['skip-cert-verify'], true);
    }

    // 8. TUIC (tuic://)
    {
      const r = cfg.parseProxyUri(SAMPLE_TUIC);
      assert.equal(r.ok, true, `TUIC parseProxyUri failed: ${r.error}`);
      assert.equal(r.node.uuid, '77777777-8888-9999-aaaa-bbbbbbbbbbbb');
      assert.equal(r.node.password, 'TuicPass42');
      const xr = cfg.toXrayOutbound(r.node, 'proxy');
      assert.equal(xr.ok, false, 'Xray must reject tuic://');
      assert.equal(xr.suggestCore, 'mihomo');
      const mh = cfg.toMihomoProxy(r.node, 'proxy');
      assert.equal(mh.ok, true, `Mihomo TUIC failed: ${mh.error}`);
      assert.equal(mh.proxy.type, 'tuic');
      assert.equal(mh.proxy.uuid, '77777777-8888-9999-aaaa-bbbbbbbbbbbb');
      assert.equal(mh.proxy.password, 'TuicPass42');
      const tuicYaml = cfg.toYaml(mh.proxy);
      assert.ok(tuicYaml.includes('bbr') && tuicYaml.includes('native'), `TUIC Mihomo proxy must preserve congestion_control & udp_relay_mode: ${tuicYaml}`);
    }

    // 9. https:// subscription URL -> proxy-providers in Mihomo
    {
      const ext = cfg.extractInputs(SAMPLE_SUB_URL);
      assert.equal(ext.subs.length, 1);
      assert.equal(ext.nodes.length, 0);
      assert.equal(ext.errors.length, 0);
      const mhCfg = cfg.buildMihomoConfig({
        nodes: [],
        subs: ext.subs,
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        flavor: 'client',
      });
      const yaml = extractTextResult(mhCfg);
      assert.ok(yaml.includes('proxy-providers:'), 'Mihomo subscription config must emit proxy-providers:');
      assert.ok(yaml.includes(SAMPLE_SUB_URL), 'Mihomo proxy-providers must include subscription URL');
      assert.ok(yaml.includes('health-check:'), 'Mihomo proxy-providers must include health-check:');
    }
  });

  test('Noisy multi-line Telegram text extraction, deduplication, and invalid Reality (missing pbk) error reporting', () => {
    const { cfg } = loadAegisCfg();
    const telegramDump = [
      'Привет! Держи ключи для роутера:',
      `«${SAMPLE_VLESS_REALITY_TCP}»`,
      `Дубликат того же ключа в скобках: (${SAMPLE_VLESS_REALITY_TCP}).`,
      `Резервный сервер: \`${SAMPLE_TROJAN}\``,
      `Подписка: ${SAMPLE_SUB_URL},`,
      'Битый Reality без pbk: vless://99999999-8888-7777-6666-555555555555@bad.example.com:443?type=tcp&security=reality&sni=example.com#MissingPbk',
      'Просто строка текста без ссылок должна игнорироваться.',
      '',
    ].join('\n');

    const res = cfg.extractInputs(telegramDump);
    assert.equal(res.nodes.length, 2, `Expected 2 deduplicated valid nodes, got ${res.nodes.length}`);
    assert.equal(res.nodes[0].proto, 'vless', 'Deduplication must preserve original order (vless first)');
    assert.equal(res.nodes[1].proto, 'trojan', 'Second node must be trojan');
    assert.equal(res.subs.length, 1, 'Expected 1 extracted subscription URL');
    const subUrl = res.subs[0].url || res.subs[0].raw;
    assert.equal(subUrl, SAMPLE_SUB_URL, `Subscription URL must strip trailing punctuation, got: ${subUrl}`);
    assert.equal(res.errors.length, 1, `Expected 1 error for Reality missing pbk, got ${res.errors.length}`);
    assert.match(String(res.errors[0].reason), /pbk|public|reality/i, `Missing pbk error must explain pbk/Reality: ${JSON.stringify(res.errors[0])}`);
  });

  test('maskSecretSummary NEVER contains UUID, password, obfsPassword, pbk, or subscription secret token', () => {
    const { cfg } = loadAegisCfg();
    const cases = [
      {
        input: SAMPLE_VLESS_REALITY_TCP,
        secrets: ['11111111-2222-3333-4444-555555555555', '11111111', 'PublicKeyReality1234567890'],
      },
      {
        input: SAMPLE_TROJAN,
        secrets: ['SuperSecretTrojan99'],
      },
      {
        input: 'ss://2022-blake3-aes-256-gcm:ServerSecretA:UserSecretB@ss2022.example.com:443#SS',
        secrets: ['ServerSecretA', 'UserSecretB'],
      },
      {
        input: SAMPLE_HY2,
        secrets: ['Hy2SecretPass99', 'ObfsSecret77'],
      },
      {
        input: SAMPLE_TUIC,
        secrets: ['77777777-8888-9999-aaaa-bbbbbbbbbbbb', 'TuicPass42'],
      },
    ];
    for (const tc of cases) {
      const p = cfg.parseProxyUri(tc.input);
      assert.equal(p.ok, true);
      const summary = cfg.maskSecretSummary(p.node);
      assert.ok(typeof summary === 'string' && summary.length > 0, 'maskSecretSummary must return non-empty string');
      for (const sec of tc.secrets) {
        assert.ok(!summary.includes(sec), `maskSecretSummary leaked secret "${sec}": ${summary}`);
      }
    }
    const subRes = cfg.extractInputs(SAMPLE_SUB_URL);
    const subSummary = cfg.maskSecretSummary(subRes.subs[0]);
    assert.ok(typeof subSummary === 'string' && subSummary.length > 0);
    assert.ok(!subSummary.includes('SubSecretToken999'), `maskSecretSummary leaked subscription token: ${subSummary}`);
    assert.ok(subSummary.includes('sub.example.com'), `maskSecretSummary for subscription should include host: ${subSummary}`);
  });

  test('buildXkeenFiles: single-key, multi-key observatory/balancers, rules-only fallback, entwareMark=255, DSCP force-proxy first, LAN bypass, Aegis .dat, dns=off', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const trojanNode = cfg.parseProxyUri(SAMPLE_TROJAN).node;

    // 1. Single-key with entwareMark=255
    {
      const built = cfg.buildXkeenFiles({
        nodes: [vlessNode],
        lists: ['yandex', 'whitelist'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        entwareMark: 255,
      });
      assert.equal(built.ok, true, 'Single-key buildXkeenFiles must return ok: true');
      const files = extractFileMap(built);
      assert.ok(files.has('04_outbounds.json'), 'Single-key XKeen must emit 04_outbounds.json');
      assert.ok(files.has('05_routing.json'), 'Single-key XKeen must emit 05_routing.json');
      assert.ok(files.has('02_dns.json'), 'Single-key XKeen with dns=cf must emit 02_dns.json');
      assert.ok(files.has('aegis-xkeen-update.sh'), 'XKeen must emit aegis-xkeen-update.sh');
      assert.ok(!files.has('00_observatory.json'), 'Single-key XKeen must NOT emit 00_observatory.json');

      const outboundsJson = JSON.parse(files.get('04_outbounds.json'));
      assert.equal(outboundsJson.outbounds[0].tag, 'proxy');
      assert.equal(outboundsJson.outbounds[0].streamSettings.sockopt.mark, 255, 'entwareMark: 255 must set sockopt.mark === 255');
      assert.ok(outboundsJson.outbounds.some((o) => o.tag === 'direct' && o.protocol === 'freedom'));
      assert.ok(outboundsJson.outbounds.some((o) => o.tag === 'block' && o.protocol === 'blackhole'));

      const routingJson = JSON.parse(files.get('05_routing.json'));
      assert.equal(routingJson.routing.domainStrategy, 'IPIfNonMatch');
      const rules = routingJson.routing.rules;
      assert.ok(Array.isArray(rules) && rules.length >= 4, '05_routing.json must have routing rules');
      // Rule 1: XKeen 2.3 DSCP 61 force-proxy MUST be first!
      assert.ok(
        Array.isArray(rules[0].inboundTag)
          && rules[0].inboundTag.includes('force-proxy-redirect')
          && rules[0].inboundTag.includes('force-proxy-tproxy'),
        `Rule 1 in 05_routing.json must be force-proxy-redirect/force-proxy-tproxy, got: ${JSON.stringify(rules[0])}`,
      );
      assert.equal(rules[0].outboundTag, 'proxy');
      // LAN bypass rule
      const lanRule = rules.find((r) => r.outboundTag === 'direct' && Array.isArray(r.ip) && r.ip.includes('192.168.0.0/16'));
      assert.ok(lanRule, '05_routing.json must include explicit LAN bypass rule');
      assert.ok(lanRule.ip.includes('10.0.0.0/8') && lanRule.ip.includes('127.0.0.0/8') && lanRule.ip.includes('fc00::/7'));
      // Aegis ext:aegis-*.dat:* rules
      const domRule = rules.find((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:yandex'));
      const ipRule = rules.find((r) => Array.isArray(r.ip) && r.ip.includes('ext:aegis-ip.dat:yandex'));
      assert.ok(domRule && domRule.domain.includes('ext:aegis-site.dat:whitelist') && domRule.outboundTag === 'direct');
      assert.ok(ipRule && ipRule.ip.includes('ext:aegis-ip.dat:whitelist') && ipRule.outboundTag === 'direct');
      // Final redirect/tproxy rule
      const catchRule = rules.at(-1);
      assert.ok(Array.isArray(catchRule.inboundTag) && catchRule.inboundTag.includes('redirect') && catchRule.inboundTag.includes('tproxy'));

      const dnsJson = JSON.parse(files.get('02_dns.json'));
      assert.equal(dnsJson.dns.queryStrategy, 'UseIP');
      const ruSrv = dnsJson.dns.servers.find((s) => typeof s === 'object' && s.address === '77.88.8.8');
      assert.ok(ruSrv && ruSrv.domains.includes('ext:aegis-site.dat:yandex') && ruSrv.domains.includes('ext:aegis-site.dat:whitelist'));
      assert.equal(ruSrv.skipFallback, true);
      assert.ok(dnsJson.dns.servers.includes('1.1.1.1'));

      const updaterSh = files.get('aegis-xkeen-update.sh');
      assert.ok(updaterSh.startsWith('#!/bin/sh'), 'aegis-xkeen-update.sh must be POSIX /bin/sh');
      assert.ok(updaterSh.includes('aegis-site.dat') && updaterSh.includes('aegis-ip.dat'));
      assert.ok(updaterSh.includes('sha256sum') && updaterSh.includes('xkeen -xtest') && updaterSh.includes('xkeen -restart'));
    }

    // 2. Multi-key -> 00_observatory.json + balancers
    {
      const built = cfg.buildXkeenFiles({
        nodes: [vlessNode, trojanNode],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      const files = extractFileMap(built);
      assert.ok(files.has('00_observatory.json'), 'Multi-key XKeen must emit 00_observatory.json');
      const obs = JSON.parse(files.get('00_observatory.json'));
      assert.ok(obs.observatory && obs.observatory.subjectSelector.includes('proxy-'));
      assert.equal(obs.observatory.enableConcurrency, true);

      const ob = JSON.parse(files.get('04_outbounds.json'));
      assert.equal(ob.outbounds[0].tag, 'proxy-1');
      assert.equal(ob.outbounds[1].tag, 'proxy-2');

      const rt = JSON.parse(files.get('05_routing.json'));
      assert.ok(Array.isArray(rt.routing.balancers) && rt.routing.balancers[0].tag === 'proxy-pool');
      assert.equal(rt.routing.balancers[0].strategy.type, 'leastPing');
      assert.equal(rt.routing.rules[0].balancerTag, 'proxy-pool');
      assert.equal(rt.routing.rules.at(-1).balancerTag, 'proxy-pool');
    }

    // 3. Rules-only (outboundTagFallback) + dns='off' omits 02_dns.json
    {
      const built = cfg.buildXkeenFiles({
        nodes: [],
        lists: ['vk'],
        act: 'block',
        dom: true,
        ip: true,
        dns: 'off',
        dnsProviders: TEST_DNS_PROVIDERS,
        outboundTagFallback: 'vless-reality',
      });
      const files = extractFileMap(built);
      assert.ok(!files.has('04_outbounds.json'), 'Rules-only XKeen must omit 04_outbounds.json');
      assert.ok(!files.has('00_observatory.json'), 'Rules-only XKeen must omit 00_observatory.json');
      assert.ok(!files.has('02_dns.json'), 'dns="off" must omit 02_dns.json');
      assert.ok(files.has('05_routing.json'));

      const rt = JSON.parse(files.get('05_routing.json'));
      assert.equal(rt.routing.rules[0].outboundTag, 'vless-reality', 'Rules-only must use outboundTagFallback on force-proxy rule');
      assert.equal(rt.routing.rules.at(-1).outboundTag, 'vless-reality', 'Rules-only must use outboundTagFallback on catch-all rule');
      const vkDom = rt.routing.rules.find((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:vk'));
      assert.ok(vkDom && vkDom.outboundTag === 'block');
    }
  });

  test('buildXrayClientConfig: valid standalone JSON with SOCKS 10808, HTTP 10809, sniffing, DNS, outbounds & routing', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const res = cfg.buildXrayClientConfig({
      nodes: [vlessNode],
      lists: ['yandex', 'ru-services'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
    });
    assert.equal(res.ok, true, 'buildXrayClientConfig must return ok: true');
    assert.equal(res.filename, 'config.json', 'buildXrayClientConfig must set filename="config.json"');
    const text = extractTextResult(res);
    const json = JSON.parse(text);
    assert.equal(json.log.loglevel, 'warning');
    assert.ok(Array.isArray(json.inbounds) && json.inbounds.length >= 2);
    const socks = json.inbounds.find((i) => i.protocol === 'socks' && i.port === 10808);
    const http = json.inbounds.find((i) => i.protocol === 'http' && i.port === 10809);
    assert.ok(socks && socks.settings && socks.settings.udp === true, 'Must include SOCKS5 inbound on 10808 with udp: true');
    assert.ok(http, 'Must include HTTP inbound on 10809');
    for (const inb of [socks, http]) {
      assert.equal(inb.sniffing.enabled, true);
      assert.equal(inb.sniffing.routeOnly, true);
      assert.ok(inb.sniffing.destOverride.includes('tls') && inb.sniffing.destOverride.includes('http'));
    }
    assert.ok(json.dns && Array.isArray(json.dns.servers));
    assert.ok(json.outbounds.some((o) => o.tag === 'proxy' && o.protocol === 'vless'));
    assert.ok(json.outbounds.some((o) => o.tag === 'direct' && o.protocol === 'freedom'));
    assert.ok(json.outbounds.some((o) => o.tag === 'block' && o.protocol === 'blackhole'));
    assert.equal(json.routing.domainStrategy, 'IPIfNonMatch');
    assert.ok(json.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:yandex')));
    assert.ok(json.routing.rules.some((r) => Array.isArray(r.ip) && r.ip.includes('192.168.0.0/16') && r.outboundTag === 'direct'));

    // dns='off' omits dns section.
    const noDns = JSON.parse(extractTextResult(cfg.buildXrayClientConfig({
      nodes: [vlessNode],
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'off',
      dnsProviders: TEST_DNS_PROVIDERS,
    })));
    assert.equal(noDns.dns, undefined, 'buildXrayClientConfig with dns="off" must omit dns key');
  });

  test('buildMihomoConfig (client / xkeen / openwrt), explicit LAN IP-CIDR, nameserver-policy 77.88.8.8, and YAML injection resilience', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const hy2Node = cfg.parseProxyUri(SAMPLE_HY2).node;

    // 1. Client flavor
    {
      const built = cfg.buildMihomoConfig({
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        flavor: 'client',
      });
      assert.equal(built.ok, true);
      assert.equal(built.filename, 'aegis-mihomo.yaml');
      const yaml = extractTextResult(built);
      assert.match(yaml, /^mixed-port:\s*7890$/m);
      assert.match(yaml, /^allow-lan:\s*false$/m);
      assert.ok(yaml.includes('nameserver-policy:') && yaml.includes('77.88.8.8'), 'Direct mode must set nameserver-policy to 77.88.8.8');
      assert.ok(yaml.includes('IP-CIDR,192.168.0.0/16,DIRECT,no-resolve'), 'Must emit explicit LAN IP-CIDR rules');
      assert.ok(!yaml.includes('GEOIP,PRIVATE'), 'Must NOT depend on external geoip.metadb (GEOIP,PRIVATE forbidden)');
      assert.ok(yaml.includes('MATCH,PROXY'));
    }

    // 2. XKeen flavor (tproxy-port 1181, redir-port 1182, routing-mark 255)
    {
      const built = cfg.buildMihomoConfig({
        nodes: [hy2Node],
        subs: [],
        lists: ['yandex', 'whitelist'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        flavor: 'xkeen',
        entwareMark: 255,
      });
      assert.equal(built.ok, true);
      assert.equal(built.filename, 'config.yaml');
      const yaml = extractTextResult(built);
      assert.match(yaml, /^tproxy-port:\s*1181$/m, 'XKeen mihomo must set tproxy-port: 1181');
      assert.match(yaml, /^redir-port:\s*1182$/m, 'XKeen mihomo must set redir-port: 1182 (distinct from tproxy-port)');
      assert.match(yaml, /^routing-mark:\s*255$/m, 'XKeen mihomo must set routing-mark: 255');
      assert.match(yaml, /^allow-lan:\s*true$/m);
      assert.ok(yaml.includes('nameserver-policy:') && yaml.includes('77.88.8.8'));
      assert.ok(yaml.includes('IP-CIDR,10.0.0.0/8,DIRECT,no-resolve'));
      assert.ok(!yaml.includes('GEOIP,PRIVATE'));
    }

    // 3. OpenWrt flavor with TUN enabled
    {
      const built = cfg.buildMihomoConfig({
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'gg',
        dnsProviders: TEST_DNS_PROVIDERS,
        flavor: 'openwrt',
        openwrtTun: true,
      });
      assert.equal(built.ok, true);
      assert.equal(built.filename, 'config.yaml');
      const yaml = extractTextResult(built);
      assert.match(yaml, /^tun:\s*$/m, 'OpenWrt with openwrtTun=true must include tun: section');
      assert.match(yaml, /^\s+enable:\s*true$/m, 'OpenWrt tun block must set enable: true');
      assert.ok(yaml.includes('dns.google') || yaml.includes('8.8.8.8'));
      assert.ok(!yaml.includes('GEOIP,PRIVATE'));
    }

    // 4. YAML injection resilience (remark containing '": \n  injected: true')
    {
      const evilRemark = 'evil": \n  injected: true';
      const directYaml = cfg.toYaml({ name: evilRemark, nested: [{ remark: evilRemark }] });
      assert.doesNotMatch(directYaml, /^\s*injected\s*:/m, `toYaml allowed YAML key injection:\n${directYaml}`);
      assert.ok(directYaml.includes('\\n'), `toYaml must escape newline inside quoted string:\n${directYaml}`);

      const evilNode = { ...vlessNode, remark: evilRemark };
      const evilProxyYaml = cfg.toYaml(cfg.toMihomoProxy(evilNode, evilRemark).proxy);
      assert.doesNotMatch(evilProxyYaml, /^\s*injected\s*:/m, `toMihomoProxy + toYaml allowed YAML key injection:\n${evilProxyYaml}`);

      const fullEvilYaml = extractTextResult(cfg.buildMihomoConfig({
        nodes: [evilNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        flavor: 'client',
      }));
      assert.doesNotMatch(fullEvilYaml, /^\s*injected\s*:/m, `buildMihomoConfig allowed YAML key injection:\n${fullEvilYaml}`);
    }
  });

  test('mergeWireGuardConf preserves AmneziaWG Jc/Jmin/Jmax/S1/S2/H1..H4, replaces AllowedIPs & DNS, rejects missing [Peer]', () => {
    const { cfg } = loadAegisCfg();
    const sampleAwgConf = [
      '[Interface]',
      'PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      'Address = 10.8.1.2/32',
      'DNS = 9.9.9.9',
      'Jc = 5',
      'Jmin = 40',
      'Jmax = 70',
      'S1 = 15',
      'S2 = 25',
      'H1 = 123456',
      'H2 = 234567',
      'H3 = 345678',
      'H4 = 456789',
      '',
      '[Peer]',
      'PublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=',
      'Endpoint = 198.51.100.10:51820',
      'AllowedIPs = 0.0.0.0/0, ::/0',
      'PersistentKeepalive = 25',
    ].join('\n');

    const merged = cfg.mergeWireGuardConf(
      sampleAwgConf,
      'AllowedIPs = 1.0.0.0/8, 2.0.0.0/7',
      ['1.1.1.1', '1.0.0.1'],
      true,
    );
    assert.equal(merged.ok, true, `mergeWireGuardConf failed: ${merged.error}`);
    assert.equal(merged.filename, 'aegis-wg.conf');
    assert.equal(merged.isAmneziaWG, true);

    for (const awgLine of [
      'Jc = 5', 'Jmin = 40', 'Jmax = 70', 'S1 = 15', 'S2 = 25',
      'H1 = 123456', 'H2 = 234567', 'H3 = 345678', 'H4 = 456789',
      'PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      'PublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=',
      'Endpoint = 198.51.100.10:51820',
    ]) {
      assert.ok(merged.content.includes(awgLine), `mergeWireGuardConf lost parameter: ${awgLine}`);
    }
    assert.ok(merged.content.includes('AllowedIPs = 1.0.0.0/8, 2.0.0.0/7'), 'mergeWireGuardConf must replace AllowedIPs');
    assert.ok(!merged.content.includes('0.0.0.0/0'), 'mergeWireGuardConf must remove old AllowedIPs');
    assert.ok(merged.content.includes('DNS = 1.1.1.1, 1.0.0.1'), 'mergeWireGuardConf must replace DNS');
    assert.ok(!merged.content.includes('9.9.9.9'), 'mergeWireGuardConf must remove old DNS');

    const noPeer = cfg.mergeWireGuardConf('[Interface]\nPrivateKey = AAAA=\n', 'AllowedIPs = 1.0.0.0/8', ['1.1.1.1'], false);
    assert.equal(noPeer.ok, false, 'mergeWireGuardConf must reject config missing [Peer]');
    assert.ok(typeof noPeer.error === 'string' && noPeer.error.length > 0);

    const noIface = cfg.mergeWireGuardConf('[Peer]\nPublicKey = BBBB=\n', 'AllowedIPs = 1.0.0.0/8', ['1.1.1.1'], false);
    assert.equal(noIface.ok, false, 'mergeWireGuardConf must reject config missing [Interface]');

    const skel = cfg.buildWireGuardSkeleton('AllowedIPs = 1.0.0.0/8, 2.0.0.0/7', ['1.1.1.1', '1.0.0.1'], true);
    assert.equal(skel.ok, true);
    assert.equal(skel.filename, 'aegis-wg-template.conf');
    assert.ok(skel.content.includes('[Interface]') && skel.content.includes('[Peer]') && skel.content.includes('AllowedIPs = 1.0.0.0/8, 2.0.0.0/7'));

    const srv = cfg.buildServerRoutingFile({
      lists: ['vk', 'yandex'],
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      outboundTag: 'blocked',
    });
    assert.equal(srv.ok, true);
    assert.equal(srv.filename, 'aegis-server-routing.json');
    const srvJson = JSON.parse(srv.content);
    assert.ok(srvJson.routing && Array.isArray(srvJson.routing.rules));
    assert.ok(srvJson.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:vk') && r.outboundTag === 'blocked'));
  });

  test('Wave-2 (#3): buildMihomoConfig client binds 127.0.0.1:1053 with respect-rules & proxy-server-nameserver; xkeen/openwrt bind 0.0.0.0:1053 with respect-rules', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const subEntry = cfg.extractInputs(SAMPLE_SUB_URL).subs[0];

    // 1. Client flavor with proxy node (hasProxies === true)
    {
      const built = cfg.buildMihomoConfig({
        flavor: 'client',
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      assert.equal(built.ok, true);
      assert.equal(built.hasProxies, true);
      assert.ok(built.config && built.config.dns, 'client buildMihomoConfig must expose config.dns');
      assert.equal(built.config.dns.listen, '127.0.0.1:1053', 'client flavor must bind dns.listen to 127.0.0.1:1053');
      assert.equal(built.config.dns['respect-rules'], true, 'client flavor with proxies must set dns["respect-rules"] === true');
      assert.ok(
        Array.isArray(built.config.dns['proxy-server-nameserver'])
          && built.config.dns['proxy-server-nameserver'].includes('77.88.8.8'),
        `client flavor with proxies must include 77.88.8.8 in dns["proxy-server-nameserver"], got: ${JSON.stringify(built.config.dns['proxy-server-nameserver'])}`,
      );
      const yaml = extractTextResult(built);
      assert.match(yaml, /listen:\s*"?127\.0\.0\.1:1053"?/m);
      assert.match(yaml, /respect-rules:\s*true/m);
      assert.match(yaml, /proxy-server-nameserver:/m);
    }

    // 2. Client flavor with subscription URL (hasProxies === true)
    {
      const built = cfg.buildMihomoConfig({
        flavor: 'client',
        nodes: [],
        subs: [subEntry],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      assert.equal(built.ok, true);
      assert.equal(built.hasProxies, true);
      assert.equal(built.config.dns.listen, '127.0.0.1:1053');
      assert.equal(built.config.dns['respect-rules'], true);
      assert.ok(
        Array.isArray(built.config.dns['proxy-server-nameserver'])
          && built.config.dns['proxy-server-nameserver'].includes('77.88.8.8'),
      );
    }

    // 3. Router flavors (xkeen & openwrt) keep 0.0.0.0:1053 and set respect-rules: true + proxy-server-nameserver when hasProxies is true
    for (const flavor of ['xkeen', 'openwrt']) {
      const built = cfg.buildMihomoConfig({
        flavor,
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      assert.equal(built.ok, true);
      assert.equal(built.hasProxies, true);
      assert.equal(built.config.dns.listen, '0.0.0.0:1053', `${flavor} flavor must keep dns.listen === "0.0.0.0:1053"`);
      assert.equal(built.config.dns['respect-rules'], true, `${flavor} flavor with proxies must set dns["respect-rules"] === true`);
      assert.ok(
        Array.isArray(built.config.dns['proxy-server-nameserver'])
          && built.config.dns['proxy-server-nameserver'].includes('77.88.8.8'),
        `${flavor} flavor with proxies must include 77.88.8.8 in dns["proxy-server-nameserver"]`,
      );
    }
  });

  test('Wave-2 (#4): buildXkeenFiles marks both proxy and direct (freedom) with sockopt.mark=255 and routes 77.88.8.8 direct (XKeen & Xray client)', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const isRuDnsIp = (entry) => entry === '77.88.8.8' || entry === '77.88.8.8/32';

    // 1. XKeen with entwareMark: 255, lists: ['vk'], act: 'direct', dom: true, ip: false, dns: 'cf'
    const built = cfg.buildXkeenFiles({
      entwareMark: 255,
      lists: ['vk'],
      act: 'direct',
      dom: true,
      ip: false,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      nodes: [vlessNode],
    });
    assert.equal(built.ok, true);
    const files = extractFileMap(built);

    const outboundsJson = JSON.parse(files.get('04_outbounds.json'));
    const proxyOb = outboundsJson.outbounds.find((o) => o.tag === 'proxy');
    const directOb = outboundsJson.outbounds.find((o) => o.tag === 'direct' && o.protocol === 'freedom');
    assert.ok(proxyOb, '04_outbounds.json must include proxy outbound');
    assert.ok(directOb, '04_outbounds.json must include direct (freedom) outbound');
    assert.equal(proxyOb.streamSettings?.sockopt?.mark, 255, 'proxy outbound must set streamSettings.sockopt.mark === 255');
    assert.equal(directOb.streamSettings?.sockopt?.mark, 255, 'direct (freedom) outbound must set streamSettings.sockopt.mark === 255');

    const routingJson = JSON.parse(files.get('05_routing.json'));
    const xkRules = routingJson.routing.rules;
    const xkRuDnsRuleIdx = xkRules.findIndex(
      (r) => r.outboundTag === 'direct' && Array.isArray(r.ip) && r.ip.some(isRuDnsIp),
    );
    assert.ok(
      xkRuDnsRuleIdx >= 0 && xkRuDnsRuleIdx < xkRules.length - 1,
      `05_routing.json must include a direct IP rule containing 77.88.8.8 above catch-all proxy rule, got: ${JSON.stringify(xkRules)}`,
    );

    // 2. Xray standalone client under the exact same params (lists: ['vk'], act: 'direct', dom: true, ip: false, dns: 'cf')
    const clientRes = cfg.buildXrayClientConfig({
      lists: ['vk'],
      act: 'direct',
      dom: true,
      ip: false,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      nodes: [vlessNode],
    });
    assert.equal(clientRes.ok, true);
    const clientJson = JSON.parse(extractTextResult(clientRes));
    const clRules = clientJson.routing.rules;
    const clRuDnsRuleIdx = clRules.findIndex(
      (r) => r.outboundTag === 'direct' && Array.isArray(r.ip) && r.ip.some(isRuDnsIp),
    );
    assert.ok(
      clRuDnsRuleIdx >= 0 && clRuDnsRuleIdx < clRules.length - 1,
      `buildXrayClientConfig must include a direct IP rule containing 77.88.8.8 above catch-all proxy rule, got: ${JSON.stringify(clRules)}`,
    );
  });

  test('Wave-2 (#5): toXrayOutbound rejects legacy h2/http transport with suggestCore="mihomo" while toMihomoProxy accepts it', () => {
    const { cfg } = loadAegisCfg();

    for (const transport of ['h2', 'http']) {
      const uri = `vless://11111111-2222-3333-4444-555555555555@example.com:443?type=${transport}&security=tls&sni=example.com&path=%2Flegacy#Legacy-${transport}`;
      const parsed = cfg.parseProxyUri(uri);
      assert.equal(parsed.ok, true, `parseProxyUri must parse type=${transport}: ${parsed.error}`);

      const xr = cfg.toXrayOutbound(parsed.node, 'proxy');
      assert.equal(xr.ok, false, `toXrayOutbound must reject legacy type=${transport} transport`);
      assert.equal(xr.suggestCore, 'mihomo', `toXrayOutbound rejection for type=${transport} must set suggestCore="mihomo"`);
      assert.ok(typeof xr.error === 'string' && xr.error.length > 0);

      const mh = cfg.toMihomoProxy(parsed.node, 'proxy');
      assert.equal(mh.ok, true, `toMihomoProxy must accept type=${transport}: ${mh.error}`);
      assert.equal(mh.proxy.network, transport);
    }

    // TCP with HTTP header obfuscation (type=tcp&headerType=http) must remain supported in Xray.
    const tcpHttp = cfg.parseProxyUri('vless://11111111-2222-3333-4444-555555555555@example.com:80?type=tcp&headerType=http&host=example.com&path=%2F#TcpHttp');
    assert.equal(tcpHttp.ok, true);
    const xrTcpHttp = cfg.toXrayOutbound(tcpHttp.node, 'proxy');
    assert.equal(xrTcpHttp.ok, true, 'type=tcp&headerType=http must stay accepted by toXrayOutbound');
    assert.equal(xrTcpHttp.outbound.streamSettings.network, 'tcp');
    assert.equal(xrTcpHttp.outbound.streamSettings.tcpSettings?.header?.type, 'http');
  });

  test('Wave-2 (#6): extractInputs decodes Base64 subscription blobs and reports Russian errors for WireGuard .conf & unrecognized input', () => {
    const { cfg } = loadAegisCfg();

    // 1. Base64-encoded multi-VLESS subscription blob (standard and URL-safe unpadded)
    const rawBlob = `${SAMPLE_VLESS_REALITY_TCP}\n${SAMPLE_VLESS_XHTTP}`;
    const b64Blob = Buffer.from(rawBlob, 'utf8').toString('base64');
    const dec = cfg.extractInputs(b64Blob);
    assert.equal(dec.nodes.length, 2, `Base64 subscription blob must extract 2 VLESS nodes, got ${dec.nodes.length}`);
    assert.equal(dec.nodes[0].proto, 'vless');
    assert.equal(dec.nodes[0].host, 'vpn.example.com');
    assert.equal(dec.nodes[1].proto, 'vless');
    assert.equal(dec.nodes[1].host, 'xhttp.example.com');
    assert.equal(dec.errors.length, 0);

    const b64UrlBlob = b64Blob.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const decUrl = cfg.extractInputs(b64UrlBlob);
    assert.equal(decUrl.nodes.length, 2, 'Base64url subscription blob without padding must extract 2 VLESS nodes');

    // 2. WireGuard .conf pasted into key field -> non-empty Russian error mentioning WireGuard
    const wgRes = cfg.extractInputs('[Interface]\nPrivateKey = abc');
    assert.equal(wgRes.nodes.length, 0);
    assert.equal(wgRes.subs.length, 0);
    assert.ok(wgRes.errors.length >= 1, 'WireGuard .conf in extractInputs must return a non-empty error');
    const wgMsg = wgRes.errors.map((e) => (typeof e === 'string' ? e : e.reason)).join(' ');
    assert.match(wgMsg, /WireGuard/i, `WireGuard error must mention WireGuard: ${wgMsg}`);
    assert.match(wgMsg, /[А-Яа-яЁё]/, `WireGuard error must be in Russian: ${wgMsg}`);

    // 3. Unrecognized malformed text -> non-empty Russian error (never silent)
    const brokenRes = cfg.extractInputs('random-broken-key');
    assert.equal(brokenRes.nodes.length, 0);
    assert.equal(brokenRes.subs.length, 0);
    assert.ok(brokenRes.errors.length >= 1, 'Unrecognized input in extractInputs must NEVER be silent');
    const brokenMsg = brokenRes.errors.map((e) => (typeof e === 'string' ? e : e.reason)).join(' ');
    assert.ok(brokenMsg.trim().length > 0, 'Unrecognized input error message must be non-empty');
    assert.match(brokenMsg, /[А-Яа-яЁё]/, `Unrecognized input error must be in Russian: ${brokenMsg}`);
  });

  test('Wave-2 (#12): maskSecretSummary(node, "proxy-1") includes tag prefix and safe #remark while never leaking UUID, password, or pbk', () => {
    const { cfg } = loadAegisCfg();

    const SECRET_UUID = '11111111-2222-3333-4444-555555555555';
    const SECRET_PBK = 'PublicKeyReality1234567890';
    const vless = cfg.parseProxyUri(
      `vless://${SECRET_UUID}@vpn.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=a1b2c3d4&fp=chrome&sni=gateway.icloud.com#NL-Main`,
    );
    assert.equal(vless.ok, true);
    const vlessSummary = cfg.maskSecretSummary(vless.node, 'proxy-1');
    assert.ok(vlessSummary.includes('proxy-1'), `maskSecretSummary must include tag prefix "proxy-1": ${vlessSummary}`);
    assert.ok(vlessSummary.includes('NL-Main'), `maskSecretSummary must include safe #remark "NL-Main": ${vlessSummary}`);
    assert.ok(!vlessSummary.includes(SECRET_UUID), `maskSecretSummary leaked UUID: ${vlessSummary}`);
    assert.ok(!vlessSummary.includes('11111111'), `maskSecretSummary leaked UUID fragment: ${vlessSummary}`);
    assert.ok(!vlessSummary.includes(SECRET_PBK), `maskSecretSummary leaked Reality pbk: ${vlessSummary}`);

    const SECRET_PASS = 'SuperSecretTrojan99';
    const trojan = cfg.parseProxyUri(
      `trojan://${SECRET_PASS}@trojan.example.com:443?security=tls&sni=trojan.example.com#FI-Backup`,
    );
    assert.equal(trojan.ok, true);
    const trojanSummary = cfg.maskSecretSummary(trojan.node, 'proxy-2');
    assert.ok(trojanSummary.includes('proxy-2'), `maskSecretSummary must include tag prefix "proxy-2": ${trojanSummary}`);
    assert.ok(trojanSummary.includes('FI-Backup'), `maskSecretSummary must include safe #remark "FI-Backup": ${trojanSummary}`);
    assert.ok(!trojanSummary.includes(SECRET_PASS), `maskSecretSummary leaked Trojan password: ${trojanSummary}`);

    // Remark masquerading as a UUID or credential URI must not leak secrets.
    const uuidRemark = cfg.parseProxyUri(
      `vless://${SECRET_UUID}@vpn.example.com:443?type=tcp&security=reality&pbk=${SECRET_PBK}&sni=example.com#${SECRET_UUID}`,
    );
    assert.equal(uuidRemark.ok, true);
    const sanitized = cfg.maskSecretSummary(uuidRemark.node, 'proxy-1');
    assert.ok(sanitized.includes('proxy-1'));
    assert.ok(!sanitized.includes(SECRET_UUID), `maskSecretSummary must suppress UUID-shaped remark: ${sanitized}`);
    assert.ok(!sanitized.includes(SECRET_PBK), `maskSecretSummary must never leak pbk: ${sanitized}`);
  });

  test('Wave-2 (#77 & #76): Xray v26 flat settings across all 6 protocols, removed allowInsecure warning, public plain VLESS warning, Hy2 pinSHA256 hex normalization, and xkeen-mihomo entwareMark=0', () => {
    const { cfg } = loadAegisCfg();

    // 1. All 6 Xray protocols emit flat settings (no vnext / no servers)
    {
      const vless = cfg.toXrayOutbound(cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node, 'p-vless');
      assert.equal(vless.ok, true);
      assert.equal(vless.outbound.settings.vnext, undefined);
      assert.equal(vless.outbound.settings.address, 'vpn.example.com');
      assert.equal(vless.outbound.settings.port, 443);
      assert.equal(vless.outbound.settings.id, '11111111-2222-3333-4444-555555555555');
      assert.equal(vless.outbound.settings.encryption, 'none');
      assert.equal(vless.outbound.settings.flow, 'xtls-rprx-vision');

      const vmessNode = cfg.parseProxyUri('vmess://66666666-7777-8888-9999-aaaaaaaaaaaa@vmurl.example.com:8443?security=tls&type=tcp&sni=vmurl.example.com#VM').node;
      const vmess = cfg.toXrayOutbound(vmessNode, 'p-vmess');
      assert.equal(vmess.ok, true);
      assert.equal(vmess.outbound.settings.vnext, undefined, 'Xray v26+ VMess must not emit settings.vnext');
      assert.equal(vmess.outbound.settings.address, 'vmurl.example.com');
      assert.equal(vmess.outbound.settings.port, 8443);
      assert.equal(vmess.outbound.settings.id, '66666666-7777-8888-9999-aaaaaaaaaaaa');
      assert.equal(vmess.outbound.settings.security, 'auto');
      assert.equal(vmess.outbound.settings.alterId, undefined, 'Xray v26+ VMess flat settings must not emit alterId');

      const trojan = cfg.toXrayOutbound(cfg.parseProxyUri(SAMPLE_TROJAN).node, 'p-trojan');
      assert.equal(trojan.ok, true);
      assert.equal(trojan.outbound.settings.servers, undefined);
      assert.equal(trojan.outbound.settings.address, 'trojan.example.com');
      assert.equal(trojan.outbound.settings.port, 443);
      assert.equal(trojan.outbound.settings.password, 'SuperSecretTrojan99');

      const ssNode = cfg.parseProxyUri('ss://2022-blake3-aes-256-gcm:serverKeyPart1:userKeyPart2@ss2022.example.com:443#SS').node;
      const ss = cfg.toXrayOutbound(ssNode, 'p-ss');
      assert.equal(ss.ok, true);
      assert.equal(ss.outbound.settings.servers, undefined);
      assert.equal(ss.outbound.settings.address, 'ss2022.example.com');
      assert.equal(ss.outbound.settings.port, 443);
      assert.equal(ss.outbound.settings.method, '2022-blake3-aes-256-gcm');
      assert.equal(ss.outbound.settings.password, 'serverKeyPart1:userKeyPart2');

      const socksAuth = cfg.toXrayOutbound(cfg.parseProxyUri('socks5://alice:s3cr3t@socks.example.com:1080#SocksAuth').node, 'p-socks');
      assert.equal(socksAuth.ok, true);
      assert.equal(socksAuth.outbound.protocol, 'socks');
      assert.equal(socksAuth.outbound.settings.servers, undefined, 'Xray v26+ SOCKS must not emit settings.servers');
      assert.equal(socksAuth.outbound.settings.address, 'socks.example.com');
      assert.equal(socksAuth.outbound.settings.port, 1080);
      assert.equal(socksAuth.outbound.settings.user, 'alice');
      assert.equal(socksAuth.outbound.settings.pass, 's3cr3t');

      const socksAnon = cfg.toXrayOutbound(cfg.parseProxyUri('socks5://socks.example.com:1080#SocksAnon').node, 'p-socks-anon');
      assert.equal(socksAnon.ok, true);
      assert.equal(socksAnon.outbound.settings.servers, undefined);
      assert.equal(socksAnon.outbound.settings.address, 'socks.example.com');
      assert.equal(socksAnon.outbound.settings.port, 1080);
      assert.equal(socksAnon.outbound.settings.user, undefined);
      assert.equal(socksAnon.outbound.settings.pass, undefined);

      const httpAuth = cfg.toXrayOutbound(cfg.parseProxyUri('http://bob:pw99@proxy.example.com:8080#HttpAuth').node, 'p-http');
      assert.equal(httpAuth.ok, true);
      assert.equal(httpAuth.outbound.protocol, 'http');
      assert.equal(httpAuth.outbound.settings.servers, undefined, 'Xray v26+ HTTP must not emit settings.servers');
      assert.equal(httpAuth.outbound.settings.address, 'proxy.example.com');
      assert.equal(httpAuth.outbound.settings.port, 8080);
      assert.equal(httpAuth.outbound.settings.user, 'bob');
      assert.equal(httpAuth.outbound.settings.pass, 'pw99');
    }

    // 2. Xray v26 removed tlsSettings.allowInsecure -> omit and emit Russian warning
    {
      const insecureUri = 'vless://11111111-2222-3333-4444-555555555555@tls.example.com:443?type=ws&security=tls&sni=tls.example.com&allowInsecure=1#InsecureTLS';
      const parsed = cfg.parseProxyUri(insecureUri);
      assert.equal(parsed.ok, true);
      const xr = cfg.toXrayOutbound(parsed.node, 'proxy');
      assert.equal(xr.ok, true);
      assert.equal(
        xr.outbound.streamSettings.tlsSettings.allowInsecure,
        undefined,
        'Xray v26+ must omit removed tlsSettings.allowInsecure',
      );
      assert.ok(Array.isArray(xr.warnings) && xr.warnings.length > 0, 'Omitting allowInsecure in Xray must emit a warning');
      const warnText = xr.warnings.join(' ');
      assert.match(warnText, /allowInsecure/i, `allowInsecure warning should name allowInsecure: ${warnText}`);
      assert.match(warnText, /[А-Яа-яЁё]/, `allowInsecure warning must be in Russian: ${warnText}`);
    }

    // 3. Mihomo Hysteria2 pinSHA256 normalization (sha256/<base64> -> 64-char lowercase hex, colon-hex/64-hex kept, malformed omitted with warning)
    {
      const expectedHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const pinB64 = 'sha256/' + Buffer.from(expectedHex, 'hex').toString('base64');
      const hy2B64 = cfg.parseProxyUri(`hy2://Hy2Pass@hy2.example.com:443?sni=hy2.example.com&pinSHA256=${encodeURIComponent(pinB64)}#PinB64`);
      assert.equal(hy2B64.ok, true);
      const mhB64 = cfg.toMihomoProxy(hy2B64.node, 'hy2-b64');
      assert.equal(mhB64.ok, true);
      assert.equal(mhB64.proxy.fingerprint, expectedHex, 'sha256/<base64> pinSHA256 must normalize to 64-char lowercase hex');

      const pinB64Upper = 'SHA256/' + Buffer.from(expectedHex, 'hex').toString('base64');
      const hy2Upper = cfg.parseProxyUri(`hy2://Hy2Pass@hy2.example.com:443?sni=hy2.example.com&pinSHA256=${encodeURIComponent(pinB64Upper)}#PinUpper`);
      assert.equal(hy2Upper.ok, true);
      assert.equal(cfg.toMihomoProxy(hy2Upper.node, 'hy2-upper').proxy.fingerprint, expectedHex);

      const colonHex = expectedHex.match(/../g).join(':').toUpperCase();
      const hy2Colon = cfg.parseProxyUri(`hy2://Hy2Pass@hy2.example.com:443?sni=hy2.example.com&pinSHA256=${encodeURIComponent(colonHex)}#PinColon`);
      assert.equal(hy2Colon.ok, true);
      const mhColon = cfg.toMihomoProxy(hy2Colon.node, 'hy2-colon');
      assert.equal(mhColon.ok, true);
      assert.equal(
        String(mhColon.proxy.fingerprint || '').replace(/:/g, '').toLowerCase(),
        expectedHex,
        'Colon-separated hex pinSHA256 must remain valid 32-byte hex',
      );

      const hy2Bad = cfg.parseProxyUri('hy2://Hy2Pass@hy2.example.com:443?sni=hy2.example.com&pinSHA256=not-a-valid-pin#PinBad');
      assert.equal(hy2Bad.ok, true);
      const mhBad = cfg.toMihomoProxy(hy2Bad.node, 'hy2-bad');
      assert.equal(mhBad.ok, true);
      assert.equal(mhBad.proxy.fingerprint, undefined, 'Malformed pinSHA256 must be omitted from Mihomo proxy');
      assert.ok(Array.isArray(mhBad.warnings) && mhBad.warnings.length > 0, 'Malformed pinSHA256 must emit a warning');
    }

    // 4. Public unencrypted VLESS (security=none & encryption=none) emits Russian warning in toXrayOutbound
    {
      const plainPublic = cfg.parseProxyUri('vless://11111111-2222-3333-4444-555555555555@public.example.com:80?type=tcp&security=none&encryption=none#PlainPublic');
      assert.equal(plainPublic.ok, true);
      const xr = cfg.toXrayOutbound(plainPublic.node, 'proxy');
      assert.equal(xr.ok, true);
      assert.ok(Array.isArray(xr.warnings) && xr.warnings.length > 0, 'Public unencrypted VLESS must emit a warning in Xray v26+');
      assert.match(xr.warnings.join(' '), /[А-Яа-яЁё]/, `Public unencrypted VLESS warning must be in Russian: ${xr.warnings.join(' ')}`);
    }

    // 5. xkeen-mihomo entwareMark: 0 omits routing-mark while entwareMark: 255 emits routing-mark: 255
    {
      const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
      const builtZero = cfg.buildMihomoConfig({
        flavor: 'xkeen',
        entwareMark: 0,
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      assert.equal(builtZero.ok, true);
      assert.equal(builtZero.config['routing-mark'], undefined, 'xkeen flavor with entwareMark: 0 must omit config["routing-mark"]');
      assert.doesNotMatch(extractTextResult(builtZero), /^routing-mark:/m, 'xkeen YAML with entwareMark: 0 must omit routing-mark');

      const built255 = cfg.buildMihomoConfig({
        flavor: 'xkeen',
        entwareMark: 255,
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      assert.equal(built255.ok, true);
      assert.equal(built255.config['routing-mark'], 255, 'xkeen flavor with entwareMark: 255 must set config["routing-mark"] === 255');
      assert.match(extractTextResult(built255), /^routing-mark:\s*255$/m);
    }
  });

  test('Wave-3 Corner-Case Stress (AegisCfg): messy Telegram dump with emojis, Cyrillic prose, duplicates, IPv6, Punycode IDN, URL-encoded Cyrillic+emoji #remark, SS-2022 & Base64 blob', () => {
    const { cfg } = loadAegisCfg();

    const UUID_1 = '12345678-9abc-4def-8123-456789abcdef';
    const PBK_1 = 'StressRealityPubKey9876543210ABC';
    const SID_1 = 'deadbeef';
    const TROJAN_PASS = 'Tr0j4nStr3ssPass99';
    const SS_SRV_KEY = 'ServerKeyStressA111111111111111111111111111=';
    const SS_USR_KEY = 'UserKeyStressB222222222222222222222222222=';
    const SS_PASS = `${SS_SRV_KEY}:${SS_USR_KEY}`;
    const UUID_4 = 'fedcba98-7654-4321-9876-543210fedcba';

    const KEY_IPV6 = `vless://${UUID_1}@[2001:db8::1]:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${PBK_1}&sid=${SID_1}&fp=chrome&sni=gateway.icloud.com#%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0%20%F0%9F%9A%80`;
    const KEY_IDN = `trojan://${TROJAN_PASS}@xn--80a1acny.xn--p1ai:443?security=tls&sni=xn--80a1acny.xn--p1ai&alpn=h2,http%2F1.1&fp=chrome#%D0%A0%D0%B5%D0%B7%D0%B5%D1%80%D0%B2%20%F0%9F%9B%A1`;
    const KEY_SS2022 = `ss://${b64('2022-blake3-aes-256-gcm:' + SS_PASS)}@ss2022.example.net:8443#SS2022-%D0%A3%D0%B7%D0%B5%D0%BB`;
    const KEY_B64_VLESS = `vless://${UUID_4}@b64node.example.org:443?type=ws&security=tls&path=%2Fws&host=b64node.example.org&sni=b64node.example.org#B64-%D0%9D%D0%BE%D0%B4%D0%B0`;
    const B64_BLOB = b64(`${KEY_IDN}\n${KEY_B64_VLESS}`);

    const messyTelegramDump = [
      'Forwarded from ⚡️ VPN Клуб «Антенка» 🛰',
      'Привет! Держи свежие ключи для роутера — копируй прямо всё сообщение целиком 👇🔥',
      '',
      `1️⃣ Основной IPv6: «${KEY_IPV6}» — работает быстро!`,
      `🔁 Дубль того же ключа в скобках: (${KEY_IPV6}).`,
      `2️⃣ Резерв на РФ-домене: \`${KEY_IDN}\`;`,
      `3️⃣ Shadowsocks 2022 🚀: ${KEY_SS2022}!`,
      `4️⃣ Подписка Base64 📦: ${B64_BLOB}`,
      '',
      '⚠️ Если не открывается — проверь DNS и перезагрузи роутер 🙌',
    ].join('\n');

    const extracted = cfg.extractInputs(messyTelegramDump);
    assert.equal(extracted.errors.length, 0, `Messy Telegram dump should extract cleanly with zero errors: ${JSON.stringify(extracted.errors)}`);
    assert.equal(extracted.subs.length, 0, 'No https:// subscriptions expected in this stress dump');
    assert.equal(extracted.nodes.length, 4, `Expected exactly 4 deduplicated nodes, got ${extracted.nodes.length}`);
    assert.ok(
      extracted.warnings.some((w) => /повторяющ/i.test(w) && w.includes('2')),
      `Expected duplicate-skip warning mentioning 2 skipped duplicates, got: ${JSON.stringify(extracted.warnings)}`,
    );

    const [nIpv6, nIdn, nSs, nB64] = extracted.nodes;
    assert.equal(nIpv6.proto, 'vless');
    assert.equal(nIpv6.host, '2001:db8::1');
    assert.equal(nIpv6.port, 443);
    assert.equal(nIpv6.ipv6, true);
    assert.equal(nIpv6.remark, 'Москва 🚀');
    assert.equal(nIpv6.uuid, UUID_1);
    assert.equal(nIpv6.reality.pbk, PBK_1);

    assert.equal(nIdn.proto, 'trojan');
    assert.equal(nIdn.host, 'xn--80a1acny.xn--p1ai');
    assert.equal(nIdn.port, 443);
    assert.equal(nIdn.ipv6, false);
    assert.equal(nIdn.remark, 'Резерв 🛡');
    assert.equal(nIdn.password, TROJAN_PASS);

    assert.equal(nSs.proto, 'ss');
    assert.equal(nSs.host, 'ss2022.example.net');
    assert.equal(nSs.port, 8443);
    assert.equal(nSs.method, '2022-blake3-aes-256-gcm');
    assert.equal(nSs.password, SS_PASS);
    assert.equal(nSs.remark, 'SS2022-Узел');

    assert.equal(nB64.proto, 'vless');
    assert.equal(nB64.host, 'b64node.example.org');
    assert.equal(nB64.port, 443);
    assert.equal(nB64.net, 'ws');
    assert.equal(nB64.security, 'tls');
    assert.equal(nB64.remark, 'B64-Нода');

    // Secret-free maskSecretSummary across all 4 nodes
    const allSecrets = [
      UUID_1, UUID_1.slice(0, 8), PBK_1, SID_1,
      TROJAN_PASS, SS_PASS, SS_SRV_KEY, SS_USR_KEY,
      UUID_4, UUID_4.slice(0, 8),
    ];
    const summaries = extracted.nodes.map((node, i) => cfg.maskSecretSummary(node, `proxy-${i + 1}`));
    assert.ok(summaries[0].includes('proxy-1') && summaries[0].includes('Москва 🚀') && summaries[0].includes('[2001:db8::1]:443'), `Unexpected IPv6 summary: ${summaries[0]}`);
    assert.ok(summaries[1].includes('proxy-2') && summaries[1].includes('Резерв 🛡') && summaries[1].includes('xn--80a1acny.xn--p1ai:443'), `Unexpected IDN summary: ${summaries[1]}`);
    assert.ok(summaries[2].includes('proxy-3') && summaries[2].includes('SS2022-Узел') && summaries[2].includes('2022-blake3-aes-256-gcm'), `Unexpected SS-2022 summary: ${summaries[2]}`);
    assert.ok(summaries[3].includes('proxy-4') && summaries[3].includes('B64-Нода') && summaries[3].includes('b64node.example.org:443'), `Unexpected Base64 node summary: ${summaries[3]}`);
    for (const s of summaries) {
      for (const sec of allSecrets) {
        assert.ok(!s.includes(sec), `maskSecretSummary leaked secret "${sec}": ${s}`);
      }
    }

    // Clean Xray JSON generation (XKeen 7-file modular bundle in unconditional tidy order + standalone Xray client)
    const xkeenBuilt = cfg.buildXkeenFiles({
      nodes: extracted.nodes,
      subs: extracted.subs,
      lists: ['yandex', 'whitelist'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      entwareMark: 255,
    });
    assert.equal(xkeenBuilt.ok, true);
    const xkFiles = extractFileMap(xkeenBuilt);
    assert.deepEqual(
      [...xkFiles.keys()],
      [
        '00_observatory.json',
        '02_dns.json',
        '03_inbounds.json',
        '04_outbounds.json',
        '05_routing.json',
        'xkeen.json',
        'aegis-xkeen-update.sh',
      ],
    );
    for (const [fname, body] of xkFiles.entries()) {
      if (fname.endsWith('.json')) {
        assert.doesNotThrow(() => JSON.parse(body), `${fname} must be valid JSON`);
      }
    }
    const obJson = JSON.parse(xkFiles.get('04_outbounds.json'));
    const proxyObs = obJson.outbounds.filter((o) => o.tag.startsWith('proxy-'));
    assert.equal(proxyObs.length, 4, '04_outbounds.json must contain all 4 deduplicated proxy outbounds');
    for (const po of proxyObs) {
      assert.equal(po.settings.vnext, undefined, `${po.tag} must use Xray v26 flat settings (no vnext)`);
      assert.equal(po.settings.servers, undefined, `${po.tag} must use Xray v26 flat settings (no servers)`);
      assert.equal(po.streamSettings.sockopt.mark, 255, `${po.tag} must carry entwareMark 255`);
    }
    assert.equal(proxyObs[0].settings.address, '2001:db8::1');
    assert.equal(proxyObs[1].settings.address, 'xn--80a1acny.xn--p1ai');
    assert.equal(proxyObs[2].settings.method, '2022-blake3-aes-256-gcm');
    assert.equal(proxyObs[2].settings.password, SS_PASS);
    assert.equal(proxyObs[3].settings.address, 'b64node.example.org');

    const xrayClient = cfg.buildXrayClientConfig({
      nodes: extracted.nodes,
      lists: ['yandex', 'whitelist'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
    });
    assert.equal(xrayClient.ok, true);
    const xcJson = JSON.parse(extractTextResult(xrayClient));
    assert.ok(xcJson.observatory && Array.isArray(xcJson.routing.balancers));
    assert.equal(xcJson.outbounds.filter((o) => o.tag.startsWith('proxy-')).length, 4);

    // Clean Mihomo YAML generation (client + xkeen flavors)
    for (const flavor of ['client', 'xkeen']) {
      const mhBuilt = cfg.buildMihomoConfig({
        flavor,
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists: ['yandex', 'whitelist'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        entwareMark: flavor === 'xkeen' ? 255 : 0,
      });
      assert.equal(mhBuilt.ok, true, `buildMihomoConfig (${flavor}) must succeed`);
      assert.equal(mhBuilt.hasProxies, true);
      assert.equal(mhBuilt.validNodes.length, 4);
      assert.equal(mhBuilt.config.proxies.length, 4);
      const yaml = extractTextResult(mhBuilt);
      assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(yaml), `${flavor} YAML must not contain raw control characters`);
      assert.doesNotMatch(yaml, /:\s*(?:undefined|NaN)\s*$/m, `${flavor} YAML must not emit undefined/NaN scalars`);
      assert.ok(yaml.includes('"2001:db8::1"'), `${flavor} YAML must quote IPv6 address`);
      assert.ok(yaml.includes('xn--80a1acny.xn--p1ai'), `${flavor} YAML must include Punycode IDN host`);
      assert.ok(yaml.includes('2022-blake3-aes-256-gcm'), `${flavor} YAML must include SS-2022 cipher`);
      assert.ok(yaml.includes(`"${SS_PASS}"`), `${flavor} YAML must quote SS-2022 colon password`);
      assert.ok(yaml.includes('b64node.example.org'), `${flavor} YAML must include decoded Base64 node`);
      assert.ok(yaml.includes('"Москва 🚀"'), `${flavor} YAML must cleanly quote Cyrillic+emoji proxy name`);
      assert.ok(yaml.includes('respect-rules: true') && yaml.includes('proxy-server-nameserver:') && yaml.includes('MATCH,PROXY'));
    }
  });

  test('Wave-4: buildXkeenInbounds, buildXkeenConfigJson & buildXkeenFiles across hybrid / tproxy / redirect modes', () => {
    const { cfg } = loadAegisCfg();
    const plain = (v) => JSON.parse(JSON.stringify(v));
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const trojanNode = cfg.parseProxyUri(SAMPLE_TROJAN).node;

    // 1. Direct buildXkeenInbounds assertions across all 3 modes (+ default/unknown fallback to hybrid)
    const hybridInb = plain(cfg.buildXkeenInbounds('hybrid'));
    assert.deepEqual(plain(cfg.buildXkeenInbounds()), hybridInb, 'Default buildXkeenInbounds() must equal hybrid');
    assert.deepEqual(plain(cfg.buildXkeenInbounds('unknown')), hybridInb, 'Unknown mode must fall back to hybrid');
    assert.equal(hybridInb.inbounds.length, 4, 'hybrid mode must emit 4 tunnel inbounds');
    assert.deepEqual(
      hybridInb.inbounds.map((i) => i.tag),
      ['redirect', 'tproxy', 'force-proxy-redirect', 'force-proxy-tproxy'],
    );
    for (const ib of hybridInb.inbounds) {
      assert.equal(ib.protocol, 'tunnel', `XKeen inbound ${ib.tag} must use modern protocol: "tunnel"`);
      assert.equal(ib.settings.followRedirect, true, `XKeen inbound ${ib.tag} must set followRedirect: true`);
    }
    assert.equal(hybridInb.inbounds[0].port, 1181);
    assert.equal(hybridInb.inbounds[0].settings.allowedNetwork, 'tcp');
    assert.equal(hybridInb.inbounds[0].streamSettings, undefined);
    assert.equal(hybridInb.inbounds[1].port, 1181);
    assert.equal(hybridInb.inbounds[1].settings.allowedNetwork, 'udp');
    assert.equal(hybridInb.inbounds[1].streamSettings.sockopt.tproxy, 'tproxy');
    assert.equal(hybridInb.inbounds[2].port, 1191);
    assert.equal(hybridInb.inbounds[2].settings.allowedNetwork, 'tcp');
    assert.equal(hybridInb.inbounds[3].port, 1191);
    assert.equal(hybridInb.inbounds[3].settings.allowedNetwork, 'udp');
    assert.equal(hybridInb.inbounds[3].streamSettings.sockopt.tproxy, 'tproxy');

    const tproxyInb = plain(cfg.buildXkeenInbounds('tproxy'));
    assert.equal(tproxyInb.inbounds.length, 2, 'tproxy mode must emit 2 tunnel inbounds');
    assert.deepEqual(tproxyInb.inbounds.map((i) => i.tag), ['tproxy', 'force-proxy-tproxy']);
    for (const ib of tproxyInb.inbounds) {
      assert.equal(ib.protocol, 'tunnel');
      assert.equal(ib.settings.allowedNetwork, 'tcp,udp');
      assert.equal(ib.settings.followRedirect, true);
      assert.equal(ib.streamSettings.sockopt.tproxy, 'tproxy');
    }
    assert.deepEqual(tproxyInb.inbounds[0].sniffing.destOverride, ['http', 'tls', 'quic']);

    const redirectInb = plain(cfg.buildXkeenInbounds('redirect'));
    assert.equal(redirectInb.inbounds.length, 2, 'redirect mode must emit 2 tunnel inbounds');
    assert.deepEqual(redirectInb.inbounds.map((i) => i.tag), ['redirect', 'force-proxy-redirect']);
    for (const ib of redirectInb.inbounds) {
      assert.equal(ib.protocol, 'tunnel');
      assert.equal(ib.settings.allowedNetwork, 'tcp');
      assert.equal(ib.settings.followRedirect, true);
      assert.equal(ib.streamSettings, undefined, 'redirect inbound must NOT set tproxy sockopt');
    }
    assert.deepEqual(redirectInb.inbounds[0].sniffing.destOverride, ['http', 'tls']);

    // 2. buildXkeenConfigJson structure & geodata URLs (#128 B1: root "xkeen" wrapper)
    const xkCfgJson = JSON.parse(cfg.buildXkeenConfigJson({ pubBase: RAW_PREFIX }));
    assert.equal(xkCfgJson.xray, undefined, 'xkeen.json must wrap config under root "xkeen", not top-level "xray"');
    assert.deepEqual(Object.keys(xkCfgJson), ['xkeen'], 'xkeen.json must have exact single root key "xkeen"');
    assert.equal(xkCfgJson.xkeen.retries_download, 3);
    assert.equal(xkCfgJson.xkeen.retry_delay_download, 5);
    assert.equal(xkCfgJson.xkeen.xray.geofile_update, true);
    assert.equal(xkCfgJson.xkeen.xray.geodata.length, 2);
    assert.deepEqual(xkCfgJson.xkeen.xray.geodata, [
      { file: 'aegis-ip.dat', url: RAW_PREFIX + 'xray/aegis-ip.dat' },
      { file: 'aegis-site.dat', url: RAW_PREFIX + 'xray/aegis-site.dat' },
    ]);

    // 3. buildXkeenFiles across all 3 modes: 03_inbounds.json + matching 05_routing.json inboundTags + xkeen.json
    const modeExpectations = [
      { mode: 'hybrid', forceTags: ['force-proxy-redirect', 'force-proxy-tproxy'], catchTags: ['redirect', 'tproxy'], inbCount: 4 },
      { mode: 'tproxy', forceTags: ['force-proxy-tproxy'], catchTags: ['tproxy'], inbCount: 2 },
      { mode: 'redirect', forceTags: ['force-proxy-redirect'], catchTags: ['redirect'], inbCount: 2 },
    ];
    for (const spec of modeExpectations) {
      const built = cfg.buildXkeenFiles({
        nodes: [vlessNode, trojanNode],
        lists: ['yandex', 'ru-services', 'vk', 'whitelist'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        inboundMode: spec.mode,
        pubBase: RAW_PREFIX,
      });
      assert.equal(built.ok, true);
      assert.equal(built.inboundMode, spec.mode);
      const files = extractFileMap(built);
      assert.deepEqual(
        [...files.keys()],
        ['00_observatory.json', '02_dns.json', '03_inbounds.json', '04_outbounds.json', '05_routing.json', 'xkeen.json', 'aegis-xkeen-update.sh'],
        `XKeen ${spec.mode} multi-key must emit 7 files in tidy order`,
      );
      const inb = JSON.parse(files.get('03_inbounds.json'));
      assert.equal(inb.inbounds.length, spec.inbCount);
      assert.deepEqual(inb, plain(cfg.buildXkeenInbounds(spec.mode)));

      const rt = JSON.parse(files.get('05_routing.json'));
      assert.deepEqual(rt.routing.rules[0].inboundTag, spec.forceTags, `${spec.mode} Rule 1 must match DSCP 61 force-proxy tags`);
      assert.equal(rt.routing.rules[0].balancerTag, 'proxy-pool');
      assert.deepEqual(rt.routing.rules.at(-1).inboundTag, spec.catchTags, `${spec.mode} catch-all rule must match inbound tags`);
      assert.equal(rt.routing.rules.at(-1).balancerTag, 'proxy-pool');

      const xkJson = JSON.parse(files.get('xkeen.json'));
      assert.equal(xkJson.xray, undefined, 'buildXkeenFiles xkeen.json must wrap config under root "xkeen", not top-level "xray"');
      assert.equal(xkJson.xkeen.retries_download, 3);
      assert.equal(xkJson.xkeen.retry_delay_download, 5);
      assert.equal(xkJson.xkeen.xray.geofile_update, true);
      assert.equal(xkJson.xkeen.xray.geodata.length, 2);
      assert.ok(xkJson.xkeen.xray.geodata.some((g) => g.file === 'aegis-ip.dat' && g.url === RAW_PREFIX + 'xray/aegis-ip.dat'));
      assert.ok(xkJson.xkeen.xray.geodata.some((g) => g.file === 'aegis-site.dat' && g.url === RAW_PREFIX + 'xray/aegis-site.dat'));
      assert.ok(
        files.get('aegis-xkeen-update.sh').includes('https://*|http://127.0.0.1:*)'),
        'aegis-xkeen-update.sh must permit loopback http://127.0.0.1: AEGIS_BASE alongside https://',
      );
    }

    // 4. Starter/empty #fe (0 nodes, ext mode) -> exact 5 files; inlineData omits xkeen.json & updater while keeping 03_inbounds.json
    const starter = cfg.buildXkeenFiles({
      nodes: [],
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
    });
    assert.equal(starter.ok, true);
    assert.deepEqual(
      [...extractFileMap(starter).keys()],
      ['02_dns.json', '03_inbounds.json', '05_routing.json', 'xkeen.json', 'aegis-xkeen-update.sh'],
    );

    const inlineBuilt = cfg.buildXkeenFiles({
      nodes: [vlessNode],
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      inboundMode: 'tproxy',
      inlineData: { domains: ['domain:yandex.ru'], ips: ['77.88.0.0/18'] },
    });
    assert.equal(inlineBuilt.ok, true);
    const inlineFiles = extractFileMap(inlineBuilt);
    assert.deepEqual([...inlineFiles.keys()], ['02_dns.json', '03_inbounds.json', '04_outbounds.json', '05_routing.json']);
  });

  test('Wave-4: buildOpenWrtXrayFiles (tproxy / hybrid / socks, multi-key balancer, aegis-openwrt-update.sh & incompatible key suggestCore)', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const trojanNode = cfg.parseProxyUri(SAMPLE_TROJAN).node;
    const hy2Node = cfg.parseProxyUri(SAMPLE_HY2).node;

    // 1. Default tproxy mode (single key)
    const tp = cfg.buildOpenWrtXrayFiles({
      nodes: [vlessNode],
      lists: ['yandex', 'whitelist'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      pubBase: RAW_PREFIX,
    });
    assert.equal(tp.ok, true);
    assert.equal(tp.inboundMode, 'tproxy');
    const tpFiles = extractFileMap(tp);
    assert.deepEqual([...tpFiles.keys()], ['config.json', 'aegis-openwrt-update.sh']);
    assert.equal(tp.files[0].path, '/etc/xray/config.json');
    assert.equal(tp.files[1].path, '/usr/bin/aegis-openwrt-update.sh');

    const tpCfg = JSON.parse(tpFiles.get('config.json'));
    assert.equal(tpCfg.inbounds.length, 1);
    assert.equal(tpCfg.inbounds[0].tag, 'tproxy');
    assert.equal(tpCfg.inbounds[0].port, 1181);
    assert.equal(tpCfg.inbounds[0].protocol, 'tunnel');
    assert.equal(tpCfg.inbounds[0].settings.allowedNetwork, 'tcp,udp');
    assert.equal(tpCfg.inbounds[0].streamSettings.sockopt.tproxy, 'tproxy');
    assert.equal(tpCfg.outbounds[0].streamSettings.sockopt.mark, 255, 'OpenWrt tproxy must default to fwmark 255 on proxy outbound');
    const tpDirect = tpCfg.outbounds.find((o) => o.tag === 'direct');
    assert.equal(tpDirect.streamSettings.sockopt.mark, 255, 'OpenWrt tproxy must default to fwmark 255 on direct outbound');
    assert.deepEqual(tpCfg.routing.rules.at(-1).inboundTag, ['tproxy']);
    assert.equal(tpCfg.routing.rules.at(-1).outboundTag, 'proxy');
    assert.ok(tpCfg.routing.rules.some((r) => Array.isArray(r.ip) && r.ip.includes('77.88.8.8') && r.outboundTag === 'direct'));

    // Verify aegis-openwrt-update.sh contents (uclient-fetch/curl fallback, .sha256 verify, xray run -test rollback, service reload)
    const sh = tpFiles.get('aegis-openwrt-update.sh');
    assert.ok(sh.startsWith('#!/bin/sh'), 'aegis-openwrt-update.sh must be POSIX /bin/sh');
    assert.ok(sh.includes('https://*|http://127.0.0.1:*)'), 'OpenWrt updater must permit loopback http://127.0.0.1: AEGIS_BASE alongside https://');
    assert.ok(sh.includes('uclient-fetch') && sh.includes('curl') && sh.includes('wget'), 'OpenWrt updater must support curl/uclient-fetch/wget fallback');
    assert.ok(sh.includes('.sha256') && sh.includes('sha256sum') && sh.includes('-eq 64'), 'OpenWrt updater must enforce strict 64-hex .sha256 verification');
    assert.ok(sh.includes('XRAY_LOCATION_ASSET="$dir" xray run -test -c /etc/xray/config.json'), 'OpenWrt updater must validate config before restart');
    assert.ok(sh.includes('for svc in xray passwall2 passwall;'), 'OpenWrt updater must restart active xray/passwall2/passwall service');

    // 2. Hybrid mode + multi-key balancer (observatory + leastPing)
    const hyb = cfg.buildOpenWrtXrayFiles({
      nodes: [vlessNode, trojanNode],
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'gg',
      dnsProviders: TEST_DNS_PROVIDERS,
      inboundMode: 'hybrid',
    });
    assert.equal(hyb.ok, true);
    assert.equal(hyb.inboundMode, 'hybrid');
    const hybCfg = JSON.parse(hyb.byName['config.json']);
    assert.deepEqual(hybCfg.inbounds.map((i) => i.tag), ['redirect', 'tproxy']);
    assert.equal(hybCfg.inbounds[0].settings.allowedNetwork, 'tcp');
    assert.equal(hybCfg.inbounds[1].settings.allowedNetwork, 'udp');
    assert.equal(hybCfg.inbounds[1].streamSettings.sockopt.tproxy, 'tproxy');
    assert.ok(hybCfg.observatory && hybCfg.observatory.subjectSelector.includes('proxy-'), 'Multi-key OpenWrt Xray must include observatory');
    assert.equal(hybCfg.routing.balancers[0].tag, 'proxy-pool');
    assert.equal(hybCfg.routing.balancers[0].strategy.type, 'leastPing');
    assert.deepEqual(hybCfg.routing.rules.at(-1).inboundTag, ['redirect', 'tproxy']);
    assert.equal(hybCfg.routing.rules.at(-1).balancerTag, 'proxy-pool');
    assert.equal(hybCfg.outbounds.filter((o) => o.tag.startsWith('proxy-')).length, 2);

    // 3. SOCKS5 + HTTP mode (0.0.0.0:10808 + 0.0.0.0:10809, no mark) + inlineData omits updater
    const sk = cfg.buildOpenWrtXrayFiles({
      nodes: [vlessNode],
      lists: ['vk'],
      act: 'block',
      dom: true,
      ip: false,
      dns: 'off',
      inboundMode: 'socks',
      inlineData: { domains: ['domain:vk.com'], ips: [] },
    });
    assert.equal(sk.ok, true);
    assert.deepEqual([...extractFileMap(sk).keys()], ['config.json'], 'inlineData must omit aegis-openwrt-update.sh');
    const skCfg = JSON.parse(sk.byName['config.json']);
    assert.equal(skCfg.dns, undefined, 'dns="off" must omit dns object');
    assert.equal(skCfg.inbounds.length, 2);
    assert.equal(skCfg.inbounds[0].protocol, 'socks');
    assert.equal(skCfg.inbounds[0].listen, '0.0.0.0');
    assert.equal(skCfg.inbounds[0].port, 10808);
    assert.equal(skCfg.inbounds[1].protocol, 'http');
    assert.equal(skCfg.inbounds[1].listen, '0.0.0.0');
    assert.equal(skCfg.inbounds[1].port, 10809);
    assert.equal(skCfg.outbounds[0].streamSettings.sockopt, undefined, 'socks mode must default to mark=0');
    assert.equal(skCfg.routing.rules.at(-1).network, 'tcp,udp');

    // 4. Incompatible keys (hy2:// and https:// sub) rejected with suggestCore: 'mihomo'
    const badHy2 = cfg.buildOpenWrtXrayFiles({ nodes: [hy2Node], lists: ['yandex'] });
    assert.equal(badHy2.ok, false);
    assert.equal(badHy2.suggestCore, 'mihomo');
    assert.equal(badHy2.files.length, 0);
    assert.ok(badHy2.errors.length >= 1);

    const badSub = cfg.buildOpenWrtXrayFiles({ nodes: [], subs: [SAMPLE_SUB_URL], lists: ['yandex'] });
    assert.equal(badSub.ok, false);
    assert.equal(badSub.suggestCore, 'mihomo');
    assert.equal(badSub.files.length, 0);
    assert.ok(badSub.errors.some((e) => /подписок/i.test(e)));
  });

  test('Wave-4: buildV2rayARules (ext & inline 16-item chunks, quoted IPv6 CIDRs, Yandex DNS, OpenWrt & Linux aegis-v2raya-update.sh)', () => {
    const { cfg } = loadAegisCfg();

    // 1. ext mode on OpenWrt (direct + dns=cf -> includes Yandex DNS 77.88.8.8/32)
    const extOwrt = cfg.buildV2rayARules({
      lists: ['yandex', 'ru-services', 'vk', 'whitelist'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      mode: 'ext',
      platform: 'openwrt',
      pubBase: RAW_PREFIX,
    });
    assert.equal(extOwrt.ok, true);
    assert.equal(extOwrt.filename, 'aegis-routinga.txt');
    assert.equal(extOwrt.mode, 'ext');
    assert.equal(extOwrt.updaterFilename, 'aegis-v2raya-update.sh');
    assert.equal(extOwrt.updaterPath, '/usr/bin/aegis-v2raya-update.sh');
    assert.ok(extOwrt.content.includes('default: proxy'), 'RoutingA must include default: proxy');
    assert.ok(extOwrt.content.includes('ip("fc00::/7", "fe80::/10", "::1/128") -> direct'), 'RoutingA must quote IPv6 LAN CIDRs');
    assert.ok(extOwrt.content.includes('ip("77.88.8.8/32", "77.88.8.1/32") -> direct'), 'direct + dns!=off must include Yandex DNS');
    assert.ok(
      extOwrt.content.includes('domain(ext:"aegis-site.dat:yandex", ext:"aegis-site.dat:ru-services", ext:"aegis-site.dat:vk", ext:"aegis-site.dat:whitelist") -> direct'),
      `ext domain rule mismatch: ${extOwrt.content}`,
    );
    assert.ok(
      extOwrt.content.includes('ip(ext:"aegis-ip.dat:yandex", ext:"aegis-ip.dat:ru-services", ext:"aegis-ip.dat:vk", ext:"aegis-ip.dat:whitelist") -> direct'),
      `ext ip rule mismatch: ${extOwrt.content}`,
    );
    assert.ok(extOwrt.updaterContent.startsWith('#!/bin/sh'));
    assert.ok(extOwrt.updaterContent.includes('/etc/init.d/v2raya') && extOwrt.updaterContent.includes('uclient-fetch') && extOwrt.updaterContent.includes('.sha256'));

    // 2. inline mode on Linux with 20 domains & 19 IPs (incl. IPv6 CIDRs & duplicates -> 16-item chunks, quoted IPv6, Linux updater)
    const manyDomains = [];
    for (let i = 1; i <= 20; i++) manyDomains.push(`+.site${i}.ru`);
    manyDomains.push('+.site1.ru', 'full:exact.example.ru'); // 1 dup + 1 full: -> 21 unique domains (16 + 5)
    const manyIps = [];
    for (let i = 1; i <= 16; i++) manyIps.push(`77.88.${i}.0/24`);
    manyIps.push('2a02:6b8::/32', '2a00:1fa0::/32', '77.88.55.242', '2a02:6b8::1'); // +4 -> 20 unique IPs (16 + 4)

    const inlLinux = cfg.buildV2rayARules({
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      mode: 'inline',
      platform: 'linux',
      inlineData: { domains: manyDomains, ips: manyIps },
    });
    assert.equal(inlLinux.ok, true);
    assert.equal(inlLinux.mode, 'inline');
    assert.equal(inlLinux.updaterPath, '/usr/local/bin/aegis-v2raya-update.sh');
    assert.ok(inlLinux.updaterContent.includes('/usr/local/share/xray') && inlLinux.updaterContent.includes('systemctl restart v2raya'));

    const domLines = inlLinux.content.split('\n').filter((l) => l.startsWith('domain('));
    assert.equal(domLines.length, 2, `21 unique domains must split into 2 chunks (16 + 5), got ${domLines.length}`);
    assert.equal(domLines[0].split(',').length, 16, 'First domain chunk must contain exactly 16 items');
    assert.equal(domLines[1].split(',').length, 5, 'Second domain chunk must contain 5 items');
    assert.ok(domLines[1].includes('full: exact.example.ru'));
    assert.ok(!inlLinux.content.includes('+.site1.ru'), 'Inline RoutingA must strip +. prefix');

    const ipLines = inlLinux.content.split('\n').filter((l) => l.startsWith('ip('));
    // 2 LAN lines + 1 Yandex DNS direct line + 1 remote DNS proxy line (S5) + 2 inline IP chunks (16 + 4) = 6 ip(...) lines
    assert.equal(ipLines.length, 6, `Expected 6 ip(...) lines (2 LAN + 1 domestic DNS + 1 remote DNS + 2 inline chunks), got ${ipLines.length}`);
    assert.ok(ipLines[3].includes('"1.1.1.1/32"') && ipLines[3].endsWith('-> proxy'), `Remote DNS line must precede inline IP chunks: ${ipLines[3]}`);
    assert.equal(ipLines[4].split(',').length, 16, 'First inline IP chunk must contain exactly 16 items');
    assert.equal(ipLines[5].split(',').length, 4, 'Second inline IP chunk must contain 4 items');
    assert.ok(ipLines[5].includes('"2a02:6b8::/32"') && ipLines[5].includes('"2a00:1fa0::/32"'), 'IPv6 CIDRs must be double-quoted');
    assert.ok(ipLines[5].includes('"77.88.55.242/32"') && ipLines[5].includes('"2a02:6b8::1/128"'), 'Bare IPv4/IPv6 must be normalized to /32 and /128');

    // 3. block / dns='off' omits Yandex DNS 77.88.8.8/32 direct line
    const blk = cfg.buildV2rayARules({ lists: ['vk'], act: 'block', dns: 'cf', mode: 'ext' });
    assert.ok(!blk.content.includes('77.88.8.8/32'), 'act="block" must NOT emit Yandex DNS direct rule');
    assert.ok(blk.content.includes('domain(ext:"aegis-site.dat:vk") -> block'));
    const noDns = cfg.buildV2rayARules({ lists: ['yandex'], act: 'direct', dns: 'off', mode: 'ext' });
    assert.ok(!noDns.content.includes('77.88.8.8/32'), 'dns="off" must NOT emit Yandex DNS direct rule');

    // 4. keyword: and contains: domain prefixes map to RoutingA "contains: " (#128 N1)
    const kwRes = cfg.buildV2rayARules({
      mode: 'inline',
      inlineData: { domains: ['keyword:ya', 'contains:vk'], ips: [] },
    });
    assert.equal(kwRes.ok, true);
    assert.ok(
      kwRes.content.includes('domain(contains: ya, contains: vk) -> direct'),
      `buildV2rayARules must map keyword:/contains: to "contains: ", got:\n${kwRes.content}`,
    );
    assert.ok(!kwRes.content.includes('keyword:'), 'RoutingA output must never emit invalid "keyword:" matcher');
  });

  test('Wave-4: toSingBoxOutbound & buildSingBoxConfig (all 8 protocols, Vision UDP443, XHTTP/sub rejections, combined .srs, modern 1.14 DNS & actions)', () => {
    const { cfg } = loadAegisCfg();

    const SAMPLE_VLESS_UDP443 =
      'vless://11111111-2222-3333-4444-555555555555@v443.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision-udp443&pbk=PublicKeyReality1234567890&sid=cafe&fp=chrome&sni=gateway.icloud.com#VisionUDP443';
    const SAMPLE_VMESS =
      'vmess://' + b64(JSON.stringify({ v: '2', ps: 'VMessWS', add: 'vmess.example.com', port: '443', id: '22222222-3333-4444-5555-666666666666', aid: '0', scy: 'auto', net: 'ws', path: '/vm', host: 'cdn.vm.example.com', tls: 'tls', sni: 'vmess.example.com' }));
    const SAMPLE_SS =
      'ss://' + b64('chacha20-ietf-poly1305:SsPass123') + '@ss.example.com:8388#SSNode';
    const SAMPLE_HY2_PORTS =
      'hy2://Hy2SecretPass99@hy2.example.com:8443?sni=hy2.example.com&mport=20000-20010,25000&obfs=salamander&obfs-password=ObfsSecret77#HY2Ports';
    const SAMPLE_SOCKS5 = 'socks5://suser:spass@socks.example.com:1080#SocksNode';
    const SAMPLE_HTTP = 'http://huser:hpass@http.example.com:8080#HttpNode';

    // 1. All 8 protocols convert cleanly via toSingBoxOutbound
    const vlessReality = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node, 'proxy');
    assert.equal(vlessReality.ok, true);
    assert.equal(vlessReality.outbound.type, 'vless');
    assert.equal(vlessReality.outbound.flow, 'xtls-rprx-vision');
    assert.equal(vlessReality.outbound.tls.reality.enabled, true);
    assert.equal(vlessReality.outbound.tls.reality.public_key, 'PublicKeyReality1234567890');
    assert.equal(vlessReality.outbound.tls.reality.short_id, 'a1b2c3d4');
    assert.equal(vlessReality.outbound.tls.utls.fingerprint, 'chrome');

    // Vision UDP443 normalizes to xtls-rprx-vision with warning
    const vlessUdp443 = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_VLESS_UDP443).node, 'proxy');
    assert.equal(vlessUdp443.ok, true);
    assert.equal(vlessUdp443.outbound.flow, 'xtls-rprx-vision');
    assert.ok(vlessUdp443.warnings.some((w) => /udp443/i.test(w)), 'xtls-rprx-vision-udp443 must emit normalization warning');

    const vmessOb = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_VMESS).node, 'p-vmess');
    assert.equal(vmessOb.ok, true);
    assert.equal(vmessOb.outbound.type, 'vmess');
    assert.equal(vmessOb.outbound.transport.type, 'ws');
    assert.equal(vmessOb.outbound.transport.headers.Host, 'cdn.vm.example.com');

    const trojanOb = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_TROJAN).node, 'p-trojan');
    assert.equal(trojanOb.ok, true);
    assert.equal(trojanOb.outbound.type, 'trojan');
    assert.equal(trojanOb.outbound.password, 'SuperSecretTrojan99');
    assert.equal(trojanOb.outbound.tls.enabled, true);

    const ssOb = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_SS).node, 'p-ss');
    assert.equal(ssOb.ok, true);
    assert.equal(ssOb.outbound.type, 'shadowsocks');
    assert.equal(ssOb.outbound.method, 'chacha20-ietf-poly1305');

    const hy2Ob = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_HY2_PORTS).node, 'p-hy2');
    assert.equal(hy2Ob.ok, true);
    assert.equal(hy2Ob.outbound.type, 'hysteria2');
    assert.deepEqual([...hy2Ob.outbound.server_ports], ['20000:20010', '25000:25000']);
    assert.deepEqual(JSON.parse(JSON.stringify(hy2Ob.outbound.obfs)), { type: 'salamander', password: 'ObfsSecret77' });
    assert.equal(hy2Ob.outbound.tls.enabled, true);

    const tuicOb = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_TUIC).node, 'p-tuic');
    assert.equal(tuicOb.ok, true);
    assert.equal(tuicOb.outbound.type, 'tuic');
    assert.equal(tuicOb.outbound.congestion_control, 'bbr');
    assert.equal(tuicOb.outbound.udp_relay_mode, 'native');
    assert.ok(tuicOb.outbound.tls.alpn.includes('h3'));

    const socksOb = cfg.toSingBoxOutbound(cfg.parseProxyUri(SAMPLE_SOCKS5).node, 'p-socks');
    assert.equal(socksOb.ok, true);
    assert.equal(socksOb.outbound.type, 'socks');
    assert.equal(socksOb.outbound.version, '5');
    assert.equal(socksOb.outbound.username, 'suser');

    const parsedHttp = cfg.parseProxyUri(SAMPLE_HTTP);
    assert.equal(parsedHttp.ok, true);
    const httpOb = cfg.toSingBoxOutbound(parsedHttp.node, 'p-http');
    assert.equal(httpOb.ok, true);
    assert.equal(httpOb.outbound.type, 'http');
    assert.equal(httpOb.outbound.server_port, 8080);
    assert.equal(httpOb.outbound.username, 'huser');
    assert.equal(httpOb.outbound.password, 'hpass');
    const httpTlsOb = cfg.toSingBoxOutbound(Object.assign({}, parsedHttp.node, { security: 'tls', sni: 'http.example.com' }), 'p-https');
    assert.equal(httpTlsOb.ok, true);
    assert.equal(httpTlsOb.outbound.tls.enabled, true);

    // 2. XHTTP -> suggestCore: 'xray'; https:// sub -> suggestCore: 'mihomo'
    const badXhttp = cfg.buildSingBoxConfig({
      nodes: [cfg.parseProxyUri(SAMPLE_VLESS_XHTTP).node],
      lists: ['yandex'],
    });
    assert.equal(badXhttp.ok, false);
    assert.equal(badXhttp.suggestCore, 'xray');
    assert.ok(badXhttp.errors.some((e) => /Xray/i.test(e)));

    const badSub = cfg.buildSingBoxConfig({
      nodes: [],
      subs: [SAMPLE_SUB_URL],
      lists: ['yandex'],
    });
    assert.equal(badSub.ok, false);
    assert.equal(badSub.suggestCore, 'mihomo');
    assert.ok(badSub.errors.some((e) => /mihomo/i.test(e)));

    // 3. Combined runet (4 lists) -> 2 binary .srs URLs + modern sing-box 1.14 typed DNS, default_domain_resolver, actions, zero legacy block/dns outbounds
    const runetSb = cfg.buildSingBoxConfig({
      flavor: 'openwrt',
      openwrtTun: true,
      nodes: [cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node, cfg.parseProxyUri(SAMPLE_HY2_PORTS).node],
      lists: ['yandex', 'ru-services', 'vk', 'whitelist'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      pubBase: RAW_PREFIX,
    });
    assert.equal(runetSb.ok, true);
    assert.equal(runetSb.filename, 'aegis-singbox.json');
    assert.equal(runetSb.path, '/etc/sing-box/config.json');
    assert.equal(runetSb.inboundMode, 'tun');
    const c = JSON.parse(runetSb.content);
    assert.equal(c.inbounds[0].type, 'tun');
    assert.equal(c.route.auto_detect_interface, true);
    assert.equal(c.route.default_domain_resolver, 'dns-direct');
    // Typed 1.14 DNS servers (no legacy address field)
    assert.equal(c.dns.servers.length, 2);
    assert.deepEqual(c.dns.servers[0], {
      tag: 'dns-remote',
      type: 'https',
      server: '1.1.1.1',
      server_port: 443,
      path: '/dns-query',
      detour: 'proxy',
    });
    assert.deepEqual(c.dns.servers[1], {
      tag: 'dns-direct',
      type: 'udp',
      server: '77.88.8.8',
      server_port: 53,
    });
    for (const s of c.dns.servers) {
      assert.equal(s.address, undefined, 'sing-box 1.14 dns.servers must NOT use legacy "address" field');
    }
    // Combined runet .srs (2 URLs)
    assert.equal(c.route.rule_set.length, 2, '4-list runet must use 2 combined .srs rule_sets');
    assert.deepEqual(
      c.route.rule_set.map((rs) => rs.url),
      [RAW_PREFIX + 'sing-box/geosite-aegis-runet.srs', RAW_PREFIX + 'sing-box/geoip-aegis-runet.srs'],
    );
    assert.ok(c.route.rule_set.every((rs) => rs.type === 'remote' && rs.format === 'binary' && rs.update_interval === '24h'));
    // Modern actions & ZERO legacy block/dns outbounds
    assert.ok(c.route.rules.some((r) => r.action === 'sniff'), 'sing-box 1.14 must include { action: "sniff" }');
    assert.ok(c.route.rules.some((r) => r.protocol === 'dns' && r.action === 'hijack-dns'), 'sing-box 1.14 must include { protocol: "dns", action: "hijack-dns" }');
    assert.ok(!c.outbounds.some((o) => o.type === 'block' || o.type === 'dns'), 'sing-box 1.14 must NOT emit legacy block/dns outbounds');
    assert.ok(c.outbounds.some((o) => o.type === 'selector' && o.tag === 'proxy'));
    assert.ok(c.outbounds.some((o) => o.type === 'urltest' && o.tag === 'auto'));

    // 4. Combined ru-core (3 lists) -> 2 binary .srs URLs (geosite/geoip-aegis-ru-core.srs) & tproxy openwrt mode
    const ruCoreSb = cfg.buildSingBoxConfig({
      flavor: 'openwrt',
      openwrtTun: false,
      nodes: [cfg.parseProxyUri(SAMPLE_TUIC).node],
      lists: ['yandex', 'ru-services', 'vk'],
      act: 'direct',
      dns: 'gg',
      dnsProviders: TEST_DNS_PROVIDERS,
      pubBase: RAW_PREFIX,
    });
    assert.equal(ruCoreSb.ok, true);
    assert.equal(ruCoreSb.inboundMode, 'tproxy');
    const ruCoreCfg = JSON.parse(ruCoreSb.content);
    assert.equal(ruCoreCfg.inbounds[0].type, 'tproxy');
    assert.equal(ruCoreCfg.inbounds[0].listen_port, 1181);
    assert.deepEqual(
      ruCoreCfg.route.rule_set.map((rs) => rs.url),
      [RAW_PREFIX + 'sing-box/geosite-aegis-ru-core.srs', RAW_PREFIX + 'sing-box/geoip-aegis-ru-core.srs'],
    );
    assert.equal(ruCoreCfg.dns.servers[0].server, '8.8.8.8');

    // 5. Per-list subset + act='block' -> action: 'reject' (no legacy block outbound) + client mixed :7890
    const subsetBlock = cfg.buildSingBoxConfig({
      flavor: 'client',
      nodes: [cfg.parseProxyUri(SAMPLE_SS).node],
      lists: ['yandex', 'whitelist'],
      act: 'block',
      dns: 'cf',
      dnsProviders: TEST_DNS_PROVIDERS,
      pubBase: RAW_PREFIX,
    });
    assert.equal(subsetBlock.ok, true);
    const subCfg = JSON.parse(subsetBlock.content);
    assert.equal(subCfg.inbounds[0].type, 'mixed');
    assert.equal(subCfg.inbounds[0].listen, '127.0.0.1');
    assert.equal(subCfg.inbounds[0].listen_port, 7890);
    assert.equal(subCfg.route.rule_set.length, 4);
    assert.deepEqual(
      subCfg.route.rule_set.map((rs) => rs.url),
      [
        RAW_PREFIX + 'sing-box/geosite-aegis-yandex.srs',
        RAW_PREFIX + 'sing-box/geoip-aegis-yandex.srs',
        RAW_PREFIX + 'sing-box/geosite-aegis-whitelist.srs',
        RAW_PREFIX + 'sing-box/geoip-aegis-whitelist.srs',
      ],
    );
    assert.ok(subCfg.route.rules.some((r) => Array.isArray(r.rule_set) && r.action === 'reject'));
    assert.ok(subCfg.dns.rules.some((r) => Array.isArray(r.rule_set) && r.action === 'reject'));
    assert.ok(!subCfg.outbounds.some((o) => o.type === 'block' || o.type === 'dns'));

    // 6. dns='off' omits dns, hijack-dns, and default_domain_resolver
    const noDnsSb = cfg.buildSingBoxConfig({
      flavor: 'openwrt',
      nodes: [cfg.parseProxyUri(SAMPLE_SS).node],
      lists: ['vk'],
      act: 'block',
      dns: 'off',
    });
    assert.equal(noDnsSb.ok, true);
    assert.equal(noDnsSb.config.dns, undefined);
    assert.equal(noDnsSb.config.route.default_domain_resolver, undefined);
    assert.ok(!noDnsSb.config.route.rules.some((r) => r.action === 'hijack-dns'));
  });

  test('Mode 2 (act="proxy") & Cross-Direction: AegisCfg across XKeen, Xray, OpenWrt Xray, Mihomo, sing-box, v2rayA, WireGuard & XKeen Oneshot (<3500 + mock-SSH E2E)', () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(SAMPLE_VLESS_REALITY_TCP).node;
    const trojanNode = cfg.parseProxyUri(SAMPLE_TROJAN).node;
    const hy2Node = cfg.parseProxyUri(SAMPLE_HY2).node;

    // 1. buildXkeenFiles (act: 'proxy', single & multi-key, cf / gg / off)
    {
      const xk = cfg.buildXkeenFiles({
        nodes: [vlessNode],
        lists: ['geoblock', 'refilter'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        ruDns: ['77.88.8.8', '77.88.8.1'],
        inboundMode: 'hybrid',
        pubBase: RAW_PREFIX,
      });
      assert.equal(xk.ok, true);
      const routingFile = xk.files.find((f) => f.filename === '05_routing.json');
      const dnsFile = xk.files.find((f) => f.filename === '02_dns.json');
      assert.ok(routingFile && dnsFile, 'XKeen proxy mode must emit 05_routing.json and 02_dns.json');
      const rules = JSON.parse(routingFile.content).routing.rules;
      assert.deepEqual(rules[0].inboundTag, ['force-proxy-redirect', 'force-proxy-tproxy']);
      assert.equal(rules[0].outboundTag, 'proxy');
      const lanIdx = rules.findIndex((r) => Array.isArray(r.ip) && r.ip.includes('192.168.0.0/16') && r.outboundTag === 'direct');
      const ruDnsIdx = rules.findIndex((r) => Array.isArray(r.ip) && r.ip.includes('77.88.8.8') && r.outboundTag === 'direct');
      const remDnsIdx = rules.findIndex((r) => Array.isArray(r.ip) && r.ip.includes('1.1.1.1') && r.outboundTag === 'proxy');
      const domIdx = rules.findIndex((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:geoblock') && r.domain.includes('ext:aegis-site.dat:refilter') && r.outboundTag === 'proxy');
      const ipIdx = rules.findIndex((r) => Array.isArray(r.ip) && r.ip.includes('ext:aegis-ip.dat:geoblock') && r.ip.includes('ext:aegis-ip.dat:refilter') && r.outboundTag === 'proxy');
      const finalRule = rules[rules.length - 1];
      assert.ok(lanIdx > 0 && ruDnsIdx > lanIdx && remDnsIdx > ruDnsIdx && domIdx > remDnsIdx && ipIdx > domIdx, 'XKeen proxy rule order must be force-proxy -> LAN -> RU_DNS -> remoteDNS -> bypass dom -> bypass IP -> final direct');
      assert.deepEqual(finalRule.inboundTag, ['redirect', 'tproxy']);
      assert.equal(finalRule.outboundTag, 'direct', 'XKeen proxy final catch-all must route direct');

      const dnsCfg = JSON.parse(dnsFile.content).dns;
      assert.equal(dnsCfg.servers[0].address, '1.1.1.1');
      assert.equal(dnsCfg.servers[0].skipFallback, true);
      assert.deepEqual(dnsCfg.servers[0].domains, ['ext:aegis-site.dat:geoblock', 'ext:aegis-site.dat:refilter']);
      assert.equal(dnsCfg.servers[1], '77.88.8.8');
      assert.equal(dnsCfg.servers[2], '77.88.8.1');

      // Multi-key balancer + dns='off'
      const xkMulti = cfg.buildXkeenFiles({
        nodes: [vlessNode, trojanNode],
        lists: ['geoblock'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'off',
      });
      assert.equal(xkMulti.ok, true);
      assert.equal(xkMulti.files.find((f) => f.filename === '02_dns.json'), undefined);
      const mRules = JSON.parse(xkMulti.files.find((f) => f.filename === '05_routing.json').content).routing.rules;
      assert.ok(mRules.some((r) => r.balancerTag === 'proxy-pool' && Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:geoblock')));
      assert.ok(!mRules.some((r) => Array.isArray(r.ip) && r.ip.includes('1.1.1.1')));
      assert.equal(mRules[mRules.length - 1].outboundTag, 'direct');
    }

    // 2. buildXrayClientConfig & buildOpenWrtXrayFiles (act: 'proxy')
    {
      const xc = cfg.buildXrayClientConfig({
        nodes: [vlessNode],
        lists: ['geoblock'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'gg',
        dnsProviders: TEST_DNS_PROVIDERS,
      });
      assert.equal(xc.ok, true);
      const c = JSON.parse(xc.content);
      assert.equal(c.dns.servers[0].address, '8.8.8.8');
      assert.equal(c.dns.servers[0].skipFallback, true);
      assert.deepEqual(c.dns.servers[0].domains, ['ext:aegis-site.dat:geoblock']);
      assert.equal(c.dns.servers[1], '77.88.8.8');
      assert.ok(c.routing.rules.some((r) => Array.isArray(r.ip) && r.ip.includes('8.8.8.8') && r.outboundTag === 'proxy'));
      assert.ok(c.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:geoblock') && r.outboundTag === 'proxy'));
      const last = c.routing.rules[c.routing.rules.length - 1];
      assert.equal(last.network, 'tcp,udp');
      assert.equal(last.outboundTag, 'direct');

      const ow = cfg.buildOpenWrtXrayFiles({
        nodes: [vlessNode],
        lists: ['geoblock', 'refilter'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        inboundMode: 'tproxy',
      });
      assert.equal(ow.ok, true);
      const owCfg = JSON.parse(ow.files.find((f) => f.filename === 'config.json').content);
      assert.equal(owCfg.dns.servers[0].address, '1.1.1.1');
      assert.equal(owCfg.dns.servers[1], '77.88.8.8');
      assert.equal(owCfg.routing.rules[owCfg.routing.rules.length - 1].outboundTag, 'direct');
    }

    // 3. buildMihomoConfig & buildSingBoxConfig combined slug collapsing (runet / ru-core / bypass) across ALL 3 acts
    for (const actVal of ['direct', 'proxy', 'block']) {
      for (const [listsIn, slugOut] of [
        [['yandex', 'ru-services', 'vk', 'whitelist'], 'runet'],
        [['yandex', 'ru-services', 'vk'], 'ru-core'],
        [['geoblock', 'refilter'], 'bypass'],
      ]) {
        const mh = cfg.buildMihomoConfig({
          flavor: 'xkeen',
          nodes: [hy2Node],
          lists: listsIn,
          act: actVal,
          dom: true,
          ip: true,
          dns: 'cf',
          dnsProviders: TEST_DNS_PROVIDERS,
          pubBase: RAW_PREFIX,
        });
        assert.equal(mh.ok, true);
        assert.ok(mh.content.includes(`${RAW_PREFIX}mihomo/${slugOut}-domain.txt`), `Mihomo (${actVal}/${slugOut}) must collapse to ${slugOut}-domain.txt`);
        assert.ok(mh.content.includes(`${RAW_PREFIX}mihomo/${slugOut}-ip.txt`), `Mihomo (${actVal}/${slugOut}) must collapse to ${slugOut}-ip.txt`);
        const sb = cfg.buildSingBoxConfig({
          flavor: 'openwrt',
          nodes: [hy2Node],
          lists: listsIn,
          act: actVal,
          dom: true,
          ip: true,
          dns: 'cf',
          dnsProviders: TEST_DNS_PROVIDERS,
          pubBase: RAW_PREFIX,
        });
        assert.equal(sb.ok, true);
        const sc = JSON.parse(sb.content);
        assert.deepEqual(
          sc.route.rule_set.map((rs) => rs.url),
          [`${RAW_PREFIX}sing-box/geosite-aegis-${slugOut}.srs`, `${RAW_PREFIX}sing-box/geoip-aegis-${slugOut}.srs`],
          `sing-box (${actVal}/${slugOut}) must collapse to ${slugOut}.srs`,
        );
      }
    }
    for (const flavor of ['client', 'xkeen', 'openwrt']) {
      const mhBoth = cfg.buildMihomoConfig({
        flavor,
        nodes: [hy2Node],
        lists: ['geoblock', 'refilter'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        pubBase: RAW_PREFIX,
      });
      assert.equal(mhBoth.ok, true);
      assert.ok(mhBoth.content.includes(RAW_PREFIX + 'mihomo/bypass-domain.txt'), `Mihomo (${flavor}) must collapse geoblock+refilter to bypass-domain.txt`);
      assert.ok(mhBoth.content.includes(RAW_PREFIX + 'mihomo/bypass-ip.txt'), `Mihomo (${flavor}) must collapse geoblock+refilter to bypass-ip.txt`);
      assert.ok(mhBoth.content.includes('respect-rules: true'));
      assert.ok(mhBoth.content.includes('https://cloudflare-dns.com/dns-query'));
      assert.ok(mhBoth.content.includes('77.88.8.8'));
      assert.ok(mhBoth.content.includes('IP-CIDR,1.1.1.1/32,PROXY,no-resolve'));
      assert.ok(mhBoth.content.includes('DOMAIN,cloudflare-dns.com,PROXY'));
      assert.ok(mhBoth.content.includes('RULE-SET,aegis-bypass-domain,PROXY'));
      assert.ok(mhBoth.content.includes('RULE-SET,aegis-bypass-ip,PROXY,no-resolve'));
      assert.ok(mhBoth.content.includes('MATCH,DIRECT'), `Mihomo (${flavor}) proxy mode must end with MATCH,DIRECT`);
    }

    // 4. buildSingBoxConfig (act: 'proxy', geoblock & bypass)
    {
      const sb = cfg.buildSingBoxConfig({
        flavor: 'openwrt',
        nodes: [hy2Node],
        lists: ['geoblock', 'refilter'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        pubBase: RAW_PREFIX,
      });
      assert.equal(sb.ok, true);
      const c = JSON.parse(sb.content);
      assert.deepEqual(
        c.route.rule_set.map((rs) => rs.url),
        [RAW_PREFIX + 'sing-box/geosite-aegis-bypass.srs', RAW_PREFIX + 'sing-box/geoip-aegis-bypass.srs'],
      );
      assert.equal(c.dns.final, 'dns-direct');
      assert.ok(c.dns.rules.some((r) => r.server === 'dns-remote' && r.rule_set.includes('aegis-bypass-domain')));
      assert.ok(c.route.rules.some((r) => r.outbound === 'proxy' && r.rule_set.includes('aegis-bypass-domain') && r.rule_set.includes('aegis-bypass-ip')));
      assert.equal(c.route.final, 'direct');
    }

    // 5. buildV2rayARules (act: 'proxy', ext mode)
    {
      const v2 = cfg.buildV2rayARules({
        lists: ['geoblock', 'refilter'],
        act: 'proxy',
        dom: true,
        ip: true,
        dns: 'cf',
        dnsProviders: TEST_DNS_PROVIDERS,
        mode: 'ext',
        platform: 'openwrt',
        pubBase: RAW_PREFIX,
      });
      assert.equal(v2.ok, true);
      assert.ok(v2.content.includes('default: direct'));
      assert.ok(v2.content.includes('ip("77.88.8.8/32", "77.88.8.1/32") -> direct'));
      assert.ok(v2.content.includes('ip("1.1.1.1/32", "1.0.0.1/32") -> proxy'));
      assert.ok(v2.content.includes('ext:"aegis-site.dat:geoblock"'));
      assert.ok(v2.content.includes('ext:"aegis-site.dat:refilter"'));
      assert.ok(v2.content.includes('-> proxy'));
    }

    // 6. mergeWireGuardConf & buildWireGuardSkeleton (act: 'proxy', cf / gg / off + AWG preservation)
    {
      const awgSample = '[Interface]\nPrivateKey = SecretAwgKey==\nAddress = 10.8.1.2/32\nJc = 4\nJmin = 40\nJmax = 70\nS1 = 12\nS2 = 24\nH1 = 111\n\n[Peer]\nPublicKey = PeerPub==\nEndpoint = 203.0.113.5:51820\nAllowedIPs = 0.0.0.0/0, ::/0\n';
      const mgCf = cfg.mergeWireGuardConf(awgSample, 'AllowedIPs = 91.108.56.0/22, 1.1.1.1/32, 2001:67c:4e8::/48', { act: 'proxy', dns: 'cf' });
      assert.equal(mgCf.ok, true);
      assert.equal(mgCf.isAmneziaWG, true);
      assert.ok(mgCf.content.includes('Jc = 4') && mgCf.content.includes('H1 = 111'));
      assert.ok(mgCf.content.includes('DNS = 1.1.1.1, 1.0.0.1'));
      const allowLine = mgCf.content.split('\n').find((l) => l.startsWith('AllowedIPs = '));
      assert.ok(allowLine && allowLine.includes('1.1.1.1/32') && allowLine.includes('1.0.0.1/32') && allowLine.includes('91.108.56.0/22'));
      assert.equal(allowLine.match(/1\.1\.1\.1\/32/g).length, 1, 'Remote DNS /32 must be deduplicated in AllowedIPs');

      const mgOff = cfg.mergeWireGuardConf(awgSample, 'AllowedIPs = 91.108.56.0/22', { act: 'proxy', dns: 'off' });
      assert.equal(mgOff.ok, true);
      assert.ok(!mgOff.content.includes('1.1.1.1/32'));
      assert.ok(!mgOff.content.includes('DNS = '));

      const skelGg = cfg.buildWireGuardSkeleton('AllowedIPs = 91.108.56.0/22', { act: 'proxy', dns: 'gg' });
      assert.equal(skelGg.ok, true);
      assert.ok(skelGg.content.includes('DNS = 8.8.8.8, 8.8.4.4'));
      assert.ok(skelGg.content.includes('8.8.8.8/32') && skelGg.content.includes('8.8.4.4/32'));
    }

    // 7. buildXkeenOneshot & buildXkeenMihomoOneshot: winWithoutBundle < 3500 across ALL 48 variants (direct, proxy-bypass, proxy-runet, block) + live mock-SSH E2E
    {
      const winSizeMatrix = [
        ['ipv4-prod', '192.168.1.1', '', ''],
        ['ipv6-prod', 'fd00::1', '', ''],
        ['ipv4-sharedLocal', '192.168.1.1', 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh', ''],
        ['ipv6-sharedLocal', 'fd00::1', 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh', ''],
        ['ipv4-distinctLocal', '192.168.1.1', 'http://127.0.0.1:8791/a/setup.sh', 'http://127.0.0.1:8792/b/opkg.ps1'],
        ['ipv6-distinctLocal', 'fd00::1', 'http://127.0.0.1:8791/a/setup.sh', 'http://127.0.0.1:8792/b/opkg.ps1'],
      ];
      const actCombos = [
        ['direct', ['yandex', 'ru-services', 'vk', 'whitelist']],
        ['proxy-bypass', ['geoblock', 'refilter']],
        ['proxy-runet', ['yandex', 'ru-services', 'vk', 'whitelist']],
        ['block', ['vk']],
      ];
      for (const core of ['xray', 'mihomo']) {
        const nodes = core === 'mihomo' ? [hy2Node] : [vlessNode];
        for (const [modeLabel, listsVal] of actCombos) {
          const actVal = modeLabel.startsWith('proxy') ? 'proxy' : modeLabel;
          for (const [label, routerHost, localSetupUrl, localPs1Url] of winSizeMatrix) {
            const res = cfg.buildXkeenOneshot({
              core,
              nodes,
              lists: listsVal,
              act: actVal,
              dns: 'cf',
              dnsProviders: TEST_DNS_PROVIDERS,
              routerHost,
              routerPort: '222',
              localSetupUrl,
              localPs1Url,
              pubBase: RAW_PREFIX,
            });
            assert.equal(res.ok, true, `Oneshot (${core}/${modeLabel}/${label}) must succeed`);
            const stripped = res.windowsPsCmd.replace(res.bundle.text.replace(/\n$/, ''), '');
            assert.ok(stripped.length < 3500, `winWithoutBundle (${core}/${modeLabel}/${label}) must be < 3500 chars, got ${stripped.length}`);
            if (modeLabel === 'proxy-bypass') {
              assert.ok(!res.macosLinuxCmd.includes('cloudflare.com') && !res.macosLinuxCmd.includes('icanhazip.com'), `macosLinuxCmd (${core}, proxy-bypass) must not abort on direct Cloudflare/icanhazip`);
              assert.ok(!res.windowsPsCmd.includes('cloudflare.com') && !res.windowsPsCmd.includes('icanhazip.com'), `windowsPsCmd (${core}, proxy-bypass) must not abort on direct Cloudflare/icanhazip`);
            } else if (modeLabel === 'proxy-runet') {
              assert.ok(res.macosLinuxCmd.includes('cloudflare.com/cdn-cgi/trace') && res.macosLinuxCmd.includes('https://ya.ru'), `macosLinuxCmd (${core}, proxy-runet) must verify direct Cloudflare + reachable ya.ru`);
              assert.ok(res.windowsPsCmd.includes('cloudflare.com/cdn-cgi/trace') && res.windowsPsCmd.includes('https://ya.ru'), `windowsPsCmd (${core}, proxy-runet) must verify direct Cloudflare + reachable ya.ru`);
            }
            assert.equal(cp.spawnSync('/bin/sh', ['-n'], { input: res.macosLinuxCmd, encoding: 'utf8' }).status, 0);
            assert.equal(cp.spawnSync('bash', ['--posix', '-n'], { input: res.macosLinuxCmd, encoding: 'utf8' }).status, 0);
          }
        }
      }

      // Live mock-SSH E2E for act: 'proxy' (both proxy-bypass and proxy-runet branches)
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-proxy-e2e-'));
      try {
        const binDir = path.join(tmpDir, 'bin');
        const remoteRoot = path.join(tmpDir, 'remote');
        fs.mkdirSync(binDir);
        fs.mkdirSync(remoteRoot);
        const verdictLog = path.join(tmpDir, 'verdict.log');
        const setupSrc = readText('scripts', 'aegis-xkeen-setup.sh');
        const fakeSh = path.join(tmpDir, 'setup.sh');
        fs.writeFileSync(fakeSh, setupSrc, 'utf8');
        fs.chmodSync(fakeSh, 0o755);

        fs.writeFileSync(path.join(binDir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
        fs.writeFileSync(path.join(binDir, 'ssh'), `#!/bin/sh
_cmd=""
_ctrl_exit=0
while [ $# -gt 0 ]; do
  case "$1" in
    -V) echo "OpenSSH_9.8p1"; exit 0 ;;
    -O) _ctrl_exit=1; shift ;;
    -p|-o) shift ;;
    root@*) shift; _cmd="$*"; break ;;
  esac
  shift
done
[ "$_ctrl_exit" -eq 1 ] && exit 0
_mapped="$(printf '%s' "$_cmd" | sed "s#/tmp/\\.aegis-remote#${remoteRoot}/aegis-remote#g")"
case "$_mapped" in
  *"--two-phase --stage1"*)
    _dir="$(printf '%s' "$_mapped" | sed -n "s#.*'\\([^']*/aegis-remote[^']*\\)/s\\.sh'.*#\\1#p")"
    [ -f "$_dir/b.aegis" ] || { echo "BUG: missing b.aegis before stage1" >&2; exit 98; }
    _sim_cmd="$(printf '%s' "$_mapped" | sed "s#sh '[^']*/s\\.sh' --lazy --two-phase --stage1 --bundle '[^']*'#(printf '__AEGIS_VPN_IP__=198.51.100.77\\\\n__AEGIS_STAGE1_OK__\\\\n'; exit 0)#")"
    sh -c "$_sim_cmd"
    _rc=$?
    if [ -e "$_dir/b.aegis" ]; then
      echo "BUG: b.aegis NOT scrubbed inside stage1" >&2
      exit 97
    fi
    exit $_rc
    ;;
  *"--commit"*)
    printf 'AEGIS_COMMIT\\n' > "${verdictLog}"
    exit 0
    ;;
  *"--abort"*)
    printf 'AEGIS_ABORT\\n' > "${verdictLog}"
    exit 0
    ;;
  *)
    sh -c "$_mapped"
    ;;
esac
`, { mode: 0o755 });
        fs.writeFileSync(path.join(binDir, 'curl'), `#!/bin/sh
out=""
fmt=""
url=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -w) fmt="$2"; shift 2 ;;
    --max-time|--connect-timeout|--proto) shift 2 ;;
    http://*|https://*) url="$1"; shift ;;
    *) shift ;;
  esac
done
case "$url" in
  *aegis-xkeen-setup.sh*)
    if [ -n "$out" ]; then cp "${fakeSh}" "$out"; else cat "${fakeSh}"; fi
    exit 0
    ;;
  *yandex.ru/internet*)
    if [ "\${MOCK_YANDEX_LEAK:-0}" = "1" ]; then
      printf '<html>{"ipv4":{"value":"198.51.100.77"}}</html>\\n'
    else
      printf '<html>{"ipv4":{"value":"93.158.1.2"}}</html>\\n'
    fi
    exit 0
    ;;
  *youtube.com/generate_204*)
    if [ "\${MOCK_YT_CODE:-204}" = "000" ]; then exit 28; fi
    [ -n "$fmt" ] && printf '%s' "\${MOCK_YT_CODE:-204}"
    exit 0
    ;;
  *discord.com/api/v9/experiments*)
    if [ "\${MOCK_DC_CODE:-403}" = "000" ]; then exit 28; fi
    [ -n "$fmt" ] && printf '%s' "\${MOCK_DC_CODE:-403}"
    exit 0
    ;;
  *cloudflare.com/cdn-cgi/trace*)
    if [ "\${MOCK_ALLOW_CF:-0}" != "1" ]; then
      printf 'UNEXPECTED_DIRECT_CHECK_CALLED\\n' >&2
      exit 99
    fi
    printf 'fl=mock\\nip=%s\\nwarp=off\\n' "\${MOCK_CF_IP:-93.158.1.2}"
    exit 0
    ;;
  *ya.ru*)
    if [ "\${MOCK_YARU_FAIL:-0}" = "1" ]; then exit 28; fi
    exit 0
    ;;
  *icanhazip.com*)
    printf 'UNEXPECTED_ICANHAZIP_CALLED\\n' >&2
    exit 99
    ;;
esac
exit 0
`, { mode: 0o755 });

        const builtProxy = cfg.buildXkeenOneshot({
          core: 'xray',
          nodes: [vlessNode],
          lists: ['geoblock'],
          act: 'proxy',
          dns: 'cf',
          dnsProviders: TEST_DNS_PROVIDERS,
          routerHost: '192.168.1.1',
          routerPort: '222',
          pubBase: RAW_PREFIX,
        });
        const builtProxyRunet = cfg.buildXkeenOneshot({
          core: 'xray',
          nodes: [vlessNode],
          lists: ['yandex'],
          act: 'proxy',
          dns: 'cf',
          dnsProviders: TEST_DNS_PROVIDERS,
          routerHost: '192.168.1.1',
          routerPort: '222',
          pubBase: RAW_PREFIX,
        });
        const runScenario = (cmd, extraEnv) => {
          fs.rmSync(verdictLog, { force: true });
          const r = cp.spawnSync('/bin/sh', ['-c', cmd], {
            env: { ...process.env, PATH: `${binDir}:${process.env.PATH || ''}`, TMPDIR: tmpDir, ...extraEnv },
            encoding: 'utf8',
          });
          const verdict = fs.existsSync(verdictLog) ? fs.readFileSync(verdictLog, 'utf8').trim() : '';
          return { ...r, verdict };
        };

        // Scenario A (proxy-bypass): direct Yandex + YouTube 204 -> COMMIT (Cloudflare & icanhazip never called)
        const sOk = runScenario(builtProxy.macosLinuxCmd, { MOCK_YANDEX_LEAK: '0', MOCK_YT_CODE: '204', MOCK_DC_CODE: '403' });
        assert.equal(sOk.status, 0, `Proxy E2E commit failed: ${sOk.stderr}`);
        assert.equal(sOk.verdict, 'AEGIS_COMMIT');
        assert.ok(!sOk.stderr.includes('UNEXPECTED_DIRECT_CHECK_CALLED'));
        assert.ok(!sOk.stderr.includes('UNEXPECTED_ICANHAZIP_CALLED'));

        // Scenario B (proxy-bypass): YouTube timeout + Discord 403 fallback -> COMMIT
        const sFallback = runScenario(builtProxy.macosLinuxCmd, { MOCK_YANDEX_LEAK: '0', MOCK_YT_CODE: '000', MOCK_DC_CODE: '403' });
        assert.equal(sFallback.status, 0, `Proxy fallback commit failed: ${sFallback.stderr}`);
        assert.equal(sFallback.verdict, 'AEGIS_COMMIT');

        // Scenario C (proxy-bypass): Yandex returns VPN_IP (leak) -> ABORT
        const sLeak = runScenario(builtProxy.macosLinuxCmd, { MOCK_YANDEX_LEAK: '1', MOCK_YT_CODE: '204' });
        assert.equal(sLeak.verdict, 'AEGIS_ABORT');

        // Scenario D (proxy-bypass): Both YouTube and Discord unreachable -> ABORT
        const sDown = runScenario(builtProxy.macosLinuxCmd, { MOCK_YANDEX_LEAK: '0', MOCK_YT_CODE: '000', MOCK_DC_CODE: '000' });
        assert.equal(sDown.verdict, 'AEGIS_ABORT');

        // Scenario E (proxy-runet / expat): direct Cloudflare + reachable ya.ru -> COMMIT
        const sExpatOk = runScenario(builtProxyRunet.macosLinuxCmd, { MOCK_ALLOW_CF: '1', MOCK_CF_IP: '93.158.1.2', MOCK_YARU_FAIL: '0' });
        assert.equal(sExpatOk.status, 0, `Proxy-runet commit failed: ${sExpatOk.stderr}`);
        assert.equal(sExpatOk.verdict, 'AEGIS_COMMIT');

        // Scenario F (proxy-runet / expat): Cloudflare returns VPN_IP (leak) -> ABORT
        const sExpatLeak = runScenario(builtProxyRunet.macosLinuxCmd, { MOCK_ALLOW_CF: '1', MOCK_CF_IP: '198.51.100.77', MOCK_YARU_FAIL: '0' });
        assert.equal(sExpatLeak.verdict, 'AEGIS_ABORT');
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. Behavioral DOM & Logic Suite
// ═══════════════════════════════════════════════════════════════════════════

describe('4. Behavioral DOM & Logic Suite', () => {
  test('Boot & All Combinations: 4 lists x 17 apps x actions x dom/ip x xray/xkeen(3 inbounds)/openwrt-xray/v2raya x wg x dns, QR SVGs, 3X-UI & v2rayNG copies, dl() byte sizes', async () => {
    const env = createSandbox();
    try {
      await flush();

      // Club dog QR SVG generated at boot.
      const dogQrSvg = env.$('dog-qr').querySelector('svg');
      assert.ok(dogQrSvg, 'Club dog must render an <svg> QR code inside #dog-qr');
      assert.ok(dogQrSvg.querySelector('path'), 'Club dog QR <svg> must contain a <path>');

      // All 6 lists mounted in Step 1 in 2 labeled sub-groups (Runet + Bypass).
      const listGroups = env.$('lists').querySelectorAll('.ae-list-grp');
      assert.equal(listGroups.length, 2, 'Step 1 must mount 2 labeled list sub-groups');
      const listBtns = env.$('lists').querySelectorAll('[data-k]');
      assert.deepEqual(
        listBtns.map((b) => b.dataset.k),
        [...ALL_LIST_KEYS, 'geoblock', 'refilter'],
        'Step 1 must mount all 6 lists (4 Runet + 2 Bypass) in canonical order',
      );
      const wlBtn = env.$('lists').querySelector('[data-k="whitelist"]');
      assert.ok(wlBtn && wlBtn.textContent.includes('RoscomVPN (рунет и банки)'), '4th list must be «RoscomVPN (рунет и банки)»');

      // Stats loaded cleanly without warning chip (fresh fixture) and 4 rows.
      assert.equal(env.$('meta').querySelector('.gx-chip--warning'), null, 'Fresh build must not show stale warning chip');
      assert.equal(env.$('stats').querySelectorAll('table.ae-tbl tbody tr').length, 4, 'Stats table must render 4 list rows');

      const ALL_APPS = [
        'xray', 'mihomo', 'happ', 'incy', 'hiddify', 'karing', 'shadowrocket',
        'amnezia', 'wg', 'xkeen', 'xkeen-mihomo', 'openwrt-xray', 'v2raya', 'podkop',
        '3xui', 'xray-s', 'goinst',
      ];
      const DOMIP_APPS = new Set([
        'xray', 'mihomo', 'xkeen', 'xkeen-mihomo', 'openwrt-xray', 'v2raya', 'podkop', '3xui', 'xray-s',
      ]);
      const XRAY_MODE_APPS = new Set(['xray', 'xkeen', 'openwrt-xray', 'v2raya']);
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

          if (XRAY_MODE_APPS.has(appKey) && lists.length) {
            for (const mode of ['inline', 'ext']) {
              selectXrayMode(env, mode);
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for ${appKey} mode=${mode}`);
            }
          }

          if (appKey === 'xkeen' && lists.length) {
            for (const inb of ['tproxy', 'redirect', 'hybrid']) {
              selectXkeenInbound(env, inb);
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for xkeen inbound=${inb}`);
            }
          }

          if (appKey === 'v2raya' && lists.length) {
            for (const plat of ['linux', 'router']) {
              selectApp(env, 'v2raya', { plat });
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for v2raya plat=${plat}`);
            }
          }

          if (appKey === 'xkeen-mihomo' && lists.length) {
            for (const flavor of ['openwrt', 'xkeen']) {
              selectApp(env, 'xkeen-mihomo', { plat: 'router', flavor });
              await flush();
              assert.ok(env.$('out').childNodes.length > 0, `#out empty for xkeen-mihomo flavor=${flavor}`);
            }
          }

          if (appKey === 'wg' && lists.length) {
            for (const mode of ['full', 'compact']) {
              selectWgMode(env, mode);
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

      // 3X-UI Step 2 (rules ol.ae-steps) has 3 .gx-kv__copy buttons AND .ae-perm has permanent URL copy buttons.
      selectApp(env, '3xui');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      const xuiSteps = env.$('out').querySelector('ol.ae-steps');
      assert.ok(xuiSteps, '3X-UI must render rules ol.ae-steps');
      const xuiCopies = xuiSteps.querySelectorAll('.gx-kv__copy');
      assert.equal(xuiCopies.length, 3, '3X-UI rules ol.ae-steps must have 3 .gx-kv__copy buttons (Домены, IP, Outbound Tag)');
      const xuiPerm = env.$('out').querySelector('details.ae-perm');
      assert.ok(xuiPerm, '3X-UI must render .ae-perm permanent URLs details block');
      const xuiPermCopies = xuiPerm.querySelectorAll('.gx-kv__copy');
      assert.equal(xuiPermCopies.length, 3, '3X-UI .ae-perm must have 3 .gx-kv__copy buttons (aegis-site.dat, aegis-ip.dat, aegis-update.sh)');
      const prevClips = env.clipboardWriteTextCalls.length;
      xuiCopies[0].click();
      await flush();
      assert.equal(env.clipboardWriteTextCalls.length, prevClips + 1, '3X-UI .gx-kv__copy click must copy value');
      assert.equal(env.clipboardWriteTextCalls.at(-1), 'ext:aegis-site.dat:yandex');

      // Xray (ext, rules mode) Step 1 includes v2rayNG file URLs with .gx-kv__copy buttons and dl() byte sizes.
      selectApp(env, 'xray');
      selectAction(env, 'direct');
      selectXrayMode(env, 'ext');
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

  test('Kaskad K-3 Platform -> App Catalog Switching, Router Brand Filtering, Arrow Navigation & Contextual App Names', async () => {
    const env = createSandbox();
    try {
      await flush();

      // 1. All 7 platforms mounted in #plat-bar in exact canonical order.
      const platBtns = env.$('plat-bar').querySelectorAll('[role="radio"]');
      assert.equal(platBtns.length, PLAT_KEYS.length, 'Expected 7 platform radio buttons in #plat-bar');
      assert.deepEqual(
        platBtns.map((b) => b.textContent.trim()),
        PLAT_KEYS.map((k) => PLAT_LABELS[k]),
        '#plat-bar labels must match exact Kaskad K-3 platform order',
      );
      assertSelectedPlat(env, 'windows', 'Default boot (1x) must select Windows platform');
      assert.equal(env.$('router-bar-wrap').hidden, true, '#router-bar-wrap must start hidden on non-router platform');
      assertSelectedApp(env, 'xray', null, 'Default boot (1x) must select xray on Windows');

      // 2. Contextual app names across platforms + preservation/fallback on switch.
      assert.ok(findAppRow(env, 'xray').textContent.includes('v2rayN (Xray)'), 'Windows xray row must display "v2rayN (Xray)"');
      assert.ok(findAppRow(env, 'xray').querySelector('.ae-cat__rec'), 'Windows xray row must display .ae-cat__rec badge');
      assert.ok(findAppRow(env, 'mihomo').textContent.includes('Clash Verge / FlClash (mihomo)'), 'Windows mihomo row must display contextual title');

      // Switch windows (xray) -> android: xray exists on android -> preserved with Android contextual name!
      selectPlat(env, 'android');
      await flush();
      assertSelectedPlat(env, 'android');
      assertSelectedApp(env, 'xray', null, 'Switching windows -> android must preserve xray');
      assert.ok(findAppRow(env, 'xray').textContent.includes('v2rayNG (Xray)'), 'Android xray row must display "v2rayNG (Xray)"');
      assert.ok(findAppRow(env, 'mihomo').textContent.includes('FlClash / Clash Meta (mihomo)'), 'Android mihomo row must display contextual title');

      // Switch android (xray) -> ios: xray NOT on ios -> falls back to ios rec app (happ)!
      selectPlat(env, 'ios');
      await flush();
      assertSelectedPlat(env, 'ios');
      assertSelectedApp(env, 'happ', null, 'Switching to ios when xray is unavailable must fall back to rec app (happ)');
      assert.equal(findAppRow(env, 'xray'), null, 'ios catalog must not include xray');
      assert.ok(findAppRow(env, 'shadowrocket'), 'ios catalog must include shadowrocket');

      // Switch ios (happ) -> macos: happ exists on macos -> preserved; xray/shadowrocket present with macOS contextual names.
      selectPlat(env, 'macos');
      await flush();
      assertSelectedPlat(env, 'macos');
      assertSelectedApp(env, 'happ', null, 'Switching ios -> macos must preserve happ');
      assert.ok(findAppRow(env, 'xray').textContent.includes('Xray-core / V2RayU'), 'macOS xray row must display "Xray-core / V2RayU"');
      assert.ok(findAppRow(env, 'shadowrocket'), 'macOS catalog must include shadowrocket');

      // Switch macos (happ) -> linux: happ NOT on linux -> falls back to linux rec app (mihomo); v2raya present on linux.
      selectPlat(env, 'linux');
      await flush();
      assertSelectedPlat(env, 'linux');
      assertSelectedApp(env, 'mihomo', null, 'Switching to linux when happ is unavailable must fall back to rec app (mihomo)');
      assert.equal(getVisibleAppRows(env).length, 6, 'Linux catalog must have 6 apps (incl. v2raya)');
      assert.ok(findAppRow(env, 'xray').textContent.includes('Xray-core / v2rayN'), 'Linux xray row must display "Xray-core / v2rayN"');
      assert.ok(findAppRow(env, 'v2raya'), 'Linux catalog must include v2raya');
      assert.equal(findAppRow(env, 'happ'), null, 'Linux catalog must not include happ');

      // Switch to server: 3xui (rec), xray-s, goinst; #flow shows ФИЛЬТР НА VPN-СЕРВЕРЕ.
      selectPlat(env, 'server');
      await flush();
      assertSelectedPlat(env, 'server');
      assertSelectedApp(env, '3xui');
      assert.equal(getVisibleAppRows(env).length, 3, 'Server catalog must have 3 apps');
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА VPN-СЕРВЕРЕ'));
      assert.ok(env.$('res-ic').classList.contains('gm--server'), '#res-ic must use gm--server on server platform');

      // 3. Router platform + router brand sub-filtering (keenetic, openwrt, other, all).
      selectPlat(env, 'router');
      await flush();
      assertSelectedPlat(env, 'router');
      assert.equal(env.$('router-bar-wrap').hidden, false, '#router-bar-wrap must unhide on router platform');
      assertSelectedApp(env, 'xkeen', null, 'Router default rec app must be xkeen');
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА РОУТЕРЕ'), '#flow must display "ФИЛЬТР НА РОУТЕРЕ" on router platform');
      assert.ok(env.$('res-ic').classList.contains('gm--nodes'), '#res-ic must use gm--nodes on router platform');

      const brandBtns = env.$('router-bar').querySelectorAll('[role="radio"]');
      assert.deepEqual(
        brandBtns.map((b) => b.textContent.trim()),
        ROUTER_BRAND_KEYS.map((k) => ROUTER_BRAND_LABELS[k]),
        '#router-bar must render all 4 router brand chips',
      );
      assert.equal(getVisibleAppRows(env).length, 7, 'Router "all" filter must show all 7 rows');
      assert.ok(
        findAppRow(env, 'xkeen')
          && findAppRow(env, 'xkeen-mihomo', 'xkeen')
          && findAppRow(env, 'xkeen-mihomo', 'openwrt')
          && findAppRow(env, 'openwrt-xray')
          && findAppRow(env, 'v2raya')
          && findAppRow(env, 'podkop')
          && findAppRow(env, 'wg'),
        'Router "all" filter must list xkeen, xkeen-mihomo (xkeen & openwrt), openwrt-xray, v2raya, podkop, and wg',
      );

      // Filter by keenetic: only Keenetic XKeen (Xray + mihomo) rows visible.
      selectRouterBrand(env, 'keenetic');
      await flush();
      assert.equal(getVisibleAppRows(env).length, 2, 'Keenetic brand filter must show 2 Keenetic rows');
      assert.ok(findAppRow(env, 'xkeen') && findAppRow(env, 'xkeen-mihomo', 'xkeen'));
      assert.equal(findAppRow(env, 'xkeen-mihomo', 'openwrt'), null);
      assert.equal(findAppRow(env, 'openwrt-xray'), null);

      // Filter by openwrt: shows all 4 OpenWrt rows and sets OpenWrt mihomo active.
      selectRouterBrand(env, 'openwrt');
      await flush();
      assert.equal(getVisibleAppRows(env).length, 4, 'OpenWrt brand filter must show 4 OpenWrt rows');
      assert.ok(
        findAppRow(env, 'xkeen-mihomo', 'openwrt')
          && findAppRow(env, 'openwrt-xray')
          && findAppRow(env, 'v2raya')
          && findAppRow(env, 'podkop'),
        'OpenWrt brand filter must show xkeen-mihomo:openwrt, openwrt-xray, v2raya, and podkop',
      );
      assertSelectedApp(env, 'xkeen-mihomo', 'openwrt');

      // Filter by other: sets router WireGuard row active.
      selectRouterBrand(env, 'other');
      await flush();
      assert.equal(getVisibleAppRows(env).length, 1, 'Other brand filter must show 1 WireGuard row');
      assertSelectedApp(env, 'wg');

      // Filter back to all: all 7 rows restored.
      selectRouterBrand(env, 'all');
      await flush();
      assert.equal(getVisibleAppRows(env).length, 7, 'Router "all" filter must restore all 7 rows');

      // 4. Arrow-key navigation on #plat-bar, #router-bar, and #app-list.
      // #router-bar ArrowRight -> keenetic, End -> other, Home -> all
      const rAllBtn = findRouterBrandBtn(env, 'all');
      rAllBtn.focus();
      rAllBtn.dispatchEvent(new MockEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await flush();
      assert.equal(findRouterBrandBtn(env, 'keenetic').getAttribute('aria-checked'), 'true', 'ArrowRight on #router-bar must move to keenetic');
      findRouterBrandBtn(env, 'keenetic').dispatchEvent(new MockEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
      await flush();
      assert.equal(findRouterBrandBtn(env, 'all').getAttribute('aria-checked'), 'true', 'Home on #router-bar must return to all');

      // #app-list ArrowDown -> moves to next router row, ArrowUp -> moves back
      selectApp(env, 'xkeen', { plat: 'router' });
      await flush();
      const xkeenBtn = findAppBtn(env, 'xkeen');
      xkeenBtn.focus();
      xkeenBtn.dispatchEvent(new MockEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'xkeen', 'ArrowDown in #app-list must move from xkeen to Keenetic mihomo');
      findAppBtn(env, 'xkeen-mihomo', 'xkeen').dispatchEvent(new MockEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
      await flush();
      assertSelectedApp(env, 'xkeen', null, 'ArrowUp in #app-list must return to xkeen');

      // #plat-bar ArrowRight from router -> server, Home -> ios, End -> server
      const routerPlatBtn = findPlatBtn(env, 'router');
      routerPlatBtn.focus();
      routerPlatBtn.dispatchEvent(new MockEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await flush();
      assertSelectedPlat(env, 'server', 'ArrowRight on #plat-bar from router must select server');
      assert.equal(env.$('router-bar-wrap').hidden, true, 'Leaving router platform must hide #router-bar-wrap');
      findPlatBtn(env, 'server').dispatchEvent(new MockEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
      await flush();
      assertSelectedPlat(env, 'ios', 'Home on #plat-bar must select ios');
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА УСТРОЙСТВЕ'));
      assert.ok(env.$('res-ic').classList.contains('gm--phone'), '#res-ic must use gm--phone on device platforms');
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

      // 3. mihomo: check full config.yaml mode (with key) AND rules-only mode.
      selectApp(env, 'mihomo');
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      assertHasMore('mihomo');
      {
        // Full mode: paste a valid key so full aegis-mihomo.yaml preview is rendered, check cf/off, then clear.
        const mhKeys = env.$('cfg-keys');
        if (mhKeys) {
          mhKeys.value = 'vless://11111111-2222-3333-4444-555555555555@vpn.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=PublicKeyReality1234567890&sni=gateway.icloud.com#NL-Main';
          mhKeys.dispatchEvent(new MockEvent('input', { bubbles: true }));
          await flush();
        }
        const mhCode = () => env.$('out').querySelector('.ae-cfg__preview code') || env.$('out').querySelector('code');
        const fullYaml = mhCode().textContent;
        assert.ok(fullYaml.includes('dns:'), 'mihomo full (cf) must include dns: section');
        assert.ok(fullYaml.includes('nameserver-policy:') && fullYaml.includes('77.88.8.8'), 'mihomo full (direct + cf) must include 77.88.8.8 nameserver-policy');
        assert.ok(fullYaml.includes('aegis-whitelist-domain'), 'mihomo full must include whitelist rule-set');

        selectDns(env, 'off');
        await flush();
        const offYaml = mhCode().textContent;
        assert.ok(!/^dns:/m.test(offYaml), 'mihomo full (off) must omit top-level dns: section');
        selectDns(env, 'cf');
        await flush();
        const mhKeysAfter = env.$('cfg-keys');
        if (mhKeysAfter) {
          mhKeysAfter.value = '';
          mhKeysAfter.dispatchEvent(new MockEvent('input', { bubbles: true }));
          await flush();
        }
      }
      // Switch mihomo to rules-only mode and test cf/gg/block/off.
      const mihomoRulesBtn = env.$('out').querySelector('[data-cfg-v="rules"]')
        || findButtonByText(env.$('out'), /Только(?: блок)? правил/i);
      if (mihomoRulesBtn) {
        mihomoRulesBtn.click();
        await flush();
        {
          const yaml = env.$('out').querySelector('code').textContent;
          assert.ok(yaml.includes('dns:'), 'mihomo rules (cf) must include dns: section');
          assert.ok(yaml.includes('1.1.1.1'), 'mihomo rules (cf) must include 1.1.1.1');
          assert.ok(yaml.includes('nameserver-policy:') && yaml.includes('77.88.8.8'));
          assert.ok(yaml.includes('aegis-whitelist-domain'));
        }
        selectDns(env, 'gg');
        await flush();
        {
          const yaml = env.$('out').querySelector('code').textContent;
          assert.ok(yaml.includes('dns:') && yaml.includes('8.8.8.8') && !yaml.includes('1.1.1.1'));
          assert.ok(yaml.includes('nameserver-policy:') && yaml.includes('77.88.8.8'));
        }
        selectAction(env, 'block');
        selectDns(env, 'cf');
        await flush();
        {
          const yaml = env.$('out').querySelector('code').textContent;
          assert.ok(yaml.includes('dns:') && yaml.includes('1.1.1.1'));
          assert.ok(!yaml.includes('nameserver-policy:'), 'mihomo (block) must not route blocked lists via direct nameserver-policy');
        }
        selectAction(env, 'direct');
        selectDns(env, 'off');
        await flush();
        {
          const yaml = env.$('out').querySelector('code').textContent;
          assert.ok(!yaml.includes('dns:') && !yaml.includes('1.1.1.1') && !yaml.includes('8.8.8.8') && !yaml.includes('77.88.8.8'));
          assert.ok(yaml.includes('rule-providers:') && yaml.includes('rules:'));
        }
      }

      // 4. WireGuard (on Windows -> line mode): DNS = 1.1.1.1, 1.0.0.1 (cf), 8.8.8.8, 8.8.4.4 (gg), omitted on off.
      selectApp(env, 'wg', { plat: 'windows' });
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
      selectXrayMode(env, 'ext');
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
      assert.ok(env.$('out').textContent.includes('1.1.1.1') && env.$('out').textContent.includes('1.0.0.1'));
      assert.ok(env.$('out').textContent.includes('dns-server'));
      assertHasMore('Shadowrocket');

      selectDns(env, 'gg');
      await flush();
      assert.ok(env.$('out').textContent.includes('8.8.8.8') && env.$('out').textContent.includes('8.8.4.4'));
      assert.ok(!env.$('out').textContent.includes('1.1.1.1'));

      selectDns(env, 'off');
      await flush();
      assert.ok(
        !env.$('out').textContent.includes('dns-server') &&
        !env.$('out').textContent.includes('1.1.1.1') &&
        !env.$('out').textContent.includes('8.8.8.8'),
      );

      // 8. AmneziaVPN: reflects cf / gg, omits when off.
      selectApp(env, 'amnezia');
      selectDns(env, 'cf');
      await flush();
      assert.ok(env.$('out').textContent.includes('1.1.1.1') && env.$('out').textContent.includes('1.0.0.1'));
      assertHasMore('AmneziaVPN');

      selectDns(env, 'gg');
      await flush();
      assert.ok(env.$('out').textContent.includes('8.8.8.8') && env.$('out').textContent.includes('8.8.4.4'));
      assert.ok(!env.$('out').textContent.includes('1.1.1.1'));

      selectDns(env, 'off');
      await flush();
      assert.ok(
        !env.$('out').textContent.includes('1.1.1.1') &&
        !env.$('out').textContent.includes('1.0.0.1') &&
        !env.$('out').textContent.includes('8.8.8.8') &&
        !env.$('out').textContent.includes('8.8.4.4'),
      );

      // 9. 3X-UI & Xray-s: reflect cf / gg server DNS snippet, omit when off.
      for (const appKey of ['3xui', 'xray-s']) {
        selectApp(env, appKey);
        setDomIp(env, true, true);
        selectDns(env, 'cf');
        await flush();
        assert.ok(env.$('out').textContent.includes('1.1.1.1') && env.$('out').textContent.includes('1.0.0.1'));
        assert.ok(env.$('out').textContent.includes('"servers"'));
        assertHasMore(appKey);

        selectDns(env, 'gg');
        await flush();
        assert.ok(env.$('out').textContent.includes('8.8.8.8') && env.$('out').textContent.includes('8.8.4.4'));
        assert.ok(!env.$('out').textContent.includes('1.1.1.1'));

        selectDns(env, 'off');
        await flush();
        assert.ok(
          !env.$('out').textContent.includes('1.1.1.1') &&
          !env.$('out').textContent.includes('8.8.8.8') &&
          !env.$('out').textContent.includes('"servers"'),
        );
      }

      // 10. XKeen (Xray) & XKeen/OpenWrt (mihomo): reflect DNS cf/off & include .ae-more.
      selectApp(env, 'xkeen');
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      const xkeenRulesBtn = env.$('out').querySelector('[data-cfg-v="rules"]')
        || findButtonByText(env.$('out'), /Без ключа|Только правила и DNS/i);
      if (xkeenRulesBtn) {
        xkeenRulesBtn.click();
        await flush();
      }
      assert.ok(findDownloadControl(env.$('out'), '02_dns.json'), 'XKeen (cf) must show 02_dns.json download');
      assertHasMore('xkeen');
      selectDns(env, 'off');
      await flush();
      assert.equal(findDownloadControl(env.$('out'), '02_dns.json'), undefined, 'XKeen (off) must omit 02_dns.json');
      const xkeenFullBtn = env.$('out').querySelector('[data-cfg-v="full"]')
        || findButtonByText(env.$('out'), /По ключу VPN|С ключом VPN/i);
      if (xkeenFullBtn) {
        xkeenFullBtn.click();
        await flush();
      }

      selectApp(env, 'xkeen-mihomo', { plat: 'router', flavor: 'xkeen' });
      selectDns(env, 'cf');
      await flush();
      selectXkeenCfgMode(env, 'full');
      await flush();
      const xkmKeys = env.$('cfg-keys');
      if (xkmKeys) {
        xkmKeys.value = 'vless://11111111-2222-3333-4444-555555555555@vpn.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=PublicKeyReality1234567890&sni=gateway.icloud.com#NL-Main';
        xkmKeys.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush();
      }
      const xkmCode = () => env.$('out').querySelector('.ae-cfg__preview code') || env.$('out').querySelector('code');
      assert.ok(xkmCode().textContent.includes('dns:'), 'xkeen-mihomo (cf) preview must include dns: section');
      assertHasMore('xkeen-mihomo');
      selectDns(env, 'off');
      await flush();
      assert.ok(!/^dns:/m.test(xkmCode().textContent), 'xkeen-mihomo (off) preview must omit dns: section');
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
      for (const [appKey, onlyAct, listSet] of [
        ['3xui', 'block', ['yandex']],
        ['xray-s', 'block', ['yandex']],
        ['wg', 'proxy', ['geoblock']],
      ]) {
        setLists(env, listSet);
        selectApp(env, appKey);
        await flush();
        const activeActBtn = env.$('action').querySelector(`[data-k="${onlyAct}"]`);
        assert.equal(activeActBtn.getAttribute('aria-checked'), 'true', `Expected ${appKey} active action ${onlyAct}`);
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
      // Two-action apps on Runet (wg, amnezia): ArrowRight moves direct -> proxy and skips disabled block.
      setLists(env, ['yandex']);
      for (const appKey of ['wg', 'amnezia']) {
        selectApp(env, appKey);
        selectAction(env, 'direct');
        await flush();
        const directBtn = env.$('action').querySelector('[data-k="direct"]');
        directBtn.dispatchEvent(new MockEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        await flush();
        assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true', `ArrowRight on ${appKey} must move direct -> proxy`);
        env.$('action').querySelector('[data-k="proxy"]').dispatchEvent(new MockEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        await flush();
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true', `ArrowRight on ${appKey} must skip disabled block and wrap to direct`);
      }
    } finally {
      env.cleanup();
    }
  });

  test('NaN & Stale Date Defensive Guards', async () => {
    const staleTimestamp = Math.floor(Date.now() / 1000) - 5 * 86400;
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
      selectXrayMode(env, 'inline');
      await flush(3);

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

      const metaRetry = findButtonByText(env2.$('meta'), 'Повторить');
      const statsRetry = findButtonByText(env2.$('stats'), 'Повторить');
      assert.ok(metaRetry, '#meta error UI must render a Повторить button');
      assert.ok(metaRetry.classList.contains('gx-chip--tag'), '#meta retry button must have .gx-chip--tag to suppress ::before dot');
      assert.ok(statsRetry, '#stats error UI must render a Повторить button');
      failStats = false;
      statsRetry.click();
      await flush();
      assert.equal(env2.$('stats').querySelectorAll('table.ae-tbl tbody tr').length, 4, 'Clicking Повторить must recover stats table');

      selectApp(env2, 'happ');
      await flush();
      const happRetry = findButtonByText(env2.$('out'), 'Повторить');
      assert.ok(happRetry, 'happ/*.json 503 must render a Повторить button');
      failHapp = false;
      happRetry.click();
      await flush();
      assert.ok(env2.$('out').querySelector('a[href^="happ://routing/onadd/"]'), 'Clicking Повторить must recover Happ link');
      assert.ok(env2.$('out').querySelector('svg'), 'Recovered Happ UI must render QR <svg>');

      selectApp(env2, 'xray');
      selectXrayMode(env2, 'inline');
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
      selectApp(env1, 'wg', { plat: 'windows' });
      await flush();
      const copyBtn = findButtonByText(env1.$('out'), 'Копировать строку');
      assert.ok(copyBtn, 'WireGuard on Windows must have Копировать строку button');

      copyBtn.click();
      assert.equal(env1.clipboardWriteCalls.length, 1, 'navigator.clipboard.write must be called synchronously before fetch resolves');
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

    // 2. Both clipboard.write and writeText reject after successful fetch -> .ae-wg-fb unhides.
    const env2 = createSandbox({
      clipboardWrite: async (items) => {
        if (items && items[0]) await items[0].getType('text/plain');
        throw new Error('NotAllowedError');
      },
      clipboardWriteText: async () => { throw new Error('NotAllowedError'); },
    });
    try {
      await flush();
      selectApp(env2, 'wg', { plat: 'windows' });
      await flush();
      const fb = env2.$('out').querySelector('.ae-wg-fb');
      assert.ok(fb, 'WireGuard must contain .ae-wg-fb fallback container');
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
      selectApp(env3, 'wg', { plat: 'windows' });
      await flush();
      const copyBtn = findButtonByText(env3.$('out'), 'Копировать строку');
      copyBtn.click();
      await flush();

      assert.match(copyBtn.textContent, /ошибка сети|повторите/i, `Expected network error text, got: ${copyBtn.textContent}`);
      assert.ok(!copyBtn.textContent.includes('выделите и скопируйте'));
      const fb = env3.$('out').querySelector('.ae-wg-fb');
      assert.equal(fb.hidden, true, '.ae-wg-fb must stay hidden when fetch itself failed');
    } finally {
      env3.cleanup();
    }
  });

  test('URL Hash Deep-Linking & #share-btn', async () => {
    // 1. #lists=vk&app=3xui -> vk + server + 3xui + block.
    {
      const env = createSandbox({ hash: '#lists=vk&app=3xui' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'server');
        assertSelectedApp(env, '3xui');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
      } finally {
        env.cleanup();
      }
    }

    // 2. #lists=yandex,ru-services&app=happ&act=direct -> both lists + ios + happ + direct, #share-btn (#3h).
    {
      const env = createSandbox({ hash: '#lists=yandex,ru-services&app=happ&act=direct' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'ios');
        assertSelectedApp(env, 'happ');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');

        const shareBtn = env.$('share-btn');
        assert.ok(shareBtn && env.$('res-acts').contains(shareBtn));
        shareBtn.click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.length, 1);
        const copiedUrl = env.clipboardWriteTextCalls[0];
        assert.equal(copiedUrl, 'https://aegis-routing.github.io/#3h');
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
        assertSelectedPlat(env, 'windows');
        assertSelectedApp(env, 'mihomo');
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
        assertSelectedPlat(env, 'windows');
        assertSelectedApp(env, 'mihomo');
        assert.match(env.$('out').textContent, /Выберите хотя бы один список/i);
      } finally {
        env.cleanup();
      }
    }

    // 4. Static anchors (#res, #flow) -> keep default yandex + windows + xray + direct + cf, plus hashchange + #sr-live.
    for (const anchor of ['#res', '#flow']) {
      const env = createSandbox({ hash: anchor });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="ru-services"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'windows');
        assertSelectedApp(env, 'xray');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.$('preset-in').hidden, true);
        assert.equal(env.$('sr-live').textContent, '');

        if (anchor === '#res') {
          selectApp(env, 'mihomo', { plat: 'windows' });
          await flush();
          assert.ok(env.$('sr-live').textContent.includes('mihomo'));
          assert.equal(env.window.location.hash, '#1m');

          env.window.location.hash = '#lists=vk&app=wg&wg=full&dns=off';
          env.window.dispatchEvent(new MockEvent('hashchange'));
          await flush();
          assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
          assertSelectedPlat(env, 'windows');
          assertSelectedApp(env, 'wg');
          assert.equal(env.$('extra').querySelector('[aria-labelledby="seg-wg"] [data-v="full"]').getAttribute('aria-pressed'), 'true');
          assert.equal(getDnsPressed(env, 'off'), 'true');
        }
      } finally {
        env.cleanup();
      }
    }

    // 5. Malicious hash -> safely ignores invalid tokens, selects only vk + default windows/xray + cf, zero injection.
    {
      const env = createSandbox({ hash: '#app=<script>&lists=__proto__,constructor,vk&wg=evil&dns=evil' });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'windows');
        assertSelectedApp(env, 'xray');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.document.querySelectorAll('script').filter((s) => !s.getAttribute('src')).length, 0);
        assert.equal(({}).vk, undefined);
      } finally {
        env.cleanup();
      }
    }
  });

  test('Ultra-Short Preset Keys: Exhaustive 13,312-State Bijection, hashchange Round-Trip, Backward Compatibility & 18 Friendly Aliases', async () => {
    const APP_SPECS = [
      { app: 'xray',         short: 'x', acts: ['direct', 'block'], domip: true,  xrayModes: ['ext', 'inline'], wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['android', 'windows', 'macos', 'linux'] },
      { app: 'mihomo',       short: 'm', acts: ['direct', 'block'], domip: true,  xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['android', 'windows', 'macos', 'linux'] },
      { app: 'happ',         short: 'h', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'android', 'windows', 'macos'] },
      { app: 'incy',         short: 'i', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'android', 'windows'] },
      { app: 'hiddify',      short: 'd', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'android', 'windows', 'macos', 'linux'] },
      { app: 'karing',       short: 'k', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'android', 'windows', 'macos'] },
      { app: 'shadowrocket', short: 'r', acts: ['direct', 'block'], domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'macos'] },
      { app: 'amnezia',      short: 'a', acts: ['direct'],          domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'android', 'windows', 'macos', 'linux'] },
      { app: 'wg',           short: 'w', acts: ['direct'],          domip: false, xrayModes: [null],            wgModes: ['compact', 'full'], flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['ios', 'android', 'windows', 'macos', 'linux', 'router'] },
      { app: 'xkeen',        short: 'e', acts: ['direct', 'block'], domip: true,  xrayModes: ['ext', 'inline'], wgModes: [null],              flavors: [null],               inbounds: ['hybrid', 'tproxy', 'redirect'], dnsModes: ['cf', 'gg', 'off'], plats: ['router'] },
      { app: 'xkeen-mihomo', short: 'c', acts: ['direct', 'block'], domip: true,  xrayModes: [null],            wgModes: [null],              flavors: ['xkeen', 'openwrt'], inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['router'] },
      { app: 'openwrt-xray', short: 'u', acts: ['direct', 'block'], domip: true,  xrayModes: ['ext', 'inline'], wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['router'] },
      { app: 'v2raya',       short: 'v', acts: ['direct', 'block'], domip: true,  xrayModes: ['ext', 'inline'], wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['router', 'linux'] },
      { app: 'podkop',       short: 'p', acts: ['direct', 'block'], domip: true,  xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['router'] },
      { app: '3xui',         short: '3', acts: ['block'],           domip: true,  xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['server'] },
      { app: 'xray-s',       short: 's', acts: ['block'],           domip: true,  xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf', 'gg', 'off'], plats: ['server'] },
      { app: 'goinst',       short: 'g', acts: ['block'],           domip: false, xrayModes: [null],            wgModes: [null],              flavors: [null],               inbounds: [null],                         dnsModes: ['cf'],              plats: ['server'] },
    ];
    const XRAY_MODE_APPS = new Set(['xray', 'xkeen', 'openwrt-xray', 'v2raya']);

    const states = [];
    for (const spec of APP_SPECS) {
      const domipCombos = spec.domip
        ? [[true, true], [true, false], [false, true], [false, false]]
        : [[true, true]];
      for (const plat of spec.plats) {
        for (const flavor of spec.flavors) {
          for (const xkeenInbound of spec.inbounds) {
            for (const act of spec.acts) {
              for (const [dom, ip] of domipCombos) {
                for (const xray of spec.xrayModes) {
                  for (const wg of spec.wgModes) {
                    for (const dns of spec.dnsModes) {
                      for (let mask = 0; mask < 16; mask++) {
                        const lists = ALL_LIST_KEYS.filter((_, idx) => (mask >> idx) & 1);
                        states.push({
                          mask,
                          lists,
                          plat,
                          app: spec.app,
                          short: spec.short,
                          flavor,
                          xkeenInbound: xkeenInbound || 'hybrid',
                          act,
                          domip: spec.domip,
                          dom,
                          ip,
                          xray: xray || 'ext',
                          wg: wg || 'compact',
                          xkeenMihomo: flavor || 'xkeen',
                          dns,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    assert.equal(states.length, 13312, `Expected 13,312 distinct UI states across 16 masks x valid plat/app/modifiers, got ${states.length}`);

    const CODE_RE = /^[0-9a-f][xmhidkrawec3sguvp][bdn0ifgoyrpawmlt]{0,6}$/;
    const seenCodes = new Map();

    const env = createSandbox();
    try {
      await flush();
      const shareBtn = env.$('share-btn');
      assert.ok(shareBtn, '#share-btn must exist in #res-acts');

      // 1. Drive UI through all 13,312 states (ordered to minimize redundant DOM rebuilds) & collect canonical codes.
      let lastPlat = null;
      let lastAppKey = null;
      let lastFlavor = null;
      let lastXkeenInb = null;
      let lastAct = null;
      let lastDom = null;
      let lastIp = null;
      let lastXray = null;
      let lastWg = null;
      let lastDns = null;

      for (const s of states) {
        if (s.plat !== lastPlat || s.app !== lastAppKey || s.flavor !== lastFlavor) {
          selectApp(env, s.app, { plat: s.plat, flavor: s.flavor });
          lastPlat = s.plat;
          lastAppKey = s.app;
          lastFlavor = s.flavor;
          lastXkeenInb = null;
          lastAct = null;
          lastDom = null;
          lastIp = null;
          lastXray = null;
          lastWg = null;
          lastDns = null;
        }
        if (s.app === 'xkeen' && s.xkeenInbound !== lastXkeenInb) {
          // Ensure configurator panel with [data-inb] is mounted before switching XKeen inbound mode.
          if (!env.$('out').querySelector(`[data-inb="${s.xkeenInbound}"]`)) {
            setDomIp(env, true, true);
            lastDom = true;
            lastIp = true;
            setLists(env, ['yandex']);
          }
          selectXkeenInbound(env, s.xkeenInbound);
          lastXkeenInb = s.xkeenInbound;
        }
        if (s.act !== lastAct) {
          selectAction(env, s.act);
          lastAct = s.act;
        }
        if (s.domip && (s.dom !== lastDom || s.ip !== lastIp)) {
          setDomIp(env, s.dom, s.ip);
          lastDom = s.dom;
          lastIp = s.ip;
        }
        if (XRAY_MODE_APPS.has(s.app) && s.xray !== lastXray) {
          selectXrayMode(env, s.xray);
          lastXray = s.xray;
        }
        if (s.app === 'wg' && s.wg !== lastWg) {
          selectWgMode(env, s.wg);
          lastWg = s.wg;
        }
        if (s.app !== 'goinst' && s.dns !== lastDns) {
          selectDns(env, s.dns);
          lastDns = s.dns;
        }
        setLists(env, s.lists);

        const isDefault = s.mask === 1 && s.plat === 'windows' && s.app === 'xray'
          && s.act === 'direct' && s.dom && s.ip && s.xray === 'ext' && s.dns === 'cf';

        let code;
        if (isDefault) {
          assert.equal(env.window.location.hash, '', 'Default state 1x must clear location.hash to empty string');
          const prevCopies = env.clipboardWriteTextCalls.length;
          shareBtn.click();
          await flush(2);
          assert.equal(env.clipboardWriteTextCalls.length, prevCopies + 1);
          const copiedUrl = env.clipboardWriteTextCalls.at(-1);
          assert.equal(copiedUrl, 'https://aegis-routing.github.io/#1x');
          code = '1x';
        } else {
          assert.ok(env.window.location.hash.startsWith('#'), `Non-default state must sync location.hash: ${JSON.stringify(s)}`);
          code = env.window.location.hash.slice(1);
        }

        assert.ok(code.length >= 2 && code.length <= 8, `Short code length must be 2..8, got "${code}"`);
        assert.match(code, CODE_RE, `Short code "${code}" does not match ${CODE_RE}`);
        assert.ok(!seenCodes.has(code), `Collision on short code "${code}"`);
        seenCodes.set(code, s);
      }

      assert.equal(seenCodes.size, 13312, 'All 13,312 UI states must map to 13,312 strictly unique short codes');
      for (const expectedCode of [
        '1x', '7h', '43', '7wf', '3h', 'fh', 'fhg', 'fho', 'bh', 'f3g', 'fxbig', 'fxbdig', 'fg',
        'fe', 'fey', 'fer', 'fc', 'fcf', 'fu', 'fui', 'fv', 'fvi', 'fvl', 'fvil', 'fp',
        'fi', 'fx', 'fm', 'fw', 'fwt', 'fwft', 'fha', 'fxm', 'fml', 'fwp', 'fxbdigm',
      ]) {
        assert.ok(seenCodes.has(expectedCode), `Expected canonical short code #${expectedCode} in bijection set`);
      }

      // 2. Round-trip every single one of the 13,312 short codes via hashchange from a distinct sentinel state.
      for (const [code, s] of seenCodes.entries()) {
        let sentinel;
        if (s.app === 'xkeen' && s.xkeenInbound === 'hybrid') {
          sentinel = s.mask === 0 ? '#feyg' : '#0eyo';
        } else if (s.mask === 0) {
          sentinel = s.plat === 'server'
            ? (s.dns === 'off' ? '#fe0ig' : '#fe0io')
            : (s.dns === 'off' ? '#f30g' : '#f30o');
        } else {
          sentinel = s.plat === 'router'
            ? (s.dns === 'off' ? '#030g' : '#030o')
            : (s.dns === 'off' ? '#0wftg' : '#0wfto');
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
        assertSelectedPlat(env, s.plat, `Round-trip #${code}: plat ${s.plat} mismatch`);
        assertSelectedApp(env, s.app, s.flavor, `Round-trip #${code}: app ${s.app}${s.flavor ? ':' + s.flavor : ''} mismatch`);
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
        if (XRAY_MODE_APPS.has(s.app)) {
          assert.equal(
            env.$('extra').querySelector(`[aria-labelledby="seg-xray"] [data-v="${s.xray}"]`).getAttribute('aria-pressed'),
            'true',
            `Round-trip #${code}: xray=${s.xray} mismatch`,
          );
        }
        if (s.app === 'wg') {
          assert.equal(
            env.$('extra').querySelector(`[aria-labelledby="seg-wg"] [data-v="${s.wg}"]`).getAttribute('aria-pressed'),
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
        if (s.app === 'xkeen') {
          if (s.lists.length === 0) env.$('lists').querySelector('[data-k="yandex"]').click();
          if (!s.dom && !s.ip) setDomIp(env, true, false);
          const inbBtn = env.$('out').querySelector(`[data-inb="${s.xkeenInbound}"]`);
          assert.ok(inbBtn, `Round-trip #${code}: missing [data-inb="${s.xkeenInbound}"]`);
          assert.equal(inbBtn.getAttribute('aria-pressed'), 'true', `Round-trip #${code}: xkeenInbound=${s.xkeenInbound} mismatch`);
        }
      }
      await flush();
    } finally {
      env.cleanup();
    }

    // 3. Backward compatibility & Wave-1/Wave-2 named short codes.
    const namedCodes = [
      { hash: '#1x',   canonical: '1x',   lists: ['yandex'],                             plat: 'windows', app: 'xray',         act: 'direct', dns: 'cf', xray: 'ext' },
      { hash: '#7h',   canonical: '7h',   lists: ['yandex', 'ru-services', 'vk'],        plat: 'ios',     app: 'happ',         act: 'direct', dns: 'cf' },
      { hash: '#7H',   canonical: '7h',   lists: ['yandex', 'ru-services', 'vk'],        plat: 'ios',     app: 'happ',         act: 'direct', dns: 'cf' },
      { hash: '#43',   canonical: '43',   lists: ['vk'],                                 plat: 'server',  app: '3xui',         act: 'block',  dns: 'cf' },
      { hash: '#7wf',  canonical: '7wf',  lists: ['yandex', 'ru-services', 'vk'],        plat: 'windows', app: 'wg',           act: 'direct', dns: 'cf', wg: 'full' },
      { hash: '#3h',   canonical: '3h',   lists: ['yandex', 'ru-services'],              plat: 'ios',     app: 'happ',         act: 'direct', dns: 'cf' },
      { hash: '#fh',   canonical: 'fh',   lists: ALL_LIST_KEYS,                          plat: 'ios',     app: 'happ',         act: 'direct', dns: 'cf' },
      { hash: '#fi',   canonical: 'fi',   lists: ALL_LIST_KEYS,                          plat: 'ios',     app: 'incy',         act: 'direct', dns: 'cf' },
      { hash: '#fx',   canonical: 'fx',   lists: ALL_LIST_KEYS,                          plat: 'windows', app: 'xray',         act: 'direct', dns: 'cf', xray: 'ext' },
      { hash: '#fm',   canonical: 'fm',   lists: ALL_LIST_KEYS,                          plat: 'windows', app: 'mihomo',       act: 'direct', dns: 'cf' },
      { hash: '#fw',   canonical: 'fw',   lists: ALL_LIST_KEYS,                          plat: 'windows', app: 'wg',           act: 'direct', dns: 'cf', wg: 'compact' },
      { hash: '#fhg',  canonical: 'fhg',  lists: ALL_LIST_KEYS,                          plat: 'ios',     app: 'happ',         act: 'direct', dns: 'gg' },
      { hash: '#fho',  canonical: 'fho',  lists: ALL_LIST_KEYS,                          plat: 'ios',     app: 'happ',         act: 'direct', dns: 'off' },
      { hash: '#bh',   canonical: 'bh',   lists: ['yandex', 'ru-services', 'whitelist'], plat: 'ios',     app: 'happ',         act: 'direct', dns: 'cf' },
      { hash: '#f3g',  canonical: 'f3g',  lists: ALL_LIST_KEYS,                          plat: 'server',  app: '3xui',         act: 'block',  dns: 'gg' },
      { hash: '#fxbig',canonical: 'fxbig',lists: ALL_LIST_KEYS,                          plat: 'windows', app: 'xray',         act: 'block',  dns: 'gg', xray: 'inline' },
      { hash: '#fe',   canonical: 'fe',   lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'xkeen',        act: 'direct', dns: 'cf', xray: 'ext', xkeenInbound: 'hybrid' },
      { hash: '#fey',  canonical: 'fey',  lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'xkeen',        act: 'direct', dns: 'cf', xray: 'ext', xkeenInbound: 'tproxy' },
      { hash: '#fer',  canonical: 'fer',  lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'xkeen',        act: 'direct', dns: 'cf', xray: 'ext', xkeenInbound: 'redirect' },
      { hash: '#fc',   canonical: 'fc',   lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'xkeen-mihomo', flavor: 'xkeen',   act: 'direct', dns: 'cf' },
      { hash: '#fcf',  canonical: 'fcf',  lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'xkeen-mihomo', flavor: 'openwrt', act: 'direct', dns: 'cf' },
      { hash: '#fu',   canonical: 'fu',   lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'openwrt-xray', act: 'direct', dns: 'cf', xray: 'ext' },
      { hash: '#fv',   canonical: 'fv',   lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'v2raya',       act: 'direct', dns: 'cf', xray: 'ext' },
      { hash: '#fvi',  canonical: 'fvi',  lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'v2raya',       act: 'direct', dns: 'cf', xray: 'inline' },
      { hash: '#fvl',  canonical: 'fvl',  lists: ALL_LIST_KEYS,                          plat: 'linux',   app: 'v2raya',       act: 'direct', dns: 'cf', xray: 'ext' },
      { hash: '#fp',   canonical: 'fp',   lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'podkop',       act: 'direct', dns: 'cf' },
      { hash: '#fwt',  canonical: 'fwt',  lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'wg',           act: 'direct', dns: 'cf', wg: 'compact' },
      { hash: '#fwft', canonical: 'fwft', lists: ALL_LIST_KEYS,                          plat: 'router',  app: 'wg',           act: 'direct', dns: 'cf', wg: 'full' },
      { hash: '#fha',  canonical: 'fha',  lists: ALL_LIST_KEYS,                          plat: 'android', app: 'happ',         act: 'direct', dns: 'cf' },
      { hash: '#fxm',  canonical: 'fxm',  lists: ALL_LIST_KEYS,                          plat: 'macos',   app: 'xray',         act: 'direct', dns: 'cf' },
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
        assertSelectedPlat(env, tc.plat, `${tc.hash}: plat mismatch`);
        assertSelectedApp(env, tc.app, tc.flavor || null, `${tc.hash}: app mismatch`);
        assert.equal(env.$('action').querySelector(`[data-k="${tc.act}"]`).getAttribute('aria-checked'), 'true', `${tc.hash}: act mismatch`);
        assert.equal(getDnsPressed(env, tc.dns), 'true', `${tc.hash}: dns mismatch`);
        if (tc.wg) {
          assert.equal(env.$('extra').querySelector(`[aria-labelledby="seg-wg"] [data-v="${tc.wg}"]`).getAttribute('aria-pressed'), 'true', `${tc.hash}: wg mismatch`);
        }
        if (tc.xray) {
          assert.equal(env.$('extra').querySelector(`[aria-labelledby="seg-xray"] [data-v="${tc.xray}"]`).getAttribute('aria-pressed'), 'true', `${tc.hash}: xray mismatch`);
        }
        if (tc.xkeenInbound) {
          selectXkeenCfgMode(env, 'full');
          await flush();
          assert.equal(env.$('out').querySelector(`[data-inb="${tc.xkeenInbound}"]`).getAttribute('aria-pressed'), 'true', `${tc.hash}: xkeenInbound mismatch`);
        }
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), `https://aegis-routing.github.io/#${tc.canonical}`, `${tc.hash} canonical share URL mismatch`);
      } finally {
        env.cleanup();
      }
    }

    // 4. All 18 one-way friendly hash aliases (plus uppercase & ?p= query fallback).
    const FRIENDLY_ALIAS_CASES = [
      { alias: 'xkeen',          canonical: 'fe',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'xkeen',        act: 'direct', xkeenInbound: 'hybrid' },
      { alias: 'xkeen-tproxy',   canonical: 'fey', lists: ALL_LIST_KEYS, plat: 'router',  app: 'xkeen',        act: 'direct', xkeenInbound: 'tproxy' },
      { alias: 'xkeen-redirect', canonical: 'fer', lists: ALL_LIST_KEYS, plat: 'router',  app: 'xkeen',        act: 'direct', xkeenInbound: 'redirect' },
      { alias: 'openwrt',        canonical: 'fcf', lists: ALL_LIST_KEYS, plat: 'router',  app: 'xkeen-mihomo', flavor: 'openwrt', act: 'direct' },
      { alias: 'nikki',          canonical: 'fcf', lists: ALL_LIST_KEYS, plat: 'router',  app: 'xkeen-mihomo', flavor: 'openwrt', act: 'direct' },
      { alias: 'openwrt-xray',   canonical: 'fu',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'openwrt-xray', act: 'direct', xray: 'ext' },
      { alias: 'passwall',       canonical: 'fu',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'openwrt-xray', act: 'direct', xray: 'ext' },
      { alias: 'passwall2',      canonical: 'fu',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'openwrt-xray', act: 'direct', xray: 'ext' },
      { alias: 'v2raya',         canonical: 'fvi', lists: ALL_LIST_KEYS, plat: 'router',  app: 'v2raya',       act: 'direct', xray: 'inline' },
      { alias: 'podkop',         canonical: 'fp',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'podkop',       act: 'direct' },
      { alias: 'homeproxy',      canonical: 'fp',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'podkop',       act: 'direct' },
      { alias: 'singbox',        canonical: 'fp',  lists: ALL_LIST_KEYS, plat: 'router',  app: 'podkop',       act: 'direct' },
      { alias: 'runet',          canonical: 'fx',  lists: ALL_LIST_KEYS, plat: 'windows', app: 'xray',         act: 'direct', xray: 'ext' },
      { alias: 'happ',           canonical: 'fh',  lists: ALL_LIST_KEYS, plat: 'ios',     app: 'happ',         act: 'direct' },
      { alias: 'incy',           canonical: 'fi',  lists: ALL_LIST_KEYS, plat: 'ios',     app: 'incy',         act: 'direct' },
      { alias: 'mihomo',         canonical: 'fm',  lists: ALL_LIST_KEYS, plat: 'windows', app: 'mihomo',       act: 'direct' },
      { alias: 'wg',             canonical: 'fw',  lists: ALL_LIST_KEYS, plat: 'windows', app: 'wg',           act: 'direct', wg: 'compact' },
      { alias: '3xui',           canonical: '43',  lists: ['vk'],        plat: 'server',  app: '3xui',         act: 'block' },
    ];
    assert.equal(FRIENDLY_ALIAS_CASES.length, 18, 'Expected all 18 friendly hash aliases');
    for (const tc of FRIENDLY_ALIAS_CASES) {
      const env = createSandbox({ hash: '#' + tc.alias });
      try {
        await flush();
        for (const lk of ALL_LIST_KEYS) {
          assert.equal(
            env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'),
            String(tc.lists.includes(lk)),
            `#${tc.alias}: list ${lk} mismatch`,
          );
        }
        assertSelectedPlat(env, tc.plat, `#${tc.alias}: plat mismatch`);
        assertSelectedApp(env, tc.app, tc.flavor || null, `#${tc.alias}: app mismatch`);
        assert.equal(env.$('action').querySelector(`[data-k="${tc.act}"]`).getAttribute('aria-checked'), 'true', `#${tc.alias}: act mismatch`);
        if (tc.xray) {
          assert.equal(env.$('extra').querySelector(`[aria-labelledby="seg-xray"] [data-v="${tc.xray}"]`).getAttribute('aria-pressed'), 'true', `#${tc.alias}: xray mismatch`);
        }
        if (tc.wg) {
          assert.equal(env.$('extra').querySelector(`[aria-labelledby="seg-wg"] [data-v="${tc.wg}"]`).getAttribute('aria-pressed'), 'true', `#${tc.alias}: wg mismatch`);
        }
        if (tc.xkeenInbound) {
          selectXkeenCfgMode(env, 'full');
          await flush();
          assert.equal(env.$('out').querySelector(`[data-inb="${tc.xkeenInbound}"]`).getAttribute('aria-pressed'), 'true', `#${tc.alias}: xkeenInbound mismatch`);
        }
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), `https://aegis-routing.github.io/#${tc.canonical}`, `#${tc.alias} must share canonical #${tc.canonical}`);
      } finally {
        env.cleanup();
      }
    }
    // Case-insensitive alias + ?p=alias + legacy inb= param
    {
      const env = createSandbox({ hash: '#XKEEN-TPROXY' });
      try {
        await flush();
        assertSelectedApp(env, 'xkeen');
        selectXkeenCfgMode(env, 'full');
        await flush();
        assert.equal(env.$('out').querySelector('[data-inb="tproxy"]').getAttribute('aria-pressed'), 'true');
      } finally {
        env.cleanup();
      }
    }
    {
      const env = createSandbox({ search: '?p=v2raya' });
      try {
        await flush();
        assert.equal(env.window.location.search, '');
        assert.equal(env.window.location.hash, '#fvi');
        assertSelectedApp(env, 'v2raya');
      } finally {
        env.cleanup();
      }
    }
    {
      const env = createSandbox({ hash: '#lists=yandex&app=xkeen&inb=redirect' });
      try {
        await flush();
        assertSelectedApp(env, 'xkeen');
        selectXkeenCfgMode(env, 'full');
        await flush();
        assert.equal(env.$('out').querySelector('[data-inb="redirect"]').getAttribute('aria-pressed'), 'true');
      } finally {
        env.cleanup();
      }
    }

    // 5. Edge case: reordered modifiers normalize to canonical order [b][d|n|0][i|f][g|o][y|r][p|a|w|m|l|t].
    for (const [reordered, canonical] of [['#fxigb', 'fxbig'], ['#7xib', '7xbi'], ['#fxmgib', 'fxbigm'], ['#feygb', 'febgy'], ['#fvli', 'fvil']]) {
      const env = createSandbox({ hash: reordered });
      try {
        await flush();
        env.$('share-btn').click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.at(-1), `https://aegis-routing.github.io/#${canonical}`);
      } finally {
        env.cleanup();
      }
    }

    // 6. Edge case: duplicate/conflicting modifiers AND non-XKeen y/r modifiers safely ignored -> stays default 1x.
    for (const badHash of [
      '#7xdd', '#7xdn', '#7xif', '#fxgg', '#fxgo', '#fxoo', '#fhpa',
      '#fxy', '#fxr', '#fuy', '#fur', '#fvy', '#fvr', '#fpy', '#fpr',
      '#fhy', '#fhr', '#fcy', '#fcr', '#f3y', '#f3r', '#feyr', '#feyy', '#ferr',
    ]) {
      const env = createSandbox({ hash: badHash });
      try {
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true', `${badHash} must keep default yandex`);
        assert.equal(env.$('lists').querySelector('[data-k="whitelist"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'windows', `${badHash} must keep default windows`);
        assertSelectedApp(env, 'xray', null, `${badHash} must keep default xray`);
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.$('preset-in').hidden, true);
      } finally {
        env.cleanup();
      }
    }

    // Unsupported platform modifier (e.g. happ on router #fht) must NEVER land happ on router.
    {
      const env = createSandbox({ hash: '#fht' });
      try {
        await flush();
        assert.notEqual(getSelectedPlat(env), 'router', '#fht must never place happ on unsupported router platform');
      } finally {
        env.cleanup();
      }
    }

    // 7. Query-string fallbacks ?f3, ?43, ?p=7wf, ?fe, ?fwt, ?fey, ?fu, ?fvi, ?fp -> normalize search -> '' and hash -> #...
    for (const [search, expectedHash] of [
      ['?f3', '#f3'], ['?43', '#43'], ['?p=7wf', '#7wf'], ['?fe', '#fe'], ['?fwt', '#fwt'],
      ['?fey', '#fey'], ['?fu', '#fu'], ['?fvi', '#fvi'], ['?fp', '#fp'],
    ]) {
      const env = createSandbox({ search });
      try {
        await flush();
        assert.equal(env.window.location.search, '', `${search} must normalize location.search to empty string`);
        assert.equal(env.window.location.hash, expectedHash, `${search} must normalize location.hash to ${expectedHash}`);
        assert.ok(env.historyCalls.length >= 1, `${search} must invoke history.replaceState`);
      } finally {
        env.cleanup();
      }
    }
  });

  test('Interactive Configurator Flows in DOM & Zero-Leak Privacy Gate (XKeen, HY2->mihomo, XHTTP->Xray, Router WG .conf)', async () => {
    const SECRET_UUID = '9a8b7c6d-5e4f-3a2b-1c0d-fedcba987654';
    const SECRET_PBK = 'UltraSecretPbkTokenXYZ987654';
    const VLESS_KEY = `vless://${SECRET_UUID}@edge.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=ab12cd34&spx=%2F&fp=chrome&sni=gateway.icloud.com#MyRouter`;
    const HY2_SECRET = 'SuperSecretHy2Password99';
    const HY2_KEY = `hy2://${HY2_SECRET}@hy2router.example.com:8443?sni=hy2router.example.com&obfs=salamander&obfs-password=ObfsHidden88#MyHy2`;
    const XHTTP_KEY = `vless://${SECRET_UUID}@xhttp.example.com:443?type=xhttp&mode=auto&path=%2Fx&security=reality&pbk=${SECRET_PBK}&sni=example.com&flow=xtls-rprx-vision#MyXhttp`;

    // 1. Pasting VLESS Reality key on #fe (xkeen) -> summary chip without UUID, focus preserved, mask toggle,
    //    download 04_outbounds.json / 05_routing.json / 02_dns.json, and ZERO secret leak to hash/#share-url/storage/fetch!
    {
      const env = createSandbox({ hash: '#fe' });
      try {
        await flush();
        assertSelectedPlat(env, 'router');
        assertSelectedApp(env, 'xkeen');
        selectXkeenCfgMode(env, 'full');
        await flush();
        assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА РОУТЕРЕ'), '#flow must display "ФИЛЬТР НА РОУТЕРЕ" on #fe');

        const keysEl = env.$('cfg-keys');
        assert.ok(keysEl, '#cfg-keys textarea must be mounted on #fe (xkeen)');
        keysEl.focus();
        keysEl.value = VLESS_KEY;
        keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush();

        assert.equal(env.document.activeElement, keysEl, 'Typing/pasting in #cfg-keys must preserve textarea focus');

        const nodesBox = env.$('out').querySelector('.ae-cfg__nodes');
        assert.ok(nodesBox && nodesBox.textContent.trim().length > 0, 'Summary chip must appear in .ae-cfg__nodes after pasting VLESS key');
        assert.ok(/VLESS|Reality|edge\.example\.com/i.test(nodesBox.textContent), `Summary chip should describe parsed node: ${nodesBox.textContent}`);
        assert.ok(!nodesBox.textContent.includes(SECRET_UUID), 'Summary chip MUST NOT expose UUID');
        assert.ok(!nodesBox.textContent.includes(SECRET_PBK), 'Summary chip MUST NOT expose Reality pbk');

        // Mask toggle button toggles .is-masked on #cfg-keys.
        const maskBtn = env.$('cfg-mask');
        assert.ok(maskBtn, '#cfg-mask button must exist');
        maskBtn.click();
        await flush();
        assert.ok(keysEl.classList.contains('is-masked'), 'Clicking #cfg-mask must toggle .is-masked on #cfg-keys');

        // Click Скачать 04_outbounds.json, Скачать 05_routing.json, Скачать 02_dns.json.
        for (const fname of ['04_outbounds.json', '05_routing.json', '02_dns.json']) {
          const dlBtn = findDownloadControl(env.$('out'), fname);
          assert.ok(dlBtn, `Download button for "${fname}" must be rendered on #fe after pasting key`);
          const prevDls = env.downloadClicks.length;
          dlBtn.click();
          await flush(4);
          assert.equal(env.downloadClicks.length, prevDls + 1, `Clicking download for ${fname} must trigger _onDownloadClick`);
          const { filename, text } = await getLastDownloadedText(env);
          assert.equal(filename, fname, `Download filename mismatch: expected ${fname}, got ${filename}`);
          const parsed = JSON.parse(text);
          if (fname === '04_outbounds.json') {
            assert.equal(parsed.outbounds[0].settings.vnext, undefined, '04_outbounds.json must use Xray v26+ flat settings');
            assert.equal(parsed.outbounds[0].settings.id, SECRET_UUID);
          } else if (fname === '05_routing.json') {
            assert.ok(parsed.routing.rules[0].inboundTag.includes('force-proxy-redirect'));
            assert.ok(parsed.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:yandex')));
          } else if (fname === '02_dns.json') {
            assert.ok(parsed.dns.servers.includes('1.1.1.1'));
            assert.ok(parsed.dns.servers.some((s) => typeof s === 'object' && s.address === '77.88.8.8'));
          }
        }

        // Open Share QR sheet & click #share-btn so #share-url and clipboard are populated, then verify ZERO secret leak!
        env.$('qr-btn').click();
        await flush();
        env.$('share-btn').click();
        await flush();
        assert.equal(env.$('share-url').textContent, 'https://aegis-routing.github.io/#fe');
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#fe');

        const secretNeedles = [
          SECRET_UUID,
          SECRET_UUID.slice(0, 8),
          SECRET_UUID.slice(-12),
          SECRET_PBK,
          'edge.example.com',
          'vless://',
        ];
        assertNoSecretLeak(env, secretNeedles, 'XKeen VLESS Reality');
      } finally {
        env.cleanup();
      }
    }

    // 2. Pasting hy2:// key on #fe (xkeen) shows 1-click 'Переключить на XKeen (mihomo)',
    //    clicking switches to xkeen-mihomo keeping cfgState.rawKeys intact & producing config.yaml!
    {
      const env = createSandbox({ hash: '#fe' });
      try {
        await flush();
        const keysEl = env.$('cfg-keys');
        assert.ok(keysEl);
        keysEl.value = HY2_KEY;
        keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush();

        const switchBtn = findButtonByText(env.$('out'), /Переключить на XKeen \(mihomo\)/i);
        assert.ok(switchBtn, 'Pasting hy2:// on #fe must show 1-click "Переключить на XKeen (mihomo)" button');
        switchBtn.click();
        await flush();

        assertSelectedPlat(env, 'router');
        assertSelectedApp(env, 'xkeen-mihomo', 'xkeen');
        assert.equal(env.window.location.hash, '#fc', 'Switching to XKeen (mihomo) must sync hash to #fc');
        assert.equal(
          env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]')?.getAttribute('aria-pressed'),
          'true',
          'Switching to XKeen (mihomo) from #fe Lazy Mode must land in mihomo lazy mode',
        );

        const nextKeysEl = env.$('cfg-keys');
        assert.ok(nextKeysEl && nextKeysEl.value.includes(HY2_KEY), 'Switching to XKeen (mihomo) must keep cfgState.rawKeys intact');

        selectXkeenCfgMode(env, 'full');
        await flush();
        const dlYamlBtn = findDownloadControl(env.$('out'), 'config.yaml');
        assert.ok(dlYamlBtn, 'XKeen (mihomo) full mode must render download button for config.yaml');
        const prevDls = env.downloadClicks.length;
        dlYamlBtn.click();
        await flush(4);
        assert.equal(env.downloadClicks.length, prevDls + 1, 'Clicking config.yaml download must trigger _onDownloadClick');
        const { filename, text } = await getLastDownloadedText(env);
        assert.equal(filename, 'config.yaml');
        assert.ok(text.includes('hysteria2'), 'Downloaded config.yaml must contain hysteria2 proxy');
        assert.ok(text.includes(HY2_SECRET), 'Downloaded config.yaml must preserve hy2 password');
        assert.match(text, /^tproxy-port:\s*1181$/m);
        assert.match(text, /^redir-port:\s*1182$/m);

        // Reverse 1-click switch: paste XHTTP key on #fc -> 'Переключить на XKeen (Xray)' -> #fe with rawKeys preserved.
        const fullKeysEl = env.$('cfg-keys');
        fullKeysEl.value = XHTTP_KEY;
        fullKeysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush();
        const toXrayBtn = findButtonByText(env.$('out'), /Переключить на XKeen \(Xray\)/i);
        assert.ok(toXrayBtn, 'Pasting XHTTP key on #fc must show 1-click "Переключить на XKeen (Xray)" button');
        toXrayBtn.click();
        await flush();
        assertSelectedApp(env, 'xkeen');
        assert.equal(env.window.location.hash, '#fe');
        assert.ok(env.$('cfg-keys').value.includes(XHTTP_KEY), 'Switching back to XKeen (Xray) must keep cfgState.rawKeys intact');

        // Clear button empties #cfg-keys.
        const clearBtn = env.$('cfg-clear');
        if (clearBtn) {
          clearBtn.click();
          await flush();
          assert.equal(env.$('cfg-keys').value, '', 'Clicking #cfg-clear must clear #cfg-keys');
        }

        env.$('qr-btn').click();
        await flush();
        assertNoSecretLeak(env, [HY2_SECRET, 'ObfsHidden88', 'hy2://', SECRET_UUID, SECRET_PBK], 'HY2->mihomo->XHTTP');
      } finally {
        env.cleanup();
      }
    }

    // 3. Router WireGuard (#fwt) .conf merge & download (aegis-wg.conf) + zero-leak privacy check.
    {
      const PRIVATE_KEY = 'RouterPrivateKeySecret12345678901234567890A=';
      const sampleAwg = [
        '[Interface]',
        `PrivateKey = ${PRIVATE_KEY}`,
        'Address = 10.7.0.2/32',
        'DNS = 9.9.9.9',
        'Jc = 6',
        'Jmin = 50',
        'Jmax = 100',
        'S1 = 20',
        'S2 = 30',
        'H1 = 111111',
        'H2 = 222222',
        'H3 = 333333',
        'H4 = 444444',
        '',
        '[Peer]',
        'PublicKey = PeerPublicKey12345678901234567890123456789B=',
        'Endpoint = 198.51.100.7:51820',
        'AllowedIPs = 0.0.0.0/0, ::/0',
      ].join('\n');

      const env = createSandbox({ hash: '#fwt' });
      try {
        await flush();
        assertSelectedPlat(env, 'router');
        assertSelectedApp(env, 'wg');
        assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА РОУТЕРЕ'), '#flow must display "ФИЛЬТР НА РОУТЕРЕ" on #fwt');

        const wgIn = env.$('cfg-wg-in');
        assert.ok(wgIn, '#cfg-wg-in textarea must be rendered by default on router WireGuard (#fwt)');
        const wgFile = env.$('cfg-wg-file');
        assert.ok(wgFile && wgFile.type === 'file', '#cfg-wg-file file picker must be present on router WireGuard');

        wgIn.value = sampleAwg;
        wgIn.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush(12);

        const dlConfBtn = findDownloadControl(env.$('out'), 'aegis-wg.conf')
          || findClickableByText(env.$('out'), /Скачать\s+готовый/i);
        assert.ok(dlConfBtn, 'Router WireGuard must render download button for aegis-wg.conf');
        const prevDls = env.downloadClicks.length;
        dlConfBtn.click();
        await flush(12);

        assert.equal(env.downloadClicks.length, prevDls + 1, 'Clicking aegis-wg.conf download must trigger _onDownloadClick');
        const { filename, text } = await getLastDownloadedText(env);
        assert.equal(filename, 'aegis-wg.conf');
        assert.ok(text.includes(`PrivateKey = ${PRIVATE_KEY}`), 'Merged .conf must preserve PrivateKey');
        assert.ok(text.includes('Jc = 6') && text.includes('H1 = 111111') && text.includes('H4 = 444444'), 'Merged .conf must preserve AmneziaWG params');
        assert.ok(text.includes('AllowedIPs = 1.0.0.0/8, 2.0.0.0/7, 4.0.0.0/6'), 'Merged .conf must inject fetched Aegis AllowedIPs');
        assert.ok(!text.includes('0.0.0.0/0'), 'Merged .conf must replace original 0.0.0.0/0 AllowedIPs');
        assert.ok(text.includes('DNS = 1.1.1.1, 1.0.0.1'), 'Merged .conf must inject selected Cloudflare DNS');

        env.$('qr-btn').click();
        await flush();
        assertNoSecretLeak(env, [PRIVATE_KEY, PRIVATE_KEY.slice(0, 12), '198.51.100.7'], 'Router WireGuard .conf');
      } finally {
        env.cleanup();
      }
    }
  });

  test('Wave-2 (#2): zero 0-byte download & empty preview on incompatible xhttp key (#fc, #fm) and no DIRECT download on empty #fm full mode', async () => {
    const XHTTP_KEY = 'vless://11111111-2222-3333-4444-555555555555@xh.example.com:443?security=reality&sni=ya.ru&pbk=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg&type=xhttp#XH';

    // 1. #fc (xkeen-mihomo) with incompatible xhttp VLESS key -> 0 .ae-cfg__dl buttons, 0 empty .ae-cfg__preview .gx-code boxes.
    {
      const env = createSandbox({ hash: '#fc' });
      try {
        await flush();
        assertSelectedApp(env, 'xkeen-mihomo', 'xkeen');
        const keysEl = env.$('cfg-keys');
        assert.ok(keysEl, '#cfg-keys must be mounted on #fc');
        keysEl.value = XHTTP_KEY;
        keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush();

        const dlBtns = env.$('out').querySelectorAll('.ae-cfg__dl button');
        assert.equal(dlBtns.length, 0, '#fc with incompatible xhttp key must render ZERO .ae-cfg__dl button controls');
        const previewBoxes = env.$('out').querySelectorAll('.ae-cfg__preview .gx-code');
        assert.equal(previewBoxes.length, 0, '#fc with incompatible xhttp key must render ZERO .ae-cfg__preview .gx-code boxes');
        for (const box of previewBoxes) {
          const codeEl = box.querySelector('code');
          assert.ok(codeEl && codeEl.textContent.trim().length > 0, 'Empty .ae-cfg__preview .gx-code box is forbidden');
        }
        assert.ok(findButtonByText(env.$('out'), /Переключить/i), '#fc with xhttp key must still offer 1-click core switch');
      } finally {
        env.cleanup();
      }
    }

    // 2. #fm (mihomo) with empty #cfg-keys in full mode -> NO 'Скачать aegis-mihomo.yaml' download button with proxies: ["DIRECT"].
    //    Then paste incompatible xhttp key -> 0 .ae-cfg__dl buttons and 0 empty .ae-cfg__preview .gx-code boxes.
    {
      const env = createSandbox({ hash: '#fm' });
      try {
        await flush();
        assertSelectedApp(env, 'mihomo');
        const keysEl = env.$('cfg-keys');
        assert.ok(keysEl, '#cfg-keys must be mounted on #fm in full mode');
        assert.equal(keysEl.value, '', '#cfg-keys starts empty on #fm');

        const emptyDlBtn = findButtonByText(env.$('out'), /Скачать\s+aegis-mihomo\.yaml/i);
        assert.equal(emptyDlBtn, undefined, '#fm with empty #cfg-keys in full mode must NOT render "Скачать aegis-mihomo.yaml" (proxies: ["DIRECT"])');
        assert.equal(
          env.$('out').querySelectorAll('.ae-cfg__dl button').length,
          0,
          '#fm with empty #cfg-keys in full mode must render ZERO .ae-cfg__dl download buttons',
        );

        keysEl.value = XHTTP_KEY;
        keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
        await flush();

        assert.equal(
          env.$('out').querySelectorAll('.ae-cfg__dl button').length,
          0,
          '#fm with incompatible xhttp key must render ZERO .ae-cfg__dl button controls',
        );
        assert.equal(
          env.$('out').querySelectorAll('.ae-cfg__preview .gx-code').length,
          0,
          '#fm with incompatible xhttp key must render ZERO .ae-cfg__preview .gx-code boxes',
        );
        assert.ok(findButtonByText(env.$('out'), /Переключить/i), '#fm with xhttp key must still offer 1-click core switch');
      } finally {
        env.cleanup();
      }
    }
  });

  test('Wave-2 (#8): multi-key #fe renders primary "Скачать все файлы", "Предпросмотр файлов" label, and ARIA tablist/tabpanel linkage', async () => {
    const SECRET_UUID = '9a8b7c6d-5e4f-3a2b-1c0d-fedcba987654';
    const SECRET_PBK = 'UltraSecretPbkTokenXYZ987654';
    const SECRET_PASS = 'SuperSecretTrojan99';
    const KEY_1 = `vless://${SECRET_UUID}@nl.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=ab12cd34&fp=chrome&sni=gateway.icloud.com#NL-Main`;
    const KEY_2 = `trojan://${SECRET_PASS}@fi.example.com:443?security=tls&sni=fi.example.com#FI-Backup`;

    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assertSelectedApp(env, 'xkeen');
      selectXkeenCfgMode(env, 'full');
      await flush();
      const keysEl = env.$('cfg-keys');
      assert.ok(keysEl);
      keysEl.value = `${KEY_1}\n${KEY_2}`;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      // Primary multi-file bundle button 'Скачать все файлы'
      const bundleBtn = findButtonByText(env.$('out'), /Скачать все файлы/i);
      assert.ok(bundleBtn, 'Multi-key #fe must render "Скачать все файлы" bundle button');
      assert.ok(bundleBtn.classList.contains('ga-btn--primary'), '"Скачать все файлы" must be a primary (.ga-btn--primary) button');

      // Visible 'Предпросмотр файлов' label
      const previewLabel = env.$('out').querySelector('.ae-cfg__preview-h')
        || env.$('out').querySelectorAll('span, div, p, h3, h4, label').find(
          (el) => el.children.length === 0 && /Предпросмотр файлов/i.test(el.textContent),
        );
      assert.ok(
        previewLabel && /Предпросмотр файлов/i.test(previewLabel.textContent),
        'Multi-key #fe must render a visible "Предпросмотр файлов" label',
      );

      // ARIA tablist -> tabs -> #cfg-tabpanel linkage
      const tablist = env.$('out').querySelector('[role="tablist"]');
      assert.ok(tablist, 'Multi-key #fe must render [role="tablist"]');
      const tabs = tablist.querySelectorAll('[role="tab"]');
      assert.ok(tabs.length >= 5, `Multi-key #fe must render >= 5 file tabs, got ${tabs.length}`);
      for (const tab of tabs) {
        assert.ok(tab.id && tab.id.length > 0, `Every role="tab" must have a non-empty id: ${tab.textContent}`);
        assert.equal(
          tab.getAttribute('aria-controls'),
          'cfg-tabpanel',
          `Every role="tab" must have aria-controls="cfg-tabpanel" (tab: ${tab.textContent})`,
        );
      }

      const tabpanel = env.$('cfg-tabpanel');
      assert.ok(tabpanel, 'Multi-key #fe must render #cfg-tabpanel');
      assert.equal(tabpanel.getAttribute('role'), 'tabpanel', '#cfg-tabpanel must have role="tabpanel"');
      const activeTab = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
      assert.ok(activeTab, 'One tab must be aria-selected="true"');
      assert.equal(
        tabpanel.getAttribute('aria-labelledby'),
        activeTab.id,
        `#cfg-tabpanel aria-labelledby must match active tab id "${activeTab.id}"`,
      );

      // Switching tabs updates aria-selected and #cfg-tabpanel aria-labelledby
      tabs[1].click();
      await flush();
      assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
      assert.equal(env.$('cfg-tabpanel').getAttribute('aria-labelledby'), tabs[1].id);

      // Multi-key node summary chips include proxy-1/proxy-2 + safe remarks without leaking secrets
      const nodesText = env.$('out').querySelector('.ae-cfg__nodes')?.textContent || '';
      assert.ok(nodesText.includes('proxy-1') && nodesText.includes('NL-Main'), `Multi-key .ae-cfg__nodes must include proxy-1 and NL-Main: ${nodesText}`);
      assert.ok(nodesText.includes('proxy-2') && nodesText.includes('FI-Backup'), `Multi-key .ae-cfg__nodes must include proxy-2 and FI-Backup: ${nodesText}`);
      assert.ok(!nodesText.includes(SECRET_UUID) && !nodesText.includes(SECRET_PBK) && !nodesText.includes(SECRET_PASS));
    } finally {
      env.cleanup();
    }
  });

  test('Wave-2 (#9): cross-core warning alert on #fe (hy2://) does not repeat "не поддерживает" twice', async () => {
    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assertSelectedApp(env, 'xkeen');
      const keysEl = env.$('cfg-keys');
      assert.ok(keysEl);
      keysEl.value = 'hy2://pass@example.com:443';
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      const warnAlerts = env.$('out').querySelectorAll('.gx-al--warning');
      assert.ok(warnAlerts.length >= 1, 'Pasting hy2:// on #fe must render a warning alert');
      const switchAlert = warnAlerts.find((a) => findButtonByText(a, /Переключить/i)) || warnAlerts[0];
      const alertText = switchAlert.textContent;
      const occurrences = alertText.match(/не\s+поддерживает/gi) || [];
      assert.ok(
        occurrences.length <= 1,
        `Cross-core warning alert must NOT repeat "не поддерживает" twice (found ${occurrences.length}): ${alertText}`,
      );
    } finally {
      env.cleanup();
    }
  });

  test('Wave-3 (#85 #2): invalid & WireGuard paste on #fe (По ключу VPN) omits .ae-cfg__dl & .ae-cfg__tabs with warning, clearing restores starter files', async () => {
    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'xkeen');
      selectXkeenCfgMode(env, 'full');
      await flush();

      const keysEl = env.$('cfg-keys');
      assert.ok(keysEl, '#cfg-keys must be mounted on #fe in full mode');
      assert.equal(keysEl.value, '', '#cfg-keys must start empty on #fe');
      const getCfgOut = () => {
        const box = env.$('out').querySelector('.ae-cfg__out');
        assert.ok(box, '.ae-cfg__out must be mounted on #fe');
        return box;
      };

      // Initial empty state renders 5 starter template files in tidy order and zero configurator warnings.
      assert.ok(getCfgOut().querySelector('.ae-cfg__dl'), 'Initial empty #fe must render .ae-cfg__dl starter downloads');
      assert.ok(findButtonByText(getCfgOut(), /Скачать все файлы \(5\)/i), 'Initial empty #fe must show "Скачать все файлы (5)"');
      assert.ok(getCfgOut().querySelector('.ae-cfg__tabs'), 'Initial empty #fe must render .ae-cfg__tabs preview tabs');
      assert.deepEqual(
        getCfgOut().querySelectorAll('.ae-cfg__tabs [role="tab"]').map((t) => t.textContent.trim()),
        ['02_dns.json', '03_inbounds.json', '05_routing.json', 'xkeen.json', 'aegis-xkeen-update.sh'],
        'Initial empty #fe must have the 5 starter file tabs in tidy order',
      );
      assert.ok(env.$('cfg-tabpanel'), 'Initial empty #fe must render #cfg-tabpanel');
      assert.equal(getCfgOut().querySelectorAll('.gx-al--warning').length, 0, 'Initial empty #fe must have zero .gx-al--warning inside .ae-cfg__out');

      // 1. Paste unrecognized garbage text -> omit .ae-cfg__dl and .ae-cfg__tabs, show .gx-al--warning
      keysEl.value = 'random-broken-key';
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      assert.equal(getCfgOut().querySelectorAll('.ae-cfg__dl').length, 0, '#fe with "random-broken-key" must omit .ae-cfg__dl');
      assert.equal(getCfgOut().querySelectorAll('.ae-cfg__tabs').length, 0, '#fe with "random-broken-key" must omit .ae-cfg__tabs');
      assert.equal(Boolean(env.$('cfg-tabpanel')), false, '#fe with "random-broken-key" must omit #cfg-tabpanel');
      {
        const warns = getCfgOut().querySelectorAll('.gx-al--warning');
        assert.ok(warns.length >= 1, '#fe with "random-broken-key" must render .gx-al--warning inside .ae-cfg__out');
        assert.match(warns.map((w) => w.textContent).join(' '), /[А-Яа-яЁё]/, 'Diagnostic warning must be in Russian');
      }

      // 2. Paste WireGuard .conf -> omit .ae-cfg__dl and .ae-cfg__tabs, show WireGuard .gx-al--warning
      keysEl.value = '[Interface]\nPrivateKey = abc';
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      assert.equal(getCfgOut().querySelectorAll('.ae-cfg__dl').length, 0, '#fe with WireGuard .conf must omit .ae-cfg__dl');
      assert.equal(getCfgOut().querySelectorAll('.ae-cfg__tabs').length, 0, '#fe with WireGuard .conf must omit .ae-cfg__tabs');
      assert.equal(Boolean(env.$('cfg-tabpanel')), false, '#fe with WireGuard .conf must omit #cfg-tabpanel');
      {
        const warns = getCfgOut().querySelectorAll('.gx-al--warning');
        assert.ok(warns.length >= 1, '#fe with WireGuard .conf must render .gx-al--warning inside .ae-cfg__out');
        const warnText = warns.map((w) => w.textContent).join(' ');
        assert.match(warnText, /WireGuard/i, `WireGuard warning on #fe must mention WireGuard: ${warnText}`);
        assert.match(warnText, /[А-Яа-яЁё]/, `WireGuard warning on #fe must be in Russian: ${warnText}`);
      }

      // 3. Clear #cfg-keys via input -> starter template files return cleanly with zero configurator warnings
      keysEl.value = '';
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      assert.ok(getCfgOut().querySelector('.ae-cfg__dl'), 'Clearing #cfg-keys must restore .ae-cfg__dl');
      assert.ok(findButtonByText(getCfgOut(), /Скачать все файлы \(5\)/i), 'Clearing #cfg-keys must restore "Скачать все файлы (5)"');
      assert.ok(getCfgOut().querySelector('.ae-cfg__tabs'), 'Clearing #cfg-keys must restore .ae-cfg__tabs');
      assert.deepEqual(
        getCfgOut().querySelectorAll('.ae-cfg__tabs [role="tab"]').map((t) => t.textContent.trim()),
        ['02_dns.json', '03_inbounds.json', '05_routing.json', 'xkeen.json', 'aegis-xkeen-update.sh'],
        'Clearing #cfg-keys must restore the 5 starter template file tabs in tidy order',
      );
      assert.ok(env.$('cfg-tabpanel')?.querySelector('code')?.textContent.trim().length > 0, 'Clearing #cfg-keys must restore non-empty #cfg-tabpanel');
      assert.equal(getCfgOut().querySelectorAll('.gx-al--warning').length, 0, 'Clearing #cfg-keys must clear .gx-al--warning inside .ae-cfg__out');

      // 4. Repeat invalid paste and clear via #cfg-clear button
      keysEl.value = 'random-broken-key';
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      assert.equal(getCfgOut().querySelectorAll('.ae-cfg__dl').length, 0);
      const clearBtn = env.$('cfg-clear');
      assert.ok(clearBtn, '#cfg-clear button must exist on #fe');
      clearBtn.click();
      await flush();
      assert.equal(keysEl.value, '');
      assert.ok(getCfgOut().querySelector('.ae-cfg__dl'), 'Clicking #cfg-clear must restore .ae-cfg__dl');
      assert.ok(getCfgOut().querySelector('.ae-cfg__tabs'), 'Clicking #cfg-clear must restore .ae-cfg__tabs');
      assert.equal(getCfgOut().querySelectorAll('.gx-al--warning').length, 0, 'Clicking #cfg-clear must clear .gx-al--warning inside .ae-cfg__out');
    } finally {
      env.cleanup();
    }
  });

  test('Wave-3 (#85 #4): Share QR modal isolates background with #page.inert = true and restores false on Escape, #share-close, and backdrop click', async () => {
    const env = createSandbox({ hash: '#fh' });
    try {
      await flush();
      const page = env.$('page');
      const qrBtn = env.$('qr-btn');
      const shareBack = env.$('share-back');
      const shareSheet = env.$('share-sheet');
      const shareClose = env.$('share-close');

      assert.ok(page && qrBtn && shareBack && shareSheet && shareClose);
      assert.equal(page.inert, false, '#page.inert must start false');
      assert.equal(shareBack.hidden, true);

      // 1. Open -> #page.inert === true; Escape -> #page.inert === false
      qrBtn.click();
      await flush();
      assert.equal(shareBack.hidden, false);
      assert.equal(page.inert, true, 'Opening #qr-btn must set #page.inert === true');
      assert.equal(shareBack.inert, false, '#share-back modal container must NOT be inert');
      assert.equal(shareSheet.inert, false, '#share-sheet dialog must NOT be inert');

      env.document.dispatchEvent(new MockEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await flush();
      assert.equal(shareBack.hidden, true);
      assert.equal(page.inert, false, 'Closing Share QR via Escape must restore #page.inert === false');

      // 2. Open -> #page.inert === true; #share-close -> #page.inert === false
      qrBtn.click();
      await flush();
      assert.equal(page.inert, true, 'Re-opening #qr-btn must set #page.inert === true');

      shareClose.click();
      await flush();
      assert.equal(shareBack.hidden, true);
      assert.equal(page.inert, false, 'Closing Share QR via #share-close must restore #page.inert === false');

      // 3. Dismiss #dog -> open #qr-btn -> backdrop click -> #page.inert === false & #dog-tab usable
      const dogHide = env.$('dog-hide');
      if (dogHide) {
        dogHide.click();
        await flush();
      }
      qrBtn.click();
      await flush();
      assert.equal(page.inert, true, 'Opening #qr-btn with dismissed dog must set #page.inert === true');

      shareBack.click();
      await flush();
      assert.equal(shareBack.hidden, true);
      assert.equal(page.inert, false, 'Closing Share QR via backdrop click must restore #page.inert === false');
      assert.equal(env.$('dog-tab').inert, false, '#dog-tab must not remain inert after Share QR closes');
    } finally {
      env.cleanup();
    }
  });

  test('Wave-3 Corner-Case Stress (DOM): messy Telegram dump live Step-1/Step-3/DNS toggling updates #cfg-tabpanel and #flow with zero secret leaks', async () => {
    const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
    const UUID_1 = '12345678-9abc-4def-8123-456789abcdef';
    const PBK_1 = 'StressRealityPubKey9876543210ABC';
    const SID_1 = 'deadbeef';
    const TROJAN_PASS = 'Tr0j4nStr3ssPass99';
    const SS_SRV_KEY = 'ServerKeyStressA111111111111111111111111111=';
    const SS_USR_KEY = 'UserKeyStressB222222222222222222222222222=';
    const SS_PASS = `${SS_SRV_KEY}:${SS_USR_KEY}`;
    const UUID_4 = 'fedcba98-7654-4321-9876-543210fedcba';

    const KEY_IPV6 = `vless://${UUID_1}@[2001:db8::1]:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${PBK_1}&sid=${SID_1}&fp=chrome&sni=gateway.icloud.com#%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0%20%F0%9F%9A%80`;
    const KEY_IDN = `trojan://${TROJAN_PASS}@xn--80a1acny.xn--p1ai:443?security=tls&sni=xn--80a1acny.xn--p1ai&alpn=h2,http%2F1.1&fp=chrome#%D0%A0%D0%B5%D0%B7%D0%B5%D1%80%D0%B2%20%F0%9F%9B%A1`;
    const KEY_SS2022 = `ss://${b64('2022-blake3-aes-256-gcm:' + SS_PASS)}@ss2022.example.net:8443#SS2022-%D0%A3%D0%B7%D0%B5%D0%BB`;
    const KEY_B64_VLESS = `vless://${UUID_4}@b64node.example.org:443?type=ws&security=tls&path=%2Fws&host=b64node.example.org&sni=b64node.example.org#B64-%D0%9D%D0%BE%D0%B4%D0%B0`;
    const B64_BLOB = b64(`${KEY_IDN}\n${KEY_B64_VLESS}`);

    const messyTelegramDump = [
      'Forwarded from ⚡️ VPN Клуб «Антенка» 🛰',
      'Привет! Держи свежие ключи для роутера 👇🔥',
      `1️⃣ «${KEY_IPV6}»`,
      `🔁 Дубль: (${KEY_IPV6}).`,
      `2️⃣ \`${KEY_IDN}\`;`,
      `3️⃣ ${KEY_SS2022}!`,
      `4️⃣ Подписка Base64 📦: ${B64_BLOB}`,
    ].join('\n');

    const secretNeedles = [
      UUID_1, UUID_1.slice(0, 8), PBK_1, SID_1,
      TROJAN_PASS, SS_PASS, SS_SRV_KEY, SS_USR_KEY,
      UUID_4, UUID_4.slice(0, 8), B64_BLOB.slice(0, 24),
      'vless://', 'trojan://', 'ss://',
    ];

    const clickTabByName = async (env, filename) => {
      const tab = env.$('out').querySelectorAll('.ae-cfg__tabs [role="tab"]').find((t) => t.textContent.trim() === filename);
      assert.ok(tab, `Expected file preview tab "${filename}"`);
      tab.click();
      await flush();
      return env.$('cfg-tabpanel').querySelector('code').textContent;
    };

    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'xkeen');
      selectXkeenCfgMode(env, 'full');
      await flush();

      const keysEl = env.$('cfg-keys');
      assert.ok(keysEl);
      keysEl.value = messyTelegramDump;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      // 1. Verify exact 4 deduplicated node chips, decoded Cyrillic+emoji remarks, and zero secret leaks in .ae-cfg__nodes
      const nodesBox = env.$('out').querySelector('.ae-cfg__nodes');
      assert.ok(nodesBox, '.ae-cfg__nodes must render after pasting messy Telegram dump');
      const nodeChips = nodesBox.querySelectorAll('.gx-chip');
      assert.equal(nodeChips.length, 4, `Expected 4 deduplicated node chips, got ${nodeChips.length}`);
      const nodesText = nodesBox.textContent;
      for (const expectedFrag of ['proxy-1', 'Москва 🚀', '[2001:db8::1]:443', 'proxy-2', 'xn--80a1acny.xn--p1ai:443', 'proxy-3', 'SS2022-Узел', 'proxy-4', 'b64node.example.org:443']) {
        assert.ok(nodesText.includes(expectedFrag), `.ae-cfg__nodes missing "${expectedFrag}": ${nodesText}`);
      }
      for (const sec of secretNeedles) {
        assert.ok(!nodesText.includes(sec), `.ae-cfg__nodes leaked secret "${sec}": ${nodesText}`);
      }

      // 2. Verify all 7 XKeen tabs in tidy order and valid JSON in 04_outbounds.json & 05_routing.json
      assert.deepEqual(
        env.$('out').querySelectorAll('.ae-cfg__tabs [role="tab"]').map((t) => t.textContent.trim()),
        ['00_observatory.json', '02_dns.json', '03_inbounds.json', '04_outbounds.json', '05_routing.json', 'xkeen.json', 'aegis-xkeen-update.sh'],
      );
      const obPanelJson = JSON.parse(await clickTabByName(env, '04_outbounds.json'));
      assert.equal(obPanelJson.outbounds.filter((o) => o.tag.startsWith('proxy-')).length, 4);
      assert.equal(obPanelJson.outbounds[0].settings.address, '2001:db8::1');
      assert.equal(obPanelJson.outbounds[1].settings.address, 'xn--80a1acny.xn--p1ai');
      assert.equal(obPanelJson.outbounds[2].settings.method, '2022-blake3-aes-256-gcm');
      assert.equal(obPanelJson.outbounds[3].settings.address, 'b64node.example.org');

      // 3. Step-1 live toggling updates #cfg-tabpanel (05_routing.json) & #flow while keeping #cfg-keys intact
      const rtBefore = JSON.parse(await clickTabByName(env, '05_routing.json'));
      assert.ok(rtBefore.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:whitelist') && r.outboundTag === 'direct'));
      assert.ok(env.$('flow').querySelector('.ae-nd--direct'));
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА РОУТЕРЕ') && env.$('flow').textContent.includes('1.1.1.1'));

      setLists(env, ['yandex', 'vk']);
      await flush();
      assert.equal(env.$('cfg-keys').value, messyTelegramDump, 'Step-1 toggle must keep messy #cfg-keys intact');
      const rtStep1 = JSON.parse(await clickTabByName(env, '05_routing.json'));
      const step1DomRule = rtStep1.routing.rules.find((r) => Array.isArray(r.domain));
      assert.ok(step1DomRule && step1DomRule.domain.includes('ext:aegis-site.dat:yandex') && step1DomRule.domain.includes('ext:aegis-site.dat:vk'));
      assert.ok(!step1DomRule.domain.includes('ext:aegis-site.dat:whitelist') && !step1DomRule.domain.includes('ext:aegis-site.dat:ru-services'));
      assert.ok(env.$('flow').textContent.includes('Яндекс') && env.$('flow').textContent.includes('ВК'));
      assert.ok(!env.$('flow').textContent.includes('RoscomVPN'));

      // 4. Step-3 action & dom/ip live toggling updates #cfg-tabpanel & #flow
      selectAction(env, 'block');
      await flush();
      const rtBlock = JSON.parse(await clickTabByName(env, '05_routing.json'));
      assert.ok(rtBlock.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:vk') && r.outboundTag === 'block'));
      assert.ok(env.$('flow').querySelector('.ae-nd--block'), '#flow must switch to .ae-nd--block on Step-3 block toggle');
      assert.equal(env.$('flow').querySelector('.ae-nd--direct'), null);

      setDomIp(env, true, false);
      await flush();
      const rtDomOnly = JSON.parse(await clickTabByName(env, '05_routing.json'));
      assert.ok(rtDomOnly.routing.rules.some((r) => Array.isArray(r.domain) && r.domain.includes('ext:aegis-site.dat:yandex')));
      assert.equal(
        rtDomOnly.routing.rules.some((r) => Array.isArray(r.ip) && r.ip.includes('ext:aegis-ip.dat:yandex')),
        false,
        'Disabling IP in Step 3 must remove ext:aegis-ip.dat:* rule from 05_routing.json',
      );
      assert.ok(env.$('flow').textContent.includes('только домены'));

      selectAction(env, 'direct');
      setDomIp(env, true, true);
      await flush();

      // 5. Step-3 DNS live toggling (cf -> gg -> off -> cf) updates #cfg-tabpanel (02_dns.json) & #flow
      selectDns(env, 'gg');
      await flush();
      const dnsGg = JSON.parse(await clickTabByName(env, '02_dns.json'));
      assert.ok(dnsGg.dns.servers.includes('8.8.8.8') && !dnsGg.dns.servers.includes('1.1.1.1'));
      assert.ok(env.$('flow').textContent.includes('8.8.8.8') && !env.$('flow').textContent.includes('1.1.1.1'));

      selectDns(env, 'off');
      await flush();
      const tabsOff = env.$('out').querySelectorAll('.ae-cfg__tabs [role="tab"]').map((t) => t.textContent.trim());
      assert.ok(!tabsOff.includes('02_dns.json'), 'DNS=off must remove 02_dns.json tab');
      assert.deepEqual(
        tabsOff,
        ['00_observatory.json', '03_inbounds.json', '04_outbounds.json', '05_routing.json', 'xkeen.json', 'aegis-xkeen-update.sh'],
      );
      assert.equal(tabsOff.length, 6);
      assert.ok(env.$('cfg-tabpanel').querySelector('code').textContent.trim().length > 0, '#cfg-tabpanel must remain populated when DNS tab is removed');
      assert.ok(!env.$('flow').textContent.includes('1.1.1.1') && !env.$('flow').textContent.includes('8.8.8.8'));

      selectDns(env, 'cf');
      await flush();
      const dnsCf = JSON.parse(await clickTabByName(env, '02_dns.json'));
      assert.ok(dnsCf.dns.servers.includes('1.1.1.1'));
      assert.ok(env.$('flow').textContent.includes('1.1.1.1') && env.$('flow').textContent.includes('77.88.8.8'));

      // 6. Switch to #fc (xkeen-mihomo) preserving messy rawKeys -> clean YAML live updates on DNS toggle
      selectApp(env, 'xkeen-mihomo', { plat: 'router', flavor: 'xkeen' });
      await flush();
      assert.equal(env.$('cfg-keys').value, messyTelegramDump);
      selectXkeenCfgMode(env, 'full');
      await flush();
      const yamlCf = env.$('out').querySelector('.ae-cfg__preview code').textContent;
      assert.ok(yamlCf.includes('"2001:db8::1"') && yamlCf.includes('xn--80a1acny.xn--p1ai') && yamlCf.includes('"Москва 🚀"') && yamlCf.includes('2022-blake3-aes-256-gcm'));
      assert.ok(yamlCf.includes('cloudflare-dns.com') && yamlCf.includes('respect-rules: true'));
      selectDns(env, 'gg');
      await flush();
      const yamlGg = env.$('out').querySelector('.ae-cfg__preview code').textContent;
      assert.ok(yamlGg.includes('dns.google') && !yamlGg.includes('cloudflare-dns.com'));

      // 7. Zero secret leak in location.hash, #share-url, clipboard, storage, and fetch URLs
      env.$('qr-btn').click();
      await flush();
      env.$('share-btn').click();
      await flush();
      assert.match(env.$('share-url').textContent, /^https:\/\/aegis-routing\.github\.io\/#[0-9a-f][a-z0-9]+$/);
      assert.match(env.clipboardWriteTextCalls.at(-1), /^https:\/\/aegis-routing\.github\.io\/#[0-9a-f][a-z0-9]+$/);
      assertNoSecretLeak(env, secretNeedles, 'Wave-3 Stress DOM');
      env.document.dispatchEvent(new MockEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await flush();
    } finally {
      env.cleanup();
    }
  });

  test('Quick Presets Strip (8 chips incl. fe & p1x), Incoming Preset Banner & Share QR Sheet', async () => {
    // 1. Quick Presets Strip: 8 chips (fe, p1x, fh, fi, fx, fm, fw, 43) and clicking fe / p1x / fh / 43.
    {
      const env = createSandbox();
      try {
        await flush();
        const presetsBox = env.$('presets');
        assert.ok(presetsBox, '#presets container must exist');
        const chips = presetsBox.querySelectorAll('[data-preset]');
        const expectedCodes = ['fe', 'p1x', 'fh', 'fi', 'fx', 'fm', 'fw', '43'];
        assert.deepEqual(
          chips.map((c) => c.dataset.preset),
          expectedCodes,
          'Expected 8 quick preset chips (incl. p1x) in exact order',
        );
        for (const c of chips) {
          assert.equal(c.getAttribute('aria-pressed'), 'false', `Chip ${c.dataset.preset} should start unpressed on default 1x`);
        }

        const chipFe = chips.find((c) => c.dataset.preset === 'fe');
        chipFe.click();
        await flush();
        for (const lk of ALL_LIST_KEYS) {
          assert.equal(env.$('lists').querySelector(`[data-k="${lk}"]`).getAttribute('aria-checked'), 'true');
        }
        assertSelectedPlat(env, 'router');
        assertSelectedApp(env, 'xkeen');
        assert.equal(env.window.location.hash, '#fe');
        assert.equal(chipFe.getAttribute('aria-pressed'), 'true');

        const chipP1x = chips.find((c) => c.dataset.preset === 'p1x');
        assert.equal(chipP1x.textContent.trim(), 'Только выбранное в VPN');
        chipP1x.click();
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="refilter"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true');
        assertSelectedPlat(env, 'windows');
        assertSelectedApp(env, 'xray');
        assert.equal(env.window.location.hash, '#p1x');
        assert.equal(chipP1x.getAttribute('aria-pressed'), 'true');

        const chipFh = chips.find((c) => c.dataset.preset === 'fh');
        chipFh.click();
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'ios');
        assertSelectedApp(env, 'happ');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
        assert.equal(getDnsPressed(env, 'cf'), 'true');
        assert.equal(env.window.location.hash, '#fh');
        assert.equal(chipFh.getAttribute('aria-pressed'), 'true');

        const chip43 = chips.find((c) => c.dataset.preset === '43');
        chip43.click();
        await flush();
        assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
        assertSelectedPlat(env, 'server');
        assertSelectedApp(env, '3xui');
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.window.location.hash, '#43');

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
        assert.ok(banner);
        assert.equal(banner.hidden, false);
        assert.ok(banner.textContent.includes('#fh'));
        assert.ok(banner.textContent.includes('Открыт готовый пресет'));

        const qrBtn = env.$('qr-btn');
        const shareBack = env.$('share-back');
        const shareSheet = env.$('share-sheet');
        const shareQr = env.$('share-qr');
        const shareCode = env.$('share-code');
        const shareUrl = env.$('share-url');
        const shareCopy = env.$('share-copy');
        const shareDlQr = env.$('share-dl-qr');
        const shareClose = env.$('share-close');

        assert.ok(qrBtn && env.$('res-acts').contains(qrBtn));
        assert.equal(shareBack.hidden, true);
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'false');

        qrBtn.click();
        await flush();
        assert.equal(shareBack.hidden, false);
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'true');
        const qrSvgEl = shareQr.querySelector('svg');
        assert.ok(qrSvgEl && qrSvgEl.querySelector('path'));
        assert.equal(shareCode.textContent, '#fh');
        assert.equal(shareUrl.textContent, 'https://aegis-routing.github.io/#fh');

        const copiesBefore = env.clipboardWriteTextCalls.length;
        shareCopy.click();
        await flush();
        assert.equal(env.clipboardWriteTextCalls.length, copiesBefore + 1);
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#fh');

        const urlsBefore = env.createdObjectUrls.length;
        const dlsBefore = env.downloadClicks.length;
        shareDlQr.click();
        await flush();
        assert.equal(env.createdObjectUrls.length, urlsBefore + 1);
        const created = env.createdObjectUrls.at(-1);
        assert.match(created.blob.type, /^image\/svg\+xml/i);
        const svgXml = await created.blob.text();
        assert.ok(svgXml.includes('<svg') && svgXml.includes('</svg>') && svgXml.includes('xmlns="http://www.w3.org/2000/svg"') && svgXml.includes('<path'));
        assert.equal(env.downloadClicks.length, dlsBefore + 1);
        assert.equal(env.downloadClicks.at(-1).download, 'aegis-fh.svg');

        env.document.dispatchEvent(new MockEvent('keydown', { key: 'Escape' }));
        await flush();
        assert.equal(shareBack.hidden, true);
        assert.equal(qrBtn.getAttribute('aria-expanded'), 'false');

        qrBtn.click();
        await flush();
        shareSheet.click();
        await flush();
        assert.equal(shareBack.hidden, false);
        shareBack.click();
        await flush();
        assert.equal(shareBack.hidden, true);

        qrBtn.click();
        await flush();
        shareClose.click();
        await flush();
        assert.equal(shareBack.hidden, true);

        env.$('lists').querySelector('[data-k="whitelist"]').click();
        await flush();
        assert.equal(banner.hidden, true);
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
        assert.equal(env.$('preset-in').hidden, false);
        assert.ok(env.scrollToCalls.length >= 1);
        const firstCall = env.scrollToCalls[0];
        const scrollTop = typeof firstCall[0] === 'object' && firstCall[0] !== null ? firstCall[0].top : firstCall[1];
        assert.ok(Number.isFinite(scrollTop) && scrollTop >= 680 && scrollTop <= 720);
      } finally {
        env.cleanup();
      }
    }
  });

  test('Kaskad Flow Diagram (#flow on device/router/server) & Live Route/DNS Verdict (#lookup)', async () => {
    const env = createSandbox();
    try {
      await flush();
      const flow = env.$('flow');
      assert.ok(flow);

      // 1. Working default config (yandex + windows/xray + direct + cf).
      assert.equal(flow.hidden, false);
      assert.ok(flow.textContent.includes('ФИЛЬТР НА УСТРОЙСТВЕ'));
      assert.ok(flow.querySelector('.ae-nd--filter'));
      assert.ok(flow.querySelector('.ae-nd--direct'));
      assert.ok(flow.querySelector('.ae-nd--vpn'));
      assert.ok(flow.querySelectorAll('.ae-edge__base').length >= 2);
      assert.ok(flow.querySelectorAll('.ae-edge__dots').length >= 2);
      assert.equal(flow.querySelectorAll('.is-dim').length, 0);

      // Router platform eyebrow check.
      selectPlat(env, 'router');
      await flush();
      assert.ok(flow.textContent.includes('ФИЛЬТР НА РОУТЕРЕ'), '#flow must show ФИЛЬТР НА РОУТЕРЕ on router platform');
      selectApp(env, 'xray', { plat: 'windows' });
      await flush();

      // Block mode renders .ae-nd--block instead of .ae-nd--direct.
      selectAction(env, 'block');
      await flush();
      assert.ok(flow.querySelector('.ae-nd--block'));
      assert.equal(flow.querySelector('.ae-nd--direct'), null);
      selectAction(env, 'direct');

      // Empty lists hides #flow.
      setLists(env, []);
      await flush();
      assert.equal(flow.hidden, true);

      // app === 'goinst' hides #flow even with lists selected.
      setLists(env, ['yandex']);
      selectApp(env, 'goinst');
      await flush();
      assert.equal(flow.hidden, true);

      // Restore working config: yandex + windows/xray + direct + cf.
      selectApp(env, 'xray', { plat: 'windows' });
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();
      assert.equal(flow.hidden, false);

      // 2. Quick sample pills in .ae-lookup__try.
      const tryRow = env.$('lookup').querySelector('.ae-lookup__try');
      assert.ok(tryRow);
      const pills = tryRow.querySelectorAll('button');
      assert.deepEqual(
        pills.map((p) => p.textContent.trim()),
        ['ya.ru', 'gosuslugi.ru', 'tbank.ru', 'vk.com', 'youtube.com'],
      );

      // 3. Query ya.ru (direct + cf -> 77.88.8.8 + напрямую).
      pills[0].click();
      await flush(12);
      if (env.$('lookup-res').hidden || /загружа|проверя/i.test(env.$('lookup-res').textContent)) {
        await sleep(110);
        await flush(12);
      }
      assert.equal(env.$('lookup-in').value, 'ya.ru');
      assert.ok(flow.querySelector('.ae-nd--direct.is-active'));
      assert.ok(flow.querySelector('.ae-nd--vpn.is-dim'));
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('77.88.8.8') && /напрямую/i.test(verdict.textContent));
      }

      // 4. Query youtube.com (unlisted -> VPN 1.1.1.1 -> gg 8.8.8.8).
      await runLookupQuery(env, 'youtube.com');
      assert.ok(flow.querySelector('.ae-nd--vpn.is-active'));
      assert.ok(flow.querySelector('.ae-nd--direct.is-dim'));
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('1.1.1.1') && /через[\s\u00a0]+VPN/i.test(verdict.textContent));
      }
      selectDns(env, 'gg');
      await flush(12);
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('8.8.8.8') && /через[\s\u00a0]+VPN/i.test(verdict.textContent));
      }

      // 5. Query vk.com when vk is unselected -> VPN branch.
      selectDns(env, 'cf');
      await runLookupQuery(env, 'vk.com');
      assert.ok(flow.querySelector('.ae-nd--vpn.is-active'));
      assert.ok(flow.querySelector('.ae-nd--direct.is-dim'));
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('1.1.1.1') && /через[\s\u00a0]+VPN/i.test(verdict.textContent));
      }

      // 6. 3xui + vk + query vk.com -> .ae-nd--block.is-active + заблокирован.
      setLists(env, ['vk']);
      selectApp(env, '3xui');
      selectDns(env, 'cf');
      await runLookupQuery(env, 'vk.com');
      assert.ok(flow.querySelector('.ae-nd--block.is-active'));
      assert.ok(flow.querySelector('.ae-nd--vpn.is-dim'));
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && /заблокирован/i.test(verdict.textContent));
      }

      // 7. Clearing #lookup-in resets #flow neutral.
      env.$('lookup-clear').click();
      await flush();
      assert.equal(env.$('lookup-in').value, '');
      assert.equal(env.$('lookup-res').hidden, true);
      assert.equal(flow.hidden, false);
      assert.equal(flow.querySelectorAll('.is-dim').length, 0);
      assert.equal(flow.querySelectorAll('.is-active').length, 0);
    } finally {
      env.cleanup();
    }
  });

  test('Domain & IPv4/IPv6 CIDR Lookup & Service Explorer', async () => {
    const env = createSandbox();
    try {
      await flush();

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
        assert.equal(res.hidden, false);
        const hits = res.querySelectorAll('.ae-match--hit');
        if (c.hit) {
          assert.ok(hits.length >= 1, `Expected hit for query "${c.q}"`);
          assert.ok(res.textContent.includes(c.list));
          assert.ok(res.textContent.includes(c.rule));
          if (c.outsideWarn) {
            assert.match(res.textContent, /не портал VK/i);
            assert.ok(res.querySelector('.gx-chip--warning'));
          }
          if (c.point) {
            assert.match(res.textContent, /точечный адрес/i);
          }
        } else {
          assert.equal(hits.length, 0);
          assert.match(res.textContent, /Нет ни в одном списке/i);
        }
      }

      // Subdomain-only apex miss
      const subRes = await runLookupQuery(env, 'genotek.ru');
      assert.equal(subRes.hidden, false);
      assert.equal(subRes.querySelectorAll('.ae-match--hit').length, 0);
      assert.match(subRes.textContent, /Нет ни в одном списке/i);
      assert.match(subRes.textContent, /поддомен/i);
      assert.ok(subRes.textContent.includes('+.www.genotek.ru'));
      assert.ok(subRes.textContent.includes('Другие сервисы рунета'));

      // Invalid queries show hint
      for (const bad of ['999.1.1.1', 'hello']) {
        const res = await runLookupQuery(env, bad);
        assert.equal(res.hidden, false);
        assert.equal(res.querySelectorAll('.ae-match--hit').length, 0);
        assert.ok(res.textContent.trim().length > 0);
        assert.doesNotMatch(res.textContent, /Нет ни в одном списке/i);
      }

      // Clicking 'Выбрать «ВК» в шаге 1' adds vk to Step 1 and updates #out.
      assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'false');
      const vkRes = await runLookupQuery(env, 'aliexpress.ru');
      const addVkBtn = findButtonByText(vkRes, /Выбрать[\s\u00a0]+«ВК»[\s\u00a0]+в[\s\u00a0]+шаге[\s\u00a0]+1/);
      assert.ok(addVkBtn);
      addVkBtn.click();
      await flush();

      assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
      assert.ok(env.$('out').textContent.includes('ext:aegis-site.dat:vk'));
      assert.match(env.$('lookup-res').textContent, /Уже[\s\u00a0]+выбран[\s\u00a0]+в[\s\u00a0]+шаге[\s\u00a0]+1/i);

      // Service Explorer: sites, domains, subnets inspector.
      const explorer = env.$('explorer');
      assert.equal(explorer.hidden, false);
      const details = explorer.querySelector('details.ae-sites');
      assert.ok(details && details.textContent.includes('RoscomVPN (рунет и банки)'));
      assert.ok(details.querySelector('.ae-insp__res'));
      const getInspChips = () => details.querySelector('.ae-insp__res').querySelectorAll('button.gx-chip');
      const chips = getInspChips();
      assert.ok(chips.length >= 15);

      const aliChip = chips.find((c) => c.textContent.trim() === 'aliexpress.ru');
      assert.ok(aliChip && aliChip.classList.contains('gx-chip--warning'));

      const tbankChip = chips.find((c) => c.textContent.trim() === 'tbank.ru');
      assert.ok(tbankChip);
      tbankChip.click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, 'tbank.ru');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'));
      assert.ok(env.$('lookup-res').textContent.includes('Другие сервисы рунета'));

      const vkPlayChip = chips.find((c) => c.textContent.trim() === 'vk@vkplay.ru');
      assert.ok(vkPlayChip);
      vkPlayChip.click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, 'vkplay.ru');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'));

      // Domains & Subnets inspector modes on whitelist
      setLists(env, ['whitelist']);
      selectApp(env, 'xray', { plat: 'windows' });
      selectAction(env, 'direct');
      setDomIp(env, true, true);
      selectDns(env, 'cf');
      await flush();

      const domainsModeBtn = details.querySelector('[data-exp-mode="domains"]');
      const subnetsModeBtn = details.querySelector('[data-exp-mode="subnets"]');
      const wlFilterBtn = details.querySelector('[data-exp-list="whitelist"]');
      const expSearch = env.$('explorer-q');
      assert.ok(domainsModeBtn && subnetsModeBtn && wlFilterBtn && expSearch);

      domainsModeBtn.click();
      wlFilterBtn.click();
      await flush(12);
      assert.equal(domainsModeBtn.getAttribute('aria-pressed'), 'true');
      assert.equal(wlFilterBtn.getAttribute('aria-pressed'), 'true');

      const wlDomainTexts = getInspChips().map((c) => c.textContent.trim());
      assert.ok(wlDomainTexts.includes('nalog.ru') && wlDomainTexts.includes('tbank.ru'));
      assert.ok(!wlDomainTexts.includes('yandex.ru') && !wlDomainTexts.includes('vk.com'));

      expSearch.focus();
      expSearch.value = 'nalog';
      expSearch.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      assert.equal(env.document.activeElement, expSearch);
      const narrowedChips = getInspChips();
      assert.deepEqual(narrowedChips.map((c) => c.textContent.trim()), ['nalog.ru']);

      narrowedChips[0].click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, 'nalog.ru');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'));
      assert.ok(env.$('lookup-res').textContent.includes('RoscomVPN (рунет и банки)'));
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active'));
      assert.ok(env.$('flow').querySelector('.ae-nd--vpn.is-dim'));
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('77.88.8.8') && /напрямую/i.test(verdict.textContent));
      }

      expSearch.value = '';
      expSearch.dispatchEvent(new MockEvent('input', { bubbles: true }));
      subnetsModeBtn.click();
      await flush(12);
      assert.equal(subnetsModeBtn.getAttribute('aria-pressed'), 'true');

      const subnetChips = getInspChips();
      assert.deepEqual(subnetChips.map((c) => c.textContent.trim()), ['194.54.14.0/24', '2a00:1370::/32']);
      for (const chip of subnetChips) {
        assert.ok(chip.classList.contains('gx-chip--mono'));
      }

      subnetChips[0].click();
      await flush(12);
      if (env.$('lookup-res').hidden) { await sleep(110); await flush(12); }
      assert.equal(env.$('lookup-in').value, '194.54.14.0/24');
      assert.ok(env.$('lookup-res').querySelector('.ae-match--hit'));
      assert.ok(env.$('lookup-res').textContent.includes('RoscomVPN (рунет и банки)'));
      assert.ok(env.$('lookup-res').textContent.includes('194.54.14.0/24'));
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active'));
      assert.ok(env.$('flow').querySelector('.ae-nd--vpn.is-dim'));
      {
        const verdict = env.$('lookup-res').querySelector('.ae-verdict');
        assert.ok(verdict && verdict.textContent.includes('77.88.8.8') && /напрямую/i.test(verdict.textContent));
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

      res._rect.top = 1200;
      env.window.dispatchEvent(new MockEvent('scroll'));
      await sleep(15);
      await flush();
      assert.equal(jump.hidden, false);

      res._rect.top = -200;
      env.window.dispatchEvent(new MockEvent('scroll'));
      await sleep(15);
      await flush();
      assert.equal(jump.hidden, true);
    } finally {
      env.cleanup();
    }
  });

  test('Wave-4: XKeen 3-mode inbound switching (#fe -> #fey -> #fer), TProxy port 443 warning, live 03_inbounds.json & jq xkeen -ug && xkeen -ugc', async () => {
    const clickTab = async (env, fname) => {
      const tab = env.$('out').querySelectorAll('.ae-cfg__tabs [role="tab"]').find((t) => t.textContent.trim() === fname);
      assert.ok(tab, `Expected XKeen preview tab "${fname}"`);
      tab.click();
      await flush();
      return env.$('cfg-tabpanel').querySelector('code').textContent;
    };

    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'xkeen');
      selectXkeenCfgMode(env, 'full');
      await flush();

      // Hybrid default: 4 tunnel inbounds, .gx-hint (not warning), Step 1 mentions 0*.json + (кроме xkeen.json), Step 4 has jq -s under .xkeen.xray + chmod 600 + xkeen -ug && xkeen -ugc
      assert.equal(env.$('out').querySelector('[data-inb="hybrid"]').getAttribute('aria-pressed'), 'true');
      assert.ok(env.$('out').querySelector('.ae-cfg__subopt .gx-hint')?.textContent.trim(), 'Hybrid mode must render .ae-cfg__subopt .gx-hint');
      assert.equal(env.$('out').querySelector('.ae-cfg__subopt .gx-al--warning'), null, 'Hybrid mode must NOT render .gx-al--warning');
      const hybridInb = JSON.parse(await clickTab(env, '03_inbounds.json'));
      assert.equal(hybridInb.inbounds.length, 4);
      assert.deepEqual(hybridInb.inbounds.map((i) => i.tag), ['redirect', 'tproxy', 'force-proxy-redirect', 'force-proxy-tproxy']);

      const xkSteps = env.$('out').querySelectorAll('ol.ae-steps > li.gx-step');
      assert.equal(xkSteps.length, 4, 'XKeen ext mode must render 4 steps');
      const step1Text = xkSteps[0].textContent;
      assert.ok(
        step1Text.includes('0*.json') && step1Text.includes('(кроме xkeen.json)'),
        `XKeen Step 1 must explicitly mention 0*.json and (кроме xkeen.json): ${step1Text}`,
      );
      const jqCode = xkSteps[3].querySelector('.gx-code code')?.textContent || '';
      assert.ok(jqCode.includes('jq -s'), `XKeen Step 4 jq code must use jq -s: ${jqCode}`);
      assert.ok(jqCode.includes('.xkeen.xray.geofile_update = true'), `XKeen Step 4 jq code must set .xkeen.xray.geofile_update = true: ${jqCode}`);
      assert.ok(jqCode.includes('.xkeen.xray.geodata'), `XKeen Step 4 jq code must update .xkeen.xray.geodata: ${jqCode}`);
      assert.ok(jqCode.includes('chmod 600 "$F.tmp"'), `XKeen Step 4 jq code must enforce chmod 600 "$F.tmp": ${jqCode}`);
      assert.ok(jqCode.includes('xkeen -ug && xkeen -ugc'), `XKeen Step 4 jq code must run xkeen -ug && xkeen -ugc: ${jqCode}`);
      assert.ok(!jqCode.includes("jq '.xray."), `XKeen Step 4 jq code must not write to top-level .xray: ${jqCode}`);
      const outText = env.$('out').textContent;
      assert.ok(outText.includes('aegis-xkeen-update.sh'), 'XKeen Step 4 must include collapsible Entware cron fallback');

      // Switch to TProxy -> #fey, port 443 -> 8443 .gx-al--warning alert (not .gx-hint), live 03_inbounds.json & 05_routing.json update, .ae-perm updates
      selectXkeenInbound(env, 'tproxy');
      await flush();
      assert.equal(env.window.location.hash, '#fey');
      assert.equal(env.$('out').querySelector('[data-inb="tproxy"]').getAttribute('aria-pressed'), 'true');
      const tproxyWarn = env.$('out').querySelector('.ae-cfg__subopt .gx-al--warning');
      assert.ok(tproxyWarn, 'TProxy mode must render .ae-cfg__subopt .gx-al--warning');
      assert.equal(tproxyWarn.id, 'subopt-inb-h', 'TProxy warning alert must carry id="subopt-inb-h" for aria-describedby');
      assert.ok(
        tproxyWarn.textContent.includes('443') && tproxyWarn.textContent.includes('8443'),
        `TProxy warning must warn about Keenetic HTTPS port 443 -> 8443: ${tproxyWarn.textContent}`,
      );
      assert.equal(env.$('out').querySelector('.ae-cfg__subopt .gx-hint'), null, 'TProxy mode must render .gx-al--warning instead of .gx-hint');

      const tpInb = JSON.parse(await clickTab(env, '03_inbounds.json'));
      assert.deepEqual(tpInb.inbounds.map((i) => i.tag), ['tproxy', 'force-proxy-tproxy']);
      assert.equal(tpInb.inbounds[0].settings.allowedNetwork, 'tcp,udp');
      const tpRt = JSON.parse(await clickTab(env, '05_routing.json'));
      assert.deepEqual(tpRt.routing.rules[0].inboundTag, ['force-proxy-tproxy']);
      assert.deepEqual(tpRt.routing.rules.at(-1).inboundTag, ['tproxy']);
      assert.ok(env.$('out').querySelector('details.ae-perm').textContent.includes('presets/xkeen/03_inbounds-tproxy.json'));

      // Switch to Redirect -> #fer, .gx-hint restored (no warning), live 03_inbounds.json & 05_routing.json update
      selectXkeenInbound(env, 'redirect');
      await flush();
      assert.equal(env.window.location.hash, '#fer');
      assert.equal(env.$('out').querySelector('[data-inb="redirect"]').getAttribute('aria-pressed'), 'true');
      assert.ok(env.$('out').querySelector('.ae-cfg__subopt .gx-hint')?.textContent.trim(), 'Redirect mode must render .ae-cfg__subopt .gx-hint');
      assert.equal(env.$('out').querySelector('.ae-cfg__subopt .gx-al--warning'), null, 'Redirect mode must NOT render .gx-al--warning');
      const rdInb = JSON.parse(await clickTab(env, '03_inbounds.json'));
      assert.deepEqual(rdInb.inbounds.map((i) => i.tag), ['redirect', 'force-proxy-redirect']);
      assert.equal(rdInb.inbounds[0].settings.allowedNetwork, 'tcp');
      const rdRt = JSON.parse(await clickTab(env, '05_routing.json'));
      assert.deepEqual(rdRt.routing.rules[0].inboundTag, ['force-proxy-redirect']);
      assert.deepEqual(rdRt.routing.rules.at(-1).inboundTag, ['redirect']);
      assert.ok(env.$('out').querySelector('details.ae-perm').textContent.includes('presets/xkeen/03_inbounds-redirect.json'));

      // Download xkeen.json and verify valid JSON with root "xkeen" wrapper & geodata URLs (#128 B1)
      const dlXk = findDownloadControl(env.$('out'), 'xkeen.json');
      assert.ok(dlXk, 'XKeen must offer xkeen.json download');
      dlXk.click();
      await flush(4);
      const { filename, text } = await getLastDownloadedText(env);
      assert.equal(filename, 'xkeen.json');
      const xkParsed = JSON.parse(text);
      assert.equal(xkParsed.xray, undefined, 'Downloaded xkeen.json must wrap config under root "xkeen"');
      assert.equal(xkParsed.xkeen.retries_download, 3);
      assert.equal(xkParsed.xkeen.retry_delay_download, 5);
      assert.equal(xkParsed.xkeen.xray.geofile_update, true);
      assert.equal(xkParsed.xkeen.xray.geodata.length, 2);
    } finally {
      env.cleanup();
    }
  });

  test('Wave-4: OpenWrt Xray (#fu) configurator (TProxy/Hybrid/SOCKS5 / HTTP), HY2 -> OpenWrt Nikki 1-click switch & PassWall2 rules mode', async () => {
    const SECRET_UUID = '44444444-5555-6666-7777-888888888888';
    const SECRET_PBK = 'OpenWrtRealityPbkSecret123456';
    const VLESS_KEY = `vless://${SECRET_UUID}@owrt.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=aa11&fp=chrome&sni=gateway.icloud.com#OWRT-Node`;
    const HY2_SECRET = 'OwrtHy2SecretPass77';
    const HY2_KEY = `hy2://${HY2_SECRET}@hy2owrt.example.com:8443?sni=hy2owrt.example.com#OWRT-HY2`;

    const env = createSandbox({ hash: '#fu' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'openwrt-xray');
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА РОУТЕРЕ'), '#flow must display ФИЛЬТР НА РОУТЕРЕ on #fu');
      assert.ok(findDownloadControl(env.$('out'), 'aegis-openwrt-update.sh'), 'Empty #fu must still offer aegis-openwrt-update.sh download');
      const owrtInbBtns = env.$('out').querySelectorAll('.ae-cfg__subopt [data-owrt-inb]');
      assert.equal(owrtInbBtns.length, 3, '#fu must render 3 inbound mode buttons');
      assert.equal(
        owrtInbBtns[2].textContent.trim(),
        'SOCKS5 / HTTP :10808',
        '#fu 3rd inbound button must use "SOCKS5 / HTTP :10808" (#129 S1)',
      );

      // Paste VLESS key -> config.json + aegis-openwrt-update.sh, toggle TProxy / Hybrid / SOCKS5 / HTTP
      const keysEl = env.$('cfg-keys');
      assert.ok(keysEl);
      keysEl.value = VLESS_KEY;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      const tabs = env.$('out').querySelectorAll('.ae-cfg__tabs [role="tab"]').map((t) => t.textContent.trim());
      assert.deepEqual(tabs, ['config.json', 'aegis-openwrt-update.sh']);
      let cfgJson = JSON.parse(env.$('cfg-tabpanel').querySelector('code').textContent);
      assert.equal(cfgJson.inbounds[0].tag, 'tproxy');
      assert.equal(cfgJson.inbounds[0].port, 1181);

      env.$('out').querySelector('[data-owrt-inb="hybrid"]').click();
      await flush();
      cfgJson = JSON.parse(env.$('cfg-tabpanel').querySelector('code').textContent);
      assert.deepEqual(cfgJson.inbounds.map((i) => i.tag), ['redirect', 'tproxy']);

      env.$('out').querySelector('[data-owrt-inb="socks"]').click();
      await flush();
      cfgJson = JSON.parse(env.$('cfg-tabpanel').querySelector('code').textContent);
      assert.equal(cfgJson.inbounds[0].listen, '0.0.0.0');
      assert.equal(cfgJson.inbounds[0].port, 10808);
      assert.equal(cfgJson.inbounds[1].listen, '0.0.0.0');
      assert.equal(cfgJson.inbounds[1].port, 10809);

      // Rules mode (PassWall2 / Xray)
      const rulesModeBtn = findButtonByText(env.$('out'), /Правила \(PassWall2/i);
      assert.ok(rulesModeBtn, '#fu must offer PassWall2 rules mode button');
      rulesModeBtn.click();
      await flush();
      assert.ok(env.$('out').textContent.includes('/usr/share/xray/') && env.$('out').textContent.includes('/etc/crontabs/root'));

      // Back to full mode, paste HY2 key -> 1-click switch to OpenWrt Nikki (mihomo) #fcf preserving key
      findButtonByText(env.$('out'), /Готовый config\.json/i).click();
      await flush();
      const k2 = env.$('cfg-keys');
      k2.value = HY2_KEY;
      k2.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      const switchBtn = findButtonByText(env.$('out'), /Переключить на OpenWrt · Nikki/i);
      assert.ok(switchBtn, 'Pasting hy2:// on #fu must offer 1-click switch to OpenWrt Nikki (mihomo)');
      switchBtn.click();
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'openwrt');
      assert.equal(env.window.location.hash, '#fcf');
      assert.ok(env.$('cfg-keys').value.includes(HY2_KEY), 'Switching #fu -> #fcf must preserve pasted key');

      env.$('qr-btn').click();
      await flush();
      assertNoSecretLeak(env, [SECRET_UUID, SECRET_PBK, HY2_SECRET, 'vless://', 'hy2://'], 'OpenWrt Xray #fu');
    } finally {
      env.cleanup();
    }
  });

  test('Wave-4: v2rayA (#fvi / #fv / #fvl) URL 24h mode, lazy preview + retry recovery, .dat mode (OpenWrt & Linux) & single #out mode toggle', async () => {
    let previewFails = 1;
    const env = createSandbox({
      hash: '#fvi',
      routes: {
        'presets/v2raya/runet-direct.txt': (_rel, _url, _init, makeRes) => {
          if (previewFails > 0) {
            previewFails--;
            return makeRes(500, 'Upstream error');
          }
          return makeRes(200, '# Aegis RoutingA\ndefault: proxy\nip("fc00::/7", "::1/128") -> direct\ndomain(domain: yandex.ru) -> direct\n');
        },
      },
    });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'v2raya');
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА РОУТЕРЕ'), '#fvi on router must show ФИЛЬТР НА РОУТЕРЕ');

      // #129 N3: Step 3 X.xrayBox is hidden on v2rayA; #out's top toggle is the sole visible mode switch
      const xrayBox = env.$('seg-xray')?.parentNode;
      assert.ok(xrayBox, 'Expected Step 3 X.xrayBox (#seg-xray parent) in #extra');
      assert.equal(xrayBox.hidden, true, 'Step 3 X.xrayBox must be hidden on v2rayA (#129 N3)');
      const outModeSeg = env.$('out').querySelector('.ae-cfg__mode');
      assert.ok(outModeSeg && !outModeSeg.hidden, 'v2rayA must render top mode toggle in #out');
      const inlineToggle = outModeSeg.querySelector('[data-cfg-v="inline"]');
      const extToggle = outModeSeg.querySelector('[data-cfg-v="ext"]');
      assert.ok(inlineToggle && extToggle, 'v2rayA #out top toggle must expose inline & ext buttons');
      assert.ok(inlineToggle.textContent.includes('По ссылке URL (24 ч') && extToggle.textContent.includes('Файлы .dat (ext:)'));
      assert.equal(inlineToggle.getAttribute('aria-pressed'), 'true', '#fvi must activate inline button on #out top toggle');
      assert.equal(extToggle.getAttribute('aria-pressed'), 'false');

      // URL mode displays canonical presets/v2raya/runet-direct.txt, port 2017, Follow Rule Port
      const outText = env.$('out').textContent;
      assert.ok(outText.includes(RAW_PREFIX + 'presets/v2raya/runet-direct.txt'));
      assert.ok(outText.includes('2017') && outText.includes('Follow Rule Port'));

      // Lazy preview: does NOT fetch before opening <details>, fails once -> Retry recovers!
      const v2FetchesBefore = env.fetchCalls.filter((c) => c.rel === 'presets/v2raya/runet-direct.txt').length;
      assert.equal(v2FetchesBefore, 0, 'v2rayA preview must be lazy before opening <details>');
      const prevSum = env.$('out').querySelectorAll('details.ae-full > summary').find((s) => /Предпросмотр файла RoutingA/i.test(s.textContent));
      assert.ok(prevSum, 'v2rayA URL mode must render lazy preview <details>');
      prevSum.click();
      await flush(10);
      const retry = findButtonByText(env.$('out'), /Повторить/i);
      assert.ok(retry, 'v2rayA preview 500 error must render Retry button');
      retry.click();
      await flush(10);
      assert.ok(env.$('out').querySelector('.ae-contents code').textContent.includes('default: proxy'), 'v2rayA Retry must recover and display RoutingA preview');

      // Non-preset combo falls back to v2raya/<combo>-<act>.txt
      setLists(env, ['yandex', 'whitelist']);
      await flush();
      assert.ok(env.$('out').textContent.includes(RAW_PREFIX + 'v2raya/yandex_whitelist-direct.txt'));

      // Switch to .dat (ext) mode via #out's sole top toggle -> syncs st.xray & URL hash (#fv) while keeping X.xrayBox hidden
      setLists(env, ALL_LIST_KEYS);
      await flush();
      env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="ext"]').click();
      await flush();
      assert.equal(env.window.location.hash, '#fv');
      assert.equal(xrayBox.hidden, true, 'Step 3 X.xrayBox must remain hidden on v2rayA ext mode (#fv)');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="ext"]').getAttribute('aria-pressed'), 'true');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="inline"]').getAttribute('aria-pressed'), 'false');
      assert.equal(
        env.$('extra').querySelector('[aria-labelledby="seg-xray"] [data-v="ext"]').getAttribute('aria-pressed'),
        'true',
        '#out toggle must keep underlying st.xray synced to "ext"',
      );
      const datText = env.$('out').textContent;
      assert.ok(datText.includes('ext:"aegis-site.dat:yandex"') && datText.includes('ext:"aegis-ip.dat:whitelist"'));
      assert.ok(datText.includes('/usr/share/xray/') && datText.includes('/etc/crontabs/root'));
      assert.ok(datText.includes('V2RAY_CONF_GEOLOADER="memconservative"'));
      assert.ok(findDownloadControl(env.$('out'), 'aegis-v2raya-update.sh'));

      // Bidirectional sync: toggle back to URL (inline) -> #fvi, then back to .dat (ext) -> #fv via #out toggle
      env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="inline"]').click();
      await flush();
      assert.equal(env.window.location.hash, '#fvi');
      assert.equal(xrayBox.hidden, true);
      assert.equal(env.$('extra').querySelector('[aria-labelledby="seg-xray"] [data-v="inline"]').getAttribute('aria-pressed'), 'true');
      env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="ext"]').click();
      await flush();
      assert.equal(env.window.location.hash, '#fv');

      // Switch to Linux v2rayA (#fvl) -> #flow shows ФИЛЬТР НА УСТРОЙСТВЕ, X.xrayBox stays hidden & Linux paths/systemd
      selectApp(env, 'v2raya', { plat: 'linux' });
      await flush();
      assert.equal(env.window.location.hash, '#fvl');
      assert.equal(xrayBox.hidden, true, 'Step 3 X.xrayBox must remain hidden on Linux v2rayA (#fvl)');
      assert.ok(env.$('flow').textContent.includes('ФИЛЬТР НА УСТРОЙСТВЕ'), 'Linux v2rayA must display ФИЛЬТР НА УСТРОЙСТВЕ');
      const linuxText = env.$('out').textContent;
      assert.ok(linuxText.includes('/usr/local/share/xray/') && linuxText.includes('/usr/local/bin/aegis-v2raya-update.sh') && linuxText.includes('crontab -e'));
    } finally {
      env.cleanup();
    }
  });

  test('Wave-4: Podkop / HomeProxy (#fp) & Hiddify/Karing combined .srs 2-URL optimization, sing-box 1.14 configurator & cross-core switches', async () => {
    const SECRET_UUID = 'aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb';
    const SECRET_PBK = 'PodkopRealityPubKeySecret999';
    const VLESS_KEY = `vless://${SECRET_UUID}@sb.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision-udp443&pbk=${SECRET_PBK}&sid=beef&fp=chrome&sni=gateway.icloud.com#SB-Node`;
    const XHTTP_KEY = `vless://${SECRET_UUID}@xh.example.com:443?type=xhttp&security=reality&pbk=${SECRET_PBK}&sni=example.com#XH-Node`;
    const SUB_SECRET = 'https://sub.example.com/secret-token-xyz-999';

    const env = createSandbox({ hash: '#fp' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'podkop');

      // 1. Combined .srs 2-URL optimization for runet (4 lists) & ru-core (3 lists) vs 4 URLs for 2-list subset
      // #129 n1: Podkop Step 1 renders kv rows + compact "Копировать обе ссылки" button without duplicating URLs in .gx-code
      const getPodkopStep1 = () => env.$('out').querySelectorAll('ol.ae-steps > li.gx-step')[0];
      const getSrsLines = () => getPodkopStep1().querySelectorAll('.gx-kv__row .gx-kv__text').map((el) => el.textContent.trim());
      const expectedRunetSrs = [
        RAW_PREFIX + 'sing-box/geosite-aegis-runet.srs',
        RAW_PREFIX + 'sing-box/geoip-aegis-runet.srs',
      ];
      assert.deepEqual(
        getSrsLines(),
        expectedRunetSrs,
        'Podkop 4-list runet Step 1 kv rows must collapse to exactly 2 combined .srs URLs',
      );
      assert.equal(
        getPodkopStep1().querySelectorAll('.gx-code').length,
        0,
        'Podkop Step 1 must NOT duplicate .srs URLs in a .gx-code block (#129 n1)',
      );
      const copyBothBtn = findButtonByText(getPodkopStep1(), /^Копировать обе ссылки$/);
      assert.ok(copyBothBtn, 'Podkop Step 1 must render compact "Копировать обе ссылки" button');
      assert.ok(
        copyBothBtn.classList.contains('ga-btn--sm') && copyBothBtn.classList.contains('ga-btn--tertiary'),
        `Podkop Step 1 copy button must be compact tertiary (.ga-btn--tertiary.ga-btn--sm), got: ${copyBothBtn.className}`,
      );
      const prevCopies = env.clipboardWriteTextCalls.length;
      copyBothBtn.click();
      await flush(2);
      assert.equal(env.clipboardWriteTextCalls.length, prevCopies + 1);
      assert.equal(env.clipboardWriteTextCalls.at(-1), expectedRunetSrs.join('\n'));
      assert.ok(env.$('out').textContent.includes('Podkop') && env.$('out').textContent.includes('HomeProxy'));

      setLists(env, ['yandex', 'ru-services', 'vk']);
      await flush();
      assert.deepEqual(getSrsLines(), [
        RAW_PREFIX + 'sing-box/geosite-aegis-ru-core.srs',
        RAW_PREFIX + 'sing-box/geoip-aegis-ru-core.srs',
      ], 'Podkop 3-list ru-core Step 1 kv rows must collapse to exactly 2 combined .srs URLs');
      assert.equal(getPodkopStep1().querySelectorAll('.gx-code').length, 0);
      assert.ok(findButtonByText(getPodkopStep1(), /^Копировать обе ссылки$/), 'Podkop ru-core Step 1 must render "Копировать обе ссылки"');

      setLists(env, ['yandex', 'whitelist']);
      await flush();
      assert.equal(getSrsLines().length, 4, 'Podkop 2-list custom combo Step 1 kv rows must emit 4 per-list .srs URLs');
      assert.equal(getPodkopStep1().querySelectorAll('.gx-code').length, 0);
      assert.ok(findButtonByText(getPodkopStep1(), /^Копировать все ссылки$/), 'Podkop 4-URL Step 1 must render "Копировать все ссылки"');

      // Verify Hiddify & Karing also use 2-URL combined .srs for runet
      setLists(env, ALL_LIST_KEYS);
      for (const sbApp of ['hiddify', 'karing']) {
        selectApp(env, sbApp);
        await flush();
        const codeText = env.$('out').querySelector('ol.ae-steps .gx-code code').textContent.trim();
        assert.deepEqual(
          codeText.split('\n'),
          [RAW_PREFIX + 'sing-box/geosite-aegis-runet.srs', RAW_PREFIX + 'sing-box/geoip-aegis-runet.srs'],
          `${sbApp} 4-list runet must use 2 combined .srs URLs`,
        );
      }

      // 2. Podkop sing-box 1.14 configurator (full mode): TUN/TProxy toggle + valid JSON + download
      selectApp(env, 'podkop', { plat: 'router' });
      await flush();
      findButtonByText(env.$('out'), /Готовый config\.json \(sing-box\)/i).click();
      await flush();
      const keysEl = env.$('cfg-keys');
      assert.ok(keysEl);
      keysEl.value = VLESS_KEY;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      let sbJson = JSON.parse(env.$('out').querySelector('.ae-cfg__preview code').textContent);
      assert.equal(sbJson.inbounds[0].type, 'tproxy');
      assert.equal(sbJson.outbounds[0].flow, 'xtls-rprx-vision');
      assert.equal(sbJson.route.default_domain_resolver, 'dns-direct');
      assert.ok(!sbJson.outbounds.some((o) => o.type === 'block' || o.type === 'dns'));

      // Toggle to TUN (tun0)
      env.$('out').querySelector('[data-sb-inb="tun"]').click();
      await flush();
      sbJson = JSON.parse(env.$('out').querySelector('.ae-cfg__preview code').textContent);
      assert.equal(sbJson.inbounds[0].type, 'tun');
      assert.equal(sbJson.inbounds[0].interface_name, 'tun0');

      const dlBtn = findDownloadControl(env.$('out'), 'aegis-singbox.json');
      assert.ok(dlBtn);
      dlBtn.click();
      await flush(4);
      const { filename, text } = await getLastDownloadedText(env);
      assert.equal(filename, 'aegis-singbox.json');
      assert.equal(JSON.parse(text).inbounds[0].type, 'tun');

      // 3. Cross-core switches: XHTTP -> OpenWrt Xray (#fu); https:// sub -> OpenWrt Nikki (#fcf)
      env.$('cfg-keys').value = XHTTP_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const toXrayBtn = findButtonByText(env.$('out'), /Переключить на OpenWrt · Xray/i);
      assert.ok(toXrayBtn, 'XHTTP on #fp must offer 1-click switch to OpenWrt Xray');
      toXrayBtn.click();
      await flush();
      assertSelectedApp(env, 'openwrt-xray');
      assert.equal(env.window.location.hash, '#fu');
      assert.ok(env.$('cfg-keys').value.includes(XHTTP_KEY));

      selectApp(env, 'podkop', { plat: 'router' });
      await flush();
      env.$('cfg-keys').value = SUB_SECRET;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const toNikkiBtn = findButtonByText(env.$('out'), /Переключить на OpenWrt · Nikki/i);
      assert.ok(toNikkiBtn, 'https:// sub on #fp must offer 1-click switch to OpenWrt Nikki');
      toNikkiBtn.click();
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'openwrt');
      assert.equal(env.window.location.hash, '#fcf');
      assert.ok(env.$('cfg-keys').value.includes(SUB_SECRET));

      env.$('qr-btn').click();
      await flush();
      assertNoSecretLeak(env, [SECRET_UUID, SECRET_PBK, 'secret-token-xyz-999', 'vless://'], 'Podkop sing-box #fp');
    } finally {
      env.cleanup();
    }
  });

  test('Wave-4: .ae-perm permanent URLs, #presets-hub 8-category drawer (incl. Только через VPN) & Zero Secret Leaks across all Wave-2 surfaces', async () => {
    const SECRET_UUID = '99998888-7777-6666-5555-444433332222';
    const SECRET_PBK = 'ZeroLeakHubPermPbkSecret777';
    const SECRET_KEY = `vless://${SECRET_UUID}@secret.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=1234&fp=chrome&sni=gateway.icloud.com#TopSecretNode`;

    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();

      // 1. #presets-hub mounted in #presets-hub-slot with exact 8 category tabs
      const hub = env.$('presets-hub');
      assert.ok(hub && env.$('presets-hub-slot').contains(hub), '#presets-hub must be mounted inside #presets-hub-slot');
      assert.equal(hub.open, false, '#presets-hub must start collapsed');

      const hubTabs = hub.querySelectorAll('.ae-hub__tabs [role="tab"]');
      assert.deepEqual(
        hubTabs.map((t) => t.textContent.trim()),
        ['XKeen', 'OpenWrt / Sing-box', 'v2rayA', 'Mihomo', 'Happ / INCY', 'Xray', 'WireGuard', 'Только через VPN'],
        '#presets-hub must have exact 8 category tabs',
      );
      const panel = env.$('presets-hub-panel');
      assert.ok(panel, '#presets-hub-panel must exist');

      // Click each of the 8 tabs and verify non-empty RAW_PREFIX copyable URLs + ARIA linkage
      for (let i = 0; i < hubTabs.length; i++) {
        hubTabs[i].click();
        await flush();
        assert.equal(hubTabs[i].getAttribute('aria-selected'), 'true');
        assert.equal(panel.getAttribute('aria-labelledby'), hubTabs[i].id);
        const urls = panel.querySelectorAll('.gx-kv__text').map((el) => el.textContent.trim());
        assert.ok(urls.length >= 4, `Tab ${hubTabs[i].textContent} must list >= 4 permanent URLs`);
        for (const u of urls) {
          assert.ok(u.startsWith(RAW_PREFIX), `Hub URL must start with RAW_PREFIX: ${u}`);
        }
        assert.equal(panel.querySelectorAll('.gx-kv__copy').length, urls.length);
      }

      // Keyboard navigation (Home / ArrowRight / End) on #presets-hub tabs
      hubTabs[7].focus();
      hubTabs[7].dispatchEvent(new MockEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
      await flush();
      assert.equal(hubTabs[0].getAttribute('aria-selected'), 'true');
      hubTabs[0].dispatchEvent(new MockEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await flush();
      assert.equal(hubTabs[1].getAttribute('aria-selected'), 'true');
      hubTabs[1].dispatchEvent(new MockEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
      await flush();
      assert.equal(hubTabs[7].getAttribute('aria-selected'), 'true');

      // 2. Paste secret key on #fe and verify .ae-perm exists across every app except goinst, with ZERO secret leaks
      env.$('cfg-keys').value = SECRET_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      const NON_GOINST_APPS = [
        'xkeen', 'xkeen-mihomo', 'openwrt-xray', 'v2raya', 'podkop',
        'xray', 'mihomo', 'happ', 'incy', 'hiddify', 'karing', 'shadowrocket', 'amnezia', 'wg', '3xui', 'xray-s',
      ];
      for (const appKey of NON_GOINST_APPS) {
        selectApp(env, appKey);
        await flush();
        const perm = env.$('out').querySelector('details.ae-perm');
        assert.ok(perm, `App "${appKey}" must render .ae-perm permanent URLs details block`);
        assert.equal(perm.open, false, `App "${appKey}" .ae-perm must start collapsed`);
        const permUrls = perm.querySelectorAll('.gx-kv__text').map((el) => el.textContent.trim());
        assert.ok(permUrls.length >= 1, `App "${appKey}" .ae-perm must contain >= 1 URL`);
        for (const u of permUrls) {
          assert.ok(u.startsWith(RAW_PREFIX), `App "${appKey}" .ae-perm URL must start with RAW_PREFIX: ${u}`);
        }
        assertNoSecretLeak(env, [SECRET_UUID, SECRET_PBK, 'TopSecretNode', 'secret.example.com', 'vless://'], `.ae-perm/${appKey}`);
      }

      // goinst must NOT render .ae-perm
      selectApp(env, 'goinst');
      await flush();
      assert.equal(env.$('out').querySelector('details.ae-perm'), null, 'goinst must omit .ae-perm');

      // Share QR + clipboard zero-leak verification
      selectApp(env, 'xkeen');
      await flush();
      env.$('qr-btn').click();
      await flush();
      env.$('share-btn').click();
      await flush();
      assertNoSecretLeak(env, [SECRET_UUID, SECRET_PBK, 'TopSecretNode', 'secret.example.com', 'vless://'], 'Zero-Leak Final');
    } finally {
      env.cleanup();
    }
  });

  test('Lists-First 3-Direction Wizard DOM Suite: 2 List Sub-Groups, Zero Mixing, All 3 Directions, Anti-Inversion Guardrails, All 17 Apps, #v/#p<0..3>[b|e] Bijection, Cross-Group #lookup & Zero Secret Leaks', async () => {
    const stats6 = makeStatsFixture();
    stats6.lists.geoblock = {
      title: 'Популярные сервисы и ИИ',
      kind: 'bypass',
      whole: 0,
      point: 589,
      v4: 923,
      v6: 4,
      domains: 1442,
      sites: [],
      outside: [],
    };
    stats6.lists.refilter = {
      title: 'Расширенный список (Re:filter)',
      kind: 'bypass',
      whole: 0,
      point: 20895,
      v4: 25258,
      v6: 0,
      domains: 74996,
      sites: [],
      outside: [],
    };

    const env = createSandbox({ stats: stats6 });
    try {
      await flush();

      // 0. Zero mentions of РКН / rkn (excluding UserKnownHostsFile) in site source files
      for (const fname of ['index.html', 'aegis.css', 'configurator.js', 'app.js']) {
        const src = readText(fname).replace(/UserKnownHostsFile/g, '');
        assert.equal(/ркн|\brkn\b|rkn/i.test(src), false, `${fname} must not mention РКН or rkn`);
      }

      // 1. Zero #mode-bar; all 6 lists mounted inside #lists in 2 labeled sub-groups with explicit logic captions; all 3 directions mounted in #action
      assert.equal(env.$('mode-bar'), null, '#mode-bar must not exist');
      const groups = env.$('lists').querySelectorAll('.ae-list-grp');
      assert.equal(groups.length, 2);
      assert.ok(groups[0].textContent.includes('Списки Рунета'));
      assert.ok(groups[1].textContent.includes('Зарубежные сервисы и ИИ'));
      assert.equal(groups[0].querySelector('[data-group-logic="runet"]').textContent, 'отмеченное — мимо VPN, остальное — через VPN');
      assert.equal(groups[1].querySelector('[data-group-logic="bypass"]').textContent, 'только отмеченное — через VPN, остальное — напрямую');
      assert.equal(groups[0].classList.contains('is-active'), true);
      assert.equal(groups[1].classList.contains('is-active'), false);
      assert.deepEqual(
        env.$('action').querySelectorAll('[data-k]').map((b) => b.dataset.k),
        ['direct', 'proxy', 'block'],
        '#action must always mount all 3 direction tiles (direct, proxy, block)',
      );

      // Stats table & Explorer render all 6 lists cleanly
      assert.equal(env.$('stats').querySelectorAll('table.ae-tbl tbody tr').length, 6);
      assert.deepEqual(
        env.$('explorer').querySelectorAll('[data-exp-list]').map((b) => b.dataset.expList),
        ['all', 'yandex', 'ru-services', 'vk', 'whitelist', 'geoblock', 'refilter'],
      );

      // 2. Group switching in Step 1: clicking inside same group multi-selects; clicking other group clears previous group (zero mixing!) and sets safe default direction
      env.$('lists').querySelector('[data-k="vk"]').click();
      await flush();
      assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('lists').querySelector('[data-k="vk"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');

      // Click geoblock (other group!) -> clears yandex/vk, selects [geoblock], auto-sets direction to proxy!
      env.$('lists').querySelector('[data-k="geoblock"]').click();
      await flush();
      assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('lists').querySelector('[data-k="refilter"]').getAttribute('aria-checked'), 'false');
      assert.equal(groups[0].classList.contains('is-active'), false);
      assert.equal(groups[1].classList.contains('is-active'), true);
      assert.equal(groups[0].querySelector('[data-group-logic="runet"]').textContent, 'отмеченное — мимо VPN, остальное — через VPN');
      assert.equal(groups[1].querySelector('[data-group-logic="bypass"]').textContent, 'только отмеченное — через VPN, остальное — напрямую');
      for (const rk of ALL_LIST_KEYS) {
        assert.equal(env.$('lists').querySelector(`[data-k="${rk}"]`).getAttribute('aria-checked'), 'false', `Switching to bypass must uncheck Runet list ${rk}`);
      }
      assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.window.location.hash, '#p1x');
      assert.ok(env.$('lists-note-t').textContent.includes('исключены'));

      // Multi-select refilter inside bypass group -> [geoblock, refilter]
      env.$('lists').querySelector('[data-k="refilter"]').click();
      await flush();
      assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('lists').querySelector('[data-k="refilter"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.window.location.hash, '#p3x');

      // Click yandex (back to runet group!) -> clears geoblock/refilter, selects [yandex], auto-sets direction to direct!
      env.$('lists').querySelector('[data-k="yandex"]').click();
      await flush();
      assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'false');
      assert.equal(env.$('lists').querySelector('[data-k="refilter"]').getAttribute('aria-checked'), 'false');
      assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');

      // 3. Anti-Inversion Guardrail Banners at top of #out + live logic caption update in Step 1
      // 3a) Runet + proxy (expat mode): shows warning with 1-click #guard-runet-direct & #guard-switch-bypass
      selectAction(env, 'proxy');
      await flush();
      assert.equal(env.window.location.hash, '#1xv');
      assert.equal(groups[0].querySelector('[data-group-logic="runet"]').textContent, 'только отмеченное — через VPN, остальное — напрямую');
      assert.ok(env.$('out').textContent.includes('Списки Рунета выбраны с направлением «Через VPN»'));
      assert.ok(env.$('guard-runet-direct') && env.$('guard-switch-bypass'));
      // Clicking #guard-runet-direct flips back to direct cleanly
      env.$('guard-runet-direct').click();
      await flush();
      assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
      assert.equal(groups[0].querySelector('[data-group-logic="runet"]').textContent, 'отмеченное — мимо VPN, остальное — через VPN');
      assert.equal(env.$('guard-runet-direct'), null);
      // Switch to proxy again, then click #guard-switch-bypass -> switches to geoblock + proxy
      selectAction(env, 'proxy');
      await flush();
      env.$('guard-switch-bypass').click();
      await flush();
      assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'false');
      assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.window.location.hash, '#p1x');
      assert.equal(env.$('guard-bypass-proxy'), null);

      // 3b) Bypass + direct: shows warning with 1-click #guard-bypass-proxy + live logic caption update
      selectAction(env, 'direct');
      await flush();
      assert.equal(env.window.location.hash, '#p1xe');
      assert.equal(groups[1].querySelector('[data-group-logic="bypass"]').textContent, 'отмеченное — мимо VPN, остальное — через VPN');
      assert.ok(env.$('out').textContent.includes('Зарубежные сервисы и ИИ выбраны с направлением «Напрямую»'));
      assert.ok(env.$('guard-bypass-proxy'));
      env.$('guard-bypass-proxy').click();
      await flush();
      assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true');
      assert.equal(groups[1].querySelector('[data-group-logic="bypass"]').textContent, 'только отмеченное — через VPN, остальное — напрямую');
      assert.equal(env.window.location.hash, '#p1x');
      assert.equal(env.$('guard-bypass-proxy'), null);

      // 4. App support matrix across all 17 apps (including Server block on bypass lists, WG proxy-only on bypass, Amnezia direct/proxy)
      // Server apps validly BLOCK geoblock/refilter (direct & proxy disabled)
      for (const srvApp of ['3xui', 'xray-s']) {
        selectApp(env, srvApp);
        await flush();
        assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-disabled'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-disabled'), 'true');
        assert.equal(groups[0].querySelector('[data-group-logic="runet"]').textContent, 'отмеченное не открывается');
        assert.equal(groups[1].querySelector('[data-group-logic="bypass"]').textContent, 'отмеченное не открывается');
        assert.ok(env.$('out').textContent.includes('ext:aegis-site.dat:geoblock'), `${srvApp} must validly block geoblock`);
        assert.equal(env.$('flow').hidden, false, `${srvApp} blocking geoblock must display #flow`);
      }

      // WireGuard: on bypass -> only proxy enabled (direct & block disabled, compact/full hidden); on runet -> direct & proxy enabled (compact/full hidden only on proxy!)
      selectApp(env, 'wg', { plat: 'router' });
      await flush();
      assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-disabled'), 'true');
      assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-disabled'), 'true');
      assert.ok(env.$('whys').textContent.includes('только в направлении «Через VPN»'));
      assert.equal(env.$('extra').querySelector('[aria-labelledby="seg-wg"]').parentElement.hidden, true);
      assert.ok(env.fetchCalls.some((c) => c.rel === 'wireguard/geoblock-proxy-ips.txt'));
      const wgIn = env.$('cfg-wg-in');
      wgIn.value = '[Interface]\nPrivateKey = Mode2WgKey==\nAddress = 10.9.0.2/32\n\n[Peer]\nPublicKey = Pub==\nEndpoint = 198.51.100.2:51820\nAllowedIPs = 0.0.0.0/0\n';
      wgIn.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const wgOut = env.$('out').querySelector('.ae-cfg__preview code').textContent;
      assert.ok(wgOut.includes('DNS = 1.1.1.1, 1.0.0.1') && wgOut.includes('1.1.1.1/32') && wgOut.includes('91.108.56.0/22'));

      // Switch WG to Runet -> direct enabled & compact/full shown; switch WG Runet to proxy -> compact/full hidden & fetches yandex-proxy-ips.txt!
      env.$('lists').querySelector('[data-k="yandex"]').click();
      await flush();
      assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true');
      assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-disabled'), null);
      assert.equal(env.$('extra').querySelector('[aria-labelledby="seg-wg"]').parentElement.hidden, false);
      selectAction(env, 'proxy');
      await flush();
      assert.equal(env.$('extra').querySelector('[aria-labelledby="seg-wg"]').parentElement.hidden, true);
      assert.ok(env.fetchCalls.some((c) => c.rel === 'wireguard/yandex-proxy-ips.txt'));

      // Happ & INCY work across all 3 directions for BOTH Runet & Bypass
      selectApp(env, 'happ');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/yandex-proxy.json'));
      env.$('lists').querySelector('[data-k="geoblock"]').click();
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/geoblock-proxy.json'));
      const happLink = env.$('out').querySelector('a[href^="happ://routing/onadd/"]');
      const happJson = JSON.parse(Buffer.from(happLink.getAttribute('href').slice('happ://routing/onadd/'.length), 'base64').toString('utf8'));
      assert.equal(happJson.GlobalProxy, 'false');
      assert.deepEqual(happJson.ProxySites, ['geosite:geoblock']);
      selectAction(env, 'block');
      await flush();
      assert.ok(env.fetchCalls.some((c) => c.rel === 'happ/geoblock-block.json'));
      selectAction(env, 'proxy');
      selectApp(env, 'incy');
      await flush();
      assert.ok(env.$('out').querySelector(`a[href="incy://autorouting/onadd/${RAW_PREFIX}happ/geoblock-proxy.json"]`));

      // Shadowrocket & Amnezia in proxy mode
      selectApp(env, 'shadowrocket');
      await flush();
      assert.ok(env.$('out').textContent.includes('shadowrocket/geoblock.list,PROXY') && env.$('out').textContent.includes('FINAL,DIRECT'));
      selectApp(env, 'amnezia');
      await flush();
      assert.equal(env.$('action').querySelector('[data-k="block"]').getAttribute('aria-disabled'), 'true');
      assert.ok(env.$('out').textContent.includes('Только адреса из списка должны открываться через VPN'));

      // v2rayA: geoblock URL works for proxy/direct/block; refilter forces .dat across ALL directions!
      selectApp(env, 'v2raya', { plat: 'router' });
      selectXrayMode(env, 'inline');
      await flush();
      assert.ok(env.$('out').textContent.includes(RAW_PREFIX + 'v2raya/geoblock-proxy.txt'));
      selectAction(env, 'direct');
      await flush();
      assert.ok(env.$('out').textContent.includes(RAW_PREFIX + 'v2raya/geoblock-direct.txt'));
      selectAction(env, 'block');
      await flush();
      assert.ok(env.$('out').textContent.includes(RAW_PREFIX + 'v2raya/geoblock-block.txt'));
      // Add refilter in block direction -> forces .dat ext: mode (not URL!)
      env.$('lists').querySelector('[data-k="refilter"]').click();
      await flush();
      assert.ok(env.$('out').textContent.includes('75 тыс. доменов'));
      assert.ok(!env.$('out').textContent.includes('ext-proxy.txt'), 'v2rayA block+refilter must not link to ext-proxy.txt');
      selectAction(env, 'proxy');
      await flush();
      assert.ok(env.$('out').textContent.includes('presets/v2raya/bypass-ext-proxy.txt'));

      // Podkop, Hiddify, Karing with geoblock+refilter -> bypass.srs
      for (const sbApp of ['podkop', 'hiddify', 'karing']) {
        selectApp(env, sbApp);
        await flush();
        assert.ok(env.$('out').textContent.includes('geosite-aegis-bypass.srs') && env.$('out').textContent.includes('geoip-aegis-bypass.srs'));
      }

      // 5. Cross-group #lookup & #flow verdicts driven purely by st.act
      selectApp(env, 'xray', { plat: 'windows' });
      selectXrayMode(env, 'ext');
      env.$('lists').querySelector('[data-k="refilter"]').click(); // leaves only [geoblock]
      selectAction(env, 'proxy');
      selectDns(env, 'cf');
      await flush();
      assert.deepEqual(
        env.$('lookup').querySelectorAll('.ae-lookup__try button').map((b) => b.textContent.trim()),
        ['youtube.com', 'chatgpt.com', 'discord.com', 'ya.ru', 'gosuslugi.ru'],
      );
      const ytProxy = await runLookupQuery(env, 'youtube.com');
      assert.ok(env.$('flow').querySelector('.ae-nd--vpn.is-active') && env.$('flow').querySelector('.ae-nd--direct.is-dim'));
      assert.match(ytProxy.querySelector('.ae-verdict').textContent, /через[\s\u00a0]+VPN.*1\.1\.1\.1/i);

      const yaProxy = await runLookupQuery(env, 'ya.ru');
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active') && env.$('flow').querySelector('.ae-nd--vpn.is-dim'));
      assert.match(yaProxy.querySelector('.ae-verdict').textContent, /напрямую.*77\.88\.8\.8/i);
      // Cross-group hit card for ya.ru (Яндекс) appears even while in bypass group!
      assert.ok(yaProxy.textContent.includes('Яндекс'), 'Cross-group lookup in bypass mode must show Runet list match for ya.ru');

      // Switch direction to direct on bypass -> youtube.com now goes direct (matching st.act === 'direct'!)
      selectAction(env, 'direct');
      await flush();
      const ytDirect = await runLookupQuery(env, 'youtube.com');
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active') && env.$('flow').querySelector('.ae-nd--vpn.is-dim'));
      assert.match(ytDirect.querySelector('.ae-verdict').textContent, /напрямую.*77\.88\.8\.8/i);

      // Runet + proxy (expat mode): ya.ru -> VPN + 1.1.1.1, youtube.com -> direct + 77.88.8.8!
      env.$('lists').querySelector('[data-k="yandex"]').click();
      selectAction(env, 'proxy');
      await flush();
      const yaExpat = await runLookupQuery(env, 'ya.ru');
      assert.ok(env.$('flow').querySelector('.ae-nd--vpn.is-active'));
      assert.match(yaExpat.querySelector('.ae-verdict').textContent, /через[\s\u00a0]+VPN.*1\.1\.1\.1/i);
      const ytExpat = await runLookupQuery(env, 'youtube.com');
      assert.ok(env.$('flow').querySelector('.ae-nd--direct.is-active'));
      assert.match(ytExpat.querySelector('.ae-verdict').textContent, /напрямую.*77\.88\.8\.8/i);
      assert.ok(ytExpat.textContent.includes('Популярные сервисы и ИИ'), 'Cross-group lookup in runet mode must show geoblock match for youtube.com');

      // 6. Bijective Short Presets (#<0..f><app>v & #p<0..3><app>[b|e][mods]), 5 Aliases & Legacy Params
      const BYPASS_ALIASES = [
        ['bypass', 'p1x', 'xray', 'windows'],
        ['obhod', 'p1h', 'happ', 'ios'],
        ['xkeen-bypass', 'p1e', 'xkeen', 'router'],
        ['mihomo-bypass', 'p1m', 'mihomo', 'windows'],
        ['happ-bypass', 'p1h', 'happ', 'ios'],
      ];
      for (const [alias, expectedCode, expectedApp, expectedPlat] of BYPASS_ALIASES) {
        env.window.location.hash = '#' + alias;
        env.window.dispatchEvent(new MockEvent('hashchange'));
        await flush(2);
        assertSelectedApp(env, expectedApp);
        assertSelectedPlat(env, expectedPlat);
        assert.equal(env.$('lists').querySelector('[data-k="geoblock"]').getAttribute('aria-checked'), 'true');
        assert.equal(env.$('action').querySelector('[data-k="proxy"]').getAttribute('aria-checked'), 'true');
        env.$('share-btn').click();
        await flush(2);
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#' + expectedCode);
      }

      for (const [tok, expCode] of [
        ['#mode=bypass&lists=geoblock', 'p1x'],
        ['#mode=bypass&lists=geoblock&act=direct', 'p1xe'],
        ['#mode=bypass&lists=geoblock&act=block', 'p1xb'],
        ['#mode=bypass&lists=geoblock,refilter&app=xkeen&dns=gg', 'p3eg'],
        ['#mode=bypass&lists=yandex,geoblock&app=mihomo', 'p1m'],
        ['#lists=geoblock&app=happ', 'p1h'],
        ['#lists=yandex&app=xray&act=proxy', '1xv'],
        ['#lists=yandex&app=wg&act=proxy', '1wv'],
      ]) {
        env.window.location.hash = tok;
        env.window.dispatchEvent(new MockEvent('hashchange'));
        await flush(2);
        env.$('share-btn').click();
        await flush(2);
        assert.equal(env.clipboardWriteTextCalls.at(-1), 'https://aegis-routing.github.io/#' + expCode, `Legacy token ${tok} must canonicalize to #${expCode}`);
      }

      const validNewCodes = [
        // Runet + proxy ('v' mod)
        '0xv', '1xv', 'fxv', '1mv', 'fhv', '1iv', '1dv', '1kv', '1rv', '1av', '1wv', '1wvt',
        'fev', 'fevy', 'fevr', 'fcv', 'fcfv', 'fuv', 'fvv', 'fpv', '1xvdg', 'fxvno', '1xvig',
        // Bypass (#p<0..3><app>[b|e][mods])
        'p0x', 'p1x', 'p2x', 'p3x', 'p1xe', 'p1xb', 'p3xeg', 'p2xbo',
        'p1e', 'p3ey', 'p1er', 'p1eb', 'p1ee', 'p1eg', 'p3eo',
        'p1c', 'p3cf', 'p1cb', 'p1ce', 'p1u', 'p2ui', 'p1ub', 'p1ue',
        'p1v', 'p1vi', 'p1vl', 'p1vb', 'p1ve', 'p3p', 'p1pb', 'p1pe',
        'p1h', 'p3hg', 'p2ho', 'p1hb', 'p1he', 'p1i', 'p1d', 'p1k', 'p1r',
        'p1a', 'p1ae', 'p1w', 'p3wt', 'p1xdi', 'p3xno', 'p1x0g', 'p1xm', 'p1ml',
        'p13', 'p33', 'p1s', 'p1g',
      ];
      const seenNew = new Set();
      for (const code of validNewCodes) {
        env.window.location.hash = '#1x';
        env.window.dispatchEvent(new MockEvent('hashchange'));
        env.window.location.hash = '#' + code;
        env.window.dispatchEvent(new MockEvent('hashchange'));
        assert.equal(env.window.location.hash, '#' + code, `Round-trip #${code} must stay canonical`);
        assert.ok(!seenNew.has(code));
        seenNew.add(code);
      }

      // Invalid combinations MUST be rejected (leave current state #1x untouched!)
      const invalidCodes = [
        '#13v', '#1sv', '#1gv', '#1wvf', '#1xbv', '#fxvb',
        '#p13b', '#p13e', '#p1sb', '#p1se', '#p1gb', '#p1ge',
        '#p1wb', '#p1we', '#p1wf', '#p1ab', '#p1xbe', '#p1xeb', '#p4x',
      ];
      env.window.location.hash = '#1x';
      env.window.dispatchEvent(new MockEvent('hashchange'));
      for (const bad of invalidCodes) {
        env.window.location.hash = bad;
        env.window.dispatchEvent(new MockEvent('hashchange'));
        assert.equal(env.$('lists').querySelector('[data-k="yandex"]').getAttribute('aria-checked'), 'true', `Invalid hash ${bad} must be ignored`);
        assert.equal(env.$('action').querySelector('[data-k="direct"]').getAttribute('aria-checked'), 'true', `Invalid hash ${bad} must not alter action`);
      }

      // 7. Share QR modal + Zero Secret Leaks in Mode 2 (#p1e with secret key)
      const SECRET_UUID = 'aaaa1111-bbbb-2222-cccc-3333dddd4444';
      const SECRET_PBK = 'Mode2SecretPbkZeroLeak999';
      const SECRET_KEY = `vless://${SECRET_UUID}@bypass-secret.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=ab12&fp=chrome&sni=example.com#BypassSecret`;
      env.window.location.hash = '#p1e';
      env.window.dispatchEvent(new MockEvent('hashchange'));
      await flush();
      env.$('cfg-keys').value = SECRET_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      env.$('qr-btn').click();
      await flush();
      assert.equal(env.$('share-back').hidden, false);
      assert.equal(env.$('share-code').textContent, '#p1e');
      assert.equal(env.$('share-url').textContent, 'https://aegis-routing.github.io/#p1e');
      assert.ok(env.$('share-qr').querySelector('svg path'));
      env.$('share-copy').click();
      await flush();
      env.$('share-close').click();
      await flush();
      assertNoSecretLeak(env, [SECRET_UUID, SECRET_PBK, 'BypassSecret', 'bypass-secret.example.com', 'vless://'], 'Bypass/#p1e');
    } finally {
      env.cleanup();
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 5. Optional Local Upstream Contract Check
// ═══════════════════════════════════════════════════════════════════════════

describe('5. Optional Local Upstream Contract Check', () => {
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
      'sing-box/geosite-aegis-runet.json',
      'sing-box/geoip-aegis-runet.json',
      'sing-box/geosite-aegis-ru-core.json',
      'sing-box/geoip-aegis-ru-core.json',
      'mihomo/runet-domain.txt',
      'mihomo/runet-ip.txt',
      'mihomo/ru-core-domain.txt',
      'mihomo/ru-core-ip.txt',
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
        `v2raya/${comboKey}-direct.txt`,
        `v2raya/${comboKey}-block.txt`,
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

  test('Wave-4 upstream artifacts: 30 v2raya/*.txt (<512 KiB, UTF-8, quoted IPv6), 4 combined .srs (SRS v2), 4 combined mihomo/*.txt & 41 presets/** files on disk', (t) => {
    if (!fs.existsSync(UPSTREAM_STATS_PATH)) {
      t.skip(`Local upstream repo not found at ${UPSTREAM_ROOT}`);
      return;
    }

    const utf8Strict = new TextDecoder('utf-8', { fatal: true });
    const SRS_V2_MAGIC = Buffer.from([0x53, 0x52, 0x53, 0x02]);

    // 1. All 30 v2raya/*.txt files (15 combos x 2 actions): < 512 KiB, valid UTF-8, quoted IPv6 CIDRs
    const v2rayaFiles = [];
    for (const comboKey of ALL_LIST_COMBOS) {
      for (const act of ['direct', 'block']) {
        v2rayaFiles.push(`v2raya/${comboKey}-${act}.txt`);
      }
    }
    assert.equal(v2rayaFiles.length, 30, 'Expected 30 v2raya/*.txt files');
    for (const rel of v2rayaFiles) {
      const fullPath = path.join(UPSTREAM_ROOT, rel);
      assert.ok(fs.existsSync(fullPath), `Missing upstream file: ${rel}`);
      const buf = fs.readFileSync(fullPath);
      assert.ok(buf.length > 0 && buf.length < 512 * 1024, `${rel} must be 1..524287 bytes (got ${buf.length})`);
      const text = utf8Strict.decode(buf);
      assert.ok(!text.includes('\uFFFD'), `${rel} must be clean UTF-8 without replacement characters`);
      assert.ok(text.includes('default: proxy'), `${rel} must include "default: proxy"`);
      assert.ok(text.includes('ip("fc00::/7", "fe80::/10", "::1/128") -> direct'), `${rel} must quote IPv6 LAN CIDRs`);
      for (const line of text.split('\n')) {
        if (!line.startsWith('ip(')) continue;
        const inner = line.slice(3, line.lastIndexOf(')'));
        for (const item of inner.split(',').map((s) => s.trim()).filter(Boolean)) {
          if (item.includes(':')) {
            assert.ok(
              item.startsWith('"') && item.endsWith('"'),
              `${rel} has unquoted IPv6 CIDR in ip(...) rule: ${item}`,
            );
          }
        }
      }
    }

    // 2. All 4 combined sing-box/{geosite,geoip}-aegis-{runet,ru-core}.srs (SRS v2 magic 53525302)
    const combinedSrs = [
      'sing-box/geosite-aegis-runet.srs',
      'sing-box/geoip-aegis-runet.srs',
      'sing-box/geosite-aegis-ru-core.srs',
      'sing-box/geoip-aegis-ru-core.srs',
    ];
    for (const rel of combinedSrs) {
      const fullPath = path.join(UPSTREAM_ROOT, rel);
      assert.ok(fs.existsSync(fullPath), `Missing combined sing-box .srs file: ${rel}`);
      const buf = fs.readFileSync(fullPath);
      assert.ok(buf.length > 4, `${rel} must be non-empty`);
      assert.ok(
        buf.subarray(0, 4).equals(SRS_V2_MAGIC),
        `${rel} must start with SRS v2 magic 53525302 (got ${buf.subarray(0, 4).toString('hex')})`,
      );
    }

    // 3. All 4 combined mihomo/{runet,ru-core}-{domain,ip}.txt
    const combinedMihomo = [
      'mihomo/runet-domain.txt',
      'mihomo/runet-ip.txt',
      'mihomo/ru-core-domain.txt',
      'mihomo/ru-core-ip.txt',
    ];
    for (const rel of combinedMihomo) {
      const fullPath = path.join(UPSTREAM_ROOT, rel);
      assert.ok(fs.existsSync(fullPath), `Missing combined mihomo file: ${rel}`);
      const lines = fs.readFileSync(fullPath, 'utf8').trim().split('\n').filter(Boolean);
      assert.ok(lines.length > 50, `${rel} must contain > 50 entries (got ${lines.length})`);
      if (rel.endsWith('-domain.txt')) {
        assert.ok(lines.every((l) => l.startsWith('+.')), `${rel} domain entries must start with "+."`);
      } else {
        assert.ok(lines.every((l) => l.includes('/')), `${rel} IP entries must be CIDRs`);
      }
    }

    // 4. All presets/** files referenced by presets/index.json exist on disk (6 Runet + 2 Bypass presets)
    const indexPath = path.join(UPSTREAM_ROOT, 'presets', 'index.json');
    assert.ok(fs.existsSync(indexPath), 'Missing upstream presets/index.json');
    const idx = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    assert.equal(idx.format, 1, 'presets/index.json format must be 1');
    assert.ok(idx.shared && typeof idx.shared === 'object', 'presets/index.json must have shared map');
    assert.ok(Array.isArray(idx.presets) && idx.presets.length === 8, `presets/index.json must list 8 canonical presets (6 Runet + 2 Bypass), got ${idx.presets && idx.presets.length}`);

    const referencedAll = new Set(['presets/index.json']);
    for (const rel of Object.values(idx.shared)) referencedAll.add(rel);
    for (const preset of idx.presets) {
      assert.ok(preset.files && typeof preset.files === 'object', `Preset "${preset.slug}" missing files map`);
      for (const rel of Object.values(preset.files)) referencedAll.add(rel);
    }

    for (const rel of referencedAll) {
      const fullPath = path.join(UPSTREAM_ROOT, rel);
      assert.ok(fs.existsSync(fullPath), `presets/index.json references missing file on disk: ${rel}`);
      assert.ok(fs.statSync(fullPath).size > 0, `presets/index.json references empty file on disk: ${rel}`);
    }

    const referencedPresetsOnly = [...referencedAll].filter((rel) => rel.startsWith('presets/')).sort();
    assert.ok(referencedPresetsOnly.length >= 60, `Expected >= 60 presets/** files referenced by presets/index.json (Runet + Bypass), got ${referencedPresetsOnly.length}`);

    const walkFiles = (dir, base) => {
      const out = [];
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, ent.name);
        const rel = path.posix.join(base, ent.name);
        if (ent.isDirectory()) out.push(...walkFiles(abs, rel));
        else out.push(rel);
      }
      return out;
    };
    const diskPresets = walkFiles(path.join(UPSTREAM_ROOT, 'presets'), 'presets').sort();
    assert.deepEqual(diskPresets, referencedPresetsOnly, 'All files under presets/** on disk must match presets/index.json');

    // 5. Upstream presets/xkeen/xkeen.json must enforce root "xkeen" wrapper schema (#128 B1)
    const upstreamXkeenPath = path.join(UPSTREAM_ROOT, 'presets', 'xkeen', 'xkeen.json');
    const upstreamXkeen = JSON.parse(fs.readFileSync(upstreamXkeenPath, 'utf8'));
    assert.equal(
      upstreamXkeen.xray,
      undefined,
      'Upstream presets/xkeen/xkeen.json must wrap config under root "xkeen", not top-level "xray"',
    );
    assert.deepEqual(Object.keys(upstreamXkeen), ['xkeen'], 'Upstream presets/xkeen/xkeen.json must have exact single root key "xkeen"');
    assert.equal(upstreamXkeen.xkeen.retries_download, 3);
    assert.equal(upstreamXkeen.xkeen.retry_delay_download, 5);
    assert.equal(upstreamXkeen.xkeen.xray.geofile_update, true);
    assert.equal(upstreamXkeen.xkeen.xray.geodata.length, 2);
    assert.deepEqual(upstreamXkeen.xkeen.xray.geodata, [
      { file: 'aegis-ip.dat', url: RAW_PREFIX + 'xray/aegis-ip.dat' },
      { file: 'aegis-site.dat', url: RAW_PREFIX + 'xray/aegis-site.dat' },
    ]);

    // Also verify every permanent URL in app.js PRESETS_HUB_CATS exists on disk in local upstream
    const appJs = readText('app.js');
    const hubStart = appJs.indexOf('const PRESETS_HUB_CATS = [');
    const hubEnd = appJs.indexOf('let hubActiveCat =', hubStart);
    assert.ok(hubStart > 0 && hubEnd > hubStart, 'Expected PRESETS_HUB_CATS in app.js');
    const hubBlock = appJs.slice(hubStart, hubEnd);
    const hubPaths = [...hubBlock.matchAll(/\[\s*'[^']+'\s*,\s*'([^']+)'\s*\]/g)].map((m) => m[1]);
    assert.ok(hubPaths.length >= 65, `Expected >= 65 permanent hub links in app.js (Runet + Bypass), got ${hubPaths.length}`);
    for (const rel of hubPaths) {
      const fullPath = path.join(UPSTREAM_ROOT, rel);
      assert.ok(fs.existsSync(fullPath), `app.js PRESETS_HUB_CATS references missing upstream file: ${rel}`);
    }
  });

  test('Mode 2 upstream bypass contract: geoblock/refilter/bypass files, SRS v2 magic, Happ proxy JSON, WireGuard proxy IPs, v2rayA & strict Runet anti-overlap', (t) => {
    if (!fs.existsSync(UPSTREAM_STATS_PATH)) {
      t.skip(`Local upstream repo not found at ${UPSTREAM_ROOT}`);
      return;
    }
    const SRS_V2_MAGIC = Buffer.from([0x53, 0x52, 0x53, 0x02]);
    const rawUpstreamStats = fs.readFileSync(UPSTREAM_STATS_PATH, 'utf8');
    assert.equal(/ркн|\brkn\b|rkn/i.test(rawUpstreamStats), false, 'Upstream stats.json must not contain РКН or rkn');
    const upstream = JSON.parse(rawUpstreamStats);

    // 1. stats.json has geoblock & refilter entries
    assert.equal(upstream.lists.geoblock && upstream.lists.geoblock.title, 'Популярные сервисы и ИИ');
    assert.equal(upstream.lists.refilter && upstream.lists.refilter.title, 'Расширенный список (Re:filter)');
    assert.ok(upstream.lists.geoblock.domains > 500 && upstream.lists.geoblock.v4 > 100);
    assert.ok(upstream.lists.refilter.domains > 10000 && upstream.lists.refilter.v4 > 1000);

    // 2. All bypass .srs files carry SRS v2 magic 53525302
    for (const slug of ['geoblock', 'refilter', 'bypass']) {
      for (const kind of ['geosite', 'geoip']) {
        const rel = `sing-box/${kind}-aegis-${slug}.srs`;
        const full = path.join(UPSTREAM_ROOT, rel);
        assert.ok(fs.existsSync(full), `Missing bypass SRS file: ${rel}`);
        const buf = fs.readFileSync(full);
        assert.ok(buf.length > 4 && buf.subarray(0, 4).equals(SRS_V2_MAGIC), `${rel} must start with SRS v2 magic 53525302`);
      }
      for (const kind of ['domain', 'ip']) {
        const rel = `mihomo/${slug}-${kind}.txt`;
        assert.ok(fs.existsSync(path.join(UPSTREAM_ROOT, rel)), `Missing bypass mihomo file: ${rel}`);
      }
    }

    // 3. Full direction matrix in upstream: all 162 happ/* files (15 Runet + 3 Bypass x 3 acts x 3 DNS), all 48 wireguard/* files, all 48 v2raya/* files
    for (const c of ['geoblock', 'refilter', 'geoblock_refilter']) {
      for (const act of ['proxy', 'direct', 'block']) {
        for (const suf of HAPP_DNS_SUFFIXES) {
          const rel = `happ/${c}-${act}${suf}.json`;
          const full = path.join(UPSTREAM_ROOT, rel);
          assert.ok(fs.existsSync(full), `Missing Happ bypass profile: ${rel}`);
          const j = JSON.parse(fs.readFileSync(full, 'utf8'));
          assert.equal(j.GlobalProxy, act === 'proxy' ? 'false' : 'true', `${rel} GlobalProxy mismatch`);
          if (act === 'proxy') {
            assert.ok(Array.isArray(j.ProxySites) && j.ProxySites.length >= 1, `${rel} must populate ProxySites`);
            assert.ok(Array.isArray(j.ProxyIp) && j.ProxyIp.length >= 1, `${rel} must populate ProxyIp`);
            assert.deepEqual(j.DirectSites, []);
            assert.deepEqual(j.BlockSites, []);
          } else if (act === 'direct') {
            assert.ok(Array.isArray(j.DirectSites) && j.DirectSites.length >= 1);
            assert.deepEqual(j.ProxySites, []);
          } else {
            assert.ok(Array.isArray(j.BlockSites) && j.BlockSites.length >= 1);
            assert.deepEqual(j.ProxySites, []);
          }
          if (suf === '-nodns') {
            assert.equal(j.RemoteDNSIP, undefined);
            assert.equal(j.DomesticDNSIP, undefined);
          } else {
            assert.equal(j.RemoteDNSIP, suf === '-gg' ? '8.8.8.8' : '1.1.1.1');
            assert.equal(j.DomesticDNSIP, '77.88.8.8');
          }
        }
      }
      // WireGuard proxy-ips.txt for bypass combos
      const wgRel = `wireguard/${c}-proxy-ips.txt`;
      const wgFull = path.join(UPSTREAM_ROOT, wgRel);
      assert.ok(fs.existsSync(wgFull), `Missing WireGuard proxy file: ${wgRel}`);
      const wgTxt = fs.readFileSync(wgFull, 'utf8').trim();
      assert.ok(wgTxt.startsWith('AllowedIPs = ') && !wgTxt.includes('0.0.0.0/0'), `${wgRel} must list selective CIDRs, not 0.0.0.0/0`);
    }
    // All 15 Runet combos: happ/*-proxy*.json, wireguard/*-proxy-ips.txt, v2raya/*-proxy.txt
    for (const c of ALL_LIST_COMBOS) {
      for (const suf of HAPP_DNS_SUFFIXES) {
        const rel = `happ/${c}-proxy${suf}.json`;
        const full = path.join(UPSTREAM_ROOT, rel);
        assert.ok(fs.existsSync(full), `Missing Runet Happ proxy profile: ${rel}`);
        const j = JSON.parse(fs.readFileSync(full, 'utf8'));
        assert.equal(j.GlobalProxy, 'false', `${rel} must set GlobalProxy="false"`);
        assert.ok(Array.isArray(j.ProxySites) && j.ProxySites.length >= 1);
      }
      const wgRel = `wireguard/${c}-proxy-ips.txt`;
      assert.ok(fs.existsSync(path.join(UPSTREAM_ROOT, wgRel)), `Missing Runet WireGuard proxy file: ${wgRel}`);
      const v2Rel = `v2raya/${c}-proxy.txt`;
      const v2Full = path.join(UPSTREAM_ROOT, v2Rel);
      assert.ok(fs.existsSync(v2Full), `Missing Runet v2rayA proxy file: ${v2Rel}`);
      const v2Buf = fs.readFileSync(v2Full);
      assert.ok(v2Buf.length > 0 && v2Buf.length < 512 * 1024 && v2Buf.toString('utf8').includes('default: direct'));
    }

    // 4. v2raya/geoblock-{proxy,direct,block}.txt (<512 KiB) + presets/v2raya/{geoblock,refilter,bypass}-ext-proxy.txt (<1 KiB)
    for (const act of ['proxy', 'direct', 'block']) {
      const v2Geo = path.join(UPSTREAM_ROOT, 'v2raya', `geoblock-${act}.txt`);
      assert.ok(fs.existsSync(v2Geo), `Missing v2raya/geoblock-${act}.txt`);
      const v2GeoBuf = fs.readFileSync(v2Geo);
      assert.ok(v2GeoBuf.length > 0 && v2GeoBuf.length < 512 * 1024);
      assert.ok(v2GeoBuf.toString('utf8').includes(act === 'proxy' ? 'default: direct' : 'default: proxy'));
    }
    for (const slug of ['geoblock', 'refilter', 'bypass']) {
      const extPath = path.join(UPSTREAM_ROOT, 'presets', 'v2raya', `${slug}-ext-proxy.txt`);
      assert.ok(fs.existsSync(extPath), `Missing presets/v2raya/${slug}-ext-proxy.txt`);
      const buf = fs.readFileSync(extPath);
      assert.ok(buf.length > 0 && buf.length < 1024, `presets/v2raya/${slug}-ext-proxy.txt must be < 1 KiB`);
      assert.ok(buf.toString('utf8').includes('default: direct'));
    }

    // 5. No huge inline v2raya/refilter-* files (refilter stays .dat-only)
    for (const bad of ['v2raya/refilter-proxy.txt', 'v2raya/refilter-direct.txt', 'v2raya/refilter-block.txt']) {
      assert.equal(fs.existsSync(path.join(UPSTREAM_ROOT, bad)), false, `Huge inline refilter v2rayA file must not exist: ${bad}`);
    }

    // 6. STRICT ANTI-OVERLAP & ESSENTIAL COVERAGE ASSERTION
    const loadDomainSet = (rel) => {
      const lines = fs.readFileSync(path.join(UPSTREAM_ROOT, rel), 'utf8').split(/\r?\n/).map((l) => l.trim().replace(/^\+\./, '').toLowerCase()).filter(Boolean);
      return new Set(lines);
    };
    const matchesDomainSet = (domSet, host) => {
      const parts = host.toLowerCase().split('.');
      for (let i = 0; i < parts.length; i++) {
        if (domSet.has(parts.slice(i).join('.'))) return true;
      }
      return false;
    };
    const geoSet = loadDomainSet('mihomo/geoblock-domain.txt');
    const rfSet = loadDomainSet('mihomo/refilter-domain.txt');

    for (const essential of ['youtube.com', 'chatgpt.com', 'discord.com', 'claude.ai']) {
      assert.equal(matchesDomainSet(geoSet, essential), true, `Essential bypass domain ${essential} must be in geoblock`);
    }
    const FORBIDDEN_RUNET = ['ya.ru', 'yandex.ru', 'sberbank.ru', 'vtb.ru', 'tbank.ru', 'gosuslugi.ru', 'nalog.ru', 'vk.com', 'mail.ru', 'icanhazip.com'];
    for (const ru of FORBIDDEN_RUNET) {
      assert.equal(matchesDomainSet(geoSet, ru), false, `Runet/checker domain ${ru} must NEVER be in geoblock`);
      assert.equal(matchesDomainSet(rfSet, ru), false, `Runet/checker domain ${ru} must NEVER be in refilter`);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 6. XKeen Lazy One-Shot & Security Suite
// ═══════════════════════════════════════════════════════════════════════════

describe('6. XKeen Lazy One-Shot & Security Suite', () => {
  const { cfg: AegisCfg } = loadAegisCfg();
  const setupScriptLocalPath = path.join(ROOT, 'scripts', 'aegis-xkeen-setup.sh');
  const setupScriptUpstreamPath = path.join(UPSTREAM_ROOT, 'scripts', 'aegis-xkeen-setup.sh');
  const ps1ScriptLocalPath = path.join(ROOT, 'scripts', 'aegis-opkg-bootstrap.ps1');
  const ps1ScriptUpstreamPath = path.join(UPSTREAM_ROOT, 'scripts', 'aegis-opkg-bootstrap.ps1');

  function assertPosixSyntaxOk(scriptText, label) {
    for (const [shell, args] of [['/bin/sh', ['-n']], ['bash', ['--posix', '-n']]]) {
      const r = cp.spawnSync(shell, args, { input: scriptText, encoding: 'utf8' });
      assert.equal(
        r.status,
        0,
        `${label} failed ${shell} ${args.join(' ')} (status=${r.status}): ${r.stderr}`,
      );
    }
  }

  test('a) setup & OPKG PS1 script pinning: local & ../aegis byte-identical, modes 0755/0644, matches getXkeenSetupPin() SHA-256 & ps1Sha256', () => {
    assert.ok(fs.existsSync(setupScriptLocalPath), 'scripts/aegis-xkeen-setup.sh must exist');
    assert.ok(fs.existsSync(ps1ScriptLocalPath), 'scripts/aegis-opkg-bootstrap.ps1 must exist');

    const localStat = fs.statSync(setupScriptLocalPath);
    const localPs1Stat = fs.statSync(ps1ScriptLocalPath);
    assert.equal(localStat.mode & 0o777, 0o755, 'scripts/aegis-xkeen-setup.sh must have mode 0755');
    assert.equal(localPs1Stat.mode & 0o777, 0o644, 'scripts/aegis-opkg-bootstrap.ps1 must have mode 0644');

    const localBytes = fs.readFileSync(setupScriptLocalPath);
    const localPs1Bytes = fs.readFileSync(ps1ScriptLocalPath);

    const pin = AegisCfg.getXkeenSetupPin();
    assert.match(pin.sha256, /^[0-9a-f]{64}$/, `pin.sha256 must be 64-hex: ${pin.sha256}`);
    assert.ok(!/^0+$/.test(pin.sha256), 'pin.sha256 must not be placeholder zeros');
    assert.match(pin.ps1Sha256, /^[0-9a-f]{64}$/, `pin.ps1Sha256 must be 64-hex: ${pin.ps1Sha256}`);
    assert.ok(!/^0+$/.test(pin.ps1Sha256), 'pin.ps1Sha256 must not be placeholder zeros');
    assert.match(pin.commit, /^[0-9a-f]{40}$/, `pin.commit must be 40-hex: ${pin.commit}`);
    assert.ok(!/^0+$/.test(pin.commit), 'pin.commit must not be placeholder zeros');
    assert.equal(
      pin.rawUrl,
      `https://raw.githubusercontent.com/anten-ka/aegis/${pin.commit}/scripts/aegis-xkeen-setup.sh`,
    );
    assert.equal(pin.pagesUrl, 'https://aegis-routing.github.io/scripts/aegis-xkeen-setup.sh');
    assert.equal(
      pin.ps1RawUrl,
      `https://raw.githubusercontent.com/anten-ka/aegis/${pin.commit}/scripts/aegis-opkg-bootstrap.ps1`,
    );
    assert.equal(pin.ps1PagesUrl, 'https://aegis-routing.github.io/scripts/aegis-opkg-bootstrap.ps1');

    const nodeSha = crypto.createHash('sha256').update(localBytes).digest('hex');
    const cfgSha = AegisCfg.sha256Hex(localBytes);
    assert.equal(cfgSha, nodeSha, 'AegisCfg.sha256Hex must match Node crypto SHA-256 on setup script');
    assert.equal(pin.sha256, nodeSha, 'AegisCfg.getXkeenSetupPin().sha256 must match scripts/aegis-xkeen-setup.sh');

    const nodePs1Sha = crypto.createHash('sha256').update(localPs1Bytes).digest('hex');
    const cfgPs1Sha = AegisCfg.sha256Hex(localPs1Bytes);
    assert.equal(cfgPs1Sha, nodePs1Sha, 'AegisCfg.sha256Hex must match Node crypto SHA-256 on OPKG PS1 script');
    assert.equal(pin.ps1Sha256, nodePs1Sha, 'AegisCfg.getXkeenSetupPin().ps1Sha256 must match scripts/aegis-opkg-bootstrap.ps1');

    if (fs.existsSync(UPSTREAM_ROOT)) {
      assert.ok(fs.existsSync(setupScriptUpstreamPath), '../aegis/scripts/aegis-xkeen-setup.sh must exist');
      assert.ok(fs.existsSync(ps1ScriptUpstreamPath), '../aegis/scripts/aegis-opkg-bootstrap.ps1 must exist');

      const upstreamStat = fs.statSync(setupScriptUpstreamPath);
      const upstreamPs1Stat = fs.statSync(ps1ScriptUpstreamPath);
      assert.equal(upstreamStat.mode & 0o777, 0o755, '../aegis/scripts/aegis-xkeen-setup.sh must have mode 0755');
      assert.equal(upstreamPs1Stat.mode & 0o777, 0o644, '../aegis/scripts/aegis-opkg-bootstrap.ps1 must have mode 0644');

      const upstreamBytes = fs.readFileSync(setupScriptUpstreamPath);
      const upstreamPs1Bytes = fs.readFileSync(ps1ScriptUpstreamPath);
      assert.equal(Buffer.compare(localBytes, upstreamBytes), 0, 'Local and ../aegis setup scripts must be byte-identical');
      assert.equal(Buffer.compare(localPs1Bytes, upstreamPs1Bytes), 0, 'Local and ../aegis OPKG PS1 scripts must be byte-identical');

      const cmpRes = cp.spawnSync('cmp', ['-s', setupScriptLocalPath, setupScriptUpstreamPath]);
      assert.equal(cmpRes.status, 0, 'cmp -s between local and ../aegis scripts/aegis-xkeen-setup.sh must exit 0');
      const cmpPs1Res = cp.spawnSync('cmp', ['-s', ps1ScriptLocalPath, ps1ScriptUpstreamPath]);
      assert.equal(cmpPs1Res.status, 0, 'cmp -s between local and ../aegis scripts/aegis-opkg-bootstrap.ps1 must exit 0');

      const gitShow = cp.spawnSync(
        'git',
        ['-C', UPSTREAM_ROOT, 'show', `${pin.commit}:scripts/aegis-xkeen-setup.sh`],
        { maxBuffer: 5 * 1024 * 1024 },
      );
      assert.equal(gitShow.status, 0, `git show ${pin.commit}:scripts/aegis-xkeen-setup.sh failed: ${gitShow.stderr}`);
      const gitDirty = cp.spawnSync(
        'git',
        ['-C', UPSTREAM_ROOT, 'status', '--porcelain', '--', 'scripts/aegis-xkeen-setup.sh'],
        { encoding: 'utf8' },
      );
      if (gitDirty.status === 0 && gitDirty.stdout.trim() === '') {
        assert.equal(
          Buffer.compare(gitShow.stdout, localBytes),
          0,
          'git show <pinned commit>:scripts/aegis-xkeen-setup.sh must be byte-identical to scripts/aegis-xkeen-setup.sh',
        );
      }
    }
  });

  test('b) sha256Hex FIPS 180-4 vectors, packXkeenBundle/unpackXkeenBundle (V1 & V1+GZ, <=76 body lines, tamper pre-decode) & live /bin/sh raw-shell comment safety', () => {
    // FIPS 180-4 canonical vectors + multi-block UTF-8
    assert.equal(
      AegisCfg.sha256Hex(''),
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    assert.equal(
      AegisCfg.sha256Hex('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    assert.equal(
      AegisCfg.sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    const multiBlockUtf8 = 'Привет, Aegis XKeen 🛡️ — кириллица и эмодзи! '.repeat(12) + '0123456789abcdef';
    const expectedUtf8Sha = crypto.createHash('sha256').update(Buffer.from(multiBlockUtf8, 'utf8')).digest('hex');
    assert.equal(AegisCfg.sha256Hex(multiBlockUtf8), expectedUtf8Sha);

    const payload = {
      v: 1,
      mode: 'lazy',
      scope: 'device',
      inbound: 'hybrid',
      note: 'Кириллица 🚀 $(echo PWNED) `uname` ; id',
      files: {
        '03_inbounds.json': '{"inbounds":[]}\n',
        '04_outbounds.json': '{"outbounds":[{"tag":"proxy","settings":{"id":"$(echo LEAK)"}}]}\n',
        '05_routing.json': '{"routing":{"rules":[]}}\n',
      },
    };

    // V1 roundtrip
    const v1 = AegisCfg.packXkeenBundle(payload);
    assert.equal(v1.format, 'V1');
    assert.match(v1.sha256, /^[0-9a-f]{64}$/);
    const v1Lines = v1.text.trimEnd().split('\n');
    assert.equal(v1Lines[0], '#AEGIS1:---BEGIN AEGIS XKEEN V1---');
    assert.equal(v1Lines.at(-1), '#AEGIS1:---END AEGIS---');
    for (const line of v1Lines) {
      assert.ok(line.startsWith('#AEGIS1:'), `Every V1 bundle line must start with #AEGIS1:: ${line}`);
      if (!line.startsWith('#AEGIS1:---SHA256:')) {
        assert.ok(line.length <= 76, `V1 bundle line must be <= 76 chars (got ${line.length}): ${line}`);
      }
    }
    const v1Unpacked = AegisCfg.unpackXkeenBundle(v1.text);
    assert.equal(v1Unpacked.ok, true);
    assert.equal(v1Unpacked.format, 'V1');
    assert.equal(v1Unpacked.sha256, v1.sha256);
    assert.deepEqual(JSON.parse(JSON.stringify(v1Unpacked.payload)), payload);

    // V1+GZ roundtrip
    const gzBytes = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    const v1gz = AegisCfg.packXkeenBundle(payload, gzBytes);
    assert.equal(v1gz.format, 'V1+GZ');
    const v1gzLines = v1gz.text.trimEnd().split('\n');
    assert.equal(v1gzLines[0], '#AEGIS1:---BEGIN AEGIS XKEEN V1+GZ---');
    for (const line of v1gzLines) {
      assert.ok(line.startsWith('#AEGIS1:'), `Every V1+GZ bundle line must start with #AEGIS1:: ${line}`);
      if (!line.startsWith('#AEGIS1:---SHA256:')) {
        assert.ok(line.length <= 76, `V1+GZ bundle line must be <= 76 chars (got ${line.length}): ${line}`);
      }
    }
    const v1gzUnpacked = AegisCfg.unpackXkeenBundle(v1gz.text, (bytes) => zlib.gunzipSync(Buffer.from(bytes)));
    assert.equal(v1gzUnpacked.ok, true);
    assert.equal(v1gzUnpacked.format, 'V1+GZ');
    assert.deepEqual(JSON.parse(JSON.stringify(v1gzUnpacked.payload)), payload);

    // 1-byte tamper rejected strictly BEFORE decode/gunzip
    const flipFirstBodyByte = (bundleText) => {
      const lines = bundleText.split('\n');
      const ch = lines[1][10];
      lines[1] = lines[1].slice(0, 10) + (ch === 'A' ? 'B' : 'A') + lines[1].slice(11);
      return lines.join('\n');
    };
    const badV1 = AegisCfg.unpackXkeenBundle(flipFirstBodyByte(v1.text));
    assert.equal(badV1.ok, false, '1-byte tampered V1 bundle must be rejected');
    assert.match(badV1.error, /SHA-256/i);

    let gunzipCalls = 0;
    const badV1Gz = AegisCfg.unpackXkeenBundle(flipFirstBodyByte(v1gz.text), (bytes) => {
      gunzipCalls++;
      return zlib.gunzipSync(Buffer.from(bytes));
    });
    assert.equal(badV1Gz.ok, false, '1-byte tampered V1+GZ bundle must be rejected');
    assert.equal(gunzipCalls, 0, 'Tampered V1+GZ bundle must be rejected BEFORE calling gunzip');

    // Live /bin/sh -c raw-shell comment safety (0 exit, empty stdout & stderr)
    for (const [label, bText] of [['V1', v1.text], ['V1+GZ', v1gz.text]]) {
      const shRes = cp.spawnSync('/bin/sh', ['-c', bText], { encoding: 'utf8' });
      assert.equal(shRes.status, 0, `Raw /bin/sh -c on ${label} bundle must exit 0`);
      assert.equal(shRes.stdout, '', `Raw /bin/sh -c on ${label} bundle must emit empty stdout`);
      assert.equal(shRes.stderr, '', `Raw /bin/sh -c on ${label} bundle must emit empty stderr`);
    }
  });

  test('c) normalizeRouterHost & normalizeRouterPort reject shell/PowerShell injections and invalid ranges', () => {
    const plain = (v) => JSON.parse(JSON.stringify(v));
    // Valid hosts
    assert.deepEqual(plain(AegisCfg.normalizeRouterHost(undefined)), { ok: true, host: '192.168.1.1' });
    assert.deepEqual(plain(AegisCfg.normalizeRouterHost('')), { ok: true, host: '192.168.1.1' });
    assert.deepEqual(plain(AegisCfg.normalizeRouterHost('  192.168.50.1  ')), { ok: true, host: '192.168.50.1' });
    assert.deepEqual(plain(AegisCfg.normalizeRouterHost('keenetic.local')), { ok: true, host: 'keenetic.local' });
    assert.deepEqual(plain(AegisCfg.normalizeRouterHost('fd00::1')), { ok: true, host: 'fd00::1' });
    const max64Host = 'a'.repeat(31) + '.' + 'b'.repeat(32);
    assert.equal(max64Host.length, 64);
    assert.deepEqual(plain(AegisCfg.normalizeRouterHost(max64Host)), { ok: true, host: max64Host });

    const maliciousHosts = [
      '192.168.1.1; rm -rf /',
      '192.168.1.1 && whoami',
      '192.168.1.1 | nc evil 4444',
      '$(id).local',
      '`uname`.local',
      "192.168.1.1'evil",
      '192.168.1.1"evil',
      '192.168.1.1 evil',
      '192.168.1.1\nrm -rf /',
      '192.168.1.1\rwhoami',
      '-oProxyCommand=id',
      '-Jattacker@host',
      'router>out',
      'router<in',
      'router{a,b}',
      'router\\evil',
      '[fd00::1]',
      '999.168.1.1',
      'a'.repeat(65),
    ];
    for (const bad of maliciousHosts) {
      const res = AegisCfg.normalizeRouterHost(bad);
      assert.equal(res.ok, false, `normalizeRouterHost must reject injection/invalid host: ${JSON.stringify(bad)}`);
    }

    // Valid ports
    assert.deepEqual(plain(AegisCfg.normalizeRouterPort(undefined)), { ok: true, port: 222 });
    assert.deepEqual(plain(AegisCfg.normalizeRouterPort('')), { ok: true, port: 222 });
    assert.deepEqual(plain(AegisCfg.normalizeRouterPort(22)), { ok: true, port: 22 });
    assert.deepEqual(plain(AegisCfg.normalizeRouterPort('2222')), { ok: true, port: 2222 });
    assert.deepEqual(plain(AegisCfg.normalizeRouterPort(65535)), { ok: true, port: 65535 });

    const maliciousPorts = [
      0, -1, 65536, 99999, 22.5, NaN, Infinity,
      '0', '-22', '65536', '222;id', '222 & calc', '222|sh', '$(echo 22)', '`echo 22`',
      '222\n22', '222 22', 'ssh', '0x16', '"222"', "'222'",
    ];
    for (const bad of maliciousPorts) {
      const res = AegisCfg.normalizeRouterPort(bad);
      assert.equal(res.ok, false, `normalizeRouterPort must reject invalid/injection port: ${JSON.stringify(bad)}`);
    }
  });

  test('d) buildXkeenOneshot 6-protocol parity, multi-key observatory, sh -n / bash --posix -n, offline && rm -f, windowsPsCmd size & framing', () => {
    const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
    const pin = AegisCfg.getXkeenSetupPin();
    const setupText = fs.readFileSync(setupScriptLocalPath, 'utf8');

    const PROTO_KEYS = [
      ['vless', 'vless://11111111-2222-4333-8444-555555555555@vless.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=TestRealityPbk0123456789ABCDEF&sid=ab12&fp=chrome&sni=gateway.icloud.com#VLESS'],
      ['vmess', 'vmess://' + b64(JSON.stringify({ v: '2', ps: 'VMess', add: 'vmess.example.com', port: '443', id: '22222222-3333-4444-8555-666666666666', aid: '0', net: 'ws', path: '/vm', host: 'vmess.example.com', tls: 'tls', sni: 'vmess.example.com' }))],
      ['trojan', 'trojan://SecretTrojanPass99@trojan.example.com:443?security=tls&sni=trojan.example.com#Trojan'],
      ['ss', `ss://${b64('chacha20-ietf-poly1305:SecretSSPass77')}@ss.example.com:8388#SS`],
      ['socks5', 'socks5://suser:spass@socks.example.com:1080#SOCKS5'],
      ['http', 'http://huser:hpass@http.example.com:8080#HTTP'],
    ];

    // 1. Parity across all 6 Xray protocols
    for (const [proto, uri] of PROTO_KEYS) {
      const ex = AegisCfg.extractInputs(uri);
      assert.equal(ex.nodes.length, 1, `Expected 1 parsed node for ${proto}`);
      assert.equal(ex.nodes[0].proto, proto);

      const opts = {
        nodes: ex.nodes,
        lists: ['yandex', 'ru-services', 'vk', 'whitelist'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        inboundMode: 'hybrid',
        scope: 'device',
        routerHost: '192.168.1.1',
        routerPort: 222,
      };
      const expectedFiles = AegisCfg.buildXkeenFiles(opts);
      const oneshot = AegisCfg.buildXkeenOneshot(opts);
      assert.equal(oneshot.ok, true, `buildXkeenOneshot must succeed for ${proto}`);
      const unpacked = AegisCfg.unpackXkeenBundle(oneshot.bundle.text);
      assert.equal(unpacked.ok, true, `Bundle for ${proto} must unpack cleanly`);
      assert.deepEqual(
        [...Object.keys(unpacked.payload.files)].sort(),
        Array.from(expectedFiles.files, (f) => f.filename).sort(),
        `Bundle file list mismatch for ${proto}`,
      );
      for (const f of expectedFiles.files) {
        assert.equal(unpacked.payload.files[f.filename], f.content, `File content mismatch for ${proto}/${f.filename}`);
      }
    }

    // 2. Multi-key (00_observatory.json) + custom DNS (gg, off) + custom lists + inlineData flags
    const multiEx = AegisCfg.extractInputs(PROTO_KEYS[0][1] + '\n' + PROTO_KEYS[2][1]);
    const multiOpts = {
      nodes: multiEx.nodes,
      lists: ['yandex', 'vk'],
      act: 'block',
      dom: true,
      ip: false,
      dns: 'gg',
      inboundMode: 'hybrid',
      scope: 'all',
      routerHost: '192.168.88.1',
      routerPort: 2222,
      cron: '33 5 * * *',
    };
    const multiFiles = AegisCfg.buildXkeenFiles(multiOpts);
    const multiRes = AegisCfg.buildXkeenOneshot(multiOpts);
    assert.equal(multiRes.ok, true);
    const multiUnpacked = AegisCfg.unpackXkeenBundle(multiRes.bundle.text);
    assert.equal(multiUnpacked.ok, true);
    assert.ok(multiUnpacked.payload.files['00_observatory.json'], 'Multi-key bundle must include 00_observatory.json');
    assert.equal(multiUnpacked.payload.files['00_observatory.json'], multiFiles.byName['00_observatory.json']);
    assert.equal(multiUnpacked.payload.files['02_dns.json'], multiFiles.byName['02_dns.json']);
    assert.equal(multiUnpacked.payload.files['05_routing.json'], multiFiles.byName['05_routing.json']);
    assert.equal(multiUnpacked.payload.needSiteDat, true);
    assert.equal(multiUnpacked.payload.needIpDat, false);
    assert.equal(multiUnpacked.payload.scope, 'all');
    assert.equal(multiUnpacked.payload.cron, '33 5 * * *');

    // Inline mode must disable .dat download and autoUpdate in bundle payload
    const inlineRes = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'off',
      inlineData: { domains: ['domain:yandex.ru'], ips: ['77.88.0.0/18'] },
    });
    assert.equal(inlineRes.ok, true);
    const inlineUnpacked = AegisCfg.unpackXkeenBundle(inlineRes.bundle.text);
    assert.equal(inlineUnpacked.payload.needSiteDat, false, 'inline bundle must set needSiteDat=false');
    assert.equal(inlineUnpacked.payload.needIpDat, false, 'inline bundle must set needIpDat=false');
    assert.equal(inlineUnpacked.payload.autoUpdate, false, 'inline bundle must set autoUpdate=false');
    assert.equal(inlineUnpacked.payload.files['02_dns.json'], undefined);

    // 3. Injection host/port blocks buildXkeenOneshot cleanly
    const badHostRes = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex'],
      routerHost: '192.168.1.1; rm -rf /',
    });
    assert.equal(badHostRes.ok, false);
    assert.equal(badHostRes.macosLinuxCmd, '');
    assert.equal(badHostRes.windowsPsCmd, '');

    // 4. POSIX syntax verification on all POSIX commands & buildOfflineScript(setupScriptContent)
    const offlineScript = multiRes.buildOfflineScript(setupText);
    assert.ok(offlineScript.length > 0, 'buildOfflineScript must accept exact pinned setup script');
    assert.equal(
      multiRes.buildOfflineScript('#!/bin/sh\necho tampered\n'),
      '',
      'buildOfflineScript must hard-reject tampered/unpinned setup script (#5)',
    );
    assertPosixSyntaxOk(multiRes.macosLinuxCmd, 'macosLinuxCmd');
    assertPosixSyntaxOk(multiRes.routerSshCmd, 'routerSshCmd');
    assertPosixSyntaxOk(multiRes.guidedBootstrapCmd, 'guidedBootstrapCmd');
    assertPosixSyntaxOk(multiRes.offlineMacCmd, 'offlineMacCmd');
    assertPosixSyntaxOk(offlineScript, 'buildOfflineScript(setupScriptContent)');

    // 4b. offlineWinCmd must be native PowerShell without cmd /c, space/special-char safe (#8)
    assert.ok(!multiRes.offlineWinCmd.includes('cmd /c'), 'offlineWinCmd must NOT use cmd /c (#8)');
    assert.ok(multiRes.offlineWinCmd.includes('Test-Path -LiteralPath $F'), 'offlineWinCmd must use -LiteralPath');
    assert.ok(multiRes.offlineWinCmd.includes('[IO.File]::ReadAllBytes($F)'), 'offlineWinCmd must read bytes natively');
    assert.ok(multiRes.offlineWinCmd.includes('StandardInput.BaseStream'), 'offlineWinCmd must write to ssh.exe BaseStream');
    assert.ok(multiRes.offlineWinCmd.includes('catch [IO.IOException]'), 'offlineWinCmd must catch IOException');
    assert.ok(multiRes.offlineWinCmd.includes('Remove-Item -LiteralPath $F -Force'), 'offlineWinCmd must delete $F via -LiteralPath only on exit 0');

    // 5. Security invariants on commands
    assert.ok(
      multiRes.offlineMacCmd.includes('&& rm -f ~/Downloads/aegis-xkeen-oneshot.sh'),
      'offlineMacCmd must delete local Downloads file only via && rm -f after upload succeeds',
    );
    assert.ok(
      !/;\s*rm\s+-f\s+[^\n]*Downloads/i.test(multiRes.offlineMacCmd),
      'offlineMacCmd must NOT use unconditional ; rm -f on local Downloads file',
    );

    assert.ok(multiRes.macosLinuxCmd.includes(pin.sha256), 'macosLinuxCmd must embed exact pinned SHA-256');
    assert.ok(multiRes.macosLinuxCmd.includes(pin.commit), 'macosLinuxCmd must embed exact pinned commit');
    assert.ok(
      multiRes.macosLinuxCmd.includes('sh "$T/s.sh" --pc-bootstrap-opkg --host "$H" --port "$P"'),
      'macosLinuxCmd must invoke --pc-bootstrap-opkg --host "$H" --port "$P"',
    );
    assert.ok(
      multiRes.macosLinuxCmd.indexOf('--pc-bootstrap-opkg --host "$H" --port "$P"') < multiRes.macosLinuxCmd.indexOf('rssh "umask 077'),
      'macosLinuxCmd must run --pc-bootstrap-opkg before the first rssh upload',
    );
    assert.ok(multiRes.macosLinuxCmd.includes('--two-phase --stage1'), 'macosLinuxCmd must invoke --two-phase --stage1');
    assert.ok(multiRes.macosLinuxCmd.includes('--commit') && multiRes.macosLinuxCmd.includes('--abort'));
    assert.ok(multiRes.macosLinuxCmd.includes('__AEGIS_VPN_IP__='), 'macosLinuxCmd must capture __AEGIS_VPN_IP__ (#2)');
    assert.ok(multiRes.macosLinuxCmd.includes(": > '$R/b.aegis'"), 'macosLinuxCmd must scrub $R/b.aegis inside --stage1 remote command (#12)');

    assert.ok(
      multiRes.offlineMacCmd.includes('sh "$F" --pc-bootstrap-opkg --host "$H" --port "$P"'),
      'offlineMacCmd must invoke --pc-bootstrap-opkg --host "$H" --port "$P"',
    );
    assert.ok(
      multiRes.offlineMacCmd.indexOf('--pc-bootstrap-opkg --host "$H" --port "$P"') < multiRes.offlineMacCmd.indexOf('ssh -p "$P"'),
      'offlineMacCmd must run --pc-bootstrap-opkg before ssh upload',
    );

    assert.ok(multiRes.guidedBootstrapCmd.includes(pin.sha256), 'guidedBootstrapCmd must embed pinned SHA-256');
    assert.ok(!multiRes.guidedBootstrapCmd.includes('11111111-2222-4333-8444-555555555555'), 'guidedBootstrapCmd must have 0 secrets');
    assert.ok(!multiRes.guidedBootstrapCmd.includes('SecretTrojanPass99'), 'guidedBootstrapCmd must have 0 secrets');

    assert.ok(offlineScript.includes(pin.sha256), 'buildOfflineScript must embed exact setup script SHA-256');
    assert.ok(offlineScript.includes('coreutils-sha256sum'), 'buildOfflineScript must bootstrap coreutils-sha256sum on fresh Entware (#3)');
    assert.ok(
      offlineScript.includes('if [ "${1:-}" = "--pc-bootstrap-opkg" ]; then') && offlineScript.includes('sh "$W/s.sh" "$@"'),
      'buildOfflineScript must dispatch --pc-bootstrap-opkg cleanly',
    );

    // 6. windowsPsCmd exact SHA-256 & ps1Sha256, < 3500 chars excluding bundle, TCP probe + OPKG PS1 bootstrap, markers & live stdin framing check
    const directRes = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      inboundMode: 'hybrid',
      scope: 'device',
    });
    assert.ok(directRes.windowsPsCmd.includes(pin.sha256), 'windowsPsCmd must embed exact pinned SHA-256');
    assert.ok(directRes.windowsPsCmd.includes(pin.ps1Sha256), 'windowsPsCmd must embed exact pinned ps1Sha256');
    assert.ok(directRes.windowsPsCmd.includes(pin.commit), 'windowsPsCmd must embed exact pinned commit');
    const winWithoutBundle = directRes.windowsPsCmd.replace(directRes.bundle.text.replace(/\n$/, ''), '');
    assert.ok(
      winWithoutBundle.length < 3500,
      `windowsPsCmd excluding bundle must be < 3500 chars (got ${winWithoutBundle.length})`,
    );
    const ipv6WinRes = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      inboundMode: 'hybrid',
      scope: 'device',
      routerHost: 'fd00::1',
    });
    const ipv6WinWithoutBundle = ipv6WinRes.windowsPsCmd.replace(ipv6WinRes.bundle.text.replace(/\n$/, ''), '');
    assert.ok(
      ipv6WinWithoutBundle.length < 3500,
      `IPv6 windowsPsCmd excluding bundle must be < 3500 chars (got ${ipv6WinWithoutBundle.length})`,
    );
    const ps1SrcCheck = fs.readFileSync(ps1ScriptLocalPath, 'utf8');
    assert.ok(
      ps1SrcCheck.includes('[Net.Sockets.TcpClient]::new($ip.AddressFamily)'),
      'aegis-opkg-bootstrap.ps1 Test-TcpPort must construct TcpClient with $ip.AddressFamily for IPv6',
    );
    for (const marker of [
      '__AEGIS_END_SCRIPT__',
      '__AEGIS_END_BUNDLE__',
      '--wait-stdin-verdict',
      '__AEGIS_VPN_IP__',
      '__AEGIS_STAGE1_OK__',
      '__AEGIS_POLICY_MANUAL__',
      '[Text.UTF8Encoding]::new($false)',
      'catch [IO.IOException]',
      'coreutils-sha256sum',
      'https://yandex.ru/internet',
      'aegis-opkg-bootstrap.ps1',
      '(Get-FileHash $d).Hash -ne $k',
      '&$dl "$T\\b.ps1" $PS aegis-opkg-bootstrap.ps1',
      '-File "$T\\b.ps1" -HostName $H -Port $P -VerifyAuth -OutPassFile $pf -OutHostFile "$T\\h" -OutPortFile "$T\\pt"',
      "SSH_ASKPASS_REQUIRE",
      "trap '':>$D/b.aegis;rm -rf $D'' 0 1 2 15",
    ]) {
      assert.ok(directRes.windowsPsCmd.includes(marker), `windowsPsCmd missing required marker: ${marker}`);
    }
    const localPs1Res = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      inboundMode: 'hybrid',
      scope: 'device',
      localSetupUrl: 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh',
      localPs1Url: 'http://127.0.0.1:8791/scripts/aegis-opkg-bootstrap.ps1',
    });
    assert.ok(
      localPs1Res.windowsPsCmd.includes("$lb='http://127.0.0.1:8791/scripts/'"),
      'windowsPsCmd must embed shared local base $lb when localSetupUrl and localPs1Url share base',
    );
    const localIpv4Len = localPs1Res.windowsPsCmd.replace(localPs1Res.bundle.text.replace(/\n$/, ''), '').length;
    assert.ok(
      localIpv4Len < 3500,
      `IPv4 xray windowsPsCmd with BOTH localSetupUrl & localPs1Url must be < 3500 chars (got ${localIpv4Len})`,
    );
    const localIpv6Res = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      inboundMode: 'hybrid',
      scope: 'device',
      routerHost: 'fd00::1',
      localSetupUrl: 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh',
      localPs1Url: 'http://127.0.0.1:8791/scripts/aegis-opkg-bootstrap.ps1',
    });
    const localIpv6Len = localIpv6Res.windowsPsCmd.replace(localIpv6Res.bundle.text.replace(/\n$/, ''), '').length;
    assert.ok(
      localIpv6Len < 3500,
      `IPv6 xray windowsPsCmd with BOTH localSetupUrl & localPs1Url must be < 3500 chars (got ${localIpv6Len})`,
    );
    const localDistinctRes = AegisCfg.buildXkeenOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      inboundMode: 'hybrid',
      scope: 'device',
      routerHost: 'fd00::1',
      localSetupUrl: 'http://127.0.0.1:8791/a/setup.sh',
      localPs1Url: 'http://127.0.0.1:8792/b/opkg.ps1',
    });
    assert.ok(
      localDistinctRes.windowsPsCmd.includes("'http://127.0.0.1:8791/a/setup.sh'")
        && localDistinctRes.windowsPsCmd.includes("'http://127.0.0.1:8792/b/opkg.ps1'"),
      'windowsPsCmd must embed distinct localSetupUrl & localPs1Url as $dl 4th arg',
    );
    const localDistinctLen = localDistinctRes.windowsPsCmd.replace(localDistinctRes.bundle.text.replace(/\n$/, ''), '').length;
    assert.ok(
      localDistinctLen < 3500,
      `IPv6 xray windowsPsCmd with distinct local URLs must be < 3500 chars (got ${localDistinctLen})`,
    );

    // Live /bin/sh + /bin/dash verification of Windows remote $rc: missing sha256sum bootstrap via mock opkg + UTF-8 no-BOM/LF + COMMIT preserved (#3, #8)
    const setupBuf = fs.readFileSync(setupScriptLocalPath);
    const nl = setupBuf[setupBuf.length - 1] === 10 ? '' : '\n';
    const framedInput = Buffer.concat([
      setupBuf,
      Buffer.from(
        nl + '__AEGIS_END_SCRIPT__\n' + directRes.bundle.text.replace(/\n$/, '').replace(/\r\n/g, '\n') + '\n__AEGIS_END_BUNDLE__\nCOMMIT\n',
        'utf8',
      ),
    ]);
    // Extract exact $rc from windowsPsCmd
    const rcChunks = directRes.windowsPsCmd
      .split('\n')
      .filter((l) => /^\s*\$rc=|^  '/.test(l))
      .map((l) => l.replace(/^\s*\$rc=/, '').replace(/^  /, '').replace(/\+$/, '').trim())
      .map((s) => s.replace(/^'|'$/g, '').replace(/''/g, "'"));
    const extractedRc = rcChunks.join('').replace(/'\+\$S\+'/g, pin.sha256);
    assert.ok(extractedRc.includes('coreutils-sha256sum'), 'Extracted $rc must include coreutils-sha256sum bootstrap');

    const winTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-winrc-'));
    try {
      const fakeBin = path.join(winTmp, 'bin');
      fs.mkdirSync(fakeBin);
      const realShasum = cp.spawnSync('which', ['shasum'], { encoding: 'utf8' }).stdout.trim() || '/usr/bin/shasum';
      // Symlink only minimal POSIX tools (DELIBERATELY omitting sha256sum & shasum!)
      for (const tool of ['mkdir', 'rm', 'chmod', 'printf', 'cat', 'wc', 'tr']) {
        const p = cp.spawnSync('which', [tool], { encoding: 'utf8' }).stdout.trim();
        if (p && fs.existsSync(p)) fs.symlinkSync(p, path.join(fakeBin, tool));
      }
      // Mock opkg: consumes stdin if NOT redirected (to catch missing </dev/null!) and installs sha256sum
      const mockOpkg = path.join(fakeBin, 'opkg');
      fs.writeFileSync(
        mockOpkg,
        `#!/bin/sh
if [ "$1" = "install" ] && [ "$2" = "coreutils-sha256sum" ]; then
  printf '#!/bin/sh\\nexec "${realShasum}" -a 256 "$@"\\n' > "${fakeBin}/sha256sum"
  chmod 755 "${fakeBin}/sha256sum"
fi
# Read stdin if any were accidentally passed (must be /dev/null!)
IFS= read -r _stolen || true
[ -z "$_stolen" ] || { echo "BUG: opkg stole stdin: $_stolen" >&2; exit 99; }
exit 0
`,
        { mode: 0o755 },
      );
      // Replace final `sh $D/s.sh ...` with a probe printing the remaining stdin verdict & bundle size
      const patchedRc = extractedRc.replace(
        'sh $D/s.sh --lazy --wait-stdin-verdict --bundle $D/b.aegis',
        'IFS= read -r V || V=""; printf "OK|%s|%s\\n" "$(wc -c < "$D/b.aegis" | tr -d " ")" "$V"',
      );
      const shellBin = fs.existsSync('/bin/dash') ? '/bin/dash' : '/bin/sh';
      const rcRes = cp.spawnSync(shellBin, ['-c', patchedRc], {
        input: framedInput,
        encoding: 'utf8',
        env: { PATH: fakeBin },
      });
      assert.equal(rcRes.status, 0, `Windows $rc fresh-Entware sha256sum bootstrap failed: ${rcRes.stderr}`);
      const [statusTag, bBytes, gotVerdict] = rcRes.stdout.trim().split('|');
      assert.equal(statusTag, 'OK');
      assert.equal(Number(bBytes), Buffer.byteLength(directRes.bundle.text, 'utf8'));
      assert.equal(gotVerdict, 'COMMIT', 'opkg </dev/null must leave COMMIT intact on stdin');
      assert.ok(fs.existsSync(path.join(fakeBin, 'sha256sum')), 'mock opkg must have installed sha256sum');

      // Also test buildOfflineScript fresh-Entware sha256sum bootstrap (#3)
      const offBin = path.join(winTmp, 'offbin');
      fs.mkdirSync(offBin);
      for (const tool of ['mkdir', 'rm', 'chmod', 'awk', 'cat']) {
        const p = cp.spawnSync('which', [tool], { encoding: 'utf8' }).stdout.trim();
        if (p && fs.existsSync(p)) fs.symlinkSync(p, path.join(offBin, tool));
      }
      fs.writeFileSync(
        path.join(offBin, 'opkg'),
        `#!/bin/sh
if [ "$1" = "install" ] && [ "$2" = "coreutils-sha256sum" ]; then
  printf '#!/bin/sh\\nexec "${realShasum}" -a 256 "$@"\\n' > "${offBin}/sha256sum"
  chmod 755 "${offBin}/sha256sum"
fi
exit 0
`,
        { mode: 0o755 },
      );
      // Intercept final `sh "$W/s.sh" --lazy --bundle "$W/b.aegis"` in offlineScript
      const patchedOff = offlineScript.replace(
        'sh "$W/s.sh" --lazy --bundle "$W/b.aegis"',
        'printf "OFFLINE_OK:%s\\n" "$GOT_SHA"',
      );
      const offRes = cp.spawnSync(shellBin, ['-c', patchedOff], {
        encoding: 'utf8',
        env: { PATH: offBin },
      });
      assert.equal(offRes.status, 0, `buildOfflineScript fresh-Entware sha256sum bootstrap failed: ${offRes.stderr}`);
      assert.equal(offRes.stdout.trim(), `OFFLINE_OK:${pin.sha256}`);

      // Also verify buildOfflineScript --pc-bootstrap-opkg dispatch exits 0 on open SSH (Branch A)
      const bootScriptPath = path.join(winTmp, 'aegis-xkeen-oneshot.sh');
      fs.writeFileSync(bootScriptPath, offlineScript, { mode: 0o700 });
      const bootBin = path.join(winTmp, 'bootbin');
      fs.mkdirSync(bootBin);
      fs.writeFileSync(path.join(bootBin, 'ssh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      const bootRes = cp.spawnSync(
        '/bin/sh',
        [bootScriptPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        { encoding: 'utf8', env: { ...process.env, PATH: `${bootBin}:${process.env.PATH}` } },
      );
      assert.equal(bootRes.status, 0, `buildOfflineScript --pc-bootstrap-opkg Branch A failed: ${bootRes.stderr}`);
    } finally {
      fs.rmSync(winTmp, { recursive: true, force: true });
    }

    // 7. Live Mock-SSH E2E execution of macosLinuxCmd (#2, #9, #12, IPv6 fd00::1)
    function runMacMockSsh(opts) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-macssh-'));
      try {
        const binDir = path.join(tmp, 'bin');
        const remoteRoot = path.join(tmp, 'remote');
        const logFile = path.join(tmp, 'ssh.log');
        fs.mkdirSync(binDir);
        fs.mkdirSync(remoteRoot);
        const osOne = AegisCfg.buildXkeenOneshot({
          nodes: multiEx.nodes.slice(0, 1),
          lists: ['yandex', 'vk'],
          act: 'direct',
          dom: true,
          ip: true,
          dns: 'cf',
          scope: 'device',
          routerHost: opts.routerHost || '192.168.1.1',
          routerPort: 222,
        });
        assert.equal(osOne.ok, true);

        // Mock curl: serves setupScriptLocalPath on U1, controlled responses for icanhazip / cloudflare / yandex / ya.ru
        fs.writeFileSync(
          path.join(binDir, 'curl'),
          `#!/bin/sh
_out=""
_url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) _out="$2"; shift ;;
    -w|--max-time|--proto) shift ;;
    http://*|https://*) _url="$1" ;;
  esac
  shift
done
case "$_url" in
  *aegis-xkeen-setup.sh)
    cp "${setupScriptLocalPath}" "$_out"
    exit 0
    ;;
  https://icanhazip.com)
    printf '%s\\n' "${opts.ispV4}"
    exit 0
    ;;
  https://ipv4.icanhazip.com)
    printf '%s\\n' "${opts.cfV4 || ''}"
    exit ${opts.cfV4 ? 0 : 22}
    ;;
  https://cloudflare.com/cdn-cgi/trace)
    printf 'fl=mock\\nip=%s\\nwarp=off\\n' "${opts.cfIp}"
    exit 0
    ;;
  https://yandex.ru/internet)
    printf '%s\\n' '${opts.yandexBody}'
    exit 0
    ;;
  https://ya.ru)
    exit ${opts.yaRuRc ?? 0}
    ;;
esac
exit 22
`,
          { mode: 0o755 },
        );

        // Mock sleep -> instant
        fs.writeFileSync(path.join(binDir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

        // Mock ssh -> records target & executes remote commands mapped into remoteRoot
        fs.writeFileSync(
          path.join(binDir, 'ssh'),
          `#!/bin/sh
_target=""
_cmd=""
_ctrl_exit=0
while [ $# -gt 0 ]; do
  case "$1" in
    -V)
      if [ "${opts.dropbearSsh ? '1' : '0'}" = "1" ]; then
        echo "Dropbear SSH client v2024.86" >&2
      else
        echo "OpenSSH_9.8p1" >&2
      fi
      exit 0
      ;;
    -O) _ctrl_exit=1; shift ;;
    -o)
      if [ "${opts.dropbearSsh ? '1' : '0'}" = "1" ]; then
        case "$2" in
          ControlMaster*|ControlPersist*|ControlPath*|ServerAliveInterval*|ServerAliveCountMax*)
            echo "BUG: OpenSSH-only option passed to Dropbear ssh: $2" >&2
            exit 99
            ;;
        esac
      fi
      shift
      ;;
    -p) shift ;;
    root@*) _target="$1"; shift; _cmd="$*"; break ;;
  esac
  shift
done
[ "$_ctrl_exit" -eq 1 ] && exit 0
printf 'TARGET=%s CMD=%s\\n' "$_target" "$_cmd" >> "${logFile}"
# Map /tmp/.aegis-remote.* to remoteRoot
_mapped="$(printf '%s' "$_cmd" | sed "s#/tmp/\\.aegis-remote#${remoteRoot}/aegis-remote#g")"
case "$_mapped" in
  *"--two-phase --stage1"*)
    # Replace sh '<dir>/s.sh' ... with simulated stage1 output while STILL running the rest of the remote command (upload/scrub/rm -rf!)
    _dir="$(printf '%s' "$_mapped" | sed -n "s#.*'\\([^']*/aegis-remote[^']*\\)/s\\.sh'.*#\\1#p")"
    case "$_mapped" in
      *"cat > '"*"/b.aegis'"*) ;;
      *) [ -f "$_dir/b.aegis" ] || { echo "BUG: missing b.aegis before stage1" >&2; exit 98; } ;;
    esac
    _sim_cmd="$(printf '%s' "$_mapped" | sed "s#sh '[^']*/s\\.sh' --lazy --two-phase --stage1 --bundle '[^']*'#( [ -s '$_dir/b.aegis' ] || { echo 'BUG: empty b.aegis at stage1' >&2; exit 98; }; printf '__AEGIS_VPN_IP__=%s\\\\n__AEGIS_STAGE1_OK__\\\\n' '${opts.probeVpnIp}'; exit ${opts.stage1Rc ?? 0})#")"
    sh -c "$_sim_cmd"
    _rc=$?
    if [ -e "$_dir/b.aegis" ]; then
      echo "BUG: b.aegis NOT scrubbed immediately inside --stage1 remote command" >&2
      exit 97
    fi
    if [ "${opts.dropbearSsh ? '1' : '0'}" = "1" ] && [ "$_rc" -ne 0 ] && [ -d "$_dir" ]; then
      echo "BUG: remote dir $_dir NOT removed on Dropbear non-zero stage1 rc=$_rc" >&2
      exit 96
    fi
    if [ "${opts.dropAfterStage1 ? '1' : '0'}" = "1" ]; then
      # Verify b.aegis is ALREADY gone before returning simulated SSH disconnect
      [ ! -e "$_dir/b.aegis" ] && printf 'SCRUBBED_BEFORE_DROP\\n' >> "${logFile}"
      exit 255
    fi
    exit $_rc
    ;;
  *"--commit"*)
    printf 'ACTION=COMMIT\\n' >> "${logFile}"
    case "$_mapped" in
      *"rm -rf '"*)
        _dir="$(printf '%s' "$_mapped" | sed -n "s#.*rm -rf '\\([^']*/aegis-remote[^']*\\)'.*#\\1#p")"
        [ -n "$_dir" ] && rm -rf "$_dir"
        ;;
    esac
    exit 0
    ;;
  *"--abort"*)
    printf 'ACTION=ABORT\\n' >> "${logFile}"
    case "$_mapped" in
      *"rm -rf '"*)
        _dir="$(printf '%s' "$_mapped" | sed -n "s#.*rm -rf '\\([^']*/aegis-remote[^']*\\)'.*#\\1#p")"
        [ -n "$_dir" ] && rm -rf "$_dir"
        ;;
    esac
    exit 0
    ;;
  *)
    sh -c "$_mapped"
    ;;
esac
`,
          { mode: 0o755 },
        );

        const res = cp.spawnSync('/bin/sh', ['-c', osOne.macosLinuxCmd], {
          encoding: 'utf8',
          env: { ...process.env, PATH: `${binDir}:${process.env.PATH}`, TMPDIR: tmp },
        });
        const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
        const remoteDirsLeft = fs.readdirSync(remoteRoot).filter((d) => d.startsWith('aegis-remote'));
        return { status: res.status, stdout: res.stdout, stderr: res.stderr, log, remoteDirsLeft };
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }

    // 7a: Happy path (HOME_IP != CF_IP == PROBE_VPN_IP, yandex SSR returns HOME_IP -> --commit)
    const mHappy = runMacMockSsh({
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mHappy.status, 0, `Mock-SSH happy path failed: ${mHappy.stderr}`);
    assert.ok(mHappy.log.includes('ACTION=COMMIT'), 'Happy path must run --commit');

    // 7b: Re-run while XKeen already active (ISP_V4 == PROBE_VPN_IP == CF_IP, yandex returns HOME_IP -> --commit, NOT --abort!) (#2)
    const mRerun = runMacMockSsh({
      ispV4: '198.51.100.42',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mRerun.status, 0, `Mock-SSH re-run with active XKeen must commit: ${mRerun.stderr}`);
    assert.ok(mRerun.log.includes('ACTION=COMMIT'), 'Re-run with ISP_V4 == PROBE_VPN_IP must commit (#2)');

    // 7c: yandex.ru/internet leaking through VPN (SSR ipv4 == CF_IP -> --abort) (#9)
    const mLeak = runMacMockSsh({
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"198.51.100.42"}}</html>',
    });
    assert.equal(mLeak.status, 1, 'yandex.ru/internet returning CF_IP must fail (#9)');
    assert.ok(mLeak.log.includes('ACTION=ABORT'), 'yandex.ru/internet returning CF_IP must run --abort (#9)');

    // 7d: yandex.ru/internet HTML without SSR field falls back to ya.ru reachability -> --commit (#9)
    const mNoSsr = runMacMockSsh({
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html><body>changed markup without ssr json</body></html>',
      yaRuRc: 0,
    });
    assert.equal(mNoSsr.status, 0, `yandex without SSR JSON should fall back to ya.ru: ${mNoSsr.stderr}`);
    assert.ok(mNoSsr.log.includes('ACTION=COMMIT'), 'yandex HTML fallback to reachable ya.ru must commit (#9)');

    // 7e: SSH drop after --stage1 -> $R/b.aegis ALREADY scrubbed inside --stage1 remote command (#12)
    const mDrop = runMacMockSsh({
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
      dropAfterStage1: true,
    });
    assert.notEqual(mDrop.status, 0);
    assert.ok(mDrop.log.includes('SCRUBBED_BEFORE_DROP'), '$R/b.aegis must be scrubbed inside --stage1 command before SSH drop (#12)');

    // 7f: IPv6 routerHost 'fd00::1' connects to bare root@fd00::1 and commits cleanly
    const mIpv6 = runMacMockSsh({
      routerHost: 'fd00::1',
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mIpv6.status, 0, `IPv6 routerHost fd00::1 failed: ${mIpv6.stderr}`);
    assert.ok(mIpv6.log.includes('TARGET=root@fd00::1'), 'IPv6 routerHost must invoke ssh root@fd00::1');
    assert.ok(mIpv6.log.includes('ACTION=COMMIT'));

    // 7g: Dual-stack VPS (cloudflare trace returns IPv6 -> fetches IPv4 via ipv4.icanhazip.com, checks RU_IP against IPv4 & prints both)
    const mDual = runMacMockSsh({
      ispV4: '91.100.10.5',
      probeVpnIp: '2001:db8::2,198.51.100.42',
      cfIp: '2001:db8::2',
      cfV4: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mDual.status, 0, `Dual-stack VPS check failed: ${mDual.stderr}`);
    assert.ok(mDual.log.includes('ACTION=COMMIT'), 'Dual-stack VPS must run --commit');
    assert.ok(
      mDual.stdout.includes('198.51.100.42, IPv6: 2001:db8::2'),
      `Expected both IPv4 and IPv6 in summary output, got: ${mDual.stdout}`,
    );

    const mDualLeak = runMacMockSsh({
      ispV4: '91.100.10.5',
      probeVpnIp: '2001:db8::2,198.51.100.42',
      cfIp: '2001:db8::2',
      cfV4: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"198.51.100.42"}}</html>',
    });
    assert.equal(mDualLeak.status, 1, 'Dual-stack VPS with yandex.ru leaking over VPN IPv4 must fail');
    assert.ok(mDualLeak.log.includes('ACTION=ABORT'), 'Dual-stack VPS with yandex.ru leaking over VPN IPv4 must abort');

    // 7i: Pasting macosLinuxCmd directly inside router SSH (AEGIS_FORCE_ON_ROUTER=1) runs s.sh --lazy --bundle directly with 0 ssh calls and 0 client-side IP probes
    {
      const tmpRouter = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-onrouter-'));
      try {
        const binDir = path.join(tmpRouter, 'bin');
        const logFile = path.join(tmpRouter, 'router.log');
        fs.mkdirSync(binDir);
        const osRouter = AegisCfg.buildXkeenOneshot({
          nodes: multiEx.nodes.slice(0, 1),
          lists: ['yandex', 'vk'],
          act: 'direct',
          dom: true,
          ip: true,
          dns: 'cf',
          scope: 'all',
          routerHost: '192.168.1.1',
          routerPort: 222,
        });
        assert.equal(osRouter.ok, true);

        fs.writeFileSync(
          path.join(binDir, 'curl'),
          `#!/bin/sh
_out=""
_url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) _out="$2"; shift ;;
    -w|--max-time|--proto) shift ;;
    http://*|https://*) _url="$1" ;;
  esac
  shift
done
case "$_url" in
  *aegis-xkeen-setup.sh)
    cp "${setupScriptLocalPath}" "$_out"
    exit 0
    ;;
  *)
    echo "BUG: unexpected client probe URL on router: $_url" >&2
    exit 98
    ;;
esac
`,
          { mode: 0o755 },
        );
        fs.writeFileSync(
          path.join(binDir, 'ssh'),
          '#!/bin/sh\necho "BUG: ssh must NOT be invoked when ON_ROUTER=1" >&2\nexit 99\n',
          { mode: 0o755 },
        );
        fs.writeFileSync(
          path.join(binDir, 'sh'),
          `#!/bin/sh
case "$1" in
  */s.sh)
    [ -x "$1" ] || { echo "BUG: s.sh not executable" >&2; exit 96; }
    [ -s "$4" ] || { echo "BUG: bundle file missing or empty: $4" >&2; exit 95; }
    printf 'DIRECT_FLAGS=%s %s\\n' "$2" "$3" >> "${logFile}"
    exit \${MOCK_ON_ROUTER_RC:-0}
    ;;
esac
exec /bin/sh "$@"
`,
          { mode: 0o755 },
        );

        const rRes = cp.spawnSync('/bin/sh', ['-c', osRouter.macosLinuxCmd], {
          encoding: 'utf8',
          env: {
            ...process.env,
            AEGIS_FORCE_ON_ROUTER: '1',
            PATH: `${binDir}:${process.env.PATH}`,
            TMPDIR: tmpRouter,
          },
        });
        assert.equal(rRes.status, 0, `ON_ROUTER direct switch failed: ${rRes.stderr}`);
        const rLog = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
        assert.ok(rLog.includes('DIRECT_FLAGS=--lazy --bundle'), `Expected direct --lazy --bundle dispatch, got: ${rLog}`);
        assert.ok(rRes.stdout.includes('SSH роутера'), `Expected router-shell notice on stdout, got: ${rRes.stdout}`);
        const leftovers = fs.readdirSync(tmpRouter).filter((n) => n.startsWith('aegis-xk.') || n.startsWith('ax.'));
        assert.deepEqual(leftovers, [], `ON_ROUTER must clean up temp dir $T, found: ${leftovers.join(',')}`);

        // Non-zero exit code from s.sh must propagate cleanly and still scrub $T
        const rFail = cp.spawnSync('/bin/sh', ['-c', osRouter.macosLinuxCmd], {
          encoding: 'utf8',
          env: {
            ...process.env,
            AEGIS_FORCE_ON_ROUTER: '1',
            MOCK_ON_ROUTER_RC: '17',
            PATH: `${binDir}:${process.env.PATH}`,
            TMPDIR: tmpRouter,
          },
        });
        assert.equal(rFail.status, 17, `ON_ROUTER must propagate s.sh exit code 17, got ${rFail.status}`);
        const leftoversFail = fs.readdirSync(tmpRouter).filter((n) => n.startsWith('aegis-xk.') || n.startsWith('ax.'));
        assert.deepEqual(leftoversFail, [], `ON_ROUTER must clean up $T on non-zero exit, found: ${leftoversFail.join(',')}`);

        // When opkg is present on router without curl & sha256sum, opkg update runs ONCE and installs all missing packages in 1 call
        const opkgLog = path.join(tmpRouter, 'opkg.log');
        const opkgBin = path.join(tmpRouter, 'opkgbin');
        fs.mkdirSync(opkgBin);
        for (const util of ['mktemp', 'chmod', 'cat', 'rm', 'awk', 'cp', 'ln']) {
          const found = cp.spawnSync('/bin/sh', ['-c', `command -v ${util}`], { encoding: 'utf8' }).stdout.trim();
          if (found) fs.symlinkSync(found, path.join(opkgBin, util));
        }
        const hostShasum = cp.spawnSync('/bin/sh', ['-c', 'command -v sha256sum || command -v shasum'], { encoding: 'utf8' }).stdout.trim();
        fs.copyFileSync(path.join(binDir, 'sh'), path.join(opkgBin, 'sh'));
        fs.chmodSync(path.join(opkgBin, 'sh'), 0o755);
        fs.writeFileSync(
          path.join(opkgBin, 'opkg'),
          `#!/bin/sh
echo "opkg $*" >> "${opkgLog}"
if [ "$1" = "install" ]; then
  cp "${path.join(binDir, 'curl')}" "${opkgBin}/curl"
  chmod 755 "${opkgBin}/curl"
  ln -sf "${hostShasum}" "${opkgBin}/shasum"
fi
exit 0
`,
          { mode: 0o755 },
        );
        const rOpkg = cp.spawnSync('/bin/sh', ['-c', osRouter.macosLinuxCmd], {
          encoding: 'utf8',
          env: {
            AEGIS_FORCE_ON_ROUTER: '1',
            PATH: opkgBin,
            TMPDIR: tmpRouter,
          },
        });
        assert.equal(rOpkg.status, 0, `ON_ROUTER opkg single-update bootstrap failed: ${rOpkg.stderr}`);
        const opkgLines = fs.readFileSync(opkgLog, 'utf8').trim().split('\n');
        assert.equal(opkgLines.filter((l) => l === 'opkg update').length, 1, `Expected exactly 1 opkg update, got: ${opkgLines.join('; ')}`);
        assert.ok(
          opkgLines.some((l) => l === 'opkg install curl ca-bundle coreutils-sha256sum'),
          `Expected single combined opkg install, got: ${opkgLines.join('; ')}`,
        );
      } finally {
        fs.rmSync(tmpRouter, { recursive: true, force: true });
      }
    }

    // 7j: Dropbear ssh client on PC (ssh -V -> Dropbear) omits ControlMaster/ControlPersist/ControlPath flags and cleans remote $R on commit, abort, RC=20, and RC=1
    const mDropbear = runMacMockSsh({
      dropbearSsh: true,
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mDropbear.status, 0, `Dropbear ssh client commit failed: ${mDropbear.stderr}`);
    assert.ok(mDropbear.log.includes('ACTION=COMMIT'), 'Dropbear ssh client must complete --commit cleanly');
    assert.deepEqual(mDropbear.remoteDirsLeft, [], 'Dropbear ssh --commit must leave 0 remote temp dirs');

    const mDropbearAbort = runMacMockSsh({
      dropbearSsh: true,
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"198.51.100.42"}}</html>',
    });
    assert.equal(mDropbearAbort.status, 1, 'Dropbear ssh abort path must exit 1');
    assert.ok(mDropbearAbort.log.includes('ACTION=ABORT'), 'Dropbear ssh leak must run --abort');
    assert.deepEqual(mDropbearAbort.remoteDirsLeft, [], 'Dropbear ssh --abort must leave 0 remote temp dirs');

    const mDropbearRc20 = runMacMockSsh({
      dropbearSsh: true,
      stage1Rc: 20,
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mDropbearRc20.status, 0, `Dropbear ssh RC=20 must exit 0: ${mDropbearRc20.stderr}`);
    assert.deepEqual(mDropbearRc20.remoteDirsLeft, [], 'Dropbear ssh RC=20 must leave 0 remote temp dirs');

    const mDropbearRc1 = runMacMockSsh({
      dropbearSsh: true,
      stage1Rc: 1,
      ispV4: '91.100.10.5',
      probeVpnIp: '198.51.100.42',
      cfIp: '198.51.100.42',
      yandexBody: '<html>{"ipv4":{"value":"91.100.10.5"}}</html>',
    });
    assert.equal(mDropbearRc1.status, 1, `Dropbear ssh RC=1 must exit 1: ${mDropbearRc1.stderr}`);
    assert.deepEqual(mDropbearRc1.remoteDirsLeft, [], 'Dropbear ssh RC=1 must leave 0 remote temp dirs');

    // 7h: Stale SSH known_hosts handling ([Y/n] default-Yes, Branch A/B1/B2, port-22/IPv6/022/70000, HOME unset & /, symdir escape, Unicode HOME, hashed known_hosts, B2 persistence order, ndmc token, trailing LF, UTF-8 BOM & PS 5.1 Continue guards)
    assert.ok(
      directRes.windowsPsCmd.includes('-oStrictHostKeyChecking=accept-new'),
      'windowsPsCmd must pass -oStrictHostKeyChecking=accept-new to ssh.exe',
    );
    assert.ok(
      multiRes.macosLinuxCmd.includes('ServerAliveInterval=15'),
      'macosLinuxCmd rssh must set ServerAliveInterval for long fresh installs',
    );
    assert.equal(
      (multiRes.offlineMacCmd.match(/-o ServerAliveInterval=15 -o ServerAliveCountMax=6/g) || []).length,
      2,
      'offlineMacCmd must pass ServerAliveInterval=15 and ServerAliveCountMax=6 on both ssh calls',
    );

    // Trailing 0x0a & LF-only (no BOM) on scripts/aegis-xkeen-setup.sh; UTF-8 BOM & LF-only on scripts/aegis-opkg-bootstrap.ps1
    const setupRawBuf = fs.readFileSync(setupScriptLocalPath);
    assert.equal(setupRawBuf[setupRawBuf.length - 1], 0x0a, 'aegis-xkeen-setup.sh must end with trailing 0x0a newline');
    assert.equal(setupRawBuf.includes(Buffer.from('\r\n')), false, 'aegis-xkeen-setup.sh must be pure LF');
    assert.notEqual(
      setupRawBuf.subarray(0, 3).toString('hex'),
      'efbbbf',
      'aegis-xkeen-setup.sh must NOT start with UTF-8 BOM',
    );
    const ps1RawBuf = fs.readFileSync(ps1ScriptLocalPath);
    assert.equal(ps1RawBuf.subarray(0, 3).toString('hex'), 'efbbbf', 'aegis-opkg-bootstrap.ps1 must start with UTF-8 BOM ef bb bf');
    assert.equal(ps1RawBuf.includes(Buffer.from('\r\n')), false, 'aegis-opkg-bootstrap.ps1 must be pure LF');

    const ps1Text = fs.readFileSync(ps1ScriptLocalPath, 'utf8');
    assert.ok(ps1Text.includes('function Clear-StaleKnownHost'), 'aegis-opkg-bootstrap.ps1 must define Clear-StaleKnownHost');
    assert.ok(ps1Text.includes('function Resolve-ChangedKnownHost'), 'aegis-opkg-bootstrap.ps1 must define Resolve-ChangedKnownHost');
    assert.ok(
      ps1Text.indexOf('# Step A — SSH TCP Port Probe') < ps1Text.indexOf('# Step B — NDM Web-API'),
      'aegis-opkg-bootstrap.ps1 Step A must execute before Step B NDM login',
    );
    assert.ok(
      ps1Text.indexOf('opkg initrc /opt/etc/init.d/rc.unslung') < ps1Text.lastIndexOf('Clear-StaleKnownHost -TargetHost $HostName -TargetPort $Port'),
      'aegis-opkg-bootstrap.ps1 Sub-branch B2 must persist opkg initrc + save BEFORE host-key clear/resolve',
    );

    // PS 5.1 $ErrorActionPreference = 'Continue' guard verification across aegis-opkg-bootstrap.ps1, windowsPsCmd (xray & mihomo), and offlineWinCmd
    const assertPs51ContinueGuards = (src, label, nativeRe) => {
      const lines = src.split('\n');
      let eap = 'Continue';
      let depth = 0;
      const restoreAtDepth = new Map();
      let guardedCalls = 0;
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        // Handle single-line compact guard: $ErrorActionPreference='Continue';try{...}finally{$ErrorActionPreference='Stop'}
        if (/\$ErrorActionPreference\s*=\s*'Continue'[^;\n]*;\s*try\s*\{[^}]*\}\s*finally\s*\{\s*\$ErrorActionPreference\s*=\s*(?:'Stop'|\$prevEap)\s*\}/.test(line)) {
          if (nativeRe.test(line)) guardedCalls++;
          continue;
        }
        const mSet = line.match(/\$ErrorActionPreference\s*=\s*'(\w+)'/);
        if (mSet) eap = mSet[1];
        if (/\$ErrorActionPreference\s*=\s*\$prevEap/.test(line)) {
          eap = restoreAtDepth.get(depth) ?? 'Stop';
        }
        if (nativeRe.test(line) && !/ProcessStartInfo/.test(line)) {
          assert.equal(
            eap,
            'Continue',
            `${label} line ${idx + 1} invokes native SSH/keygen while $ErrorActionPreference='${eap}' (PS 5.1 NativeCommandError risk): ${line.trim()}`,
          );
          guardedCalls++;
        }
        const opens = (line.match(/\{/g) || []).length;
        const closes = (line.match(/\}/g) || []).length;
        if (opens > 0 && /\$prevEap\s*=\s*\$ErrorActionPreference/.test(lines[idx - 1] || line)) {
          restoreAtDepth.set(depth + 1, 'Stop');
        }
        depth += opens - closes;
      }
      assert.ok(guardedCalls > 0, `${label} must contain at least one PS 5.1 guarded native ssh/ssh-keygen call`);
      return guardedCalls;
    };
    assert.ok(
      assertPs51ContinueGuards(ps1Text, 'aegis-opkg-bootstrap.ps1', /&\s*\$(?:SshSource|kgCmd\.Source)\b/) >= 8,
      'aegis-opkg-bootstrap.ps1 must guard all native ssh/ssh-keygen invocations with Continue',
    );
    const mhPinCheckRes = AegisCfg.buildXkeenMihomoOneshot({
      nodes: multiEx.nodes.slice(0, 1),
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
    });
    // Stage 0 (#260): windowsPsCmd delegates native ssh.exe probing to aegis-opkg-bootstrap.ps1 -VerifyAuth
    // and only spawns ssh.exe via ProcessStartInfo (zero unguarded native ssh.exe calls!).
    for (const [lbl, wcmd] of [['windowsPsCmd(xray)', directRes.windowsPsCmd], ['windowsPsCmd(mihomo)', mhPinCheckRes.windowsPsCmd]]) {
      const nonPsiSsh = wcmd.split('\n').filter((ln) => /\bssh(?:-keygen)?\.exe\b/.test(ln) && !/ProcessStartInfo/.test(ln));
      assert.equal(nonPsiSsh.length, 0, `${lbl} must have zero direct native ssh.exe calls outside ProcessStartInfo: ${nonPsiSsh.join('; ')}`);
      assert.ok(wcmd.includes('-VerifyAuth -OutPassFile $pf -OutHostFile "$T\\h" -OutPortFile "$T\\pt"'), `${lbl} must invoke b.ps1 with Stage-0 -VerifyAuth & out files`);
    }
    assert.ok(
      assertPs51ContinueGuards(directRes.offlineWinCmd, 'offlineWinCmd(xray)', /&\s*ssh(?:-keygen)?\.exe\b/) >= 3,
      'offlineWinCmd must guard all 3 native ssh.exe/ssh-keygen.exe invocations with Continue',
    );
    assert.ok(
      directRes.offlineWinCmd.includes('SHA256:\\S+') && directRes.offlineWinCmd.includes('[Y/n]') && directRes.offlineWinCmd.includes('[$H]:22'),
      'offlineWinCmd must print SHA256 fingerprint, use [Y/n] default-Yes, and dual-remove port 22',
    );

    const khTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-kh-'));
    try {
      const fakeKeyA = 'AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl';
      const khFile = path.join(khTmp, 'known_hosts');
      const seedKnownHosts = (extraLines = '') => {
        fs.writeFileSync(
          khFile,
          `[127.0.0.1]:222 ssh-ed25519 ${fakeKeyA}\n127.0.0.1 ssh-ed25519 ${fakeKeyA}\n${extraLines}`,
          { mode: 0o600 },
        );
      };
      // Safe ssh-keygen wrapper: forwards -f calls to real /usr/bin/ssh-keygen, redirects no-(-f) calls to a temp pw_dir known_hosts so real ~/.ssh/known_hosts is NEVER touched
      const makeSafeKeygenShim = (dir, pwKhFile, logFile) => {
        fs.writeFileSync(
          path.join(dir, 'ssh-keygen'),
          `#!/bin/sh
_has_f=0
for _a in "$@"; do
  [ "$_a" = "-f" ] && _has_f=1
done
if [ "$_has_f" -eq 1 ]; then
  [ -n "${logFile}" ] && printf 'WITH_F %s\\n' "$*" >> "${logFile}"
  exec /usr/bin/ssh-keygen "$@"
fi
[ -n "${logFile}" ] && printf 'NO_F %s\\n' "$*" >> "${logFile}"
exec /usr/bin/ssh-keygen -f "${pwKhFile}" "$@"
`,
          { mode: 0o755 },
        );
      };

      const khBin = path.join(khTmp, 'bin');
      fs.mkdirSync(khBin);
      const khSshLog = path.join(khTmp, 'ssh.log');
      // Mock ssh: logs args; returns REMOTE HOST IDENTIFICATION HAS CHANGED while target token is still in khFile; returns 0 once removed
      fs.writeFileSync(
        path.join(khBin, 'ssh'),
        `#!/bin/sh
printf 'SSH_ARGS=%s\\n' "$*" >> "${khSshLog}"
_port="22"
_target=""
_prev=""
for _a in "$@"; do
  if [ "$_prev" = "-p" ]; then _port="$_a"; _prev=""; continue; fi
  case "$_a" in
    -p) _prev="-p" ;;
    root@*) _target="\${_a#root@}" ;;
  esac
done
_hit=0
if [ -f "${khFile}" ]; then
  if [ "$_port" = "22" ]; then
    (grep -Fq "\${_target} " "${khFile}" || grep -Fq "[\${_target}]:22 " "${khFile}") && _hit=1
  else
    grep -Fq "[\${_target}]:\${_port} " "${khFile}" && _hit=1
  fi
fi
if [ "$_hit" -eq 1 ]; then
  cat >&2 <<EOF
@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @
@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
The fingerprint for the ED25519 key sent by the remote host is
SHA256:MockNewDropbearFingerprint1234567890abcd.
Offending ED25519 key in ${khFile}:1
Host key for [\${_target}]:\${_port} has changed and you have requested strict checking.
Host key verification failed.
EOF
  exit 255
fi
exit 0
`,
        { mode: 0o755 },
      );

      // (1) Branch A [Y/n] decline ("n\n"), EOF (""), and AEGIS_AUTO_COMPONENTS=1 must all reject and leave known_hosts untouched
      for (const [label, inp, extraEnv] of [
        ['decline "n\\n"', 'n\n', {}],
        ['EOF ""', '', {}],
        ['AEGIS_AUTO_COMPONENTS=1 + "n\\n"', 'n\n', { AEGIS_AUTO_COMPONENTS: '1' }],
        ['AEGIS_ACCEPT_CHANGED_HOSTKEY=0 + "y\\n"', 'y\n', { AEGIS_ACCEPT_CHANGED_HOSTKEY: '0' }],
      ]) {
        seedKnownHosts();
        const r = cp.spawnSync(
          '/bin/sh',
          [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
          {
            encoding: 'utf8',
            input: inp,
            env: { ...process.env, PATH: `${khBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: khFile, ...extraEnv },
          },
        );
        assert.notEqual(r.status, 0, `Branch A changed hostkey must fail for ${label}`);
        assert.ok(r.stderr.includes('SSH-ключ роутера [127.0.0.1]:222 изменился'), `Must warn in Russian (${label})`);
        assert.ok(r.stderr.includes('SHA256:MockNewDropbearFingerprint1234567890abcd'), `Must display fingerprint (${label})`);
        assert.ok(fs.readFileSync(khFile, 'utf8').includes('[127.0.0.1]:222 '), `Reject (${label}) must leave known_hosts untouched`);
      }

      // (2) Branch A [Y/n] default-Yes ("\n"), whitespace Enter ("  \r\n"), "y\n", "да\n", and AEGIS_ACCEPT_CHANGED_HOSTKEY=1 approve
      for (const [label, inp, extraEnv] of [
        ['Enter default-Yes "\\n"', '\n', {}],
        ['Spaces+CRLF "  \\r\\n"', '  \r\n', {}],
        ['explicit "y\\n"', 'y\n', {}],
        ['Russian "да\\n"', 'да\n', {}],
        ['AEGIS_ACCEPT_CHANGED_HOSTKEY=1 + EOF', '', { AEGIS_ACCEPT_CHANGED_HOSTKEY: '1' }],
      ]) {
        seedKnownHosts();
        const r = cp.spawnSync(
          '/bin/sh',
          [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
          {
            encoding: 'utf8',
            input: inp,
            env: { ...process.env, PATH: `${khBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: khFile, ...extraEnv },
          },
        );
        assert.equal(r.status, 0, `Branch A changed hostkey accept (${label}) failed: ${r.stderr}`);
        const after = fs.readFileSync(khFile, 'utf8');
        assert.ok(!after.includes('[127.0.0.1]:222 '), `${label} must remove [127.0.0.1]:222`);
        assert.ok(after.includes('127.0.0.1 ssh-ed25519'), `${label} must preserve port-22 entry 127.0.0.1`);
      }

      // (2b) Port-22 dual removal (127.0.0.1 + [127.0.0.1]:22) & PC_PORT=022 normalization (preserves :222) + PC_PORT=70000 rejection
      for (const rawPort of ['22', '022']) {
        fs.writeFileSync(khSshLog, '');
        seedKnownHosts(`[127.0.0.1]:22 ssh-ed25519 ${fakeKeyA}\n`);
        const p22 = cp.spawnSync(
          '/bin/sh',
          [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', rawPort],
          {
            encoding: 'utf8',
            input: '\n',
            env: { ...process.env, PATH: `${khBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: khFile },
          },
        );
        assert.equal(p22.status, 0, `Port ${rawPort} dual removal failed: ${p22.stderr}`);
        const after22 = fs.readFileSync(khFile, 'utf8');
        assert.ok(!after22.includes('127.0.0.1 ssh-ed25519'), `Port ${rawPort} must remove bare 127.0.0.1`);
        assert.ok(!after22.includes('[127.0.0.1]:22 '), `Port ${rawPort} must remove [127.0.0.1]:22`);
        assert.ok(after22.includes('[127.0.0.1]:222 '), `Port ${rawPort} must preserve [127.0.0.1]:222 canary`);
        assert.ok(fs.readFileSync(khSshLog, 'utf8').includes('-p 22 '), `Port ${rawPort} must normalize to -p 22`);
      }
      for (const badPort of ['70000', '0', 'abc']) {
        const bp = cp.spawnSync(
          '/bin/sh',
          [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', badPort],
          { encoding: 'utf8', env: { ...process.env, PATH: `${khBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: khFile } },
        );
        assert.notEqual(bp.status, 0, `Invalid PC_PORT=${badPort} must be rejected`);
      }
      const badHost = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '-oProxyCommand=evil', '--port', '222'],
        { encoding: 'utf8', env: { ...process.env, PATH: `${khBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: khFile } },
      );
      assert.notEqual(badHost.status, 0, 'Leading-dash PC_HOST flag injection must be rejected');

      // (2c) IPv6 [fd00::1]:222 & bracketed --host '[fd00::1]' strips brackets, clears [fd00::1]:222, preserves port-22 fd00::1
      fs.writeFileSync(khSshLog, '');
      fs.writeFileSync(
        khFile,
        `[fd00::1]:222 ssh-ed25519 ${fakeKeyA}\nfd00::1 ssh-ed25519 ${fakeKeyA}\n`,
        { mode: 0o600 },
      );
      const v6Res = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '[fd00::1]', '--port', '222'],
        {
          encoding: 'utf8',
          input: '\n',
          env: { ...process.env, PATH: `${khBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: khFile },
        },
      );
      assert.equal(v6Res.status, 0, `IPv6 bracketed host failed: ${v6Res.stderr}`);
      const afterV6 = fs.readFileSync(khFile, 'utf8');
      assert.ok(!afterV6.includes('[fd00::1]:222 '), 'IPv6 reset must remove [fd00::1]:222');
      assert.ok(afterV6.includes('fd00::1 ssh-ed25519'), 'IPv6 reset must preserve port-22 fd00::1 canary');
      assert.ok(fs.readFileSync(khSshLog, 'utf8').includes('root@fd00::1'), 'Bracketed IPv6 host must normalize to root@fd00::1');

      // (2d) Hashed known_hosts (ssh-keygen -H) clears [127.0.0.1]:222 while preserving hashed port-22 127.0.0.1
      const hashedKh = path.join(khTmp, 'hashed_known_hosts');
      fs.writeFileSync(
        hashedKh,
        `[127.0.0.1]:222 ssh-ed25519 ${fakeKeyA}\n127.0.0.1 ssh-ed25519 ${fakeKeyA}\n`,
        { mode: 0o600 },
      );
      assert.equal(cp.spawnSync('/usr/bin/ssh-keygen', ['-H', '-f', hashedKh], { encoding: 'utf8' }).status, 0);
      fs.rmSync(`${hashedKh}.old`, { force: true });
      assert.ok(fs.readFileSync(hashedKh, 'utf8').includes('|1|') && !fs.readFileSync(hashedKh, 'utf8').includes('127.0.0.1'));
      const hashBin = path.join(khTmp, 'hashbin');
      fs.mkdirSync(hashBin);
      fs.writeFileSync(
        path.join(hashBin, 'ssh'),
        `#!/bin/sh
if /usr/bin/ssh-keygen -f "${hashedKh}" -F "[127.0.0.1]:222" >/dev/null 2>&1; then
  printf 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\\nOffending ED25519 key in ${hashedKh}:1\\n' >&2
  exit 255
fi
exit 0
`,
        { mode: 0o755 },
      );
      const hashRes = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        {
          encoding: 'utf8',
          input: '\n',
          env: { ...process.env, PATH: `${hashBin}:${process.env.PATH}`, AEGIS_KNOWN_HOSTS_FILE: hashedKh },
        },
      );
      assert.equal(hashRes.status, 0, `Hashed known_hosts reset failed: ${hashRes.stderr}`);
      assert.notEqual(cp.spawnSync('/usr/bin/ssh-keygen', ['-f', hashedKh, '-F', '[127.0.0.1]:222']).status, 0, 'Hashed [127.0.0.1]:222 must be removed');
      assert.equal(cp.spawnSync('/usr/bin/ssh-keygen', ['-f', hashedKh, '-F', '127.0.0.1']).status, 0, 'Hashed port-22 127.0.0.1 must be preserved');

      // (2e) HOME unset, HOME=/, parent-dir symlink escape rejection ($HOME/symdir/kh -> outside untouched), & Unicode HOME (/tmp/.../дом)
      const secBin = path.join(khTmp, 'secbin');
      fs.mkdirSync(secBin);
      const mockPwHome = path.join(khTmp, 'pw_home');
      const mockPwKh = path.join(mockPwHome, '.ssh', 'known_hosts');
      const kgLog = path.join(khTmp, 'kg.log');
      makeSafeKeygenShim(secBin, mockPwKh, kgLog);
      // Mock getent returning mockPwHome for current UID so HOME-unset resolves safely without touching real user home
      fs.writeFileSync(
        path.join(secBin, 'getent'),
        `#!/bin/sh
printf 'testu:x:%s:20:Test:%s:/bin/sh\\n' "$(id -u)" "${mockPwHome}"
`,
        { mode: 0o755 },
      );

      // HOME unset: pc_ensure_ssh_dir creates $mockPwHome/.ssh (0700) and pc_clear_known_host clears both default pw_dir (no -f) and $mockPwHome/.ssh/known_hosts
      fs.mkdirSync(path.dirname(mockPwKh), { recursive: true, mode: 0o700 });
      fs.writeFileSync(mockPwKh, `[127.0.0.1]:222 ssh-ed25519 ${fakeKeyA}\n127.0.0.1 ssh-ed25519 ${fakeKeyA}\n`, { mode: 0o600 });
      const unsetHomeEnv = { ...process.env, PATH: `${secBin}:${process.env.PATH}` };
      delete unsetHomeEnv.HOME;
      delete unsetHomeEnv.AEGIS_KNOWN_HOSTS_FILE;
      const unsetBin = path.join(khTmp, 'unsetbin');
      fs.mkdirSync(unsetBin);
      fs.writeFileSync(
        path.join(unsetBin, 'ssh'),
        `#!/bin/sh
if [ -f "${mockPwKh}" ] && grep -Fq "[127.0.0.1]:222 " "${mockPwKh}"; then
  printf 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\\nOffending ED25519 key in ${mockPwKh}:1\\n' >&2
  exit 255
fi
exit 0
`,
        { mode: 0o755 },
      );
      const unsetRes = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        { encoding: 'utf8', input: '\n', env: { ...unsetHomeEnv, PATH: `${unsetBin}:${secBin}:${process.env.PATH}` } },
      );
      assert.equal(unsetRes.status, 0, `HOME-unset reset failed: ${unsetRes.stderr}`);
      assert.ok(!fs.readFileSync(mockPwKh, 'utf8').includes('[127.0.0.1]:222 '), 'HOME-unset must clear pw_dir known_hosts');
      assert.ok(fs.readFileSync(kgLog, 'utf8').includes('NO_F -R [127.0.0.1]:222'), 'Unset AEGIS_KNOWN_HOSTS_FILE must invoke ssh-keygen -R without -f');

      // HOME=/: outside file must NEVER be cleared via root-prefix bypass, and /.ssh must never be used
      const outsideDir = path.join(khTmp, 'outside_dir');
      fs.mkdirSync(outsideDir);
      const outsideKh = path.join(outsideDir, 'kh');
      fs.writeFileSync(outsideKh, `[127.0.0.1]:222 ssh-ed25519 ${fakeKeyA}\n`, { mode: 0o600 });
      const rootBin = path.join(khTmp, 'rootbin');
      fs.mkdirSync(rootBin);
      fs.writeFileSync(
        path.join(rootBin, 'ssh'),
        `#!/bin/sh
printf 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\\nOffending ED25519 key in ${outsideKh}:1\\n' >&2
exit 255
`,
        { mode: 0o755 },
      );
      const rootHomeEnv = { ...process.env, HOME: '/', PATH: `${rootBin}:${secBin}:${process.env.PATH}` };
      delete rootHomeEnv.AEGIS_KNOWN_HOSTS_FILE;
      const rootHomeRes = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        { encoding: 'utf8', input: '\n', env: rootHomeEnv },
      );
      assert.notEqual(rootHomeRes.status, 0, 'HOME=/ must refuse to clear outside offending file and fail re-probe');
      assert.ok(fs.readFileSync(outsideKh, 'utf8').includes('[127.0.0.1]:222 '), 'HOME=/ must leave outside file completely untouched');

      // Parent-dir symlink escape ($HOME/symdir/kh -> outside_dir/kh): outside file MUST stay untouched
      const symHome = path.join(khTmp, 'sym_home');
      fs.mkdirSync(path.join(symHome, '.ssh'), { recursive: true, mode: 0o700 });
      fs.symlinkSync(outsideDir, path.join(symHome, 'symdir'));
      const symEscapePath = path.join(symHome, 'symdir', 'kh');
      const symBin = path.join(khTmp, 'symbin');
      fs.mkdirSync(symBin);
      fs.writeFileSync(
        path.join(symBin, 'ssh'),
        `#!/bin/sh
printf 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\\nOffending ED25519 key in ${symEscapePath}:1\\n' >&2
exit 255
`,
        { mode: 0o755 },
      );
      const symEnv = { ...process.env, HOME: symHome, PATH: `${symBin}:${secBin}:${process.env.PATH}` };
      delete symEnv.AEGIS_KNOWN_HOSTS_FILE;
      const symRes = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        { encoding: 'utf8', input: '\n', env: symEnv },
      );
      assert.notEqual(symRes.status, 0, 'Parent-dir symlink escape must NOT clear outside file');
      assert.ok(fs.readFileSync(outsideKh, 'utf8').includes('[127.0.0.1]:222 '), '$HOME/symdir/kh escape must leave outside file untouched');

      // Unicode $HOME (/tmp/.../дом): extra offending file inside Unicode HOME MUST be cleared while preserving port-22 canary
      const uniHome = path.join(khTmp, 'дом');
      fs.mkdirSync(path.join(uniHome, '.ssh'), { recursive: true, mode: 0o700 });
      const uniKh2 = path.join(uniHome, '.ssh', 'known_hosts2');
      fs.writeFileSync(uniKh2, `[127.0.0.1]:222 ssh-ed25519 ${fakeKeyA}\n127.0.0.1 ssh-ed25519 ${fakeKeyA}\n`, { mode: 0o600 });
      const uniBin = path.join(khTmp, 'unibin');
      fs.mkdirSync(uniBin);
      fs.writeFileSync(
        path.join(uniBin, 'ssh'),
        `#!/bin/sh
if [ -f "${uniKh2}" ] && grep -Fq "[127.0.0.1]:222 " "${uniKh2}"; then
  printf 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\\nOffending ED25519 key in ${uniKh2}:1\\n' >&2
  exit 255
fi
exit 0
`,
        { mode: 0o755 },
      );
      const uniEnv = { ...process.env, HOME: uniHome, PATH: `${uniBin}:${secBin}:${process.env.PATH}` };
      delete uniEnv.AEGIS_KNOWN_HOSTS_FILE;
      const uniRes = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        { encoding: 'utf8', input: '\n', env: uniEnv },
      );
      assert.equal(uniRes.status, 0, `Unicode HOME extra offending file failed: ${uniRes.stderr}`);
      const uniAfter = fs.readFileSync(uniKh2, 'utf8');
      assert.ok(!uniAfter.includes('[127.0.0.1]:222 '), 'Unicode HOME extra offending file must have [127.0.0.1]:222 removed');
      assert.ok(uniAfter.includes('127.0.0.1 ssh-ed25519'), 'Unicode HOME extra offending file must preserve port-22 canary');

      // (3) Sub-branch B1 (Fast Re-Attach) changed host key + Sub-branch B2 fresh OPKG deploy (auto-clear & persistence BEFORE host-key decline)
      const b2Bin = path.join(khTmp, 'b2bin');
      fs.mkdirSync(b2Bin);
      const b2State = path.join(khTmp, 'b2.state');
      const b2RciLog = path.join(khTmp, 'b2.rci.log');
      const b2ModeFile = path.join(khTmp, 'b2.mode');
      const b2ForceChanged = path.join(khTmp, 'b2.force_changed');
      fs.writeFileSync(
        path.join(b2Bin, 'ssh'),
        `#!/bin/sh
if [ ! -f "${b2State}" ]; then
  echo "ssh: connect to host 127.0.0.1 port 222: Connection refused" >&2
  exit 255
fi
if [ -f "${b2ForceChanged}" ] || { [ -f "${khFile}" ] && grep -Fq "[127.0.0.1]:222 " "${khFile}"; }; then
  printf 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\\nSHA256:MockB1B2Fingerprint0987654321.\\nOffending ED25519 key in ${khFile}:1\\n' >&2
  exit 255
fi
exit 0
`,
        { mode: 0o755 },
      );
      fs.writeFileSync(
        path.join(b2Bin, 'curl'),
        `#!/bin/sh
_out=""
_hdr=""
_w=""
_data=""
_url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) _out="$2"; shift 2 ;;
    -D) _hdr="$2"; shift 2 ;;
    -w) _w="$2"; shift 2 ;;
    --data-binary|-d) _data="$2"; shift 2 ;;
    -b|-c|-H|--connect-timeout|--max-time|--proto|-K|-T) shift 2 ;;
    -*) shift ;;
    *) _url="$1"; shift ;;
  esac
done
case "$_url" in
  */auth)
    if [ -n "$_data" ]; then
      [ -n "$_out" ] && printf '{}' > "$_out"
      [ -n "$_w" ] && printf '200'
    else
      [ -n "$_hdr" ] && printf 'HTTP/1.1 401 Unauthorized\\r\\nX-NDM-Realm: Keenetic\\r\\nX-NDM-Challenge: 0123456789abcdef\\r\\n\\r\\n' > "$_hdr"
      [ -n "$_out" ] && : > "$_out"
      [ -n "$_w" ] && printf '401'
    fi
    exit 0
    ;;
  */rci/show/version)
    [ -n "$_out" ] && printf '{"arch":"aarch64","model":"MockRouter","release":"5.02.C.2.0-1","ndw":{"components":"base,opkg,opkg-kmod-netfilter"}}' > "$_out"
    [ -n "$_w" ] && printf '200'
    exit 0
    ;;
  */rci/ls)
    [ -n "$_out" ] && printf '{"entry":{"EXT4-TEST:":{"type":"V","fstype":"ext4","mounted":"yes","free":"500000000","label":"EXT4-TEST"}}}' > "$_out"
    [ -n "$_w" ] && printf '200'
    exit 0
    ;;
  */rci/opkg)
    [ -n "$_out" ] && printf '{}' > "$_out"
    [ -n "$_w" ] && printf '200'
    exit 0
    ;;
  */rci/show/log)
    [ -n "$_out" ] && printf '{}' > "$_out"
    [ -n "$_w" ] && printf '404'
    exit 0
    ;;
  */rci/)
    _body=""
    case "$_data" in @*) _body="$(cat "\${_data#@}" 2>/dev/null || true)" ;; *) _body="$_data" ;; esac
    printf '%s\\n' "$_body" >> "${b2RciLog}"
    _mode="$(cat "${b2ModeFile}" 2>/dev/null || echo b2)"
    case "$_body" in
      *"opkg disk EXT4-TEST:/"*)
        : > "${b2State}"
        [ -n "$_out" ] && printf '[{"parse":{"status":[{"status":"message"}]}}]' > "$_out"
        ;;
      *"ls EXT4-TEST:/etc/init.d"*)
        if [ "$_mode" = "b1" ] || [ -f "${b2State}" ]; then
          [ -n "$_out" ] && printf '[{"parse":{"entry":{"rc.unslung":{"type":"F"},"S51dropbear":{"type":"F"}}}}]' > "$_out"
        else
          [ -n "$_out" ] && printf '[{"parse":{"entry":{}}}]' > "$_out"
        fi
        ;;
      *"show log"*)
        [ -n "$_out" ] && printf '[{"parse":{"log":{}}}]' > "$_out"
        ;;
      *)
        [ -n "$_out" ] && printf '[{"parse":{"status":[{"status":"message"}]}}]' > "$_out"
        ;;
    esac
    [ -n "$_w" ] && printf '200'
    exit 0
    ;;
esac
[ -n "$_w" ] && printf '200'
exit 0
`,
        { mode: 0o755 },
      );

      // (3a) Sub-branch B1 changed host key: decline fails & preserves stale key; Enter default-Yes resolves & exits 0
      fs.writeFileSync(b2ModeFile, 'b1');
      fs.rmSync(b2State, { force: true });
      fs.rmSync(b2ForceChanged, { force: true });
      seedKnownHosts();
      const b1Decline = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        {
          encoding: 'utf8',
          input: 'n\n',
          env: {
            ...process.env,
            PATH: `${b2Bin}:${process.env.PATH}`,
            AEGIS_KNOWN_HOSTS_FILE: khFile,
            AEGIS_NDM_BASE_URL: 'http://127.0.0.1',
            AEGIS_NDM_LOGIN: 'admin',
            AEGIS_NDM_PASS: 'mockpass',
            AEGIS_REATTACH_STEP: '1',
            AEGIS_REATTACH_WAIT: '5',
          },
        },
      );
      assert.notEqual(b1Decline.status, 0, 'Sub-branch B1 changed hostkey decline must fail');
      assert.ok(fs.readFileSync(khFile, 'utf8').includes('[127.0.0.1]:222 '), 'Sub-branch B1 decline must keep stale key');

      fs.rmSync(b2State, { force: true });
      seedKnownHosts();
      const b1Accept = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        {
          encoding: 'utf8',
          input: '\n',
          env: {
            ...process.env,
            PATH: `${b2Bin}:${process.env.PATH}`,
            AEGIS_KNOWN_HOSTS_FILE: khFile,
            AEGIS_NDM_BASE_URL: 'http://127.0.0.1',
            AEGIS_NDM_LOGIN: 'admin',
            AEGIS_NDM_PASS: 'mockpass',
            AEGIS_REATTACH_STEP: '1',
            AEGIS_REATTACH_WAIT: '5',
          },
        },
      );
      assert.equal(b1Accept.status, 0, `Sub-branch B1 changed hostkey Enter accept failed: ${b1Accept.stderr}`);
      assert.ok(!fs.readFileSync(khFile, 'utf8').includes('[127.0.0.1]:222 '), 'Sub-branch B1 accept must clear [127.0.0.1]:222');
      assert.ok(fs.readFileSync(khFile, 'utf8').includes('127.0.0.1 ssh-ed25519'), 'Sub-branch B1 accept must preserve port-22 canary');

      // (3b) Sub-branch B2 fresh OPKG deploy auto-clears [127.0.0.1]:222 WITHOUT prompting while preserving 127.0.0.1
      fs.writeFileSync(b2ModeFile, 'b2');
      fs.rmSync(b2State, { force: true });
      fs.rmSync(b2ForceChanged, { force: true });
      fs.writeFileSync(b2RciLog, '');
      seedKnownHosts();
      const b2Res = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        {
          encoding: 'utf8',
          input: '',
          env: {
            ...process.env,
            PATH: `${b2Bin}:${process.env.PATH}`,
            AEGIS_KNOWN_HOSTS_FILE: khFile,
            AEGIS_NDM_BASE_URL: 'http://127.0.0.1',
            AEGIS_NDM_LOGIN: 'admin',
            AEGIS_NDM_PASS: 'mockpass',
            AEGIS_SKIP_FTP: '1',
            AEGIS_INSTALL_POLL_STEP: '1',
            AEGIS_INSTALL_TIMEOUT: '15',
          },
        },
      );
      assert.equal(b2Res.status, 0, `Sub-branch B2 auto-clear known_hosts failed: ${b2Res.stderr}`);
      const khAfterB2 = fs.readFileSync(khFile, 'utf8');
      assert.ok(!khAfterB2.includes('[127.0.0.1]:222 '), 'Sub-branch B2 must auto-remove [127.0.0.1]:222 without prompting');
      assert.ok(khAfterB2.includes('127.0.0.1 ssh-ed25519'), 'Sub-branch B2 must preserve port-22 entry 127.0.0.1');

      // (3c) Sub-branch B2 MUST persist opkg initrc + system configuration save BEFORE pc_resolve_changed_known_host declines
      fs.rmSync(b2State, { force: true });
      fs.writeFileSync(b2ForceChanged, '1');
      fs.writeFileSync(b2RciLog, '');
      seedKnownHosts();
      const b2PersistBeforeDecline = cp.spawnSync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', '222'],
        {
          encoding: 'utf8',
          input: 'n\n',
          env: {
            ...process.env,
            PATH: `${b2Bin}:${process.env.PATH}`,
            AEGIS_KNOWN_HOSTS_FILE: khFile,
            AEGIS_NDM_BASE_URL: 'http://127.0.0.1',
            AEGIS_NDM_LOGIN: 'admin',
            AEGIS_NDM_PASS: 'mockpass',
            AEGIS_SKIP_FTP: '1',
            AEGIS_INSTALL_POLL_STEP: '1',
            AEGIS_INSTALL_TIMEOUT: '15',
          },
        },
      );
      assert.notEqual(b2PersistBeforeDecline.status, 0, 'B2 with secondary changed key declined must exit non-zero');
      const rciBodies = fs.readFileSync(b2RciLog, 'utf8');
      assert.ok(
        rciBodies.includes('opkg initrc /opt/etc/init.d/rc.unslung') && rciBodies.includes('system configuration save'),
        `B2 MUST persist opkg initrc + system configuration save BEFORE host-key decline; saw RCI: ${rciBodies}`,
      );

      // (4) extract_rci_token_from_ndmc single-line, multi-line, and empty value: followed by non-token metadata/error
      const tokFn = fs.readFileSync(setupScriptLocalPath, 'utf8').match(/extract_rci_token_from_ndmc\(\) \{[\s\S]*?\n\}/)[0];
      const tokCheck = cp.spawnSync(
        '/bin/sh',
        [
          '-c',
          `${tokFn}
printf '%s|%s|%s|%s\\n' \
  "$(extract_rci_token_from_ndmc '  value: AbCdEfGh1234567890_tok')" \
  "$(extract_rci_token_from_ndmc '  value:\n    ZyXwVuTs9876543210_tok\n')" \
  "$(extract_rci_token_from_ndmc '  value:\n  expires: 2027-01-01\n')" \
  "$(extract_rci_token_from_ndmc '  value:\n  error_unexpected_status\n')"`,
        ],
        { encoding: 'utf8' },
      );
      assert.equal(tokCheck.status, 0, tokCheck.stderr);
      assert.equal(tokCheck.stdout.trim(), 'AbCdEfGh1234567890_tok|ZyXwVuTs9876543210_tok||');
    } finally {
      fs.rmSync(khTmp, { recursive: true, force: true });
    }
  });

  test('e) Full DOM test of app.js XKeen Lazy Mode: default lazy, consent gate, OS tabs, host/port sanitization, offline .sh, mode/key persistence, S05crond & 0 secret leaks', async () => {
    const SECRET_UUID = 'a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab';
    const SECRET_PBK = 'LazyDomSecretRealityPbk999888';
    const VLESS_KEY = `vless://${SECRET_UUID}@lazy-vps.example.net:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=${SECRET_PBK}&sid=cafe1234&fp=chrome&sni=gateway.icloud.com#LazyNode`;
    const pin = AegisCfg.getXkeenSetupPin();

    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'xkeen');

      // 1. Default XKeen mode is 'lazy'
      const lazyBtn = env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]');
      assert.ok(lazyBtn, 'XKeen must render "lazy" mode button');
      assert.equal(lazyBtn.getAttribute('aria-pressed'), 'true', 'XKeen default mode must be "lazy"');
      assert.ok(env.$('out').querySelector('.ae-cfg__lazy-pill')?.textContent.includes('Hybrid'));
      assert.equal(env.$('cfg-xk-host').value, '192.168.1.1');
      assert.equal(env.$('cfg-xk-port').value, '222');
      assert.equal(env.$('cfg-xk-consent').checked, false);

      // 2. Paste VLESS key -> consent checkbox gates copy button
      const keysEl = env.$('cfg-keys');
      keysEl.value = VLESS_KEY;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      const copyBtn = env.$('cfg-xk-copy');
      assert.ok(copyBtn, '#cfg-xk-copy must render after pasting valid key');
      assert.equal(copyBtn.getAttribute('aria-disabled'), 'true', '#cfg-xk-copy must be aria-disabled before consent');

      const clipBefore = env.clipboardWriteTextCalls.length;
      copyBtn.click();
      await flush();
      assert.equal(env.clipboardWriteTextCalls.length, clipBefore, 'Clicking #cfg-xk-copy without consent must NOT copy');
      assert.equal(env.$('cfg-xk-consent').getAttribute('aria-invalid'), 'true');

      // Check consent -> copy enabled -> synchronously writes macOS/Linux command with pinned SHA-256
      env.$('cfg-xk-consent').checked = true;
      env.$('cfg-xk-consent').dispatchEvent(new MockEvent('change', { bubbles: true }));
      await flush();
      assert.equal(env.$('cfg-xk-copy').getAttribute('aria-disabled'), null, 'Checking consent must enable #cfg-xk-copy');

      env.$('cfg-xk-copy').click();
      await flush();
      assert.equal(env.clipboardWriteTextCalls.length, clipBefore + 1);
      const macCopied = env.clipboardWriteTextCalls.at(-1);
      assert.ok(macCopied.includes('--two-phase --stage1'), 'macOS/Linux tab must copy ControlMaster two-phase command');
      assert.ok(macCopied.includes(pin.sha256) && macCopied.includes(pin.commit));

      // Clear clipboard button writes single space
      env.$('cfg-xk-clear-clip').click();
      await flush();
      assert.equal(env.clipboardWriteTextCalls.at(-1), ' ');

      // 3. OS tabs switch commands (mac -> win -> ssh -> mac) & ssh hides host/port row
      const clickOs = async (os) => {
        const b = env.$('out').querySelector(`[data-xk-os="${os}"]`);
        assert.ok(b, `Missing OS tab [data-xk-os="${os}"]`);
        b.click();
        await flush();
      };

      await clickOs('win');
      assert.equal(env.$('out').querySelector('.ae-cfg__lazy-conn').hidden, false);
      env.$('cfg-xk-copy').click();
      await flush();
      const winCopied = env.clipboardWriteTextCalls.at(-1);
      assert.ok(winCopied.includes('--wait-stdin-verdict') && winCopied.includes('__AEGIS_END_SCRIPT__'));
      assert.ok(winCopied.includes(pin.sha256));

      await clickOs('ssh');
      assert.equal(env.$('out').querySelector('.ae-cfg__lazy-conn').hidden, true, 'ssh OS tab must hide host/port inputs');
      env.$('cfg-xk-copy').click();
      await flush();
      const sshCopied = env.clipboardWriteTextCalls.at(-1);
      assert.ok(sshCopied.includes('HISTFILE=/dev/null') && sshCopied.includes('--lazy --bundle'));

      await clickOs('mac');
      assert.equal(env.$('out').querySelector('.ae-cfg__lazy-conn').hidden, false);

      // 4. Router host/port inputs update command live & reject injection payloads
      env.$('cfg-xk-host').value = '192.168.50.1';
      env.$('cfg-xk-host').dispatchEvent(new MockEvent('input', { bubbles: true }));
      env.$('cfg-xk-port').value = '2222';
      env.$('cfg-xk-port').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      env.$('cfg-xk-copy').click();
      await flush();
      const customHostCmd = env.clipboardWriteTextCalls.at(-1);
      assert.ok(customHostCmd.includes("H='192.168.50.1'") && customHostCmd.includes("P='2222'"));

      // Inject malicious host -> marks aria-invalid="true" & suppresses #cfg-xk-copy
      env.$('cfg-xk-host').value = '192.168.1.1; rm -rf /';
      env.$('cfg-xk-host').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      assert.equal(env.$('cfg-xk-host').getAttribute('aria-invalid'), 'true');
      assert.equal(env.$('cfg-xk-copy'), null, 'Injection host must suppress #cfg-xk-copy');

      // Restore valid host, inject malicious port -> marks aria-invalid="true" & suppresses #cfg-xk-copy
      env.$('cfg-xk-host').value = '192.168.50.1';
      env.$('cfg-xk-host').dispatchEvent(new MockEvent('input', { bubbles: true }));
      env.$('cfg-xk-port').value = '99999';
      env.$('cfg-xk-port').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      assert.equal(env.$('cfg-xk-port').getAttribute('aria-invalid'), 'true');
      assert.equal(env.$('cfg-xk-copy'), null, 'Out-of-range port must suppress #cfg-xk-copy');

      // Restore valid port & test offline .sh download via same-origin ./scripts/aegis-xkeen-setup.sh
      env.$('cfg-xk-port').value = '2222';
      env.$('cfg-xk-port').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const prevDl = env.downloadClicks.length;
      env.$('cfg-xk-offline-dl').click();
      await flush(6);
      assert.equal(env.downloadClicks.length, prevDl + 1, 'Offline download button must trigger script download');
      const offDl = await getLastDownloadedText(env);
      assert.equal(offDl.filename, 'aegis-xkeen-oneshot.sh');
      assert.ok(offDl.text.includes(pin.sha256), 'Downloaded offline script must embed exact pinned SHA-256');
      assertPosixSyntaxOk(offDl.text, 'DOM downloaded aegis-xkeen-oneshot.sh');

      // 4b. Verify #out .ae-more under #fe explains 02_dns.json / proxy_dns="off" / IPIfNonMatch / DoH/DoT / xkeen -dns on (#10)
      const xkMoreText = env.$('out').querySelector('details.ae-more')?.textContent || '';
      assert.ok(xkMoreText.includes('IPIfNonMatch'), '#out .ae-more must clarify IPIfNonMatch (#10)');
      assert.ok(xkMoreText.includes('DoH/DoT'), '#out .ae-more must recommend Keenetic Web UI DoH/DoT (#10)');
      assert.ok(xkMoreText.includes('xkeen -dns on'), '#out .ae-more must warn against xkeen -dns on (#10)');

      // 5. Switch to 'full' & 'rules' -> preserves keys, renders Guided 2-button SSH wizard, and uses S05crond in manual cron
      selectXkeenCfgMode(env, 'full');
      await flush();
      assert.equal(env.$('cfg-keys').value, VLESS_KEY, 'Switching lazy -> full must preserve keys');
      const fullText = env.$('out').textContent;
      assert.ok(
        fullText.includes('[ -x /opt/etc/init.d/S05crond ] && /opt/etc/init.d/S05crond start || /opt/etc/init.d/S10cron start'),
        'Manual XKeen cron command must use S05crond with S10cron fallback',
      );
      assert.ok(
        fullText.includes('Пошаговый мастер по SSH'),
        'Full + ext mode with valid key must render collapsed Guided 2-button SSH wizard',
      );

      selectXkeenCfgMode(env, 'rules');
      await flush();
      selectXkeenCfgMode(env, 'lazy');
      await flush();
      assert.equal(env.$('cfg-keys').value, VLESS_KEY, 'Switching full -> rules -> lazy must preserve keys');

      // 6. Zero secret leaks to location.hash, localStorage, sessionStorage, #share-url, or fetch URLs
      env.$('qr-btn').click();
      await flush();
      env.$('share-btn').click();
      await flush();
      assert.equal(env.window.location.hash, '#fe', 'Lazy Mode state must NEVER mutate URL hash');
      assertNoSecretLeak(
        env,
        [SECRET_UUID, SECRET_PBK, 'lazy-vps.example.net', 'vless://', '192.168.50.1', '2222'],
        'XKeen Lazy Mode DOM',
      );
    } finally {
      env.cleanup();
    }

    // Also verify DOM #cfg-xk-offline-dl hard-rejects tampered ./scripts/aegis-xkeen-setup.sh response (#5)
    const tamperEnv = createSandbox({
      hash: '#fe',
      fetchHandler: (rel, _url, _init, makeRes) => {
        if (rel === 'scripts/aegis-xkeen-setup.sh') {
          return makeRes(200, '#!/bin/sh\necho TAMPERED_CAPTIVE_PORTAL\n');
        }
        return undefined;
      },
    });
    try {
      await flush();
      const kEl = tamperEnv.$('cfg-keys');
      kEl.value = VLESS_KEY;
      kEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const dlBefore = tamperEnv.downloadClicks.length;
      tamperEnv.$('cfg-xk-offline-dl').click();
      await flush(6);
      assert.equal(tamperEnv.downloadClicks.length, dlBefore, 'Tampered setup script fetch must NOT trigger download (#5)');
      assert.ok(
        tamperEnv.$('out').textContent.includes('SHA-256'),
        'Tampered setup script fetch must render SHA-256 mismatch alert (#5)',
      );
    } finally {
      tamperEnv.cleanup();
    }

    // Also verify detectLazyOs() UA detection for Windows & mobile SSH
    for (const [ua, wantOs] of [
      ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'win'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', 'ssh'],
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7)', 'mac'],
    ]) {
      const uaEnv = createSandbox({ hash: '#fe', userAgent: ua });
      try {
        await flush();
        const activeOsBtn = uaEnv.$('out').querySelector(`[data-xk-os="${wantOs}"]`);
        assert.ok(activeOsBtn, `Expected [data-xk-os="${wantOs}"] for UA=${ua}`);
        assert.equal(activeOsBtn.getAttribute('aria-pressed'), 'true', `UA "${ua}" must auto-select OS tab "${wantOs}"`);
      } finally {
        uaEnv.cleanup();
      }
    }
  });

  test('f) Wave-2 UX/UI audit (#168) regression checks: OS-aware steps, zero #out duplication, SSH alert, consent gate, #flow DNS Xray, .ae-more copy, and CSS rules', async () => {
    const VLESS_KEY = 'vless://a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab@ux-check.example.net:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=UxAuditPublicKey1234567890&sid=cafe1234&fp=chrome&sni=gateway.icloud.com#UXNode';
    const cssText = readText('aegis.css');
    const cssNoComments = cssText.replace(/\/\*[\s\S]*?\*\//g, '');

    // 1. CSS gates for #2, #3, #4, #5, #6, #7, #9
    assert.match(
      cssNoComments,
      /\[data-device="phone"\]\s+\.ae-cfg__in\s*\{[^}]*min-height\s*:\s*96px\b/i,
      'aegis.css must set [data-device="phone"] .ae-cfg__in min-height: 96px (#2)',
    );
    assert.match(
      cssNoComments,
      /\.ae-full\s*>\s*summary::after\s*\{[^}]*chevron-down\.svg/i,
      'aegis.css must define .ae-full > summary::after chevron icon (#3)',
    );
    assert.match(
      cssNoComments,
      /\.ae-full\[open\]\s*>\s*summary::after\s*\{[^}]*rotate\(\s*180deg\s*\)/i,
      'aegis.css must rotate .ae-full[open] > summary::after 180deg (#3)',
    );
    assert.match(
      cssNoComments,
      /\.ae-cfg\s+\.ae-full\s*\{[^}]*border\s*:\s*1px\s+solid\s+var\(--border\)/i,
      'aegis.css must give .ae-cfg .ae-full a bordered surface card (#3)',
    );
    assert.match(
      cssNoComments,
      /\.ae-cfg__txtin\[aria-invalid="true"\]:focus[^{]*\{[^}]*border-color\s*:\s*var\(--danger-text\)[^}]*box-shadow\s*:\s*var\(--field-error\)/i,
      'aegis.css must style focused invalid .ae-cfg__txtin with --danger-text and --field-error (#5)',
    );
    assert.match(
      cssNoComments,
      /\.gx-check\s*>\s*input\[aria-invalid="true"\]:focus-visible\s*\{[^}]*var\(--danger\)[^}]*var\(--focus-ring\)/i,
      'aegis.css must preserve focus-ring on focused invalid .gx-check input (#6)',
    );
    assert.match(
      cssNoComments,
      /\.ae-cfg__lazy-opts\s*>\s*\.gx-check:has\(\s*>\s*input\[aria-invalid="true"\]\s*\)\s*\{[^}]*border-color\s*:\s*var\(--danger-text\)/i,
      'aegis.css must highlight invalid consent card border (#6)',
    );
    assert.match(
      cssNoComments,
      /\.ae-cfg__dl-grid\s*>\s*\.ga-btn[^{]*\{[^}]*white-space\s*:\s*nowrap/i,
      'aegis.css must keep .ae-cfg__dl-grid > .ga-btn single-line (#7)',
    );
    assert.match(
      cssNoComments,
      /\.ae-cfg__lazy-det\s+\.ae-cfg__lazy-acts\s*>\s*\.ga-btn\s*\{[^}]*flex\s*:\s*1\s+1\s+180px/i,
      'aegis.css must make Guided 2-button actions symmetric on desktop (#9)',
    );
    assert.match(
      cssNoComments,
      /@media\s*\(\s*max-width\s*:\s*419\.98px\s*\)\s*\{[^}]*#jump\[hidden\]\s*~\s*\.ae-dog-mini\s*\{[^}]*display\s*:\s*none/i,
      'aegis.css must hide #jump[hidden] ~ .ae-dog-mini below 420px so it never overlaps #res (#9)',
    );

    // 2. DOM checks on #fe (XKeen Lazy Mode)
    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();

      // Empty key state: zero ol.ae-steps duplication, crisp 3-step prompt strip, shortened placeholder, crisp consent copy
      assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'Lazy Mode empty state must NOT render duplicate ol.ae-steps (#1)');
      assert.ok(!env.$('out').textContent.includes('скопированную автоустановку'), 'Empty Lazy Mode must not reference copied command (#1)');
      assert.equal(
        env.$('cfg-keys').placeholder,
        'Вставьте VPN-ключ (vless://, trojan://, ss://…) — можно несколько',
        'Lazy #cfg-keys placeholder must match crisp mobile-friendly text (#2)',
      );
      const consentLabel = env.$('cfg-xk-consent').parentElement.textContent;
      assert.ok(!consentLabel.includes('RCI-токен'), 'Consent label must omit RCI-токен jargon (#2)');
      assert.ok(consentLabel.includes('автооткатом'), 'Consent label must mention auto-rollback (#2)');
      assert.ok(
        env.$('out').querySelector('.ae-cfg__lazy-empty')?.textContent.includes('1. Вставьте ключ выше'),
        'Empty Lazy Mode must render 3-step .ae-cfg__lazy-empty prompt strip (#2)',
      );
      assert.equal(env.$('cfg-xk-copy'), null, 'Empty Lazy Mode must keep #cfg-xk-copy unmounted (#2)');
      assert.equal(
        env.$('subopt-xk-scope-h').textContent,
        'Определит ваше устройство по SSH и добавит его в политику xkeen.',
        'Scope hint must be OS-neutral (#1)',
      );

      // #flow DNS Xray: prefix on xkeen (#8)
      const flowDns = env.$('flow').querySelectorAll('.ae-nd__dns').map((el) => el.textContent);
      assert.ok(flowDns.some((t) => t.startsWith('DNS Xray: Яндекс 77.88.8.8')), `Expected "DNS Xray: Яндекс 77.88.8.8" in #flow, got: ${JSON.stringify(flowDns)}`);
      assert.ok(flowDns.some((t) => t.startsWith('DNS Xray: Cloudflare 1.1.1.1')), `Expected "DNS Xray: Cloudflare 1.1.1.1" in #flow, got: ${JSON.stringify(flowDns)}`);

      // .ae-more on xkeen: single IPIfNonMatch (no redundant ipNote) and matching bold protocol heading (#8)
      const moreText = env.$('out').querySelector('details.ae-more')?.textContent || '';
      assert.equal((moreText.match(/IPIfNonMatch/g) || []).length, 1, 'XKeen .ae-more must mention IPIfNonMatch exactly once (#8)');
      assert.ok(moreText.includes('Протоколы ядра.'), 'XKeen .ae-more protoNote must use "Протоколы ядра." heading (#8)');
      assert.ok(!moreText.includes('WireGuard и AmneziaWG.'), 'XKeen .ae-more protoNote must not prepend unrelated WireGuard heading (#8)');

      // Paste valid key -> still zero ol.ae-steps in #out, OS-aware .ae-cfg__lazy-steps for mac / win / ssh (#1)
      const keysEl = env.$('cfg-keys');
      keysEl.value = VLESS_KEY;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'Lazy Mode with valid key must NOT duplicate ol.ae-steps in #out (#1)');

      // Before consent: #cfg-xk-clear-clip uses subtler ga-btn--ghost; gated click scrolls consentRow into view (#6)
      assert.ok(env.$('cfg-xk-clear-clip').classList.contains('ga-btn--ghost'), '#cfg-xk-clear-clip must start as ga-btn--ghost before consent (#6)');
      let scrolledConsent = false;
      env.$('cfg-xk-consent').parentElement.scrollIntoView = () => { scrolledConsent = true; };
      env.$('cfg-xk-copy').click();
      await flush();
      assert.equal(scrolledConsent, true, 'Clicking gated #cfg-xk-copy must scroll consentRow into view (#6)');
      assert.equal(env.$('cfg-xk-consent').getAttribute('aria-invalid'), 'true');

      // Check consent -> #cfg-xk-clear-clip upgrades to ga-btn--tertiary (#6)
      env.$('cfg-xk-consent').checked = true;
      env.$('cfg-xk-consent').dispatchEvent(new MockEvent('change', { bubbles: true }));
      await flush();
      assert.ok(env.$('cfg-xk-clear-clip').classList.contains('ga-btn--tertiary'), '#cfg-xk-clear-clip must become ga-btn--tertiary once consent is checked (#6)');

      // OS-aware .ae-cfg__lazy-steps: mac
      const getLazyStepsText = () => env.$('out').querySelector('.ae-cfg__lazy-steps')?.textContent || '';
      const macSteps = getLazyStepsText();
      assert.ok(macSteps.includes('Терминал') && !macSteps.includes('PowerShell'), `macOS steps must reference Терминал only: ${macSteps}`);
      assert.ok(macSteps.includes('с этого ПК'), `macOS step 2 must mention "с этого ПК": ${macSteps}`);
      assert.ok(macSteps.includes('ext4') && macSteps.includes('90 МБ') && macSteps.includes('admin'), `macOS steps must include accurate OPKG auto-bootstrap copy: ${macSteps}`);

      // OS-aware .ae-cfg__lazy-steps: win
      env.$('out').querySelector('[data-xk-os="win"]').click();
      await flush();
      const winSteps = getLazyStepsText();
      assert.ok(winSteps.includes('PowerShell') && !winSteps.includes('Терминал'), `Windows steps must reference PowerShell only: ${winSteps}`);
      assert.ok(winSteps.includes('с этого ПК'), `Windows step 2 must mention "с этого ПК": ${winSteps}`);
      assert.ok(winSteps.includes('ext4') && winSteps.includes('90 МБ') && winSteps.includes('admin'), `Windows steps must include accurate OPKG auto-bootstrap copy: ${winSteps}`);

      // OS-aware .ae-cfg__lazy-steps: ssh
      env.$('out').querySelector('[data-xk-os="ssh"]').click();
      await flush();
      const sshSteps = getLazyStepsText();
      assert.ok(sshSteps.includes('Termius') && !sshSteps.includes('PowerShell') && !sshSteps.includes('с этого ПК'), `SSH steps must be router-SSH specific: ${sshSteps}`);
      assert.ok(sshSteps.includes('порт 222'), `SSH steps must keep порт 222 prereq: ${sshSteps}`);

      // Combined single SSH warning alert when BOTH host and port are invalid + diagDetails stays mounted (#5)
      env.$('out').querySelector('[data-xk-os="mac"]').click();
      await flush();
      env.$('cfg-xk-host').value = 'bad host;rm';
      env.$('cfg-xk-host').dispatchEvent(new MockEvent('input', { bubbles: true }));
      env.$('cfg-xk-port').value = '99999';
      env.$('cfg-xk-port').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const sshAlerts = env.$('out').querySelectorAll('.gx-al--warning').filter((a) => a.textContent.includes('Проверьте SSH:'));
      assert.equal(sshAlerts.length, 1, 'Invalid host + invalid port must combine into ONE compact SSH warning alert (#5)');
      assert.equal(env.$('cfg-xk-copy'), null, 'Invalid SSH params must keep #cfg-xk-copy unmounted (#5)');
      assert.ok(env.$('out').textContent.includes('aegis-xkeen-rollback'), 'diagDetails must stay mounted when extracted.nodes.length > 0 (#5)');

      // Restore valid SSH params and check inline mode: zero ol.ae-steps and zero "скопированную автоустановку" (#1)
      env.$('cfg-xk-host').value = '192.168.1.1';
      env.$('cfg-xk-host').dispatchEvent(new MockEvent('input', { bubbles: true }));
      env.$('cfg-xk-port').value = '222';
      env.$('cfg-xk-port').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const inlineBtn = env.$('extra').querySelector('[data-xray="inline"]');
      if (inlineBtn) {
        inlineBtn.click();
        await flush(4);
        assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'Inline Lazy Mode must NOT render ol.ae-steps (#1)');
        assert.ok(!env.$('out').textContent.includes('скопированную автоустановку'), 'Inline Lazy Mode must not reference copied command (#1)');
        env.$('cfg-xk-switch-ext')?.click();
        await flush();
      }

      // Check full mode placeholder (#2)
      selectXkeenCfgMode(env, 'full');
      await flush();
      assert.equal(
        env.$('cfg-keys').placeholder,
        'Вставьте VPN-ключ (vless://, trojan://, ss://…) — можно несколько',
        'Full #cfg-keys placeholder must match crisp mobile-friendly text (#2)',
      );

      // Check xkeen-mihomo protoNote heading & non-xkeen #flow DNS prefix (#8)
      selectApp(env, 'xkeen-mihomo', { plat: 'router', flavor: 'xkeen' });
      await flush();
      const mihomoMore = env.$('out').querySelector('details.ae-more')?.textContent || '';
      assert.ok(mihomoMore.includes('Протоколы ядра.'), 'xkeen-mihomo .ae-more protoNote must use "Протоколы ядра." heading (#8)');
      const mihomoFlowDns = env.$('flow').querySelectorAll('.ae-nd__dns').map((el) => el.textContent);
      assert.ok(mihomoFlowDns.some((t) => t.startsWith('DNS: Яндекс 77.88.8.8')), 'Non-xkeen apps must keep standard "DNS: " prefix in #flow');
    } finally {
      env.cleanup();
    }
  });

  test('g) Mihomo One-Click builder: find-process-mode: off, buildXkeenOneshot(core=mihomo) & buildXkeenMihomoOneshot for VLESS / hy2:// / https:// sub, POSIX syntax, winWithoutBundle < 3500 & pin hashes', () => {
    const pin = AegisCfg.getXkeenSetupPin();
    const setupText = fs.readFileSync(setupScriptLocalPath, 'utf8');

    const VLESS_URI = 'vless://11111111-2222-4333-8444-555555555555@mh-vless.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=MhRealityPbk0123456789ABCDEF&sid=ab12&fp=chrome&sni=gateway.icloud.com#MH-VLESS';
    const HY2_URI = 'hy2://MhHy2SecretPass99@mh-hy2.example.com:8443/?sni=mh-hy2.example.com&obfs=salamander&obfs-password=MhObfsPass77#MH-HY2';
    const SUB_URI = 'https://sub.example.com/api/v1/client/subscribe?token=MhSubToken888';
    const XHTTP_URI = 'vless://33333333-4444-4555-8666-777777777777@mh-xhttp.example.com:443?type=xhttp&security=reality&pbk=MhXhttpPbk0123456789ABCDEF&sni=ya.ru&path=/xh#MH-XHTTP';

    // 1. buildMihomoConfig({ flavor: 'xkeen' }) sets find-process-mode: off while openwrt / client remain valid
    const vlessNode = AegisCfg.parseProxyUri(VLESS_URI).node;
    const xkMihomo = AegisCfg.buildMihomoConfig({
      flavor: 'xkeen',
      nodes: [vlessNode],
      subs: [],
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      entwareMark: 255,
    });
    assert.equal(xkMihomo.ok, true, 'buildMihomoConfig({ flavor: "xkeen" }) must succeed');
    assert.equal(xkMihomo.config['find-process-mode'], 'off', 'xkeen mihomo config object must set find-process-mode: "off"');
    assert.match(xkMihomo.content, /^find-process-mode:\s*"?off"?$/m, 'xkeen mihomo YAML must serialize find-process-mode: off');
    assert.match(xkMihomo.content, /^tproxy-port:\s*1181$/m);
    assert.match(xkMihomo.content, /^redir-port:\s*1182$/m);

    for (const otherFlavor of ['openwrt', 'client']) {
      const otherCfg = AegisCfg.buildMihomoConfig({
        flavor: otherFlavor,
        nodes: [vlessNode],
        subs: [],
        lists: ['yandex'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        openwrtTun: otherFlavor === 'openwrt',
      });
      assert.equal(otherCfg.ok, true, `buildMihomoConfig({ flavor: "${otherFlavor}" }) must remain valid`);
      assert.equal(otherCfg.config['find-process-mode'], undefined, `${otherFlavor} flavor must not force xkeen find-process-mode`);
    }

    // 2. Default core='xray' preserves core: 'xray' in return value and packed payload
    const xrayRes = AegisCfg.buildXkeenOneshot({
      nodes: [vlessNode],
      lists: ['yandex'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
    });
    assert.equal(xrayRes.ok, true);
    assert.equal(xrayRes.core, 'xray');
    assert.equal(AegisCfg.unpackXkeenBundle(xrayRes.bundle.text).payload.core, 'xray');
    const xrayWinLen = xrayRes.windowsPsCmd.replace(xrayRes.bundle.text.replace(/\n$/, ''), '').length;
    assert.ok(xrayWinLen < 3500, `xray winWithoutBundle must be < 3500 chars (got ${xrayWinLen})`);

    // 3. buildXkeenOneshot({ core: 'mihomo' }) & buildXkeenMihomoOneshot(...) across VLESS, hy2://, and https:// sub
    const CASES = [
      { label: 'VLESS', raw: VLESS_URI, expectNodes: 1, expectSubs: 0, yamlNeedle: 'type: vless' },
      { label: 'Hysteria2', raw: HY2_URI, expectNodes: 1, expectSubs: 0, yamlNeedle: 'type: hysteria2' },
      { label: 'HTTPS Subscription', raw: SUB_URI, expectNodes: 0, expectSubs: 1, yamlNeedle: 'proxy-providers:' },
    ];
    for (const tc of CASES) {
      const ex = AegisCfg.extractInputs(tc.raw);
      const baseOpts = {
        nodes: ex.nodes,
        subs: ex.subs,
        lists: ['yandex', 'ru-services', 'vk', 'whitelist'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        scope: 'device',
        routerHost: '192.168.1.1',
        routerPort: 222,
        entwareMark: 255,
      };
      const resA = AegisCfg.buildXkeenOneshot({ ...baseOpts, core: 'mihomo' });
      const resB = AegisCfg.buildXkeenMihomoOneshot(baseOpts);

      for (const [fnName, res] of [['buildXkeenOneshot(core=mihomo)', resA], ['buildXkeenMihomoOneshot', resB]]) {
        assert.equal(res.ok, true, `${fnName} must succeed for ${tc.label}: ${JSON.stringify(res.errors)}`);
        assert.equal(res.core, 'mihomo', `${fnName} must return core="mihomo" for ${tc.label}`);
        assert.equal(res.hasProxies, true, `${fnName} must set hasProxies=true for ${tc.label}`);
        assert.equal(res.validNodes.length, tc.expectNodes, `${fnName} validNodes count mismatch for ${tc.label}`);
        assert.equal(res.validSubs.length, tc.expectSubs, `${fnName} validSubs count mismatch for ${tc.label}`);

        const unpacked = AegisCfg.unpackXkeenBundle(res.bundle.text);
        assert.equal(unpacked.ok, true, `${fnName} bundle must unpack cleanly for ${tc.label}`);
        assert.equal(unpacked.payload.core, 'mihomo', `${fnName} unpacked payload.core must be "mihomo"`);
        assert.equal(unpacked.payload.needSiteDat, false);
        assert.equal(unpacked.payload.needIpDat, false);
        assert.equal(unpacked.payload.inbound, 'hybrid');
        assert.deepEqual(Object.keys(unpacked.payload.files).sort(), ['aegis-xkeen-update.sh', 'config.yaml']);

        const cfgYaml = unpacked.payload.files['config.yaml'];
        assert.ok(cfgYaml.includes(tc.yamlNeedle), `${fnName} config.yaml for ${tc.label} must include "${tc.yamlNeedle}"`);
        assert.match(cfgYaml, /^find-process-mode:\s*"?off"?$/m, `${fnName} config.yaml for ${tc.label} must set find-process-mode: off`);
        assert.match(cfgYaml, /^tproxy-port:\s*1181$/m);
        assert.match(cfgYaml, /^redir-port:\s*1182$/m);

        const updSh = unpacked.payload.files['aegis-xkeen-update.sh'];
        assert.ok(updSh.includes('rule-providers') && updSh.includes('cmp -s'), `${fnName} updater must include Mihomo rule-providers atomic refresh`);
        assert.ok(updSh.includes("--proto '=https' --tlsv1.2"), `${fnName} updater must enforce TLS 1.2+ on https:// URLs`);
        assert.ok(updSh.includes('XKEEN_FOREGROUND=1 xkeen -xtest') && updSh.includes('XKEEN_FOREGROUND=1 xkeen -mtest'), `${fnName} updater must run foreground -xtest and -mtest`);
        assertPosixSyntaxOk(updSh, `${fnName}/${tc.label}/aegis-xkeen-update.sh`);

        const offSh = res.buildOfflineScript(setupText);
        assert.ok(offSh.length > 0 && offSh.includes(pin.sha256), `${fnName} buildOfflineScript must verify pinned SHA-256`);
        assertPosixSyntaxOk(res.macosLinuxCmd, `${fnName}/${tc.label}/macosLinuxCmd`);
        assertPosixSyntaxOk(res.routerSshCmd, `${fnName}/${tc.label}/routerSshCmd`);
        assertPosixSyntaxOk(res.guidedBootstrapCmd, `${fnName}/${tc.label}/guidedBootstrapCmd`);
        assertPosixSyntaxOk(res.offlineMacCmd, `${fnName}/${tc.label}/offlineMacCmd`);
        assertPosixSyntaxOk(offSh, `${fnName}/${tc.label}/buildOfflineScript`);

        // Exact pin.sha256 & pin.ps1Sha256 and winWithoutBundle.length < 3500
        assert.ok(res.macosLinuxCmd.includes(pin.sha256), `${fnName} macosLinuxCmd must embed exact pin.sha256`);
        assert.ok(res.windowsPsCmd.includes(pin.sha256), `${fnName} windowsPsCmd must embed exact pin.sha256`);
        assert.ok(res.windowsPsCmd.includes(pin.ps1Sha256), `${fnName} windowsPsCmd must embed exact pin.ps1Sha256`);
        const winWithoutBundle = res.windowsPsCmd.replace(res.bundle.text.replace(/\n$/, ''), '');
        assert.ok(
          winWithoutBundle.length < 3500,
          `${fnName} (${tc.label}) winWithoutBundle must be < 3500 chars (got ${winWithoutBundle.length})`,
        );
      }
      assert.equal(resA.bundle.text, resB.bundle.text, `buildXkeenMihomoOneshot must match buildXkeenOneshot(core=mihomo) for ${tc.label}`);
    }

    // IPv6 winWithoutBundle < 3500 for core: 'mihomo' (both production and IS_LOCAL with localSetupUrl + localPs1Url)
    const mhIpv6 = AegisCfg.buildXkeenMihomoOneshot({
      nodes: [vlessNode],
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      routerHost: 'fd00::1',
    });
    assert.equal(mhIpv6.ok, true);
    const mhIpv6WinLen = mhIpv6.windowsPsCmd.replace(mhIpv6.bundle.text.replace(/\n$/, ''), '').length;
    assert.ok(mhIpv6WinLen < 3500, `IPv6 mihomo winWithoutBundle must be < 3500 chars (got ${mhIpv6WinLen})`);
    for (const host of ['192.168.1.1', 'fd00::1']) {
      const mhLocal = AegisCfg.buildXkeenMihomoOneshot({
        nodes: [vlessNode],
        lists: ['yandex', 'vk'],
        act: 'direct',
        dom: true,
        ip: true,
        dns: 'cf',
        routerHost: host,
        localSetupUrl: 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh',
        localPs1Url: 'http://127.0.0.1:8791/scripts/aegis-opkg-bootstrap.ps1',
      });
      assert.equal(mhLocal.ok, true);
      const mhLocalWinLen = mhLocal.windowsPsCmd.replace(mhLocal.bundle.text.replace(/\n$/, ''), '').length;
      assert.ok(mhLocalWinLen < 3500, `mihomo (${host}) IS_LOCAL winWithoutBundle must be < 3500 chars (got ${mhLocalWinLen})`);
    }

    // Empty input and XHTTP rejection on core: 'mihomo'
    const emptyMh = AegisCfg.buildXkeenMihomoOneshot({ nodes: [], subs: [], lists: ['yandex'] });
    assert.equal(emptyMh.ok, false);
    assert.ok(emptyMh.errors.some((e) => /XKeen \(mihomo\)/.test(e)), 'Empty mihomo oneshot must return clear Russian guidance');

    const xhttpEx = AegisCfg.extractInputs(XHTTP_URI);
    const xhttpMh = AegisCfg.buildXkeenMihomoOneshot({ nodes: xhttpEx.nodes, subs: xhttpEx.subs, lists: ['yandex'] });
    assert.equal(xhttpMh.ok, false);
    assert.equal(xhttpMh.suggestCore, 'xray', 'XHTTP key on mihomo oneshot must suggestCore="xray"');
  });

  test('h) Full DOM test of XKeen (mihomo) One-Click Lazy Mode, OpenWrt flavor switch, Guided wizard, and 1-click bidirectional core switch with 0 secret leaks', async () => {
    const SECRET_UUID = 'b2c3d4e5-f6a7-4b8c-9d0e-1234567890ab';
    const SECRET_PBK = 'MhDomSecretRealityPbk999777';
    const HY2_SECRET = 'MhDomHy2SecretPass888!';
    const OBFS_SECRET = 'MhDomObfsSecret777!';
    const SUB_SECRET = 'https://sub-dom.secret.example/api/v1/sub?token=MhDomSubTok666';
    const HY2_KEY = `hy2://${HY2_SECRET}@hy2-dom.secret.example:8443/?sni=hy2-dom.secret.example&obfs=salamander&obfs-password=${OBFS_SECRET}#DomHY2`;
    const XHTTP_KEY = `vless://${SECRET_UUID}@xh-dom.secret.example:443?type=xhttp&security=reality&pbk=${SECRET_PBK}&sni=ya.ru&path=/dom-xh#DomXHTTP`;
    const pin = AegisCfg.getXkeenSetupPin();

    const env = createSandbox({ hash: '#fc' });
    try {
      await flush();
      assertSelectedPlat(env, 'router');
      assertSelectedApp(env, 'xkeen-mihomo', 'xkeen');

      // 1. Default mode on Keenetic · XKeen flavor is 'lazy' (One-Click label), zero ol.ae-steps in #out
      const lazyBtn = env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]');
      assert.ok(lazyBtn, 'xkeen-mihomo (xkeen flavor) must render "lazy" mode button');
      assert.equal(lazyBtn.getAttribute('aria-pressed'), 'true', 'xkeen-mihomo default mode must be "lazy"');
      assert.equal(lazyBtn.textContent.trim(), 'Lazy mode');
      assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'xkeen-mihomo Lazy Mode empty state must NOT render ol.ae-steps');
      assert.ok(env.$('out').querySelector('.ae-cfg__lazy-pill')?.textContent.includes('1181/1182'));
      assert.equal(env.$('cfg-xk-consent').checked, false);

      // 2. Paste hy2:// key -> consent gate blocks #cfg-xk-copy until checked, zero ol.ae-steps
      const keysEl = env.$('cfg-keys');
      keysEl.value = HY2_KEY;
      keysEl.dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'xkeen-mihomo Lazy Mode with key must NOT render ol.ae-steps');
      const copyBtn = env.$('cfg-xk-copy');
      assert.ok(copyBtn, '#cfg-xk-copy must render on xkeen-mihomo Lazy Mode with hy2:// key');
      assert.equal(copyBtn.getAttribute('aria-disabled'), 'true', '#cfg-xk-copy must be gated before consent');

      const clipBefore = env.clipboardWriteTextCalls.length;
      copyBtn.click();
      await flush();
      assert.equal(env.clipboardWriteTextCalls.length, clipBefore, 'Clicking #cfg-xk-copy before consent must NOT copy');
      assert.equal(env.$('cfg-xk-consent').getAttribute('aria-invalid'), 'true');

      // Check consent -> copy enabled -> OS tabs mac / win / ssh work
      env.$('cfg-xk-consent').checked = true;
      env.$('cfg-xk-consent').dispatchEvent(new MockEvent('change', { bubbles: true }));
      await flush();
      assert.equal(env.$('cfg-xk-copy').getAttribute('aria-disabled'), null);

      env.$('cfg-xk-copy').click();
      await flush();
      const macCmd = env.clipboardWriteTextCalls.at(-1);
      assert.ok(macCmd.includes('--two-phase --stage1') && macCmd.includes(pin.sha256), 'macOS tab must copy verified two-phase command');
      const macUnpacked = AegisCfg.unpackXkeenBundle(macCmd);
      assert.equal(macUnpacked.ok, true);
      assert.equal(macUnpacked.payload.core, 'mihomo');
      assert.ok(macUnpacked.payload.files['config.yaml'].includes('type: hysteria2'));

      env.$('out').querySelector('[data-xk-os="win"]').click();
      await flush();
      env.$('cfg-xk-copy').click();
      await flush();
      const winCmd = env.clipboardWriteTextCalls.at(-1);
      assert.ok(winCmd.includes('--wait-stdin-verdict') && winCmd.includes(pin.sha256) && winCmd.includes(pin.ps1Sha256));

      env.$('out').querySelector('[data-xk-os="ssh"]').click();
      await flush();
      assert.equal(env.$('out').querySelector('.ae-cfg__lazy-conn').hidden, true, 'ssh tab must hide host/port inputs');
      env.$('cfg-xk-copy').click();
      await flush();
      const sshCmd = env.clipboardWriteTextCalls.at(-1);
      assert.ok(sshCmd.includes('HISTFILE=/dev/null') && sshCmd.includes('--lazy --bundle'));

      env.$('out').querySelector('[data-xk-os="mac"]').click();
      await flush();

      // 3. Offline .sh downloads verified POSIX script containing mihomo bundle
      const prevDl = env.downloadClicks.length;
      env.$('cfg-xk-offline-dl').click();
      await flush(6);
      assert.equal(env.downloadClicks.length, prevDl + 1, 'Offline .sh download must succeed on xkeen-mihomo');
      const offDl = await getLastDownloadedText(env);
      assert.equal(offDl.filename, 'aegis-xkeen-oneshot.sh');
      assert.ok(offDl.text.includes(pin.sha256), 'Offline .sh must embed exact pin.sha256');
      assertPosixSyntaxOk(offDl.text, 'DOM xkeen-mihomo downloaded aegis-xkeen-oneshot.sh');
      const offUnpacked = AegisCfg.unpackXkeenBundle(offDl.text);
      assert.equal(offUnpacked.ok, true);
      assert.equal(offUnpacked.payload.core, 'mihomo');

      // 4. Switching 'lazy' <-> 'full' preserves keys/subs & renders Guided 2-button wizard in 'full'
      selectXkeenCfgMode(env, 'full');
      await flush();
      assert.equal(env.$('cfg-keys').value, HY2_KEY, 'Switching lazy -> full must preserve hy2:// key');
      assert.ok(env.$('out').querySelector('ol.ae-steps'), 'xkeen-mihomo full mode must render ol.ae-steps');
      assert.ok(env.$('out').textContent.includes('Пошаговый мастер по SSH'), 'xkeen-mihomo full mode must render Guided 2-button SSH wizard');
      assert.ok(env.$('out').querySelector('.ae-cfg__preview code')?.textContent.includes('find-process-mode: "off"'));

      selectXkeenCfgMode(env, 'lazy');
      await flush();
      assert.equal(env.$('cfg-keys').value, HY2_KEY, 'Switching full -> lazy must preserve hy2:// key');
      assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'Switching back to lazy must suppress ol.ae-steps');

      // 5. Bidirectional flavor switch 'xkeen' <-> 'openwrt': OpenWrt shows config.yaml + TUN mode, returning to xkeen restores Lazy Mode & keys
      const openwrtFlavorBtn = env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="openwrt"]');
      assert.ok(openwrtFlavorBtn, 'Flavor switcher must expose [data-cfg-v="openwrt"]');
      openwrtFlavorBtn.click();
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'openwrt');
      assert.equal(env.window.location.hash, '#fcf');
      assert.ok(env.$('cfg-tun-chk'), 'OpenWrt flavor must render TUN mode checkbox (#cfg-tun-chk)');
      assert.ok(env.$('out').textContent.includes('TUN-режим'), 'OpenWrt flavor must display TUN mode copy');
      assert.ok(findDownloadControl(env.$('out'), 'config.yaml'), 'OpenWrt flavor must show config.yaml download');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]'), null, 'OpenWrt flavor must NOT show XKeen lazy mode button');
      assert.ok(env.$('out').querySelector('ol.ae-steps'), 'OpenWrt flavor must render ol.ae-steps');
      assert.equal(env.$('cfg-keys').value, HY2_KEY, 'Switching xkeen -> openwrt must preserve hy2:// key');

      const xkeenFlavorBtn = env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="xkeen"]');
      assert.ok(xkeenFlavorBtn, 'OpenWrt flavor switcher must expose [data-cfg-v="xkeen"]');
      xkeenFlavorBtn.click();
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'xkeen');
      assert.equal(env.window.location.hash, '#fc');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]')?.getAttribute('aria-pressed'), 'true', 'Switching openwrt -> xkeen must restore Lazy Mode');
      assert.equal(env.$('out').querySelector('ol.ae-steps'), null, 'Returning to xkeen Lazy Mode must suppress ol.ae-steps');
      assert.equal(env.$('cfg-keys').value, HY2_KEY, 'Switching openwrt -> xkeen must preserve hy2:// key');

      // 6. 1-click bidirectional core switching in Lazy Mode (Xray <-> mihomo)
      // 6a: XKeen (Xray) Lazy Mode + hy2:// -> switch lands directly in XKeen (mihomo) 'lazy' with hy2:// preserved
      selectApp(env, 'xkeen', { plat: 'router' });
      await flush();
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]')?.getAttribute('aria-pressed'), 'true');
      env.$('cfg-keys').value = HY2_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const toMhHy2 = findButtonByText(env.$('out'), /Переключить на XKeen \(mihomo\)/i);
      assert.ok(toMhHy2, 'Pasting hy2:// in XKeen (Xray) Lazy Mode must offer 1-click switch to XKeen (mihomo)');
      toMhHy2.click();
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'xkeen');
      assert.equal(env.window.location.hash, '#fc');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]')?.getAttribute('aria-pressed'), 'true', 'hy2:// switch must land directly in mihomo lazy mode');
      assert.equal(env.$('cfg-keys').value, HY2_KEY, 'hy2:// input must be preserved across 1-click switch');
      assert.ok(env.$('cfg-xk-copy'), '#cfg-xk-copy must be ready after 1-click hy2:// switch');

      // 6b: XKeen (Xray) Lazy Mode + https:// sub -> switch lands directly in XKeen (mihomo) 'lazy' with sub preserved
      selectApp(env, 'xkeen', { plat: 'router' });
      await flush();
      env.$('cfg-keys').value = SUB_SECRET;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const toMhSub = findButtonByText(env.$('out'), /Переключить на XKeen \(mihomo\)/i);
      assert.ok(toMhSub, 'Pasting https:// sub in XKeen (Xray) Lazy Mode must offer 1-click switch to XKeen (mihomo)');
      toMhSub.click();
      await flush();
      assertSelectedApp(env, 'xkeen-mihomo', 'xkeen');
      assert.equal(env.window.location.hash, '#fc');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]')?.getAttribute('aria-pressed'), 'true', 'https:// sub switch must land directly in mihomo lazy mode');
      assert.equal(env.$('cfg-keys').value, SUB_SECRET, 'https:// sub must be preserved across 1-click switch');
      assert.ok(env.$('cfg-xk-copy'), '#cfg-xk-copy must be ready for https:// sub in mihomo lazy mode');

      // Also verify full <-> lazy preserves https:// sub
      selectXkeenCfgMode(env, 'full');
      await flush();
      assert.equal(env.$('cfg-keys').value, SUB_SECRET, 'lazy -> full must preserve https:// sub');
      assert.ok(env.$('out').textContent.includes('Пошаговый мастер по SSH'), 'full mode with https:// sub must render Guided SSH wizard');
      selectXkeenCfgMode(env, 'lazy');
      await flush();
      assert.equal(env.$('cfg-keys').value, SUB_SECRET, 'full -> lazy must preserve https:// sub');

      // 6c: XKeen (mihomo) Lazy Mode + VLESS XHTTP -> switch lands directly in XKeen (Xray) 'lazy' with XHTTP preserved
      env.$('cfg-keys').value = XHTTP_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      const toXrayBtn = findButtonByText(env.$('out'), /Переключить на XKeen \(Xray\)/i);
      assert.ok(toXrayBtn, 'Pasting VLESS XHTTP in XKeen (mihomo) Lazy Mode must offer 1-click switch to XKeen (Xray)');
      toXrayBtn.click();
      await flush();
      assertSelectedApp(env, 'xkeen');
      assert.equal(env.window.location.hash, '#fe');
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]')?.getAttribute('aria-pressed'), 'true', 'XHTTP switch must land directly in Xray lazy mode');
      assert.equal(env.$('cfg-keys').value, XHTTP_KEY, 'VLESS XHTTP input must be preserved across 1-click switch');
      assert.ok(env.$('cfg-xk-copy'), '#cfg-xk-copy must be ready after 1-click XHTTP switch');

      // 7. Zero secret leaks to URL hash, storage, #share-url, or fetch URLs
      env.$('qr-btn').click();
      await flush();
      env.$('share-btn').click();
      await flush();
      assert.equal(env.window.location.hash, '#fe');
      assertNoSecretLeak(
        env,
        [SECRET_UUID, SECRET_PBK, HY2_SECRET, OBFS_SECRET, 'sub-dom.secret.example', 'MhDomSubTok666', 'hy2://', 'vless://'],
        'XKeen Mihomo One-Click DOM',
      );
    } finally {
      env.cleanup();
    }
  });

  test('i) 7i: Real /usr/sbin/sshd Key-Rotation Matrix + Windows PowerShell/ssh.exe Pipeline Simulator', async () => {
    const sshdTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-sshd-7i-'));
    let activeSshd = null;
    let rciServer = null;

    const getFreePort = () => new Promise((resolve, reject) => {
      const srv = net.createServer();
      srv.once('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const { port } = srv.address();
        srv.close(() => resolve(port));
      });
    });

    const tcpConnectOpen = (host, port, timeoutMs = 1500) => new Promise((resolve) => {
      const sock = net.createConnection({ host, port });
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        sock.destroy();
        resolve(ok);
      };
      sock.setTimeout(timeoutMs, () => finish(false));
      sock.once('connect', () => finish(true));
      sock.once('error', () => finish(false));
    });

    const waitTcpState = async (host, port, wantOpen, timeoutMs = 5000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const open = await tcpConnectOpen(host, port, 300);
        if (open === wantOpen) return true;
        await new Promise((r) => setTimeout(r, 80));
      }
      return false;
    };

    const stopSshd = async (port) => {
      if (!activeSshd) return;
      const proc = activeSshd;
      activeSshd = null;
      await new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        proc.once('exit', done);
        try { proc.kill('SIGTERM'); } catch {}
        setTimeout(() => {
          if (!settled) {
            try { proc.kill('SIGKILL'); } catch {}
            done();
          }
        }, 2500);
      });
      if (port) await waitTcpState('127.0.0.1', port, false, 3000);
    };

    const startSshd = async (port, hostKeyPath) => {
      await stopSshd(port);
      const cfgPath = path.join(sshdTmp, `sshd_${port}_${path.basename(hostKeyPath)}.conf`);
      fs.writeFileSync(
        cfgPath,
        [
          `Port ${port}`,
          'ListenAddress 127.0.0.1',
          `HostKey ${hostKeyPath}`,
          `PidFile ${sshdTmp}/sshd.pid`,
          `AuthorizedKeysFile ${sshdTmp}/authorized_keys`,
          'StrictModes no',
          'UsePAM no',
          'PasswordAuthentication no',
          'KbdInteractiveAuthentication no',
          'ChallengeResponseAuthentication no',
          'Subsystem sftp internal-sftp',
        ].join('\n') + '\n',
        { mode: 0o600 },
      );
      let sshdErr = '';
      const proc = cp.spawn('/usr/sbin/sshd', ['-D', '-e', '-f', cfgPath], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      proc.stderr.on('data', (chunk) => { sshdErr += chunk.toString(); });
      activeSshd = proc;
      const ready = await waitTcpState('127.0.0.1', port, true, 5000);
      assert.ok(ready, `Real /usr/sbin/sshd failed to listen on 127.0.0.1:${port}. stderr=${sshdErr}`);
    };

    const runSpawnAsync = (cmd, args, opts = {}) => new Promise((resolve) => {
      const child = cp.spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], env: opts.env });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => { stdout += c.toString(); });
      child.stderr.on('data', (c) => { stderr += c.toString(); });
      if (opts.input !== undefined) child.stdin.end(opts.input);
      else child.stdin.end();
      child.once('close', (status) => resolve({ status, stdout, stderr }));
    });

    try {
      const keyAPath = path.join(sshdTmp, 'host_ed25519_A');
      const keyBPath = path.join(sshdTmp, 'host_ed25519_B');
      assert.equal(cp.spawnSync('/usr/bin/ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', keyAPath]).status, 0);
      assert.equal(cp.spawnSync('/usr/bin/ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', keyBPath]).status, 0);
      const keyAPub = fs.readFileSync(`${keyAPath}.pub`, 'utf8').trim().split(/\s+/).slice(0, 2).join(' ');
      const keyBPub = fs.readFileSync(`${keyBPath}.pub`, 'utf8').trim().split(/\s+/).slice(0, 2).join(' ');
      const keyBFp = cp.spawnSync('/usr/bin/ssh-keygen', ['-lf', `${keyBPath}.pub`], { encoding: 'utf8' }).stdout.match(/SHA256:\S+/)[0];

      const port = await getFreePort();
      // Real Node HTTP mock NDM RCI server so real /usr/bin/curl drives Sub-branch B2 and starts real sshd(Key B)!
      let rciDeployed = false;
      const rciPosts = [];
      let rciOnDeploy = null;
      rciServer = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => { body += c.toString(); });
        req.on('end', async () => {
          if (req.url === '/auth') {
            if (req.method === 'POST') {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end('{}');
            } else {
              res.writeHead(401, {
                'X-NDM-Realm': 'Keenetic',
                'X-NDM-Challenge': '0123456789abcdef',
              });
              res.end('');
            }
            return;
          }
          if (req.url === '/rci/show/version') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ arch: 'aarch64', model: 'SshdBenchRouter', release: '5.02.C.2.0-1', ndw: { components: 'base,opkg,opkg-kmod-netfilter' } }));
            return;
          }
          if (req.url === '/rci/ls') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ entry: { 'EXT4-TEST:': { type: 'V', fstype: 'ext4', mounted: 'yes', free: '500000000', label: 'EXT4-TEST' } } }));
            return;
          }
          if (req.url === '/rci/opkg') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{}');
            return;
          }
          if (req.url === '/rci/show/log') {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end('{}');
            return;
          }
          if (req.url === '/rci/') {
            rciPosts.push(body);
            if (body.includes('opkg disk EXT4-TEST:/ ')) {
              rciDeployed = true;
              if (rciOnDeploy) await rciOnDeploy();
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end('[{"parse":{"status":[{"status":"message"}]}}]');
              return;
            }
            if (body.includes('ls EXT4-TEST:/etc/init.d')) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(rciDeployed
                ? '[{"parse":{"entry":{"rc.unslung":{"type":"F"},"S51dropbear":{"type":"F"}}}}]'
                : '[{"parse":{"entry":{}}}]');
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('[{"parse":{"status":[{"status":"message"}]}}]');
            return;
          }
          res.writeHead(200);
          res.end('{}');
        });
      });
      await new Promise((resolve) => rciServer.listen(0, '127.0.0.1', resolve));
      const rciPort = rciServer.address().port;
      const ndmBaseUrl = `http://127.0.0.1:${rciPort}`;

      // ── Part 1: Real /usr/sbin/sshd + scripts/aegis-xkeen-setup.sh --pc-bootstrap-opkg ──
      await startSshd(port, keyAPath);
      const spacedKh = path.join(sshdTmp, 'kh dir', 'sub .ssh', 'known_hosts');
      assert.equal(fs.existsSync(path.dirname(spacedKh)), false, 'Spaced .ssh parent dir must not exist initially');

      // (a) V2: missing .ssh / absent known_hosts -> real /usr/bin/ssh auto-approves & writes Key A (ZERO prompt!)
      const uV2 = await runSpawnAsync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', String(port)],
        { input: '', env: { ...process.env, AEGIS_KNOWN_HOSTS_FILE: spacedKh } },
      );
      assert.equal(uV2.status, 0, `Real sshd V2 auto-approve failed: ${uV2.stderr}`);
      assert.ok(fs.existsSync(spacedKh), 'V2 must create spaced parent dir and known_hosts');
      assert.ok(fs.readFileSync(spacedKh, 'utf8').includes(`[127.0.0.1]:${port} ${keyAPub}`), 'V2 must save real Key A');
      assert.ok(!uV2.stderr.includes('Обновить запись'), 'V2 must NOT prompt');

      // (b) V1: re-run with matching Key A -> zero prompt, exits 0
      const uV1 = await runSpawnAsync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', String(port)],
        { input: '', env: { ...process.env, AEGIS_KNOWN_HOSTS_FILE: spacedKh } },
      );
      assert.equal(uV1.status, 0, `Real sshd V1 matching key failed: ${uV1.stderr}`);
      assert.ok(!uV1.stderr.includes('Обновить запись'), 'V1 matching key must NOT prompt');

      // (c) Key rotation on SAME port: stop sshd(Key A), start sshd(Key B), add port-22 canary
      await startSshd(port, keyBPath);
      fs.appendFileSync(spacedKh, `127.0.0.1 ${keyAPub}\n`);

      // Branch A with "n\n" -> rejects, displays real Key B SHA256 fingerprint, Key A remains
      const uDecline = await runSpawnAsync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', String(port)],
        { input: 'n\n', env: { ...process.env, AEGIS_KNOWN_HOSTS_FILE: spacedKh } },
      );
      assert.notEqual(uDecline.status, 0, 'Real sshd Branch A decline must exit non-zero');
      assert.ok(uDecline.stderr.includes(keyBFp), `Real sshd Branch A warning must show real Key B fingerprint ${keyBFp}`);
      assert.ok(fs.readFileSync(spacedKh, 'utf8').includes(`[127.0.0.1]:${port} ${keyAPub}`), 'Decline must keep Key A');

      // Branch A with "\n" (Enter default-Yes!) -> real ssh-keygen replaces Key A with Key B, preserves port-22 canary
      const uEnter = await runSpawnAsync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', String(port)],
        { input: '\n', env: { ...process.env, AEGIS_KNOWN_HOSTS_FILE: spacedKh } },
      );
      assert.equal(uEnter.status, 0, `Real sshd Branch A Enter default-Yes failed: ${uEnter.stderr}`);
      const khAfterEnter = fs.readFileSync(spacedKh, 'utf8');
      assert.ok(khAfterEnter.includes(`[127.0.0.1]:${port} ${keyBPub}`), 'Enter default-Yes must pin real Key B');
      assert.ok(!khAfterEnter.includes(`[127.0.0.1]:${port} ${keyAPub}`), 'Enter default-Yes must remove stale Key A');
      assert.ok(khAfterEnter.includes(`127.0.0.1 ${keyAPub}`), 'Enter default-Yes must preserve port-22 canary');

      // Verify standard real /usr/bin/ssh with StrictHostKeyChecking=yes now accepts Key B without hostkey error
      const stdVerify = cp.spawnSync(
        '/usr/bin/ssh',
        ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile="${spacedKh}"`, 'root@127.0.0.1', 'true'],
        { encoding: 'utf8' },
      );
      assert.ok(!/REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(stdVerify.stderr), `Strict ssh must accept updated Key B: ${stdVerify.stderr}`);

      // Sub-branch B2 fresh OPKG deploy: stop sshd so port closes, re-seed Key A + port-22 canary, real curl triggers sshd(Key B)
      await stopSshd(port);
      rciDeployed = false;
      rciPosts.length = 0;
      rciOnDeploy = async () => { await startSshd(port, keyBPath); };
      fs.writeFileSync(spacedKh, `[127.0.0.1]:${port} ${keyAPub}\n127.0.0.1 ${keyAPub}\n`, { mode: 0o600 });
      const uB2 = await runSpawnAsync(
        '/bin/sh',
        [setupScriptLocalPath, '--pc-bootstrap-opkg', '--host', '127.0.0.1', '--port', String(port)],
        {
          input: '',
          env: {
            ...process.env,
            AEGIS_KNOWN_HOSTS_FILE: spacedKh,
            AEGIS_NDM_BASE_URL: ndmBaseUrl,
            AEGIS_NDM_LOGIN: 'admin',
            AEGIS_NDM_PASS: 'mockpass',
            AEGIS_SKIP_FTP: '1',
            AEGIS_INSTALL_POLL_STEP: '1',
            AEGIS_INSTALL_TIMEOUT: '15',
          },
        },
      );
      assert.equal(uB2.status, 0, `Real sshd Sub-branch B2 auto-replace failed: ${uB2.stderr}`);
      const khAfterRealB2 = fs.readFileSync(spacedKh, 'utf8');
      assert.ok(khAfterRealB2.includes(`[127.0.0.1]:${port} ${keyBPub}`), 'Real B2 must auto-pin Key B with zero prompt');
      assert.ok(!khAfterRealB2.includes(`[127.0.0.1]:${port} ${keyAPub}`), 'Real B2 must purge stale Key A');
      assert.ok(khAfterRealB2.includes(`127.0.0.1 ${keyAPub}`), 'Real B2 must preserve port-22 canary');
      assert.ok(
        rciPosts.some((p) => p.includes('opkg initrc /opt/etc/init.d/rc.unslung') && p.includes('system configuration save')),
        'Real B2 must persist opkg initrc + system configuration save',
      );

      // ── Part 2: Windows PowerShell / ssh.exe Pipeline Simulator (xray + mihomo + aegis-opkg-bootstrap.ps1 + offlineWinCmd) ──
      const ps1Src = fs.readFileSync(ps1ScriptLocalPath, 'utf8');
      const vlessNode = AegisCfg.parseProxyUri(
        'vless://11111111-2222-4333-8444-555555555555@win-sim.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=WinSimRealityPbk0123456789AB&sid=abcd&fp=chrome&sni=gateway.icloud.com#WinSim',
      ).node;
      const winBuilders = [
        ['xray', AegisCfg.buildXkeenOneshot({ nodes: [vlessNode], lists: ['yandex'], act: 'direct', dom: true, ip: true, dns: 'cf', routerHost: '127.0.0.1', routerPort: port })],
        ['mihomo', AegisCfg.buildXkeenMihomoOneshot({ nodes: [vlessNode], lists: ['yandex'], act: 'direct', dom: true, ip: true, dns: 'cf', routerHost: '127.0.0.1', routerPort: port })],
      ];

      // Extract & assert exact PS1 patterns from scripts/aegis-opkg-bootstrap.ps1
      const ps1ChangedReMatch = ps1Src.match(/\$probeOut\s+-notmatch\s+'([^']+)'/);
      assert.ok(ps1ChangedReMatch, 'aegis-opkg-bootstrap.ps1 must match changed-key regex');
      const ps1ChangedRe = new RegExp(ps1ChangedReMatch[1], 'i');
      assert.ok(ps1Src.includes("if ($ansTrim -eq '' -or $ansTrim -match '^(y|yes|д|да)$')"), 'PS1 must use [Y/n] default-Yes answer rule');

      // PS 5.1 strict-stderr runner: throws NativeCommandError if stderr is emitted while simulated $ErrorActionPreference === 'Stop'
      const runPs51Native = (eap, bin, args) => {
        const res = cp.spawnSync(bin, args, { encoding: 'utf8' });
        const combined = `${res.stdout || ''}${res.stderr || ''}`;
        if (eap === 'Stop' && res.stderr && res.stderr.length > 0) {
          throw new Error(`PS 5.1 NativeCommandError: stderr emitted while $ErrorActionPreference='Stop': ${res.stderr.slice(0, 120)}`);
        }
        return { status: res.status, output: combined, stderr: res.stderr || '' };
      };

      const simulateWindowsPipeline = async ({ cmd, khPath, answer, useNdmBase }) => {
        // Parse exact Stage-0 (#260) constructs directly from generated windowsPsCmd
        const hkMatch = cmd.match(/\$hk='([^']+)'/);
        assert.ok(hkMatch && hkMatch[1] === '-oStrictHostKeyChecking=accept-new', 'windowsPsCmd must define $hk=-oStrictHostKeyChecking=accept-new');
        assert.ok(
          cmd.includes('powershell -NoP -Ep Bypass -File "$T\\b.ps1" -HostName $H -Port $P -VerifyAuth -OutPassFile $pf -OutHostFile "$T\\h" -OutPortFile "$T\\pt"'),
          'windowsPsCmd must invoke b.ps1 -VerifyAuth with -OutPassFile/-OutHostFile/-OutPortFile',
        );
        assert.ok(
          cmd.includes("AEGIS_AP_PW") && cmd.includes('powershell.exe -NoP -Ep Bypass -File `"$T\\a.ps1`"') && cmd.includes("SSH_ASKPASS_REQUIRE") && cmd.includes('clc $pf -ea 0'),
          'windowsPsCmd must wire pure-ASCII a.ps1 SSH_ASKPASS + AEGIS_AP_PW + clc $pf scrub in finally',
        );
        assert.ok(cmd.includes('ProcessStartInfo]::new(\'ssh.exe\',"-T $hk -p $P root@$H'), 'windowsPsCmd ProcessStartInfo must pass $hk');

        let eap = 'Stop';
        // Mirror: $null=md $T,"$HOME\.ssh" -ea 0
        fs.mkdirSync(path.dirname(khPath), { recursive: true });
        const khOpt = /\s/.test(khPath) ? `UserKnownHostsFile="${khPath}"` : `UserKnownHostsFile=${khPath}`;
        let bPs1Invoked = true;
        let bPs1Step = null;
        let fpShown = '';

        const ps1ResolveChanged = () => {
          // Mirrors Resolve-ChangedKnownHost in aegis-opkg-bootstrap.ps1 (strict PS 5.1 Continue wrapping)
          const prevEap = eap;
          eap = 'Continue';
          let probeOut = '';
          try {
            probeOut = runPs51Native(eap, '/usr/bin/ssh', ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', '-o', 'NumberOfPasswordPrompts=0', '-o', khOpt, '-o', 'StrictHostKeyChecking=accept-new', 'root@127.0.0.1', 'true']).output;
          } finally {
            eap = prevEap;
          }
          if (!ps1ChangedRe.test(probeOut)) return { ok: true, prompted: false };
          const fpM = probeOut.match(/(SHA256:\S+)/);
          if (fpM) fpShown = fpM[1].replace(/\.+$/, '');
          const ansTrim = String(answer ?? '').trim();
          const accepted = ansTrim === '' || /^(y|yes|д|да)$/i.test(ansTrim);
          if (!accepted) return { ok: false, prompted: true, reason: 'declined' };
          // Clear-StaleKnownHost (under Continue)
          const prev2 = eap;
          eap = 'Continue';
          try {
            const toks = port === 22 ? ['127.0.0.1', '[127.0.0.1]:22'] : [`[127.0.0.1]:${port}`];
            for (const tok of toks) runPs51Native(eap, '/usr/bin/ssh-keygen', ['-f', khPath, '-R', tok]);
          } finally {
            eap = prev2;
          }
          // Re-probe (under Continue)
          const prev3 = eap;
          eap = 'Continue';
          let reOut = '';
          try {
            reOut = runPs51Native(eap, '/usr/bin/ssh', ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', '-o', 'NumberOfPasswordPrompts=0', '-o', khOpt, '-o', 'StrictHostKeyChecking=accept-new', 'root@127.0.0.1', 'true']).output;
          } finally {
            eap = prev3;
          }
          return { ok: !ps1ChangedRe.test(reOut), prompted: true };
        };

        // windowsPsCmd always runs b.ps1 -VerifyAuth -> Step A (SSH open) or SubBranchB2 (SSH closed)
        if (await tcpConnectOpen('127.0.0.1', port, 2500)) {
          bPs1Step = 'StepA';
          const resA = ps1ResolveChanged();
          return { ok: resA.ok, bPs1Invoked, bPs1Step, prompted: resA.prompted, fpShown };
        }
        // aegis-opkg-bootstrap.ps1 Step B..E (Sub-branch B2 via real /usr/bin/curl against Node mock NDM RCI)
        bPs1Step = 'SubBranchB2';
        assert.equal((await runSpawnAsync('/usr/bin/curl', ['-fsS', '-X', 'POST', `${useNdmBase}/rci/`, '-d', '[{"parse":"opkg disk EXT4-TEST:/ https://bin.entware.net/aarch64-k3.10/installer/aarch64-installer.tar.gz"}]'])).status, 0);
        const readyB2 = await waitTcpState('127.0.0.1', port, true, 5000);
        assert.ok(readyB2, 'Windows simulator B2 expected sshd(Key B) to start');
        // Persist opkg initrc + save FIRST
        assert.equal((await runSpawnAsync('/usr/bin/curl', ['-fsS', '-X', 'POST', `${useNdmBase}/rci/`, '-d', '[{"parse":"opkg initrc /opt/etc/init.d/rc.unslung"},{"parse":"system configuration save"}]'])).status, 0);
        // Clear-StaleKnownHost then Resolve-ChangedKnownHost
        const prevClear = eap;
        eap = 'Continue';
        try {
          runPs51Native(eap, '/usr/bin/ssh-keygen', ['-f', khPath, '-R', `[127.0.0.1]:${port}`]);
        } finally {
          eap = prevClear;
        }
        const resB2 = ps1ResolveChanged();
        return { ok: resB2.ok, bPs1Invoked, bPs1Step, prompted: resB2.prompted, fpShown };
      };

      for (const [coreLabel, built] of winBuilders) {
        const winKh = path.join(sshdTmp, `win_${coreLabel}_dir`, 'known_hosts');
        // V2: missing known_hosts -> b.ps1 -VerifyAuth auto-approves Key A via $hk under Continue!
        await startSshd(port, keyAPath);
        fs.rmSync(path.dirname(winKh), { recursive: true, force: true });
        const rV2 = await simulateWindowsPipeline({ cmd: built.windowsPsCmd, khPath: winKh, answer: 'n', useNdmBase: ndmBaseUrl });
        assert.equal(rV2.ok, true, `WinSim(${coreLabel}) V2 must succeed`);
        assert.equal(rV2.bPs1Invoked, true, `WinSim(${coreLabel}) V2 runs b.ps1 -VerifyAuth`);
        assert.equal(rV2.prompted, false, `WinSim(${coreLabel}) V2 must not prompt on fresh host key`);
        assert.ok(fs.readFileSync(winKh, 'utf8').includes(`[127.0.0.1]:${port} ${keyAPub}`), `WinSim(${coreLabel}) V2 must save Key A`);

        // V1: matching Key A -> b.ps1 StepA succeeds with zero prompt
        const rV1 = await simulateWindowsPipeline({ cmd: built.windowsPsCmd, khPath: winKh, answer: 'n', useNdmBase: ndmBaseUrl });
        assert.equal(rV1.ok, true, `WinSim(${coreLabel}) V1 must succeed`);
        assert.equal(rV1.prompted, false, `WinSim(${coreLabel}) V1 must not prompt on matching key`);

        // V4: Branch A key rotation (sshd switched to Key B) -> 'CHANGED!' triggers b.ps1 Step A!
        await startSshd(port, keyBPath);
        fs.writeFileSync(winKh, `[127.0.0.1]:${port} ${keyAPub}\n127.0.0.1 ${keyAPub}\n`, { mode: 0o600 });
        const rV4Decline = await simulateWindowsPipeline({ cmd: built.windowsPsCmd, khPath: winKh, answer: 'n', useNdmBase: ndmBaseUrl });
        assert.equal(rV4Decline.ok, false, `WinSim(${coreLabel}) V4 decline must fail`);
        assert.equal(rV4Decline.bPs1Step, 'StepA', `WinSim(${coreLabel}) V4 must invoke b.ps1 Step A`);
        assert.equal(rV4Decline.fpShown, keyBFp, `WinSim(${coreLabel}) V4 must display real Key B fingerprint`);
        assert.ok(fs.readFileSync(winKh, 'utf8').includes(`[127.0.0.1]:${port} ${keyAPub}`), `WinSim(${coreLabel}) V4 decline must keep Key A`);

        const rV4Enter = await simulateWindowsPipeline({ cmd: built.windowsPsCmd, khPath: winKh, answer: '', useNdmBase: ndmBaseUrl });
        assert.equal(rV4Enter.ok, true, `WinSim(${coreLabel}) V4 Enter default-Yes must succeed`);
        assert.equal(rV4Enter.bPs1Step, 'StepA');
        const khV4 = fs.readFileSync(winKh, 'utf8');
        assert.ok(khV4.includes(`[127.0.0.1]:${port} ${keyBPub}`) && !khV4.includes(`[127.0.0.1]:${port} ${keyAPub}`), `WinSim(${coreLabel}) V4 Enter must replace Key A with Key B`);
        assert.ok(khV4.includes(`127.0.0.1 ${keyAPub}`), `WinSim(${coreLabel}) V4 must preserve port-22 canary`);

        // V3: B2 key rotation (sshd stopped -> b.ps1 runs real curl RCI -> starts sshd(Key B) -> auto-replaces Key A with Key B, zero prompt)
        await stopSshd(port);
        rciDeployed = false;
        rciPosts.length = 0;
        rciOnDeploy = async () => { await startSshd(port, keyBPath); };
        fs.writeFileSync(winKh, `[127.0.0.1]:${port} ${keyAPub}\n127.0.0.1 ${keyAPub}\n`, { mode: 0o600 });
        const rV3 = await simulateWindowsPipeline({ cmd: built.windowsPsCmd, khPath: winKh, answer: 'n', useNdmBase: ndmBaseUrl });
        assert.equal(rV3.ok, true, `WinSim(${coreLabel}) V3 B2 must succeed without prompting`);
        assert.equal(rV3.bPs1Step, 'SubBranchB2');
        assert.equal(rV3.prompted, false, `WinSim(${coreLabel}) V3 B2 must require ZERO prompt`);
        const khV3 = fs.readFileSync(winKh, 'utf8');
        assert.ok(khV3.includes(`[127.0.0.1]:${port} ${keyBPub}`) && !khV3.includes(`[127.0.0.1]:${port} ${keyAPub}`), `WinSim(${coreLabel}) V3 must auto-pin Key B`);
        assert.ok(khV3.includes(`127.0.0.1 ${keyAPub}`), `WinSim(${coreLabel}) V3 must preserve port-22 canary`);
        assert.ok(rciPosts.some((p) => p.includes('opkg initrc /opt/etc/init.d/rc.unslung') && p.includes('system configuration save')));
      }

      // offlineWinCmd live sshd(Key B) simulation: detects changed key under Continue, Enter default-Yes clears stale Key A & preserves port-22 canary
      await startSshd(port, keyBPath);
      const offWinKh = path.join(sshdTmp, 'offline_win', 'known_hosts');
      fs.mkdirSync(path.dirname(offWinKh), { recursive: true });
      fs.writeFileSync(offWinKh, `[127.0.0.1]:${port} ${keyAPub}\n127.0.0.1 ${keyAPub}\n`, { mode: 0o600 });
      const offProbe = runPs51Native('Continue', '/usr/bin/ssh', ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', '-o', 'NumberOfPasswordPrompts=0', '-o', 'StrictHostKeyChecking=accept-new', '-o', `UserKnownHostsFile=${offWinKh}`, 'root@127.0.0.1', 'true']);
      assert.match(offProbe.output, /REMOTE HOST IDENTIFICATION HAS CHANGED|Host key for .* has changed/i, 'offlineWinCmd pre-probe must catch real sshd key rotation');
      runPs51Native('Continue', '/usr/bin/ssh-keygen', ['-f', offWinKh, '-R', `[127.0.0.1]:${port}`]);
      runPs51Native('Continue', '/usr/bin/ssh', ['-p', String(port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', '-o', 'NumberOfPasswordPrompts=0', '-o', 'StrictHostKeyChecking=accept-new', '-o', `UserKnownHostsFile=${offWinKh}`, 'root@127.0.0.1', 'true']);
      const offWinAfter = fs.readFileSync(offWinKh, 'utf8');
      assert.ok(offWinAfter.includes(`[127.0.0.1]:${port} ${keyBPub}`) && !offWinAfter.includes(`[127.0.0.1]:${port} ${keyAPub}`), 'offlineWinCmd flow must replace Key A with Key B');
      assert.ok(offWinAfter.includes(`127.0.0.1 ${keyAPub}`), 'offlineWinCmd flow must preserve port-22 canary');
    } finally {
      await stopSshd();
      if (rciServer) await new Promise((r) => rciServer.close(r));
      fs.rmSync(sshdTmp, { recursive: true, force: true });
    }
  });

  test('j) Audit #257 (S1, S5, S6, N2, N3, N5-N10, N12, Nit 2-3) + Stage-0 (#260) & Readiness Checklist (#261) Regression Suite', async () => {
    const { cfg } = loadAegisCfg();
    const vlessNode = cfg.parseProxyUri(
      'vless://11111111-2222-4333-8444-555555555555@audit-reg.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=AuditPbk1234567890abcdef&sid=abcd&fp=chrome&sni=gateway.icloud.com#AuditReg',
    ).node;

    // 1. S1: Updater script validates directly with xray run -test / mihomo -t before xkeen fallback
    const updXray = cfg.buildXkeenFiles({ nodes: [vlessNode], lists: ['yandex'], act: 'direct', dom: true, ip: true, dns: 'cf' }).byName['aegis-xkeen-update.sh'];
    assert.ok(
      updXray.includes('XRAY_LOCATION_ASSET="$dir" "$xray_bin" run -test -confdir "$xray_cfg_dir"')
        && updXray.includes('CLASH_HOME_DIR="$mihomo_dir" SSL_CERT_FILE="$ca_file" "$mihomo_bin" -t -d "$mihomo_dir" -f "$mihomo_cfg"'),
      'S1: buildXkeenUpdaterScript must validate directly via xray run -test and mihomo -t',
    );
    assert.ok(
      updXray.indexOf('"$xray_bin" run -test') < updXray.indexOf('xkeen -xtest')
        && updXray.indexOf('"$mihomo_bin" -t') < updXray.indexOf('xkeen -mtest'),
      'S1: direct core binary checks must precede xkeen -xtest/-mtest fallback',
    );

    // 2. S5: Remote DNS IP / DoH host rules precede list rules across ALL builders in direct / proxy / block
    for (const act of ['direct', 'proxy', 'block']) {
      for (const dns of ['cf', 'gg']) {
        const wantIp = dns === 'cf' ? '1.1.1.1' : '8.8.8.8';
        const wantDoh = dns === 'cf' ? 'cloudflare-dns.com' : 'dns.google';
        const listTag = 'refilter';

        const xk = JSON.parse(cfg.buildXkeenFiles({ nodes: [vlessNode], lists: [listTag], act, dom: true, ip: true, dns }).byName['05_routing.json']).routing.rules;
        const xkDnsIdx = xk.findIndex((r) => Array.isArray(r.ip) && r.ip.includes(wantIp) && r.outboundTag === 'proxy');
        const xkListIdx = xk.findIndex((r) => (Array.isArray(r.domain) && r.domain.some((d) => d.includes(listTag))) || (Array.isArray(r.ip) && r.ip.some((i) => i.includes(listTag))));
        assert.ok(xkDnsIdx >= 0 && xkDnsIdx < xkListIdx, `S5 buildXkeenFiles(${act}/${dns}): ${wantIp}->proxy (${xkDnsIdx}) must precede ${listTag} (${xkListIdx})`);

        const ow = cfg.buildOpenWrtXrayFiles({ nodes: [vlessNode], lists: [listTag], act, dom: true, ip: true, dns }).config.routing.rules;
        const owDnsIdx = ow.findIndex((r) => Array.isArray(r.ip) && r.ip.includes(wantIp) && r.outboundTag === 'proxy');
        const owListIdx = ow.findIndex((r) => (Array.isArray(r.domain) && r.domain.some((d) => d.includes(listTag))) || (Array.isArray(r.ip) && r.ip.some((i) => i.includes(listTag))));
        assert.ok(owDnsIdx >= 0 && owDnsIdx < owListIdx, `S5 buildOpenWrtXrayFiles(${act}/${dns}): ${wantIp}->proxy must precede ${listTag}`);

        const xc = cfg.buildXrayClientConfig({ nodes: [vlessNode], lists: [listTag], act, dom: true, ip: true, dns }).config.routing.rules;
        const xcDnsIdx = xc.findIndex((r) => Array.isArray(r.ip) && r.ip.includes(wantIp) && r.outboundTag === 'proxy');
        const xcListIdx = xc.findIndex((r) => (Array.isArray(r.domain) && r.domain.some((d) => d.includes(listTag))) || (Array.isArray(r.ip) && r.ip.some((i) => i.includes(listTag))));
        assert.ok(xcDnsIdx >= 0 && xcDnsIdx < xcListIdx, `S5 buildXrayClientConfig(${act}/${dns}): ${wantIp}->proxy must precede ${listTag}`);

        const v2 = cfg.buildV2rayARules({ lists: [listTag], act, dom: true, ip: true, dns, mode: 'ext' }).content;
        const v2DnsIdx = v2.indexOf(`"${wantIp}/32"`);
        const v2ListIdx = v2.indexOf(`aegis-site.dat:${listTag}`);
        assert.ok(v2DnsIdx >= 0 && v2DnsIdx < v2ListIdx && v2.includes('-> proxy'), `S5 buildV2rayARules(${act}/${dns}): ${wantIp}/32 -> proxy must precede ${listTag}`);

        const mh = cfg.buildMihomoConfig({ flavor: 'client', nodes: [vlessNode], lists: ['geoblock', 'refilter'], act, dom: true, ip: true, dns }).config.rules;
        const mhIpIdx = mh.indexOf(`IP-CIDR,${wantIp}/32,PROXY,no-resolve`);
        const mhDohIdx = mh.indexOf(`DOMAIN,${wantDoh},PROXY`);
        const mhListIdx = mh.findIndex((r) => r.startsWith('RULE-SET,'));
        assert.ok(mhIpIdx >= 0 && mhIpIdx < mhListIdx && mhDohIdx >= 0 && mhDohIdx < mhListIdx, `S5 buildMihomoConfig(${act}/${dns}): ${wantIp} & ${wantDoh} PROXY must precede RULE-SET`);
      }
    }
    const srvGg = JSON.parse(cfg.buildServerRoutingFile({ lists: ['refilter'], dom: true, ip: true, dns: 'gg', outboundTag: 'blocked' }).content).routing.rules;
    assert.ok(
      Array.isArray(srvGg[0]?.ip) && srvGg[0].ip.includes('8.8.8.8') && srvGg[0].outboundTag === 'direct',
      `S5 buildServerRoutingFile(gg+refilter): 8.8.8.8->direct must precede blocked rules, got ${JSON.stringify(srvGg)}`,
    );

    // 3. N2, N3, #260, #261: Wrapper hardening, Dropbear fallback, Stage-0 flags, <3500 matrix, PS1 contract
    const os = cfg.buildXkeenOneshot({ nodes: [vlessNode], lists: ['yandex'], act: 'direct', dom: true, ip: true, dns: 'cf', routerHost: '192.168.10.1', routerPort: 222 });
    assert.ok(os.macosLinuxCmd.startsWith('HISTFILE=/dev/null; ('), 'N3: macosLinuxCmd must prefix HISTFILE=/dev/null;');
    assert.ok(os.offlineMacCmd.startsWith('HISTFILE=/dev/null; ('), 'N3: offlineMacCmd must prefix HISTFILE=/dev/null;');
    assert.ok(os.windowsPsCmd.includes("trap '':>$D/b.aegis;rm -rf $D'' 0 1 2 15;"), 'N3: windowsPsCmd remote trap must cover 0 1 2 15');
    assert.ok(os.offlineMacCmd.includes('ON_ROUTER=0') && os.offlineMacCmd.includes('USE_CM=0') && os.offlineMacCmd.includes('*[Dd]ropbear*'), 'N2: offlineMacCmd must include ON_ROUTER & Dropbear USE_CM fallback');
    assert.ok(os.offlineMacCmd.includes('{ : > "$F" 2>/dev/null || true; }') && os.offlineMacCmd.includes('EXIT HUP INT TERM; rc=0; sh \'$R\' || rc=\\$?'), 'N3: offlineMacCmd must zero-truncate local $F, trap signals on remote $R, and preserve exit code');
    assert.ok(os.offlineWinCmd.includes('[IO.File]::WriteAllBytes($F, [byte[]]@())') && os.offlineWinCmd.includes('EXIT HUP INT TERM; rc=0; sh \'$R\' || rc=`$?') && os.offlineWinCmd.includes('exit `$rc'), 'N3: offlineWinCmd must zero-truncate $F, trap signals on remote $R, and preserve exit code');
    assert.ok(os.macosLinuxCmd.includes('--verify-auth') && os.macosLinuxCmd.includes('--out-opkg-pass "$T/opw"') && os.macosLinuxCmd.includes('SSH_ASKPASS="$T/ap.sh"'), '#260: macosLinuxCmd must wire Stage-0 --verify-auth & SSH_ASKPASS');
    assert.ok(os.offlineMacCmd.includes('--verify-auth') && os.offlineMacCmd.includes('--out-opkg-pass "$T/opw"') && os.offlineMacCmd.includes('SSH_ASKPASS="$T/ap.sh"'), '#260: offlineMacCmd must wire Stage-0 --verify-auth & SSH_ASKPASS');

    // Worst-case windowsPsCmd length < 3500 across ALL 4 local URL modes (prod, local-shared, local-only-sh, local-split)
    const winLocalModes = [
      ['prod', {}],
      ['local-shared', { localSetupUrl: 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh', localPs1Url: 'http://127.0.0.1:8791/scripts/aegis-opkg-bootstrap.ps1' }],
      ['local-only-sh', { localSetupUrl: 'http://127.0.0.1:8791/scripts/aegis-xkeen-setup.sh' }],
      ['local-split', { localSetupUrl: 'http://127.0.0.1:8791/a/setup.sh', localPs1Url: 'http://127.0.0.1:8792/b/opkg.ps1' }],
    ];
    for (const [mName, extraUrl] of winLocalModes) {
      for (const core of ['xray', 'mihomo']) {
        for (const act of ['direct', 'proxy', 'block']) {
          for (const scope of ['device', 'all', 'policy']) {
            for (const lists of [['yandex', 'ru-services', 'vk', 'whitelist'], ['geoblock', 'refilter']]) {
              for (const host of ['a'.repeat(31) + '.' + 'b'.repeat(32), '2001:0db8:85a3:0000:0000:8a2e:0370:7334']) {
                const r = cfg.buildXkeenOneshot({ core, nodes: [vlessNode], lists, act, dom: true, ip: true, dns: 'cf', scope, routerHost: host, routerPort: 65535, ...extraUrl });
                const strippedLen = r.windowsPsCmd.replace(r.bundle.text.replace(/\n$/, ''), '').length;
                assert.ok(strippedLen < 3500, `windowsPsCmd (${mName}/${core}/${act}/${scope}/${host.length}) must be < 3500 chars, got ${strippedLen}`);
              }
            }
          }
        }
      }
    }

    // #281 #1, #3, #6, #282: Pure-ASCII PS1 SSH_ASKPASS (zero .cmd), normalizeRouterHost URL error, offlineWinCmd UTF-8, updater SIGHUP/nohup
    assert.ok(!os.windowsPsCmd.includes('.cmd') && !os.windowsPsCmd.includes('@type "%~dp0'), '#281 #1: windowsPsCmd must NOT use .cmd / @type "%~dp0');
    assert.ok(os.windowsPsCmd.includes('powershell.exe -NoP -Ep Bypass -File `"$T\\a.ps1`"') && os.windowsPsCmd.includes("AEGIS_AP_PW"), '#281 #1: windowsPsCmd must launch a.ps1 via powershell.exe with AEGIS_AP_PW');
    assert.ok(os.offlineWinCmd.includes('[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)'), '#281 #6: offlineWinCmd must set UTF-8 console OutputEncoding for PS 5.1');
    const updSrc = cfg.unpackXkeenBundle(os.bundle.text).payload.files['aegis-xkeen-update.sh'];
    assert.ok(updSrc.includes("trap '' HUP") && updSrc.includes('nohup env XKEEN_FOREGROUND=1 xkeen -restart'), '#282 W2.2: aegis-xkeen-update.sh must wrap xkeen -restart in trap HUP + nohup');
    for (const urlHost of ['http://192.168.10.1/', 'https://192.168.10.1:8443/', '192.168.10.1:222', '192.168.10.1/auth']) {
      const nr = cfg.normalizeRouterHost(urlHost);
      assert.equal(nr.ok, false, `#281 #3: normalizeRouterHost must reject ${urlHost}`);
      assert.ok(nr.error.includes('без http://, пути и порта') && !nr.error.includes('IPv6'), `#281 #3: ${urlHost} must show clear non-IPv6 error (got: ${nr.error})`);
    }

    // PS1 Stage-0 & #261 & #268 & #270 & #281 static contract
    const ps1Content = fs.readFileSync(ps1ScriptLocalPath, 'utf8');
    for (const needle of ['-VerifyAuth', '-OutPassFile', '-OutHostFile', '-OutPortFile', 'Get-DefaultIpv4Gateway', 'Порт 22 — это системная консоль Keenetic CLI', 'Вы ввели пароль от веб-панели роутера', 'Протокол IPv6 (ip6)', ',ip6,', 'перезагрузка роутера НЕ запускалась', '[{"parse":"components commit"}]', 'wget -qO /dev/null http://bin.entware.net/', 'password|\\u043f\\u0430\\u0440\\u043e\\u043b\\u044c', 'powershell.exe -NoP -Ep Bypass -File', 'AEGIS_AP_PW', 'Некорректный адрес -HostName', 'Некорректный порт -Port', 'Пароль не введён', '$ans.Trim() -match', '  [✓] Связь с роутером, прошивка NDMS и пароль веб-панели ... OK', '=== Чек-лист готовности (ШАГ 1/2) ===']) {
      const checkStr = needle.startsWith('-') ? '$' + needle.slice(1) : needle;
      assert.ok(ps1Content.includes(checkStr), `aegis-opkg-bootstrap.ps1 must contain "${checkStr}"`);
    }
    assert.ok(!ps1Content.includes('ap.cmd') && !ps1Content.includes('@type "%~dp0'), '#281 #1: aegis-opkg-bootstrap.ps1 must NOT use ap.cmd / @type "%~dp0');
    assert.ok(ps1Content.indexOf('Assert-RouterInternetOverSsh -UsePassword $true') < ps1Content.indexOf('Write-OutFileNoNewline -Path $OutPassFile'), '#281 #7: aegis-opkg-bootstrap.ps1 must write -OutPassFile only AFTER router internet check passes');
    assert.ok(!ps1Content.includes('[void]$parts.Add(\'{"parse":"components commit"}\')'), 'aegis-opkg-bootstrap.ps1 must NOT batch components commit with components install');
    assert.ok(!ps1Content.includes('wget -q -T 8 --spider'), 'aegis-opkg-bootstrap.ps1 must NOT use --spider with BusyBox wget');
    assert.ok(os.offlineMacCmd.includes('command -v setsid >/dev/null 2>&1 && _UP_PFX="setsid"'), '#270: offlineMacCmd must wrap initial ControlMaster upload in setsid when OPKG password file is present');

    // 4. N12 & cache-buster in index.html
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(html.includes('(из списков рунета GitHub и Telegram исключены всегда)'), 'N12: index.html lead copy must scope GitHub/Telegram exclusion to Runet lists');
    assert.ok(html.includes('aegis.css?v=20270102b') && html.includes('configurator.js?v=20270102b') && html.includes('app.js?v=20270102b'), 'index.html must bump cache-buster to ?v=20270102b');

    // 5. DOM regression checks: S5, S6, N5, N6, N7, N8, N9, N10, Nit 2, Nit 3, #260 copy
    const stats6 = makeStatsFixture();
    stats6.lists.geoblock = {
      title: 'Популярные сервисы и ИИ',
      kind: 'bypass',
      whole: 0,
      point: 589,
      v4: 923,
      v6: 4,
      domains: 1442,
      sites: [],
      outside: [],
    };
    stats6.lists.refilter = {
      title: 'Расширенный список (Re:filter)',
      kind: 'bypass',
      whole: 0,
      point: 20895,
      v4: 25258,
      v6: 0,
      domains: 74996,
      sites: [],
      outside: [],
    };
    const env = createSandbox({ stats: stats6 });
    try {
      await flush();

      // S6: xray & openwrt-xray rules mode (ext & inline x direct / proxy / block)
      for (const appKey of ['xray', 'openwrt-xray']) {
        selectApp(env, appKey, { plat: appKey === 'xray' ? 'windows' : 'router' });
        if (appKey === 'openwrt-xray') {
          const rulesBtn = env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="rules"]');
          assert.ok(rulesBtn, 'openwrt-xray must have rules mode toggle');
          rulesBtn.click();
          await flush();
        }
        // ext + proxy
        selectXrayMode(env, 'ext');
        setDomIp(env, true, true);
        selectDns(env, 'cf');
        setLists(env, ['geoblock']);
        selectAction(env, 'proxy');
        await flush();
        const extProxyText = env.$('out').textContent;
        assert.ok(extProxyText.includes('"77.88.8.8"') && extProxyText.includes('"outboundTag":"direct"'), `S6 ${appKey} ext+proxy must include RU_DNS->direct (got: ${extProxyText.slice(0, 300)})`);
        assert.ok(extProxyText.includes('"1.1.1.1"') && extProxyText.includes('"outboundTag":"proxy"'), `S6 ${appKey} ext+proxy must include d.v4->proxy`);
        assert.ok(extProxyText.includes('"network":"tcp,udp","outboundTag":"direct"'), `S6 ${appKey} ext+proxy must include catch-all direct`);

        // ext + direct -> skipFallback: true & [RU_DNS[0]] -> direct & d.v4 -> proxy
        setLists(env, ['yandex']);
        selectAction(env, 'direct');
        await flush();
        const extDirectText = env.$('out').textContent;
        assert.ok(extDirectText.includes('"skipFallback": true'), `S6 ${appKey} ext+direct xrayDnsJson must include skipFallback: true`);
        assert.ok(extDirectText.includes('{"type":"field","ip":["77.88.8.8"],"outboundTag":"direct"}'), `S6 ${appKey} ext+direct must include [77.88.8.8]->direct`);
        assert.ok(extDirectText.includes('{"type":"field","ip":["1.1.1.1","1.0.0.1"],"outboundTag":"proxy"}'), `S6 ${appKey} ext+direct must include d.v4->proxy`);

        // inline + proxy -> RU_DNS->direct, d.v4->proxy, catch-all direct, kv shows 77.88.8.8 (aligned with xrayDnsJson)
        selectXrayMode(env, 'inline');
        setLists(env, ['geoblock']);
        selectAction(env, 'proxy');
        await flush(16);
        const inlProxyText = env.$('out').textContent;
        assert.ok(inlProxyText.includes('"network":"tcp,udp","outboundTag":"direct"'), `S6 ${appKey} inline+proxy must append catch-all direct`);
        assert.ok(inlProxyText.includes('"77.88.8.8","77.88.8.1"') && inlProxyText.includes('Прямой DNS (напрямую)'), `S6 ${appKey} inline+proxy kv & xrayDnsJson must align on direct 77.88.8.8`);
        assert.ok(inlProxyText.includes('Раздельный DNS по доменам через ext:aegis-site.dat:*'), `S6 ${appKey} inline must show aligned split-DNS note`);
        selectXrayMode(env, 'ext');
      }

      // S5 & N5: Standalone Mihomo mihomoYaml in rules mode (proxy, direct, block)
      selectApp(env, 'mihomo', { plat: 'windows' });
      const mhRulesBtn = env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="rules"]');
      assert.ok(mhRulesBtn, 'mihomo must have rules mode toggle');
      mhRulesBtn.click();
      await flush();
      setLists(env, ['geoblock']);
      selectAction(env, 'proxy');
      selectDns(env, 'cf');
      setDomIp(env, true, true);
      await flush();
      const mhProxyYaml = env.$('out').textContent;
      assert.ok(mhProxyYaml.includes('IP-CIDR,77.88.8.8/32,DIRECT,no-resolve') && mhProxyYaml.includes('IP-CIDR,77.88.8.1/32,DIRECT,no-resolve'), 'N5: mihomoYaml proxy must emit RU_DNS DIRECT rules');
      assert.ok(mhProxyYaml.indexOf('DOMAIN,cloudflare-dns.com,PROXY') < mhProxyYaml.indexOf('RULE-SET,'), 'S5: mihomoYaml proxy must put cloudflare-dns.com PROXY before RULE-SET');
      selectAction(env, 'block');
      await flush();
      const mhBlockYaml = env.$('out').textContent;
      assert.ok(mhBlockYaml.includes('DOMAIN,cloudflare-dns.com,PROXY') && mhBlockYaml.indexOf('DOMAIN,cloudflare-dns.com,PROXY') < mhBlockYaml.indexOf('RULE-SET,'), 'S5: mihomoYaml block must put cloudflare-dns.com PROXY before REJECT RULE-SET');

      // S5: 3xui & xray-s server snippets emit remote DNS -> direct before blocked
      selectApp(env, '3xui');
      setLists(env, ['refilter']);
      selectDns(env, 'gg');
      await flush();
      const xuiTxt = env.$('out').textContent;
      assert.ok(xuiTxt.indexOf('{"type":"field","ip":["8.8.8.8","8.8.4.4"],"outboundTag":"direct"}') < xuiTxt.indexOf('"outboundTag":"blocked"'), 'S5: 3xui snippet must put 8.8.8.8/8.8.4.4->direct before blocked');

      // N6: v2raya in SPLIT_DNS_APPS + act='proxy' & dom=false shows direct Яндекс 77.88.8.8
      selectApp(env, 'v2raya', { plat: 'router' });
      setLists(env, ['geoblock']);
      selectAction(env, 'proxy');
      selectDns(env, 'cf');
      setDomIp(env, true, true);
      await flush();
      assert.ok(env.$('flow').textContent.includes('1.1.1.1 (в туннеле)') && env.$('flow').textContent.includes('Яндекс 77.88.8.8'), 'N6: v2raya proxy+dom=true must show split DNS in #flow');
      setDomIp(env, false, true);
      await flush();
      assert.ok(env.$('flow').textContent.includes('Яндекс 77.88.8.8') && !env.$('flow').textContent.includes('1.1.1.1 (в туннеле)'), 'N6: v2raya proxy+dom=false must show direct Яндекс 77.88.8.8');
      selectApp(env, 'xkeen', { plat: 'router' });
      setDomIp(env, false, true);
      await flush();
      assert.ok(env.$('flow').textContent.includes('Яндекс 77.88.8.8') && !env.$('flow').textContent.includes('1.1.1.1 (в туннеле)'), 'N6: xkeen proxy+dom=false must show direct Яндекс 77.88.8.8');
      setDomIp(env, true, true);

      // N7: #lookup in runet mode lazy-loads refilter on 0-hit miss instead of false "Нет ни в одном списке Aegis"
      selectApp(env, 'xray', { plat: 'windows' });
      selectXrayMode(env, 'ext');
      setLists(env, ['yandex']);
      selectAction(env, 'direct');
      await flush();
      const rfLookup = await runLookupQuery(env, 'blocked-refilter.example');
      assert.ok(rfLookup.textContent.includes('Расширенный список (Re:filter)') && !rfLookup.textContent.includes('Нет ни в одном списке Aegis'), 'N7: #lookup in runet mode must lazy-load refilter and match blocked-refilter.example');

      // N8: #lookup verdict for amnezia on IPv6 and wg compact on point /32 IP
      selectApp(env, 'amnezia', { plat: 'windows' });
      setLists(env, ['yandex']);
      selectAction(env, 'direct');
      await flush();
      const amnV6 = await runLookupQuery(env, '2a02:6b8::1');
      assert.ok(amnV6.querySelector('.ae-verdict')?.textContent.includes('только IPv4') && !/пойдёт напрямую/i.test(amnV6.querySelector('.ae-verdict')?.textContent || ''), 'N8: amnezia IPv6 must NOT claim direct routing and must explain IPv4-only');

      selectApp(env, 'wg', { plat: 'windows' });
      setLists(env, ['yandex']);
      selectAction(env, 'direct');
      // Ensure compact variant is active
      const wgBtns = env.$('extra').querySelectorAll('[aria-labelledby="seg-wg"] button');
      const compactBtn = wgBtns.find((b) => b.dataset.v === 'compact');
      if (compactBtn) compactBtn.click();
      await flush();
      const wgPoint = await runLookupQuery(env, '77.88.55.242');
      assert.ok(wgPoint.querySelector('.ae-verdict')?.textContent.includes('точечные адреса') && !/пойдёт напрямую/i.test(wgPoint.querySelector('.ae-verdict')?.textContent || ''), 'N8: wg compact on /32 point IP 77.88.55.242 must NOT claim direct routing');

      // Nit 3: WireGuard mergeWireGuardConf in proxy mode on Linux/router does NOT emit PostUp warning
      selectApp(env, 'wg', { plat: 'linux' });
      setLists(env, ['geoblock']);
      selectAction(env, 'proxy');
      await flush(12);
      const wgTa = env.$('out').querySelector('textarea');
      if (wgTa) {
        wgTa.value = '[Interface]\nPrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\nAddress = 10.0.0.2/32\n\n[Peer]\nPublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=\nEndpoint = 203.0.113.10:51820\nAllowedIPs = 0.0.0.0/0\n';
        wgTa.dispatchEvent({ type: 'input' });
        await flush(12);
        assert.ok(!env.$('out').textContent.includes('добавьте статический маршрут'), 'Nit 3: WG proxy mode on Linux must NOT emit contradictory PostUp static-route warning');
      }

      // N9, N10, Nit 2, #260 copy on XKeen Lazy Mode
      selectApp(env, 'xkeen', { plat: 'router' });
      setLists(env, ['vk']);
      selectAction(env, 'direct');
      await flush();
      const xkTa = env.$('cfg-keys');
      xkTa.value = 'vless://11111111-2222-4333-8444-555555555555@audit-reg.example.com:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=AuditPbk1234567890abcdef&sid=abcd&fp=chrome&sni=gateway.icloud.com#AuditReg';
      xkTa.dispatchEvent({ type: 'input' });
      await flush();
      // Select Windows tab & set custom host/port
      const osSegBtns = env.$('out').querySelectorAll('.ae-cfg__subopt button');
      const winTabBtn = osSegBtns.find((b) => /Windows/i.test(b.textContent));
      if (winTabBtn) winTabBtn.click();
      await flush();
      const hostIn = env.$('cfg-xk-host');
      const portIn = env.$('cfg-xk-port');
      if (hostIn && portIn) {
        hostIn.value = '192.168.10.1';
        hostIn.dispatchEvent({ type: 'input' });
        portIn.value = '2222';
        portIn.dispatchEvent({ type: 'input' });
        await flush();
      }
      const xkWinTxt = env.$('out').textContent;
      assert.ok(xkWinTxt.includes('Windows (PowerShell):') && !xkWinTxt.includes('PowerShell / cmd'), 'N9: offline Windows label must say Windows (PowerShell):, not cmd');
      assert.ok(xkWinTxt.includes('OPKG и SSH (порт 2222) должны быть уже включены'), 'N9: offline Windows details must note OPKG/SSH prerequisite with actual port');
      assert.ok(xkWinTxt.includes('ssh -p 2222 root@192.168.10.1 aegis-xkeen-diag') && xkWinTxt.includes('ssh -p 2222 root@192.168.10.1 aegis-xkeen-rollback'), 'N10: PC Details #3 must render ssh -p <port> root@<host> aegis-xkeen-diag/rollback');
      assert.ok(xkWinTxt.includes('сначала скрипт проверит пароли роутера (admin) и SSH/OPKG'), '#260: step 1 hint must mention upfront password check');
      assert.ok(xkWinTxt.includes('сверит VPN-туннель с этого ПК') && !xkWinTxt.includes('сверит VPN + Рунет'), 'Nit 2: vk-only direct must NOT claim VPN + Рунет check');

      // Switch to SSH tab -> Details #3 shows (в SSH роутера) and offline shows Windows (PowerShell, с ПК):
      const sshTabBtn = env.$('out').querySelectorAll('.ae-cfg__subopt button').find((b) => /Уже в SSH/i.test(b.textContent));
      if (sshTabBtn) sshTabBtn.click();
      await flush();
      const xkSshTxt = env.$('out').textContent;
      assert.ok(xkSshTxt.includes('Windows (PowerShell, с ПК):') && xkSshTxt.includes('(в SSH роутера):'), 'N9/N10: SSH tab must show Windows (PowerShell, с ПК): and (в SSH роутера):');
      assert.ok(xkSshTxt.includes('модули Netfilter и IPv6'), '#281 #9: Direct-SSH tab prereq must mention Netfilter and IPv6');
      const appSrcCheck = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
      assert.ok(appSrcCheck.includes("active.id === 'cfg-xk-host' || active.id === 'cfg-xk-port'"), '#281 #11: loadStats() focus restore must include cfg-xk-host and cfg-xk-port');
    } finally {
      env.cleanup();
    }
  });

  test('k) Lazy mode branding, consent-gated .cmd/.sh file launchers, POSIX live self-delete/preserve tests & Windows polyglot invariants', async () => {
    const VLESS_KEY = 'vless://11111111-2222-4333-8444-555555555555@lazy-file.example.net:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=LazyFilePbk0123456789ABCDEF&sid=beef&fp=chrome&sni=gateway.icloud.com#LazyFile';
    const HY2_KEY = 'hy2://LazyHy2Pass99@lazy-hy2.example.net:8443/?sni=lazy-hy2.example.net&obfs=salamander&obfs-password=LazyObfs77#LazyHY2';
    const pin = AegisCfg.getXkeenSetupPin();

    // 1. CSS rule order: .ae-cfg__lazy-dl must come after .ga-btn--tertiary with flex: 1 1 170px
    const cssText = fs.readFileSync(path.join(ROOT, 'aegis.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const idxTert = cssText.indexOf('.ae-cfg__lazy-acts > .ga-btn--tertiary');
    const idxDl = cssText.indexOf('.ae-cfg__lazy-acts > .ae-cfg__lazy-dl');
    assert.ok(idxTert > 0 && idxDl > idxTert, 'aegis.css must place .ae-cfg__lazy-acts > .ae-cfg__lazy-dl after .ga-btn--tertiary');
    assert.match(cssText, /\.ae-cfg__lazy-acts\s*>\s*\.ae-cfg__lazy-dl\s*\{[^}]*flex\s*:\s*1\s+1\s+170px/i);

    // 2. Unit checks across cores (xray / mihomo) and actions (direct / proxy / block)
    const vlessNode = AegisCfg.extractInputs(VLESS_KEY).nodes[0];
    const hy2Node = AegisCfg.extractInputs(HY2_KEY).nodes[0];

    const badRes = AegisCfg.buildXkeenOneshot({ nodes: [vlessNode], lists: ['yandex'], routerHost: 'bad host;rm' });
    assert.equal(badRes.ok, false);
    assert.equal(typeof badRes.buildLazyLauncherFile, 'function');
    assert.equal(badRes.buildLazyLauncherFile('mac'), null);
    assert.equal(badRes.buildLazyLauncherFile('win'), null);
    const emptyMhRes = AegisCfg.buildXkeenOneshot({ core: 'mihomo', nodes: [], subs: [], lists: ['yandex'] });
    assert.equal(emptyMhRes.ok, false);
    assert.equal(emptyMhRes.buildLazyLauncherFile('ssh'), null);

    for (const core of ['xray', 'mihomo']) {
      const node = core === 'mihomo' ? hy2Node : vlessNode;
      for (const act of ['direct', 'proxy', 'block']) {
        const res = AegisCfg.buildXkeenOneshot({
          core,
          nodes: [node],
          lists: act === 'proxy' ? ['geoblock'] : ['yandex', 'vk'],
          act,
          dom: true,
          ip: true,
          dns: 'cf',
          scope: 'device',
          routerHost: '192.168.10.1',
          routerPort: 222,
        });
        assert.equal(res.ok, true, `buildXkeenOneshot(${core}/${act}) must succeed`);
        assert.equal(res.buildLazyLauncherFile('unknown'), null);

        // windowsPsCmd itself remains untouched & < 3500 without bundle
        const winLen = res.windowsPsCmd.replace(res.bundle.text.replace(/\n$/, ''), '').length;
        assert.ok(winLen < 3500, `windowsPsCmd (${core}/${act}) must stay < 3500 (got ${winLen})`);
        assert.ok(!res.windowsPsCmd.includes('$aegisState'), 'windowsPsCmd must not be mutated by launcher builder');

        // Windows polyglot .cmd invariants
        const winFile = res.buildLazyLauncherFile('win');
        assert.ok(winFile && winFile.filename === 'install-aegis-xkeen.cmd');
        assert.equal(winFile.mime, 'application/x-bat;charset=utf-8');
        assert.notEqual(winFile.content.charCodeAt(0), 0xfeff, '.cmd must NOT have UTF-8 BOM');
        assert.ok(winFile.content.includes('\r\n'), '.cmd must use CRLF line endings');
        assert.equal(winFile.content.replace(/\r\n/g, '').includes('\n'), false, '.cmd must have zero bare LF');

        const cmdLines = winFile.content.split('\r\n');
        const markerIdx = cmdLines.indexOf('#__AEGIS_PS1__');
        assert.ok(markerIdx >= 4 && markerIdx <= 6, `Expected #__AEGIS_PS1__ around line 5-6, got index ${markerIdx}`);
        const batchHeader = cmdLines.slice(0, markerIdx).join('\n');
        assert.match(batchHeader, /^[\x00-\x7f]*$/, '.cmd batch header before #__AEGIS_PS1__ must be pure 7-bit ASCII');
        assert.ok(!batchHeader.includes('#__AEGIS_PS1__'), 'Batch header must not literally embed #__AEGIS_PS1__ (self-match bug)');
        assert.ok(batchHeader.includes('set "AEGIS_SELF=%~f0"'), '.cmd must capture %~f0 into AEGIS_SELF');
        assert.ok(
          batchHeader.includes('(if errorlevel 0 if not errorlevel 1 (del /f /q "%~f0" >nul 2>&1 & exit /b 0)) & (if errorlevel 22 if not errorlevel 23 exit /b 0) & exit /b'),
          '.cmd must use exact zero-only errorlevel gate (no negative-exit deletion, preserves RC=20/errors)',
        );
        assert.ok(!/if errorlevel 1 \(exit \/b 1\) else \(del/i.test(batchHeader), '.cmd must NOT use buggy if errorlevel 1 else del');
        assert.ok(!/%ERRORLEVEL%/i.test(batchHeader) && !/EnableDelayedExpansion/i.test(batchHeader), '.cmd must avoid %ERRORLEVEL% and EnableDelayedExpansion');

        const psPart = cmdLines.slice(markerIdx + 1).join('\n');
        assert.ok(psPart.includes('# AEGIS_LAZY_LAUNCHER_V1'), '.cmd PS body must carry launcher marker');
        assert.ok(psPart.includes('$aegisState.done=1') && psPart.includes('$aegisState.manual=1'), '.cmd PS body must track done/manual states');
        assert.ok(psPart.includes('$aegisWiped = $true') && psPart.includes('$aegisExit = 22'), '.cmd PS body must gate exit 0 on successful wipe and return 22 when un-wiped');
        assert.ok(psPart.includes('ReparsePoint') && psPart.includes('AEGIS_NO_PAUSE'), '.cmd PS body must guard symlinks and support AEGIS_NO_PAUSE');
        assert.ok(/^'@$/m.test(psPart), '.cmd here-string terminator must sit at column 0');
        assert.ok(psPart.includes(pin.sha256) && psPart.includes(pin.ps1Sha256), '.cmd must preserve pinned SHA-256 hashes');
        assert.equal(AegisCfg.unpackXkeenBundle(psPart).ok, true, `.cmd (${core}/${act}) must embed valid bundle`);

        // POSIX .sh launchers (mac & ssh)
        for (const [osKey, expectedName] of [['mac', 'install-aegis-xkeen.sh'], ['ssh', 'install-aegis-xkeen-router.sh']]) {
          const shFile = res.buildLazyLauncherFile(osKey);
          assert.ok(shFile && shFile.filename === expectedName);
          assert.equal(shFile.mime, 'text/x-shellscript;charset=utf-8');
          assert.ok(shFile.content.startsWith('#!/bin/sh\n# AEGIS_LAZY_LAUNCHER_V1\n'));
          assert.equal(shFile.content.includes('\r'), false, `${expectedName} must use LF line endings`);
          assert.equal(shFile.content.includes('export AEGIS_DONE_MARK'), false, `${expectedName} must keep AEGIS_DONE_MARK unexported`);
          assert.ok(shFile.content.includes('mkdir -m 700 "$_d"') && !shFile.content.includes('mkdir -p "$_d"'), `${expectedName} fallback must use atomic mkdir -m 700 without -p`);
          assertPosixSyntaxOk(shFile.content, `${core}/${act}/${expectedName}`);
          assert.equal(AegisCfg.unpackXkeenBundle(shFile.content).ok, true, `${expectedName} (${core}/${act}) must embed valid bundle`);
        }
      }
    }

    // 3. Live /bin/sh execution tests of install-aegis-xkeen.sh & install-aegis-xkeen-router.sh
    // Proves: self-scrubs & deletes on full commit (RC=0 + AEGIS_DONE_MARK); preserves file on RC=20 (manual policy), RC=1 (failure), and non-matching filename / symlink!
    const liveOneshot = AegisCfg.buildXkeenOneshot({
      core: 'xray',
      nodes: [vlessNode],
      lists: ['yandex', 'vk'],
      act: 'direct',
      dom: true,
      ip: true,
      dns: 'cf',
      scope: 'device',
      routerHost: '192.168.10.1',
      routerPort: 222,
    });
    const macLauncher = liveOneshot.buildLazyLauncherFile('mac');
    const routerLauncher = liveOneshot.buildLazyLauncherFile('ssh');

    function runLauncherScenario(launcherObj, scenario, opts = {}) {
      const { fileOverrideName = null, viaSymlink = false, readOnly = false, forceOnRouter = false, failMktempAndFallback = false } = opts;
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-lazy-sh-'));
      try {
        const binDir = path.join(tmp, 'bin');
        const dmParent = path.join(tmp, 'dm');
        const runDir = path.join(tmp, 'run');
        fs.mkdirSync(binDir);
        fs.mkdirSync(dmParent);
        fs.mkdirSync(runDir);

        // Redirect mktemp -d /tmp/aegis-dm.* into dmParent so dmLeft cleanup assertion is genuinely exercised
        const realMktemp = cp.spawnSync('which', ['mktemp'], { encoding: 'utf8' }).stdout.trim() || '/usr/bin/mktemp';
        fs.writeFileSync(
          path.join(binDir, 'mktemp'),
          failMktempAndFallback
            ? `#!/bin/sh
case "$*" in
  *aegis-dm*|*adm.*) exit 1 ;;
esac
exec "${realMktemp}" "$@"
`
            : `#!/bin/sh
case "$*" in
  *aegis-dm*) exec "${realMktemp}" -d "${dmParent}/adm.XXXXXX" ;;
esac
exec "${realMktemp}" "$@"
`,
          { mode: 0o755 },
        );

        if (failMktempAndFallback) {
          const realMkdir = cp.spawnSync('which', ['mkdir'], { encoding: 'utf8' }).stdout.trim() || '/bin/mkdir';
          fs.writeFileSync(
            path.join(binDir, 'mkdir'),
            `#!/bin/sh
case "$*" in
  */tmp/.aegis-dm.*) exit 1 ;;
esac
exec "${realMkdir}" "$@"
`,
            { mode: 0o755 },
          );
        }

        // Mock curl: returns local setup script (matches pin.sha256!) + deterministic checks
        fs.writeFileSync(
          path.join(binDir, 'curl'),
          `#!/bin/sh
_out=""
_url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) _out="$2"; shift ;;
    -w|--max-time|--proto) shift ;;
    http://*|https://*) _url="$1" ;;
  esac
  shift
done
case "$_url" in
  *aegis-xkeen-setup.sh) cp "${setupScriptLocalPath}" "$_out"; exit 0 ;;
  https://icanhazip.com) printf '198.51.100.10\\n'; exit 0 ;;
  https://cloudflare.com/cdn-cgi/trace) printf 'fl=m\\nip=%s\\nwarp=off\\n' "${scenario === 'fail' ? '198.51.100.10' : '203.0.113.55'}"; exit 0 ;;
  https://yandex.ru/internet) printf '{"ipv4":{"value":"198.51.100.10"}}\\n'; exit 0 ;;
  https://ya.ru) exit 0 ;;
esac
exit 0
`,
          { mode: 0o755 },
        );
        fs.writeFileSync(path.join(binDir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

        fs.writeFileSync(
          path.join(binDir, 'sh'),
          `#!/bin/sh
case "\${1:-}" in
  */s.sh|*/.aegis-s.*.sh)
    case "\${2:-}" in
      --pc-bootstrap-opkg) exit 0 ;;
      --lazy)
        case "${scenario}" in
          commit) exit 0 ;;
          manual20) echo "__AEGIS_POLICY_MANUAL__"; exit 20 ;;
          fail) exit 1 ;;
        esac
        ;;
    esac
    ;;
esac
exec /bin/sh "$@"
`,
          { mode: 0o755 },
        );

        fs.writeFileSync(
          path.join(binDir, 'ssh'),
          `#!/bin/sh
if [ "\${1:-}" = "-V" ]; then
  echo "OpenSSH_9.0p1" >&2
  exit 0
fi
if [ "\${1:-}" = "-O" ]; then
  exit 0
fi
_cmd=""
for _a in "$@"; do _cmd="$_a"; done
case "$_cmd" in
  *--stage1*)
    case "${scenario}" in
      commit|commitFail|fail)
        printf '__AEGIS_WAN_IP__=198.51.100.10\\n__AEGIS_VPN_IP__=203.0.113.55\\n__AEGIS_STAGE1_OK__\\n'
        exit 0
        ;;
      manual20)
        printf '__AEGIS_POLICY_MANUAL__\\n'
        exit 20
        ;;
    esac
    ;;
  *--commit*)
    [ "${scenario}" = "commitFail" ] && exit 1
    exit 0
    ;;
  *--abort*) exit 0 ;;
esac
exit 0
`,
          { mode: 0o755 },
        );

        // Mock opkg & sha256sum for routerLauncher path
        fs.writeFileSync(path.join(binDir, 'opkg'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
        const realShasum = cp.spawnSync('which', ['shasum'], { encoding: 'utf8' }).stdout.trim() || '/usr/bin/shasum';
        fs.writeFileSync(path.join(binDir, 'sha256sum'), `#!/bin/sh\nexec "${realShasum}" -a 256 "$@"\n`, { mode: 0o755 });

        const targetPath = path.join(runDir, fileOverrideName || launcherObj.filename);
        fs.writeFileSync(targetPath, launcherObj.content, { mode: readOnly ? 0o400 : 0o700 });
        if (readOnly) fs.chmodSync(runDir, 0o500);
        let runTarget = targetPath;
        if (viaSymlink) {
          runTarget = path.join(runDir, launcherObj.filename);
          fs.symlinkSync(targetPath, runTarget);
        }

        const envVars = {
          ...process.env,
          PATH: `${binDir}:${process.env.PATH}`,
          TMPDIR: dmParent,
        };
        if (forceOnRouter) envVars.AEGIS_FORCE_ON_ROUTER = '1';

        const r = cp.spawnSync('/bin/sh', [runTarget], {
          cwd: runDir,
          encoding: 'utf8',
          env: envVars,
          timeout: 15000,
        });
        if (readOnly) {
          fs.chmodSync(runDir, 0o700);
          if (fs.existsSync(targetPath)) fs.chmodSync(targetPath, 0o600);
        }
        return {
          status: r.status,
          stdout: r.stdout,
          stderr: r.stderr,
          targetExists: fs.existsSync(targetPath),
          targetContent: fs.existsSync(targetPath) ? fs.readFileSync(targetPath, 'utf8') : '',
          dmLeft: fs.readdirSync(dmParent).filter((n) => n.startsWith('adm.')),
        };
      } finally {
        try { fs.chmodSync(path.join(tmp, 'run'), 0o700); } catch {}
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }

    // 3a. macLauncher: full commit -> exit 0 + self-deleted + dmLeft cleaned
    const macCommit = runLauncherScenario(macLauncher, 'commit');
    assert.equal(macCommit.status, 0, `macLauncher commit must exit 0 (stderr: ${macCommit.stderr})`);
    assert.equal(macCommit.targetExists, false, 'macLauncher must scrub and self-delete on full commit');
    assert.deepEqual(macCommit.dmLeft, [], 'macLauncher must clean AEGIS_DM_DIR on exit');
    assert.ok(macCommit.stdout.includes('очищен и удалён'));

    // 3b. macLauncher: RC=20 manual policy -> exit 0 + file PRESERVED intact
    const macManual = runLauncherScenario(macLauncher, 'manual20');
    assert.equal(macManual.status, 0, `macLauncher manual20 must exit 0 (stderr: ${macManual.stderr})`);
    assert.equal(macManual.targetExists, true, 'macLauncher must preserve file when manual policy (RC=20) is required');
    assert.equal(macManual.targetContent, macLauncher.content, 'Preserved macLauncher must remain unmodified');
    assert.deepEqual(macManual.dmLeft, []);

    // 3c. macLauncher: verification rollback fail & --commit fail -> non-zero + file PRESERVED intact
    const macFail = runLauncherScenario(macLauncher, 'fail');
    assert.notEqual(macFail.status, 0, 'macLauncher fail must exit non-zero');
    assert.equal(macFail.targetExists, true, 'macLauncher must preserve file on failure/rollback');
    assert.equal(macFail.targetContent, macLauncher.content);
    assert.deepEqual(macFail.dmLeft, []);

    const macCommitFail = runLauncherScenario(macLauncher, 'commitFail');
    assert.notEqual(macCommitFail.status, 0, 'macLauncher --commit failure must exit non-zero');
    assert.equal(macCommitFail.targetExists, true, 'macLauncher must preserve file when --commit fails');
    assert.equal(macCommitFail.targetContent, macLauncher.content);

    // 3d. macLauncher: renamed non-matching file, symlink, read-only dir & failed mktemp -> fail-closed (never silently deleted / never false-positive)
    const macRenamed = runLauncherScenario(macLauncher, 'commit', { fileOverrideName: 'custom-keep.sh' });
    assert.equal(macRenamed.status, 0);
    assert.equal(macRenamed.targetExists, true, 'Launcher must not delete file with non-matching basename');
    assert.ok(!macRenamed.stdout.includes('очищен и удалён') && macRenamed.stderr.includes('удалите его вручную'));

    const macSymlink = runLauncherScenario(macLauncher, 'commit', { fileOverrideName: 'real-target.sh', viaSymlink: true });
    assert.equal(macSymlink.status, 0);
    assert.equal(macSymlink.targetExists, true, 'Launcher must never follow/delete symlink target');

    const macReadOnly = runLauncherScenario(macLauncher, 'commit', { readOnly: true });
    assert.equal(macReadOnly.status, 0);
    assert.equal(macReadOnly.targetExists, true, 'Read-only file cannot be deleted');
    assert.ok(!macReadOnly.stdout.includes('очищен и удалён'), 'Read-only failure must NOT claim file was scrubbed and deleted');
    assert.ok(macReadOnly.stderr.includes('Не удалось очистить/удалить'), 'Read-only failure must warn user to delete manually');

    const macNoDm = runLauncherScenario(macLauncher, 'commit', { failMktempAndFallback: true });
    assert.equal(macNoDm.status, 0);
    assert.equal(macNoDm.targetExists, true, 'When AEGIS_DM_DIR cannot be created, launcher must fail closed (never write /ok or delete)');

    // 3e. macLauncher with AEGIS_FORCE_ON_ROUTER=1: commit deletes, manual20 exits 20 & preserves, fail exits 1 & preserves
    const macOnRtrCommit = runLauncherScenario(macLauncher, 'commit', { forceOnRouter: true });
    assert.equal(macOnRtrCommit.status, 0);
    assert.equal(macOnRtrCommit.targetExists, false, 'AEGIS_FORCE_ON_ROUTER=1 commit must self-delete');
    const macOnRtrManual = runLauncherScenario(macLauncher, 'manual20', { forceOnRouter: true });
    assert.equal(macOnRtrManual.status, 20);
    assert.equal(macOnRtrManual.targetExists, true, 'AEGIS_FORCE_ON_ROUTER=1 manual20 must preserve file');
    const macOnRtrFail = runLauncherScenario(macLauncher, 'fail', { forceOnRouter: true });
    assert.equal(macOnRtrFail.status, 1);
    assert.equal(macOnRtrFail.targetExists, true, 'AEGIS_FORCE_ON_ROUTER=1 fail must preserve file');

    // 3f. routerLauncher: commit -> self-delete; manual20 (exit 20) -> preserved; fail (exit 1) -> preserved
    const rtrCommit = runLauncherScenario(routerLauncher, 'commit');
    assert.equal(rtrCommit.status, 0, `routerLauncher commit must exit 0 (stderr: ${rtrCommit.stderr})`);
    assert.equal(rtrCommit.targetExists, false, 'routerLauncher must self-delete on full commit');
    assert.deepEqual(rtrCommit.dmLeft, []);

    const rtrManual = runLauncherScenario(routerLauncher, 'manual20');
    assert.equal(rtrManual.status, 20, `routerLauncher manual20 must exit 20 (stderr: ${rtrManual.stderr})`);
    assert.equal(rtrManual.targetExists, true, 'routerLauncher must preserve file on RC=20');
    assert.equal(rtrManual.targetContent, routerLauncher.content);
    assert.deepEqual(rtrManual.dmLeft, []);

    const rtrFail = runLauncherScenario(routerLauncher, 'fail');
    assert.equal(rtrFail.status, 1, 'routerLauncher fail must exit 1');
    assert.equal(rtrFail.targetExists, true, 'routerLauncher must preserve file on error');
    assert.deepEqual(rtrFail.dmLeft, []);

    // 4. DOM verification: Lazy mode naming, consent-gated #cfg-xk-dl-lazy, manual preview without ungated copy button
    const env = createSandbox({ hash: '#fe' });
    try {
      await flush();
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]').textContent.trim(), 'Lazy mode');
      assert.equal(env.$('out').querySelector('.ae-cfg__title').textContent.trim(), 'Lazy mode (режим ленивого) · XKeen (Xray)');
      assert.equal(env.$('cfg-xk-dl-lazy'), null, 'Empty Lazy mode must keep #cfg-xk-dl-lazy unmounted');

      // Paste VLESS key
      env.$('cfg-keys').value = VLESS_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();

      assert.equal(env.$('cfg-xk-copy').textContent.trim(), 'Скопировать команду');
      const dlBtn = env.$('cfg-xk-dl-lazy');
      assert.ok(dlBtn, '#cfg-xk-dl-lazy must render once valid key is pasted');
      assert.equal(dlBtn.textContent.trim(), 'Скачать файл (.sh)');
      assert.equal(dlBtn.getAttribute('aria-disabled'), 'true', '#cfg-xk-dl-lazy must be consent-gated before checkbox');

      // Preview details summary & security invariant: zero ungated .ga-btn--copy inside previewDetails
      const previewSummary = env.$('out').querySelectorAll('details.ae-full > summary').find((s) => s.textContent.includes('Показать содержимое команды'));
      assert.ok(previewSummary, 'Lazy mode must render "Показать содержимое команды (вставить вручную)" details');
      assert.equal(previewSummary.parentElement.querySelector('.ga-btn--copy'), null, 'Preview details must NOT inject ungated .ga-btn--copy');

      // Click #cfg-xk-dl-lazy BEFORE consent -> blocked, scrolls consentRow, sets aria-invalid, zero downloads
      let scrolled = false;
      env.$('cfg-xk-consent').parentElement.scrollIntoView = () => { scrolled = true; };
      const dlBefore = env.downloadClicks.length;
      dlBtn.click();
      await flush();
      assert.equal(env.downloadClicks.length, dlBefore, 'Clicking #cfg-xk-dl-lazy without consent must NOT download');
      assert.equal(scrolled, true, 'Gated #cfg-xk-dl-lazy click must scroll consentRow into view');
      assert.equal(env.$('cfg-xk-consent').getAttribute('aria-invalid'), 'true');

      // Check consent -> downloads install-aegis-xkeen.sh / .cmd / -router.sh per OS tab
      env.$('cfg-xk-consent').checked = true;
      env.$('cfg-xk-consent').dispatchEvent(new MockEvent('change', { bubbles: true }));
      await flush();
      assert.equal(env.$('cfg-xk-dl-lazy').getAttribute('aria-disabled'), null);

      env.$('cfg-xk-dl-lazy').click();
      await flush();
      const macDl = await getLastDownloadedText(env);
      assert.equal(macDl.filename, 'install-aegis-xkeen.sh');
      assert.ok(macDl.text.startsWith('#!/bin/sh\n# AEGIS_LAZY_LAUNCHER_V1\n'));

      env.$('out').querySelector('[data-xk-os="win"]').click();
      await flush();
      assert.equal(env.$('cfg-xk-dl-lazy').textContent.trim(), 'Скачать файл (.cmd)');
      env.$('cfg-xk-dl-lazy').click();
      await flush();
      const winDl = await getLastDownloadedText(env);
      assert.equal(winDl.filename, 'install-aegis-xkeen.cmd');
      assert.ok(winDl.text.startsWith('@echo off\r\n'));

      env.$('out').querySelector('[data-xk-os="ssh"]').click();
      await flush();
      assert.equal(env.$('cfg-xk-dl-lazy').textContent.trim(), 'Скачать файл (.sh)');
      env.$('cfg-xk-dl-lazy').click();
      await flush();
      const sshDl = await getLastDownloadedText(env);
      assert.equal(sshDl.filename, 'install-aegis-xkeen-router.sh');
      assert.ok(sshDl.text.includes('--lazy --bundle'));

      // Switch to xkeen-mihomo -> title & pill match Lazy mode branding & #cfg-xk-dl-lazy downloads mihomo launcher
      selectApp(env, 'xkeen-mihomo', { plat: 'router', flavor: 'xkeen' });
      await flush();
      assert.equal(env.$('out').querySelector('.ae-cfg__mode [data-cfg-v="lazy"]').textContent.trim(), 'Lazy mode');
      assert.equal(env.$('out').querySelector('.ae-cfg__title').textContent.trim(), 'Lazy mode (режим ленивого) · XKeen (mihomo)');
      env.$('cfg-keys').value = HY2_KEY;
      env.$('cfg-keys').dispatchEvent(new MockEvent('input', { bubbles: true }));
      await flush();
      env.$('out').querySelector('[data-xk-os="win"]').click();
      await flush();
      env.$('cfg-xk-dl-lazy').click();
      await flush();
      const mhWinDl = await getLastDownloadedText(env);
      assert.equal(mhWinDl.filename, 'install-aegis-xkeen.cmd');
      assert.equal(AegisCfg.unpackXkeenBundle(mhWinDl.text).payload.core, 'mihomo');
    } finally {
      env.cleanup();
    }
  });
});
