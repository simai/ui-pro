// A page over the built package for a browser probe: the free output with the
// set laid into smart/smart, served to http://probe.test/, each scene opened
// anew, its console held clean. A probe gives the page's markup and its steps.
import {resolve, join, extname, sep} from 'node:path';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {chromium, firefox, webkit} from 'playwright';

const TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.html': 'text/html', '.png': 'image/png'};

const ENGINES = {chromium, firefox, webkit};

/** 1440, 768 and 390 light, three loads each; 1440 and 390 dark. */
export const SCENES = [
  {width: 1440, theme: 'light', loads: 3}, {width: 1440, theme: 'dark', loads: 1}, {width: 768, theme: 'light', loads: 3},
  {width: 390, theme: 'light', loads: 3}, {width: 390, theme: 'dark', loads: 1},
];

const document_ = (theme, body, name) => `<!doctype html>
<html lang="ru" class="theme-${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,"><link rel="stylesheet" href="/distr/core/css/core.css">
<script>
window.sfPath = '/distr/'; window.sfSmartPath = '/distr/';
window.SF_BOOT_CONFIG = {cacheVersion: 'p', pluginListVersion: 'p', preloader: {enabled: false}, packages: {${name}: {base: '/distr/smart/'}}};
</script>
<script src="/distr/core/lang/ru.js"></script>
<script src="/distr/core/js/core.js"></script>
<style>html,body{background:var(--sf-surface-page);margin:0}body{padding:16px}</style>
</head><body>${body}</body></html>`;

/**
 * Runs `steps({page, scene, phone, want, press})` over `body` in every scene and
 * exits 1 with what was not as wanted, or prints `ok`. `body` is the markup, or
 * a function of the scene. `delay(path, scene)` holds a file back by that many ms.
 * `known`: [{text, why}], a message of the console that is not the package's, by its
 * whole text and with its reason; it is counted and printed as skipped.
 * `engines` are the browsers the scenes run in, Chromium alone when not given; a
 * scene's `engines` narrows them. Firefox has no phone of its own: its narrow scene
 * is a narrow window with touch. `scene.engine` names the browser of this run.
 */
export async function probe({ok, body, steps, scenes: given = SCENES, delay = () => 0, known = [], engines = ['chromium']}) {
  if (!process.argv[2]) throw new Error('Build output root is required');
  const out = resolve(process.argv[2]);
  // The package's own name, from its rule file.
  const name = /registerPackage\(\s*["']([a-z][a-z0-9-]*)["']/u.exec(readFileSync(join(out, 'smart', 'smart', 'rule.js'), 'utf8'))?.[1] ?? 'pro';
  const mounts = [['/distr/core/', join(out, 'core', 'core')], ['/distr/rule/', join(out, 'core', 'rule')],
    ['/distr/component/', join(out, 'component', 'component')], ['/distr/utility/', join(out, 'utility', 'utility')],
    ['/distr/smart/', join(out, 'smart', 'smart')]];
  const file = (path) => {
    for (const [prefix, root] of mounts) {
      if (!path.startsWith(prefix)) continue;
      const target = resolve(root, path.slice(prefix.length));
      if (target.startsWith(root + sep) && existsSync(target) && statSync(target).isFile()) return target;
    }
    return null;
  };
  const failures = [];
  const skipped = new Map();
  for (const engine of engines) {
  const scenes = given.filter((scene) => !scene.engines || scene.engines.includes(engine)).map((scene) => ({...scene, engine}));
  const browser = await ENGINES[engine].launch(engine !== 'chromium' ? {headless: true} : {headless: true, ignoreDefaultArgs: ['--hide-scrollbars'],
    ...(process.env.PROBE_CHANNEL ? {channel: process.env.PROBE_CHANNEL} : {})});
  try {
    for (const scene of scenes) for (let load = 1; load <= scene.loads; load += 1) {
      const phone = scene.width < 600;
      const want = (good, check, got = null) => { if (!good) failures.push({scene: `${engine === 'chromium' ? '' : engine} ${scene.name ?? ''} ${scene.width} ${scene.theme} load ${load}`.trim(), check, got}); };
      const context = await browser.newContext({viewport: {width: scene.width, height: phone ? 844 : 900}, colorScheme: scene.theme, hasTouch: phone, ...(engine === 'firefox' ? {} : {isMobile: phone})});
      await context.route('http://probe.test/**', async (route) => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname);
        const wait = delay(path, scene);
        if (wait) await new Promise((done) => { setTimeout(done, wait); });
        if (path === '/') return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: document_(scene.theme, typeof body === 'function' ? body(scene) : body, name)});
        const target = file(path);
        if (!target) return route.fulfill({status: 404, body: ''});
        const type = TYPES[extname(target)] ?? 'application/octet-stream';
        return route.fulfill({status: 200, contentType: /^(text|application\/json)/u.test(type) ? `${type}; charset=utf-8` : type, body: readFileSync(target)});
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        const one = message.type() === 'warning' && known.find(({text}) => text === message.text());
        if (one) return void skipped.set(one, (skipped.get(one) ?? 0) + 1);
        if (message.type() === 'error' || (engine === 'chromium' && message.type() === 'warning' && !/preload/u.test(message.text()))) errors.push(`${message.type()}: ${message.text().slice(0, 300)}`);
      });
      page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
      try {
        await page.goto('http://probe.test/');
        await steps({page, scene, phone, want, press: (locator) => (phone ? locator.first().tap() : locator.first().click())});
        want(errors.length === 0, 'the console is not clean', errors);
      } catch (error) {
        want(false, `probe error: ${error.message.split('\n')[0]}`, errors);
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  }
  for (const [{text, why}, times] of skipped) console.log(`SKIPPED ${times} times: ${text} -- ${why}`);
  if (failures.length) { console.error(JSON.stringify(failures, null, 2)); process.exit(1); }
  console.log(ok);
}
