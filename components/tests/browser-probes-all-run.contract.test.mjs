// Every browser probe of the package runs with the common run: four of them
// asked for a page served beside them and were left out, so for weeks nobody saw
// that two had fallen behind the components (2026-12-28).
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {serveLab} from './fixtures/probe-lab.mjs';

// In the overlay scripts/ is ui-source's: the package's own runner is read from its root.
const root = process.env.SF_PACKAGE_ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('the common run leaves no probe out and knows the roots each one asks for', () => {
  const runner = read('scripts/run-browser-probes.mjs');
  assert.doesNotMatch(runner, /needsLab|skipped/u);
  const known = [...runner.matchAll(/^ {2}\[\/(.+)\/u, \(\) =>/gmu)].map(([, pattern]) => new RegExp(pattern, 'u'));
  assert.equal(known.length, 4);
  const probes = readdirSync(join(root, 'tests/browser')).filter((name) => name.endsWith('.browser.mjs'));
  for (const name of ['composition-routing', 'loader-hidden-tab', 'table-intents', 'table-search-caret']) {
    assert.ok(probes.includes(`${name}.browser.mjs`), name);
    assert.match(read(`tests/browser/${name}.browser.mjs`), /serveLab\(process\.argv\[2\]/u, name);
  }
  for (const name of probes) {
    const source = read(`tests/browser/${name}`);
    assert.ok(known.some((pattern) => pattern.test(source)), `${name} asks for roots the run does not know`);
  }
});

test('a lab is served on a port of its own, and nothing outside its folders is', async () => {
  const output = mkdtempSync(join(tmpdir(), 'probe-lab-'));
  const put = (path) => { mkdirSync(dirname(join(output, path)), {recursive: true}); writeFileSync(join(output, path), path); };
  put('core/core/js/core.js');
  put('smart/smart/view-table/js/view-table.js');
  put('secret.txt');
  const labs = [];
  try {
    await assert.rejects(serveLab(undefined, 'table-intents-lab.html'), /Build output root is required/u);
    await assert.rejects(serveLab(output, 'no-such-page.html'), /the lab has no/u);
    for (const page of ['table-intents-lab.html', 'composition-routing-lab.html']) labs.push(await serveLab(output, page));
    assert.notEqual(labs[0].origin, labs[1].origin);
    for (const lab of labs) {
      const url = new URL(lab.url({dir: 'rtl'}));
      assert.equal(url.searchParams.get('assets'), `${lab.origin}/distr`);
      assert.equal((await fetch(url)).headers.get('content-type'), 'text/html; charset=utf-8');
      assert.equal(await (await fetch(`${lab.origin}/distr/core/js/core.js`)).text(), 'core/core/js/core.js');
      assert.equal((await fetch(`${lab.origin}/smart/..%2fsecret.txt`)).status, 404);
      assert.equal((await fetch(`${lab.origin}/secret.txt`)).status, 404);
    }
  } finally {
    await Promise.all(labs.map((lab) => lab.close()));
    rmSync(output, {force: true, recursive: true});
  }
});
