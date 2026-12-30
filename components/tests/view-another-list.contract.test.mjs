import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';
import {DataView, connect, tick} from './fixtures/view-harness.mjs';

// The list under the view becomes another one (sf-view 1.49.1, sf-view-table 1.45.17,
// 1.49.4 and 1.45.19, 2026-12-28): the records of the new list have the same numbers, and what was marked or
// asked for the old ones went to them. Read anew, the same list keeps it all.
const CAPS = ['row-actions', 'bulk-under-filter', 'inline-edit', 'row-reorder', 'tree', 'tree-move'];
const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await tick(); };
const plain = (value) => JSON.parse(JSON.stringify(value));
const page = DataView.prototype.setHostPort.constructor('return globalThis')();
const held = {document: page.document, customElements: page.customElements};
const doc = {
  createElement(tag) {
    const node = tag === 'sf-modal' ? new Modal() : new Part();
    Object.assign(node, {localName: tag});
    made.push(node);
    return node;
  },
};
let made = [];
class Part {
  constructor() { Object.assign(this, {heard: {}, dataset: {}, style: {}, children: [], attributes: new Map()}); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); }
  addEventListener(name, listener) { this.heard[name] = listener; }
  append(...nodes) { this.children.push(...nodes); }
  remove() { this.gone = true; }
  querySelectorAll() { return this.children.flatMap((one) => [one, ...one.children]).filter((one) => one.localName === 'sf-radio'); }
}
class Modal extends Part {
  open() { this.shown = true; return new Promise((next) => { this.finish = next; }); }
  close() { this.shown = false; this.finish?.({outcome: 'cancelled'}); }
  confirm() { this.shown = false; this.finish?.({outcome: 'applied', value: {accepted: true}}); }
}

function port(name, {capabilities = CAPS, act = () => ({answer: 'applied'})} = {}) {
  const one = {asked: [], act, hold: null};
  one.port = {version: '1.18.0', capabilities, raise: async (intent, payload) => {
    if (intent === 'query.change') {
      if (one.hold) await one.hold;
      return {answer: 'applied', sequence: payload.sequence, data: {total: 9, columns: [{name: 'title'}],
        records: Array.from({length: 9}, (_, index) => ({id: String(index + 1), revision: name, title: `${name} ${index + 1}`, actions: ['delete']}))}};
    }
    one.asked.push([intent, plain(payload)]);
    return one.act(intent, payload);
  }};
  return one;
}
async function start({attributes = {}, act, capabilities} = {}) {
  const view = new DataView();
  view.dispatchEvent = () => true;
  for (const [name, value] of Object.entries(attributes)) view.setAttribute(name, value);
  connect(view);
  const {table, pagination} = view;
  pagination.setState = (state) => { Object.assign(pagination, state); };
  const one = {view, table, pagination, marked: [], left: 0, said: []};
  view.notify = (text) => { if (text) one.said.push(text); };
  table.getSelectedRecordIds = () => one.marked;
  table.clearSelection = () => { one.marked = []; };
  table._leaveList = ({left}) => { one.left += 1; one.shut = left; };
  one.a = port('A', {act, ...(capabilities ? {capabilities} : {})});
  view.setHostPort(one.a.port);
  await settle();
  one.left = 0;
  return one;
}
const WAYS = {
  'port-group': async (one, to) => {
    one.view.setAttribute('port-group', 'b');
    one.view.attributeChangedCallback('port-group', 'a', 'b');
    one.view.setHostPort(to.port);
  },
  setHostPort: async (one, to) => { one.view.setHostPort(to.port); },
};
const windows = async (run) => {
  made = [];
  Object.assign(page, {document: doc, customElements: {get: () => Part, whenDefined: () => Promise.resolve()}});
  try { await run(() => made.filter((node) => node.localName === 'sf-modal').at(-1)); } finally { Object.assign(page, held); }
};

