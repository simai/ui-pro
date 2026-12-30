// A Smart component run without a page: its source with every import supplied by a
// stand-in, so a contract test can call its real methods and press the handlers
// its real templates bind. Nothing is laid out or drawn: html`` returns the
// template with its values, and press() finds the one bound after a word.
import {existsSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const json = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

class Base {
  constructor() { this.attributes = new Map(); this.isConnected = true; this.refs = new Proxy({}, {get: (held, name) => (held[name] ??= {value: null})}); this.events = []; }
  static define() {}
  createRef() { return {value: null}; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  getBooleanAttr(name, fallback = false) { return this.attributes.has(name) ? this.attributes.get(name) !== 'false' : fallback; }
  getEnumAttr(name, allowed, fallback) { return allowed.includes(this.attributes.get(name)) ? this.attributes.get(name) : fallback; }
  getProp(name) { return this.attributes.get(name) ?? null; }
  getInstanceId() { return 'table'; }
  getPropsContext() { return {}; }
  dispatchEvent(event) { this.events.push([event.type, event.detail]); return true; }
  closest() { return null; }
  getRootNode() { return null; }
  addEventListener() {}
  removeEventListener() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  requestComponentUpdate() {}
  whenRendered() {}
  renderSmartElement(type, props) { return {type, props}; }
  set(patch, reason, done) {
    const next = typeof patch === 'function' ? patch(this.state) : patch;
    if (next) this.state = {...this.state, ...next};
    (typeof reason === 'function' ? reason : done)?.();
    return this;
  }
  sfEmit(verb, detail) { this.events.push([verb, detail]); this.onEmit?.(verb, detail); return true; }
}

const nothing = Symbol('nothing');
const html = (strings, ...values) => ({strings, values});
const quiet = () => undefined;
// A name the source reads and nobody supplies here is an import: a quiet function.
const supplied = {
  html, nothing, ref: () => nothing, keyed: (_key, one) => one, elementFromManifest: (_manifest, {base}) => base, SfBaseElement: Base, settingSetters: quiet,
  pageText: (table, key) => table.ru?.[key] ?? table.en?.[key] ?? key,
  BundledPreferences: {read: () => null, write: quiet, subscribe: () => quiet},
  canonicalTag: (tag) => tag, isEditableTarget: () => false, requestAnimationFrame: quiet, CSS: {escape: String},
};
// A page with no drag on it, for a test that supplies no document of its own.
const page = {documentElement: {hasAttribute: () => false}};
const scopeOf = (more) => new Proxy({...supplied, ...more}, {
  has: (_held, name) => typeof name === 'string',
  get: (held, name) => (name === Symbol.unscopables ? undefined : name in held ? held[name] : name in globalThis ? globalThis[name] : name === 'document' ? page : quiet),
});

/** What `name` is in the source file at `path`, its imports being the stand-ins and `more`. */
export function fromSource(path, name, more = {}) {
  const body = readFileSync(resolve(root, path), 'utf8').replace(/^import [\s\S]*?;\n/gmu, '')
    .replace(/^export default [\s\S]*?;$/gmu, '').replace(/^export \{[^}]*\};$/gmu, '').replace(/^export (?=(async )?(function|const|class))/gmu, '');
  return new Function('scope', `with (scope) { ${body}\n return ${name}; }`)(scopeOf(more));
}

const words = (folder) => ({manifest: json(`${folder}/component.json`), aliases: json(`${folder}/aliases.json`), en: json(`${folder}/lang/en.json`), ru: json(`${folder}/lang/ru.json`)});
export const tableClass = (more) => fromSource('src/smart/view-table/index.js', 'SfTable', {...words('src/smart/view-table'), ...more});
const ASKING = 'src/smart/view-properties/js/field-validity.js';
export const cardClass = (more) => fromSource('src/smart/view-properties/index.js', 'SfPropertyView', {...words('src/smart/view-properties'),
  ...(existsSync(resolve(root, ASKING)) ? {FieldAsking: fromSource(ASKING, 'FieldAsking', {validityWords: () => ''})} : {}),
  copy: (value) => structuredClone(value), ...more});

/** The template's strings and text values in one line, for a look at what is drawn. */
export function drawn(one) {
  if (Array.isArray(one)) return one.map(drawn).join('');
  if (one?.strings) return one.strings.map((text, at) => text + (at < one.values.length ? drawn(one.values[at]) : '')).join('');
  return typeof one === 'string' || typeof one === 'number' ? String(one) : '';
}

/** Every handler bound to `event` whose opening markup, up to the next one, holds `word`. */
export function handlers(template, event, word) {
  const found = [];
  const walk = (one) => {
    if (Array.isArray(one)) return one.forEach(walk);
    if (!one?.strings) return undefined;
    // The words of the element are the strings and the text values after the handler.
    one.values.forEach((value, at) => {
      if (typeof value === 'function' && new RegExp(`@${event}="?$`, 'u').test(one.strings[at])) {
        let after = '';
        for (let next = at + 1; next < one.strings.length; next += 1) {
          const text = one.strings[next];
          const end = text.search(/<\/|@click="?$/u);
          after += end === -1 ? text : text.slice(0, end);
          if (end !== -1) break;
          if (typeof one.values[next] === 'string') after += one.values[next];
        }
        if (after.includes(word)) found.push(value);
      } else walk(value);
    });
    return undefined;
  };
  walk(template);
  return found;
}
