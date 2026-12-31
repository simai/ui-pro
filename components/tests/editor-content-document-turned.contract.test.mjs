import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {fromSource} from './fixtures/class-harness.mjs';

// The address typed for a picture of one page, and the host gives the editor another page
// (sf-editor-content 1.5.6): Chrome says the field's last change as the render takes it off,
// and the block of the next page has the same number.
const json = (name) => JSON.parse(readFileSync(new URL(`../src/smart/editor-content/${name}`, import.meta.url), 'utf8'));
const page = (id) => ({schema: 'simai.composition.document', id, root: {id: 'root', type: 'content.document', slots: {default: [{id: 'n1', type: 'content.figure', data: {}}]}}});
function editor() {
  let said = null;
  let actions = null;
  const Editor = fromSource('src/smart/editor-content/index.js', 'SfContentEditor', {manifest: json('component.json'), aliases: json('aliases.json'), en: json('lang/en.json'), ru: json('lang/ru.json'),
    ...Object.fromEntries(['ar', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'ptbr', 'zhhans'].map((name) => [name, {}])),
    elementFromManifest: (_manifest, {base, actions: given}) => { actions = given; return base; }, URL: {createObjectURL: () => 'blob:', revokeObjectURL() {}},
    locate: (root, id) => ({node: root.slots?.default.find((one) => one.id === id)})});
  const one = new Editor();
  // The drawn blocks: put in place of the ones before, which speak as they go.
  const host = {dataset: {}, replaceChildren() { const say = said; said = null; say?.(); }};
  Object.defineProperty(one, 'blocksElement', {value: host});
  for (const quiet of ['finishSession', 'markPicked', 'updateTabStop', 'redraw', 'remember', 'viewContext', 'say', 'sfWord']) one[quiet] = () => {};
  one.querySelector = () => null;
  const change = (value) => one.onInner({type: 'change', stopPropagation() {}, target: {value, closest: () => ({dataset: {sfZoneSrc: 'n1'}, value})}});
  one.give = (next) => { one.document = next; one.adopt(); };
  one.focusIn = (value) => { said = () => change(value); };
  const answer = (given) => ({...actions['answer-file'].call(one, given)});
  return {one, change, answer, sent: () => one.events.filter(([name]) => name === 'change').map(([, {document}]) => [document.id, document.root.slots.default[0].data.src])};
}

test('an address typed for a picture of one page is not written into the next page', () => {
  const {one, sent} = editor();
  one.give(page('first'));
  one.focusIn('https://first.test/a.png');
  one.give(page('second'));
  assert.deepEqual([sent(), one.doc.id, one.doc.root.slots.default[0].data], [[], 'second', {}]);
});

test('on its own page the address is written', () => {
  const {one, change, sent} = editor();
  one.give(page('first'));
  change('https://first.test/a.png');
  assert.deepEqual(sent(), [['first', 'https://first.test/a.png']]);
});

// sf-editor-content 1.5.7: an upload and an open address field belong to their page.
const PICTURE = {type: 'image/png', name: 'a.png', size: 1};
test('a picture chosen on one page and answered on the next is written nowhere, and the answer says so', () => {
  const {one, answer, sent} = editor();
  one.give(page('first'));
  one.takeFile('n1', PICTURE);
  one.linking.add('n1');
  one.give(page('second'));
  assert.deepEqual([one.uploads.size, one.linking.size], [0, 0], 'nothing of the first page is drawn in the second');
  assert.deepEqual(answer({block: 'n1', progress: 50}), {outcome: 'refused', reason: 'unknown'});
  assert.deepEqual(answer({block: 'n1', value: 'files/a.png', href: 'https://first.test/a.png'}), {outcome: 'refused', reason: 'unknown'});
  assert.deepEqual([one.doc.root.slots.default[0].data, sent()], [{}, []]);
});

test('the same page given back by the host, as sent or put in order, keeps the file on its way', () => {
  for (const back of [(own) => own, (own) => ({...own, root: {...own.root, data: {title: 'In order'}}})]) {
    const {one, answer, sent} = editor();
    one.give(page('first'));
    one.takeFile('n1', PICTURE);
    one.linking.add('n2');
    one.changed('typing');
    one.give(back(JSON.parse(one.sent)));
    assert.deepEqual(answer({block: 'n1', value: 'files/a.png'}), {outcome: 'applied'});
    assert.deepEqual(sent().at(-1), ['first', 'files/a.png']);
  }
});

test('on the same page a block that is another one by now takes no file', () => {
  const {one, answer} = editor();
  one.give(page('first'));
  one.takeFile('n1', PICTURE);
  const next = page('first');
  next.root.slots.default[0] = {id: 'n1', type: 'content.paragraph', data: {text: 'Text'}};
  one.give(next);
  assert.equal(answer({block: 'n1', value: 'files/a.png'}).outcome, 'refused');
  assert.deepEqual(one.doc.root.slots.default[0].data, {text: 'Text'});
});

test('an address typed as the host gives the same page put in order is kept', () => {
  const {one, sent} = editor();
  one.give(page('first'));
  one.focusIn('https://first.test/a.png');
  one.give({...page('first'), root: {...page('first').root, data: {title: 'In order'}}});
  assert.deepEqual([one.doc.root.data.title, sent()], ['In order', [['first', 'https://first.test/a.png']]]);
});

test('an address typed for a block that is a paragraph by now is written nowhere', () => {
  const {one, sent} = editor();
  one.give(page('first'));
  one.focusIn('https://first.test/a.png');
  const next = page('first');
  next.root.slots.default[0] = {id: 'n1', type: 'content.paragraph', data: {text: 'Text'}};
  one.give(next);
  assert.deepEqual([one.doc.root.slots.default[0].data, sent()], [{text: 'Text'}, []]);
});
