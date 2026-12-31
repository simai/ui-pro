import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';

// sf-editor-content 1.5.9: the bar over a chosen block said start, center, end, and its choices said
// aria-pressed in a look that draws no pressed state (2026-12-31).
const folder = new URL('../src/smart/editor-content/', import.meta.url);
const read = (name) => readFileSync(new URL(name, folder), 'utf8');
const words = (locale) => JSON.parse(read(`lang/${locale}.json`)).runtime;
const LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt-br', 'ru', 'zh-hans'];
// What the Framework's fields of the text blocks had without a word here (composition/builtins.mjs).
const ADDED = ['choice-align-center', 'choice-align-end', 'choice-align-start', 'choice-kind-current', 'choice-kind-default', 'choice-kind-done',
  'choice-look-frame', 'choice-look-stripe', 'choice-ratio-3/4', 'param-action_href', 'param-action_icon', 'param-action_label', 'param-align',
  'param-caption', 'param-code', 'param-content', 'param-hidden', 'param-kind', 'param-level', 'param-look', 'param-rows', 'param-source',
  'param-summary', 'param-widths'];

test('the words of a block\'s parameters are in every language, and every language is given to the element', () => {
  assert.deepEqual(readdirSync(new URL('lang/', folder)).sort(), LOCALES.map((locale) => `${locale}.json`));
  const given = /\n {4}lang: \{([^}]*)\}/u.exec(read('index.js'))[1].split(',').map((one) => one.split(':')[0].trim().replaceAll('"', ''));
  assert.deepEqual(given, LOCALES);
  for (const locale of LOCALES) assert.deepEqual(ADDED.filter((key) => !words(locale)[key]?.trim()), [], locale);
  assert.deepEqual(Object.keys(words('ru')).sort(), Object.keys(words('en')).sort());
});

test('a choice of the bar is a toggle whose pressed look the Framework draws', () => {
  const pressed = read('index.js').match(/<sf-button(?:-icon)? size="1\/3"[^>]*aria-pressed=[^>]*/gu);
  assert.equal(pressed.length, 2);
  for (const one of pressed) assert.match(one, /appearance="ghost" scheme="on-surface"/u);
});
