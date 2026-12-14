#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output [--report <file>]
//          [--engine chromium|firefox|webkit] [--loads <n>] [--shots <dir>]
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it). Chromium by default,
// as every package probe; --engine runs the same cases in Firefox or WebKit.
//
// sf-mail-structure 1.2.0: the row's keys are ui-mail's canvas keys, one set
// for both surfaces (ui-mail 0.15.0, BLOCK-CANVAS-SPEC item 11). Measured on
// ui-mail before (ui-control evidence 2026-12-14, 36 runs): the row menu drew
// ⌥↑ ⌥↓, no key for «Дублировать» and ⌦ for «Удалить», and Ctrl/⌘+D on a row
// did nothing.
//
// On the built bytes, with the real Loader and the package declared, at 1440
// and 390, light and dark, as an Apple platform and as another one (the
// platform the Framework formatter reads, set before the page starts), three
// loads each:
//   - a real click on a row's ⋯ opens the menu; its four keys read ⌥↑ ⌥↓ ⌘D ⌫
//     (Apple) or Alt+↑ Alt+↓ Ctrl+D ⌫, in the order of the entries, and
//     «Дублировать» has one;
//   - a real click on the row focuses it; real keys on it, in order:
//     Alt+↑ and Alt+↓ move it, Ctrl/⌘+D asks for a copy (the browser's
//     default prevented), Backspace and Delete ask to remove it; a bare D asks
//     for nothing;
//   - Ctrl/⌘ with the key that prints «в» on a Russian layout (code KeyD)
//     asks for a copy too: a trusted key through the DevTools protocol in
//     Chromium, a dispatched KeyboardEvent elsewhere (Playwright cannot switch
//     the layout of Firefox or WebKit);
//   - Ctrl/⌘+D on the pinned header asks for nothing (refused pinned);
//   - the console says no error and SF.shortcuts no conflict.
import {createServer} from 'node:http';
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {extname, join, resolve} from 'node:path';
import * as playwright from 'playwright';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};
const OPTIONS = new Set(['--report', '--engine', '--loads', '--shots']);
const roots = args.filter((value, index) => !value.startsWith('--') && !OPTIONS.has(args[index - 1]));
if (!roots[0]) throw new Error('Build output root is required');
const reportFile = option('--report', null);
const ENGINE = option('--engine', 'chromium');
const LOADS = Number(option('--loads', 3));
const SHOTS = option('--shots', null);
if (!['chromium', 'firefox', 'webkit'].includes(ENGINE)) throw new Error(`unknown engine ${ENGINE}`);
const out = resolve(roots[0]);
const parts = {core: join(out, 'core', 'core'), component: join(out, 'component', 'component'), smart: join(out, 'smart', 'smart'), utility: join(out, 'utility', 'utility')};
for (const [name, path] of Object.entries(parts)) if (!existsSync(path)) throw new Error(`${name} not found under ${out}`);
const ruleFile = join(parts.smart, 'rule.js');
const registered = existsSync(ruleFile) ? /registerPackage\(\s*["']([a-z][a-z0-9-]*)["']/u.exec(readFileSync(ruleFile, 'utf8')) : null;
const PACKAGE = registered ? registered[1] : 'pro';

const ROWS = [
  {id: 'b1', title: 'Шапка · Логотип', icon: 'image', family: 'header'},
  {id: 'b2', title: 'Заголовок', summary: 'Осенняя рассылка', icon: 'title'},
  {id: 'b3', title: 'Текст', summary: 'Здравствуйте! Рассказываем…', icon: 'notes'},
  {id: 'b4', title: 'Кнопка', summary: 'Подробнее', icon: 'smart_button'},
  {id: 'b5', title: 'Подвал · Простой', icon: 'view_agenda', family: 'footer'},
];
const page = (theme) => `<!doctype html><html lang="ru" class="theme-${theme}"><head><meta charset="utf-8"><title>mail-structure row keys</title><link rel="icon" href="data:,">
<script>window.sfPath='/distr/';window.sfSmartPath='/distr/';window.SF_BOOT_CONFIG={preloader:{enabled:false},packages:{${PACKAGE}:{base:'/distr/smart'}}};</script>
<link rel="stylesheet" href="/distr/core/css/core.css">
<style>body { margin: 0; background: var(--sf-surface-page); } main { max-inline-size: 360px; padding: 16px; }</style>
<script src="/distr/core/js/core.js"></script></head><body>
<main><sf-mail-structure id="structure" selected="b2"></sf-mail-structure></main>
<script>
  const structure = document.getElementById('structure');
  structure.rows = ${JSON.stringify(ROWS)};
  window.heard = [];
  window.prevented = [];
  for (const name of ['select', 'move', 'insert', 'add', 'duplicate', 'delete', 'replace']) {
    structure.addEventListener('sf-mail-structure-' + name, (event) => window.heard.push([name, event.detail]));
  }
  // After the document's listeners (SF.shortcuts listens there): whether the key's default was kept.
  window.addEventListener('keydown', (event) => window.prevented.push([event.key, event.defaultPrevented]));
</script>
</body></html>`;

// The platform the Framework formatter and parser read (isApplePlatform:
// navigator.userAgentData.platform, else navigator.platform).
const PLATFORM = {
  apple: () => {},
  other: () => {
    for (const target of [Navigator.prototype, navigator]) {
      try { Object.defineProperty(target, 'platform', {get: () => 'Win32', configurable: true}); } catch {}
    }
    for (const target of [globalThis.NavigatorUAData?.prototype, navigator.userAgentData].filter(Boolean)) {
      try { Object.defineProperty(target, 'platform', {get: () => 'Windows', configurable: true}); } catch {}
    }
  },
};
const CAPS = {apple: ['⌥↑', '⌥↓', '⌘D', '⌫'], other: ['Alt+↑', 'Alt+↓', 'Ctrl+D', '⌫']};

let current = '';
const types = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://probe').pathname);
  if (path === '/probe') {
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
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

const browser = await playwright[ENGINE].launch(ENGINE === 'chromium' ? {ignoreDefaultArgs: ['--hide-scrollbars']} : {});
if (SHOTS) mkdirSync(SHOTS, {recursive: true});

const cases = [];
for (const platform of ['apple', 'other']) {
  for (const width of [1440, 390]) {
    for (const theme of ['light', 'dark']) {
      for (let load = 1; load <= LOADS; load += 1) cases.push({platform, width, theme, load});
    }
  }
}

const rowSelector = (id) => `#structure [data-sf-sortable-item="${id}"]`;
const results = [];
for (const item of cases) {
  const {platform, width, theme, load} = item;
  const fails = [];
  const consoleLines = [];
  const context = await browser.newContext({viewport: {width, height: 800}, colorScheme: theme});
  await context.addInitScript(PLATFORM[platform]);
  const tab = await context.newPage();
  tab.on('console', (message) => {
    if (message.type() === 'error' || (message.type() === 'warning' && /SF\.shortcuts/u.test(message.text()))) consoleLines.push(`${message.type()}: ${message.text().slice(0, 240)}`);
  });
  tab.on('pageerror', (error) => consoleLines.push(`pageerror: ${error.message.slice(0, 240)}`));
  current = page(theme);
  const record = {...item, engine: ENGINE};
  try {
    await tab.goto(`${base}/probe`, {waitUntil: 'load'});
    await tab.waitForFunction(() => globalThis.SF?.shortcuts && customElements.get('sf-mail-structure') && document.querySelector('#structure [data-sf-sortable-item="b3"] sf-button-icon button'), null, {timeout: 20000});
    await tab.waitForTimeout(300);
    const apple = await tab.evaluate(() => globalThis.SF.shortcuts.isApple());
    if (apple !== (platform === 'apple')) fails.push(`platform: SF.shortcuts.isApple() is ${apple}`);
    const command = apple ? 'Meta' : 'Control';

    // 1. A real click on the row's ⋯: the menu's keys.
    await tab.locator(`${rowSelector('b3')} sf-button-icon button`).click();
    const menuItems = tab.locator('#structure .sf-mail-structure-menu .sf-context-menu-item');
    await tab.waitForFunction(() => document.querySelectorAll('#structure .sf-mail-structure-menu .sf-context-menu-item-shortcut').length >= 4, null, {timeout: 8000}).catch(() => {});
    const menu = await tab.evaluate(() => [...document.querySelectorAll('#structure .sf-mail-structure-menu .sf-context-menu-item')]
      .filter((node) => node.getBoundingClientRect().height > 0)
      .map((node) => ({
        text: (node.querySelector('.sf-context-menu-item-text, .sf-context-menu-item-label')?.textContent ?? node.textContent).trim(),
        keys: (node.querySelector('.sf-context-menu-item-shortcut')?.textContent ?? '').replace(/\s+/gu, ''),
      })));
    record.menu = menu;
    const keyed = menu.filter((entry) => entry.keys);
    if (JSON.stringify(keyed.map((entry) => entry.keys)) !== JSON.stringify(CAPS[platform])) fails.push(`menu keys ${JSON.stringify(keyed.map((entry) => entry.keys))}, want ${JSON.stringify(CAPS[platform])}`);
    const copy = menu.find((entry) => entry.text.includes('Дублировать'));
    if (!copy || copy.keys !== CAPS[platform][2]) fails.push(`«Дублировать» shows ${JSON.stringify(copy?.keys)}`);
    const remove = menu.find((entry) => entry.text.includes('Удалить'));
    if (!remove || remove.keys !== '⌫') fails.push(`«Удалить» shows ${JSON.stringify(remove?.keys)}`);
    if (await menuItems.count() === 0) fails.push('menu did not open');
    if (SHOTS && load === 1) await tab.screenshot({path: join(SHOTS, `menu-${ENGINE}-${platform}-${width}-${theme}.png`)});
    await tab.keyboard.press('Escape');
    await tab.waitForTimeout(200);

    // 2. A real click on the row, then real keys on it.
    await tab.locator(`${rowSelector('b3')} .sf-mail-structure-title`).click();
    await tab.waitForTimeout(150);
    const focused = await tab.evaluate(() => document.activeElement?.dataset?.sfSortableItem ?? document.activeElement?.localName);
    if (focused !== 'b3') fails.push(`focus after the click is on ${focused}`);
    await tab.evaluate(() => { window.heard.length = 0; window.prevented.length = 0; });
    for (const key of ['Alt+ArrowUp', 'Alt+ArrowDown', `${command}+d`, 'Backspace', 'Delete', 'd']) {
      await tab.keyboard.press(key);
      await tab.waitForTimeout(60);
    }
    // A Russian layout: Ctrl/⌘ with the key that prints «в».
    if (ENGINE === 'chromium') {
      const cdp = await context.newCDPSession(tab);
      const modifiers = apple ? 4 : 2;
      await cdp.send('Input.dispatchKeyEvent', {type: 'rawKeyDown', key: 'в', code: 'KeyD', windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68, modifiers});
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'в', code: 'KeyD', windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68, modifiers});
      record.russian = 'cdp';
    } else {
      await tab.evaluate((isApple) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key: 'в', code: 'KeyD', metaKey: isApple, ctrlKey: !isApple, bubbles: true, cancelable: true, composed: true})), apple);
      record.russian = 'dispatched';
    }
    await tab.waitForTimeout(150);
    const after = await tab.evaluate(() => ({heard: window.heard.slice(), prevented: window.prevented.slice()}));
    record.heard = after.heard;
    const want = [
      ['move', {id: 'b3', index: 1}],
      ['move', {id: 'b3', index: 3}],
      ['duplicate', {id: 'b3'}],
      ['delete', {ids: ['b3'], id: 'b3'}],
      ['delete', {ids: ['b3'], id: 'b3'}],
      ['duplicate', {id: 'b3'}],
    ];
    if (JSON.stringify(after.heard) !== JSON.stringify(want)) fails.push(`row keys sent ${JSON.stringify(after.heard)}`);
    // The D presses in order: Ctrl/⌘+D and Ctrl/⌘+«в» are taken (the
    // browser's bookmark prevented), the bare d is left alone.
    const copyKey = after.prevented.filter(([key]) => key.toLowerCase() === 'd' || key === 'в').map(([, taken]) => taken);
    record.prevented = after.prevented;
    if (JSON.stringify(copyKey) !== JSON.stringify([true, false, true])) fails.push(`D presses taken ${JSON.stringify(copyKey)}, want [true,false,true] (Ctrl/⌘+D, d, Ctrl/⌘+«в»)`);

    // 3. The pinned header refuses the copy key.
    await tab.evaluate(() => { window.heard.length = 0; });
    await tab.locator(`${rowSelector('b1')} .sf-mail-structure-title`).click();
    await tab.waitForTimeout(100);
    await tab.evaluate(() => { window.heard = window.heard.filter(([name]) => name !== 'select'); });
    await tab.keyboard.press(`${command}+d`);
    await tab.waitForTimeout(150);
    const pinned = await tab.evaluate(() => ({heard: window.heard.slice(), notice: document.querySelector('#structure .sf-mail-structure-notice')?.textContent ?? ''}));
    if (pinned.heard.length) fails.push(`the pinned header sent ${JSON.stringify(pinned.heard)}`);
    if (!pinned.notice.includes('закреплены')) fails.push('the pinned refusal was not said');

    const conflicts = await tab.evaluate(() => globalThis.SF.shortcuts.conflicts().filter((one) => one.ids.some((id) => id.startsWith('sf-mail-structure'))));
    if (conflicts.length) fails.push(`SF.shortcuts conflicts ${JSON.stringify(conflicts)}`);
  } catch (error) {
    fails.push(`probe error: ${error.message.split('\n')[0]}`);
  }
  if (consoleLines.length) fails.push(...consoleLines.map((line) => `console ${line}`));
  record.ok = fails.length === 0;
  record.fails = fails;
  results.push(record);
  await context.close();
  console.log(`${record.ok ? 'ok  ' : 'FAIL'} ${ENGINE} ${platform} ${width} ${theme} load ${load}${fails.length ? `: ${fails.join('; ')}` : ''}`);
}
await browser.close();
server.close();

const failed = results.filter((one) => !one.ok);
const summary = {probe: 'mail-structure-row-keys', engine: ENGINE, cases: results.length, passed: results.length - failed.length, failed: failed.length};
console.log(JSON.stringify(summary));
if (reportFile) writeFileSync(resolve(reportFile), `${JSON.stringify({...summary, results}, null, 2)}\n`);
process.exit(failed.length ? 1 : 0);
