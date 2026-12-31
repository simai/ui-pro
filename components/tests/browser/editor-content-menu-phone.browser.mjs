#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. The editor's own menu on a phone (390), by touch: the menu of the
// + (a block's kinds) and of the grip (the block's actions) opens at its button
// and does not go down as a bottom sheet. Before the press, after it and after
// Escape; a choice is taken from the menu where it stands.
// By the code: green over group build 41, whose sf-menu-context has no sheet for
// a button's menu; expected RED over group build 42 (sf-menu-context 1.30.0), for
// the released Pro and for the next one alike: the editor's <sf-menu-context popup>
// has no mark of a component's own menu, only «Ещё» of core/js/overflow-row.js has.
import {probe} from '../fixtures/probe-stand.mjs';

const paragraph = (id, value) => ({id, type: 'content.paragraph', data: {content: [{type: 'text', value}]}});
const DOCUMENT = {schema: 'simai.composition.document', schema_version: 1, id: 'page', profile: 'structured-content',
  root: {id: 'root', type: 'content.document', data: {title: 'Страница'}, slots: {default: [paragraph('p1', 'Первый абзац.'), paragraph('p2', 'Второй абзац.')]}}};
const BODY = `<main><sf-editor-content id="e"></sf-editor-content></main>
<script>customElements.whenDefined('sf-editor-content').then(function(){document.getElementById('e').document=${JSON.stringify(DOCUMENT)}});</script>`;
const OPEN = '#e .sf-content-editor-menu .sf-context-menu--open';

await probe({ok: 'EDITOR_CONTENT_MENU_PHONE_OK', body: BODY, scenes: [{width: 390, theme: 'light', loads: 3}, {width: 390, theme: 'dark', loads: 1}], steps: async ({page, want, press}) => {
  const blocks = page.locator('#e .sf-content-editor-blocks > .sf-content-editor-block');
  await blocks.nth(1).waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  for (const name of ['plus', 'grip']) {
    const button = page.locator(`#e .sf-content-editor-${name} button`);
    await press(blocks.first().locator('.sf-content-editor-field'));
    await page.locator('#e .sf-content-editor-gutter.is-shown').waitFor();
    want(await page.locator(OPEN).count() === 0, `${name}: the scene tries nothing: a menu is open before the press`);
    await press(button);
    await page.locator(OPEN).first().waitFor();
    await page.waitForTimeout(400);
    const seen = await page.evaluate(([open, own]) => {
      const box = (node) => { const {left, top, right, bottom} = node.getBoundingClientRect(); return {left, top, right, bottom}; };
      const menu = document.querySelector(open);
      return {sheet: menu.hasAttribute('data-sf-sheet'), menu: box(menu.querySelector('.sf-context-menu-content') ?? menu), button: box(document.querySelector(own)), width: innerWidth, height: innerHeight};
    }, [OPEN, `#e .sf-content-editor-${name} button`]);
    want(!seen.sheet, `${name}: the menu is the bottom sheet`, seen);
    const gap = Math.max(seen.menu.top - seen.button.bottom, seen.button.top - seen.menu.bottom);
    want(gap >= -1 && gap <= 16, `${name}: the menu is not at its button`, {gap, ...seen});
    want(seen.menu.left < seen.button.right && seen.menu.right > seen.button.left, `${name}: the menu stands beside its button's column`, seen);
    want(seen.menu.left >= 0 && seen.menu.right <= seen.width && seen.menu.top >= 0 && seen.menu.bottom <= seen.height, `${name}: the menu leaves the screen`, seen);
    await page.keyboard.press('Escape');
    await page.waitForFunction((open) => !document.querySelector(open), OPEN);
  }
  await press(page.locator('#e .sf-content-editor-grip button'));
  await press(page.locator(`${OPEN} .sf-context-menu-item`).filter({hasText: 'Дублировать', visible: true}));
  await page.waitForFunction(() => document.querySelectorAll('#e .sf-content-editor-blocks > .sf-content-editor-block').length === 3).catch(() => {});
  want(await blocks.count() === 3, 'the choice in the menu is not taken', await blocks.count());
}});
