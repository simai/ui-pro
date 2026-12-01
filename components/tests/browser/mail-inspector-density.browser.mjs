#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output [--report <file>]
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// sf-mail-inspector 1.2.0 (FM-5 of research 2026-11-14-form.md; decisions
// C22, C79, C103): the controls the panel draws carry no hand-set size, so
// they take the rung of their region's density. With size="1/2" written on
// them, a compact region moved them two rungs below the region's own control
// (C79 brings an explicit size down too): 24 where the region's controls are
// 32 at desktop.
//
// On the built bytes, with the real Loader and the package declared, two
// regions side by side -- one with no density (normal) and one with
// data-sf-density="compact" -- each hold the element's own examples
// «reference» (sections, every kind of field, an image, a list of items, the
// heading's actions), «letter» (tabs) and «item» (an open item, a notice). At 1440, 768 and 390, light and dark, three
// loads each, every measured control is compared with the rung read inside its
// own region (--sf-ui-1--control-height), never with a number written here:
//   - fields (sf-input, sf-dropdown), the heading's and an item's ⋯ buttons,
//     the add button, the tabs and an item's disclosure row are that rung;
//   - compact moves the rung down at 1440 and 768; at 1440 the compact rung is
//     the normal region's next rung down (--sf-ui-1\/2--control-height read in
//     the normal region); no compact control stands on the compact region's
//     own 1/2 rung, where a hand size="1/2" lands under C79;
//   - the text of a field is the region's size-1 text;
//   - no control the panel draws carries a size attribute;
//   - the console is clean.
import {createServer} from 'node:http';
import {existsSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {extname, join, resolve} from 'node:path';
import {chromium} from 'playwright';

const args = process.argv.slice(2);
const reportAt = args.indexOf('--report');
const reportFile = reportAt === -1 ? null : resolve(args[reportAt + 1]);
const roots = args.filter((value, index) => !value.startsWith('--') && (reportAt === -1 || index !== reportAt + 1));
if (!roots[0]) throw new Error('Build output root is required');
const out = resolve(roots[0]);
const parts = {core: join(out, 'core', 'core'), component: join(out, 'component', 'component'), smart: join(out, 'smart', 'smart'), utility: join(out, 'utility', 'utility')};
for (const [name, path] of Object.entries(parts)) if (!existsSync(path)) throw new Error(`${name} not found under ${out}`);
const ruleFile = join(parts.smart, 'rule.js');
const registered = existsSync(ruleFile) ? /registerPackage\(\s*["']([a-z][a-z0-9-]*)["']/u.exec(readFileSync(ruleFile, 'utf8')) : null;
const PACKAGE = registered ? registered[1] : 'pro';

const examplesFile = resolve(import.meta.dirname, '..', '..', 'src', 'smart', 'mail-inspector', 'examples.json');
const EXAMPLES = JSON.parse(readFileSync(examplesFile, 'utf8')).examples;
const pickExample = (name) => {
  const found = EXAMPLES.find((example) => example.name === name);
  if (!found) throw new Error(`sf-mail-inspector has no example ${name}`);
  return found;
};
const STANDS = [pickExample('reference'), pickExample('letter'), pickExample('item')];
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const inspector = (example, region) => {
  const attributes = Object.entries(example.attributes || {}).map(([name, value]) => ` ${name}="${escape(value)}"`).join('');
  return `<sf-mail-inspector data-stand="${region}-${example.name}"${attributes}><script type="application/json" data-sf-settings>${JSON.stringify(example.settings || {}).replaceAll('</', '<\\/')}</script></sf-mail-inspector>`;
};
const region = (name, density) => `<section class="region" id="${name}"${density ? ` data-sf-density="${density}"` : ''}>
  <i class="rung" data-rung="1" style="display:block;inline-size:1px;block-size:var(--sf-ui-1--control-height)"></i>
  <i class="rung" data-rung="1/2" style="display:block;inline-size:1px;block-size:var(--sf-ui-1\\/2--control-height)"></i>
  <i class="rung" data-rung="1/3" style="display:block;inline-size:1px;block-size:var(--sf-ui-1\\/3--control-height)"></i>
  <span class="text-1" style="font-size:var(--sf-text--size-1)">Т</span>
  ${STANDS.map((example) => inspector(example, name)).join('\n  ')}
</section>`;

const page = (theme) => `<!doctype html><html lang="ru" class="theme-${theme}"><head><meta charset="utf-8"><title>inspector density</title><link rel="icon" href="data:,">
<script>window.sfPath='/distr/';window.sfSmartPath='/distr/';window.SF_BOOT_CONFIG={preloader:{enabled:false},packages:{${PACKAGE}:{base:'/distr/smart'}}};</script>
<link rel="stylesheet" href="/distr/core/css/core.css">
<style>
  body { margin: 0; background: var(--sf-surface-page); }
  .host { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 24px; padding: 16px; }
  .region { min-inline-size: 0; display: grid; gap: 24px; align-content: start; }
</style>
<script src="/distr/core/js/core.js"></script></head><body>
<div class="host">${region('normal', '')}${region('compact', 'compact')}</div>
</body></html>`;

let current = '';
const types = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://probe').pathname);
  if (path === '/probe') {
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
    return response.end(current);
  }
  const match = path.match(/^\/distr\/([^/]+)\/(.+)$/u);
  const file = match && parts[match[1]] ? join(parts[match[1]], match[2]) : '';
  if (!file || !existsSync(file) || statSync(file).isDirectory()) {
    response.writeHead(404);
    return response.end();
  }
  const text = ['.js', '.mjs', '.css', '.json', '.svg'].includes(extname(file));
  response.writeHead(200, {'content-type': `${types[extname(file)] ?? 'application/octet-stream'}${text ? '; charset=utf-8' : ''}`, 'access-control-allow-origin': '*'});
  return response.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((settle) => server.once('listening', settle));
const base = `http://127.0.0.1:${server.address().port}`;

// [group, selector inside an inspector, the box measured inside the match]
const CONTROLS = [
  ['input', 'sf-input.sf-mail-inspector-field', '.sf-input-field'],
  ['dropdown', 'sf-dropdown.sf-mail-inspector-field', '.sf-input-field, .sf-dropdown-field, .sf-dropdown-trigger'],
  ['head-action', 'sf-button-icon.sf-mail-inspector-action', '.sf-icon-button, button'],
  ['item-more', 'sf-button-icon.sf-mail-inspector-item-more', '.sf-icon-button, button'],
  ['item-add', 'sf-button.sf-mail-inspector-add', '.sf-button, button'],
  ['item-toggle', '.sf-mail-inspector-toggle', null],
  ['tab', 'sf-tabs.sf-mail-inspector-tabs', '[role="tab"]'],
];
// What the template writes and must leave without a size.
const UNSIZED = '.sf-mail-inspector-field, .sf-mail-inspector-choose, .sf-mail-inspector-action, .sf-mail-inspector-item-more, .sf-mail-inspector-add, .sf-mail-inspector-tabs, .sf-mail-inspector-menu, .sf-mail-inspector-fields > sf-input-image, [data-notice-action]';

const MEASURE = ({controls, unsized}) => {
  const round = (value) => Math.round(value * 100) / 100;
  const shown = (element) => element && element.getBoundingClientRect().height > 0;
  const result = {};
  for (const regionElement of document.querySelectorAll('.region')) {
    const rung = (step) => round(regionElement.querySelector(`.rung[data-rung="${step}"]`).getBoundingClientRect().height);
    const entry = {ladder: {'1': rung('1'), '1/2': rung('1/2'), '1/3': rung('1/3')},
      text1: round(parseFloat(getComputedStyle(regionElement.querySelector('.text-1')).fontSize)), controls: {}, fieldText: [], sized: []};
    for (const [group, selector, box] of controls) {
      const heights = [];
      for (const host of regionElement.querySelectorAll(`sf-mail-inspector ${selector}`)) {
        const targets = box ? box.split(',').map((one) => host.querySelectorAll(one.trim())).find((list) => [...list].some(shown)) : [host];
        for (const target of [...(targets || [])].filter(shown)) heights.push(round(target.getBoundingClientRect().height));
      }
      entry.controls[group] = heights;
    }
    for (const field of regionElement.querySelectorAll('sf-mail-inspector sf-input.sf-mail-inspector-field input')) {
      if (shown(field)) entry.fieldText.push(round(parseFloat(getComputedStyle(field).fontSize)));
    }
    for (const element of regionElement.querySelectorAll(`sf-mail-inspector :is(${unsized})`)) {
      if (element.hasAttribute('size')) entry.sized.push(`${element.localName}.${element.className} size=${element.getAttribute('size')}`);
    }
    for (const article of regionElement.querySelectorAll('sf-mail-inspector .sf-accordion')) {
      const size = [...article.classList].find((name) => name.startsWith('sf-accordion--size-'));
      if (size) entry.sized.push(`article.sf-accordion ${size}`);
    }
    result[regionElement.id] = entry;
  }
  return result;
};

const WIDTHS = [1440, 768, 390];
const LOADS = 3;
const failures = [];
const report = {};
const browser = await chromium.launch({channel: 'chrome', headless: true, ignoreDefaultArgs: ['--hide-scrollbars']});
try {
  for (const theme of ['light', 'dark']) for (const width of WIDTHS) for (let load = 1; load <= LOADS; load += 1) {
    const stand = `${theme}-${width}-${load}`;
    const note = (detail) => failures.push({stand, ...detail});
    const context = await browser.newContext({viewport: {width, height: 1400}, colorScheme: theme});
    const tab = await context.newPage();
    const errors = [];
    tab.on('console', (message) => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location()?.url ?? ''}`.trim()); });
    tab.on('pageerror', (error) => errors.push(error.message));
    current = page(theme);
    await tab.goto(`${base}/probe`);
    await tab.waitForFunction(() => customElements.get('sf-mail-inspector') && customElements.get('sf-input') && customElements.get('sf-tabs'), null, {timeout: 20000});
    await tab.waitForFunction(() => {
      const fields = document.querySelectorAll('sf-mail-inspector sf-input.sf-mail-inspector-field .sf-input-field');
      const tabs = document.querySelectorAll('sf-mail-inspector sf-tabs [role="tab"]');
      return fields.length >= 2 && tabs.length >= 2;
    }, null, {timeout: 20000}).catch(() => {});
    // The list of items sits in a closed section: open it by a real click in each region.
    for (const regionId of ['normal', 'compact']) {
      const trigger = tab.locator(`#${regionId} sf-mail-inspector[data-stand$="reference"] .sf-accordion-trigger`).filter({hasText: 'Элементы'});
      if (await trigger.count()) {
        if ((await trigger.first().getAttribute('aria-expanded')) !== 'true') await trigger.first().click();
      } else note({region: regionId, said: 'no «Элементы» section to open'});
    }
    await tab.waitForFunction(() => document.querySelectorAll('.region sf-mail-inspector .sf-mail-inspector-toggle').length >= 2, null, {timeout: 10000}).catch(() => {});
    await tab.evaluate(() => document.fonts.ready);
    await tab.waitForTimeout(400);
    const m = await tab.evaluate(MEASURE, {controls: CONTROLS, unsized: UNSIZED});
    m.errors = errors;
    report[stand] = m;
    for (const [regionId, entry] of Object.entries(m)) {
      if (regionId === 'errors') continue;
      const want = entry.ladder['1'];
      for (const [group, heights] of Object.entries(entry.controls)) {
        if (!heights.length) note({region: regionId, group, said: 'no control found'});
        for (const height of heights) if (Math.abs(height - want) > 0.5) note({region: regionId, group, said: 'a control is not the region\'s rung', height, want, ladder: entry.ladder});
      }
      if (!entry.fieldText.length) note({region: regionId, said: 'no field text found'});
      for (const size of entry.fieldText) if (Math.abs(size - entry.text1) > 0.5) note({region: regionId, said: 'a field\'s text is not the region\'s size-1 text', size, want: entry.text1});
      if (entry.sized.length) note({region: regionId, said: 'a control the panel draws carries a size', sized: entry.sized});
    }
    // C22/C79: compact moves the controls one rung down, never two. On a
    // desktop the compact rung is the normal ladder's next one (1/2); on a
    // tablet the ladder has its own compact rung, below the normal one; the
    // phone keeps its own ladder (C79). A hand size="1/2" would have drawn the
    // compact region's 1/2 rung.
    if (width >= 768 && !(m.compact.ladder['1'] < m.normal.ladder['1'])) note({said: 'compact density does not move the rung down', compact: m.compact.ladder, normal: m.normal.ladder});
    if (width >= 1024 && Math.abs(m.compact.ladder['1'] - m.normal.ladder['1/2']) > 0.5) note({said: 'the compact desktop rung is not the normal next rung down', compact: m.compact.ladder, normal: m.normal.ladder});
    for (const [group, heights] of Object.entries(m.compact.controls)) {
      for (const height of heights) if (m.compact.ladder['1/2'] !== m.compact.ladder['1'] && Math.abs(height - m.compact.ladder['1/2']) <= 0.5) note({group, said: 'a compact control fell two rungs (the hand-size regression)', height});
    }
    if (errors.length) note({said: 'the console is not clean', errors});
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
const summary = {};
for (const [stand, m] of Object.entries(report)) {
  const [theme, width, load] = stand.split('-');
  if (theme !== 'light' || load !== '1') continue;
  summary[width] = Object.fromEntries(['normal', 'compact'].map((id) => [id, {
    rung: m[id].ladder['1'], text: m[id].text1,
    controls: Object.fromEntries(Object.entries(m[id].controls).map(([group, heights]) => [group, [...new Set(heights)]])),
  }]));
}
const result = {probe: 'mail-inspector-density', result: failures.length ? 'MAIL_INSPECTOR_DENSITY_FAIL' : 'MAIL_INSPECTOR_DENSITY_OK', loads: Object.keys(report).length, summary, failures};
if (reportFile) writeFileSync(reportFile, `${JSON.stringify({...result, report}, null, 1)}\n`);
console.log(JSON.stringify(result, null, 1));
if (failures.length) process.exitCode = 1;
