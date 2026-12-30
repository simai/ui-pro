import assert from 'node:assert/strict';
import test from 'node:test';
import {DataView, FakeChild, connect, page, tick} from './fixtures/view-harness.mjs';

// The window «Переместить» chooses no place for the person (Larena; sf-view
// 1.54.3 of the View set, 1.49.15 here): the first place was chosen and the button
// was on, so a chance press moved the record there. The places are sf-radio in
// this copy. By real clicks and keys: tests/browser/view-move-no-default.browser.mjs.
const PARENTS = [{id: 'blog', label: 'Blog'}, {id: 'catalog', label: 'Catalog', path: ['Site']}];

// The parts of the window, with what the view uses of them.
class Part extends FakeChild {
  constructor(tag) { super(tag); this.localName = tag; this.dataset = {}; this.style = {}; }
}
// The places: the sf-radio of one name under a list. The attribute is what
// sf-radio keeps in step with its inner radio; a person's choice says change.
class List extends Part {
  get radios() { return this.children.filter((node) => node.localName === 'sf-radio'); }
  get chosen() { return this.radios.filter((radio) => radio.hasAttribute('checked')).map((radio) => radio.getAttribute('label')); }
  set(index) { this.radios.forEach((radio, at) => radio.toggleAttribute('checked', at === index)); }
  choose(index) { this.set(index); this.dispatchEvent({type: 'change'}); }
  querySelectorAll(selector) {
    const name = /^sf-radio\[name="([^"]+)"\]$/u.exec(selector)?.[1];
    const under = (node) => node.children.flatMap((child) => [child, ...under(child)]);
    return under(this).filter((node) => node.localName === 'sf-radio' && node.getAttribute('name') === name);
  }
}
// sf-modal: open() with a signal answers when the window closes.
class Modal extends Part {
  open() { return new Promise((resolve) => { this.finish = resolve; }); }
  confirm() { this.finish({outcome: 'applied', value: {accepted: true}}); }
  close() { this.finish({outcome: 'applied', value: {accepted: false}}); }
}
const KINDS = {div: List, 'sf-modal': Modal};

async function windowOf(targets) {
  const view = new DataView();
  view.notify = () => {};
  connect(view);
  const moves = [];
  view.setHostPort({version: '1.18.0', capabilities: ['row-actions', 'tree', 'tree-move'], raise: async (intent, payload) => {
    if (intent === 'query.change') return {answer: 'applied', sequence: payload.sequence, data: {records: [{id: '7', actions: ['move']}], columns: [{key: 'title'}], total: 1}};
    if (intent === 'node.targets') return {answer: 'applied', data: {move_targets: {id: payload.id, root: false, reorder: false, parents: PARENTS, ...targets}}};
    if (intent === 'node.move') moves.push({parent: payload.parent, index: payload.index});
    return {answer: 'applied'};
  }});
  await tick(); await tick();
  const open = async () => {
    const made = [];
    page.document = {createElement: (tag) => { const node = new (KINDS[tag] ?? Part)(tag); made.push(node); return node; }};
    page.customElements = {get: () => Part, whenDefined: () => Promise.resolve()};
    const answer = view.openMoveDialog({id: '7', title: 'Page'});
    for (let turn = 0; turn < 12; turn += 1) await tick();
    const button = made.find((node) => 'apply' in node.dataset);
    const off = () => button.hasAttribute('disabled');
    const send = () => button.dispatchEvent({type: 'click'});
    return {
      answer, off, send,
      modal: made.find((node) => node.localName === 'sf-modal'),
      choice: made.filter((node) => node.getAttribute('role') === 'radiogroup')[0],
      place: made.filter((node) => node.getAttribute('role') === 'radiogroup')[1],
      // A person's press: a button that is off takes none.
      press: () => { if (!off()) send(); },
    };
  };
  return {moves, open};
}

test('1: nothing is chosen when the window opens, the top level neither', async () => {
  for (const targets of [{}, {root: true, reorder: true}]) {
    const {choice, modal} = await (await windowOf(targets)).open();
    assert.deepEqual(choice.chosen, []);
    assert.equal(choice.radios.length, targets.root ? 3 : 2, 'every place is offered');
    modal.close();
  }
});

test('2: the button is off until a place is chosen, then sends that place', async () => {
  const {moves, open} = await windowOf({root: true, reorder: true});
  const {choice, place, press, off, answer} = await open();
  assert.equal(off(), true);
  press();
  assert.deepEqual(place.chosen, ['Last'], 'the place among the siblings has its own first answer');
  place.choose(1);
  assert.equal(off(), true, 'the place among the siblings is not the parent');
  press();
  await tick();
  assert.deepEqual(moves, []);
  choice.choose(0);
  assert.equal(off(), false);
  press();
  assert.equal((await answer).answer, 'applied');
  assert.deepEqual(moves, [{parent: null, index: 0}], 'the first place is sent when the person chose it');
});

test('3: without a choice nothing is sent, past the button too', async () => {
  const {moves, open} = await windowOf({});
  const {send, modal, choice, answer} = await open();
  send();
  await tick();
  assert.deepEqual(moves, []);
  modal.confirm();
  assert.equal(await answer, null, 'the window accepted from outside moves nothing');
  assert.deepEqual(moves, []);
});

test('4: a place taken off by a script turns the button off; two places of one id are two', async () => {
  const {moves, open} = await windowOf({root: true, parents: [{id: '', label: 'No name'}, ...PARENTS]});
  const {choice, off, send, press, answer} = await open();
  choice.choose(1);
  assert.equal(off(), false);
  choice.choose(-1);
  assert.equal(off(), true);
  send();
  await tick();
  assert.deepEqual(moves, []);
  choice.choose(1);
  press();
  await answer;
  assert.deepEqual(moves, [{parent: '', index: null}], 'the place chosen, not the top level');
});

test('5: opened again it is empty again, and the only place is not chosen', async () => {
  const {moves, open} = await windowOf({parents: PARENTS.slice(0, 1)});
  const first = await open();
  first.choice.choose(0);
  first.modal.close();
  assert.equal(await first.answer, null);
  const second = await open();
  assert.notEqual(second.choice, first.choice);
  assert.deepEqual([second.choice.radios.length, second.choice.chosen, second.off()], [1, [], true]);
  second.press();
  second.send();
  await tick();
  assert.deepEqual(moves, []);
  second.choice.choose(0);
  second.press();
  await second.answer;
  assert.deepEqual(moves, [{parent: 'blog', index: null}]);
});
