import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {URL} from 'node:url';
import {drawn, handlers, tableClass} from './fixtures/class-harness.mjs';

// The filter windows of a list on a phone are the bottom sheet with a heading
// and the close, as in the View set (Larena, 2026-12-28): the
// anchored window was stretched over the screen, unnamed, and its close lay
// under it. A table, and a list drawn wide, keep the window at its button.
// By real presses: the browser probe table-filter-sheet.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const source = read('src/smart/view-table/index.js');
const css = read('src/smart/view-table/js/templates/default.css');

// Which way renderContextMenu takes: the sheet, or the window at its button.
const MENUS = ['filter-settings', 'tag-settings', 'columns-settings', 'row'];
function way({list, width, menu}) {
  const rendered = [];
  const Table = tableClass({render: (template, host) => rendered.push(drawn(template) + String(host)), globalThis: {}});
  const one = new Table();
  Object.defineProperty(one, 'isList', {value: list});
  one._responsiveWidth = width;
  one.state = {...one.state, contextMenu: {open: true, menu, fieldKey: 'status'}};
  let sheet = 0;
  Object.assign(one, {drawFilterSheet: () => { sheet += 1; }, renderMainContextMenu: () => 'window', getPortalContainer: () => ({querySelector: () => null, querySelectorAll: () => []})});
  for (const name of ['showPortal', 'bindContextEvent', 'bindContextViewport', 'clampContextMenusToViewport', 'redrawWhenComponentsUpgrade', 'watchContextMenuPositions']) one[name] = () => one;
  one.renderContextMenu(one.state.contextMenu);
  return sheet ? 'sheet' : rendered.some((text) => text.includes('window')) ? 'window' : 'nothing';
}

test('a list on a phone opens its two filter windows as the sheet, and nothing else', () => {
  assert.deepEqual(MENUS.map((menu) => way({list: true, width: 358, menu})), ['sheet', 'sheet', 'window', 'window']);
});

test('a table at any width, and a list drawn wide, keep the window at its button', () => {
  for (const width of [358, 736, 1408]) assert.equal(way({list: false, width, menu: 'filter-settings'}), 'window', `table ${width}`);
  for (const width of [736, 1408]) assert.equal(way({list: true, width, menu: 'filter-settings'}), 'window', `list ${width}`);
});

const table = () => {
  const one = new (tableClass())();
  one.closed = 0;
  one.closeContextMenu = () => { one.closed += 1; };
  one.setFilterFields([{key: 'status', label: 'Статус'}]);
  return one;
};

