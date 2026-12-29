import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {drawn, fromSource} from './fixtures/class-harness.mjs';

// A field's error is said once: by the control where it can say it, by the
// card's line where it cannot (View's sf-view-properties 1.40.2).
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CARD = 'src/smart/view-properties';
const errorFile = join(root, CARD, 'js/field-error.js');

const node = (tag, more = {}) => {
  const attributes = new Map(Object.entries(more));
  return {localName: tag, closest: () => null, querySelector: () => null, attributes,
    hasAttribute: (name) => attributes.has(name), getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, String(value)), removeAttribute: (name) => attributes.delete(name)};
};
// The value of one field, holding `controls`.
const value = (...controls) => ({
  querySelectorAll: (selector) => controls.filter((one) => selector.split(', ').includes(one.localName)),
  querySelector: (selector) => (selector.includes('input:not') ? controls[0] : null),
});
function render(error, root) {
  const calls = [];
  const renderField = fromSource(`${CARD}/js/templates/default.js`, 'renderField', {
    fieldError: (words) => { calls.push(words ?? null); return ''; }, renderFieldValue: () => ''});
  const text = drawn(renderField({configuring: false, errors: new Map(error ? [['name', error]] : []), mayEdit: true, component: {}}, {key: 'name', label: 'Name'}, true));
  return {calls, lines: text.split('sf-property-view-field-error').length - 1, root};
}

test('the card draws no line of its own beside the control\'s under an edited field', () => {
  const {calls, lines} = render('Taken');
  assert.equal(lines, 0);
  assert.deepEqual(calls, ['Taken'], 'the one place that says it');
});

test('the control says it where it can, and is left clean after', () => {
  const {FieldError} = directive();
  const input = node('sf-input');
  const part = {type: 2, parentNode: {querySelector: () => value(input)}};
  const one = new FieldError(part);
  one.update(part, ['Taken']);
  assert.equal(input.getAttribute('error-message'), 'Taken');
  assert.ok(input.hasAttribute('invalid'));
  one.update(part, [null]);
  assert.deepEqual([...input.attributes.keys()], []);
});

test('the card says it where no control can', () => {
  const {FieldError} = directive();
  const plain = node('button');
  const part = {type: 2, parentNode: {querySelector: () => value(plain)}};
  const line = new FieldError(part).update(part, ['Taken']);
  assert.match(drawn(line), /sf-property-view-field-error color-error.*role="alert".*Taken/u);
});

// lit's part numbers and base class: the package's tests run without node_modules.
function directive() {
  const own = readFileSync(join(root, 'src/smart/field-renderers/index.js'), 'utf8').match(/OWN_ERROR_CONTROLS = Object\.freeze\((\[[^\]]*\])/u)[1];
  return {FieldError: fromSource(`${CARD}/js/field-error.js`, 'FieldErrorDirective', {Directive: class {}, PartType: {CHILD: 2}, directive: (one) => one,
    OWN_ERROR_CONTROLS: JSON.parse(own.replaceAll("'", '"'))})};
}

// A phone half typed, another section and back (sf-view-properties 1.42.21): the control
// that said it is gone, the text and the shut Save stay.
const HALF = 'Not whole';
const own = {own: true};
const at = (...controls) => ({type: 2, parentNode: {querySelector: () => value(...controls)}});
const says = (input) => [input.getAttribute('error-message'), input.hasAttribute('invalid')];

test('a field drawn anew with a mistake its control reported says it, and lets go the moment it is right', () => {
  const {FieldError} = directive();
  const input = node('sf-input');
  const one = new FieldError(at(input));
  one.update(at(input), [HALF, own]);
  assert.deepEqual(says(input), [HALF, true]);
  one.update(at(input), [HALF, own]);
  assert.deepEqual(says(input), [HALF, true], 'typed on and not whole yet');
  one.update(at(input), [null, {own: false}]);
  assert.deepEqual([...input.attributes.keys()], [], 'right');
  one.update(at(input), [HALF, own]);
  assert.deepEqual(says(input), [null, false], 'typed wrong again in this control: its own to say');
});

test('the control a mistake is made in says it alone, and one that says it already is left as it is', () => {
  const {FieldError} = directive();
  const typed = node('sf-input');
  const one = new FieldError(at(typed));
  one.update(at(typed), [undefined, {own: false}]);
  one.update(at(typed), [HALF, own]);
  assert.deepEqual([...typed.attributes.keys()], []);
  const amount = node('sf-input', {invalid: '', 'error-message': 'At most 100'});
  const other = new FieldError(at(amount));
  other.update(at(amount), ['At most 100', own]);
  other.update(at(amount), [null, {own: false}]);
  assert.deepEqual(says(amount), ['At most 100', true], 'drawn and taken off by its own template');
  const rows = {...value(node('sf-input')), querySelector: (selector) => (selector.includes('.sf-view-items') ? {} : null)};
  const part = {type: 2, parentNode: {querySelector: () => rows}};
  assert.equal(drawn(new FieldError(part).update(part, ['Cells are wrong', own])), '', 'the rows say it in their cells');
});

test('the card hands the mistake a control reported to the one place that says it', () => {
  const calls = [];
  const renderField = fromSource(`${CARD}/js/templates/default.js`, 'renderField', {fieldError: (...given) => { calls.push(given); return ''; }, renderFieldValue: () => ''});
  const draw = (controlErrors, editing) => renderField({errors: new Map([['name', HALF]]), controlErrors, mayEdit: true, component: {}}, {key: 'name'}, editing);
  draw(new Set(['name']), true);
  draw(new Set(), true);
  draw(new Set(['name']), false);
  assert.deepEqual(calls.map(([words, more]) => [words, more?.own]), [[HALF, true], [HALF, false], [null, true]]);
});

test('the controls that say an error are the ones the pinned sf-form knows', (t) => {
  const form = join(root, 'src/smart/form/index.js');
  if (!existsSync(form)) return t.skip('no Framework sources beside the package');
  const list = (path) => [...readFileSync(path, 'utf8').match(/SPEAKING_TAGS = [^\[]*\[([^\]]*)\]/u)[1].matchAll(/'([^']+)'/gu)].map(([, tag]) => tag).sort();
  assert.deepEqual(list(errorFile), list(form));
});
