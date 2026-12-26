import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass} from './fixtures/class-harness.mjs';

// A save that was not made is said beside Save, in words, and a value its field
// refuses is not sent (the View set's sf-view-properties 1.40.3 to 1.43.0).
const Card = cardClass({SaveKeys, versionAtLeast: () => true,
  fieldConditions: (field) => ({visible: field.when !== 'hidden', enabled: true}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const FAILED = 'Не удалось сохранить';
const record = (id = 'r1') => ({record_id: id, revision: '1', actions: ['record.edit', 'record.delete'], sections: [
  {key: 's', groups: [{key: 'g', fields: [{key: 'name', label: 'Имя', value: ''}, {key: 'dark', when: 'hidden', value: ''}]}]},
  {key: 'far', groups: [{key: 'k', fields: [{key: 'zip', label: 'Индекс', value: ''}]}]}]});

function card(mode, raise, capabilities = []) {
  const one = new Card();
  one.sent = [];
  one.setAttribute('mode', mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  one.record = record();
  one.sections = record().sections;
  one.selectedSection = 's';
  one.hostPort = {version: '1.25.0', capabilities, raise: async (intent, payload) => { one.sent.push([intent, payload]); return raise(intent, payload); }};
  if (mode === 'auto') one.editGroup('s', 'g');
  one.changeField(one.sections[0].groups[0].fields[0], 'A');
  return one;
}
const save = (one) => (one.openAll ? one.saveAll() : one.saveGroup());
const MODES = ['auto', 'edit', 'create'];

test('a host that does not answer, or breaks, is said beside Save in the card\'s own words', async () => {
  for (const mode of MODES) {
    for (const [raise, words] of [[() => ({answer: 'unavailable'}), FAILED], [() => ({answer: 'unavailable', message: 'Ночные работы'}), 'Ночные работы'],
      [() => { throw new TypeError('Failed to fetch'); }, FAILED]]) {
      const one = card(mode, raise);
      await save(one);
      assert.deepEqual([one.conflict, one.message], [words, ''], mode);
      assert.equal(one.changed.get('name'), 'A');
      assert.ok(!JSON.stringify(one.events).includes('Failed to fetch'));
    }
  }
});

test('a refusal no field on screen can say is said beside Save', async () => {
  for (const mode of MODES) {
    for (const [answer, words, atField] of [
      [{message: 'Запись закрыта'}, 'Запись закрыта', []],
      [{message: 'Не сохранено.', errors: {dark: 'Нужен код'}}, 'Не сохранено. Нужен код', []],
      [{errors: {zip: 'Шесть цифр'}}, 'Индекс: Шесть цифр', ['zip']],
      [{message: 'Не сохранено.', errors: {name: 'Занято'}}, null, ['name']],
    ]) {
      const one = card(mode, () => ({answer: 'refused', ...answer}));
      await save(one);
      assert.deepEqual([one.conflict, [...one.errors.keys()]], [words, atField], `${mode} ${words}`);
    }
  }
});

test('a refusal for the reason is seen without a reason field, and stands at the field with one', async () => {
  for (const mode of ['auto', 'edit']) {
    const answer = () => ({answer: 'refused', reason: 'reason_required', message: 'Укажите причину'});
    const bare = card(mode, answer);
    await save(bare);
    assert.equal(bare.conflict, 'Укажите причину');
    const offered = card(mode, answer, ['change-reason']);
    offered._focusReasonSoon = () => {};
    await save(offered);
    assert.deepEqual([offered.conflict, offered.reasonError], [null, 'Укажите причину']);
  }
});

test('a delete that did not happen says why', async () => {
  for (const [raise, words] of [[() => ({answer: 'refused', message: 'Есть заказы'}), 'Есть заказы'], [() => { throw new TypeError('Failed to fetch'); }, 'Не удалось удалить']]) {
    const one = card('auto', raise);
    assert.equal(await one.deleteRecord(), false);
    assert.equal(one.message, words);
  }
});

const control = (state) => ({localName: 'sf-input-quantity', validity: {valid: state.valid}, validationMessage: state.valid ? '' : 'Не больше 10', isConnected: true,
  heard: [], addEventListener(_type, heard) { this.heard.push(heard); }, sfFormValue: () => '99', querySelectorAll: () => []});
test('a number past its bounds is not sent, and goes once corrected', async () => {
  for (const mode of MODES) {
    const one = card(mode, () => ({answer: 'refused'}));
    const box = control({valid: false});
    one.querySelector = (selector) => (selector.includes('"name"') ? {querySelector: () => box} : null);
    await save(one);
    assert.equal(one.sent.length, 0, mode);
    assert.deepEqual(Object.fromEntries(one.inputErrors), {name: 'Не больше 10'});
    assert.equal(one.unsavedFields, 1);
    // In a section not open now it is named beside Save.
    one.querySelector = () => null;
    one.selectSection('far');
    await save(one);
    assert.deepEqual([one.sent.length, one.conflict], [0, 'Имя: Не больше 10']);
    one.selectSection('s');
    box.validity = {valid: true};
    one.querySelector = () => ({querySelector: () => box});
    one.changeField(one.sections[0].groups[0].fields[0], '9');
    await save(one);
    assert.equal(one.sent.length, 1, mode);
  }
});

test('a record just made shows every group of a host that reads by group', async () => {
  const group = (key, fields) => ({key, ...(fields ? {fields} : {fields: [], field_count: 1})});
  const sections = (whole) => [{key: 's', groups: [group('g', [{key: 'name', value: 'A'}]), group('h', whole ? [{key: 'city', value: 'Kazan'}] : null)]}];
  const one = card('create', (intent, payload) => {
    if (intent === 'record.create') return {answer: 'applied', record_id: 'r9', record: {record_id: 'r9', revision: '1', actions: ['record.edit'], sections: sections(true)}};
    return {answer: 'applied', revision: '1', section: 's', group: payload.group ?? 'g', record: {record_id: 'r9', revision: '1', actions: ['record.edit'], sections: sections(payload.group === 'h')}};
  }, ['group-load']);
  const plain = one.setAttribute.bind(one);
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); plain(name, value); one.attributeChangedCallback(name, before, String(value)); };
  await one.saveAll();
  await new Promise((done) => { setTimeout(done, 5); });
  assert.deepEqual(one.sections[0].groups.map(({key, fields}) => [key, fields.length]), [['g', 1], ['h', 1]]);
});
