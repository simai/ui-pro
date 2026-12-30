import assert from 'node:assert/strict';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, tick} from './fixtures/view-harness.mjs';

// The list under the view becomes another one by setHostPort alone, with a change of the
// columns not saved yet: it is never sent to the host of the other list, whose columns have
// the same keys. The real table under the real sf-view, a host of its own for each list.
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await tick(); };
const KEYS = ['a', 'b', 'c'];

function hostOf(columns = {}, {bare = false} = {}) {
  const one = {revision: '1', columns: copy(columns), sent: [], held: [], reads: [], hold: false, holdReads: false};
  const settings = () => ({layers: {personal: {revision: one.revision, columns: copy(one.columns)}}, target: {kind: 'personal', key: null, revision: one.revision}});
  one.port = {version: '1.19.0', capabilities: ['personal-column-settings'], raise: async (intent, payload) => {
    if (intent === 'query.change') {
      const answer = {answer: 'applied', sequence: payload.sequence, data: {records: [], total: 0, echo: {sort: [], per_page: 20}, columns: KEYS.map((key) => ({key, pinned: false})), column_settings: settings()}};
      if (one.holdReads) await new Promise((done) => one.reads.push(done));
      return answer;
    }
    if (intent !== 'settings.save_personal') return {answer: 'applied'};
    one.sent.push(copy(payload.columnSettings));
    let answer = {answer: 'conflict', current_revision: one.revision, data: {column_settings: settings()}};
    if (payload.base_revision === one.revision && !one.refuse) {
      Object.assign(one, {revision: String(Number(one.revision) + 1), columns: copy(payload.columnSettings)});
      answer = {answer: 'applied', ...(bare ? {} : {data: {column_settings: settings()}})};
    } else if (one.refuse) answer = {answer: 'unavailable'};
    if (one.hold) await new Promise((done) => one.held.push(done));
    return answer;
  }};
  one.release = async () => { one.hold = one.holdReads = false; for (const done of [...one.held.splice(0), ...one.reads.splice(0)]) done(); await settle(); };
  return one;
}

async function open(first) {
  globalThis.SF = {...globalThis.SF, Preferences: {read: () => null, write() {}, subscribe: () => () => {}}};
  const marks = new Set();
  const watchers = new Set();
  const mark = (name, on) => {
    if (marks.has(name) === on) return;
    marks[on ? 'add' : 'delete'](name);
    for (const watcher of watchers) queueMicrotask(() => watchers.has(watcher) && watcher.told([], watcher));
  };
  const documentElement = {classList: {add: (name) => mark(name, true), remove: (name) => mark(name, false)}, hasAttribute: (name) => marks.has(name),
    setAttribute: (name) => mark(name, true), removeAttribute: (name) => mark(name, false)};
  const Observer = class { constructor(told) { this.told = told; } observe() { watchers.add(this); } disconnect() { watchers.delete(this); } };
  const Table = tableClass({document: {documentElement}, MutationObserver: Observer, getComputedStyle: () => ({direction: 'ltr', getPropertyValue: () => ''})});
  const table = new Table();
  const view = new DataView();
  connect(view);
  Object.assign(table, {setDataState() {}, setRows() {}, setSort() {}, setTemplates() {}, syncSelectionPort() {}, matches: () => false, closest: () => view, clearSelection() {}, closeContextMenu() {}, closeCellPopover() {},
    showColumnResizeGuide() {}, hideColumnResizeGuide() {}, widthBesideResized: () => null, passSpareRoom() {}, suppressNextHeaderClick() {}});
  const drawn = (key) => table.getColumnSetting(key).width ?? '100px';
  table.freezeColumnsWidthForResize = () => Object.fromEntries(KEYS.map((key) => [key, drawn(key)]));
  Object.defineProperty(view, 'table', {configurable: true, value: table});
  table.onEmit = (verb, detail) => view._onEvent({type: `sf-view-table-${verb}`, detail, target: table, currentTarget: null});
  view.setHostPort(first.port);
  await settle();
  // The heading's drag begins and drops through what the table gives sf-sortable.
  const row = {cells: KEYS.map((key) => ({dataset: {key}}))};
  table.refs = {...table.refs, table: {value: {tHead: {rows: [row]}, rows: [], querySelector: () => null, style: {setProperty() {}}}}};
  let header;
  globalThis.SF.Sortable = {attach: (_row, options) => { header = options; return () => {}; }};
  table.bindColumnDragEvent();
  let redrawn = 0;
  table.applyColumnWidths = () => { redrawn += 1; };
  table.getColumnResizeHandle = () => null;
  const edge = (key) => table.columnResizeSession({closest: () => ({dataset: {key}, style: {}, getBoundingClientRect: () => ({width: parseFloat(drawn(key))})})});
  return {view, table, watchers, marks,
    turn: async (to) => { view.setHostPort(to.port); await settle(); },
    edit: async (key, patch) => { table.patchColumnSettings(key, patch); await settle(); },
    pull: (key, width) => { const drag = edge(key); drag.start(); drag.apply(width); return async () => { drag.end(); drag.commit(width); await settle(); }; },
    redrawn: () => redrawn,
    pick: (key) => { assert.equal(header.canStart({}, {dataset: {key}}), true); documentElement.setAttribute('data-sf-sortable-active'); return async () => { documentElement.removeAttribute('data-sf-sortable-active'); header.onIntent({item: key, index: 0, group: 'loose'}); await settle(); }; },
    own: () => Object.fromEntries(KEYS.map((key) => [key, copy(table.getColumnSetting(key))])),
  };
}
const A = {a: {width: '300px'}, c: {visible: false}};
const B = {b: {width: '140px'}};
const kept = (b, one, what = '') => assert.deepEqual([b.sent, b.columns, one.own()], [[], B, {a: {}, b: {width: '140px'}, c: {}}], what);

