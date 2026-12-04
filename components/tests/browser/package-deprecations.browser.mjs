#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output [folder ...] [--report <file>]
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// No package component writes a value the Framework pair it is built against
// keeps only for compatibility. The Framework notes every legacy attribute,
// value or name it still resolves in SF.deprecations (core/js/deprecations.js
// of ui-source; the records are contracts/changes/journal.json): sf-icon
// size="1" or "2" outside a ladder region (value-icon-size-ladder,
// 2026-11-14), an sf-dropdown option's `text` for `label` (2026-11-18) and
// every other dated alias. A host that checks SF.deprecations (ui-mail's «no
// dated Framework name» check) went red on whatever the package wrote, whatever
// the host did (2026-12-01, pro-9da937a668f8 over ui-a2bff293ba2a): the
// package's own probes never read the list.
//
// On the built bytes with the real Loader and the package declared, every
// example of every package component (src/smart/<folder>/examples.json, put on
// the page as the first-paint snapshot puts it: scripts/first-paint-page.js of
// the pinned ui-source) and every probe page (src/smart/<folder>/probe.json
// `page`) is loaded at 1440, 768 and 390 px, light and dark. Each page is
// drawn, then every closed popup trigger it shows (aria-haspopup /
// aria-expanded="false", tabs) is clicked for real and closed again, so what a
// component writes only when opened is drawn too. What each sf-dropdown was
// given as options is kept as given (the element normalises a list at once),
// so an option text record is laid at the door of the element that wrote it.
// The page's SF.deprecations.list() must be empty but for the records ALLOWED
// names below, each with its owner and reason, printed on every run; for a failure
// the report names the legacy record and the package elements that hold the
// element it was noted for. The console must be free of page errors.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const reportAt = args.indexOf('--report');
const reportFile = reportAt === -1 ? null : resolve(args[reportAt + 1]);
const plain = args.filter((value, index) => !value.startsWith('--') && (reportAt === -1 || index !== reportAt + 1));
if (!plain[0]) throw new Error('Build output root is required');
const out = resolve(plain[0]);
const smartOut = join(out, 'smart', 'smart');
const ruleFile = join(smartOut, 'rule.js');
if (!existsSync(ruleFile)) throw new Error(`the package is not laid into ${smartOut} (no rule.js)`);
const registered = /registerPackage\(\s*["']([a-z][a-z0-9-]*)["']/u.exec(readFileSync(ruleFile, 'utf8'));
const PACKAGE_NAME = registered ? registered[1] : 'pro';

// The first-paint tools of the pinned ui-source (in the overlay beside this
// folder) read the packages a page declares from a configuration file named
// before they load.
const lib = join(here, '..', '..', 'scripts', 'first-paint-lib.mjs');
if (!existsSync(lib)) throw new Error('run from the overlay: the pinned ui-source scripts/first-paint-lib.mjs is not beside tests/');
const configFile = join(here, `.package-deprecations-${process.pid}.json`);
writeFileSync(configFile, JSON.stringify({packages: {[PACKAGE_NAME]: {output: smartOut, base: '/distr/smart/'}}}));
process.env.FIRST_PAINT_CONFIG = configFile;
const {describe, exampleSpec, serveOutput, head, coreScript, freezeClock, fontsReady} = await import(lib);

const PACKAGE = ['chat-composer', 'chat-interlocutor', 'chat-message', 'chat-threads', 'chat-window', 'editor-content', 'mail-canvas', 'mail-inspector', 'mail-letters', 'mail-structure', 'mail-library', 'message-log', 'view', 'view-properties', 'view-table'];
const asked = plain.slice(1);
for (const folder of asked) if (!PACKAGE.includes(folder)) throw new Error(`${folder} is not a package component`);
const folders = asked.length ? asked : PACKAGE;
const smartSource = join(here, '..', '..', 'src', 'smart');
const components = folders.map((folder) => describe(smartSource, folder));
const PACKAGE_TAGS = components.map((component) => component.tag);

// The records a page may still note, each narrow (one component's pages, one
// record, a condition on who wrote it) and owned. Anything else fails.
const ALLOWED = [
  {
    id: 'message-log-is-a-dated-alias',
    owner: 'ui-pro (by design)',
    why: 'sf-message-log is itself the dated alias of the Framework sf-list-feed until 2027-01-01; its own pages show the former tag and names (messages, setMessages, renderMessage) on purpose',
    applies: ({folder, note}) => folder === 'message-log'
      && (note.component === 'sf-message-log' || (note.component === 'sf-list-feed' && note.from === 'sf-message-log')),
  },
  {
    id: 'segmented-folds-into-option-text',
    owner: 'SIMAI Framework (sf-segmented foldedOptions)',
    why: 'a folded sf-segmented (C47) gives its sf-dropdown options with text, the name its own pair dates (2026-11-18); the package passes items with label',
    // Only when every sf-dropdown on the page that was given an option text
    // sits in a sf-segmented (its fold), and there is one.
    applies: ({note, writers}) => note.component === 'sf-dropdown' && note.attribute === 'options' && note.from === 'text'
      && writers.some((one) => one.what === 'sf-dropdown options[].text')
      && writers.filter((one) => one.what === 'sf-dropdown options[].text').every((one) => one.inSegmented),
  },
  {
    // tests/view-folders-frozen.contract.test.mjs: src/smart/view, view-table and
    // view-properties are the View set's release (simai/ui-view), changed there
    // and brought here with the next view release. Only what that release
    // writes today is allowed, each record by name.
    id: 'view-folders-frozen',
    owner: 'simai/ui-view (the View set; the folders are frozen here)',
    why: 'sf-view draws its range, page size and pages through the compatible sf-pagination footer (no appearance, C97/C388); sf-view-table writes the utility pointer-event-none on its row menu glyph and status error on its delete icon button (danger); fixed in ui-view, they arrive with the next view release',
    applies: ({folder, note}) => ['view', 'view-properties', 'view-table'].includes(folder) && (
      (note.component === 'sf-pagination' && note.attribute === 'appearance' && note.from === '(none)')
      || (note.component === 'utility' && note.from === 'pointer-event-none')
      || (note.component === 'sf-button-icon' && note.attribute === 'status' && note.from === 'error')),
  },
];

const WIDTHS = [[1440, 900], [768, 1024], [390, 844]];
const THEMES = ['light', 'dark'];

const pages = new Map([['/first-paint-page.js', readFileSync(join(here, '..', '..', 'scripts', 'first-paint-page.js'), 'utf8')]]);
const site = await serveOutput(out, {pages});

const withTheme = (html, theme) => html.replace('class="theme-light"', `class="theme-${theme}"`);
const examplePage = (title, spec) => `${head({title, extra: '<script src="/first-paint-page.js"></script>'})}<body>
<main id="stage"></main>
<script>window.__sfFirstPaintBuild(${JSON.stringify(spec).replace(/</g, '\\u003c')});</script>
${coreScript}
</body></html>`;
// A probe page: its body as the manifest probes' runner puts it; a check page
// (markup with {{field}}) holds every check's field at once.
const probePage = (title, probe) => {
  const page = probe.page ?? {};
  let body = [].concat(page.body ?? []).join('\n');
  if (!body && page.markup) {
    const fields = [...new Set((probe.checks ?? []).map((check) => check.field).filter(Boolean))];
    if (!fields.length) return null;
    body = String(page.markup).replace('{{field}}', fields.join('\n'));
  }
  if (!body) return null;
  return `${head({title, lang: page.lang || 'ru'})}<body>
${body}
${coreScript}
</body></html>`;
};

// In the page: what has been noted, and for every legacy sf-icon size or
// option text still in the page, the package elements around it.
const READ = (packageTags) => {
  const list = globalThis.SF?.deprecations?.list?.() ?? null;
  const owners = (element) => {
    const found = [];
    for (let node = element; node; node = node.parentElement || node.getRootNode?.()?.host || null) {
      if (packageTags.includes(node.localName)) found.push(node.localName);
    }
    return found;
  };
  const writers = [];
  for (const icon of document.querySelectorAll('sf-icon[size]')) {
    const size = icon.getAttribute('size');
    if (!['1/4', '1/3', '1/2', '1', '2', '3'].includes(size) || icon.closest('[data-sf-icon-scale="ladder"]')) continue;
    const parent = icon.parentElement;
    writers.push({what: `sf-icon size="${size}"`, icon: icon.getAttribute('icon'), at: parent ? `${parent.localName}.${[...parent.classList].join('.')}` : '', owners: owners(icon)});
  }
  // The sf-dropdowns given an option with text and no label (as given: the
  // property, or the options attribute), and whether a sf-segmented holds them.
  const parse = (value) => {
    if (typeof value === 'string') { try { return JSON.parse(value); } catch { return null; } }
    return value;
  };
  for (const dropdown of document.querySelectorAll('sf-dropdown')) {
    const given = [parse(globalThis.__sfRawOptions?.get(dropdown)), parse(dropdown.getAttribute('options'))];
    if (!given.some((list) => Array.isArray(list) && list.some((option) => option && typeof option === 'object' && option.label == null && option.text != null))) continue;
    let inSegmented = false;
    for (let node = dropdown.parentElement || dropdown.getRootNode?.()?.host; node; node = node.parentElement || node.getRootNode?.()?.host || null) {
      if (node.localName === 'sf-segmented') { inSegmented = true; break; }
    }
    writers.push({what: 'sf-dropdown options[].text', at: `sf-dropdown.${[...dropdown.classList].join('.')}`, owners: owners(dropdown), inSegmented});
  }
  return {list, writers};
};

// Before any page code: what each sf-dropdown was given as its options, as
// given (the element normalises a list on the spot, and its list then always
// says text), so an option text record is told apart by the element that got
// it. Set before the element is defined, a property lands on the plain
// element (HTMLElement.prototype here); after, on its class (wrapped when
// customElements.define names sf-dropdown).
const RAW_OPTIONS = `(() => {
  const raw = new WeakMap();
  Object.defineProperty(window, '__sfRawOptions', {value: raw});
  Object.defineProperty(HTMLElement.prototype, 'options', {
    configurable: true,
    get() { return undefined; },
    set(value) {
      if (this.localName === 'sf-dropdown') raw.set(this, value);
      Object.defineProperty(this, 'options', {value, writable: true, configurable: true, enumerable: true});
    },
  });
  const define = customElements.define.bind(customElements);
  customElements.define = (name, constructor, options) => {
    if (name === 'sf-dropdown') {
      let proto = constructor.prototype;
      let found = null;
      while (proto && !found) { found = Object.getOwnPropertyDescriptor(proto, 'options'); if (!found) proto = Object.getPrototypeOf(proto); }
      if (found && found.set) {
        Object.defineProperty(constructor.prototype, 'options', {
          configurable: true,
          get() { return found.get ? found.get.call(this) : undefined; },
          set(value) { raw.set(this, value); found.set.call(this, value); },
        });
      }
    }
    return define(name, constructor, options);
  };
})();`;

// Every closed popup trigger and tab the page shows, clicked for real and
// closed again (Escape), at most 16 per page.
async function openEverything(page) {
  const handles = await page.$$('[aria-haspopup]:not([aria-haspopup="false"]), [aria-expanded="false"], [role="tab"][aria-selected="false"]');
  let clicked = 0;
  for (const handle of handles) {
    if (clicked >= 16) break;
    const box = await handle.boundingBox().catch(() => null);
    if (!box || box.width < 2 || box.height < 2) continue;
    const enabled = await handle.evaluate((element) => !element.matches(':disabled, [aria-disabled="true"]')).catch(() => false);
    if (!enabled) continue;
    try {
      await handle.click({timeout: 2000});
      clicked += 1;
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
    } catch {
      // Covered or detached by an earlier click: the next one.
    }
  }
  return clicked;
}

const browser = await chromium.launch({ignoreDefaultArgs: ['--hide-scrollbars']});
const results = [];
let failures = 0;
async function visit({component, id, html, example, waitFor, probePage = false}) {
  for (const [width, height] of WIDTHS) {
    for (const theme of THEMES) {
      const path = `/deprecations/${id}/${width}-${theme}`;
      pages.set(path, withTheme(html, theme));
      const context = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce', timezoneId: 'Europe/Moscow'});
      const page = await context.newPage();
      await page.addInitScript(RAW_OPTIONS);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const entry = {component: component.tag, page: id, width, theme};
      try {
        if (example) await freezeClock(page, example);
        await page.goto(`${site.origin}${path}`, {waitUntil: 'load'});
        await page.waitForFunction((tags) => tags.every((tag) => customElements.get(tag)), waitFor, {timeout: 20000});
        // Drawn; a probe page may hold an element that waits for what its
        // steps give it, so there the wait ends after a while either way.
        await page.waitForFunction((tags) => [...document.querySelectorAll(tags.join(','))]
          .every((element) => !('isRendered' in element) || element.isRendered === true || element.sfAwaitingData?.() === true), waitFor, {timeout: probePage ? 5000 : 20000})
          .catch((error) => { if (!probePage) throw error; });
        await page.evaluate(fontsReady).catch(() => {});
        await page.waitForTimeout(300);
        entry.clicked = await openEverything(page);
        await page.waitForTimeout(300);
        const read = await page.evaluate(READ, PACKAGE_TAGS);
        if (read.list === null) throw new Error('SF.deprecations is not on the page');
        entry.deprecations = [];
        entry.allowed = [];
        for (const note of read.list) {
          const allowance = ALLOWED.find((one) => one.applies({folder: component.folder, note, writers: read.writers}));
          (allowance ? entry.allowed : entry.deprecations).push(allowance ? {...note, allowance: allowance.id} : note);
        }
        entry.writers = read.writers;
        entry.errors = errors;
        entry.ok = entry.deprecations.length === 0 && errors.length === 0;
      } catch (error) {
        entry.ok = false;
        entry.failure = String(error?.message ?? error).split('\n')[0];
        entry.errors = errors;
      } finally {
        await context.close();
        pages.delete(path);
      }
      if (!entry.ok) failures += 1;
      results.push(entry);
    }
  }
}

try {
  for (const component of components) {
    for (const example of component.examples) {
      const spec = exampleSpec(component, example);
      await visit({component, id: `${component.folder}/${example.name}`, html: examplePage(`${component.folder}/${example.name}`, spec), example, waitFor: [component.tag]});
    }
    const probeFile = join(component.dir, 'probe.json');
    if (existsSync(probeFile)) {
      const probe = JSON.parse(readFileSync(probeFile, 'utf8'));
      const html = probePage(`${component.folder}/probe`, probe);
      if (html) {
        const tags = PACKAGE_TAGS.filter((tag) => new RegExp(`<${tag}[\\s>]`, 'u').test(html));
        await visit({component, id: `${component.folder}/probe`, html, example: null, waitFor: tags.length ? tags : [component.tag], probePage: true});
      }
    }
  }
} finally {
  await browser.close();
  await site.close();
  try { (await import('node:fs')).rmSync(configFile, {force: true}); } catch {}
}

// One line per legacy record and package element, over every page.
const byComponent = {};
for (const entry of results) {
  const row = byComponent[entry.component] ??= {pages: 0, failed: 0, records: {}, allowed: {}, writers: {}, errors: []};
  row.pages += 1;
  if (!entry.ok) row.failed += 1;
  for (const note of entry.deprecations ?? []) {
    const key = `${note.component}: ${note.attribute ? `${note.attribute}=` : ''}${note.from} -> ${note.to ?? ''}`;
    row.records[key] = (row.records[key] ?? 0) + 1;
  }
  for (const note of entry.allowed ?? []) {
    const key = `${note.allowance}: ${note.component}: ${note.attribute ? `${note.attribute}=` : ''}${note.from}`;
    row.allowed[key] = (row.allowed[key] ?? 0) + 1;
  }
  for (const writer of entry.writers ?? []) {
    const key = `${writer.what} in ${writer.at} (${writer.owners.join(' < ') || 'no package element'})`;
    row.writers[key] = (row.writers[key] ?? 0) + 1;
  }
  if (entry.failure) row.errors.push(`${entry.page} ${entry.width} ${entry.theme}: ${entry.failure}`);
  for (const message of entry.errors ?? []) row.errors.push(`${entry.page} ${entry.width} ${entry.theme}: ${message}`);
}
const summary = {pages: results.length, failed: failures,
  allowed: Object.fromEntries(ALLOWED.map(({id, owner, why}) => [id, {owner, why, pages: results.filter((entry) => (entry.allowed ?? []).some((note) => note.allowance === id)).length}])),
  components: byComponent};
if (reportFile) writeFileSync(reportFile, JSON.stringify({summary, results}, null, 1));
console.log(JSON.stringify(summary, null, 1));
if (failures) {
  console.error(`package-deprecations: ${failures} of ${results.length} page loads note a deprecated Framework value or fail`);
  process.exit(1);
}
console.error(`package-deprecations: ${results.length} page loads, SF.deprecations empty on every one`);
