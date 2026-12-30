import assert from 'node:assert/strict';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, tick} from './fixtures/view-harness.mjs';

// Larena, 2026-12-29: one list in two windows. Window 1 widens a column, window
// 2 moves another's edge and meets a conflict, moves it again: that is saved,
// and window 1's width is gone. The real table under the real sf-view, two
// windows over one host, whose conflict names the layer it holds
// (data.column_settings). By the mouse in two real windows:
// tests/browser/view-columns-conflict.browser.mjs. Ported from the View set
// (ui-view ad0edab9, 16cd3338 and 9fa728f2).
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await tick(); };
const KEYS = ['a', 'b', 'c'];
const HIDE = {visible: false};

/** The page's root element: what the two drags mark, and who watches it. */
function rootElement() {
  const marks = new Set();
  const watchers = new Set();
  const mark = (name, on) => {
    if (marks.has(name) === on) return;
    marks[on ? 'add' : 'delete'](name);
    for (const watcher of watchers) queueMicrotask(() => watchers.has(watcher) && watcher.told([], watcher));
  };
  return {
    watchers,
    element: {classList: {add: (name) => mark(name, true), remove: (name) => mark(name, false)}, hasAttribute: (name) => marks.has(name),
      setAttribute: (name) => mark(name, true), removeAttribute: (name) => mark(name, false)},
    Observer: class { constructor(told) { this.told = told; } observe() { watchers.add(this); } disconnect() { watchers.delete(this); } },
  };
}

const server = (columns = {}) => ({revision: 1, columns: copy(columns)});
const settings = (layer, target = {kind: 'personal', key: null}) => ({layers: {personal: copy(layer)}, target: {...target, revision: layer.revision}});

/** One window. `conflict` is what a conflict carries beside its revision; `bare` a save answered «applied» alone. */
async function open(layer, {conflict = () => ({data: {column_settings: settings(layer)}}), bare = false} = {}) {
  globalThis.SF = {...globalThis.SF, Preferences: {read: () => null, write() {}, subscribe: () => () => {}}};
  const page = rootElement();
  const Table = tableClass({document: {documentElement: page.element}, MutationObserver: page.Observer, getComputedStyle: () => ({direction: 'ltr', getPropertyValue: () => ''})});
  const table = new Table();
  const host = new DataView();
  connect(host);
  Object.assign(table, {setDataState() {}, setRows() {}, setSort() {}, setTemplates() {}, syncSelectionPort() {}, matches: () => false, closest: () => host,
    showColumnResizeGuide() {}, hideColumnResizeGuide() {}, widthBesideResized: () => null, passSpareRoom() {}, suppressNextHeaderClick() {}});
  // Drawn: the width a column was given, 100 px without one. A drag freezes all.
  const drawnWidth = (key) => table.getColumnSetting(key).width ?? '100px';
  table.freezeColumnsWidthForResize = () => Object.fromEntries(KEYS.map((key) => [key, drawnWidth(key)]));
  table.setAttribute('preferences-key', 'list');
  Object.defineProperty(host, 'table', {configurable: true, value: table});
  table.onEmit = (verb, detail) => host._onEvent({type: `sf-view-table-${verb}`, detail, target: table, currentTarget: null});
  const [sent, said, held] = [[], [], []];
  let holding = false;
  host.setHostPort({version: '1.19.0', capabilities: ['personal-column-settings'], raise: async (intent, payload) => {
    let answer = {answer: 'applied'};
    if (intent === 'query.change') {
      answer = {answer: 'applied', sequence: payload.sequence, data: {records: [], total: 0, echo: {sort: [], per_page: 20}, columns: KEYS.map((key) => ({key, pinned: false})), column_settings: settings(layer)}};
    } else if (intent === 'settings.save_personal') {
      sent.push({revision: payload.base_revision, columns: copy(payload.columnSettings)});
      if (payload.base_revision !== layer.revision) answer = {answer: 'conflict', current_revision: layer.revision, ...conflict(layer)};
      else {
        Object.assign(layer, {revision: layer.revision + 1, columns: copy(payload.columnSettings)});
        answer = {answer: 'applied', ...(bare ? {} : {data: {column_settings: settings(layer)}})};
      }
      if (holding) await new Promise((done) => held.push(done));
    }
    return answer;
  }});
  const {notify} = host;
  host.notify = function (text, ...more) { if (text) said.push(text); return notify.call(this, text, ...more); };
  await settle();
  const edge = (key) => {
    const th = {dataset: {key}, style: {}, getBoundingClientRect: () => ({width: parseFloat(drawnWidth(key))})};
    return table.columnResizeSession({closest: () => th});
  };
  return {
    layer, host, table, sent, said, edge, watchers: page.watchers,
    own: () => Object.fromEntries(KEYS.map((key) => [key, copy(table.getColumnSetting(key))])),
    edit: async (key, patch) => { table.patchColumnSettings(key, patch); await settle(); },
    /** The engine's order: end(), then commit(), in one task. */
    drag: async (key, width) => { const drag = edge(key); drag.start(); drag.apply(width); drag.end(); drag.commit(width); await settle(); },
    /** The heading dragged by the pointer: the mark, and the order at the drop. */
    pick: () => page.element.setAttribute('data-sf-sortable-active'),
    drop: async (keys) => { page.element.removeAttribute('data-sf-sortable-active'); if (keys) table.applyColumnOrder(keys, {}); await settle(); },
    order: () => table.getColumnItems().map((column) => column.key).filter((key) => KEYS.includes(key)).join(''),
    hold: () => { holding = true; }, release: async () => { holding = false; for (const done of held.splice(0)) done(); await settle(); },
  };
}
const pair = async (columns, options) => { const layer = server(columns); return [await open(layer, options), await open(layer, options)]; };
const widths = (columns) => Object.fromEntries(KEYS.map((key) => [key, columns[key]?.width]));

