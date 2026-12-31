// The Framework's sf-pagination, loaded in node for behaviour checks.
//
// The pagination's source (src/smart/pagination/index.js and its default
// template, from the ui-source revision the overlay pins) is imported with its
// imports replaced: the element base is a small attribute store that records
// the events it is asked to send, and lit's html is a tag that keeps the
// template as a tree of strings and values. What is checked is what the
// pagination's own getters, actions and template do with an answer from a
// host, not how their source happens to be spelled.
import {Buffer} from 'node:buffer';
import {readFile} from 'node:fs/promises';
import {URL} from 'node:url';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const asModule = (source) => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const IMPORTS = /^import\s[\s\S]*?\sfrom\s+"[^"]+";\n/gmu;

function stripImports(source, expected, file) {
  const found = source.match(IMPORTS) ?? [];
  if (found.length !== expected) {
    throw new Error(`${file}: expected ${expected} import statements to replace, found ${found.length}`);
  }
  return source.replace(IMPORTS, '');
}

const kebab = (name) => String(name).replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);

const BASE = `
const toAttributeName = (name) => String(name).replace(/[A-Z]/gu, (letter) => \`-\${letter.toLowerCase()}\`);
class SfBaseElement {}
class FakeElement {
  static get props() { return {}; }
  static define() {}
  constructor(attributes = {}) {
    this.attributes = new Map(Object.entries(attributes).map(([name, value]) => [name, String(value)]));
    this.events = [];
  }
  hasAttribute(name) { return this.attributes.has(name); }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  attributeName(name) { return name; }
  getBooleanAttr(name, fallback = false) {
    if (!this.hasAttribute(name)) return fallback;
    const value = this.getAttribute(name);
    if (value === '' || value === 'true') return true;
    if (value === 'false') return false;
    return fallback;
  }
  getNumberAttr(name, fallback = 0) {
    if (!this.hasAttribute(name) || this.getAttribute(name) === '') return fallback;
    const value = Number(this.getAttribute(name));
    return Number.isFinite(value) ? value : fallback;
  }
  setState(state) {
    for (const [key, value] of Object.entries(state)) {
      const attr = toAttributeName(key);
      if (value === false || value === null || value === undefined) this.attributes.delete(attr);
      else if (value === true) this.attributes.set(attr, '');
      else this.attributes.set(attr, String(value));
    }
  }
  sfEmit(name, detail) { this.events.push({name, detail}); }
  // A word as its key, with the values it was given (sf-pagination 1.5 says
  // its range as one word with from, to and total): {range|from=1,to=10,total=450}.
  sfWord(key, {vars} = {}) {
    const given = vars && Object.keys(vars).length ? '|' + Object.entries(vars).map(([name, value]) => name + '=' + value).join(',') : '';
    return '{' + key + given + '}';
  }
  // The settings the template reads from the element's props (smart-base).
  getPropsContext() { return {size: this.getAttribute('size') || '1', top: this.top, middle: this.middle, bottom: this.bottom}; }
  createTemplateContext(context) { return context; }
  getRootClass() { return ''; }
  querySelector() { return null; }
  addEventListener() {}
}
const elementFromManifest = () => FakeElement;
// sf-pagination 1.5 (C97 appearances) notes its former word keys and follows
// the sm step of the breakpoint ladder; neither matters to these checks.
const noteDeprecated = () => {};
const breakpointMedia = () => null;
// sf-pagination 1.7 (C167) loads the next page when «Show more» comes within
// reach of the box that scrolls it (core/js/reading-position.js); there is no
// scrolling box in node, so nothing comes within reach.
const EDGE_MARGIN = '200px';
const scrollerOf = () => null;
const watchEdge = () => () => {};
const renderPaginationTemplate = () => null;
// sf-pagination 1.11 (sf.data migration plan step D3, ui-source 18b530527)
// follows an sf.data source named by data-sf-source or data-sf-for
// (core/js/data/follow.mjs, ./data.mjs); these checks give it none.
const connectDeclared = () => {};
const followData = () => {};
const followFor = () => {};
const paginationData = () => null;
const paginationFollower = () => null;
// sf-pagination of group build 42 (1.11.5) notes the width of its figures and fits
// again when a font comes late (core/js/overflow-row.js); node draws no words.
const noteWords = () => null;
const wordsChanged = () => false;
`;

