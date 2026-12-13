import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';

// The package's own component-tags file (contracts/component-tags.v1.json of
// this repository), written by ui-source's scripts/generate-component-tags.mjs
// over the overlay and narrowed to the package by scripts/component-tags.mjs.
// Runs in the overlay (scripts/test.mjs): the cwd is ui-source at the pinned
// revision with the package laid over it; SF_PACKAGE_ROOT is this repository's
// components/ folder.

const overlay = resolve(fileURLToPath(new URL('..', import.meta.url)));
const packageRoot = process.env.SF_PACKAGE_ROOT;
const skip = packageRoot ? false : 'SF_PACKAGE_ROOT is not set (run through scripts/test.mjs)';
const load = async () => {
  const tags = await import(pathToFileURL(join(packageRoot, 'scripts/component-tags.mjs')).href);
  const {validateWithSchema} = await import(pathToFileURL(join(overlay, 'scripts/manifest-schema.mjs')).href);
  const schema = JSON.parse(readFileSync(join(overlay, 'src/core/contracts/component-tags.v1.schema.json'), 'utf8'));
  const committed = readFileSync(join(packageRoot, tags.OUTPUT), 'utf8');
  const fresh = await tags.packageComponentTags(overlay, {packageRoot});
  return {tags, schema, committed, contract: JSON.parse(committed), fresh, said: (value) => validateWithSchema(schema, value).map(({path, message}) => `${path} ${message}`)};
};

test('pro component tags: the file validates against the Framework schema and names package pro alone', {skip}, async () => {
  const {contract, said, tags} = await load();
  assert.equal(contract.$schema, tags.SCHEMA_ID);
  assert.deepEqual(said(contract), []);
  assert.deepEqual(Object.keys(contract.counts), ['pro']);
  assert.equal(contract.counts.pro, contract.entries.length);
  assert.deepEqual(contract.elsewhere, []);
  for (const entry of contract.entries) assert.equal(entry.package, 'pro', entry.tag);
});

test('pro component tags: the committed file is what the ui-source generator writes over the overlay', {skip}, async () => {
  const {committed, fresh, tags} = await load();
  assert.equal(committed, fresh.rendered, `${tags.OUTPUT} is stale: node scripts/component-tags.mjs --write`);
  const checked = spawnSync(process.execPath, [join(packageRoot, 'scripts/component-tags.mjs'), '--check', '--overlay', overlay], {encoding: 'utf8'});
  assert.equal(checked.status, 0, checked.stderr);
  // The generator is ui-source's own, read from the overlay, not a copy here.
  assert.equal(typeof fresh.generator.componentTags, 'function');
  assert.equal(typeof fresh.generator.sourceGaps, 'function');
});

test('pro component tags: every package folder and every former tag has its entry, with loaded_by and the passport version', {skip}, async () => {
  const {contract, tags} = await load();
  const byTag = new Map(contract.entries.map((entry) => [entry.tag, entry]));
  const folders = tags.packageFolders(packageRoot);
  assert.deepEqual(folders, [...(await import(pathToFileURL(join(packageRoot, 'scripts/overlay.mjs')).href)).PACKAGE_COMPONENTS].sort());
  for (const folder of folders) {
    const component = JSON.parse(readFileSync(join(packageRoot, 'src/smart', folder, 'component.json'), 'utf8'));
    const entry = byTag.get(component.tag);
    assert.ok(entry, `${folder}: ${component.tag} has no entry`);
    assert.deepEqual([entry.version, entry.id, entry.loaded_by, entry.rule], [component.version, component.id, 'loader', `cl-${folder}`], component.tag);
  }
  const reference = JSON.parse(readFileSync(join(overlay, 'src/core/contracts/packages/pro.package.json'), 'utf8'));
  for (const item of reference.provides) {
    for (const alias of item.element_aliases ?? []) {
      const entry = byTag.get(alias.from);
      assert.ok(entry, `${alias.from}: no entry`);
      assert.equal(entry.alias_of, item.element, alias.from);
      assert.equal(entry.version, byTag.get(item.element).version, alias.from);
    }
  }
  assert.equal(contract.entries.length, reference.provides.length + reference.provides.flatMap((item) => item.element_aliases ?? []).length);
});

test('pro component tags: a component removed from the file is a gap; the complete file has none', {skip}, async () => {
  const {contract, fresh, tags} = await load();
  const folders = tags.packageFolders(packageRoot);
  assert.deepEqual(tags.packageGaps(fresh.generator, overlay, contract.entries, folders), []);
  const without = contract.entries.filter((entry) => entry.tag !== 'sf-chat-window');
  assert.deepEqual(tags.packageGaps(fresh.generator, overlay, without, folders), [
    'sf-chat-window: defined in src/smart/chat-window/index.js, but no entry lists it (no component.json names it)',
    'sf-chat-window: listed by rule cl-chat-window (src/smart/chat-window/rule.js), but no component.json or tag alias defines it',
    'src/smart/chat-window: a folder of the package pro, but no entry lists its element (is it in ui-source\'s packages/pro.package.json provides?)',
  ]);
  const noAlias = contract.entries.filter((entry) => entry.tag !== 'sf-table');
  assert.deepEqual(tags.packageGaps(fresh.generator, overlay, noAlias, folders),
    ['sf-table: listed by rule cl-view-table (src/smart/view-table/rule.js), but no component.json or tag alias defines it']);
});
