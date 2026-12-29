import assert from 'node:assert/strict';
import test from 'node:test';
import {fromSource, handlers, tableClass} from './fixtures/class-harness.mjs';

// «Очистить» and the cross of a field go with what they clear: the focus that stood
// on them is handed to a neighbour that stays (sf-view-table 1.45.20). By real
// presses: tests/browser/view-another-list.browser.mjs, scene 5.
const FIELDS = ['city', 'state'].map((key) => ({key, label: key.toUpperCase(), filter: {control: 'text'}}));
const TEMPLATE = 'src/smart/view-table/js/templates/default.js';

// The handler written right after a text of the element, as in «Очистить».
function after(one, word) {
  if (Array.isArray(one)) return one.map((each) => after(each, word)).find(Boolean);
  const at = one?.values?.findIndex((value, place) => typeof value === 'function' && one.values[place - 1] === word) ?? -1;
  return at === -1 ? one?.values?.map((each) => after(each, word)).find(Boolean) : one.values[at];
}

function stand(bar, t) {
  const body = {name: 'page'};
  const page = {activeElement: body, body};
  const button = (name) => ({name, focus() { page.activeElement = this; }});
  const filter = button('filter');
  const toolbar = {querySelector: (selector) => (selector.includes(bar === 'renderListToolbar' ? '.sf-table-list-filter button' : '.sf-table-toolbar-start > div:first-child > sf-button button') ? filter : null)};
  const one = new (tableClass())();
  one.closeContextMenu = () => {};
  one.setFilterFields(FIELDS);
  for (const key of ['city', 'state']) one.patchTempFilterTagSettings(key, {active: true, label: key.toUpperCase(), control: 'text'});
  handlers(one.renderFilterSettingsContextMenu({}), 'click', 'Применить').at(-1)();
  assert.deepEqual(Object.keys(one.getCurrentFilterTags()), ['city', 'state']);
  one.events.length = 0;
  const was = globalThis.document;
  globalThis.document = page;
  t.after(() => { globalThis.document = was; });
  // The control pressed: its own button first, and for a field the cross after it.
  const control = () => {
    const [first, cross] = [button('field'), button('cross')];
    return {first, cross, contains: (node) => node === first || node === cross, closest: () => toolbar, querySelector: () => first};
  };
  const drawnBar = () => fromSource(TEMPLATE, bar)({component: one, clearText: 'Очистить', filterText: 'Фильтр', controlSize: null});
  const press = {
    clear: (event) => after(drawnBar(), 'Очистить')(event),
    cross: (event) => handlers(drawnBar(), 'sf-tag-close', '')[0](event),
  };
  return {one, page, body, press, control, button};
}

for (const bar of ['renderToolbar', 'renderListToolbar']) for (const what of ['clear', 'cross']) {
  const left = what === 'clear' ? [] : ['state'];
  test(`${bar}, ${what}: the focus on the control that goes is handed to «Фильтр»`, (t) => {
    const {one, page, press, control} = stand(bar, t);
    const at = control();
    page.activeElement = at.cross;
    press[what]({currentTarget: at});
    assert.deepEqual(Object.keys(one.getCurrentFilterTags()), left);
    assert.equal(page.activeElement.name, 'filter');
    assert.deepEqual(one.events.map(([name]) => name), ['filter-change'], 'asked once');
  });
  test(`${bar}, ${what}: a focus that stands elsewhere is left, and none is made`, (t) => {
    for (const name of ['search', 'page']) {
      const {one, page, body, press, control, button} = stand(bar, t);
      const place = name === 'page' ? body : button(name);
      page.activeElement = place;
      press[what]({currentTarget: control()});
      assert.equal(page.activeElement, place);
      assert.deepEqual(Object.keys(one.getCurrentFilterTags()), left);
    }
  });
}

test('a page that places the focus itself, on hearing of the change, is not overruled', (t) => {
  const {one, page, press, control, button} = stand('renderToolbar', t);
  const at = control(); const own = button('own');
  page.activeElement = at.cross;
  const emit = one.emitTableEvent.bind(one);
  one.emitTableEvent = (...args) => { page.activeElement = own; return emit(...args); };
  press.clear({currentTarget: at});
  assert.equal(page.activeElement, own);
});

test('a page that keeps the field: its own button', (t) => {
  const {one, page, press, control} = stand('renderToolbar', t);
  const at = control();
  page.activeElement = at.cross;
  const emit = one.emitTableEvent.bind(one);
  one.emitTableEvent = (...args) => { one.setActiveFilterFields(['city', 'state']); return emit(...args); };
  press.cross({currentTarget: at});
  assert.equal(page.activeElement, at.first);
});
