import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {FieldAsking} from '../src/smart/view-properties/js/field-validity.js';
import {cardClass} from './fixtures/class-harness.mjs';

// The host asks before it writes (confirm_required), and the page turns the card to
// something else while the person reads the question (desk msg-de7ee765): the answer is
// about the save that was asked about. It made a second record: the confirmed save of a
// group went out as record.create. By real presses:
// tests/browser/property-view-confirm-what-was-asked.browser.mjs.
const page = {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}};
globalThis.document = page;
const Card = cardClass({SaveKeys, FieldAsking, CSS: {escape: String}, document: page, versionAtLeast: () => true, fieldConditions: () => ({visible: true, enabled: true}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const settle = async () => { for (let turn = 0; turn < 10; turn += 1) await new Promise((next) => { setTimeout(next, 0); }); };
const record = (id) => ({record_id: id, revision: '1', actions: ['record.edit'],
  sections: [{key: 's', groups: [{key: 'g', fields: [{key: 'name', value: 'A name'}, {key: 'note', value: ''}]}, {key: 'h', fields: [{key: 'city', value: ''}]}]}]});
const ASKED = {answer: 'refused', reason: 'confirm_required', confirm: {digest: 'd1', summary: 'Two sites change'}};

function card(mode) {
  const one = new Card();
  one.contains = () => true;
  one.whenRendered = (call) => call?.();
  one.dispatchEvent = () => true;
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); one.attributes.set(name, String(value)); one.attributeChangedCallback(name, before, String(value)); };
  one.setAttribute('mode', mode === 'group' ? 'auto' : mode);
  one.setAttribute('collection', 'sites');
  one.setAttribute('record-id', 'r1');
  Object.assign(one, {record: record('r1'), sections: record('r1').sections});
  one.sent = [];
  one.waits = [];
  one.hostPort = {version: '1.25.0', capabilities: [], raise(intent, payload) {
    if (intent === 'record.load') return new Promise(() => {});
    one.sent.push([intent, payload.record_id ?? null, payload.confirm ?? null, {...payload.values}]);
    return new Promise((next) => { one.waits.push(next); });
  }};
  if (mode === 'group') one.editGroup('s', 'g');
  return one;
}
const field = (one, key) => one.sections.flatMap(({groups}) => groups).flatMap(({fields}) => fields).find((at) => at.key === key);
async function asked(one, meanwhile = () => {}) {
  one.changeField(field(one, 'name'), 'Another');
  one.saveGroup();
  await settle();
  meanwhile();
  one.waits.shift()(ASKED);
  await settle();
}
const FIRST = {group: ['group.save', 'r1', null, {name: 'Another'}], edit: ['record.save', 'r1', null, {name: 'Another'}]};

for (const mode of ['group', 'edit']) {
  test(`${mode}: confirmed, the save asked about goes out with the digest`, async () => {
    const one = card(mode);
    await asked(one);
    assert.equal(one.confirmation?.text, 'Two sites change');
    one.confirmSave();
    await settle();
    assert.deepEqual(one.sent, [FIRST[mode], [FIRST[mode][0], 'r1', 'd1', {name: 'Another'}]]);
  });

  for (const when of ['over the question', 'before the host asked']) {
    test(`${mode}, the page turns the card to a new record ${when}: nothing goes out, what is typed stays`, async () => {
      const one = card(mode);
      const turn = () => one.setAttribute('mode', 'create');
      await asked(one, when === 'over the question' ? undefined : turn);
      if (when === 'over the question') turn();
      assert.ok(!one.confirmation, 'the question is not asked over a new record');
      one.confirmSave();
      await settle();
      assert.deepEqual(one.sent, [FIRST[mode]]);
      assert.equal(one.changed.get('name'), 'Another');
      // Back in the edit it was asked in, the question is there and is of that save.
      one.setAttribute('mode', mode === 'group' ? 'auto' : mode);
      assert.equal(one.confirmation?.text, 'Two sites change');
      one.confirmSave();
      await settle();
      assert.deepEqual(one.sent.slice(1), [[FIRST[mode][0], 'r1', 'd1', {name: 'Another'}]]);
    });
  }
}

test('a group’s question, the card turned to the edit of the whole record: the digest goes with no other save', async () => {
  const one = card('group');
  await asked(one);
  one.setAttribute('mode', 'edit');
  one.confirmSave();
  await settle();
  assert.deepEqual(one.sent, [FIRST.group]);
  assert.equal(one.changed.get('name'), 'Another');
});

for (const [name, value] of [['record-id', 'r2'], ['collection', 'pages']]) {
  test(`another ${name} over the question: the answer writes nothing into it`, async () => {
    const one = card('group');
    await asked(one);
    one.setAttribute(name, value);
    one.confirmSave();
    await settle();
    assert.deepEqual(one.sent, [FIRST.group]);
  });
}
