import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {warnOfAnswer} from '../src/smart/view/js/answer-warning.js';
import {DataView, connect, json, tick} from './fixtures/view-harness.mjs';

// simai.dataview-port 1.19.0 and simai.property-view-port 1.25.0 (group build
// 41), accepted by sf-view 1.48.1 and sf-view-properties 1.42.1 ahead of the
// pair. Both let a host answer a write `applied` with message_status "warning":
// done, something is left to do. The sentence is a warning of the page's
// notification area and stays until closed. A host on any earlier edition sees
// and is sent what it was. After the View set's view-answer-warning and
// view-dataview-1-19; by real presses: tests/browser/answer-warning.browser.mjs.
const read = (path) => readFileSync(new URL(`../src/smart/${path}`, import.meta.url), 'utf8');
const versionsOf = (folder) => JSON.parse(read(`${folder}/index.js`).match(/const SUPPORTED_PORT_VERSIONS = (\[[^\]]+\]);/u)[1]);
const VERSIONS = versionsOf('view');
const CARD_VERSIONS = versionsOf('view-properties');
const TODO = 'Page file access was not updated. Update it with: php artisan larena:pages:access --site=main';
const APPLIED = {answer: 'applied', message: ` ${TODO} `, message_status: 'warning'};
const CAPABILITIES = ['row-actions', 'saved-views', 'shared-saved-views', 'shared-column-settings', 'personal-column-settings', 'bulk-under-filter',
  'tree', 'tree-move', 'create-record', 'row-reorder', 'inline-edit'];
// Every write this copy of sf-view raises, and every one of the card's.
const WRITES = ['record.open', 'record.mutate', 'bulk.apply_selected', 'bulk.apply_under_filter', 'settings.save_personal', 'settings.save_shared',
  'view.open', 'view.save', 'view.delete', 'view.create_record', 'view.save_shared', 'list.open', 'node.move', 'record.set', 'record.reorder'];
const CARD_WRITES = ['group.save', 'record.save', 'record.create', 'record.delete', 'field.upload', 'record.open', 'view.save', 'view.reset', 'view.profile',
  'view.create', 'view.rename', 'view.delete'];
const READS = ['query.change', 'query.count', 'tree.expand', 'node.targets', 'record.load', 'group.load', 'field.options'];
const said = [];
const closed = [];
globalThis.SF = {notify: (options) => { said.push(options); return {id: `n${said.length}`, close: () => closed.push(options.title)}; }};
test.beforeEach(() => { said.length = 0; closed.length = 0; });
const warning = (source, title = TODO) => ({status: 'warning', title, duration: 0, source});

async function viewOf(answer, version = '1.19.0') {
  const view = new DataView();
  connect(view);
  const heard = [];
  const sent = [];
  view.addEventListener('sf-view-answer', (event) => heard.push(event.detail));
  view.setHostPort({version, capabilities: CAPABILITIES,
    raise: async (intent, payload) => {
      sent.push([intent, JSON.parse(JSON.stringify(payload))]);
      return intent === 'query.change'
        ? {...APPLIED, sequence: payload.sequence, data: {records: [{id: '7', actions: ['view']}], columns: [{key: 'title'}], total: 1}} : answer(payload, intent);
    }});
  await tick(); await tick();
  assert.deepEqual(said, [], 'the read that opened the list says nothing');
  heard.length = 0;
  return {view, heard, sent};
}

// The card's own _raise, over a card without a page.
const card = (answer, version = '1.25.0') => {
  const source = read('view-properties/index.js');
  const at = source.indexOf('    async _raise(intent, payload,');
  assert.ok(at > 0);
  const Card = new Function('warnOfAnswer', 'copy', 'pageText', 'PROPERTY_VIEW_TEXT', `return class {\n${source.slice(at, source.indexOf('\n    }\n', at) + 6)}\n}`)(
    warnOfAnswer, structuredClone, (_pack, key) => key, {});
  const one = Object.assign(new Card(), {isConnected: true, _setState() {}});
  one.hostPort = {version, raise: async () => answer(one)};
  return one;
};

test('the list: every write says it, once, and the page still gets the whole answer', async () => {
  const {view, heard} = await viewOf(() => APPLIED);
  for (const intent of WRITES) {
    said.length = 0; heard.length = 0;
    await view._raise(intent, {});
    assert.deepEqual(said, [warning('sf-view')], intent);
    const told = heard.find((one) => one.intent === intent);
    assert.deepEqual([told.answer, told.message, told.message_status], ['applied', APPLIED.message, 'warning'], intent);
  }
});

test('the record card: every write says it, once', async () => {
  for (const intent of CARD_WRITES) {
    said.length = 0;
    await card(() => APPLIED)._raise(intent, {});
    assert.deepEqual(said, [warning('sf-view-properties')], intent);
  }
});

