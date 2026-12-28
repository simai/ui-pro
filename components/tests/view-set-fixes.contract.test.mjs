import assert from 'node:assert/strict';
import test from 'node:test';
import {drawn, fromSource, tableClass} from './fixtures/class-harness.mjs';
import {connect, DataView, location, tick} from './fixtures/view-harness.mjs';

// Repairs taken from the View set (its sf-view-table 1.45.6-1.45.8 and 1.46.2,
// sf-view 1.53.3, 1.53.5, 1.54.1 and 1.54.2), run on the real source.
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await tick(); };
const kept = new Map();
const store = {read: (key) => kept.get(key) ?? null, write: (key, value) => kept.set(key, value), subscribe: () => () => {}};
const Table = tableClass({BundledPreferences: store});

function table(attributes = {}, {inView = false} = {}) {
  const one = new Table();
  for (const [name, value] of Object.entries(attributes)) one.setAttribute(name, value);
  one.closeContextMenu = () => {};
  if (inView) one.closest = () => ({});
  return one;
}

test('Save beside the conditions stands only where the host keeps views', () => {
  for (const [keeps, expected] of [['false', false], ['true', true]]) {
    const one = table({'filter-templates': keeps}, {inView: true});
    one.setFilterFields([{key: 'status', label: 'Status'}]);
    one.set({filterDataDirty: true});
    assert.equal(one.hasUnsavedFilterDataChanges(), expected);
    one.saveCurrentFilterTemplateData();
    assert.equal(one.events.filter(([verb]) => verb === 'template-save').length, expected ? 1 : 0);
    const menu = drawn(one.renderFilterSettingsContextMenu({}));
    assert.equal(menu.includes(one.text('templatesTabText')), expected, 'the tab of the views');
  }
});

test('Reset in the column window brings back the host\'s columns, not the ones it opened with', () => {
  kept.clear();
  const one = table({'preferences-key': 'clients'});
  one.setColumns([{key: 'name', label: 'Name'}, {key: 'city', label: 'City'}]);
  one.setColumnSettings({city: {visible: false}});
  one.emitColumnSettingsChange();
  one._columnSettingsOnOpen = {city: {visible: false}};
  one.events.length = 0;
  (one.resetColumnSettings ?? one.restoreColumnSettingsOnOpen).call(one);
  assert.notEqual(one.getColumnSettings()?.city?.visible, false);
  assert.equal([...kept.values()].some((value) => value.columnSettings), false, 'nor kept in the browser');
  assert.deepEqual(one.events.map(([verb]) => verb), ['column-settings-reset', 'save']);
  assert.equal(one.events[0][1].reason, 'columns');
  assert.deepEqual(one.events[1][1].columnSettings, {});
});

const port = (raise, capabilities = []) => ({version: '1.18.0', capabilities, raise});
const answered = (payload, ids, more = {}) => ({answer: 'applied', sequence: payload.sequence, data: {
  records: ids.map((id) => ({id: String(id), revision: '1'})), columns: [{key: 'title'}], total: 6,
  echo: {page: payload.query.page, per_page: 2, search: payload.query.search, filters: payload.query.filters, sort: []}, ...more}});

// A page may ask the table to let the person's columns go
// (requestColumnSettingsReset): a host that keeps them is told. One that keeps
// none is not asked, and the person is not told of a save nobody asked for
// (View round 18, V1). No button does: the filter window's «Сбросить» did until
// sf-view-table 1.45.16 (table-filter-reset).
test('The columns asked to go by the page: a host that keeps no columns is not asked, and nothing is said', async () => {
  for (const [capabilities, asked] of [[['row-actions', 'saved-views'], []], [['row-actions', 'personal-column-settings'], ['settings.save_personal']]]) {
    const sent = [];
    const view = new DataView();
    connect(view);
    view.setHostPort(port(async (intent, payload) => {
      sent.push([intent, payload]);
      return intent === 'query.change' ? answered(payload, [1], asked.length ? {column_settings: {layers: {personal: {revision: 'r1', columns: {}}}}} : {}) : {answer: 'applied'};
    }, capabilities));
    await settle();
    sent.length = 0;
    const said = [];
    view.notify = (text) => { if (text) said.push(text); };
    await view._onEvent({type: 'sf-view-table-column-settings-reset', detail: {target: 'personal'}, target: {closest: () => view}, currentTarget: null});
    await settle();
    assert.deepEqual(said, [], capabilities.join());
    assert.deepEqual(sent.map(([intent]) => intent), asked, capabilities.join());
    if (asked.length) assert.equal(JSON.stringify(sent[0][1].columnSettings), '{}');
  }
});

test('a save for everyone is refused aloud as before', async () => {
  const view = new DataView();
  connect(view);
  view.setHostPort(port(async (intent, payload) => answered(payload, [1]), ['row-actions']));
  await settle();
  const said = [];
  view.notify = (text) => { if (text) said.push(text); };
  const answer = await view.saveColumnSettings({title: {visible: false}}, {shared: true, base_revision: 'r1'});
  assert.equal(answer.reason, 'capability-not-provided');
  assert.equal(said.length, 1);
});

