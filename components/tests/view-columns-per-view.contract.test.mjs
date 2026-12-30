import assert from 'node:assert/strict';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, json, tick} from './fixtures/view-harness.mjs';

// Larena, 2026-12-27: a column hidden in one saved view was hidden in the
// others, and the next change there wrote the first one's columns into them.
// The real table under the real sf-view; the host keeps its columns as Larena's
// does: a save replaces the open view's whole layout against its revision, and
// the view it goes to is the one open as the save is sent. Ported from the View
// set's test of the same name (ui-view 124048ab) without its list head and its
// words; the revisions as strings are this copy's own.
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await tick(); };
const store = new Map();
globalThis.SF = {...globalThis.SF, Preferences: {
  read: (key) => copy(store.get(key)) ?? null, write: (key, value) => { store.set(key, copy(value)); }, subscribe: () => () => {},
}};
const Table = tableClass();
const RECORD = 'sf-table/list';
const KEYS = ['a', 'b', 'c'];
const FIELDS = ['visible', 'order', 'width', 'pinned'];

/** The host's store: '' is the list without a view. It outlives a window. */
const server = (layers = {}) => Object.fromEntries(['', 'A', 'B'].map((key) => [key, {revision: 1, columns: copy(layers[key] ?? {})}]));

/** A window: `shape` changes what an answer carries, by intent. */
async function open(layers = server(), {kept, shape = (intent, data) => data, capabilities = ['personal-column-settings', 'saved-views'], conflict = () => ({}), same = false, say = (revision) => revision} = {}) {
  store.clear();
  if (kept) store.set(RECORD, copy(kept));
  let current = '';
  const sent = [];
  const held = [];
  let holding = null;
  const data = (key) => ({
    columns: KEYS.map((name) => ({key: name, visible: true, ...layers[key].columns[name]})),
    column_settings: {layers: {personal: {...copy(layers[key]), revision: say(layers[key].revision)}}, target: {kind: key ? 'saved_view' : 'personal', key: key || null, revision: say(layers[key].revision)}},
    saved_views: ['A', 'B'].map((name) => ({key: name, label: name, level: 'personal', revision: layers[name].revision})),
  });
  const host = new DataView();
  connect(host);
  const table = new Table();
  Object.assign(table, {setDataState() {}, setRows() {}, setSort() {}, setTemplates() {}, syncSelectionPort() {}, matches: () => false, closest: () => host});
  table.setAttribute('preferences-key', 'list');
  table.connectTablePreference();
  Object.defineProperty(host, 'table', {configurable: true, value: table});
  table.onEmit = (verb, detail) => host._onEvent({type: `sf-view-table-${verb}`, detail, target: table, currentTarget: null});
  host.setHostPort({version: '1.18.0', capabilities, raise: async (intent, payload) => {
    const at = current;
    let answer;
    if (intent === 'query.change') {
      answer = {answer: 'applied', sequence: payload.sequence, data: {records: [], total: 0, echo: {sort: [], per_page: 20}, ...shape(intent, data(at))}};
    } else if (intent === 'view.open') {
      const to = payload.key === 'all' ? '' : payload.key;
      answer = {answer: 'applied', data: shape(intent, {echo: {sort: []}, ...data(to)})};
      if (holding === intent) await new Promise((done) => held.push(done));
      current = to;
      return answer;
    } else if (intent === 'settings.save_personal') {
      sent.push({view: at, columns: copy(payload.columnSettings), revision: payload.base_revision});
      const layer = layers[at];
      if (payload.base_revision !== say(layer.revision)) answer = {answer: 'conflict', current_revision: say(layer.revision), ...conflict(layer)};
      else {
        layers[at] = {revision: layer.revision + (same && JSON.stringify(layer.columns) === JSON.stringify(payload.columnSettings) ? 0 : 1), columns: copy(payload.columnSettings)};
        answer = {answer: 'applied', data: shape(intent, data(at))};
      }
    } else answer = {answer: 'applied'};
    if (holding === intent) await new Promise((done) => held.push(done));
    return answer;
  }});
  const said = [];
  const {notify} = host;
  host.notify = function (text, ...more) { if (text) said.push(text); return notify.call(this, text, ...more); };
  await settle();
  const own = () => Object.fromEntries(KEYS.map((key) => [key, copy(table.getColumnSetting(key))]));
  return {host, table, layers, sent, own, settle, said,
    go: async (key) => { const answered = host.openView(key || 'all'); await settle(); return answered; },
    edit: async (key, patch) => { table.patchColumnSettings(key, patch); await settle(); },
    hidden: () => table.getTableData().columns.filter((column) => !table.isColumnVisible(column)).map((column) => column.key).join(),
    hold: (intent) => { holding = intent; }, release: async (count = Infinity) => { for (const done of held.splice(0, count)) done(); await settle(); },
  };
}