test('two windows: the width of the other window is on screen after the conflict, and stays with the next change', async () => {
  const [one, two] = await pair();
  await one.drag('a', 300);
  await two.drag('b', 180);
  assert.deepEqual(widths(two.own()), {a: '300px', b: '180px', c: '100px'});
  assert.deepEqual([two.sent.length, two.said.length, one.layer.revision], [1, 1, 2], 'said as before, and not sent by itself');
  await two.drag('b', 190);
  assert.deepEqual([widths(one.layer.columns), two.said.length], [{a: '300px', b: '190px', c: '100px'}, 1]);
});

test('widths frozen beside the dragged column are nobody\'s change', async () => {
  const [one, two] = await pair({a: {width: '150px'}});
  await one.edit('a', {width: null});
  await two.drag('b', 180);
  assert.deepEqual(two.own(), {a: {width: null}, b: {width: '180px'}, c: {}});
});

test('a width the person set and that is not saved yet stays theirs when another column\'s drag freezes it', async () => {
  const [one, two] = await pair();
  await one.edit('c', HIDE);
  await two.drag('a', 210);
  await one.edit('a', {width: '90px'});
  await two.drag('b', 180);
  // The conflict before named revision 2: this one meets another.
  assert.deepEqual([two.said.length, widths(two.own())], [2, {a: '210px', b: '180px', c: undefined}]);
  assert.deepEqual(two.own().c, HIDE);
});

test('the answer comes while an edge is dragged: nothing moves under it, and the drop goes over the other window\'s columns', async () => {
  const [one, two] = await pair();
  await one.drag('a', 300);
  two.hold();
  await two.edit('c', HIDE);
  const drag = two.edge('b');
  drag.start();
  drag.apply(170);
  await two.release();
  assert.deepEqual(two.own(), {a: {}, b: {}, c: HIDE}, 'not redrawn under the pointer');
  drag.apply(180);
  drag.end();
  drag.commit(180);
  await settle();
  assert.deepEqual(one.layer.columns, {a: {width: '300px'}, b: {width: '180px'}, c: {width: '100px', visible: false}});
  assert.deepEqual([two.own(), two.said.length, two.watchers.size], [one.layer.columns, 1, 0]);
});

test('the answer comes while an edge is dragged, and the drag is given up: the columns come then', async () => {
  const [one, two] = await pair();
  await one.edit('a', {width: '300px'});
  two.hold();
  await two.edit('c', HIDE);
  const drag = two.edge('b');
  drag.start();
  await two.release();
  drag.end();
  await settle();
  assert.deepEqual([two.own(), two.sent.length, two.watchers.size], [{a: {width: '300px'}, b: {}, c: HIDE}, 1, 0]);
});

test('the answer comes while a heading is dragged: the drop goes over the other window\'s columns', async () => {
  const [one, two] = await pair();
  await one.edit('a', {width: '300px'});
  two.hold();
  await two.edit('c', {pinned: true});
  two.pick();
  await two.release();
  assert.deepEqual(two.own().a, {});
  await two.drop(['b', 'a', 'c']);
  assert.deepEqual([one.layer.columns.a.width, one.layer.columns.c.pinned, one.layer.columns.b.order < one.layer.columns.a.order], ['300px', true, true]);
  assert.equal(two.watchers.size, 0);
});

