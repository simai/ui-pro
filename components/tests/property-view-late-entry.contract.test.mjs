import assert from 'node:assert/strict';
import test from 'node:test';
import * as decimal from '../src/smart/view-properties/js/decimal.js';
import * as money from '../src/smart/view-properties/js/money.js';
import * as requisites from '../src/smart/view-properties/js/requisites.js';
import * as rows from '../src/smart/view-properties/js/rows.js';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass, drawn, fromSource, handlers} from './fixtures/class-harness.mjs';

// A field gives its value once more as it leaves the page (sf-view-properties 1.42.12).
// The card had turned to another record by then, and the value stood there as unsaved;
// «⋯» asked about it with no group to ask in, and nothing happened. A field writes for
// the record and the edit it was drawn for, whenever its value comes.
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise((next) => { setTimeout(next, 0); }); };
const folder = 'src/smart/view-properties/js';
const Card = cardClass({SaveKeys, CSS: {escape: String}, document: {querySelectorAll: () => []}, versionAtLeast: () => true,
  fieldConditions: () => ({visible: true, enabled: true}), viewLayers: () => ({}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const VIEWS = ['a', 'b'].map((id) => ({id, label: id}));
const record = (id = 'r1', profile = 'a', groups = ['g', 'h']) => ({record_id: id, revision: '1', actions: ['record.edit'],
  view: {profiles: VIEWS, profile, editable: ['personal'], layers: {}},
  sections: [{key: 's', groups: groups.map((key) => ({key, fields: key === 'g' ? [{key: 'name', value: ''}, {key: 'doc', propertyType: 'file', value: null}] : [{key: 'city', value: ''}]}))},
    {key: 't', groups: [{key: 'k', fields: []}]}]});
function card(mode = 'auto') {
  const one = new Card();
  Object.assign(one, {waiting: [], sent: [], children: [], loads: []});
  for (const quiet of ['_focusAfterRender', '_readShownGroups', '_bindSectionDropTarget', '_focusSwitch']) one[quiet] = () => {};
  one._layerRevision = () => '1';
  one._layerCopy = () => ({});
  Object.defineProperty(one, 'wide', {value: true, writable: true});
  one.setAttribute('mode', mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  Object.assign(one, {record: record(), sections: record().sections, view: record().view, selectedSection: 's'});
  one.hostPort = {version: '1.25.0', capabilities: ['field-upload', 'field-options', 'view-settings'], raise(intent, payload) {
    if (intent === 'record.load') return new Promise((next) => { one.loads.push(() => next({answer: 'applied', record: record(payload.record_id)})); });
    if (intent === 'field.options') return new Promise(() => {});
    one.sent.push({intent, ...payload});
    return new Promise((next) => { one.waiting.push(next); });
  }};
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); one.attributes.set(name, String(value)); one.attributeChangedCallback(name, before, String(value)); };
  if (mode === 'auto') one.editGroup('s', 'g');
  return one;
}
const turnTo = (one, id) => one.setAttribute('record-id', id);
const arrive = async (one) => { await settle(); one.loads.at(-1)(); await settle(); };
const NAME = {key: 'name', value: ''};
const DOC = {key: 'doc', propertyType: 'file', value: null};
// What the field's control is given to write with, as it is drawn now.
function pen(one, field = NAME) {
  let host = null;
  fromSource(`${folder}/field-value.js`, 'renderFieldValue', {renderSetField: () => null, renderEditField: (_field, _value, given) => { host = given; return 'control'; }})(
    {component: one, changed: one.changed, canUploadFiles: true, canPickRecords: true}, field, true);
  return host;
}
const SENDS = {
  value: (host) => host.setFieldValue(NAME, 'typed'),
  error: (host) => host.setFieldError(NAME, 'not a value'),
  file: (host) => void host.startFieldUpload(DOC, [{name: 'a.pdf', state: 'process', file: {name: 'a.pdf'}}]),
  search: (host) => host.setFieldOptionSearch(NAME, 'typed'),
  options: (host) => void host.loadFieldOptions(NAME, {search: 'typed'}),
};
const held = (one) => ({changed: [...one.changed], errors: [...one.inputErrors], uploads: [...one.uploads.keys()], unsaved: one.unsavedFields,
  search: one.getFieldOptionSearch(NAME), options: [...one.optionPages.keys()], sent: one.sent.length});
const NONE = {changed: [], errors: [], uploads: [], unsaved: 0, search: '', options: [], sent: 0};

for (const [what, send] of Object.entries(SENDS)) {
  test(`${what}: a field of the record before writes nothing into the next one, nor into the same one opened again`, async () => {
    for (const mode of ['auto', 'edit']) {
      const one = card(mode);
      const first = pen(one);
      turnTo(one, 'r2');
      send(first);
      assert.deepEqual(held(one), NONE, `${mode}: before the next record came`);
      // Its fields may be drawn once more meanwhile, under the next record's number.
      send(pen(one));
      assert.deepEqual(held(one), NONE, `${mode}: drawn while the next one is on its way`);
      await arrive(one);
      send(first);
      assert.deepEqual(held(one), NONE, `${mode}: r2`);
      const second = pen(one);
      turnTo(one, 'r1');
      await arrive(one);
      send(first);
      send(second);
      assert.deepEqual(held(one), NONE, `${mode}: r1 -> r2 -> r1`);
      if (mode === 'auto') one.editGroup('s', 'g');
      send(pen(one));
      assert.notDeepEqual(held(one), NONE, `${mode}: the record's own field writes`);
    }
  });
}

test('«Изменить» pressed on the record before while the next one is on its way: nothing typed there is the next one\'s', async () => {
  for (const comes of ['record', 'view']) {
    const one = card();
    turnTo(one, 'r2');
    one.editGroup('s', 'g');
    const host = pen(one);
    host.setFieldValue(NAME, 'typed');
    if (comes === 'record') await arrive(one);
    else {
      // The page's own choice: a person's waits for the record (1.42.14).
      one.selectViewProfile('b');
      await settle();
      one.waiting.at(-1)({answer: 'applied', record: record('r2', 'b')});
      await settle();
    }
    host.setFieldValue(NAME, 'typed');
    assert.deepEqual([[...one.changed], one.unsavedFields], [[], 0], comes);
    one.editGroup('s', 'g');
    pen(one).setFieldValue(NAME, 'own');
    assert.deepEqual([...one.changed], [['name', 'own']], comes);
  }
});

test('a field of an edit that is over writes nothing: Cancel, a save, another group, another view', async () => {
  const saved = {answer: 'applied', revision: '2', record: {...record(), revision: '2'}};
  const ENDS = {
    cancel: (one) => one.cancelEdit(),
    async save(one) { one.changeField(NAME, 'typed '); one.saveGroup(); await settle(); one.waiting.at(-1)(saved); await settle(); },
    group: (one) => one.editGroup('s', 'h'),
    async view(one) { one._chooseView('b'); await settle(); one.waiting.at(-1)({answer: 'applied', record: record('r1', 'b')}); await settle(); },
  };
  for (const [name, end] of Object.entries(ENDS)) {
    const one = card();
    const host = pen(one);
    await end(one);
    host.setFieldValue(NAME, 'typed ');
    assert.deepEqual([[...one.changed], one.unsavedFields], [[], 0], name);
  }
  const one = card('edit');
  const host = pen(one);
  one.cancelEdit();
  host.setFieldValue(NAME, 'typed');
  assert.equal(one.unsavedFields, 0, 'a form open all at once');
});

test('the same edit goes on: a record read again and a create saved over a later entry', async () => {
  const one = card();
  const host = pen(one);
  one.load('requested');
  await arrive(one);
  host.setFieldValue(NAME, 'typed');
  assert.deepEqual([...one.changed], [['name', 'typed']]);
  const made = card('create');
  const own = pen(made);
  own.setFieldValue(NAME, 'A');
  made.saveAll();
  await settle();
  own.setFieldValue(NAME, 'A and more');
  made.waiting[0]({answer: 'applied', record_id: 'r9', record: record('r9')});
  await settle();
  own.setFieldValue(NAME, 'A and more yet');
  assert.deepEqual([made.recordId, made.mode, [...made.changed]], ['r9', 'edit', [['name', 'A and more yet']]]);
});

test('the next record draws controls of its own, the same record keeps them', async () => {
  const one = card('edit');
  const draw = () => {
    const keys = [];
    const field = fromSource(`${folder}/templates/default.js`, 'renderField', {keyed: (key, value) => { keys.push(key); return value; }, renderFieldValue: () => 'control'});
    field({component: one, entriesKey: one.entriesKey, openAll: true, mayEdit: true, errors: new Map()}, NAME, true);
    return keys;
  };
  const first = draw();
  assert.equal(first.length, 1);
  one.changeField(NAME, 'typed');
  assert.deepEqual(draw(), first);
  assert.equal(draw()[0], first[0]);
  turnTo(one, 'r2');
  await arrive(one);
  assert.notEqual(draw()[0], first[0]);
});

test('every kind of field the set draws, half typed: nothing of it in the next record', async () => {
  const source = `${folder}/set-fields.js`;
  const set = fromSource(source, 'renderSetField', {...decimal, ...money, ...requisites, ...rows, renderEditField: () => null, pageLocale: () => 'ru', keyed: (_key, one) => one});
  const FIELDS = [{key: 'sum', propertyType: 'money'}, {key: 'part', propertyType: 'percent'},
    {key: 'lines', propertyType: 'items', minRows: 1, columns: [{key: 'price', label: 'Price', propertyType: 'number', max: '5'}]},
    {key: 'firm', propertyType: 'ru.requisites', parts: ['inn', 'kpp']},
    {key: 'pair', propertyType: 'compound', parts: [{key: 'rate', propertyType: 'percent'}]}];
  for (const field of FIELDS) {
    const one = card('edit');
    const show = () => {
      let host = null;
      fromSource(`${folder}/field-value.js`, 'renderFieldValue', {renderSetField: (_field, _value, _editing, given) => { host = given; return 'control'; }})({component: one, changed: one.changed}, field, true);
      return set(field, one.changed.get(field.key) ?? null, true, host, {node: one, size: '1', viewHost: null, disabled: false});
    };
    const fresh = drawn(show());
    const before = show();
    const press = (event, value) => handlers(before, event, '').forEach((send) => send({target: {value}, detail: {value}}));
    press('change', 'USD');
    press('change', '77');
    assert.ok(one.unsavedFields, `${field.key}: it writes for its own record`);
    turnTo(one, 'r2');
    press('change', '77');
    press('focusout', '');
    await arrive(one);
    press('change', '77');
    press('focusout', '');
    assert.deepEqual([one.unsavedFields, [...one.inputErrors]], [0, []], field.key);
    assert.equal(drawn(show()), fresh, `${field.key}: drawn as a field nobody touched`);
  }
});

test('a view chosen in «⋯» opens or shows its question, never neither', async () => {
  // Entries with no edit, however they came: nowhere to ask, and the view opens.
  const stray = card();
  stray.cancelEdit();
  stray.changeField(NAME, 'typed');
  stray._chooseView('b');
  assert.deepEqual([stray.switchAsk, stray.sent.at(-1)?.intent], [null, 'view.profile']);
  // The page turned the form to the card meanwhile.
  const turned = card('edit');
  turned.changeField(NAME, 'typed');
  turned.setAttribute('mode', 'auto');
  turned.startConfiguringView();
  assert.deepEqual([turned.switchAsk, turned.configuring], [null, true]);
  // The phone's list of sections stands over the edited group: its screen comes back.
  const phone = card();
  phone.wide = false;
  phone.changeField(NAME, 'typed');
  phone.phoneSection = null;
  phone._chooseView('b');
  assert.deepEqual([phone.phoneSection, phone.switchAsk, phone.switchAtFoot], ['s', {view: 'b'}, false]);
  // The view on screen has no such group: at the foot.
  const gone = card();
  gone.changeField(NAME, 'typed');
  gone.sections = record('r1', 'a', ['h']).sections;
  gone._chooseView('b');
  assert.deepEqual([gone.switchAsk, gone.switchAtFoot], [{view: 'b'}, true]);
  const foot = fromSource(`${folder}/templates/default.js`, 'renderActions')({switchAtFoot: gone.switchAtFoot, switchAsk: gone.switchAsk, switchQuestion: gone.switchQuestion,
    editing: gone.editing, mode: 'auto', changed: gone.changed, errors: new Map(), recordActions: [], hasHostSlot: () => false, component: gone});
  assert.equal(drawn(foot).match(/data-switching="true"/gu)?.length, 1);
  const here = card();
  here.changeField(NAME, 'typed');
  here._chooseView('b');
  assert.deepEqual([here.switchAsk, here.switchAtFoot], [{view: 'b'}, false], 'the edited group on screen asks itself');
});

test('asked over a save on its way, the later entry taken back: the save ends the edit and the view opens', async () => {
  const one = card();
  one.changeField(NAME, 'A');
  one.saveGroup();
  await settle();
  one.changeField(NAME, 'A and more');
  one._chooseView('b');
  assert.deepEqual(one.switchAsk, {view: 'b'});
  one.changeField(NAME, 'A');
  one.waiting[0]({answer: 'applied', revision: '2', record: {...record(), revision: '2'}});
  await settle();
  assert.deepEqual([one.editing, one.switchAsk, one.sent.map(({intent}) => intent)], [null, null, ['group.save', 'view.profile']]);
});