test('1: visibility, order, width and pinning are each view\'s own, in a new window too', async () => {
  const page = await open();
  await page.edit('a', {visible: false});
  await page.go('A');
  assert.equal(page.hidden(), '');
  await page.edit('b', {visible: false, order: 5, width: '120px', pinned: true});
  await page.go('B');
  assert.equal(page.hidden(), '');
  assert.deepEqual(page.own(), {a: {}, b: {}, c: {}});
  await page.edit('c', {visible: false});
  const check = async (one) => {
    await one.go('A');
    assert.deepEqual(one.own(), {a: {}, b: {visible: false, order: 5, width: '120px', pinned: true}, c: {}});
    await one.go('B');
    assert.equal(one.hidden(), 'c');
    await one.go('');
    assert.equal(one.hidden(), 'a');
  };
  await check(page);
  await check(await open(page.layers));
  assert.deepEqual(Object.values(page.layers).map((layer) => Object.keys(layer.columns).join()), ['a', 'b', 'c']);
});

test('2: a change sends the whole layer the host holds, with an empty browser record', async () => {
  const page = await open(server({B: {a: {visible: false}, b: {width: '120px', order: 7, pinned: true}}}));
  await page.go('B');
  await page.edit('c', {visible: false});
  assert.deepEqual(page.sent.at(-1), {view: 'B', revision: 1, columns: {a: {visible: false}, b: {width: '120px', order: 7, pinned: true}, c: {visible: false}}});
});

for (const [name, kept] of [
  ['only widths', {v: 1, widths: {a: '77px'}, view: {density: 'compact'}}],
  ['columns and widths', {v: 1, columnSettings: {a: {visible: false, order: 9}, c: {width: '55px'}}, widths: {a: '77px'}, view: {density: 'compact'}}],
]) {
  test(`3: an old browser record (${name}) reaches neither the screen nor a save, and stays as it is`, async () => {
    const page = await open(server({B: {b: {visible: false}}}), {kept});
    const none = {a: {}, b: {}, c: {}};
    assert.equal(page.sent.length, 0, 'receiving the columns asks for no save');
    assert.deepEqual(page.own(), none);
    await page.go('B');
    assert.equal(page.sent.length, 0);
    assert.deepEqual(page.own(), {...none, b: {visible: false}});
    page.table.applyColumnResizeWidths('c', 140);
    await settle();
    assert.deepEqual(page.sent, [{view: 'B', revision: 1, columns: {b: {visible: false}, c: {width: '140px'}}}]);
    page.table.resetColumnWidth('c');
    await settle();
    assert.deepEqual(store.get(RECORD), kept, 'the record is neither written nor cleared');
    page.table.setTableView({density: 'normal'}, {everywhere: false});
    assert.deepEqual(store.get(RECORD), {...kept, view: {density: 'normal'}}, 'its other fields are in use');
  });
}

for (const [name, empty] of [['{}', {}], ['[] (PHP)', []], ['layers with empty columns as []', {layers: {personal: {revision: 1, columns: []}}, target: {kind: 'saved_view', key: 'B', revision: 1}}]]) {
  test(`4: an empty column_settings, ${name}, is no personal layer`, async () => {
    const page = await open(server({B: {b: {visible: false}}}), {shape: (intent, data) => (intent === 'view.open' ? {...data, column_settings: empty} : data)});
    await page.edit('a', {visible: false});
    assert.equal(page.hidden(), 'a');
    page.host.refresh = () => Promise.resolve(null);
    await page.go('B');
    assert.deepEqual(page.own(), {a: {}, b: {}, c: {}});
  });
}

/** A conflict that carries the layer as it is, as the port lets it. */
const named = (layer) => ({columns: copy(layer.columns)});

// simai.dataview-port: the answer_data of query.change names records, total,
// echo, columns, row_actions and tree, not column_settings, and a save's names
// nothing: such an answer says nothing of the layer, so what is there stays.
test('4: a list or a save answered without column_settings leaves the layer', async () => {
  let bare = false;
  const page = await open(server({'': {a: {visible: false}}}), {conflict: named, shape: (intent, {column_settings: settings, ...data}) => (bare ? data : {...data, column_settings: settings})});
  bare = true;
  await page.host.refresh('retry');
  await settle();
  assert.deepEqual(page.own().a, {visible: false});
  await page.edit('b', {visible: false});
  assert.deepEqual(page.sent.at(-1).columns, {a: {visible: false}, b: {visible: false}});
  assert.deepEqual(page.own(), {a: {visible: false}, b: {visible: false}, c: {}});
  // The revision that save made was not told, but the conflict names it with
  // the columns of that save: the next one is saved all the same.
  await page.edit('c', {width: '90px'});
  assert.deepEqual(page.layers[''], {revision: 3, columns: {a: {visible: false}, b: {visible: false}, c: {width: '90px'}}});
});

// simai.dataview-port: view.open's answer_data does name column_settings, and
// its kit case view-open-carries-everything asks for them: another view opened
// without them has no layer, and the one of the view left is not its own.
test('4: a view opened without column_settings does not keep the layer of the view left', async () => {
  const page = await open(server(), {shape: (intent, {column_settings: settings, ...data}) => (intent === 'view.open' ? data : {...data, column_settings: settings})});
  await page.edit('a', {visible: false});
  page.host.refresh = () => Promise.resolve(null);
  await page.go('B');
  assert.deepEqual(page.own(), {a: {}, b: {}, c: {}});
});

