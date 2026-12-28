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
  const Editor = fromSource('src/smart/editor-content/index.js', 'SfContentEditor', {manifest: json('component.json'), aliases: json('aliases.json'), en: json('lang/en.json'), ru: json('lang/ru.json'),
    locate: (root, id) => ({node: root.slots.default.find((one) => one.id === id)})});
  const one = new Editor();
  // The drawn blocks: put in place of the ones before, which speak as they go.
  const host = {dataset: {}, replaceChildren() { const say = said; said = null; say?.(); }};
  Object.defineProperty(one, 'blocksElement', {value: host});
  for (const quiet of ['finishSession', 'markPicked', 'updateTabStop', 'redraw', 'remember', 'viewContext']) one[quiet] = () => {};
  one.querySelector = () => null;
  const change = (value) => one.onInner({type: 'change', stopPropagation() {}, target: {value, closest: () => ({dataset: {sfZoneSrc: 'n1'}, value})}});
  one.give = (next) => { one.document = next; one.adopt(); };
  one.focusIn = (value) => { said = () => change(value); };
  return {one, change, sent: () => one.events.filter(([name]) => name === 'change').map(([, {document}]) => [document.id, document.root.slots.default[0].data.src])};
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