test('a change waiting for the save on its way, an edge dragged as the conflict comes: all of it is saved', async () => {
  const [one, two] = await pair();
  await one.edit('a', {width: '300px'});
  two.hold();
  await two.edit('c', HIDE);
  await two.edit('a', {pinned: true});
  const drag = two.edge('b');
  drag.start();
  drag.apply(170);
  await two.release();
  assert.deepEqual(one.layer.columns, {a: {width: '300px', pinned: true}, c: HIDE});
  drag.end();
  drag.commit(170);
  await settle();
  assert.deepEqual(one.layer.columns, {a: {width: '300px', pinned: true}, b: {width: '170px'}, c: HIDE}, 'the width frozen beside is not sent over a column nobody sized');
  assert.equal(two.said.length, 1);
});

test('a list read while an edge is dragged: the drop does not take its widths away', async () => {
  const [one, two] = await pair();
  await one.drag('a', 300);
  const drag = two.edge('b');
  drag.start();
  drag.apply(170);
  await two.host.refresh('retry');
  await settle();
  assert.deepEqual(two.own().a, {});
  drag.end();
  drag.commit(170);
  await settle();
  assert.deepEqual([widths(one.layer.columns), two.said], [{a: '300px', b: '170px', c: '100px'}, []]);
});

test('the list replaced by one that keeps no columns while an edge is dragged: nothing of the old list comes with the drop', async () => {
  const [one, two] = await pair();
  await one.edit('a', {width: '300px'});
  two.hold();
  await two.edit('c', HIDE);
  const drag = two.edge('b');
  drag.start();
  drag.apply(170);
  await two.release();
  assert.ok(two.table._columnsLate, 'the old list\'s columns wait for the drop');
  two.host._askPortAgain();
  two.host.setHostPort({version: '1.19.0', capabilities: [], raise: async (intent, payload) => ({answer: 'applied', sequence: payload.sequence,
    data: {records: [], total: 0, echo: {sort: [], per_page: 20}, columns: KEYS.map((key) => ({key, pinned: false}))}})});
  await settle();
  drag.end();
  drag.commit(170);
  await settle();
  // The widths frozen as the drag began are the picture the person saw.
  assert.deepEqual([widths(two.own()), two.own().c.visible, two.watchers.size], [{a: '100px', b: '170px', c: '100px'}, undefined, 0]);
  assert.deepEqual([two.table._columnsBase, two.table._columnsFrozen?.a, two.table._columnsReset], [null, '100px', false]);
});

for (const bare of [false, true]) {
  test(`a second change made while the first is on its way: both are saved over the other window's${bare ? ', saves answered «applied» alone' : ''}`, async () => {
    const [one, two] = await pair({}, {bare});
    await one.edit('a', {width: '300px'});
    two.hold();
    await two.edit('b', {width: '180px'});
    await two.edit('c', HIDE);
    assert.equal(two.sent.length, 1);
    await two.release();
    const all = {a: {width: '300px'}, b: {width: '180px'}, c: HIDE};
    assert.deepEqual([one.layer.columns, two.own(), two.sent.length, two.said.length], [all, all, 2, 1]);
  });

  test(`what was saved is not this window's change any more${bare ? ', saves answered «applied» alone' : ''}`, async () => {
    const layer = server();
    const two = await open(layer, {bare});
    await two.edit('a', {visible: false, width: '180px'});
    const one = await open(layer);
    await one.edit('a', {visible: true, width: '300px'});
    if (bare) two.host._columnScope.unsaid = true;
    await two.edit('b', {width: '90px'});
    assert.deepEqual(two.own(), {a: {visible: true, width: '300px'}, b: {width: '90px'}, c: {}});
  });
}

test('one column changed in both windows: the last action of this person holds, by the property', async () => {
  const [one, two] = await pair();
  await one.edit('a', {width: '300px', pinned: true});
  await two.edit('a', {width: '180px'});
  assert.deepEqual(two.own().a, {width: '180px', pinned: true});
  await two.edit('b', HIDE);
  assert.deepEqual(one.layer.columns, {a: {width: '180px', pinned: true}, b: HIDE});
});

test('a width put back to its own here holds over a width given there', async () => {
  const [one, two] = await pair({a: {width: '150px'}});
  await one.edit('a', {width: '300px'});
  two.table.resetColumnWidth('a');
  await settle();
  assert.deepEqual(two.own().a, {width: null});
});