// A save answered «applied» alone, then a change made in another tab: the next
// edit here meets a conflict that is not this view's own (desk return B1).
const bareSave = (intent, data) => (intent === 'settings.save_personal' ? {} : data);
const elsewhere = {a: {visible: false}, c: {width: '300px'}};
for (const [name, {options, saves = 1, read = false, revision}] of Object.entries({
  'the next revision but one': {options: {}, revision: 3},
  'the same, its columns named': {options: {conflict: named}, revision: 3},
  'a list read in between': {options: {conflict: named}, read: true, revision: 3},
  // The save here made no revision, so the next one is the other tab's.
  'the next revision, its columns named': {options: {conflict: named, same: true}, saves: 2, revision: 3},
  'the next revision, its columns not named': {options: {same: true}, saves: 2, revision: 3},
  'no revision named': {options: {conflict: () => ({current_revision: undefined})}, revision: 3},
})) {
  test(`B1: after a bare «applied» a change of another tab is not written over in silence: ${name}`, async () => {
    const page = await open(server(), {shape: bareSave, ...options});
    await page.edit('a', {visible: false});
    if (saves === 2) {
      await page.host.refresh('retry');
      await page.edit('a', {visible: false});
    }
    if (read) await page.host.refresh('retry');
    await settle();
    page.layers[''] = {revision, columns: copy(elsewhere)};
    await page.edit('b', {visible: false});
    assert.deepEqual(page.layers[''], {revision, columns: elsewhere});
    assert.equal(page.said.length, 1);
  });
}

test('B1: columns answered without column_settings for one save, a list read, another tab', async () => {
  let broken = false;
  const page = await open(server(), {conflict: named, shape: (intent, {column_settings: settings, ...data}) => (broken && intent === 'settings.save_personal' ? {columns: data.columns} : {...data, column_settings: settings})});
  await page.go('A');
  broken = true;
  await page.edit('a', {visible: false});
  broken = false;
  await page.host.refresh('retry');
  await settle();
  page.layers.A = {revision: 3, columns: copy(elsewhere)};
  await page.edit('b', {visible: false});
  assert.deepEqual(page.layers.A, {revision: 3, columns: elsewhere});
  assert.equal(page.said.length, 1);
});

test('B1: a save that breaks off after a bare «applied» is told of', async () => {
  const page = await open(server(), {shape: bareSave, conflict: named});
  await page.edit('a', {visible: false});
  const {raise} = page.host.hostPort;
  page.host.hostPort.raise = (intent, ...rest) => (intent === 'settings.save_personal' ? Promise.reject(new Error('network')) : raise(intent, ...rest));
  await page.edit('b', {visible: false});
  assert.equal(page.said.length, 1);
});

test('B1: «Сбросить» after a bare «applied» is done without a word', async () => {
  const page = await open(server(), {shape: bareSave});
  await page.edit('a', {visible: false});
  page.table.resetColumnSettings();
  await settle();
  assert.deepEqual(page.layers[''].columns, {});
  assert.deepEqual(page.said, []);
});

// The long run of 1.29.1: two columns switched on in a row, saves answered
// «applied» alone, a conflict that names the revision only: the second was
// refused. The list is read before the next save, for its column_settings alone.
const HIDE = {visible: false};
const reads = (page, reader = (answer) => answer) => {
  const {raise} = page.host.hostPort;
  const asked = [];
  page.host.hostPort.raise = async (intent, payload, ...rest) => {
    if (intent !== 'query.change') return raise(intent, payload, ...rest);
    asked.push(copy(payload));
    return reader(await raise(intent, payload, ...rest), asked.length);
  };
  return asked;
};

test('bare saves: changes in a row and at once are all saved, without a word, one read each', async () => {
  const page = await open(server(), {shape: bareSave});
  const asked = reads(page);
  await page.edit('a', HIDE);
  assert.equal(asked.length, 0, 'nothing is read before there is a change to save');
  await page.edit('b', HIDE);
  page.table.patchColumnSettings('c', HIDE);
  page.table.patchColumnSettings('a', {width: '90px'});
  page.table.patchColumnSettings('b', {order: 2});
  await settle();
  assert.deepEqual(page.layers[''].columns, {a: {visible: false, width: '90px'}, b: {visible: false, order: 2}, c: HIDE});
  assert.deepEqual(page.sent.map((one) => one.revision), [1, 2, 3, 4], 'never a revision that conflicts');
  assert.equal(asked.length, 3);
  assert.deepEqual(page.said, []);
  assert.deepEqual((await open(page.layers)).own(), page.own(), 'and after a reload');
});

