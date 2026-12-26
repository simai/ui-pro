import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {handlers, tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, tick} from './fixtures/view-harness.mjs';

// The desk's finding F1 (2026-12-26): a new view took filter_template_<how many
// there are + 1>, the table's own «default» counted. Of 2, 3 and 4 the 2 is
// deleted: the new view got 4 and was written over the one that holds it. The real table saves by its form, its events
// go to the real sf-view, the host writes under the key it is given.
// By real presses: tests/browser/view-new-key.browser.mjs.
// Ported from the View set's test of the same name (ui-view 969c36c8, 0617c02a).
const Table = tableClass();
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await tick(); };
const NEW_KEY = /^filter_template_\d+$/u;

// The form of the window «Сохранить» with one name typed.
const real = globalThis.FormData;
const save = (table, name) => {
  globalThis.FormData = class { constructor(form) { this.form = form; } * [Symbol.iterator]() { yield* Object.entries(this.form); } };
  try { table.refs.templateForm = {value: {template_name: name}}; table.saveFilterTemplate(); } finally { globalThis.FormData = real; }
};
const view = (key, label) => ({key, label, level: 'personal', revision: '1', query: {sort: [{key: 'title', direction: 'asc'}], per_page: 25}, layout: {columns: [{key: 'title'}]}, settings: {filter_fields: ['status']}});

function table(templates) {
  const one = new Table();
  one.closeContextMenu = () => {};
  one.setAttribute('filter-templates', 'true');
  one.setFilterFields([{key: 'status', label: 'Status'}]);
  if (templates) one.setTemplates(templates);
  const saved = [];
  one.onEmit = (verb, detail) => { if (verb === 'template-save') saved.push(...detail.templates.map(({key, label}) => ({key, label}))); };
  return {table: one, saved, save: (name) => save(one, name), keys: () => one.getFilterTemplates().map((item) => item.key)};
}

async function page(list) {
  const stored = new Map(list.map((one) => [one.key, one]));
  const sent = [];
  const waiting = [];
  let hold = false;
  const host = new DataView();
  connect(host);
  host.setHostPort({version: '1.18.0', capabilities: ['saved-views'], raise: async (intent, payload) => {
    if (intent === 'query.change') return {answer: 'applied', sequence: payload.sequence,
      data: {records: [], columns: [{key: 'title'}], total: 0, saved_views: copy([...stored.values()]), echo: {sort: payload.query.sort, per_page: payload.query.per_page}}};
    if (intent === 'view.save') {
      sent.push(copy(payload));
      if (hold) await new Promise((done) => waiting.push(done));
      stored.set(payload.key, {...stored.get(payload.key), ...copy(payload), revision: `${stored.get(payload.key)?.revision ?? 0}+`});
    }
    if (intent === 'view.delete') stored.delete(payload.key);
    return {answer: 'applied'};
  }});
  await settle();
  const one = table(Object.fromEntries(list.map((item) => [item.key, copy(item)])));
  Object.defineProperty(host, 'table', {configurable: true, value: Object.assign(one.table, {
    setDataState() {}, setColumns() {}, setRows() {}, setSort() {}, matches: () => false, closest: () => host,
  })});
  one.table.onEmit = (verb, detail) => host._onEvent({type: `sf-view-table-${verb}`, detail, target: one.table, currentTarget: null});
  return {...one, stored, sent, hold: (on) => { hold = on; if (!on) for (const done of waiting.splice(0)) done(); }};
}

test('F1: of views 2, 3 and 4 the 2 is deleted, and a new view is not written over the 4', async () => {
  const list = [view('filter_template_3', 'Three'), view('filter_template_4', 'Four')];
  const one = await page(list);
  one.save('Mine');
  await settle();
  assert.equal(one.stored.size, 3, 'one more view');
  for (const item of list) assert.deepEqual(one.stored.get(item.key), item, `${item.label} is as it was`);
  assert.equal(one.sent.length, 1);
  assert.equal(one.sent[0].label, 'Mine');
  assert.match(one.sent[0].key, NEW_KEY, 'the form of the key is the one hosts know');
});

test('two new views before the answer are two views, and none is written over', async () => {
  const list = [view('filter_template_2', 'Two'), view('filter_template_3', 'Three')];
  const one = await page(list);
  one.hold(true);
  one.save('First');
  one.save('Second');
  one.hold(false);
  await settle();
  assert.deepEqual([...one.stored.values()].map((item) => item.label), ['Two', 'Three', 'First', 'Second']);
  for (const item of list) assert.deepEqual(one.stored.get(item.key), item);
});

test('the same new name before the answer is the same view; the name of a view listed writes into it', () => {
  const one = table({a: {key: 'a', label: 'A'}, b: {key: 'b', label: 'B'}});
  one.save('New');
  one.save('New');
  one.save('B');
  assert.equal(one.saved[0].key, one.saved[1].key);
  assert.deepEqual(one.saved[2], {key: 'b', label: 'B'});
  // The host may give the view a key of its own: that one is written then.
  one.table.setTemplates({own: {key: 'own', label: 'New'}});
  one.save('New');
  assert.equal(one.saved[3].key, 'own');
});