test('a column hidden in the other window stays hidden, with this window\'s width', async () => {
  const [one, two] = await pair();
  await one.edit('a', HIDE);
  await two.drag('a', 180);
  assert.deepEqual(two.own(), {a: {visible: false, width: '180px'}, b: {}, c: {}});
});

test('a column whose settings went in the other window goes here too', async () => {
  const [one, two] = await pair({a: {width: '150px', pinned: true}, b: HIDE});
  one.table.resetColumnSettings();
  await settle();
  await two.edit('c', {width: '90px'});
  assert.deepEqual(two.own(), {a: {}, b: {}, c: {width: '90px'}});
  await two.edit('c', {width: '95px'});
  assert.deepEqual(one.layer.columns, {c: {width: '95px'}});
});

test('the order changed in both windows: this person\'s as one, whatever the other\'s numbers', async () => {
  const [one, two] = await pair();
  one.table.applyColumnOrder(['b', 'c', 'a'], {});
  await settle();
  two.table.applyColumnOrder(['a', 'c', 'b'], {});
  await settle();
  assert.deepEqual([one.order(), two.order()], ['bca', 'acb']);
  await two.edit('a', {width: '90px'});
  await one.host.refresh('retry');
  await settle();
  assert.deepEqual([one.order(), two.order()], ['acb', 'acb']);
});

// Column by column it would be an order nobody chose: of «bac» over «abc» two numbers are
// changed, and beside the third of «cab» they read «bca».
test('the order of this window is taken as one, not by the columns whose numbers changed', async () => {
  const [one, two] = await pair({a: {order: 0}, b: {order: 1}, c: {order: 2}});
  one.table.applyColumnOrder(['c', 'a', 'b'], {});
  await settle();
  two.table.applyColumnOrder(['b', 'a', 'c'], {});
  await settle();
  assert.deepEqual([one.order(), two.order()], ['cab', 'bac']);
  await two.edit('a', {width: '90px'});
  assert.deepEqual([...KEYS].sort((x, y) => one.layer.columns[x].order - one.layer.columns[y].order).join(''), 'bac');
});

test('the order changed in the other window alone is the other window\'s', async () => {
  const [one, two] = await pair();
  one.table.applyColumnOrder(['b', 'c', 'a'], {});
  await settle();
  await two.edit('a', {width: '90px'});
  assert.equal(two.order(), 'bca');
});

test('conflict after conflict: one save for one change, none by itself, nothing lost', async () => {
  const [one, two] = await pair();
  for (let turn = 1; turn <= 4; turn += 1) {
    await one.edit('a', {width: `${300 + turn}px`});
    // Both windows hold the revision of the layer before: window 1 reads its own.
    await two.edit('b', {width: `${100 + turn}px`});
    if (turn > 1) assert.equal(two.sent.at(-1).revision, turn, 'against the revision the conflict before named');
    assert.deepEqual([two.sent.length, two.said.length, one.layer.revision], [turn, turn, turn + 1]);
    assert.deepEqual(two.own(), {a: {width: `${300 + turn}px`}, b: {width: `${100 + turn}px`}, c: {}});
  }
  two.hold();
  await one.edit('a', {width: '400px'});
  await two.edit('b', {width: '200px'});
  await two.edit('c', HIDE);
  await one.edit('a', {width: '401px'});
  await two.release();
  assert.deepEqual([two.sent.length, one.layer.columns], [6, {a: {width: '401px'}}], 'the change that waited met another one, and stops there');
  assert.deepEqual(two.own(), {a: {width: '401px'}, b: {width: '200px'}, c: HIDE});
});

test('«Сбросить» that meets a conflict naming the columns empties the layer all the same', async () => {
  const [one, two] = await pair({a: HIDE});
  await one.edit('b', {width: '300px'});
  two.table.resetColumnSettings();
  await settle();
  assert.deepEqual([one.layer.columns, two.own(), two.said], [{}, {a: {}, b: {}, c: {}}, []]);
  await one.host.refresh('retry');
  await one.edit('a', HIDE);
  await two.edit('c', HIDE);
  assert.deepEqual(two.own(), {a: HIDE, b: {}, c: HIDE}, 'and is over with the answer');
});

test('an empty layer named as a list (PHP), or no personal layer, is no columns of the other window', async () => {
  for (const layers of [{personal: {revision: 2, columns: []}}, {}, []]) {
    const [one, two] = await pair({a: HIDE}, {conflict: (layer) => ({data: {column_settings: {layers, target: {kind: 'personal', key: null, revision: layer.revision}}}})});
    await one.edit('a', {visible: true});
    await two.edit('b', HIDE);
    assert.deepEqual(two.own(), {a: {}, b: HIDE, c: {}});
  }
});