test('bare saves: the read changes nothing on the page', async () => {
  const page = await open(server(), {shape: bareSave});
  await page.edit('a', HIDE);
  const asked = reads(page, (answer) => ({...answer, data: {...answer.data, records: [{id: 'new'}], total: 9, columns: [{key: 'z'}], echo: {sort: [{key: 'z', direction: 'asc'}], page: 7}}}));
  const {host} = page;
  const before = copy([host.query, host.records, host.total, host.columns, host.sequence, host.pending]);
  const drawn = [];
  for (const name of ['_setState', '_renderProjection', 'refresh', 'applyProjection', '_syncSearchBoxes']) {
    const own = host[name];
    host[name] = function (...given) { drawn.push([name, given[0]]); return own.apply(this, given); };
  }
  page.hold('settings.save_personal');
  await page.edit('b', HIDE);
  assert.deepEqual([asked.length, page.sent.length], [1, 2]);
  assert.deepEqual(asked[0].query, copy(host.query), 'the ordinary read of the list on screen');
  assert.deepEqual(copy([host.query, host.records, host.total, host.columns, host.sequence, host.pending]), before);
  assert.deepEqual(drawn, [], 'nothing is drawn, no state is set: an open window, the focus and the page stay');
  page.hold(null);
  await page.release();
  assert.equal(page.hidden(), 'a,b');
});

test('a host that answers a save with the columns is not read again', async () => {
  const page = await open();
  const asked = reads(page);
  for (const key of KEYS) await page.edit(key, HIDE);
  assert.equal(asked.length, 0);
  assert.equal(page.layers[''].revision, 4);
});

test('a list that does not name the layer is asked once, and the save goes as before', async () => {
  const page = await open(server(), {shape: bareSave, conflict: named});
  const asked = reads(page, ({data: {column_settings: settings, ...data}, ...answer}) => ({...answer, data}));
  for (const key of KEYS) await page.edit(key, HIDE);
  assert.equal(asked.length, 1);
  assert.deepEqual(page.layers[''].columns, {a: HIDE, b: HIDE, c: HIDE});
  assert.deepEqual(page.said, []);
});

test('bare saves: another tab\'s change is a conflict; it is drawn, the person\'s stays over it and both go with the next', async () => {
  const page = await open(server(), {shape: bareSave});
  await page.edit('a', HIDE);
  page.layers[''] = {revision: 3, columns: copy(elsewhere)};
  await page.edit('b', HIDE);
  assert.deepEqual([page.layers[''].columns, page.said.length, page.sent.length, page.hidden()], [elsewhere, 1, 1, 'a,b']);
  await page.edit('c', {order: 1});
  assert.deepEqual([page.layers[''].columns, page.said.length], [{a: HIDE, b: HIDE, c: {width: '300px', order: 1}}, 1]);
});

test('bare saves: a change that comes between the read and the save is a conflict too', async () => {
  const page = await open(server(), {shape: bareSave, conflict: named});
  await page.edit('a', HIDE);
  reads(page, (answer) => { page.layers[''] = {revision: 3, columns: copy(elsewhere)}; return answer; });
  await page.edit('b', HIDE);
  assert.deepEqual([page.layers[''], page.said.length], [{revision: 3, columns: elsewhere}, 1]);
});

for (const [name, fail] of Object.entries({
  'breaks off': () => { throw new Error('network'); },
  'is unavailable': () => ({answer: 'unavailable', reason: 'busy'}),
  'is no answer': () => null,
})) {
  test(`bare saves: a read that ${name} does not stop the save: a conflict that names its columns is the view's own`, async () => {
    const page = await open(server(), {shape: bareSave, conflict: named});
    const asked = reads(page, fail);
    for (const key of KEYS) await page.edit(key, HIDE);
    assert.deepEqual([page.layers[''].columns, page.said, asked.length], [{a: HIDE, b: HIDE, c: HIDE}, [], 2]);
  });

  test(`bare saves: a read that ${name}, another tab's change: told of, not written over`, async () => {
    const page = await open(server(), {shape: bareSave, conflict: named});
    await page.edit('a', HIDE);
    reads(page, fail);
    page.layers[''] = {revision: 3, columns: copy(elsewhere)};
    await page.edit('b', HIDE);
    assert.deepEqual([page.layers[''], page.said.length, page.hidden()], [{revision: 3, columns: elsewhere}, 1, 'a,b']);
  });

  test(`bare saves: a read that ${name}, a conflict that names the revision only: told of once, the next change saves both`, async () => {
    const page = await open(server(), {shape: bareSave});
    await page.edit('a', HIDE);
    const asked = reads(page, (answer, count) => (count === 1 ? fail() : answer));
    await page.edit('b', HIDE);
    await settle();
    assert.deepEqual([asked.length, page.said.length, page.sent.length, page.hidden()], [1, 1, 2, 'a,b']);
    await page.edit('c', HIDE);
    assert.deepEqual(page.layers[''].columns, {a: HIDE, b: HIDE, c: HIDE});
    assert.equal(page.said.length, 1);
  });
}

