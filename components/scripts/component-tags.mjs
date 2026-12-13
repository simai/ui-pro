#!/usr/bin/env node
// Usage: node scripts/component-tags.mjs --write|--check [--overlay <directory>] [--ui-source <checkout>] [--committed]
//
// The sf-* tags the component package pro ships, one entry per tag:
// contracts/component-tags.v1.json, in the format of the SIMAI Framework's own
// core/contracts/component-tags.v1.json (schema
// src/core/contracts/component-tags.v1.schema.json in ui-source). The
// Framework's file names pro under elsewhere and leaves its tags to this one.
//
// Not a second generator. ui-source's scripts/generate-component-tags.mjs is
// run as it is, from the overlay (scripts/overlay.mjs: ui-source at the
// revision framework.lock.json pins, with this repository laid over it), so
// it reads the package's component.json files, rule.js files and the tag
// aliases exactly as it reads the free ones, and it throws on any tag the
// overlay registers that no entry lists. In the overlay the generator already
// names every folder the Framework's package reference
// (src/core/contracts/packages/pro.package.json) provides with the package
// pro. This script only narrows its output to that package:
// - entries: the generator's entries whose package is pro;
// - counts: {pro: <entries>}; elsewhere: none (the free tags are the
//   Framework's file, which a page has already);
// - summary and $schema: this package's (the generator's describe the free
//   distribution);
// and applies the generator's own gap check (sourceGaps) to the package's
// folders alone, plus one the overlay cannot see: a folder of this package
// that the package reference does not provide would be counted as smart and
// fall out of this file, so every folder in PACKAGE_COMPONENTS and under
// src/smart must have its entry here.
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve, sep} from 'node:path';
import process from 'node:process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {PACKAGE_COMPONENTS, PACKAGE_NAME, PACKAGE_ROOT, materializeOverlay, readLock} from './overlay.mjs';

export const OUTPUT = 'contracts/component-tags.v1.json';
export const GENERATOR = 'scripts/generate-component-tags.mjs';
// The schema's $id: the package ships no copy of the schema; the Framework
// distribution carries it at core/contracts/component-tags.v1.schema.json.
export const SCHEMA_ID = 'https://simai.io/contracts/component-tags.v1.schema.json';

// ui-source's generator, from the overlay. A pinned ui-source older than the
// generator (ui-source cc540c024, pair ui-a3ed606b08dc, group build 32) has none.
export async function loadGenerator(overlay) {
  const file = join(overlay, GENERATOR);
  if (!existsSync(file)) {
    const {source} = readLock();
    throw new Error(`the pinned ui-source ${source.revision.slice(0, 12)} has no ${GENERATOR}: it arrived in ui-source cc540c024 (pair ui-a3ed606b08dc, group build 32); move framework.lock.json to that pair or later`);
  }
  return import(pathToFileURL(file).href);
}

// The package's own folders in the overlay: those under this repository's src/smart.
export const packageFolders = (packageRoot = PACKAGE_ROOT) => readdirSync(join(packageRoot, 'src/smart'), {withFileTypes: true})
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

const inFolders = (folders) => (file) => {
  const parts = file.split(sep);
  return parts[0] === 'src' && parts[1] === 'smart' && folders.includes(parts[2]);
};

// What the package registers but no entry of its file lists: the generator's
// sourceGaps over the package's folders, and each package folder without an
// entry whose id is smart.<folder>. -> messages, sorted; empty when complete.
export function packageGaps(generator, overlay, entries, folders) {
  const mine = inFolders(folders);
  const rules = new Map([...generator.loaderRuleTags(overlay)].filter(([, {file}]) => mine(file)));
  const smartDefines = new Map([...generator.smartElementDefines(overlay)].filter(([, file]) => mine(file)));
  const gaps = generator.sourceGaps({entries, rules, smartDefines});
  const ids = new Set(entries.filter((entry) => !entry.alias_of).map((entry) => entry.id));
  for (const folder of folders) {
    if (!ids.has(`smart.${folder}`)) gaps.push(`src/smart/${folder}: a folder of the package ${PACKAGE_NAME}, but no entry lists its element (is it in ui-source's packages/${PACKAGE_NAME}.package.json provides?)`);
  }
  return gaps.sort();
}

// The package's file from an overlay. Throws on a gap.
export async function packageComponentTags(overlay, {packageRoot = PACKAGE_ROOT} = {}) {
  const generator = await loadGenerator(overlay);
  const free = generator.componentTags(overlay);
  const entries = free.entries.filter((entry) => entry.package === PACKAGE_NAME);
  const folders = [...new Set([...packageFolders(packageRoot), ...PACKAGE_COMPONENTS])].sort();
  const gaps = packageGaps(generator, overlay, entries, folders);
  if (gaps.length) throw new Error(`component tags: the package ${PACKAGE_NAME} registers tags no entry lists:\n  ${gaps.join('\n  ')}`);
  const contract = {
    $schema: SCHEMA_ID,
    schema: free.schema,
    schema_version: free.schema_version,
    summary: `Every sf-* custom element tag the component package ${PACKAGE_NAME} ships, one entry per tag: the version of the `
      + 'component that defines it (its component.json), and loaded_by: loader when the Loader fetches the rule named in rule '
      + `as the tag appears (the package rule file smart/rule.js, for a page that declares SF_BOOT_CONFIG.packages.${PACKAGE_NAME}), `
      + 'page when the page must load its script itself. An old tag kept for a renamed element is an entry of its own with '
      + 'alias_of, since and remove_after. The free tags (core, smart) are in the SIMAI Framework\'s own '
      + 'core/contracts/component-tags.v1.json, which names this package under elsewhere; its schema is '
      + 'core/contracts/component-tags.v1.schema.json there. Generated by ui-source scripts/generate-component-tags.mjs over '
      + `the package overlay, narrowed to the package by simai/ui-pro components/scripts/component-tags.mjs; do not edit.`,
    counts: {[PACKAGE_NAME]: entries.length},
    elsewhere: [],
    entries,
  };
  return {contract, rendered: generator.render(contract), generator};
}

async function main(args) {
  const option = (name) => {
    const at = args.indexOf(name);
    return at === -1 ? undefined : args[at + 1];
  };
  let overlay = option('--overlay') ? resolve(option('--overlay')) : null;
  let scratch = null;
  if (!overlay) {
    scratch = mkdtempSync(join(tmpdir(), 'pro-component-tags-'));
    overlay = join(scratch, 'overlay');
    materializeOverlay(overlay, {uiSource: option('--ui-source'), committed: args.includes('--committed')});
  }
  try {
    const {rendered} = await packageComponentTags(overlay);
    const file = join(PACKAGE_ROOT, OUTPUT);
    if (args.includes('--write')) {
      writeFileSync(file, rendered);
      console.log(`${OUTPUT} written`);
      return 0;
    }
    const have = existsSync(file) ? readFileSync(file, 'utf8') : '';
    if (have !== rendered) {
      console.error(`${OUTPUT} is stale: it is not what the package's component.json, rules and tag aliases say; run node scripts/component-tags.mjs --write`);
      return 1;
    }
    console.log(`${OUTPUT} ok`);
    return 0;
  } finally {
    if (scratch) rmSync(scratch, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args.includes('--write') && !args.includes('--check')) {
    process.stderr.write('usage: node scripts/component-tags.mjs --write|--check [--overlay <directory>] [--ui-source <checkout>] [--committed]\n');
    process.exit(2);
  }
  main(args).then((code) => { process.exitCode = code; }, (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
