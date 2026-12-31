#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// The editor's menus on a phone, by touch (owner decision C495, 2026-12-26):
// - the + (a block's kinds) and the grip (the block's actions) open the bottom
//   sheet at 390; Escape closes it; a choice does its work and typing goes on in
//   the block it made;
// - «Ещё» of the bar over selected words is a component's own menu and opens at its
//   button. The bar holds its four tools at 390, so that scene is 200 wide.
// Over group build 41 the menu of the + and of the grip stands at its button: red
// there, by sf-menu-context before 1.30.0.
// The console is clean since sf-editor-content 1.5.9: before it the bar of a block had no
// words for its alignment and its choices said aria-pressed in a look that draws none.
import {probe} from '../fixtures/probe-stand.mjs';

const paragraph = (id, value) => ({id, type: 'content.paragraph', data: {content: [{type: 'text', value}]}});
const DOCUMENT = {schema: 'simai.composition.document', schema_version: 1, id: 'page', profile: 'structured-content',
  root: {id: 'root', type: 'content.document', data: {title: 'Страница'}, slots: {default: [paragraph('p1', 'Первый абзац.'), paragraph('p2', 'Второй абзац.')]}}};
const BODY = `<main><sf-editor-content id="e"></sf-editor-content></main>
<script>customElements.whenDefined('sf-editor-content').then(function(){document.getElementById('e').document=${JSON.stringify(DOCUMENT)}});</script>`;
const OPEN = '.sf-context-menu--open';
const scenes = [{name: 'sheet', width: 390, theme: 'light', loads: 3}, {name: 'sheet', width: 390, theme: 'dark', loads: 1}, {name: 'more', width: 200, theme: 'light', loads: 3}];

await probe({ok: 'EDITOR_CONTENT_MENU_PHONE_OK', body: BODY, scenes, steps: async ({page, scene, want, press}) => {
  const blocks = page.locator('#e .sf-content-editor-blocks > .sf-content-editor-block');
  await blocks.nth(1).waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const open = async (button) => {
    want(await page.locator(OPEN).count() === 0, 'the scene tries nothing: a menu is open before the press');
    await press(button);
    await page.locator(OPEN).first().waitFor();
    await page.waitForTimeout(400);
    const own = await button.first().boundingBox();
    return {own, ...await page.evaluate((selector) => {
      const menu = document.querySelector(selector), {left, top, right, bottom} = menu.getBoundingClientRect();
      return {sheet: menu.hasAttribute('data-sf-sheet'), left, top, right, bottom, width: innerWidth, height: innerHeight};
    }, OPEN)};
  };
  const closed = () => page.waitForFunction((selector) => !document.querySelector(selector), OPEN);
  const row = (text) => page.locator(`${OPEN} .sf-context-menu-item`).filter({hasText: text, visible: true}).first();
  await press(blocks.first().locator('.sf-content-editor-field'));
  await page.locator('#e .sf-content-editor-gutter.is-shown').waitFor();

  if (scene.name === 'more') {
    await page.evaluate(() => {
      const words = document.createTreeWalker(document.querySelector('#e .sf-content-editor-blocks .sf-content-editor-field'), NodeFilter.SHOW_TEXT).nextNode();
      getSelection().setBaseAndExtent(words, 0, words, 6);
    });
    const seen = await open(page.locator('.sf-inline-editor-toolbar button[aria-haspopup="menu"]').filter({visible: true}));
    want(!seen.sheet, '«Ещё» is the bottom sheet', seen);
    const gap = Math.max(seen.top - (seen.own.y + seen.own.height), seen.own.y - seen.bottom);
    want(gap >= -1 && gap <= 16 && seen.left < seen.own.x + seen.own.width && seen.right > seen.own.x, '«Ещё» does not open at its button', {gap, ...seen});
    want(seen.left >= 0 && seen.right <= seen.width && seen.top >= 0 && seen.bottom <= seen.height, 'the menu leaves the screen', seen);
    return;
  }

  const button = (name) => page.locator(`#e .sf-content-editor-${name} button`);
  // The grip first: Escape gives the + its focus back with its tip shown, and the tip lies over the grip.
  for (const name of ['grip', 'plus']) {
    const seen = await open(button(name));
    want(seen.sheet && Math.abs(seen.bottom - seen.height) <= 1 && seen.left <= 0 && seen.right >= seen.width, `${name}: the menu is not the bottom sheet`, seen);
    want(seen.top >= 0, `${name}: the sheet leaves the screen`, seen);
    if (name === 'grip') {
      const said = await page.locator('#e .sf-content-editor-quick [data-param="align"] button').allTextContents();
      want(JSON.stringify(said.map((one) => one.trim())) === '["К началу","По центру","К концу"]', 'the bar of a block says its alignment in other words', said);
    }
    await page.keyboard.press('Escape');
    await closed();
  }
  const lines = () => blocks.evaluateAll((all) => all.map((block) => block.textContent.trim()));
  await open(button('plus'));
  await press(row('Заголовок'));
  await closed();
  await page.waitForTimeout(300);
  await page.keyboard.type('Новый');
  want(JSON.stringify(await lines()) === '["Первый абзац.","Новый","Второй абзац."]', 'the + made no block below that takes the words typed', await lines());
}});
