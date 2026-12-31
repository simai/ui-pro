import assert from 'node:assert/strict';
import test from 'node:test';
import {handlers, tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, tick} from './fixtures/view-harness.mjs';

// «Сбросить» of the filter window inside sf-view: the real table's windows are
// pressed, its events go to the real view, and the host answers with the view's
// own filter. What the list is asked for and what the table shows are one.
const Table = tableClass();
const copy = (value) => JSON.parse(JSON.stringify(value));
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await tick(); };
const holds = (value) => ({operator: 'contains', value});
const saved = (key, label, more, filters, fields) => ({key, label, level: 'personal', revision: '1', ...more, query: {filters},
  data: {tags: Object.fromEntries(fields.map((one) => [one, {active: true, label: one, control: 'text'}])), values: filters}, settings: {filter_fields: fields}});

async function page({refuse = false} = {}) {
  const stored = {a: saved('a', 'A', {selected: true}, {sum: holds('5')}, ['sum']), b: saved('b', 'B', {}, {city: holds('Рим'), state: holds('new')}, ['city', 'state'])};
  const before = copy(stored);
  const sent = [];
  const view = new DataView();
  connect(view);
  view.setHostPort({version: '1.18.0', capabilities: ['saved-views', 'personal-column-settings'], raise: async (intent, payload) => {
    sent.push([intent, copy(payload)]);
    if (intent === 'query.change') return {answer: 'applied', sequence: payload.sequence,
      data: {records: [], columns: [{key: 'title'}], total: 0, saved_views: copy(Object.values(stored)), echo: {filters: payload.query.filters}}};
    if (intent === 'view.open' && refuse) return {answer: 'refused'};
    if (intent === 'view.open') return {answer: 'applied', data: {echo: {filters: copy(stored[payload.key].query.filters)}}};
    if (intent === 'view.save') stored[payload.key] = {...stored[payload.key], ...copy(payload), revision: `${payload.revision}+`};
    return {answer: 'applied'};
  }});
  await settle();
  const table = new Table();
  table.closeContextMenu = () => {};
  table.setAttribute('filter-templates', 'true');
  table.setFilterFields(['city', 'state', 'sum'].map((key) => ({key, label: key, filter: {control: 'text'}})));
  table.setTemplates(copy(stored));
  Object.defineProperty(view, 'table', {configurable: true, value: Object.assign(table, {
    setDataState() {}, setColumns() {}, setRows() {}, setSort() {}, setTemplates() {}, matches: () => false, closest: () => view,
  })});
  view.query = {...view.query, filters: {sum: holds('5')}};
  table.onEmit = (verb, detail) => view._onEvent({type: `sf-view-table-${verb}`, detail, target: table, currentTarget: null});
  sent.length = 0;
  const press = (tab, text) => { table._filterTab = tab; handlers(table.renderFilterSettingsContextMenu({}), 'click', text).at(-1)({}); };
  const same = (message) => assert.deepEqual(copy(table.getCurrentFilterValues()), copy(view.query.filters), message);
  return {view, table, stored, before, sent, press, same};
}

test('another view chosen after «Сбросить»: the list and the table hold its conditions, and nothing is written', async () => {
  for (const way of ['Сбросить', 'unticked']) {
    const {view, table, stored, before, sent, press, same} = await page();
    if (way === 'Сбросить') press('fields', 'Сбросить');
    else table.patchTempFilterTagSettings('city', {active: false, label: 'city', control: 'text'});
    table.selectTempFilterTemplate('b');
    press('templates', 'Применить');
    await settle();
    // The view is opened, and its rows are read with its own conditions.
    assert.deepEqual(sent.map(([intent, {key, query}]) => key ?? [intent, Object.keys(query.filters)]), ['b', ['query.change', ['city', 'state']]], way);
    assert.equal(sent[0][0], 'view.open');
    assert.deepEqual(Object.keys(view.query.filters), ['city', 'state'], way);
    same(way);
    assert.equal(table.hasUnsavedFilterDataChanges(), false, way);
    assert.deepEqual(stored, before, way);
    // One more condition goes with the view's own.
    table.patchTempFilterTagSettings('sum', {active: true, label: 'sum', control: 'text'});
    table.patchTempFilterValue('sum', holds('7'));
    handlers(table.renderTagsSettingsContextMenu({fieldKey: 'sum'}), 'click', 'Применить').at(-1)({});
    await settle();
    assert.deepEqual(Object.keys(copy(view.query.filters)).sort(), ['city', 'state', 'sum'], way);
    same(way);
  }
});