for (const queued of [false, true]) {
  test(`bare saves: another view opened during the read: the change${queued ? ' and the one after it go' : ' goes'} to its own view first`, async () => {
    const page = await open(server({B: {b: HIDE}}), {shape: bareSave});
    await page.go('A');
    await page.edit('a', HIDE);
    page.hold('query.change');
    await page.edit('b', {width: '90px'});
    if (queued) await page.edit('c', HIDE);
    page.host.openView('B');
    await settle();
    page.hold(null);
    await page.release();
    await settle();
    assert.deepEqual(page.layers.A.columns, {a: HIDE, b: {width: '90px'}, ...(queued ? {c: HIDE} : {})});
    assert.deepEqual([page.layers.B, page.hidden(), page.said], [{revision: 1, columns: {b: HIDE}}, 'b', []]);
    assert.equal(page.host.getAttribute('data-state'), 'empty', 'the list is not left loading');
  });

  test(`bare saves: another port during the read${queued ? ', a change waiting' : ''}: nothing goes to it, said once`, async () => {
    const page = await open(server(), {shape: bareSave});
    await page.edit('a', HIDE);
    page.hold('query.change');
    await page.edit('b', HIDE);
    if (queued) await page.edit('c', HIDE);
    const got = [];
    page.host._askPortAgain();
    page.host.setHostPort({version: '1.18.0', capabilities: ['personal-column-settings'], raise: async (intent, payload) => {
      if (intent.startsWith('settings')) got.push(intent);
      return {answer: 'applied', ...(intent === 'query.change' ? {sequence: payload.sequence, data: {records: [], total: 0, columns: KEYS.map((key) => ({key})), echo: {sort: []},
        column_settings: {layers: {personal: {revision: 1, columns: {}}}, target: {kind: 'personal', key: null, revision: 1}}}} : {})};
    }});
    await settle();
    page.hold(null);
    await page.release();
    await settle();
    assert.deepEqual([got, page.said.length, page.sent.length, page.hidden()], [[], 1, 1, '']);
  });
}

test('bare saves: «Сбросить» and a change right after it: the change alone is left, and an empty layer sent as a list is one', async () => {
  const page = await open(server(), {shape: bareSave});
  await page.edit('a', HIDE);
  reads(page, (answer) => { const layer = answer.data?.column_settings?.layers.personal; if (layer && !Object.keys(layer.columns).length) layer.columns = []; return answer; });
  page.table.resetColumnSettings();
  await settle();
  await page.edit('b', HIDE);
  await page.edit('c', HIDE);
  assert.deepEqual([page.layers[''].columns, page.said], [{b: HIDE, c: HIDE}, []]);
});

// The port lets a revision be a string or an integer, and says nothing of what
// is in a string: it is compared, never counted.
const SAYS = {'a word': (revision) => `personal-${revision}`, 'digits': (revision) => String(revision)};
for (const [name, say] of Object.entries(SAYS)) {
  test(`revisions that are ${name}: two changes in a row under a bare «applied» are saved`, async () => {
    const page = await open(server(), {shape: bareSave, say});
    for (const key of KEYS) await page.edit(key, HIDE);
    assert.deepEqual([page.layers[''].columns, page.said], [{a: HIDE, b: HIDE, c: HIDE}, []]);
    assert.deepEqual(page.sent.map((one) => one.revision), [1, 2, 3].map(say));
  });

  test(`revisions that are ${name}: the read fails, the conflict names the view's own columns: saved without a word`, async () => {
    const page = await open(server(), {shape: bareSave, conflict: named, say});
    reads(page, () => { throw new Error('network'); });
    for (const key of KEYS) await page.edit(key, HIDE);
    assert.deepEqual([page.layers[''].columns, page.said], [{a: HIDE, b: HIDE, c: HIDE}, []]);
  });

  test(`revisions that are ${name}: another tab wrote in between: told of, not written over`, async () => {
    for (const fails of [false, true]) {
      const page = await open(server(), {shape: bareSave, conflict: named, say});
      await page.edit('a', HIDE);
      if (fails) reads(page, () => { throw new Error('network'); });
      page.layers[''] = {revision: 3, columns: copy(elsewhere)};
      await page.edit('b', HIDE);
      assert.deepEqual([page.layers[''], page.said.length, page.hidden()], [{revision: 3, columns: elsewhere}, 1, 'a,b']);
    }
  });
}

// The desk's random walk (D9), over a host whose saves are bare; and with
// another tab writing: its change is there, or the person was told.
for (const [name, options, tab] of [['answers with the columns', {}, false], ['is bare, one read of three failing', {shape: bareSave, conflict: named, failing: true}, false], ['is bare, one read of three failing, another tab writes', {shape: bareSave, conflict: named, failing: true}, true], ['is bare', {shape: bareSave}, false], ['is bare, its revisions are words', {shape: bareSave, say: SAYS['a word']}, false], ['is bare, another tab writes', {shape: bareSave}, true], ['is bare and names its columns, another tab writes', {shape: bareSave, conflict: named}, true]]) {
  test(`random walk: a host that ${name}`, async () => {
    let seed = 7;
    const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    for (let walk = 0; walk < 40; walk += 1) {
      const page = await open(server({A: {a: {width: '101px'}}, B: {b: {width: '202px'}}}), options);
      if (options.failing) {
        const {raise} = page.host.hostPort;
        let count = 0;
        page.host.hostPort.raise = async (intent, payload, ...rest) => {
          if (intent === 'query.change' && payload.reason === 'settings-late' && (count += 1) % 3 === 0) throw new Error('network');
          return raise(intent, payload, ...rest);
        };
      }
      const want = {'': {}, A: {a: {width: '101px'}}, B: {b: {width: '202px'}}};
      let at = '';
      let marks = 0;
      for (let step = 0; step < 14; step += 1) {
        const act = next(tab ? 6 : 5);
        if (act < 3) {
          const key = KEYS[next(3)];
          const patch = [{visible: false}, {visible: true}, {width: `${100 + next(90)}px`}, {order: next(9)}, {pinned: true}][next(5)];
          if (!tab && next(2)) page.table.patchColumnSettings(key, patch);
          else await page.edit(key, patch);
          want[at][key] = {...want[at][key], ...patch};
        } else if (act === 3) {
          at = ['', 'A', 'B'][next(3)];
          await page.go(at);
        } else if (act === 4) {
          await page.host.refresh('retry');
          await settle();
        } else {
          marks += 1;
          page.layers[at] = {revision: page.layers[at].revision + 1, columns: {...copy(page.layers[at].columns), [`tab${marks}`]: {width: '1px'}}};
          const told = page.said.length;
          await page.edit('a', {order: 100 + marks});
          assert.ok(page.layers[at].columns[`tab${marks}`] || page.said.length > told, `walk ${walk}: written over in silence`);
        }
      }
      await settle();
      if (!tab) {
        assert.deepEqual(Object.fromEntries(Object.entries(page.layers).map(([key, layer]) => [key, layer.columns])), want, `walk ${walk}`);
        assert.deepEqual(page.said, []);
      }
    }
  });
}

