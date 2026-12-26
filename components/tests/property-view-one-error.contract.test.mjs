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
    fieldError: (words) => { calls.push(words); return ''; }, renderFieldValue: () => ''});
  const text = drawn(renderField({configuring: false, errors: new Map(error ? [['name', error]] : []), mayEdit: true, component: {}}, {key: 'name', label: 'Name'}, true));
  return {calls, lines: text.split('sf-property-view-field-error').length - 1, root};
}

test('the card draws no line of its own beside the control\'s under an edited field', () => {
  const {calls, lines} = render('Taken');
  assert.equal(lines, 0);
  assert.deepEqual(calls, ['Taken'], 'the one place that says it');
});

test('the control says it where it can, and is left clean after', async () => {
  const {FieldError} = await directive();
  const input = node('sf-input');
  const part = {type: 2, parentNode: {querySelector: () => value(input)}};
  const one = new FieldError(part);
  one.update(part, ['Taken']);
  assert.equal(input.getAttribute('error-message'), 'Taken');
  assert.ok(input.hasAttribute('invalid'));
  one.update(part, [null]);
  assert.deepEqual([...input.attributes.keys()], []);
});

test('the card says it where no control can', async () => {
  const {FieldError} = await directive();
  const plain = node('button');
  const part = {type: 2, parentNode: {querySelector: () => value(plain)}};
  const line = new FieldError(part).update(part, ['Taken']);
  assert.match(drawn(line), /sf-property-view-field-error color-error.*role="alert".*Taken/u);
});

async function directive() {
  const own = readFileSync(join(root, 'src/smart/field-renderers/index.js'), 'utf8').match(/OWN_ERROR_CONTROLS = Object\.freeze\((\[[^\]]*\])/u)[1];
  const {html, nothing} = await import('lit');
  const {Directive, PartType} = await import('lit/directive.js');
  return {FieldError: fromSource(`${CARD}/js/field-error.js`, 'FieldErrorDirective', {html, nothing, Directive, PartType, directive: (one) => one,
    OWN_ERROR_CONTROLS: JSON.parse(own.replaceAll("'", '"'))})};
}

test('the controls that say an error are the ones the pinned sf-form knows', (t) => {
  const form = join(root, 'src/smart/form/index.js');
  if (!existsSync(form)) return t.skip('no Framework sources beside the package');
  const list = (path) => [...readFileSync(path, 'utf8').match(/SPEAKING_TAGS = [^\[]*\[([^\]]*)\]/u)[1].matchAll(/'([^']+)'/gu)].map(([, tag]) => tag).sort();
  assert.deepEqual(list(errorFile), list(form));
});
