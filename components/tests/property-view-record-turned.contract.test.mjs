import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass, fromSource, handlers} from './fixtures/class-harness.mjs';

// One record's data written into another (sf-view-properties 1.42.14): the card was given
// its next record off the page, or the same number in another collection, and kept what was
// entered; and until the next record's answer came, the one before was drawn, so its Delete,
// its star and its Save acted under the next one's number.
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise((next) => { setTimeout(next, 0); }); };
const made = [];
class Node {
  constructor(tag) { Object.assign(this, {tag, attributes: new Map(), heard: {}, dataset: {}, parts: [], isConnected: false}); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute() {}
  addEventListener(name, listener) { this.heard[name] = listener; }
  append(...parts) { this.parts.push(...parts); }
  prepend(...parts) { this.parts.unshift(...parts); }
  querySelector() { return null; }
  remove() {}
  open() { this.opened = true; }
  close() { if (this.opened) { this.opened = false; this.heard['sf-modal-closed']?.(); } }
}
const frames = [];
const frame = async () => { for (const run of frames.splice(0)) run(); await settle(); };
const Card = cardClass({SaveKeys, CSS: {escape: String}, versionAtLeast: () => true, versionBefore: () => false,
  globalThis: {customElements: {get: () => true}}, requestAnimationFrame: (run) => { frames.push(run); },
  document: {addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [], body: new Node('body'), createElement: (tag) => { const node = new Node(tag); made.push(node); return node; }},
  fieldConditions: () => ({visible: true, enabled: true}), viewLayers: () => ({}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const NAME = {key: 'name', value: ''};
const DOC = {key: 'doc', propertyType: 'file', value: null};
const record = (id, more = {}) => ({record_id: id, revision: '1', actions: ['record.edit', 'record.delete'],
  view: {profiles: [{id: 'a', label: 'a'}, {id: 'b', label: 'b'}], profile: 'a', editable: ['personal'], layers: {}},
  sections: [{key: 's', groups: [{key: 'g', fields: [NAME, DOC]}]}], ...more});
function card(mode = 'edit', {collection = 'orders'} = {}) {
  const one = new Card();
  Object.assign(one, {reads: [], sent: [], waiting: [], children: []});
  for (const quiet of ['_focusAfterRender', '_readShownGroups', '_bindSectionDropTarget', '_focusSwitch', '_requestHostPort']) one[quiet] = () => {};
  one._ensureTags = async () => {};
  one._layerRevision = () => '1';
  one._layerCopy = () => ({});
  Object.defineProperty(one, 'wide', {value: true, writable: true});
  one.setAttribute('mode', mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  if (collection) one.setAttribute('collection', collection);
  Object.assign(one, {record: record(mode === 'create' ? null : 'r1'), view: record('r1').view, sections: record('r1').sections, selectedSection: 's'});
  one.hostPort = {version: '1.25.0', capabilities: ['field-upload', 'field-options', 'view-settings'], raise(intent, payload) {
    if (intent === 'record.load') return new Promise((next) => { one.reads.push({...payload, land: async (answer) => { next(answer ?? {answer: 'applied', record: record(payload.record_id)}); await settle(); }}); });
    one.sent.push({intent, ...payload});
    return new Promise((next) => { one.waiting.push(async (answer) => { next(answer); await settle(); }); });
  }};
  one.toggleAttribute = (name, on) => (on ? one.attributes.set(name, '') : one.attributes.delete(name));
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); one.attributes.set(name, String(value)); one.attributeChangedCallback(name, before, String(value)); };
  if (mode === 'auto') one.editGroup('s', 'g');
  return one;
}
const asked = (one) => one.reads.map(({record_id: id, collection}) => [id, collection]);
const save = async (one) => { one.saveGroup(); await settle(); };
const empty = (one, note) => assert.deepEqual([[...one.changed], one.unsavedFields, one.inputErrors.size, one.uploads.size, one.sent], [[], 0, 0, 0, []], note);
async function awayAndBack(one, changes) {
  one.isConnected = false;
  for (const [name, value] of changes) one.setAttribute(name, value);
  await settle();
  assert.equal(one.reads.length, 0, 'off the page nothing is read');
  one.isConnected = true;
  one.onConnected();
  await settle();
}

test('taken off the page, given another record and put back: nothing of the first one is saved into it', async () => {
  for (const mode of ['edit', 'auto', 'create']) {
    for (const changes of [[['record-id', 'r2']], [['collection', 'products']], [['record-id', 'r2'], ['collection', 'products']]]) {
      if (mode === 'create' && changes.length === 1 && changes[0][0] === 'record-id') changes.unshift(['mode', 'edit']);
      const one = card(mode);
      one.changeField(NAME, 'typed over the first');
      await awayAndBack(one, changes);
      await save(one);
      empty(one, `${mode}: before its answer`);
      assert.deepEqual(asked(one), [[mode === 'create' && one.mode === 'create' ? null : one.recordId, one.collection]], `${mode}: one read`);
      await one.reads[0].land();
      if (one.mode !== 'create') await save(one);
      empty(one, `${mode}: ${JSON.stringify(changes)}`);
    }
  }
});

test('off the page and back with the same record the entries stay', async () => {
  const one = card();
  one.changeField(NAME, 'typed');
  await awayAndBack(one, []);
  await one.reads[0].land();
  assert.deepEqual([...one.changed], [['name', 'typed']]);
});

test('the same number in another collection is another record: read once, and nothing of the first is saved', async () => {
  for (const named of [true, false]) {
    const one = card('edit', {collection: named ? 'orders' : ''});
    if (!named) one.record = record('r1', {collection: 'orders'});
    if (!named) one.setAttribute('collection', 'orders');
    await settle();
    assert.deepEqual(asked(one), [], 'the name the record was read under is no change');
    one.changeField(NAME, 'typed in orders');
    one.setAttribute('collection', 'products');
    await save(one);
    assert.deepEqual(asked(one), [['r1', 'products']]);
    empty(one, 'before its answer');
    await one.reads[0].land();
    await save(one);
    empty(one, 'after it');
    one.setAttribute('collection', 'products');
    await settle();
    assert.equal(one.reads.length, 1, 'the same name again');
  }
});

// 1.42.47: the record read without a collection was shown under the name that came after,
// and Save wrote it there.
test('a collection named for the first time with no record here reads the record in it, once', async () => {
  for (const when of ['on its way', 'refused', 'a new object']) {
    const one = card(when === 'a new object' ? 'create' : 'edit', {collection: ''});
    one.record = null;
    one.sections = [];
    const read = one.load('connected');
    await settle();
    if (when === 'refused') { await one.reads[0].land({answer: 'refused', message: 'No.'}); await read; }
    one.setAttribute('collection', 'products');
    await settle();
    const id = when === 'a new object' ? null : 'r1';
    assert.deepEqual(asked(one), [[id, null], [id, 'products']], when);
    if (when !== 'refused') await one.reads[0].land({answer: 'applied', record: record('r1', {collection: 'orders'})});
    assert.equal(one.record, null, `${when}: the answer read without a collection is not shown`);
    await one.reads[1].land({answer: 'applied', record: record('r1', {collection: 'products'})});
    assert.equal(one.record.collection, 'products', when);
    one.changeField(NAME, 'typed');
    one.setAttribute('collection', 'products');
    await settle();
    assert.deepEqual([one.reads.length, [...one.changed]], [2, [['name', 'typed']]], `${when}: the same name again`);
  }
});

test('the next record on its way and its collection named after: read again in it', async () => {
  const one = card('edit', {collection: ''});
  one.setAttribute('record-id', 'r2');
  await settle();
  one.setAttribute('collection', 'products');
  await settle();
  assert.deepEqual(asked(one), [['r2', null], ['r2', 'products']]);
  await one.reads[0].land();
  assert.equal(one.recordOnItsWay, true, 'the first answer is dropped');
  await one.reads[1].land();
  assert.equal(one.recordOnItsWay, false);
});

test('a collection named where nothing was named before, over a record that is here, reads nothing', async () => {
  const one = card('edit', {collection: ''});
  one.changeField(NAME, 'typed');
  one.setAttribute('collection', 'orders');
  await settle();
  assert.deepEqual([asked(one), [...one.changed]], [[], [['name', 'typed']]]);
});

test('record-id, collection and mode written in one go, in any order: one read of what they are together', async () => {
  const changes = [['record-id', 'r2'], ['collection', 'products'], ['mode', 'edit']];
  for (const order of [changes, changes.toReversed(), [changes[1], changes[0], changes[2]]]) {
    const one = card('create');
    one.changeField(NAME, 'typed');
    for (const [name, value] of order) one.setAttribute(name, value);
    await settle();
    assert.deepEqual(asked(one), [['r2', 'products']]);
    await one.reads[0].land();
    empty(one);
  }
});

test('written apart, the first answer is dropped', async () => {
  const one = card();
  one.setAttribute('record-id', 'r2');
  await settle();
  one.setAttribute('collection', 'products');
  await settle();
  assert.equal(one.reads.length, 2);
  await one.reads[0].land();
  assert.equal(one.recordOnItsWay, true);
  await one.reads[1].land();
  assert.equal(one.recordOnItsWay, false);
});

test('while the next record is on its way, or did not come, the card writes nothing; here, it does', async () => {
  const one = card('auto');
  one.cancelEdit();
  one.setAttribute('record-id', 'r2');
  await settle();
  const acts = async () => {
    one.deleteRecord();
    await settle();
    assert.deepEqual(one.sent, []);
    one.toggleFavourite();
    one.openPanelMenu({});
    one._chooseView('b');
    one.startConfiguringView();
    one.openReference(NAME, {id: 'x'});
    one.editGroup('s', 'g');
    one.changeField(NAME, 'typed');
    one.reportFieldError(NAME, 'not a value');
    one.startFieldUpload(DOC, [{name: 'a.pdf', state: 'process', file: {name: 'a.pdf'}}]);
    one.setReason('why');
    await save(one);
    for (const intent of ['view.save', 'view.reset', 'record.delete', 'group.save', 'record.save']) assert.equal(await one._raise(intent, {}), null);
    empty(one);
    assert.deepEqual([one.editing, one.configuring, one.favourite, one.reasonText || ''], [null, false, false, '']);
    assert.ok(!one.events.some(([name]) => /delete|favourite|^open/u.test(name)));
  };
  await acts();
  await one.reads[0].land({answer: 'unavailable', message: 'No connection'});
  await acts();
  one.load('retry');
  await settle();
  await one.reads[1].land();
  one.editGroup('s', 'g');
  one.changeField(NAME, 'own');
  await save(one);
  assert.deepEqual(one.sent.map(({intent, record_id: id, values}) => [intent, id, values]), [['group.save', 'r2', {name: 'own'}]]);
});

for (const when of ['open', 'closed before its first frame', 'asked']) {
  test(`Delete, ${when}: about the record it was pressed over, and with another one in the card it deletes nothing`, async () => {
    made.length = frames.length = 0;
    const one = card('auto');
    one.cancelEdit();
    one.closePanel = () => { one.closed = true; };
    one.deleteRecord();
    await settle();
    if (when !== 'asked') await one.waiting[0]({answer: 'refused', reason: 'confirm_required', confirm: {digest: 'd', summary: ''}});
    const [modal] = made.filter(({tag}) => tag === 'sf-modal');
    if (when === 'open') await frame();
    one.setAttribute('record-id', 'r2');
    await settle();
    await one.reads[0].land();
    await frame();
    if (when === 'asked') await one.waiting[0]({answer: 'applied'});
    const question = made.find(({tag}) => tag === 'sf-confirm');
    question?.heard['sf-confirm-answer']?.({target: question, detail: {accepted: true}, preventDefault() {}});
    await settle();
    assert.deepEqual(one.sent.map(({intent, record_id: id}) => [intent, id]), [['record.delete', 'r1']], when);
    assert.ok(!modal?.opened, `${when}: the question is closed`);
    assert.ok(!one.closed, `${when}: the next record stays open`);
  });
}

test('what does nothing yet does not seem to: inert while the record is on its way', () => {
  const template = readFileSync(new URL('../src/smart/view-properties/js/templates/default.js', import.meta.url), 'utf8');
  assert.match(template, /class="sf-property-view-layout"\s+\?inert=\$\{context\.recordOnItsWay\}/u);
  for (const action of ['delete', 'menu', 'favourite']) assert.match(template, new RegExp(`data-action="${action}"\\s+\\?inert=\\$\\{context\\.recordOnItsWay\\}`, 'u'), action);
});

test('a view chosen, made, renamed or deleted in the arranging bar over the record before does not stop the next one', async () => {
  for (const [event, detail] of [['select', {id: 'b'}], ['create', {label: 'New', shared: false}], ['rename', {id: 'a', label: 'New'}], ['delete', {id: 'a'}]]) {
    const one = card('auto');
    one.cancelEdit();
    one.canDeleteViewProfile = () => true;
    one.startConfiguringView();
    assert.equal(one.configuring, true);
    one.setAttribute('record-id', 'r2');
    await settle();
    const bar = fromSource('src/smart/view-properties/js/templates/default.js', 'renderConfigureBar')({component: one, canConfigureView: true, configuring: true,
      editableLayers: ['personal'], viewProfiles: one.viewProfiles, viewProfile: one.viewProfile, canDeleteViewProfile: () => true});
    const heard = handlers(bar, `sf-profile-picker-${event}`, '');
    assert.equal(heard.length, 1, event);
    const press = () => heard[0]({detail});
    press();
    await settle();
    assert.deepEqual(one.sent, [], event);
    await one.reads[0].land();
    assert.deepEqual([one.record.record_id, one.recordOnItsWay, one.getAttribute('data-state')], ['r2', false, 'ready'], event);
    press();
    await settle();
    assert.deepEqual(one.sent.map(({intent, record_id: id}) => [intent, id]), [[event === 'select' ? 'view.profile' : `view.${event}`, 'r2']], `${event}: here, it does`);
  }
});

test('a view the page chose while a record was on its way, refused by the host: the record is read again', async () => {
  for (const refusal of [{answer: 'refused', message: 'Not this view.'}, {answer: 'unavailable'}]) {
    const one = card('auto');
    one.setAttribute('record-id', 'r2');
    await settle();
    one.selectViewProfile('b');
    await settle();
    await one.reads[0].land();
    assert.equal(one.recordOnItsWay, true, 'the answer of the read gave way to the choice');
    await one.waiting[0](refusal);
    assert.deepEqual(asked(one), [['r2', 'orders'], ['r2', 'orders']], refusal.answer);
    await one.reads[1].land();
    assert.deepEqual([one.recordOnItsWay, one.record.record_id], [false, 'r2'], refusal.answer);
  }
});

// Chrome says the last change of a field typed in as the render takes it off the page,
// and by then the next record may be here (sf-view-properties 1.42.16).
test('a name typed in the arranging for one record is not written into the arrangement of the next', async () => {
  const draw = (name) => fromSource('src/smart/view-properties/js/templates/default.js', name, {keyed: (_key, one) => one});
  const [settings, views] = [draw('renderFieldSettings'), draw('renderViewProfiles')];
  const drawnBy = (one) => {
    const context = {component: one, entriesKey: one.entriesKey, viewProfiles: one.viewProfiles, canDeleteViewProfile: () => true};
    return [handlers(settings(context, NAME, 'name'), 'change', '').slice(0, 2), handlers(views(context), 'change', '').slice(0, 1)].flat();
  };
  const typed = {target: {value: 'typed for the first'}, detail: {}};
  const one = card('auto');
  one.cancelEdit();
  one._layerCopy = () => ({fields: {}, sections: {}, groups: {}});
  assert.equal(one.startConfiguringView(), true);
  const before = drawnBy(one);
  assert.equal(before.length, 3, 'the label, the hint and the name of a view');
  one.setAttribute('collection', 'products');
  await settle();
  for (const say of before) say(typed);
  await one.reads[0].land();
  assert.equal(one.configuring, true, 'the arranging goes on over the next record');
  for (const say of before) say(typed);
  await settle();
  assert.deepEqual([one.sent, one.layerDraft.fields], [[], {}]);
  drawnBy(one)[0](typed);
  await settle();
  assert.deepEqual(one.sent.map(({intent, collection, view}) => [intent, collection, view.fields.name.label]), [['view.save', 'products', 'typed for the first']]);
});

// The page hears of the record just made and turns the card at once (sf-view-properties
// 1.42.32). The card went back to the new number, in the collection the page had chosen,
// and the next Save wrote what was typed meanwhile into whatever has that number there.
const makes = async ({turn, typed = false, given, collection = 'orders', before = () => {}}) => {
  const one = card('create', {collection});
  const heard = [];
  one.dispatchEvent = (event) => { if (event.type === 'sf-view-properties-created') { heard.push(event.detail.record_id); turn?.(one); } return true; };
  one.changeField(NAME, 'sent');
  one.saveGroup();
  await settle();
  if (typed) one.changeField(NAME, 'sent and more');
  await before(one);
  await one.waiting.shift()(given ?? {answer: 'applied', record_id: 'new1'});
  return {one, heard};
};
const write = (values) => (one) => { for (const [name, value] of Object.entries(values)) one.setAttribute(name, value); };
const ANSWERS = {'the number alone': undefined, 'the record': {answer: 'applied', record_id: 'new1', record: record('new1', {collection: 'orders'})}};
for (const typed of [true, false]) for (const [what, given] of Object.entries(ANSWERS)) {
  const how = `${typed ? 'typed on' : 'nothing typed'}, answered with ${what}`;
  test(`the page turns the card to another record on hearing of the new one: it stays there (${how})`, async () => {
    for (const [values, id, collection] of [
      [{mode: 'auto', 'record-id': 'r7'}, 'r7', 'orders'],
      [{mode: 'edit', collection: 'products', 'record-id': 'p5'}, 'p5', 'products'],
    ]) {
      const {one, heard} = await makes({turn: write(values), typed, given});
      assert.deepEqual([heard, one.recordId, one.collection], [['new1'], id, collection]);
      assert.deepEqual(asked(one), [[id, collection]], 'only the record the page chose is read');
      empty(Object.assign(one, {sent: []}), 'nothing typed goes over');
      await one.reads[0].land();
      assert.equal(one.record.record_id, id);
      if (one.mode === 'auto') one.editGroup('s', 'g');
      one.changeField(NAME, 'its own');
      await save(one);
      assert.deepEqual(one.sent.map(({record_id: number, collection: where, values: sent}) => [number, where, sent]), [[id, collection, {name: 'its own'}]]);
    }
  });

  test(`the page takes another collection on hearing of the new record: nothing is saved there under its number (${how})`, async () => {
    const {one} = await makes({turn: write({collection: 'products'}), typed, given});
    assert.deepEqual([one.collection, one.mode, one.recordId], ['products', 'create', '']);
    await one.reads[0].land();
    one.sent = [];
    one.changeField(NAME, 'a product');
    await save(one);
    assert.deepEqual(one.sent.map(({intent, collection}) => [intent, collection]), [['record.create', 'products']]);
  });
}

test('the page writes the number of the new record itself, or names the collection for the first time: the card goes on', async () => {
  const number = {mode: 'auto', 'record-id': 'new1'};
  for (const [collection, values] of [['orders', number], ['', {collection: 'orders'}], ['', {collection: 'orders', ...number}], ['', {...number, collection: 'orders'}]]) {
    const {one} = await makes({turn: write(values), typed: true, collection});
    assert.deepEqual([one.recordId, one.collection, Object.fromEntries(one.changed)], ['new1', 'orders', {name: 'sent and more'}], JSON.stringify(values));
    await one.reads.at(-1).land();
    one.sent = [];
    await save(one);
    assert.deepEqual(one.sent.map(({intent, record_id: id, collection: where}) => [intent, id, where]), [['record.save', 'new1', 'orders']]);
  }
});

test('a create refused is not heard of: the card stays a create with what was typed', async () => {
  const {one, heard} = await makes({turn: write({collection: 'products', 'record-id': 'p5'}), typed: true, given: {answer: 'refused', message: 'No.'}});
  assert.deepEqual([heard, one.mode, one.recordId, one.collection, Object.fromEntries(one.changed)], [[], 'create', '', 'orders', {name: 'sent and more'}]);
  assert.deepEqual(asked(one), []);
});

test('the answer of a create after the card was turned or taken off the page turns nothing', async () => {
  const other = await makes({turn: write({'record-id': 'p5'}), typed: true, before: async (one) => { write({mode: 'auto', collection: 'products', 'record-id': 'r7'})(one); await settle(); }});
  assert.deepEqual([other.heard, other.one.recordId, other.one.collection, asked(other.one)], [[], 'r7', 'products', [['r7', 'products']]]);
  empty(Object.assign(other.one, {sent: []}), 'turned');
  const gone = await makes({turn: write({collection: 'products', 'record-id': 'p5'}), typed: true, before: (one) => { one.isConnected = false; }});
  assert.deepEqual([gone.heard, gone.one.recordId, gone.one.collection, gone.one.mode, asked(gone.one)], [[], '', 'orders', 'create', []]);
  assert.deepEqual(gone.one.sent.map(({intent}) => intent), ['record.create'], 'nothing goes out from off the page');
});