// port-owner, port-record or port-group changed on a live list (_askPortAgain, desk F1).
for (const [name, edits, opens] of [['one save on its way', ['a'], false], ['one more waiting', ['a', 'b'], false], ['one more waiting and a view asked for', ['a', 'b'], true]]) {
  test(`F1: another port, ${name}: nothing of the old list goes to it, and its columns are drawn`, async () => {
    const page = await open();
    page.hold('settings.save_personal');
    for (const key of edits) await page.edit(key, {visible: false});
    if (opens) page.host.openView('B');
    await settle();
    const got = [];
    let layer = {revision: 1, columns: {c: {visible: false}}};
    const data = () => ({columns: KEYS.map((key) => ({key})), column_settings: {layers: {personal: copy(layer)}, target: {kind: 'personal', key: null, revision: layer.revision}}});
    page.host._askPortAgain();
    page.host.setHostPort({version: '1.18.0', capabilities: ['personal-column-settings', 'saved-views'], raise: async (intent, payload) => {
      if (intent !== 'query.change') got.push(intent);
      if (intent === 'settings.save_personal') layer = {revision: layer.revision + 1, columns: copy(payload.columnSettings)};
      return {answer: 'applied', sequence: payload.sequence, data: {...(intent === 'query.change' ? {records: [], total: 0, echo: {sort: [], per_page: 20}} : {}), ...data()}};
    }});
    await settle();
    assert.equal(page.hidden(), 'c');
    page.hold(null);
    await page.release();
    await settle();
    assert.deepEqual(got, []);
    assert.equal(page.hidden(), 'c');
    assert.equal(page.said.length, edits.length - 1, 'the change that was not sent is told of');
    await page.edit('b', {width: '90px'});
    assert.deepEqual(layer, {revision: 2, columns: {c: {visible: false}, b: {width: '90px'}}});
  });
}

for (const [name, kept, own, port] of [
  ['with a browser record', {v: 1, columnSettings: {b: {visible: false}}, widths: {c: '88px'}}, {a: {}, b: {visible: false}, c: {width: '88px'}}, {}],
  ['without one', null, {a: {}, b: {}, c: {}}, {}],
  ['that offers to keep them and sends none', null, {a: {}, b: {}, c: {}}, {capabilities: ['personal-column-settings']}],
]) {
  test(`7: another port to a list ${name}: the browser keeps the columns again`, async () => {
    const page = await open(server({'': {a: {visible: false}}}), kept ? {kept} : {});
    assert.equal(page.hidden(), 'a');
    page.host._askPortAgain();
    page.host.setHostPort({version: '1.18.0', capabilities: ['row-actions'], ...port, raise: async (intent, payload) => ({
      answer: 'applied', sequence: payload.sequence, data: {records: [], total: 0, echo: {sort: [], per_page: 20}, columns: KEYS.map((key) => ({key}))}})});
    await settle();
    assert.deepEqual(page.own(), own, 'nothing of the old list\'s columns');
    page.table.patchColumnSettings('a', {width: '90px'});
    await settle();
    assert.equal(store.get(RECORD)?.columnSettings?.a?.width, '90px');
    page.table.storeRememberedWidths({b: '60px'});
    assert.equal(store.get(RECORD).widths.b, '60px');
  });
}

test('5: a save answered after another view opened leaves that view as it is', async () => {
  const page = await open(server({B: {b: {visible: false}}}));
  await page.go('A');
  page.hold('settings.save_personal');
  await page.edit('a', {visible: false});
  page.hold(null);
  await page.go('B');
  await page.release();
  assert.deepEqual(page.own(), {a: {}, b: {visible: false}, c: {}});
  assert.equal(page.hidden(), 'b');
  await page.edit('c', {width: '90px'});
  assert.deepEqual(page.sent.at(-1), {view: 'B', revision: 1, columns: {b: {visible: false}, c: {width: '90px'}}});
  assert.deepEqual(page.layers.A.columns, {a: {visible: false}});
});