for (const [how, turn] of Object.entries(WAYS)) {
  test(`${how}: what was marked is not marked in the new list, and the table lets go of the old one`, async () => {
    const one = await start();
    one.marked = ['5'];
    one.pagination.actionForAll = true;
    const b = port('B');
    await turn(one, b);
    await settle();
    assert.deepEqual([one.marked, one.pagination.actionForAll, one.left], [[], false, 2], 'at the turn and with the first answer');
    assert.deepEqual(b.asked, []);
  });

  test(`${how}: the confirm window closes and its digest is not sent`, () => windows(async (modal) => {
    const one = await start({act: () => ({answer: 'refused', reason: 'confirm_required', data: {confirm: {digest: 'of-5', summary: 'Delete 5?'}}})});
    const answer = one.view._raise('record.mutate', {action_id: 'delete', record_ids: ['5']});
    await settle();
    const asked = modal();
    assert.equal(asked.shown, true);
    const b = port('B');
    await turn(one, b);
    assert.equal(asked.shown, false);
    asked.children.at(-1).children.at(-1).heard.click();
    await settle();
    assert.equal((await answer).reason, 'not-confirmed');
    assert.deepEqual(b.asked, []);
  }));

  test(`${how}: the move window closes and moves nothing`, () => windows(async (modal) => {
    const one = await start({act: () => ({answer: 'applied', data: {move_targets: {root: true, parents: [{id: '9', label: 'P'}]}}})});
    const moved = one.view.openMoveDialog(one.view.records[4]);
    await settle();
    assert.equal(modal().shown, true);
    const b = port('B');
    await turn(one, b);
    assert.equal(modal().shown, false);
    assert.equal(await moved, null);
    assert.deepEqual(b.asked, []);
  }));

  test(`${how}: a window still on its way does not open over the new list`, () => windows(async (modal) => {
    const one = await start({act: () => ({answer: 'refused', reason: 'confirm_required', data: {confirm: {digest: 'of-5'}}})});
    let bring;
    one.view._ensureElements = () => new Promise((next) => { bring = next; });
    one.view._raise('record.mutate', {action_id: 'delete', record_ids: ['5']});
    await settle();
    const b = port('B');
    await turn(one, b);
    bring();
    await settle();
    bring();
    await settle();
    assert.equal(modal(), undefined);
    assert.deepEqual(b.asked, []);
  }));

  test(`${how}: until the new list answers, a press on a row left on screen asks nothing`, async () => {
    const one = await start();
    const b = port('B');
    let land;
    b.hold = new Promise((next) => { land = next; });
    await turn(one, b);
    await settle();
    for (const ask of [() => one.view.setCell({id: '5', key: 'title', value: 'typed for the old 5'}),
      () => one.view._raise('record.mutate', {action_id: 'delete', record_ids: ['5']}), () => one.view.reorderRows({ids: ['2'], before: '1'})]) {
      const answer = await ask();
      assert.deepEqual([answer.answer, answer.reason], ['unavailable', 'list-loading']);
    }
    assert.equal(one.said.length, 3, 'said in words');
    one.marked = ['5'];
    land();
    await settle();
    assert.deepEqual([b.asked, one.marked], [[], []]);
    await one.view.setCell({id: '5', key: 'title', value: 'typed for the new 5'});
    assert.deepEqual(b.asked, [['record.set', {record_id: '5', key: 'title', value: 'typed for the new 5', revision: 'B'}]]);
  });
}

for (const [how, turn] of Object.entries(WAYS)) {
  test(`${how}: what was opened on an old row while the new list was on its way closes when it comes`, () => windows(async (modal) => {
    const one = await start();
    const b = port('B');
    let land;
    b.hold = new Promise((next) => { land = next; });
    await turn(one, b);
    await settle();
    one.left = 0;
    let closed = 0;
    one.view._listWindows = new Set([() => { closed += 1; }]);
    land();
    await settle();
    assert.deepEqual([one.left, closed], [1, 1]);
    one.left = 0;
    await one.view.refresh('retry');
    assert.deepEqual([one.left, closed], [0, 1], 'the next read of the same list closes nothing');
  }));

  test(`${how}: a saved view of the list before is not deleted or written in the new one`, async () => {
    const one = await start();
    const b = port('B', {capabilities: [...CAPS, 'saved-views']});
    let land;
    b.hold = new Promise((next) => { land = next; });
    await turn(one, b);
    await settle();
    for (const [intent, payload] of [['view.delete', {key: 'old'}], ['view.save', {key: 'old', label: 'Old', base_revision: '1'}]]) {
      assert.equal((await one.view._raise(intent, payload)).reason, 'list-loading', intent);
    }
    assert.deepEqual(b.asked, []);
    land();
    await settle();
  });

  test(`${how}: a change of the columns waiting for the save before it stays with its list`, async () => {
    let first;
    const one = await start({capabilities: [...CAPS, 'personal-column-settings'], act: (intent) => (intent === 'settings.save_personal' ? new Promise((next) => { first ??= next; }) : {answer: 'applied'})});
    one.view.columnSettings = {layers: {personal: {revision: '3', columns: {}}}, target: {kind: 'personal', revision: '3'}};
    one.view._columnLayer = {};
    one.view.saveColumnSettings({title: {width: 100}});
    one.view.saveColumnSettings({title: {width: 200}});
    await settle();
    assert.equal(one.a.asked.length, 1);
    const b = port('B', {capabilities: [...CAPS, 'personal-column-settings']});
    await turn(one, b);
    await settle();
    first({answer: 'applied'});
    await settle();
    assert.deepEqual(b.asked, []);
  });
}