test('the lists above hold every intent the two components raise', () => {
  for (const [folder, writes] of [['view', WRITES], ['view-properties', CARD_WRITES]]) {
    const raised = [...read(`${folder}/index.js`).matchAll(/"((?:record|view|list|node|bulk|settings|group|field|tree|query|filter)\.[a-z_]+)"/gu)].map((one) => one[1]);
    const unknown = [...new Set(raised)].filter((intent) => !writes.includes(intent) && !READS.includes(intent) && intent !== 'record.edit');
    assert.deepEqual(unknown, [], folder);
    // sf-view 1.48.3 has one more call, named here: the read before a save of
    // the columns, of which nothing is said (query.change is in READS).
    const calls = [...read(`${folder}/index.js`).matchAll(/hostPort\.raise\([^\n]*/gu)].map((one) => one[0]);
    const late = calls.filter((call) => /^hostPort\.raise\("query\.change", .*reason: "settings-late"/u.test(call));
    assert.deepEqual([calls.length - late.length, late.length], [1, folder === 'view' ? 1 : 0], `${folder}: one way to the host`);
  }
});

test('every earlier edition of the list port: the same payloads as 1.19.0, and an applied message is not shown', async () => {
  assert.deepEqual(VERSIONS, Array.from({length: 21}, (_, minor) => `1.${minor}.0`));
  const act = async (version) => {
    said.length = 0;
    const {view, sent} = await viewOf(() => ({answer: 'applied', message: TODO}), version);
    for (const intent of WRITES) await view._raise(intent, {id: '7'});
    assert.deepEqual(said, [], version);
    return sent;
  };
  const now = await act('1.19.0');
  assert.ok(now.length > WRITES.length);
  for (const version of VERSIONS.slice(0, VERSIONS.indexOf('1.19.0'))) assert.deepEqual(await act(version), now, version);
});

test('every earlier edition of the card port: an applied message is not shown', async () => {
  assert.deepEqual(CARD_VERSIONS.slice(-2), ['1.24.0', '1.25.0']);
  for (const version of CARD_VERSIONS) {
    for (const intent of CARD_WRITES) assert.equal((await card(() => ({answer: 'applied', message: TODO}), version)._raise(intent, {})).answer, 'applied');
    assert.deepEqual(said, [], version);
  }
});

test('with another word, without a sentence or with another outcome: nothing', async () => {
  for (const answer of [{...APPLIED, message_status: 'success'}, {...APPLIED, message_status: 'Warning'}, {...APPLIED, message_status: true},
    {...APPLIED, message: '  '}, {...APPLIED, message: undefined}, {...APPLIED, message: {text: TODO}}]) {
    const {view} = await viewOf(() => answer);
    await view._raise('record.mutate', {});
    await card(() => answer)._raise('record.save', {});
    assert.deepEqual(said, [], JSON.stringify(answer));
  }
  for (const outcome of ['refused', 'conflict', 'unavailable']) assert.equal(warnOfAnswer('record.mutate', {...APPLIED, answer: outcome}, 'sf-view'), null, outcome);
  for (const intent of READS) assert.equal(warnOfAnswer(intent, APPLIED, 'sf-view'), null, intent);
  assert.deepEqual(said, []);
});

test('two in a row: both are said, and the view\'s own messages take neither away', async () => {
  const words = ['First', 'Second'];
  const {view} = await viewOf(() => ({...APPLIED, message: words.shift()}));
  await view._raise('record.mutate', {});
  await view._raise('record.mutate', {});
  view.notify('');
  assert.deepEqual(said.map(({title}) => title), ['First', 'Second']);
  assert.deepEqual(closed, []);
  // No key is given: SF.notify counts the same sentence up by itself.
  assert.ok(said.every((one) => !('key' in one)));
});

test('the person left before the answer: a write already done is still told of', async () => {
  const {view, heard} = await viewOf(() => { view.isConnected = false; return APPLIED; });
  assert.equal(await view._raise('record.mutate', {}), null);
  assert.deepEqual([said, heard], [[warning('sf-view')], []]);
  said.length = 0;
  assert.equal(await card((one) => { one.isConnected = false; return APPLIED; })._raise('record.save', {}), null);
  assert.deepEqual(said, [warning('sf-view-properties')]);
});

test('after a confirmation it is said once, by the write that was done', async () => {
  const {view} = await viewOf((payload) => (payload.confirm ? APPLIED
    : {answer: 'refused', reason: 'confirm_required', message: TODO, message_status: 'warning', data: {confirm: {digest: 'd', summary: 'Sure?'}}}));
  view._ensureElements = async () => {};
  view._dialog = async () => true;
  await view._raise('record.mutate', {});
  assert.deepEqual(said, [warning('sf-view')]);
});

test('a page without SF.notify does not break', () => {
  const {notify} = globalThis.SF;
  delete globalThis.SF.notify;
  assert.equal(warnOfAnswer('record.mutate', APPLIED, 'sf-view'), null);
  globalThis.SF.notify = notify;
});

test('this copy has no saved filters: filter.default is never raised', () => {
  for (const path of ['view/index.js', 'view/js/tree.js', 'view-table/index.js']) assert.doesNotMatch(read(path), /filter\.default/u, path);
});

test('both editions are in the code, component.json and the manifest; the declared contracts stay', () => {
  for (const [folder, versions, declared, version] of [['view', VERSIONS, '1.15.0', '1.49.11'], ['view-properties', CARD_VERSIONS, '1.18.0', '1.42.31']]) {
    const component = json(`src/smart/${folder}/component.json`);
    const manifest = json(`src/smart/${folder}/smart.manifest.json`);
    assert.deepEqual(component['x-port'].supports, versions, folder);
    assert.deepEqual(manifest.composition.declarative.host_port.supported_versions, versions, folder);
    assert.equal(manifest.composition.declarative.host_port.version, declared, folder);
    for (const list of [component['x-registry'].compatibility.migrations, manifest.compatibility.migrations]) {
      assert.ok(list.some((one) => one.to === version), folder);
    }
  }
});