test('5: changes made while a save is on its way are all saved, one after another', async () => {
  const page = await open();
  await page.go('A');
  page.hold('settings.save_personal');
  await page.edit('a', {visible: false});
  await page.edit('b', {width: '90px'});
  await page.edit('c', {order: 3});
  assert.equal(page.sent.length, 1);
  page.hold(null);
  await page.release();
  const all = {a: {visible: false}, b: {width: '90px'}, c: {order: 3}};
  assert.deepEqual(page.layers.A, {revision: 3, columns: all});
  assert.deepEqual(page.own(), all);
});

test('5: another view opened with a change still waiting: the change goes to its own view first', async () => {
  const page = await open(server({B: {b: {visible: false}}}));
  await page.go('A');
  page.hold('settings.save_personal');
  await page.edit('a', {visible: false});
  await page.edit('c', {visible: false});
  const opened = page.go('B');
  await settle();
  page.hold(null);
  await page.release();
  await opened;
  await settle();
  assert.deepEqual(page.layers.A.columns, {a: {visible: false}, c: {visible: false}});
  assert.deepEqual(page.layers.B, {revision: 1, columns: {b: {visible: false}}});
  assert.equal(page.hidden(), 'b');
});

// The host holds the first save, the second change waits, view B is asked for.
async function waiting(end) {
  const page = await open(server({B: {b: {visible: false}}}));
  await page.go('A');
  assert.notEqual(page.host._dataState, 'loading');
  const {raise} = page.host.hostPort;
  let first = true;
  let done;
  const states = [];
  page.host.hostPort.raise = (intent, ...rest) => {
    if (intent === 'view.open') return raise(intent, ...rest).finally(() => states.push('answered'));
    if (intent !== 'settings.save_personal' || !first) return raise(intent, ...rest);
    first = false;
    return new Promise((answer, fail) => { done = () => end({answer, fail, go: () => answer(raise(intent, ...rest))}); });
  };
  await page.edit('a', {visible: false});
  await page.edit('c', {visible: false});
  const {_setState} = page.host;
  page.host._setState = function (...args) { _setState.apply(this, args); states.push(this._dataState); };
  const early = () => states.slice(0, states.indexOf('answered')).filter((state) => state !== 'loading');
  const opened = page.host.openView('B');
  await page.settle();
  return {...page, early, opened, finish: async () => { done(); await opened; await page.settle(); }};
}

test('5: while a view waits for the columns to be saved the list is loading, until it is there', async () => {
  const page = await waiting(({go}) => go());
  assert.equal(page.host._dataState, 'loading');
  assert.equal(page.hidden(), 'a,c');
  await page.host.refresh('retry');
  await page.settle();
  assert.equal(page.host._dataState, 'loading', 'another answer does not end it');
  await page.finish();
  assert.notEqual(page.host._dataState, 'loading');
  assert.equal(page.hidden(), 'b');
  assert.deepEqual(page.layers.A.columns, {a: {visible: false}, c: {visible: false}});
  assert.deepEqual(page.early(), [], 'no other state before view.open is answered');
});

test('5: the save breaks off while a view waits: it is said, the list stays loading until the view is there', async () => {
  const page = await waiting(({fail}) => fail(new Error('network')));
  await page.finish();
  assert.equal(page.said.length, 1, 'the notice of the save is not lost');
  assert.deepEqual(page.early(), [], 'no other state before view.open is answered');
  assert.notEqual(page.host._dataState, 'loading');
  assert.equal(page.hidden(), 'b');
});

{
  test('5: a view that waited and will not open leaves no loading behind', async () => {
    const page = await open(server());
    await page.go('A');
    page.hold('settings.save_personal');
    await page.edit('a', {visible: false});
    await page.edit('c', {visible: false});
    const {raise} = page.host.hostPort;
    page.host.hostPort.raise = (intent, ...rest) => (intent === 'view.open' ? Promise.resolve({answer: 'refused'}) : raise(intent, ...rest));
    page.host.openView('B');
    await page.settle();
    assert.equal(page.host._dataState, 'loading');
    page.hold(null);
    await page.release();
    assert.notEqual(page.host._dataState, 'loading');
    assert.equal(page.hidden(), 'a,c');
    assert.equal(page.said.length, 1);
  });
}

test('5: another port while a view waits: the new list does not stay loading for the old one', async () => {
  const page = await waiting(({go}) => go());
  page.host._askPortAgain();
  page.host.setHostPort({version: '1.18.0', capabilities: [], raise: async (intent, payload) => ({answer: 'applied', sequence: payload.sequence, data: {records: [], total: 0, echo: {sort: [], per_page: 20}, columns: KEYS.map((key) => ({key}))}})});
  await page.settle();
  assert.notEqual(page.host._dataState, 'loading');
});

test('5: a list read before a save does not take the saved change away', async () => {
  const page = await open();
  page.hold('query.change');
  const read = page.host.refresh('retry');
  await settle();
  page.hold(null);
  await page.edit('a', {visible: false});
  await page.release();
  await read;
  assert.equal(page.hidden(), 'a');
  await page.edit('b', {visible: false});
  assert.deepEqual(page.layers[''].columns, {a: {visible: false}, b: {visible: false}});
});

