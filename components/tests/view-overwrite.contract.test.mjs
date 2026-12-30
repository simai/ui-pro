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

async function page({open = () => ({answer: 'applied'}), save = () => null, more = {}} = {}) {
  const stored = {
    a: {key: 'a', label: 'A', revision: '1', query: {filters: {status: 'new'}}, layout: {columns: [{key: 'status'}]}, settings: {filter_fields: ['status']}},
    b: {key: 'b', label: 'B', revision: '4', query: {filters: {city: 'Kazan'}}, layout: {columns: [{key: 'city'}]}, settings: {filter_fields: ['city']}},
  };
  for (const [key, fields] of Object.entries(more)) stored[key] = {...stored[key], ...fields};
  const before = copy(stored);
  const sent = [];
  const told = [];
  const view = new DataView();
  view.notify = (text, how) => { if (text) told.push([text, how?.kind]); };
  connect(view);
  view.setHostPort({version: '1.18.0', capabilities: ['saved-views'], raise: async (intent, payload) => {
    if (intent !== 'query.change') sent.push([intent, copy(payload)]);
    if (intent === 'query.change') return {answer: 'applied', sequence: payload.sequence,
      data: {records: [], columns: [{key: 'title'}], total: 0, saved_views: copy(Object.values(stored)), echo: {filters: payload.query.filters}}};
    if (intent === 'view.open') {
      const answer = await open(payload.key);
      return answer.answer === 'applied' ? {...answer, data: {echo: {filters: stored[payload.key].query.filters}}} : answer;
    }
    const no = intent === 'view.save' && save(payload, stored);
    if (no) return no;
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
  return {view, table, stored, before, sent, told, apply, choose, selected: () => table.getSelectedFilterTemplate().key};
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

// The form «Сохранить» with a name typed. Under the name of a view there the form knows its
// key and the conditions alone, and the view lost its roles and the rest of its layout
// (sf-view 1.49.11; the View set's 1.56.3).
const HELD = {roles: {status: 'state'}, layout: {columns: [{key: 'status'}], density: 'compact', x_host: {a: 1}},
  query: {filters: {status: 'new'}, search: 'old words', group_by: 'city', x_host: [1]}};
async function saveAs(one, name) {
  const {FormData} = globalThis;
  one.table.state.filter.templates = one.table.getFilterTemplates();
  one.table.refs.templateForm.value = {};
  globalThis.FormData = class { *[Symbol.iterator]() { yield ['template_name', name]; } };
  try { one.table.saveFilterTemplate(); } finally { globalThis.FormData = FormData; }
  await settle();
  return one.sent.filter(([intent]) => intent.startsWith('view.save')).at(-1)?.[1];
}

test('saved under the name of a view there: its roles, the rest of its layout and of its query stay', async () => {
  const one = await page({more: {a: HELD}});
  one.view.query = {...one.view.query, filters: {status: 'done'}};
  delete one.view.query.search;
  const sent = await saveAs(one, 'A');
  assert.deepEqual([sent.key, 'revision' in sent, sent.roles], ['a', false, HELD.roles]);
  assert.deepEqual(sent.layout, {...HELD.layout, columns: copy(one.view.columns)}, 'the columns are those on screen');
  assert.deepEqual([sent.query.group_by, sent.query.x_host, sent.query.filters], ['city', [1], {status: 'done'}]);
  assert.equal('search' in sent.query, false, 'a search the screen does not have is not kept');
  assert.deepEqual(one.stored.b, one.before.b);
});

test('a new name takes nothing from another view, and no revision', async () => {
  const one = await page({more: {a: HELD}});
  const sent = await saveAs(one, 'C');
  assert.equal(['a', 'b'].includes(sent.key), false);
  assert.deepEqual([sent.revision, sent.roles, sent.layout], [undefined, {}, {columns: copy(one.view.columns)}]);
  assert.deepEqual([sent.query.group_by, sent.query.x_host], [undefined, undefined]);
  assert.deepEqual([one.stored.a, one.stored.b], [one.before.a, one.before.b]);
});

test('a view that may not be written over stays as it is, and the person is told', async () => {
  for (const [answer, told] of [
    [{answer: 'refused', message: 'This view is the system\'s.'}, ['This view is the system\'s.', 'error']],
    [{answer: 'conflict', current_revision: '2'}, ['The data changed. Read the view again and repeat the action.', 'warning']],
  ]) for (const level of ['shared', 'system']) {
    const one = await page({more: {a: {...HELD, level}}, save: () => answer});
    const sent = await saveAs(one, 'A');
    assert.deepEqual([sent.key, 'revision' in sent], ['a', false]);
    assert.deepEqual(one.stored, one.before);
    assert.deepEqual(one.told, [told]);
  }
});

// The form sends no revision (sf-view 1.49.12, as the View set): by the one held, 1.49.11 was
// refused at every press until the list was read again. Its answer to a view changed elsewhere
// comes with the ordinary Save's, in a later round.
test('a view changed elsewhere since it was read: the form is not left with a revision nobody renews', async () => {
  const one = await page({more: {a: HELD}, save: (payload, stored) => ([undefined, stored.a.revision].includes(payload.revision) ? null : {answer: 'conflict'})});
  one.stored.a = {...one.stored.a, revision: '2'};
  const sent = await saveAs(one, 'A');
  assert.deepEqual(['revision' in sent, one.told], [false, []]);
  assert.deepEqual([one.stored.a.roles, one.stored.a.layout.density, one.stored.a.layout.x_host], [HELD.roles, 'compact', {a: 1}]);
});

// The request as sf-view 1.49.10 sent it, field after field.
test('Save itself sends what it sent before, to the byte', async () => {
  const one = await page({more: {a: HELD}});
  one.view.query = {...one.view.query, filters: {status: 'done'}};
  one.table.saveCurrentFilterTemplateData();
  await settle();
  assert.equal(JSON.stringify(one.sent.at(-1)),
    '["view.save",{"key":"a","label":"A","revision":"1","query":{"filters":{"status":"done"},"search":"","sort":[],"page":1,"per_page":25},"roles":{"status":"state"},"layout":{"columns":[{"key":"status"}],"density":"compact","x_host":{"a":1}},"settings":{"filter_fields":[]}}]');
});