// A host that answers a save with «applied» alone names no columns there: the
// list is read before the next save, and tells of the other window's (sf-view
// _readColumnsHeld). One read for that save, as before, and no more.
for (const waits of [false, true]) {
  test(`saves answered «applied» alone: the other window's columns read before the next save are drawn and stay${waits ? ', a change waiting' : ''}`, async () => {
    const layer = server();
    const two = await open(layer, {bare: true});
    await two.edit('c', HIDE);
    const one = await open(layer, {bare: true});
    await one.drag('a', 300);
    let reads = 0;
    const {raise} = two.host.hostPort;
    let go = null;
    two.host.hostPort.raise = async (intent, payload, ...rest) => {
      if (intent === 'query.change') { reads += 1; if (waits && !go) await new Promise((done) => { go = done; }); }
      return raise(intent, payload, ...rest);
    };
    await two.drag('b', 180);
    if (waits) { await two.edit('b', {pinned: true}); go(); await settle(); }
    const b = {width: '180px', ...(waits ? {pinned: true} : {})};
    assert.deepEqual([two.own(), two.said.length, reads], [{a: {width: '300px'}, b, c: {visible: false, width: '100px'}}, 1, 1]);
    assert.equal(two.sent.length, waits ? 2 : 1, 'the change that met it is not sent by itself');
    if (!waits) await two.drag('b', 190);
    assert.deepEqual(widths(layer.columns), {a: '300px', b: waits ? '180px' : '190px', c: '100px'});
    assert.deepEqual([two.said.length, reads], [1, 1]);
  });
}

const before = {
  'without column_settings': () => ({}),
  'with the columns beside the revision': (layer) => ({columns: copy(layer.columns)}),
  'with column_settings of another shape': (layer) => ({data: {column_settings: {revision: layer.revision}}}),
  'with a layer that does not say its columns': (layer) => ({data: {column_settings: {layers: {personal: {revision: layer.revision}}, target: {kind: 'personal', key: null, revision: layer.revision}}}}),
  'of another view': (layer) => ({data: {column_settings: settings(layer, {kind: 'saved_view', key: 'B'})}}),
};
for (const [name, conflict] of Object.entries(before)) {
  test(`a conflict ${name}: the table is left as it was`, async () => {
    const [one, two] = await pair({}, {conflict});
    await one.edit('a', {width: '300px'});
    await two.edit('b', {width: '180px'});
    assert.deepEqual([two.own(), two.said.length, two.sent.length], [{a: {}, b: {width: '180px'}, c: {}}, 1, 1]);
  });
}

test('random walk of two windows: every saved change is there until another is saved over it', async () => {
  let seed = 11;
  const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (const bare of [false, true]) {
    for (let walk = 0; walk < 40; walk += 1) {
      const pages = await pair({a: {width: '101px'}}, {bare});
      if (bare) for (const page of pages) page.host._columnScope.unsaid = true;
      const {layer} = pages[0];
      const truth = {a: {width: '101px'}};
      // What each window changed of the layer it was last told, not saved yet.
      const mine = pages.map(() => ({}));
      const told = pages.map(() => copy(truth));
      for (let step = 0; step < 20; step += 1) {
        const at = next(2);
        const key = KEYS[next(3)];
        const patch = [{visible: false}, {visible: true}, {width: `${110 + step}px`}, {pinned: true}, {pinned: false}][next(5)];
        const was = layer.revision;
        const [shown, sent] = [JSON.stringify(pages[at].own()[key]), pages[at].sent.length];
        await pages[at].edit(key, patch);
        if (JSON.stringify(pages[at].own()[key]) === shown && pages[at].sent.length === sent) continue;
        mine[at][key] = {...mine[at][key], ...patch};
        const own = (base) => {
          for (const [name, column] of Object.entries(mine[at])) for (const [what, value] of Object.entries(column)) if (base[name]?.[what] === value) delete column[what];
        };
        own(told[at]);
        if (layer.revision === was) {
          own(truth);
          told[at] = copy(truth);
          continue;
        }
        for (const [name, own] of Object.entries(mine[at])) truth[name] = {...truth[name], ...own};
        mine[at] = {};
        told[at] = copy(truth);
        for (const name of KEYS) assert.deepEqual(copy(layer.columns[name]) ?? {}, truth[name] ?? {}, `walk ${walk}, step ${step}, ${name}`);
      }
    }
  }
});
