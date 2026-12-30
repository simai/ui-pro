#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// The window «Переместить» chooses no place for the person (Larena; sf-view
// 1.49.15, ported from the View set, ui-view d4c0f315), by real presses and keys at 1440, 768 and 390 (a touch page at 390),
// three loads each, the console clean:
// - it opens with no place marked and the main button off; a press on the button
//   and Enter, from the window and from a place, send nothing and keep it open;
// - a choice by mouse, touch or the keyboard (Tab to the list, Space, an arrow)
//   turns the button on, and the place chosen is the one sent;
// - closed and opened again it is empty again;
// - a list of one place chooses nothing itself.
// NOT RUN YET. The places are sf-radio in this copy, not sf-input-choice.
import {resolve, join, extname, sep} from 'node:path';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {chromium} from 'playwright';

if (!process.argv[2]) throw new Error('Build output root is required');
const out = resolve(process.argv[2]);
const mounts = [['/distr/core/', join(out, 'core', 'core')], ['/distr/rule/', join(out, 'core', 'rule')],
  ['/distr/component/', join(out, 'component', 'component')], ['/distr/utility/', join(out, 'utility', 'utility')],
  ['/distr/smart/', join(out, 'smart', 'smart')]];
const TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.html': 'text/html', '.png': 'image/png'};
const file = (path) => {
  for (const [prefix, root] of mounts) {
    if (!path.startsWith(prefix)) continue;
    const target = resolve(root, path.slice(prefix.length));
    if (target.startsWith(root + sep) && existsSync(target) && statSync(target).isFile()) return target;
  }
  return null;
};
const PAGE = `<!doctype html>
<html lang="ru" class="theme-light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/distr/core/css/core.css">
<script>
window.sfPath = '/distr/'; window.sfSmartPath = '/distr/';
window.SF_BOOT_CONFIG = {cacheVersion: 'move', pluginListVersion: 'move', preloader: {enabled: false}, packages: {pro: {base: '/distr/smart/'}}};
</script>
<script src="/distr/core/lang/ru.js"></script>
<script src="/distr/core/js/core.js"></script>
<style>html,body{background:var(--sf-surface-page);margin:0}body{padding:16px}</style>
</head><body><main>
<sf-view id="v" aria-label="Разделы" collection="sections" size="1/2">
  <sf-view-table slot="content" aria-label="Разделы"></sf-view-table>
</sf-view></main>
<script>
(function(){
  var RECORDS=[{id:'about',revision:'1',actions:['view','move'],title:'О компании',has_children:false}];
  var view=document.getElementById('v');
  window.moves=[];
  window.targets={root:true,reorder:true,parents:[{id:'blog',label:'Блог',path:[]},{id:'catalog',label:'Каталог',path:['Сайт']}]};
  var port={version:'1.15.0',capabilities:['row-actions','tree','tree-move'],
    describe:function(){return {fields:[],layouts:['table'],permissions:{}}},
    raise:function(intent,p){
      if(intent==='query.change')return Promise.resolve({answer:'applied',sequence:p.sequence,data:{columns:[{key:'title',label:'Раздел',role:'title'}],records:RECORDS,total:1,tree:{mode:'tree',has_next:false}}});
      if(intent==='node.targets')return Promise.resolve({answer:'applied',data:{move_targets:Object.assign({id:p.id},window.targets)}});
      if(intent==='node.move')window.moves.push({parent:p.parent,index:p.index});
      return Promise.resolve({answer:'applied'})}};
  customElements.whenDefined('sf-view').then(function(){view.setHostPort(port)});
})();
</script></body></html>`;

const failures = [];
const results = [];
const DIALOG = '.sf-modal[role="dialog"]';
const APPLY = `:is(${DIALOG} [data-apply] button, ${DIALOG} button[data-apply])`;
const browser = await chromium.launch({headless: true, ignoreDefaultArgs: ['--hide-scrollbars']});
const windowState = (page) => page.evaluate(([dialog, apply]) => {
  const group = document.querySelector(`${dialog} [role="radiogroup"]`);
  const rows = [...(group?.querySelectorAll('.sf-radio-button') ?? [])].filter((node) => node.getClientRects().length);
  const name = (node) => node.querySelector('.sf-radio-button-text')?.textContent.trim();
  return {open: Boolean(group?.getClientRects) && rows.length > 0, places: rows.map(name),
    chosen: rows.filter((node) => node.querySelector('input')?.checked).map(name),
    off: document.querySelector(apply)?.disabled ?? null, moves: window.moves.length};
}, [DIALOG, APPLY]);

