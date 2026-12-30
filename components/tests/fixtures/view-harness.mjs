// sf-view run over a fake page, as data-view-host-message.contract.test.mjs does:
// its source with the imports supplied by hand. For contract tests that ask what
// the view sends to its host and what it makes of the answer.
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import * as treeModel from '../../src/smart/view/js/tree.js';
import {answerActions, settingSetters} from '../../src/smart/view-table/js/manifest-actions.js';
import {warnOfAnswer} from '../../src/smart/view/js/answer-warning.js';

// What index.js imports since it is made from its component.json (standard
// 1.3.8): the manifest, its aliases and words, and a stand-in for the core's
// elementFromManifest that keeps only what this wiring test needs -- sfEmit,
// the DOM name <tag>-<verb>.
export const json = (path) => JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..', path), 'utf8'));
const manifestImports = {
  manifest: json('src/smart/view/component.json'),
  aliases: json('src/smart/view/aliases.json'),
  en: json('src/smart/view/lang/en.json'),
  ru: json('src/smart/view/lang/ru.json'),
  answerActions,
  settingSetters,
  warnOfAnswer,
  installAliases: () => ({uninstall() {}}),
  elementFromManifest: (manifest, {base}) => class extends base {
    sfEmit(verb, detail = {}, {cancelable = false} = {}) {
      const event = new CustomEvent(`${manifest.tag}-${verb}`, {detail, cancelable});
      return this.dispatchEvent(event) !== false && !event.defaultPrevented;
    }
  },
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = readFileSync(resolve(root, 'src/smart/view/index.js'), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace(/^export default SfDataView;\s*$/m, '');

class EventNode {
  constructor() { this.listeners = new Map(); this.attributes = new Map(); this.isConnected = false; }
  addEventListener(name, fn) { const set = this.listeners.get(name) ?? new Set(); set.add(fn); this.listeners.set(name, set); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  dispatchEvent(event) { for (const fn of this.listeners.get(event.type) ?? []) fn(event); return true; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, on = !this.hasAttribute(name)) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); return on; }
}

class FakeTable extends EventNode {
  constructor() { super(); this.ACTIONS_SETTINGS_ROW = []; }
  matches(name) { return name === 'sf-view-table'; }
  setDataState(value) { this.setAttribute('data-state', value); }
  setColumns(value) { this.columns = value; }
  setRows(value) { this.rows = value; }
  setSort() {}
  setTemplates() {}
}

class FakePagination extends EventNode {
  matches(name) { return name === 'sf-pagination'; }
  setState(value) { this.state = value; }
}

class FakeShadow extends EventNode {
  constructor() {
    super();
    this.table = new FakeTable(); this.pagination = new FakePagination();
    this.status = {hidden: true, textContent: ''};
    this.search = {value: '', addEventListener() {}, removeEventListener() {}};
    this.select = {value: '', replaceChildren() {}, addEventListener() {}, removeEventListener() {}};
    this.save = {addEventListener() {}, removeEventListener() {}};
    this.delete = {addEventListener() {}, removeEventListener() {}};
    // The show-all row a row cap puts under a capped list, and the parts the
    // `chrome` list can leave out. The fake has to know every node the element
    // reaches for, or a selector it does not know reads as a missing element.
    // The show-all row left the shadow tree for the light DOM, so the fake no
    // longer answers for it here: the element creates and appends it itself.
    this.toolbar = {hidden: false};
  }
  querySelector(selector) {
    const slot = (child) => ({assignedElements: () => [], querySelector: () => child, hidden: false});
    return ({'slot[name="content"]': slot(this.table), 'slot[name="pagination"]': slot(this.pagination),
      '[part="status"]': this.status, '[data-search]': this.search, '[data-view]': this.select,
      '[data-save]': this.save, '[data-delete]': this.delete,
      '[part="toolbar"]': this.toolbar})[selector];
  }
  contains() { return false; }
}

// The light DOM the view writes into: the bulk band and the notice live there,
// because the Framework's styles do not cross a shadow boundary.
export class FakeChild extends EventNode {
  constructor(tag = 'div') { super(); this.tagName = tag.toUpperCase(); this.children = []; this.classList = {add() {}, contains: () => false}; }
  append(...nodes) { for (const node of nodes) { node.isConnected = true; node.parent = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() {
    this.isConnected = false;
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  matches() { return false; }
  closest() { return null; }
  querySelector() { return null; }
}

class FakeElement extends EventNode {
  constructor() { super(); this.children = []; }
  attachShadow() { this.shadowRoot = new FakeShadow(); return this.shadowRoot; }
  append(...nodes) { for (const node of nodes) { node.isConnected = true; node.parent = this; this.children.push(node); } }
  querySelector(selector) {
    return this.children.find((child) => child.getAttribute?.('slot') === selector.match(/slot="(\w+)"/u)?.[1]) ?? null;
  }
}

// Where the view sends the reader when it follows an address itself.
export const location = {assign() {}};
const elements = new Map();
// The page's own globals, for a test that gives it SF.
export const page = {
  HTMLElement: FakeElement,
  customElements: {get: (name) => elements.get(name), define: (name, value) => elements.set(name, value)},
  CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
  Option: class { constructor(label, value) { this.label = label; this.value = value; } },
  AbortController, WeakSet, Promise, Set, Map, location,
  // The import lines are stripped above, so anything the element imports has to
  // be supplied here. `pageText` resolves a word against the page language; the
  // English table is what this fake answers with, which is enough for a test
  // about wiring rather than about wording.
  pageText: (table, key) => table.en?.[key] ?? key,
  // The tag helpers of the Smart base (rename plan R2): the fake page holds
  // only the new tags, so a selector is the tag and a former tag is not defined.
  tagSelector: (tag) => tag,
  isTag: (element, tag) => String(element?.localName ?? element?.tagName ?? '').toLowerCase() === tag,
  defineTagAliases: () => {},
  ...manifestImports,
  // The tree model is a module of plain functions, supplied the same way.
  ...treeModel,
  document: {createElement: (tag) => new FakeChild(tag)},
};
vm.runInNewContext(source, page);
export const DataView = elements.get('sf-view');
export const connect = (view) => { view.isConnected = true; view.connectedCallback(); };
export const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