test('the sheet is a bottom sf-drawer with a heading and its buttons at the foot', () => {
  const one = table();
  const fields = drawn(one.renderFilterSettingsContextMenu({}, {sheet: true}));
  assert.match(fields, /<sf-drawer\s[^>]*placement="bottom"\s+heading=Фильтр/u);
  assert.doesNotMatch(fields, /sf-menu-context|flex-1"?\s+aria-label/u);
  assert.equal((fields.match(/slot="footer"/gu) ?? []).length, 2);
  const field = drawn(one.renderTagsSettingsContextMenu({fieldKey: 'status'}, {sheet: true}));
  assert.match(field, /<sf-drawer\s[^>]*heading=Статус/u);
  assert.equal((field.match(/slot=footer/gu) ?? []).length, 2);
});

test('the window at the button is drawn as it was', () => {
  const one = table();
  const text = drawn(one.renderFilterSettingsContextMenu({}));
  assert.match(text, /<sf-menu-context/u);
  assert.doesNotMatch(text, /sf-drawer/u);
  assert.equal((text.match(/root-class=flex-1/gu) ?? []).length, 2);
});

test('closing the sheet drops what was not applied; a layer inside it closes nothing', () => {
  const one = table();
  one.patchTempFilterTagSettings('status', {active: true});
  const [closed] = handlers(one.renderFilterSettingsContextMenu({}, {sheet: true}), 'sf-drawer-closed', '');
  closed({target: 'inner', currentTarget: 'sheet'});
  assert.ok(one.tempSettings && !one.closed);
  closed({target: 'sheet', currentTarget: 'sheet'});
  assert.deepEqual([one.tempSettings, one.closed], [null, 1]);
});

test('nothing is stretched over the screen any more', () => {
  assert.doesNotMatch(css, /data-sf-sheet|sf-table-sheet-close/u);
  assert.doesNotMatch(source, /data-sf-sheet|sf-table-sheet-close/u);
  const relations = JSON.parse(read('src/smart/view-table/component.json'));
  assert.ok(JSON.stringify(relations).includes('"cl-drawer"'));
});

test('the main button is the first in the sheet (C157 (3)); the window keeps this package\'s order', () => {
  const one = table();
  const order = (text) => ['Применить', 'Сбросить'].map((word) => text.indexOf(`text=${word}`)).map((at, place) => (at < 0 ? text.indexOf(`text="${['Применить', 'Сбросить'][place]}`) : at));
  for (const [draw, data] of [['renderFilterSettingsContextMenu', {}], ['renderTagsSettingsContextMenu', {fieldKey: 'status'}]]) {
    const [sheetApply, sheetReset] = order(drawn(one[draw](data, {sheet: true})));
    const [menuApply, menuReset] = order(drawn(one[draw](data)));
    assert.ok(sheetApply > 0 && sheetApply < sheetReset, `${draw}: sheet`);
    assert.ok(menuReset > 0 && menuReset < menuApply, `${draw}: window`);
  }
});

test('from the sheet a template\'s «⋯» opens the Framework\'s one menu, from the window the submenu', async () => {
  const asked = [];
  const one = new (tableClass({menuOpen: async (options) => { asked.push(options); return {id: 'delete'}; }, Element: Object}))();
  one.resolveBoxedAnchor = () => ({getBoundingClientRect: () => ({left: 0, y: 0, width: 0, height: 0})});
  one.describeContextAnchor = () => null;
  one.setTemplates({mine: {key: 'mine', label: 'Мои'}});
  const event = {target: {}, currentTarget: {dataset: {}}, preventDefault() {}, stopPropagation() {}};
  const template = one.getFilterTemplateByKey('mine');
  one._filterSheet = {};
  one.openContextSubmenu(event, {type: 'filter-template-actions', template});
  await new Promise((done) => { setTimeout(done, 0); });
  assert.deepEqual(asked[0].entries.map((entry) => entry.id), ['rename', 'default', 'delete']);
  assert.ok(!one.state.contextMenu?.submenu?.open);
  assert.equal(one.getFilterTemplateByKey('mine', one.tempSettings.filter).deleted, true);
  one._filterSheet = null;
  one.openContextSubmenu(event, {type: 'filter-template-actions', template});
  assert.equal(one.state.contextMenu.submenu.open, true);
  assert.equal(asked.length, 1);
});

test('what the sheet holds is drawn again as its elements arrive', () => {
  // The sheet moves its content to a portal of its own; the body is remembered.
  const next = [];
  const one = new (tableClass({requestAnimationFrame: (step) => next.push(step)}))();
  const body = {};
  let held = true;
  const seen = [];
  Object.assign(one, {redrawWhenComponentsUpgrade: (root) => seen.push(root), openFilterSheet() {},
    getPortalContainer: () => ({querySelector: (selector) => (selector === 'sf-drawer' ? {} : held ? body : null)})});
  one.drawFilterSheet({menu: 'filter-settings'});
  held = false;
  one.drawFilterSheet({menu: 'filter-settings'});
  for (const step of next) step();
  assert.deepEqual(seen.map((root) => root === body), [true, true]);
});

// sf-drawer has whenRendered from the base and never answers it (its renderComponent is its own).
test('the sheet opens though the drawer never says it is drawn, once, and not when closed meanwhile', async () => {
  const frames = [];
  const one = new (tableClass({requestAnimationFrame: (step) => frames.push(step), customElements: {whenDefined: async () => {}}}))();
  const settle = () => new Promise((done) => { setTimeout(done, 0); });
  const run = async (whenRendered, leave = false) => {
    const sheet = {isConnected: true, opened: 0, whenRendered, open() { this.opened += 1; }};
    one.openFilterSheet(sheet);
    await settle();
    const early = sheet.opened;
    if (leave) sheet.isConnected = false;
    for (let frame = 0; frame < 3; frame += 1) { for (const step of frames.splice(0)) step(); await settle(); }
    return [early, sheet.opened];
  };
  assert.deepEqual(await run(() => new Promise(() => {})), [0, 1], 'silent');
  assert.deepEqual(await run(async () => {}), [1, 1], 'one that says so');
  assert.deepEqual(await run(undefined), [0, 1], 'one without the word');
  assert.deepEqual(await run(() => new Promise(() => {}), true), [0, 0], 'closed meanwhile');
});

test('a view renamed in its row: every button there has a name', () => {
  const one = new (tableClass())();
  one.setTemplates({mine: {key: 'mine', label: 'Мои'}, late: {key: 'late', label: 'Просроченные'}});
  one.set((state) => ({filter: {...state.filter, rename: 'late'}}));
  for (const sheet of [true, false]) {
    const text = drawn(one.renderFilterSettingsContextMenu({}, {sheet}));
    const buttons = text.match(/<sf-button-icon\b[^>]*>/gu);
    assert.deepEqual(buttons.filter((button) => !/aria-label="?\S/u.test(button)), []);
    const named = (icon) => buttons.find((button) => button.includes(`icon="${icon}"`)).match(/aria-label=([^\n]*?)(?:\s{2,}|\s\w+=|\s@|>|$)/u)[1].trim();
    assert.deepEqual(['close', 'check'].map(named), ['Отмена: Просроченные', 'Сохранить: Просроченные']);
  }
});