try {
  for (const width of [1440, 768, 390]) for (let load = 1; load <= 3; load += 1) {
    const phone = width === 390;
    const label = {width, load};
    const errors = [];
    const context = await browser.newContext({viewport: {width, height: 900}, hasTouch: phone, isMobile: phone});
    const page = await context.newPage();
    const want = (ok, got, more) => { if (!ok) failures.push({...label, got, more}); };
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('http://probe.test/**', (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      if (path === '/') return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: PAGE});
      if (path === '/favicon.ico') return route.fulfill({status: 204, body: ''});
      const target = file(path);
      if (!target) return route.fulfill({status: 404, body: ''});
      const type = TYPES[extname(target)] ?? 'application/octet-stream';
      return route.fulfill({status: 200, contentType: /^(text|application\/json)/u.test(type) ? `${type}; charset=utf-8` : type, body: readFileSync(target)});
    });
    const press = (locator) => (phone ? locator.tap({timeout: 8000}) : locator.click({timeout: 8000}));
    // A press where the button stands, whether it is on or off.
    const pressAt = async (selector) => {
      const box = await page.locator(selector).first().boundingBox();
      if (!box) { want(false, `${selector} is not drawn`); return; }
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await page.waitForTimeout(150);
    };
    const place = (text) => page.locator(`${DIALOG} .sf-radio-button`).filter({hasText: text, visible: true}).first();
    const isOff = (off) => page.waitForFunction(([selector, wanted]) => document.querySelector(selector)?.disabled === wanted, [APPLY, off], {timeout: 5000}).then(() => true, () => false);
    const closed = () => page.waitForFunction((selector) => !document.querySelector(selector), DIALOG, {timeout: 8000}).then(() => true, () => false);
    const open = async () => {
      await press(page.locator('#v [data-row-id="about"] [data-sf-row-menu]').first());
      await press(page.locator('.sf-context-menu--open .sf-context-menu-item').filter({hasText: 'Переместить…'}).first());
      await page.locator(APPLY).first().waitFor({state: 'visible', timeout: 10000});
      await page.waitForTimeout(400);
    };
    const empty = async (when, places) => {
      const state = await windowState(page);
      want(state.places.length === places && !state.chosen.length && state.off === true, `${when}: a place is chosen or the button is on`, state);
      return state;
    };
    const nothingSent = async (when, before) => {
      const state = await windowState(page);
      want(state.open && state.moves === before, `${when}: the window closed or a move was sent`, state);
    };
    const sent = async (when, wanted) => {
      want(await closed(), `${when}: the window stayed open`);
      const moves = await page.evaluate(() => window.moves);
      want(JSON.stringify(moves.at(-1)) === JSON.stringify(wanted), `${when}: another place was sent`, {moves, wanted});
    };
    try {
      await page.goto('http://probe.test/');
      await page.locator('#v [data-row-id="about"] [data-sf-row-menu]').first().waitFor({state: 'visible', timeout: 15000});

      // Opened: nothing chosen; the button and Enter do nothing.
      await open();
      await empty('opened', 3);
      await pressAt(APPLY);
      await nothingSent('a press on the button', 0);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      await nothingSent('Enter in the window', 0);
      const radio = page.locator(`${DIALOG} [role="radiogroup"]`).first().locator('input[type="radio"]').first();
      await radio.focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      await nothingSent('Enter on a place', 0);
      await empty('after Enter', 3);

      // By mouse or touch, then cancelled: the next window is empty again.
      await press(place('Каталог'));
      want(await isOff(false), 'a place pressed did not turn the button on');
      await press(page.locator(`${DIALOG} button`).filter({hasText: 'Отмена', visible: true}).last());
      // The Framework may ask about a changed window before it closes.
      const leave = page.locator(`${DIALOG} button`).filter({hasText: 'Не сохранять', visible: true}).first();
      if (await leave.waitFor({state: 'visible', timeout: 800}).then(() => true, () => false)) await press(leave);
      want(await closed(), '«Отмена» did not close the window');
      await open();
      await empty('opened again', 3);
      await press(place('Каталог'));
      want(await isOff(false), 'a place pressed the second time did not turn the button on');
      await press(page.locator(APPLY).first());
      await sent('by a press', {parent: 'catalog', index: null});

      // By the keyboard alone: Tab to the list, Space takes the place in
      // focus, an arrow the next one; then Tab to the button and Enter.
      await open();
      const focus = async (selector) => {
        for (let step = 0; step < 12; step += 1) {
          await page.keyboard.press('Tab');
          if (await page.evaluate((wanted) => document.activeElement?.matches(wanted) ?? false, selector)) return true;
        }
        return false;
      };
      want(await focus(`${DIALOG} input[type="radio"]`), 'Tab does not reach the places');
      await empty('by the keyboard, before a choice', 3);
      await page.keyboard.press('Space');
      want(await isOff(false), 'Space on a place did not turn the button on');
      await page.keyboard.press('ArrowDown');
      const chosen = (await windowState(page)).chosen;
      want(JSON.stringify(chosen) === JSON.stringify(['Блог']), 'the arrow did not take the next place', chosen);
      want(await focus(APPLY), 'Tab does not reach the button');
      await page.keyboard.press('Enter');
      await sent('by the keyboard', {parent: 'blog', index: null});

      // One place only.
      await page.evaluate(() => { window.targets = {root: false, reorder: false, parents: [{id: 'blog', label: 'Блог', path: []}]}; });
      await open();
      const before = (await empty('one place', 1)).moves;
      await pressAt(APPLY);
      await nothingSent('one place, a press on the button', before);
      await press(place('Блог'));
      want(await isOff(false), 'the only place pressed did not turn the button on');
      await press(page.locator(APPLY).first());
      await sent('one place', {parent: 'blog', index: null});
      want(errors.length === 0, 'the console is not clean', errors);
    } catch (error) {
      want(false, `probe error: ${error.message.split('\n')[0]}`, errors);
    }
    results.push(label);
    await context.close();
  }
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
if (failures.length) { console.error(JSON.stringify(failures, null, 2)); process.exit(1); }
console.log('VIEW_MOVE_NO_DEFAULT_OK');