for (const bare of [false, true]) test(`a change waiting behind a save on its way${bare ? ', saves answered «applied» alone' : ''}: not sent to the other list`, async () => {
  const [a, b] = [hostOf(A, {bare}), hostOf(B)];
  const one = await open(a);
  a.hold = true;
  await one.edit('b', {width: '200px'});
  await one.edit('b', {width: '210px'});
  await one.turn(b);
  await a.release();
  kept(b, one);
  assert.equal(a.sent.length, 1);
});

test('a change waiting for the read of the revision: not sent to the other list', async () => {
  const [a, b] = [hostOf(A, {bare: true}), hostOf(B)];
  const one = await open(a);
  await one.edit('b', {width: '200px'});
  a.holdReads = true;
  await one.edit('b', {width: '210px'});
  await one.turn(b);
  await a.release();
  kept(b, one);
});

test('a change the host did not save: gone with its list, not sent with the next change there', async () => {
  const [a, b] = [hostOf(A), hostOf(B)];
  const one = await open(a);
  a.refuse = true;
  await one.edit('b', {width: '200px'});
  await one.turn(b);
  kept(b, one);
  await one.edit('c', {width: '90px'});
  assert.deepEqual(b.sent, [{...B, c: {width: '90px'}}]);
});

for (const [when, early] of [['once the other list is here', false], ['while the other list is on its way', true]]) for (const [what, take] of [
  ['the edge of a column', (one) => one.pull('a', 170)],
  ['a column by its heading', (one) => one.pick('b')],
]) test(`${what} dragged as the list changes, dropped ${when}: not sent to the other list, and not shown there`, async () => {
  const [a, b] = [hostOf(A), hostOf(B)];
  const one = await open(a);
  const put = take(one);
  b.holdReads = early;
  await one.turn(b);
  await put();
  await b.release();
  kept(b, one);
  assert.equal(one.watchers.size, 0);
  assert.equal(one.redrawn(), what.startsWith('the edge') ? 1 : 0, 'the edge goes back from where it was let go');
  // The next change is of the new list, and is saved there.
  await one.edit('c', {width: '90px'});
  assert.deepEqual(b.sent, [{...B, c: {width: '90px'}}]);
  assert.deepEqual(a.sent, []);
});

test('dragged and dropped in one list, before and after a change of the list: saved there', async () => {
  const [a, b] = [hostOf(), hostOf()];
  const one = await open(a);
  for (const host of [a, b]) {
    if (host === b) await one.turn(b);
    await one.pull('a', 170)();
    assert.equal(host.sent.at(-1).a.width, '170px');
    await one.pick('b')();
    assert.ok(host.sent.at(-1).b.order < host.sent.at(-1).a.order);
  }
  assert.deepEqual([a.sent.length, b.sent.length], [2, 2]);
});
