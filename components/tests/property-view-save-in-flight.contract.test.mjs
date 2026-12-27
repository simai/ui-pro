import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass} from './fixtures/class-harness.mjs';

// What a person enters while a save is on its way is not lost with its answer
// (View's sf-view-properties 1.42.0, here without its busy buttons). The real
// card's source; the host answers when the test lets it.
const Card = cardClass({SaveKeys, versionAtLeast: () => true, fieldConditions: () => ({visible: true, enabled: true}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const tick = () => new Promise((done) => { setTimeout(done, 0); });

const record = (values = {}, revision = '1') => ({revision, actions: ['record.edit'], sections: [{key: 's', groups: [
  {key: 'g', fields: ['name', 'note'].map((key) => ({key, value: values[key] ?? ''}))},
  {key: 'h', fields: [{key: 'city', value: values.city ?? ''}]}]}]});

function card(mode) {
  const one = new Card();
  one.waiting = [];
  one.sent = [];
  const plain = one.setAttribute.bind(one);
  one.setAttribute = (name, value) => {
    const before = one.getAttribute(name);
    plain(name, value);
    if (one.hostPort) one.attributeChangedCallback(name, before, String(value));
  };
  one.setAttribute('mode', mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  one.record = record();
  one.sections = record().sections;
  one.hostPort = {version: '1.25.0', capabilities: [], raise(intent, payload) {
    if (intent === 'record.load') return new Promise(() => {});
    one.sent.push({intent, ...payload});
    return new Promise((answer, fail) => { one.waiting.push({answer, fail}); });
  }};
  if (mode === 'auto') one.editGroup('s', 'g');
  return one;
}
const field = (one, key) => one.sections.flatMap(({groups}) => groups).flatMap(({fields}) => fields).find((entry) => entry.key === key);
const type = (one, key, value) => one.changeField(field(one, key), value);
const save = (one) => (one.openAll ? one.saveAll() : one.saveGroup());
const applied = (values) => ({answer: 'applied', record_id: 'r9', revision: '2', record: record(values, '2')});

for (const mode of ['auto', 'edit', 'create']) {
  test(`${mode}: what is entered while the save is on its way stays, unsaved, with the edit open`, async () => {
    for (const [key, value] of [['name', 'AB'], ['note', 'later'], ['name', '']]) {
      const one = card(mode);
      type(one, 'name', 'A');
      const first = save(one);
      type(one, key, value);
      one.waiting[0].answer(applied({name: 'A'}));
      await first;
      assert.deepEqual(Object.fromEntries(one.changed), {[key]: value});
      assert.ok(one.openAll || one.editing, 'the edit stays open');
      save(one);
      assert.deepEqual(one.sent.at(-1).values, {[key]: value}, 'the next press sends it');
      assert.notEqual(one.sent.at(-1).intent, 'record.create');
    }
  });

  test(`${mode}: with nothing entered meanwhile the save ends the edit as before`, async () => {
    const one = card(mode);
    type(one, 'name', 'A');
    const first = save(one);
    one.waiting[0].answer(applied({name: 'A'}));
    await first;
    assert.equal(one.changed.size, 0);
    assert.equal(one.editing, null);
    if (mode === 'create') assert.equal(one.getAttribute('mode'), 'auto');
  });
}

test('a create pressed again after an edit is held: one record is made', async () => {
  const one = card('create');
  type(one, 'name', 'A');
  const first = save(one);
  type(one, 'name', 'AB');
  assert.equal(await Promise.race([save(one), tick().then(() => 'sent')]), null);
  assert.equal(one.sent.length, 1);
  one.waiting[0].answer(applied({name: 'A'}));
  await first;
  assert.deepEqual(Object.fromEntries(one.changed), {name: 'AB'});
});

// Desk N3, 2026-12-27: the id the card gives itself after a create counted as the person leaving.
test('arranging asked for while a create is on its way: «Сохранить» saves what came after it, and it opens', async () => {
  for (const read of [false, true]) for (const [press, second] of [['save', 'applied'], ['save', 'refused'], ['discard', null]]) {
    const what = `${press} ${second} ${read}`;
    const one = card('create');
    one.hostPort.capabilities = ['view-settings'];
    one.view = {editable: ['personal'], layers: {}};
    const {raise} = one.hostPort;
    one.hostPort.raise = (intent, payload) => (intent === 'record.load' ? Promise.resolve({answer: 'applied', record: {...record({name: 'A'}), view: one.view}}) : raise(intent, payload));
    type(one, 'name', 'A');
    save(one);
    type(one, 'note', 'later');
    one.startConfiguringView();
    assert.ok(one.switchAsk, what);
    one.answerSwitch(press);
    // The answer with the record, or with its id alone: then it is read.
    one.waiting[0].answer(read ? {answer: 'applied', record_id: 'r9', revision: '2'} : applied({name: 'A'}));
    await tick();
    await tick();
    if (second) {
      assert.deepEqual(one.sent.slice(1).map(({intent, values}) => [intent, values]), [['record.save', {note: 'later'}]], what);
      assert.equal(Boolean(one.configuring), false, what);
      one.waiting[1].answer(second === 'applied' ? applied({name: 'A', note: 'later'}) : {answer: 'refused', message: 'Taken'});
      await tick();
      await tick();
    }
    assert.deepEqual([Boolean(one.configuring), Object.fromEntries(one.changed), one.sent.length, one._saving, one._sentEntries],
      second === 'refused' ? [false, {note: 'later'}, 2, null, null] : [true, {}, second ? 2 : 1, null, null], what);
  }
});

test('the answer to one group\'s save leaves the entries of the group opened after its Cancel', async () => {
  for (const [answer, words] of [[applied({name: 'A'}), null], [{answer: 'refused', errors: {name: 'Taken'}}, 'Taken'], [{answer: 'conflict', message: 'Moved'}, 'Moved']]) {
    const one = card('auto');
    type(one, 'name', 'A');
    const first = save(one);
    one.cancelEdit();
    one.editGroup('s', 'h');
    type(one, 'city', 'Kazan');
    one.waiting[0].answer(answer);
    await first;
    assert.deepEqual(Object.fromEntries(one.changed), {city: 'Kazan'}, answer.answer);
    assert.equal(one.editing.group, 'h');
    assert.equal(one.conflict, words, 'a save not made is said beside Save');
  }
});

test('what was entered for one record is not written into the next', async () => {
  for (const mode of ['auto', 'edit']) {
    const one = card(mode);
    type(one, 'name', 'for r1');
    one.setAttribute('record-id', 'r2');
    assert.equal(one.changed.size, 0, mode);
    assert.equal(one.editing, null);
    assert.equal(await save(one), null);
    assert.deepEqual(one.sent, []);
  }
});
