import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';

// The probe runners lay the package into a private smart/smart beside the free
// components (scripts/probe-output.mjs). A free output whose smart/smart, or a
// folder below it, is a symbolic link to a shared tree (../ui) must leave that
// tree byte for byte as it was: before 2026-12-14 the runners copied the link
// as a link and wrote the package folders through it (ui-control evidence
// 2026-12-14-pro-mail-structure-keys-accept, note N1). The suite runs in the
// overlay; the package folder is SF_PACKAGE_ROOT (scripts/test.mjs).
const root = resolve(import.meta.dirname, '..');
const packageRoot = resolve(process.env.SF_PACKAGE_ROOT ?? join(root, '..'));
const {stagePackageSmart} = await import(pathToFileURL(join(packageRoot, 'scripts', 'probe-output.mjs')).href);

// Path -> sha256 of every file under <folder>, and the folder list, so an added
// folder or file counts as a change too.
function snapshot(folder) {
  const out = {};
  const walk = (current) => {
    for (const entry of readdirSync(current, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(current, entry.name);
      const key = relative(folder, path);
      if (entry.isSymbolicLink()) out[key] = 'link';
      else if (entry.isDirectory()) { out[`${key}/`] = 'dir'; walk(path); }
      else out[key] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  };
  walk(folder);
  return out;
}

function write(path, text) {
  mkdirSync(join(path, '..'), {recursive: true});
  writeFileSync(path, text);
}

// A temporary "shared" tree, a free output linking into it, a package output
// and a staging root -- never the real ../ui.
function fixture(linkAt) {
  const base = mkdtempSync(join(tmpdir(), 'probe-output-staging-'));
  const shared = join(base, 'shared', 'smart', 'smart');
  write(join(shared, 'button', 'button.js'), 'export const free = "button";\n');
  write(join(shared, 'rule.js'), 'export const rule = "free";\n');
  const free = join(base, 'free');
  mkdirSync(join(free, 'smart'), {recursive: true});
  if (linkAt === 'smart/smart') {
    symlinkSync(shared, join(free, 'smart', 'smart'));
  } else {
    // smart/smart is a real folder; one component folder in it is the link.
    write(join(free, 'smart', 'smart', 'field', 'field.js'), 'export const free = "field";\n');
    symlinkSync(join(shared, 'button'), join(free, 'smart', 'smart', 'button'));
  }
  const built = join(base, 'package');
  write(join(built, 'smart', 'mail-structure', 'mail-structure.js'), 'export const pro = "mail-structure";\n');
  write(join(built, 'smart', 'pro-rule.js'), 'export const rule = "pro";\n');
  const staging = join(base, 'overlay', '.probe-output');
  mkdirSync(join(staging, 'smart'), {recursive: true});
  return {base, shared: join(base, 'shared'), free, built, staging};
}

for (const linkAt of ['smart/smart', 'smart/smart/button']) {
  test(`probe staging leaves a shared tree linked at ${linkAt} unchanged and stages a private copy`, () => {
    const {base, shared, free, built, staging} = fixture(linkAt);
    try {
      const before = snapshot(shared);
      const destination = join(staging, 'smart', 'smart');
      stagePackageSmart({stagingRoot: staging, freeSmart: join(free, 'smart', 'smart'), packageSmart: join(built, 'smart'), destination});
      assert.deepEqual(snapshot(shared), before, 'the shared tree keeps its bytes');
      assert.ok(!existsSync(join(shared, 'smart', 'smart', 'mail-structure')), 'no package folder in the shared tree');
      assert.ok(!lstatSync(destination).isSymbolicLink(), 'the staged smart/smart is a folder of its own');
      const staged = snapshot(destination);
      assert.ok(!Object.values(staged).includes('link'), 'no link left in the staged tree');
      assert.equal(readFileSync(join(destination, 'button', 'button.js'), 'utf8'), 'export const free = "button";\n', 'the free bytes, copied');
      assert.equal(readFileSync(join(destination, 'mail-structure', 'mail-structure.js'), 'utf8'), 'export const pro = "mail-structure";\n', 'the package bytes, staged');
      assert.ok(existsSync(join(destination, 'pro-rule.js')), 'the package rule file, staged');
    } finally {
      rmSync(base, {force: true, recursive: true});
    }
  });
}

test('probe staging refuses a staging folder that is itself a link', () => {
  const {base, shared, free, built, staging} = fixture('smart/smart/button');
  try {
    const before = snapshot(shared);
    rmSync(join(staging, 'smart'), {recursive: true});
    symlinkSync(join(shared, 'smart'), join(staging, 'smart'));
    assert.throws(() => stagePackageSmart({stagingRoot: staging, freeSmart: join(free, 'smart', 'smart'), packageSmart: join(built, 'smart'), destination: join(staging, 'smart', 'smart')}),
      /symbolic link/u);
    assert.deepEqual(snapshot(shared), before, 'the shared tree keeps its bytes');
  } finally {
    rmSync(base, {force: true, recursive: true});
  }
});

test('probe staging refuses a package folder that would replace a free one', () => {
  const {base, free, built, staging} = fixture('smart/smart/button');
  try {
    write(join(built, 'smart', 'field', 'field.js'), 'export const pro = "field";\n');
    assert.throws(() => stagePackageSmart({stagingRoot: staging, freeSmart: join(free, 'smart', 'smart'), packageSmart: join(built, 'smart'), destination: join(staging, 'smart', 'smart')}),
      /would replace the free smart\/field/u);
  } finally {
    rmSync(base, {force: true, recursive: true});
  }
});

for (const [label, outside] of [
  ['a sibling whose name starts with the root\'s (/a/b vs /a/bc)', (staging) => `${staging}-x`],
  ['a folder above the root', (staging) => join(staging, '..', 'elsewhere')],
  ['the root itself', (staging) => staging],
]) {
  test(`probe staging refuses a destination outside its own root: ${label}`, () => {
    const {base, free, built, staging} = fixture('smart/smart');
    try {
      const root = outside(staging);
      const destination = root === staging ? staging : join(root, 'smart', 'smart');
      // A file where the refused destination is: it must survive (no rmSync there).
      write(join(destination, 'keep.txt'), 'keep\n');
      assert.throws(() => stagePackageSmart({stagingRoot: staging, freeSmart: join(free, 'smart', 'smart'), packageSmart: join(built, 'smart'), destination}),
        /writes only inside/u);
      assert.equal(readFileSync(join(destination, 'keep.txt'), 'utf8'), 'keep\n', 'the refused destination is not touched');
      assert.ok(!existsSync(join(destination, 'mail-structure')), 'nothing staged there');
    } finally {
      rmSync(base, {force: true, recursive: true});
    }
  });
}

test('probe staging fails when a copy step leaves a link behind (the final guard)', () => {
  const {base, shared, free, built, staging} = fixture('smart/smart/button');
  try {
    const before = snapshot(shared);
    // A copy that keeps links as links, as cpSync({recursive: true}) does.
    const keepsLinks = (from, to) => cpSync(from, to, {recursive: true});
    assert.throws(() => stagePackageSmart({stagingRoot: staging, freeSmart: join(free, 'smart', 'smart'), packageSmart: join(built, 'smart'), destination: join(staging, 'smart', 'smart'), copy: keepsLinks}),
      /left symbolic links in .*: button/u);
    assert.deepEqual(snapshot(shared), before, 'the shared tree keeps its bytes');
  } finally {
    rmSync(base, {force: true, recursive: true});
  }
});

test('the browser and manifest probe runners stage smart/smart only through the shared helper', () => {
  for (const script of ['run-browser-probes.mjs', 'run-manifest-probes.mjs']) {
    const source = readFileSync(join(packageRoot, 'scripts', script), 'utf8');
    assert.match(source, /import \{stagePackageSmart\} from '\.\/probe-output\.mjs';/u, `${script} imports the helper`);
    assert.match(source, /stagePackageSmart\(\{/u, `${script} calls the helper`);
    assert.doesNotMatch(source, /\bcpSync\b/u, `${script} copies nothing itself`);
  }
});
