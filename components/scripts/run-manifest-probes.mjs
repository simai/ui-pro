#!/usr/bin/env node
// Usage: node scripts/run-manifest-probes.mjs <free output> <package output> [folder ...] [--overlay <directory>]
//
// The conformance probes of standard simai.smart-component 1.3.8 §12 (gate
// 20) for the package components: every src/smart/<folder>/probe.json of this
// repository, on the built bytes with the real Loader, the package declared as
// a page declares it (SF_BOOT_CONFIG.packages.pro, or the name the build
// registers while the former name larena is still taken).
//
// It runs ui-source's one runner for them (tests/browser/manifest-probes.browser.mjs
// at the pinned revision, from the overlay), so a package probe means what a
// free probe means. The runner's page declares no package; this script gives it
// the one line that does, and refuses to run when that line is not where it
// was (the runner moved on and this script must follow).
//
// <free output> is the free Framework the package was built against: a product
// output root (core/core, smart/smart, …) or the `distr` of the ui
// distribution (core, smart, …). <package output> holds smart/<folder> and
// smart/rule.js (ui-builder's run-package-product-build.cjs).
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {PACKAGE_ROOT, materializeOverlay, packageNameOf} from './overlay.mjs';
import {linkOverlayPlaywright} from './playwright-local.mjs';
import {stagePackageSmart} from './probe-output.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--overlay');
const overlay = resolve(at === -1 ? join(PACKAGE_ROOT, '.overlay') : args[at + 1]);
const [freeInput, packageInput, ...folders] = args.filter((value, index) => !value.startsWith('--') && (at === -1 || index !== at + 1));
if (!freeInput || !packageInput) throw new Error('usage: run-manifest-probes.mjs <free output> <package output> [folder ...] [--overlay <directory>]');
const free = resolve(freeInput);
const built = resolve(packageInput);
if (!existsSync(join(built, 'smart', 'rule.js'))) throw new Error(`the package output has no smart/rule.js: ${built}`);
if (!existsSync(overlay)) materializeOverlay(overlay);
// Before any probe: the overlay's playwright is this folder's pinned devDependency
// (scripts/playwright-local.mjs), never a copy above the repository.
linkOverlayPlaywright(overlay);

// One output root in the product layout, the package's folders and its rule
// file inside smart/smart beside the free components.
// The runner reads <root>/core/core, core/rule, component/component,
// smart/smart and utility/utility.
const products = {core: ['core', 'core'], rule: ['core', 'rule'], component: ['component', 'component'], smart: ['smart', 'smart'], utility: ['utility', 'utility']};
const layout = existsSync(join(free, 'core', 'core', 'js', 'core.js')) ? 'product' : existsSync(join(free, 'core', 'js', 'core.js')) ? 'distr' : '';
if (!layout) throw new Error(`no core/js/core.js under ${free} (a product output root or a ui distr)`);
const combined = join(overlay, '.manifest-probe-output');
rmSync(combined, {force: true, recursive: true});
for (const [product, [folder, inner]] of Object.entries(products)) {
  const from = layout === 'product' ? join(free, folder, inner) : join(free, product);
  if (!existsSync(from)) throw new Error(`the free output has no ${product}: ${free}`);
  mkdirSync(join(combined, folder), {recursive: true});
  // smart/smart is a private copy, links followed (scripts/probe-output.mjs):
  // the package folders go into it, never through a link into the free output
  // or the shared tree it may point at. The other products are only read.
  if (product === 'smart') stagePackageSmart({stagingRoot: combined, freeSmart: from, packageSmart: join(built, 'smart'), destination: join(combined, folder, inner)});
  else symlinkSync(from, join(combined, folder, inner));
}

// The free runner, with the page declaring the package. The runner resolves
// probes from <overlay>/src/smart, where this repository's folders are laid.
const runner = join(overlay, 'tests', 'browser', 'manifest-probes.browser.mjs');
const source = readFileSync(runner, 'utf8');
const anchor = 'window.SF_BOOT_CONFIG={preloader:{enabled:false}};';
if (source.split(anchor).length !== 2) throw new Error(`${runner}: the page's SF_BOOT_CONFIG line moved; this script must follow it`);
const declared = join(overlay, 'tests', 'browser', '.manifest-probes.package.browser.mjs');
const name = packageNameOf(join(built, 'smart', 'rule.js'));
writeFileSync(declared, source.replace(anchor, `window.SF_BOOT_CONFIG={preloader:{enabled:false},packages:{${name}:{base:'/distr/smart/'}}};`));
const own = folders.length ? folders : readdirSync(join(PACKAGE_ROOT, 'src', 'smart')).filter((folder) => existsSync(join(PACKAGE_ROOT, 'src', 'smart', folder, 'probe.json')));
const result = spawnSync(process.execPath, [declared, combined, ...own], {cwd: overlay, stdio: 'inherit'});
process.exitCode = result.status ?? 1;
