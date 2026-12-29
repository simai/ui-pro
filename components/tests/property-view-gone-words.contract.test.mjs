import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass, fromSource} from './fixtures/class-harness.mjs';

// A date the field does not take (past its limit, half typed) is in its control alone.
// Another section and back, or the rare fields hidden and shown, and the field shows the day
// the record has; what it said stays under it, or the typed date is lost in silence. The
// day shown is right, so the words hold no save (sf-view-properties 1.42.27, the look and the leaving 1.42.28).
const Card = cardClass({SaveKeys, document: {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}}, CSS: {escape: String}, versionAtLeast: () => true,
  fieldConditions: (field, values) => ({visible: field.key !== 'one' || values.get('kind') !== 'hide', enabled: true})});
const later = () => new Promise((done) => { setTimeout(done, 0); });
const SAID = 'not before 01.01.2026';
const WAYS = {
  'another tab': [{wide: true}, (one) => one.selectSection('s2'), (one) => one.selectSection('s1')],
  'the phone\'s list of the sections': [{wide: false}, (one) => one.closePhoneSection(), (one) => one.openPhoneSection('s1')],
  'the phone\'s other section': [{wide: false}, (one) => { one.closePhoneSection(); one.openPhoneSection('s2'); }, (one) => { one.closePhoneSection(); one.openPhoneSection('s1'); }],
  'the rare fields hidden': [{wide: true}, (one) => one.toggleShowRare?.(), (one) => one.toggleShowRare?.()],
};
const EDITS = ['edit', 'group', 'create'];

function open({wide}, edit = 'edit') {
  const field = {key: 'one', label: 'Date', value: '2026-10-14', rare: true, when: {}};
  const kind = {key: 'kind', label: 'Kind', value: ''};
  const one = new Card();
  const after = [];
  const waiting = [];
  const sent = [];
  Object.assign(one, {sections: [{key: 's1', groups: [{key: 'a', fields: [kind, field]}]}, {key: 's2', groups: [{key: 'b', fields: [{key: 'two'}]}]}],
    selectedSection: 's1', phoneSection: wide ? null : 's1', record: {actions: ['record.edit']}, wide, hostPort: {version: '1.24.0'}, _readShownGroups() {}, _sectionChanged() {}, _setState() {}, announceSaved() {}, _takeSections() {},
    whenRendered: (done) => { after.push(done); }, createTemplateContext: (context) => context});
  one._raiseSave = async (_intent, {values}) => { sent.push(values); return one.answer?.() ?? {answer: 'applied', record: one.record}; };
  one.setAttribute('mode', edit === 'create' ? 'create' : 'edit');
  Object.defineProperty(one, 'openAll', {get: () => edit !== 'group'});
  if (edit === 'group') one.editing = {section: 's1', group: 'a'};
  let rare = true;
  Object.defineProperty(one, 'showRare', {get: () => rare});
  one.toggleAttribute = (_name, on) => { rare = on; };
  const control = (isRendered) => ({localName: 'sf-input-date', isConnected: true, isRendered, text: null, querySelectorAll: () => [], addEventListener() {},
    get validity() { return {valid: !this.text}; }, get validationMessage() { return this.text ? SAID : ''; }, sfFormValue() { return this.text ? null : '2026-10-14'; },
    whenRendered(done) { waiting.push(done); }});
  let drawn = control(true);
  one._fieldRoot = (key) => (key === 'one' ? drawn : null);
  const render = async () => {
    const shown = rare && one.selectedSection === 's1' && (one.wide || one.phoneSection === 's1') && one.changed.get('kind') !== 'hide';
    if (!shown && drawn) { drawn.isConnected = false; drawn = null; }
    if (shown && !drawn) drawn = control(false);
    for (const done of after.splice(0)) done();
    if (drawn) drawn.isRendered = true;
    for (const done of waiting.splice(0)) done();
    await later();
  };
  const type = (target, value) => (one._typeField ?? one.changeField).call(one, target, value);
  const words = () => one.templateContext().goneWords?.get('one')?.words ?? null;
  return {one, field, kind, render, type, words, sent, control: () => drawn, save: () => (edit === 'group' ? one.saveGroup() : one.saveAll()),
    // [the mark at the field, Save shut, the words of a text that is gone]
    now: () => [one.templateContext().errors.get('one') ?? null, one.templateContext().inputsInvalid, words()]};
}