test('5: a conflict keeps the change on screen and the next one is saved with it, as before', async () => {
  const page = await open();
  page.layers[''].revision = 8;
  await page.edit('a', {visible: false});
  assert.equal(page.hidden(), 'a');
  await page.edit('b', {visible: false});
  assert.deepEqual(page.sent.map((one) => one.revision), [1, 8]);
  assert.deepEqual(page.layers[''].columns, {a: {visible: false}, b: {visible: false}});
});

for (const [name, options] of [
  ['sends no column_settings', {shape: (intent, {column_settings: gone, ...data}) => data}],
  ['does not keep a person\'s columns', {capabilities: ['saved-views']}],
]) {
  test(`6: a host that ${name}: the browser's record is read and written as before`, async () => {
    const kept = {v: 1, columnSettings: {a: {visible: false}}, widths: {b: '88px'}};
    const page = await open(server(), {...options, kept});
    assert.deepEqual(page.own(), {a: {visible: false}, b: {width: '88px'}, c: {}});
    await page.edit('c', {visible: false});
    assert.deepEqual(store.get(RECORD).columnSettings, {a: {visible: false}, b: {width: '88px'}, c: {visible: false}});
    page.table.storeRememberedWidths({c: '60px'});
    assert.deepEqual(store.get(RECORD).widths, {b: '88px', c: '60px'});
  });
}

test('6: a browser record that arrives later is taken without the host\'s columns, and is not over them', async () => {
  for (const [capabilities, hidden] of [[['saved-views'], 'b'], [['saved-views', 'personal-column-settings'], '']]) {
    const page = await open(server(), {capabilities});
    page.table.applyTablePreference({v: 1, columnSettings: {b: HIDE}}, {render: true});
    assert.equal(page.hidden(), hidden);
    page.table.applyTablePreference({v: 1, columnSettings: {}}, {render: true});
    assert.equal(page.hidden(), '');
  }
});

test('7: «Сбросить» in a view empties that view\'s layer and brings nothing back from the browser', async () => {
  const kept = {v: 1, columnSettings: {c: {visible: false}}, widths: {c: '77px'}};
  const page = await open(server({'': {b: {visible: false}}, A: {a: {visible: false}}}), {kept});
  await page.go('A');
  page.table.resetColumnSettings();
  await settle();
  assert.deepEqual(page.sent, [{view: 'A', revision: 1, columns: {}}]);
  assert.deepEqual(page.own(), {a: {}, b: {}, c: {}});
  assert.equal(page.hidden(), '');
  assert.deepEqual(store.get(RECORD), kept);
  await page.go('');
  assert.equal(page.hidden(), 'b');
});

// Desk D8: the second try of a reset came after an edit made meanwhile.
for (const [name, options] of [['named by its number', {}], ['named with the columns', {conflict: named}]]) {
  for (const before of [false, true]) {
    test(`7: «Сбросить» that meets a conflict keeps an edit made right after it: ${name}${before ? ', a save on its way before it' : ''}`, async () => {
      const page = await open(server({'': {a: {visible: false}}}), options);
      page.hold('settings.save_personal');
      if (before) await page.edit('c', {order: 3});
      page.layers[''] = {revision: before ? 8 : 7, columns: {a: {visible: false}, c: {width: '300px'}}};
      page.table.resetColumnSettings();
      await settle();
      await page.edit('b', {visible: false});
      page.hold(null);
      await page.release();
      assert.equal(page.hidden(), 'b');
      assert.deepEqual(page.layers[''].columns, {b: {visible: false}});
    });
  }
}

test('7: «Сбросить» that meets a conflict alone empties the layer, without a word', async () => {
  const page = await open(server({'': {a: {visible: false}}}));
  page.layers[''].revision = 7;
  page.table.resetColumnSettings();
  await settle();
  assert.deepEqual(page.layers[''], {revision: 8, columns: {}});
  assert.deepEqual(page.said, []);
});

test('7: «Сбросить» that meets a conflict after another view opened does not touch that view, and is told of', async () => {
  const page = await open(server({A: {a: {visible: false}}, B: {b: {visible: false}}}));
  await page.go('A');
  page.layers.A.revision = 7;
  page.hold('settings.save_personal');
  page.table.resetColumnSettings();
  await settle();
  page.hold(null);
  await page.go('B');
  await page.release();
  assert.deepEqual(page.layers.B, {revision: 1, columns: {b: {visible: false}}});
  assert.equal(page.hidden(), 'b');
  assert.equal(page.said.length, 1);
});

test('the versions: sf-view 1.48.3 and sf-view-table 1.45.13, journalled', () => {
  for (const [folder, from, to] of [['view', '1.48.2', '1.48.3'], ['view-table', '1.45.12', '1.45.13']]) {
    const component = json(`src/smart/${folder}/component.json`);
    const manifest = json(`src/smart/${folder}/smart.manifest.json`);
    assert.equal(component.version, manifest.version);
    for (const migrations of [component['x-registry'].compatibility.migrations, manifest.compatibility.migrations]) {
      assert.ok(migrations.some((entry) => entry.from === from && entry.to === to));
    }
  }
});