test('rows put in another order and refused late do not bring the old list back', async () => {
  let answer;
  const one = await start({act: () => new Promise((next) => { answer = next; })});
  const done = one.view.reorderRows({ids: ['2'], before: '1'});
  await WAYS.setHostPort(one, port('B'));
  await settle();
  answer({answer: 'refused', reason: 'no'});
  await done;
  assert.equal(one.view.records[0].title, 'B 1');
});

const INSIDE = {'port-owner': 'property-view', 'port-record': 'r1', 'port-group': 'sites'};
for (const [what, attributes] of [['a list inside a card', INSIDE], ['a list with its collection', {collection: 'orders'}]]) {
  test(`${what}: a new host object for it, or a read anew, keeps the marks and the window`, async () => {
    const one = await start({attributes});
    one.marked = ['5'];
    let closed = 0;
    one.view._listWindows = new Set([() => { closed += 1; }]);
    one.view.setHostPort({...one.a.port});
    await settle();
    await one.view.refresh('retry');
    assert.deepEqual([one.marked, closed, one.left], [['5'], 0, 0]);
  });
}

test('a list without a name read anew by the same host object keeps them too', async () => {
  const one = await start();
  one.marked = ['5'];
  one.view.setHostPort(one.a.port);
  await settle();
  assert.deepEqual([one.marked, one.left], [['5'], 0]);
});

test('the same host object after the list got its first name is the same list', async () => {
  const one = await start();
  one.marked = ['5'];
  one.view.setAttribute('collection', 'orders');
  one.view.setHostPort(one.a.port);
  await settle();
  assert.deepEqual([one.marked, one.left], [['5'], 0]);
});

test('a new host object for the same list keeps a change of the columns waiting, and saves it', async () => {
  let first;
  const one = await start({attributes: {collection: 'orders'}, capabilities: [...CAPS, 'personal-column-settings'], act: () => new Promise((next) => { first ??= next; })});
  one.view.columnSettings = {layers: {personal: {revision: '3', columns: {}}}, target: {kind: 'personal', revision: '3'}};
  one.view._columnLayer = {};
  one.view.saveColumnSettings({title: {width: 100}});
  one.view.saveColumnSettings({title: {width: 200}});
  await settle();
  one.view.setHostPort({...one.a.port});
  await settle();
  first({answer: 'applied'});
  await settle();
  assert.deepEqual(one.a.asked.map(([, payload]) => payload.columnSettings.title.width), [100, 200]);
});

test('a new list that does not come, or refuses, leaves the old rows shut', async () => {
  for (const answer of [{answer: 'unavailable'}, {answer: 'refused', reason: 'bad-query'}]) {
    const one = await start();
    const b = port('B');
    const {raise} = b.port;
    b.port.raise = (intent, payload) => (intent === 'query.change' ? Promise.resolve(answer) : raise(intent, payload));
    await WAYS.setHostPort(one, b);
    await settle();
    assert.equal((await one.view._raise('record.mutate', {action_id: 'delete', record_ids: ['5']})).reason, 'list-loading', answer.answer);
    assert.deepEqual(b.asked, []);
  }
});

test('a new list that refuses the filters carried over: the query corrected opens it', async () => {
  const one = await start();
  one.view.query.filters = {status: 'a'};
  const b = port('B');
  const {raise} = b.port;
  b.port.raise = (intent, payload) => (intent === 'query.change' && payload.query.filters.status ? Promise.resolve({answer: 'refused', reason: 'bad-filter'}) : raise(intent, payload));
  await WAYS.setHostPort(one, b);
  await settle();
  assert.deepEqual([one.view._queryRefused, one.view._dataState, one.shut()], [false, 'error', true], 'the toolbar stays, the list is not here');
  await one.view._onEvent({type: 'sf-view-table-filter-change', detail: {filters: {}}, target: {closest: () => one.view}, currentTarget: null});
  await settle();
  assert.deepEqual([one.view.records[0].title, one.shut()], ['B 1', false]);
  await one.view.setCell({id: '5', key: 'title', value: 'new'});
  assert.equal(b.asked.length, 1);
});

test('a table taken out of the view during the load and put back later is as open as the view', async () => {
  const one = await start();
  const table = new (tableClass())();
  Object.assign(table, {clearSelection() {}, closeContextMenu() {}});
  const b = port('B');
  let land;
  b.hold = new Promise((next) => { land = next; });
  one.table._leaveList = (told) => { table._leaveList(told); };
  await WAYS.setHostPort(one, b);
  assert.equal(table._listLeft(), true);
  one.table._leaveList = () => {};
  land();
  await settle();
  assert.equal(table._listLeft(), false);
});