test('«Сбросить» and «Применить» ask the list once, without the field added, and save no columns', async () => {
  const {table, sent, press, same} = await page();
  table.patchTempFilterTagSettings('city', {active: true, label: 'city', control: 'text'});
  press('fields', 'Применить');
  table.patchTempFilterValue('city', holds('Каз'));
  handlers(table.renderTagsSettingsContextMenu({fieldKey: 'city'}), 'click', 'Применить').at(-1)({});
  await settle();
  sent.length = 0;
  press('fields', 'Сбросить');
  await settle();
  assert.deepEqual(sent, []);
  press('fields', 'Применить');
  await settle();
  assert.deepEqual(sent.map(([intent]) => intent), ['query.change']);
  assert.deepEqual(Object.keys(sent[0][1].query.filters), ['sum']);
  same();
});

// Its condition stayed in the query with no field on screen, and «Сохранить»
// wrote the view with it (acceptance 6d808ce13, N1).
test('another view chosen and one of its fields unticked: the view is opened, then asked without that field', async () => {
  for (const refused of [false, true]) {
    const {view, table, stored, before, sent, press, same} = await page({refuse: refused});
    table.selectTempFilterTemplate('b');
    table.patchTempFilterTagSettings('city', {active: false, label: 'city', control: 'text'});
    press('fields', 'Применить');
    await settle();
    if (refused) {
      assert.deepEqual([sent.map(([intent]) => intent), Object.keys(view.query.filters)], [['view.open'], ['sum']], 'not opened: the list stays as it was');
      continue;
    }
    assert.equal(sent[0][0], 'view.open');
    assert.deepEqual(copy(view.query.filters), {state: holds('new')});
    assert.deepEqual(sent.at(-1)[1].query.filters, {state: holds('new')});
    same();
    assert.deepEqual([...table.getActiveFilterFieldKeys()], ['state']);
    assert.deepEqual(stored, before, 'nothing is written by itself');
    assert.equal(table.hasUnsavedFilterDataChanges(), true);
    table.saveCurrentFilterTemplateData();
    await settle();
    const [, written] = sent.filter(([intent]) => intent === 'view.save').at(-1);
    assert.doesNotMatch(JSON.stringify(written), /Рим/u);
  }
});

test('a table standing alone says the view chosen, then its conditions without the field', () => {
  const one = new Table();
  one.closeContextMenu = () => {};
  one.setFilterFields(['city', 'state'].map((key) => ({key, label: key, filter: {control: 'text'}})));
  one.setTemplates({a: saved('a', 'A', {selected: true}, {}, []), b: saved('b', 'B', {}, {city: holds('Рим'), state: holds('new')}, ['city', 'state'])});
  one.selectTempFilterTemplate('b');
  one.patchTempFilterTagSettings('city', {active: false, label: 'city', control: 'text'});
  one._filterTab = 'fields';
  one.events.length = 0;
  handlers(one.renderFilterSettingsContextMenu({}), 'click', 'Применить').at(-1)({});
  assert.deepEqual(one.events.map(([name, detail]) => [name, detail.key ?? Object.keys(detail.values ?? {})]).slice(-2), [['template-select', 'b'], ['filter-change', ['state']]]);
});