let loaded;

/** The pagination class and its template renderer, from the overlay's sources. */
export async function loadPagination() {
  loaded ??= (async () => {
    const [index, template, danger, manifest, en] = await Promise.all([
      read('src/smart/pagination/index.js'),
      read('src/smart/pagination/js/templates/default.js'),
      // The danger rule is sf-bulk-actions' since sf-pagination 1.9.0 (owner
      // decision C295); js/actions.js re-exports it, and index.js imports
      // isDestructiveAction from there to give the bar its actions. The rule
      // imports nothing, so it is laid in as it is.
      read('src/smart/bulk-actions/js/danger.js'),
      read('src/smart/pagination/component.json'),
      // The words are read at module level since sf-pagination 1.2.1 (its
      // former camelCase keys are derived from them), so they are the real
      // files, not empty stand-ins. Since the pair ui-1ed6b6c9a040 (owner
      // decision C282) the module carries English only: it imports
      // {files as languageFiles} from ./lang/index.mjs, which is
      // {en: {runtime: en.json's runtime}}; Russian comes from a language file.
      read('src/smart/pagination/lang/en.json'),
    ]);
    const element = stripImports(index, 13, 'src/smart/pagination/index.js')
      .replace(/^SfPagination\.define\("sf-pagination"\);$/mu, 'export default SfPagination;');
    if (!/export default SfPagination;/u.test(element)) {
      throw new Error('src/smart/pagination/index.js: SfPagination.define("sf-pagination") not found');
    }
    const {default: SfPagination} = await asModule(
      `${BASE}\n${stripImports(danger, 0, 'src/smart/bulk-actions/js/danger.js')}\nconst manifest = ${manifest};\nconst aliases = {};\nconst languageFiles = {en: {runtime: (${en}).runtime}};\n${element}`,
    );
    // Since sf-pagination 1.9.0 the template imports lit's html and nothing
    // alone: the band is the sf-bulk-actions bar, which the element gives its
    // actions (C295).
    const {renderPaginationTemplate} = await asModule(
      `const html = (strings, ...values) => ({strings, values});\nconst nothing = undefined;\n${stripImports(template, 1, 'src/smart/pagination/js/templates/default.js')}`,
    );
    return {SfPagination, renderPaginationTemplate};
  })();
  return loaded;
}

/**
 * A pagination with these settings, written as a host writes them: attribute
 * names, string values; true becomes the bare attribute and false the word
 * "false" (sf-view writes count-known and total-exact off that way).
 */
export async function pagination(settings = {}) {
  const {SfPagination} = await loadPagination();
  const attributes = {};
  for (const [name, value] of Object.entries(settings)) {
    attributes[kebab(name)] = value === true ? '' : String(value);
  }
  return new SfPagination(attributes);
}

/**
 * The template rendered for an element: its markup as text (bindings in
 * place, a function as `[fn N]`) and the functions by N, so a test can press
 * what a person would press.
 */
export async function render(element) {
  const {renderPaginationTemplate} = await loadPagination();
  const handlers = [];
  const text = (node) => {
    if (node === undefined || node === null || node === false) return '';
    if (Array.isArray(node)) return node.map(text).join('');
    if (typeof node === 'function') {
      handlers.push(node);
      return `[fn ${handlers.length - 1}]`;
    }
    if (typeof node === 'object' && Array.isArray(node.strings)) {
      return node.strings.reduce((out, part, index) => out + part + (index < node.values.length ? text(node.values[index]) : ''), '');
    }
    if (typeof node === 'object') return JSON.stringify(node);
    return String(node);
  };
  const markup = text(renderPaginationTemplate(element.templateContext())).replace(/<!--[\s\S]*?-->/gu, '');
  return {
    markup,
    handlers,
    /** Presses the @click of the first element whose markup matches. */
    press(selector) {
      const at = markup.search(selector);
      if (at < 0) throw new Error(`nothing matches ${selector}`);
      // The element's own opening tag: from the match to its closing `>`.
      const tag = markup.slice(at, markup.indexOf('>', at) + 1);
      const click = /@click=\[fn (\d+)\]/u.exec(tag);
      if (!click) throw new Error(`no @click on the element matching ${selector}`);
      return handlers[Number(click[1])]();
    },
  };
}