test('two turns in a row, and off the page and back: the last list opens', async () => {
  const one = await start();
  const slow = port('B');
  let late;
  slow.hold = new Promise((next) => { late = next; });
  await WAYS.setHostPort(one, slow);
  await WAYS.setHostPort(one, port('C'));
  await settle();
  late();
  await settle();
  assert.deepEqual([one.view.records[0].title, one.shut()], ['C 1', false]);
  const d = port('D');
  d.hold = new Promise(() => {});
  await WAYS.setHostPort(one, d);
  one.view.isConnected = false;
  one.view.disconnectedCallback();
  d.hold = null;
  connect(one.view);
  await settle();
  assert.deepEqual([one.view.records[0].title, one.shut()], ['D 1', false]);
});

test('a view of the list left is not opened in the new one, another is', async () => {
  const one = await start();
  const b = port('B', {capabilities: [...CAPS, 'saved-views']});
  b.hold = new Promise(() => {});
  one.view.savedViews = [{key: 'old'}];
  await WAYS.setHostPort(one, b);
  assert.equal((await one.view.openView('old')).reason, 'list-loading');
  one.view.openView('new');
  await settle();
  assert.deepEqual(b.asked, [['view.open', {key: 'new'}]]);
});

test('another collection is another list, by the same host object too', async () => {
  const one = await start({attributes: {collection: 'orders'}});
  one.marked = ['5'];
  one.view.setAttribute('collection', 'products');
  one.view.setHostPort(one.a.port);
  await settle();
  assert.deepEqual([one.marked, one.left], [[], 2]);
});

// ── the table's part ──

test('the table: the row menu, the window and a row held are let go', () => {
  const table = new (tableClass())();
  let window = 0;
  let menu = 0;
  Object.assign(table, {clearSelection() { table.cleared = true; }, closeContextMenu: () => { window += 1; }, _rowMenu: {close: () => { menu += 1; }},
    _rowMenuContext: {row: {id: '5'}, items: [{id: 'delete'}]}, _pendingCells: new Set(['5\u0000done']), _reorderDrag: ['5'], tempSettings: {filter: {}}});
  table.state.contextMenu = {open: true, menu: 'filter-favorites'};
  let drawn = 0;
  table.requestComponentUpdate = () => { drawn += 1; };
  let left = true;
  table._leaveList({left: () => left});
  assert.equal(drawn, 1, 'drawn again, though it was loading already');
  assert.equal(table._listLeft(), true);
  assert.deepEqual([window, menu, table._rowMenuContext, table._pendingCells.size, table._reorderDrag, table.tempSettings, table.cleared],
    [1, 1, null, 0, null, null, true]);
  left = false;
  assert.equal(table._listLeft(), false, 'asked for, not kept');
});

test('the table: the rows of the list left are inert while the new one loads', () => {
  const source = readFileSync(new URL('../src/smart/view-table/js/templates/default.js', import.meta.url), 'utf8');
  assert.equal(source.match(/\?inert=\$\{(?:busy|dataState === 'loading') && context\.rowsLeft\}/gu)?.length, 3, 'the table, the list and the list of resources');
});

test('the table: a row menu still on its way does not open over the new list', async () => {
  const before = [globalThis.Element, globalThis.SF];
  globalThis.Element = class {};
  let bring;
  globalThis.SF = {Loader: {ensure: () => new Promise((next) => { bring = next; })}};
  try {
    const table = new (tableClass())();
    let opened = 0;
    Object.assign(table, {clearSelection() {}, getActionRowItems: () => [{id: 'delete', name: 'Delete'}], getContextMenuLabel: () => '',
      rowMenu: () => ({setAttribute() {}, toggleFor: () => { opened += 1; return true; }})});
    const open = () => table.openRowMenu({currentTarget: new globalThis.Element()}, {id: '5'});
    const left = open();
    table._leaveList();
    bring();
    assert.equal(await left, null);
    const stays = open();
    bring();
    await stays;
    assert.equal(opened, 1);
  } finally { [globalThis.Element, globalThis.SF] = before; }
});

test('the table: a late choice in the menu of a filter template is nobody\'s', async () => {
  let choose;
  const table = new (tableClass({menuOpen: () => new Promise((next) => { choose = next; })}))();
  const before = globalThis.document;
  let closed = 0;
  globalThis.document = {querySelector: () => ({close: () => { closed += 1; }})};
  try {
    const written = [];
    Object.assign(table, {clearSelection() {}, getFilterTemplateByKey: () => null, getContextMenuLabel: () => '', patchTempFilterTemplateSettings: (...one) => { written.push(one); }});
    const left = table.openTemplateActionsMenu(null, {key: 'b'});
    table._leaveList();
    choose({id: 'delete'});
    assert.equal(await left, null);
    assert.deepEqual([written.length, closed], [0, 1]);
    const stays = table.openTemplateActionsMenu(null, {key: 'b'});
    choose({id: 'delete'});
    await stays;
    assert.equal(written.length, 1);
    table._leaveList();
    assert.equal(closed, 1, 'a menu of somebody else is not closed');
  } finally { globalThis.document = before; }
});
