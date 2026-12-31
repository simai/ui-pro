import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass} from './fixtures/class-harness.mjs';
import {DATES, drawnDate} from './fixtures/drawn-date.mjs';

// A date, a date with a time and a time the field does not take («31.12»): the text is in
// the control alone. Another section and back, and the field drawn anew had the former day,
// with words about a text nobody saw. The text is given back and judged by the field as if it
// had been typed, so it holds the save again. In a browser: not run.
const Card = cardClass({SaveKeys, document: {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}}, CSS: {escape: String}, versionAtLeast: () => true,
  fieldConditions: () => ({visible: true, enabled: true})});
const later = () => new Promise((done) => { setTimeout(done, 0); });
const settle = async () => { for (let turn = 0; turn < 4; turn += 1) await later(); };
const WAYS = {
  'another tab': [true, (one) => one.selectSection('s2'), (one) => one.selectSection('s1')],
  'the phone\'s list of the sections': [false, (one) => one.closePhoneSection(), (one) => one.openPhoneSection('s1')],
  'the phone\'s other section': [false, (one) => { one.closePhoneSection(); one.openPhoneSection('s2'); }, (one) => { one.closePhoneSection(); one.openPhoneSection('s1'); }],
  'the rare fields hidden': [true, (one) => one.toggleShowRare?.(), (one) => one.toggleShowRare?.()],
};

function open(kind, wide, edit, rules) {
  const field = {key: 'one', label: 'Date', value: DATES[kind].held, rare: true};
  const name = {key: 'name', label: 'Name', value: ''};
  const one = new Card();
  const after = [];
  const sent = [];
  Object.assign(one, {sections: [{key: 's1', groups: [{key: 'a', fields: [name, field]}]}, {key: 's2', groups: [{key: 'b', fields: [{key: 'two'}]}]}],
    selectedSection: 's1', phoneSection: wide ? null : 's1', record: {actions: ['record.edit']}, wide, hostPort: {version: '1.24.0'}, _readShownGroups() {}, _sectionChanged() {}, _setState() {}, announceSaved() {}, _takeSections() {},
    whenRendered: (done) => { after.push(done); }, createTemplateContext: (context) => context});
  one._raiseSave = async (_intent, {values}) => { sent.push(values); return {answer: 'applied', record: one.record}; };
  one.setAttribute('mode', edit === 'create' ? 'create' : 'edit');
  Object.defineProperty(one, 'openAll', {get: () => edit !== 'group'});
  if (edit === 'group') one.editing = {section: 's1', group: 'a'};
  let rare = true;
  Object.defineProperty(one, 'showRare', {get: () => rare});
  one.toggleAttribute = (_name, on) => { rare = on; };
  const value = () => (one.changed.has('one') ? one.changed.get('one') : one.standingValue(field));
  const make = () => drawnDate(kind, value(), {rules, changed: (next) => one._typeField(field, next)});
  let drawn = make();
  drawn.judge();
  one._fieldRoot = (key) => (key === 'one' ? drawn : null);
  return {one, field, name, sent, control: () => drawn, save: () => (edit === 'group' ? one.saveGroup() : one.saveAll()),
    now: () => { const {errors, inputsInvalid, goneWords, conflict} = one.templateContext(); return [errors.get('one') ?? null, inputsInvalid, goneWords.get('one')?.words ?? null, conflict ?? null]; },
    async render({anew = false} = {}) {
      const shown = rare && one.selectedSection === 's1' && (one.wide || one.phoneSection === 's1');
      const before = drawn;
      if (!shown) drawn = null;
      else if (anew || !drawn) drawn = make();
      else drawn.give(value());
      if (before && before !== drawn) before.isConnected = false;
      for (const done of after.splice(0)) done();
      if (drawn && !drawn.isRendered) drawn.judge();
      await settle();
    }};
}

for (const [kind, {held, refused, right: [typed, value]}] of Object.entries(DATES)) for (const [text, [, said]] of Object.entries(refused)) for (const [way, [wide, away, back]] of Object.entries(WAYS)) {
  test(`${kind} ${text}, ${way} and back: the typed text is in the field again and holds the save`, async () => {
    for (const edit of ['edit', 'group', 'create']) for (const saves of [true, false]) {
      const card = open(kind, wide, edit);
      await settle();
      card.one._typeField(card.name, 'typed');
      card.control().type(text);
      await settle();
      for (let turn = 0; turn < 2; turn += 1) {
        away(card.one);
        await card.render();
        assert.deepEqual(card.now().slice(0, 3), [said, true, null], 'away: held');
        if (saves) assert.equal((await card.save())?.reason, 'input_invalid');
        back(card.one);
        await card.render();
        await card.render();
        assert.deepEqual([card.control().box.value, card.control().value, card.now()], [text, held, [said, true, null, null]], `${edit}, turn ${turn}`);
        assert.deepEqual([...card.control().attributes.keys()], [], 'the field says its own words');
      }
      assert.deepEqual([(await card.save())?.reason, card.sent, [...card.one.changed.keys()]], ['input_invalid', [], ['name']]);
      card.control().type(typed);
      await settle();
      assert.deepEqual([card.now().slice(0, 3), (await card.save())?.answer, card.sent], [[null, false, null], 'applied', [{name: 'typed', one: value}]]);
    }
  });
}

test('the panel turns to another width, the record moved under the text or not: the text stays over what follows', async () => {
  for (const edit of ['edit', 'group', 'create']) for (const moved of [false, true]) {
    const card = open('date', true, edit);
    await settle();
    card.control().type('31.12');
    if (moved) {
      card.one._askFields();
      card.one._keepStanding();
      card.field.value = '2026-12-12';
    }
    card.one._leaveDrawn();
    await card.render({anew: true});
    await card.render();
    await card.render();
    assert.deepEqual([card.control().box.value, card.now()], ['31.12', ['As DD.MM.YYYY', true, null, null]], `${edit}, ${moved}`);
  }
});

test('the limits moved meanwhile and the date fits: the field takes it, one change', async () => {
  const rules = {...DATES.date, refused: {'15.10.2026': ['rangeOverflow', 'Not after 14.10.2026']}};
  const card = open('date', true, 'edit', rules);
  await settle();
  card.control().type('15.10.2026');
  card.one.selectSection('s2');
  await card.render();
  rules.refused = {};
  card.one.selectSection('s1');
  await card.render();
  assert.deepEqual([card.now(), [...card.one.changed], (await card.save())?.answer], [[null, false, null, null], [['one', '2026-10-15']], 'applied']);
});

test('nothing refused, or the field closed by now: no text is put in it', async () => {
  const card = open('date', true, 'edit');
  await settle();
  const turn = async (then = () => {}) => {
    card.one.selectSection('s2');
    await card.render();
    then();
    card.one.selectSection('s1');
    await card.render();
  };
  await turn();
  assert.deepEqual([card.control().box.value, card.now()], ['14.10.2026', [null, false, null, null]]);
  card.control().type('31.12');
  await turn(() => { card.field.readonly = true; });
  assert.deepEqual([card.control().box.value, card.now().slice(0, 2)], ['14.10.2026', [null, false]]);
});
