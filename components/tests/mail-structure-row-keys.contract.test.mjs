// sf-mail-structure 1.2.0: the row's keys are ui-mail's canvas keys, one set
// for both surfaces (ui-mail 0.15.0, BLOCK-CANVAS-SPEC item 11) -- ⌥↑ ⌥↓ ⌘D ⌫
// on a Mac, Alt+↑ Alt+↓ Ctrl+D ⌫ elsewhere. Measured on ui-mail (ui-control
// evidence 2026-12-14, 36 runs): the row menu drew ⌥↑ ⌥↓, nothing for
// «Дублировать» and ⌦ for «Удалить», and Ctrl/⌘+D on a row did nothing.
//
// The menu and the row read one table (KEYS in index.js) in the Framework
// notation; the Framework's formatter draws it and its parser hears it. The
// browser half (real keys on a focused row, the menu's caps, a Russian
// layout) is tests/browser/mail-structure-row-keys.browser.mjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import test from 'node:test';
import {formatShortcut, matchesShortcut, parseShortcuts} from '../src/core/js/shortcuts/keys.mjs';

const folder = resolve(import.meta.dirname, '..', 'src', 'smart', 'mail-structure');
const source = readFileSync(resolve(folder, 'index.js'), 'utf8');
const manifest = JSON.parse(readFileSync(resolve(folder, 'component.json'), 'utf8'));

// The two tables as index.js writes them (HEARD reads KEYS).
const table = (name, KEYS = {}) => {
  const found = new RegExp(`const ${name} = Object\\.freeze\\((\\{.*\\})\\);`, 'u').exec(source);
  assert.ok(found, `index.js declares ${name}`);
  return Function('KEYS', `return (${found[1]});`)(KEYS);
};
const KEYS = table('KEYS');
const HEARD = table('HEARD', KEYS);

test('the row keys are the canvas keys, in the Framework notation', () => {
  assert.deepEqual(KEYS, {up: 'alt+up', down: 'alt+down', duplicate: 'mod+d', remove: 'backspace'});
  assert.deepEqual(['up', 'down', 'duplicate', 'remove'].map((id) => formatShortcut(KEYS[id], true)), ['⌥↑', '⌥↓', '⌘D', '⌫']);
  assert.deepEqual(['up', 'down', 'duplicate', 'remove'].map((id) => formatShortcut(KEYS[id], false)), ['Alt+↑', 'Alt+↓', 'Ctrl+D', '⌫']);
});

test('the ⋯ menu draws the same table: every entry with a key reads it from KEYS', () => {
  const entries = /menuEntries\(row\) \{([\s\S]*?)\n {4}\}/u.exec(source)?.[1] ?? '';
  for (const id of ['up', 'down', 'duplicate', 'remove']) {
    assert.match(entries, new RegExp(`\\{id: "${id}",[^}]*shortcut: KEYS\\.${id}[,}\\s]`, 'u'), `menu entry ${id} draws KEYS.${id}`);
  }
  assert.doesNotMatch(entries, /shortcut: "/u, 'no hand-written key text in the menu');
});

test('the row hears what the menu draws, and Delete as a quiet alias', () => {
  const press = (init) => ({type: 'keydown', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init});
  const heard = (event, keys, apple) => parseShortcuts(keys).some((parsed) => matchesShortcut(event, parsed, apple));
  for (const apple of [true, false]) {
    const command = apple ? {metaKey: true} : {ctrlKey: true};
    assert.ok(heard(press({key: 'ArrowUp', code: 'ArrowUp', altKey: true}), HEARD.up, apple));
    assert.ok(heard(press({key: 'ArrowDown', code: 'ArrowDown', altKey: true}), HEARD.down, apple));
    assert.ok(heard(press({key: 'd', code: 'KeyD', ...command}), HEARD.duplicate, apple));
    // A Russian layout prints «в» on the D key: heard by the physical key.
    assert.ok(heard(press({key: 'в', code: 'KeyD', ...command}), HEARD.duplicate, apple));
    assert.ok(!heard(press({key: 'd', code: 'KeyD'}), HEARD.duplicate, apple), 'a bare d types, it does not copy');
    assert.ok(heard(press({key: 'Backspace', code: 'Backspace'}), HEARD.remove, apple));
    assert.ok(heard(press({key: 'Delete', code: 'Delete'}), HEARD.remove, apple));
  }
  assert.equal(HEARD.duplicate, KEYS.duplicate);
  assert.equal(parseShortcuts(HEARD.remove)[0].key, KEYS.remove, 'the alias is heard, the menu draws the first');
});

test('Ctrl/⌘+D is the registry\'s, in the element\'s scope, taking over the bookmark', () => {
  const registration = /registry\.register\(DUPLICATE_ID, KEYS\.duplicate,[\s\S]*?\n {8}\}\);/u.exec(source)?.[0] ?? '';
  assert.ok(registration, 'onConnected registers KEYS.duplicate in SF.shortcuts');
  assert.match(registration, /scope: "component"/u);
  assert.match(registration, /element: this/u);
  assert.match(registration, /overrides: "browser"/u);
  assert.match(source, /onDisconnected\(\) \{\s*this\._duplicateKey\?\.\(\);/u, 'the entry is taken back on disconnect');
  // Under a core without SF.shortcuts the row hears it itself.
  assert.match(source, /heard\(event, HEARD\.duplicate\)\) \{[\s\S]*?this\.duplicate\(\{id\}\);/u);
});

test('component.json says the same keys', () => {
  assert.equal(manifest.keyboard.row['Mod+D'], 'duplicate');
  assert.equal(manifest.keyboard.row.Backspace, 'delete');
  assert.equal(manifest.keyboard.row.Delete, 'delete');
  assert.equal(manifest.accessibility.keys['Mod+D'], 'duplicate');
  assert.equal(manifest.accessibility.keys.Backspace, 'delete');
});