async function lost(way = 'another tab', edit = 'edit') {
  const [size, away, back] = WAYS[way];
  const card = open(size, edit);
  card.type(card.kind, 'typed');
  card.control().text = '01.01.2020';
  away(card.one);
  await card.render();
  assert.deepEqual(card.now(), [SAID, true, null], 'away: held');
  assert.equal(card.one.templateContext().conflict, `Date: ${SAID}`, 'and named');
  assert.equal((await card.save())?.reason, 'input_invalid');
  back(card.one);
  await card.render();
  return card;
}

for (const way of Object.keys(WAYS)) for (const edit of EDITS) {
  test(`${way} and back, ${edit}: what the date said stays under it and holds no save`, async () => {
    const card = await lost(way, edit);
    assert.deepEqual(card.now(), [null, false, SAID]);
    assert.equal(card.one.templateContext().conflict, null, 'nothing beside the open Save');
    WAYS[way][1](card.one);
    await card.render();
    WAYS[way][2](card.one);
    await card.render();
    assert.deepEqual(card.now(), [null, false, SAID], 'another turn');
    assert.equal((await card.save())?.answer, 'applied');
    assert.deepEqual(card.sent, [{kind: 'typed'}], 'the date is not sent');
    assert.deepEqual(card.now(), [null, false, null], 'saved');
  });
}

test('the words go as the field is touched, with Cancel, another group and another record', async () => {
  for (const [name, act] of Object.entries({
    'left with another text, or cleared': ({one}) => one._forgetWords('one'), 'picked, the same day too': ({type, field}) => type(field, '2026-10-14'), 'given by the page': ({one, field}) => one.changeField(field, '2026-12-01'),
    cancel: ({one}) => one._dropAll(), 'another record': ({one}) => one._clearInputs(),
  })) {
    const card = await lost();
    assert.equal(card.words(), SAID);
    act(card);
    assert.equal(card.words(), null, name);
  }
  const group = await lost('another tab', 'group');
  group.one.cancelEdit();
  assert.equal(group.words(), null, 'Cancel of a group');
});

test('a save that was not made keeps the words, and one sent before they were said', async () => {
  const card = await lost();
  card.one.answer = () => ({answer: 'refused', errors: {kind: 'no'}});
  await card.save();
  assert.equal(card.words(), SAID);
  for (const edit of ['edit', 'group']) {
    const late = open({wide: true}, edit);
    late.type(late.kind, 'typed');
    let answer;
    late.one.answer = () => new Promise((done) => { answer = done; });
    const saving = late.save();
    await later();
    late.control().text = '01.01.2020';
    late.one.selectSection('s2');
    await late.render();
    late.one.selectSection('s1');
    await late.render();
    answer({answer: 'applied', record: late.one.record});
    await saving;
    assert.equal(late.words(), SAID, edit);
  }
});

test('hidden by its condition and back, the field has its words; the save meanwhile is free', async () => {
  const card = open({wide: true});
  card.control().text = '01.01.2020';
  card.one._askFields();
  card.type(card.kind, 'hide');
  await card.render();
  assert.equal(card.now()[1], false);
  card.type(card.kind, 'show');
  await card.render();
  assert.deepEqual(card.now(), [null, false, SAID]);
});

test('the words are drawn where a field says its mistake, a mistake of now before them', () => {
  const calls = [];
  const renderField = fromSource('src/smart/view-properties/js/templates/default.js', 'renderField', {fieldError: (...given) => { calls.push(given[0] ?? null); return ''; }, renderFieldValue: () => ''});
  const draw = (errors, editing) => renderField({errors: new Map(errors), goneWords: new Map([['one', {words: SAID}]]), mayEdit: true, component: {}}, {key: 'one'}, editing);
  draw([], true);
  draw([['one', 'refused']], true);
  draw([], false);
  assert.deepEqual(calls, [SAID, 'refused', null]);
});

test('they stand while a new date is being typed and go as the field is left with it, before its control keeps the event', () => {
  const renderField = fromSource('src/smart/view-properties/js/templates/default.js', 'renderField', {fieldError: () => '', renderFieldValue: () => ''});
  const gone = [];
  const bound = [];
  const walk = (one) => one?.values?.forEach((value, at) => { if (value?.handleEvent) bound.push([one.strings[at].match(/@([a-z]+)=$/u)?.[1], value]); else walk(value); });
  walk(renderField({errors: new Map(), goneWords: new Map(), mayEdit: true, component: {_forgetWords: (key) => gone.push(key)}}, {key: 'one'}, true));
  assert.deepEqual(bound.map(([name, {capture}]) => [name, capture]), [['change', true]]);
  bound[0][1].handleEvent();
  assert.deepEqual(gone, ['one']);
});