test('the view clears the person\'s layer at its current revision and reads the columns again', async () => {
  const sent = [];
  const view = new DataView();
  connect(view);
  view.setHostPort(port(async (intent, payload) => {
    sent.push([intent, payload.base_revision, payload.reason]);
    if (intent === 'query.change') return answered(payload, [1], {column_settings: {layers: {personal: {revision: 'r1'}}}});
    return payload.base_revision === 'r1' ? {answer: 'conflict', current_revision: 'r2'} : {answer: 'applied'};
  }, ['personal-column-settings']));
  await settle();
  let forgotten = 0;
  view.table.forgetColumnSettings = () => { forgotten += 1; };
  sent.length = 0;
  const said = [];
  view.notify = (text) => { if (text) said.push(text); };
  await view._onEvent({type: 'sf-view-table-column-settings-reset', detail: {reason: 'columns'}, target: {closest: () => view}, currentTarget: null});
  await settle();
  assert.equal(forgotten, 1);
  assert.deepEqual(sent.map(([intent, revision]) => [intent, revision]),
    [['settings.save_personal', 'r1'], ['settings.save_personal', 'r2'], ['query.change', undefined]]);
  assert.deepEqual(said, []);
});

test('a refused query offers no Retry and says what can help; a failure keeps Retry', async () => {
  for (const [answer, retry] of [[{answer: 'refused', reason: 'search-too-long', message: 'Too long'}, false], [{answer: 'unavailable'}, true]]) {
    const view = new DataView();
    connect(view);
    view.setHostPort(port(async () => answer));
    await settle();
    const context = view.table.emptyContext;
    const one = table();
    one.emptyContext = context;
    const brick = one.emptyBrick('error');
    assert.equal(brick.kind, 'error');
    assert.deepEqual(brick.actions.map(({id}) => id), retry ? ['retry'] : []);
    if (!retry) assert.ok(brick.text, 'a hint in the place of the button');
  }
});

test('a "load more" that did not come loses nothing and asks for the same part again', async () => {
  for (const failed of [{answer: 'unavailable'}, {answer: 'refused', reason: 'busy'}, null]) {
    const pages = [];
    let fail = true;
    const view = new DataView();
    connect(view);
    view.setHostPort(port(async (_intent, payload) => {
      pages.push(payload.query.page);
      if (payload.reason === 'show-more' && fail) {
        if (!failed) throw new TypeError('Failed to fetch');
        return failed;
      }
      return answered(payload, [payload.query.page * 2 - 1, payload.query.page * 2]);
    }));
    await settle();
    await view.changeQuery({page: view.query.page + 1}, 'show-more');
    assert.deepEqual(Array.from(view.records, ({id}) => id), ['1', '2']);
    assert.equal(view.getAttribute('data-state'), 'populated', JSON.stringify(failed));
    assert.equal(view.pagination.state.showMoreBusy, false);
    fail = false;
    await view.changeQuery({page: view.query.page + 1}, 'show-more');
    assert.deepEqual(pages, [1, 2, 2]);
    assert.deepEqual(Array.from(view.records, ({id}) => id), ['1', '2', '3', '4']);
  }
});

test('a link in the phone list opens its record as in a cell', () => {
  const Row = fromSource('src/smart/view-table/js/templates/default.js', 'renderTableTemplate').toString();
  for (const part of ['sf-table-list-title', 'sf-table-list-value']) assert.match(Row, new RegExp(`class="${part}" data-key=`, 'u'));
  const one = table();
  one.contains = () => true;
  const cell = {dataset: {key: 'file'}};
  const link = {closest: (selector) => (/\.sf-table-list-value\[data-key\]/u.test(selector) ? cell : null), getAttribute: () => '/files/7', hasAttribute: () => false};
  one.openReferenceFromCell({target: {closest: () => link}, button: 0, preventDefault() {}}, {id: '7', file: {id: 1}});
  assert.deepEqual(one.events.map(([verb, detail]) => [verb, detail.field, detail.href]), [['reference-open', 'file', '/files/7']]);
});

test('a refused link stays on the list; one that could not be asked is followed', async () => {
  for (const [answer, followed] of [['refused', []], ['unavailable', ['/files/7']], ['applied', []]]) {
    const went = [];
    location.assign = (href) => went.push(href);
    const view = new DataView();
    connect(view);
    view.setHostPort(port(async (intent, payload) => (intent === 'record.open' ? {answer, reason: 'x'} : answered(payload, [1])), ['row-actions']));
    await settle();
    await view._openReference({preventDefault() {}, detail: {recordId: '1', field: 'file', href: '/files/7'}});
    assert.deepEqual(went, followed, answer);
  }
});
