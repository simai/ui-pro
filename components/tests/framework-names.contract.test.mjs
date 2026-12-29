import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import test from 'node:test';

// The table, the card and the view write the names SIMAI Framework gives its parts now. The
// former ones are read until 2027-01-01 at the latest, and each is noted on the console of
// the page. Every name here is in the Framework revision of framework.lock.json.
const root = resolve(import.meta.dirname, '..');
const FORMER = {
  'sf-sortable-move, not sf-sortable-intent': /sf-sortable-intent/u,
  'a dropdown is bordered, not outlined': /<sf-dropdown\b[^`]*?appearance="outlined"/u,
  'an icon button is ghost, not link': /<sf-button-icon\b[^>]*?appearance="link"/u,
  'an icon button is on-surface-variant, not secondary': /<sf-button-icon\b[^>]*?scheme="secondary"/u,
  'what a tag carries is its kind, not its type': /<sf-tag\b[^>]*?\stype=/u,
  'a tag asks to go by sf-tag-close, not close': /<sf-tag\b[^`]*?\s@close=/u,
};
const sources = ['view', 'view-properties', 'view-table'].flatMap((folder) => readdirSync(resolve(root, 'src/smart', folder), {recursive: true})
  .filter((name) => name.endsWith('.js')).map((name) => [`${folder}/${name}`, readFileSync(resolve(root, 'src/smart', folder, name), 'utf8')]));

for (const [name, former] of Object.entries(FORMER)) test(name, () => {
  assert.deepEqual(sources.filter(([, text]) => former.test(text)).map(([file]) => file), []);
});

test('an option of a dropdown has a label, not a text', () => {
  const drawn = sources.flatMap(([file, text]) => [...text.matchAll(/(?:type: ['"](?:text|checkbox)['"]|kind: 'icon'),[^}]*?\b(text|label): /gu)].map((found) => [file, found[1]]));
  assert.ok(drawn.length >= 6);
  assert.deepEqual(drawn.filter(([, name]) => name === 'text'), []);
});
