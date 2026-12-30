import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';

// The client key of a save (simai.property-view-port 1.24.0; Larena T-039;
// backend data standard D15): one press of Save or Create is named by one
// client key, 32 lowercase hex digits, sent as client_key on record.create,
// record.save and group.save. The same values pressed again while the outcome
// is unknown reuse it; an answer that says what happened, or any change of what
// is sent, makes the next one new. A press while the same save is on its way
// sends nothing (the busy guard). The life cycle runs here on js/client-key.js
// itself; the wiring is read from index.js.
//
// This package's copy of sf-view-properties (1.41.0) took the client key from
// the View set's sf-view-properties 1.40.0 (View 1.28.0, view-bd27b4d12d83):
// js/client-key.js was View's file unchanged (since 1.42.38 a create has no clock,
// as in View's 1.42.0; the other saves keep theirs), and this test is View's
// tests/property-view-save-client-key.contract.test.mjs with one more case
// (the create's mode before record-id). The behaviour on the built bytes, by
// real presses, is tests/browser/property-view-save-client-key.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const view = read('src/smart/view-properties/index.js');
const {CLIENT_KEY_INTENTS, CLIENT_KEY_PATTERN, SAVE_PENDING_HOLD, SaveKeys, clientKeyFingerprint, newClientKey} = await import(
  pathToFileURL(resolve(root, 'src/smart/view-properties/js/client-key.js')).href);

const group = (values, extra = {}) => ({record_id: 'r-1', collection: 'clients', section: 'main', group: 'about', values, revision: '8', ...extra});
const record = (values, extra = {}) => ({record_id: 'r-1', collection: 'clients', values, revision: '8', ...extra});
const create = (values) => ({collection: 'clients', values});