test('a view listed and deleted does not lend its key to a new one of the same name', () => {
  const one = table({a: {key: 'a', label: 'A'}});
  one.save('New');
  const {key} = one.saved[0];
  one.table.setTemplates({[key]: {key, label: 'New'}});
  one.table.set((state) => ({filter: {...state.filter, templates: state.filter.templates.filter((item) => item.key !== key)}}));
  one.save('New');
  assert.notEqual(one.saved[1].key, key);
});

test('F2: a view listed under our key by another name is that view, not the name typed', () => {
  const one = table({a: {key: 'a', label: 'A'}});
  one.save('Mine ');
  const {key} = one.saved[0];
  // The host keeps the key and trims the name; the person renames the view.
  one.table.setTemplates({[key]: {key, label: 'Mine'}});
  one.table.setTemplates({[key]: {key, label: 'Theirs'}});
  one.save('Mine ');
  assert.notEqual(one.saved[1].key, key);
  // Not listed yet, a name is still one view, whatever else is listed.
  one.table.setTemplates({[key]: {key, label: 'Theirs'}, a: {key: 'a', label: 'A'}});
  one.save('Mine ');
  assert.equal(one.saved[2].key, one.saved[1].key);
});

test('a field chosen in the filter window is what «Сохранить шаблон фильтра» waits for, and saves nothing itself', async () => {
  // The way of the browser probe: no view is open, so no condition is drawn.
  const one = await page([view('filter_template_3', 'Three'), view('filter_template_4', 'Four')]);
  const active = () => Object.values(one.table.getCurrentFilterTags()).filter((tag) => tag?.active).length;
  assert.equal(active(), 0);
  one.table.patchTempFilterTagSettings('status', {active: true, label: 'Status', control: 'text'});
  handlers(one.table.renderFilterSettingsContextMenu({}), 'click', one.table.text('filterApplyText', 'filter-apply-text'))[0]({});
  await settle();
  assert.equal(active(), 1);
  assert.deepEqual(one.sent, []);
});

test('two tables, or two tabs, over one list give two keys', () => {
  const list = {a: {key: 'a', label: 'A'}};
  const [one, other] = [table(list), table(list)];
  one.save('Mine');
  other.save('Yours');
  assert.notEqual(one.saved[0].key, other.saved[0].key);
});

test('a clock that stands or goes back gives no key twice, and none a view holds', () => {
  const now = Date.now;
  try {
    Date.now = () => now() + 60_000;
    const first = table({a: {key: 'a', label: 'A'}});
    first.save('One');
    const at = Number(first.saved[0].key.split('_').at(-1));
    Date.now = () => 5;
    const one = table({x: {key: `filter_template_${at + 1}`, label: 'X'}});
    one.save('Two');
    one.save('Three');
    const keys = [first.saved[0].key, `filter_template_${at + 1}`, ...one.saved.map((item) => item.key)];
    assert.equal(new Set(keys).size, keys.length, keys.join());
  } finally { Date.now = now; }
});

test('views without a key: their stand-in keys are nobody else\'s, a new one\'s included', () => {
  // The second place gives filter_template_2, which the first one holds.
  const one = table([{key: 'filter_template_2', label: 'Two'}, {label: 'No key'}, {label: 'No key either'}]);
  assert.deepEqual(one.table.getFilterTemplates().map((item) => item.label).slice(1), ['Two', 'No key', 'No key either'], 'none is lost');
  assert.equal(new Set(one.keys()).size, 4, one.keys().join());
  one.save('New');
  assert.ok(!one.keys().includes(one.saved[0].key));
  // Listed after the new one, a view without a key takes a later place.
  const again = table([{key: one.saved[0].key, label: 'New'}, {key: 'filter_template_2', label: 'Two'}, {label: 'No key'}, {label: 'No key either'}]);
  assert.equal(new Set(again.keys()).size, 5, again.keys().join());
  // Without a clash the stand-in is the place, as before.
  assert.deepEqual(table([{label: 'A'}, {label: 'B'}]).keys().slice(-2), ['filter_template_1', 'filter_template_2']);
});

test('the versions: sf-view-table 1.45.11 and 1.45.12, journalled', () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
  const component = read('src/smart/view-table/component.json');
  const manifest = read('src/smart/view-table/smart.manifest.json');
  assert.equal(component.version, manifest.version);
  for (const migrations of [component['x-registry'].compatibility.migrations, manifest.compatibility.migrations]) {
    for (const [from, to] of [['1.45.10', '1.45.11'], ['1.45.11', '1.45.12']]) {
      assert.ok(migrations.some((one) => one.from === from && one.to === to));
    }
  }
});
