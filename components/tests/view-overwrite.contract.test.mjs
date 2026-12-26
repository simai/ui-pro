import assert from 'node:assert/strict';
import test from 'node:test';
import {handlers, tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, tick} from './fixtures/view-harness.mjs';

// Conditions kept in one saved view are never written over by another's: the
// real table's windows are pressed, its events go to the real sf-view, and the
// host keeps what view.save brings, as Larena and the reference host do.
const Table = tableClass();
const copy = (value) => JSON.parse(JSON.stringify(value));
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await tick(); };

async function page({open = () => ({answer: 'applied'})} = {}) {
  const stored = {
    a: {key: 'a', label: 'A', revision: '1', query: {filters: {status: 'new'}}, layout: {columns: [{key: 'status'}]}, settings: {filter_fields: ['status']}},
    b: {key: 'b', label: 'B', revision: '4', query: {filters: {city: 'Kazan'}}, layout: {columns: [{key: 'city'}]}, settings: {filter_fields: ['city']}},
  };
  const before = copy(stored);
  const sent = [];
  const view = new DataView();
  connect(view);
  view.setHostPort({version: '1.18.0', capabilities: ['saved-views'], raise: async (intent, payload) => {
    if (intent !== 'query.change') sent.push([intent, copy(payload)]);
    if (intent === 'query.change') return {answer: 'applied', sequence: payload.sequence,
      data: {records: [], columns: [{key: 'title'}], total: 0, saved_views: copy(Object.values(stored)), echo: {filters: payload.query.filters}}};
    if (intent === 'view.open') {
      const answer = await open(payload.key);
      return answer.answer === 'applied' ? {...answer, data: {echo: {filters: stored[payload.key].query.filters}}} : answer;
    }
    if (intent === 'view.save') stored[payload.key] = {...stored[payload.key], ...copy(payload), revision: `${payload.revision}+`};
    return {answer: 'applied'};
  }});
  await settle();
  const table = new Table();
  table.closeContextMenu = () => {};
  table.setAttribute('filter-templates', 'true');
  table.setFilterFields([{key: 'status', label: 'Status'}, {key: 'city', label: 'City'}]);
  table.setTemplates({a: {...stored.a, selected: true}, b: stored.b});
  Object.defineProperty(view, 'table', {configurable: true, value: Object.assign(table, {
    setDataState() {}, setColumns() {}, setRows() {}, setSort() {}, setTemplates() {}, matches: () => false, closest: () => view,
  })});
  view.query = {...view.query, filters: {status: 'new'}};
  table.onEmit = (verb, detail) => view._onEvent({type: `sf-view-table-${verb}`, detail, target: table, currentTarget: null});
  const apply = () => handlers(table.renderFilterSettingsContextMenu({}), 'click', table.text('filterApplyText', 'filter-apply-text'))[0]({});
  const choose = (key) => { table.selectTempFilterTemplate(key); apply(); };
  return {view, table, stored, before, sent, apply, choose, selected: () => table.getSelectedFilterTemplate().key};
}

test('choosing another view opens it and writes neither', async () => {
  const one = await page();
  one.choose('b');
  await settle();
  assert.deepEqual(one.sent.map(([intent, {key}]) => [intent, key]), [['view.open', 'b']]);
  assert.deepEqual(one.stored, one.before);
  assert.deepEqual(copy(one.view.query.filters), {city: 'Kazan'});
});

test('a pin, the order and the default mark write no conditions', async () => {
  for (const patch of [{pinned: true}, {default: true}, {order: 9}]) {
    const one = await page();
    one.table.patchTempFilterTemplateSettings('b', patch);
    one.apply();
    await settle();
    assert.deepEqual(one.stored, one.before, JSON.stringify(patch));
  }
});

test('a new name goes with the view\'s own conditions, columns and fields', async () => {
  const one = await page();
  one.table.saveFilterTemplatePatch('b', {label: 'Kazan'});
  await settle();
  assert.equal(one.stored.b.label, 'Kazan');
  for (const part of ['query', 'layout', 'settings']) assert.deepEqual(one.stored.b[part], one.before.b[part], part);
  assert.deepEqual(one.stored.a, one.before.a);
});

test('a view the host did not open is not written: the table is back on the one on screen', async () => {
  for (const answer of [{answer: 'refused', reason: 'x'}, {answer: 'unavailable'}, {answer: 'conflict'}]) {
    const one = await page({open: () => answer});
    one.choose('b');
    await settle();
    assert.equal(one.selected(), 'a', answer.answer);
    one.view.query = {...one.view.query, filters: {status: 'old'}};
    one.table.saveCurrentFilterTemplateData();
    await settle();
    assert.deepEqual(one.stored.b, one.before.b);
    assert.deepEqual(one.stored.a.query.filters, {status: 'old'});
  }
});

test('Save pressed while the view is still opening writes nothing over it', async () => {
  let answer;
  const one = await page({open: () => new Promise((done) => { answer = done; })});
  one.choose('b');
  one.table.saveCurrentFilterTemplateData();
  await settle();
  assert.deepEqual(one.stored, one.before);
  answer({answer: 'refused', reason: 'x'});
  await settle();
  assert.equal(one.selected(), 'a');
  assert.equal(one.table.hasUnsavedFilterDataChanges(), true, 'the press is still to be made');
  assert.deepEqual(one.stored, one.before);
});

test('Save still writes the conditions on screen into the view on screen', async () => {
  const one = await page();
  one.view.query = {...one.view.query, filters: {status: 'done'}};
  one.table.saveCurrentFilterTemplateData();
  await settle();
  assert.deepEqual(one.stored.a.query.filters, {status: 'done'});
  assert.deepEqual(one.stored.b, one.before.b);
});