test('a client key is 32 lowercase hex digits from the random source', () => {
  const ids = new Set();
  for (let index = 0; index < 200; index += 1) {
    const id = newClientKey();
    assert.match(id, CLIENT_KEY_PATTERN);
    assert.match(id, /^[0-9a-f]{32}$/u);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
  assert.deepEqual([...CLIENT_KEY_INTENTS], ['record.create', 'record.save', 'group.save']);
  assert.throws(() => newClientKey(null), /getRandomValues/u);
  // The bytes are the random source's, printed in order.
  const fixed = {getRandomValues: (bytes) => bytes.fill(171)};
  assert.equal(newClientKey(fixed), 'ab'.repeat(16));
});

for (const [intent, payload] of [['record.create', create], ['record.save', record], ['group.save', group]]) {
  test(`${intent}: the same values after a lost answer have the same client key`, () => {
    const keys = new SaveKeys();
    const first = keys.take(intent, payload({title: 'A'}));
    // The host threw, answered unavailable, or the answer was dropped as late.
    keys.settle(first, {answer: 'unavailable', reason: 'host-threw'});
    assert.equal(keys.take(intent, payload({title: 'A'})), first);
    keys.settle(first, null);
    assert.equal(keys.take(intent, payload({title: 'A'})), first);
    keys.settle(first, {answer: 'unavailable', reason: 'network'});
    assert.equal(keys.take(intent, payload({title: 'A'})), first);
  });

  test(`${intent}: changed values have a new client key`, () => {
    const keys = new SaveKeys();
    const first = keys.take(intent, payload({title: 'A'}));
    keys.settle(first, {answer: 'unavailable'});
    const second = keys.take(intent, payload({title: 'B'}));
    assert.notEqual(second, first);
    assert.match(second, CLIENT_KEY_PATTERN);
    // forget() is what a change of a value calls: A -> B -> A is new too.
    keys.forget();
    assert.notEqual(keys.take(intent, payload({title: 'B'})), second);
  });

  test(`${intent}: an answer that says what happened ends the client key`, () => {
    for (const answer of ['applied', 'conflict', 'refused']) {
      const keys = new SaveKeys();
      const first = keys.take(intent, payload({title: 'A'}));
      keys.settle(first, {answer});
      assert.equal(keys.open, null, answer);
      assert.notEqual(keys.take(intent, payload({title: 'A'})), first, answer);
    }
  });

  test(`${intent}: a press of the same save while it is on its way is held back`, () => {
    let clock = 1000;
    const keys = new SaveKeys({now: () => clock});
    assert.equal(keys.pending(intent, payload({title: 'A'})), false);
    const done = keys.begin(intent, {...payload({title: 'A'}), client_key: 'f'.repeat(32)});
    // The client key, the revision and a confirmation are not part of the save.
    assert.equal(keys.pending(intent, payload({title: 'A'})), true);
    assert.equal(keys.pending(intent, {...payload({title: 'A'}), revision: '9', confirm: 'digest'}), true);
    // Another save is not held back.
    assert.equal(keys.pending(intent, payload({title: 'B'})), false);
    // A host that never answers holds the press of a save no longer than the hold; a
    // create, which no revision stops, until it is let go of.
    clock += SAVE_PENDING_HOLD - 1;
    assert.equal(keys.pending(intent, payload({title: 'A'})), true);
    clock += 1;
    assert.equal(keys.pending(intent, payload({title: 'A'})), intent === 'record.create');
    assert.equal(keys.creating, intent === 'record.create');
    clock = 1000;
    done();
    assert.equal(keys.pending(intent, payload({title: 'A'})), false);
  });
}

test('the hold is 10 seconds, and an older save ending does not free a newer one', () => {
  assert.equal(SAVE_PENDING_HOLD, 10000);
  const keys = new SaveKeys({now: () => 0});
  const first = keys.begin('group.save', group({a: 1}));
  keys.begin('group.save', group({a: 2}));
  first();
  assert.equal(keys.pending('group.save', group({a: 2})), true);
});

test('the order of keys is not a change; the place, the intent and the reason are', () => {
  assert.equal(clientKeyFingerprint('group.save', group({a: 1, b: {c: 2, d: 3}})), clientKeyFingerprint('group.save', group({b: {d: 3, c: 2}, a: 1})));
  assert.notEqual(clientKeyFingerprint('group.save', group({a: 1})), clientKeyFingerprint('group.save', group({a: 1}, {group: 'terms'})));
  assert.notEqual(clientKeyFingerprint('group.save', group({a: 1})), clientKeyFingerprint('group.save', group({a: 1}, {record_id: 'r-2'})));
  assert.notEqual(clientKeyFingerprint('record.save', record({a: 1})), clientKeyFingerprint('record.save', record({a: 1}, {reason: 'договор'})));
  assert.notEqual(clientKeyFingerprint('record.save', record({a: 1})), clientKeyFingerprint('group.save', record({a: 1})));
});

test('the revision and the confirmation do not identify a client key', () => {
  const keys = new SaveKeys();
  const first = keys.take('record.save', record({title: 'A'}));
  keys.settle(first, {answer: 'unavailable'});
  assert.equal(keys.take('record.save', record({title: 'A'}, {revision: '9', confirm: 'digest-1'})), first);
  assert.equal(clientKeyFingerprint('record.save', record({a: 1}, {client_key: 'x'})), clientKeyFingerprint('record.save', record({a: 1})));
});

test('an answer to another client key leaves the open one', () => {
  const keys = new SaveKeys();
  const first = keys.take('group.save', group({title: 'A'}));
  keys.settle('0'.repeat(32), {answer: 'applied'});
  assert.equal(keys.open, first);
});

test('the card sends client_key on the three saves, from port 1.24.0 only, and holds a press of a save on its way', () => {
  assert.match(view, /import \{SaveKeys\} from "\.\/js\/client-key\.js";/u);
  assert.doesNotMatch(view, /attempt/iu);
  assert.match(view, /const SUPPORTED_PORT_VERSIONS = \[[^\]]*"1\.23\.0", "1\.24\.0", "1\.25\.0"\];/u);
  const helper = view.slice(view.indexOf('    _withClientKey(intent, payload) {'), view.indexOf('    saveGroup(options'));
  assert.match(helper, /if \(!versionAtLeast\(this\.hostPort\?\.version, "1\.24\.0"\)\) return \{payload, clientKey: null\};/u);
  assert.match(helper, /return \{payload: \{\.\.\.payload, client_key: clientKey\}, clientKey\};/u);
  assert.match(helper, /async _raiseSave\(intent, payload, options\) \{\n\s+const done = this\.saveKeys\.begin\(intent, payload\);\n[^\n]*\n\s+try \{\n\s+return await this\._raise\(intent, payload, options\);\n\s+\} finally \{\n\s+done\(\);/u);
  const saveGroup = view.slice(view.indexOf('    async _saveGroup('), view.indexOf('    async _saveAll('));
  // The guard comes before the epoch moves: a held press must not make the
  // answer on its way stale.
  assert.match(saveGroup, /if \(this\.saveKeys\.pending\("group\.save", request\)\) return null;\n\s+this\.confirmation = null;\n\s+const epoch = \+\+this\.epoch;\n\s+const \{payload, clientKey\} = this\._withClientKey\("group\.save", request\);/u);
  assert.match(saveGroup, /await this\._raiseSave\("group\.save", payload,[^\n]*\n\s+if \(clientKey\) this\.saveKeys\.settle\(clientKey, answer\);/u);
  const saveAll = view.slice(view.indexOf('    async _saveAll('), view.indexOf('    _askedToConfirm('));
  assert.match(saveAll, /const intent = creating \? "record\.create" : "record\.save";/u);
  assert.match(saveAll, /if \(this\.saveKeys\.pending\(intent, creating \? this\._createSent \?\? request : request\)\) return null;\n\s+if \(creating\) this\._createSent = request;\n\s+this\.confirmation = null;\n\s+const epoch = \+\+this\.epoch;\n\s+const \{payload, clientKey\} = this\._withClientKey\(intent, request\);/u);
  assert.match(saveAll, /await this\._raiseSave\(intent, payload,[^\n]*\n\s+if \(clientKey\) this\.saveKeys\.settle\(clientKey, answer\);/u);
  const change = view.slice(view.indexOf('    changeField(field, value) {'), view.indexOf('    _clearInputs() {'));
  assert.match(change, /this\.saveKeys\.forget\(\);/u);
});

test('the manifest and the component accept 1.24.0', () => {
  const component = JSON.parse(read('src/smart/view-properties/component.json'));
  const manifest = JSON.parse(read('src/smart/view-properties/smart.manifest.json'));
  assert.ok(component['x-port'].supports.includes('1.24.0'));
  assert.ok(manifest.composition.declarative.host_port.supported_versions.includes('1.24.0'));
  assert.ok(manifest.provenance.source_artifacts.some(({path}) => path === 'src/smart/view-properties/js/client-key.js'));
  assert.ok(!manifest.provenance.source_artifacts.some(({path}) => /attempt/u.test(path)));
});

test('after a create the mode goes before record-id, so the read that follows is not a create', () => {
  const saveAll = view.slice(view.indexOf('    async _saveAll('), view.indexOf('    _askedToConfirm('));
  assert.match(saveAll, /this\.setAttribute\("mode", left\.size \|\| this\._filesComing\.length \|\| this\._refusedSince \? "edit" : "auto"\);\n\s+this\.setAttribute\("record-id", String\(id\)\);/u);
});
