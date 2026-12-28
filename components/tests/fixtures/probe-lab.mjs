// The page a probe drives over HTTP, for probes that need a served address (the
// Loader fetching by URL, a hidden tab): the Build output root and the fixture
// pages of tests/fixtures/, on a free port of 127.0.0.1 that the system picks.
// The probe starts it itself and closes it, so it needs nothing served beside it
// and runs with every other probe (scripts/run-browser-probes.mjs).
//
//   /lab/<page>.html                 tests/fixtures/<page>.html
//   /distr/core|component|utility/   the products, laid out as ui's distr/
//   /distr/rule/                     the Loader's rules
//   /smart/smart/                    the Smart components with the package
//   /ui-source/                      the overlay (the icon subset fixture asks for it by this name)
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const FIXTURES = fileURLToPath(new URL('.', import.meta.url));
const OVERLAY = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
};

export async function serveLab(output, fixture) {
  if (!output) throw new Error('Build output root is required');
  const out = resolve(output);
  const roots = [
    ['/lab/', FIXTURES],
    ['/distr/core/', join(out, 'core', 'core')],
    ['/distr/component/', join(out, 'component', 'component')],
    ['/distr/utility/', join(out, 'utility', 'utility')],
    ['/distr/rule/', join(out, 'core', 'rule')],
    ['/smart/', join(out, 'smart')],
    ['/ui-source/', OVERLAY],
  ].map(([prefix, folder]) => [prefix, resolve(folder)]);
  const absent = [
    join(out, 'core/core/js/core.js'), join(out, 'smart/smart/view-table/js/view-table.js'), join(FIXTURES, fixture),
  ].filter((path) => !existsSync(path));
  if (absent.length) throw new Error(`the lab has no ${absent.join(', ')}`);

  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const [prefix, folder] = roots.find(([start]) => path.startsWith(start));
      const file = resolve(folder, path.slice(prefix.length));
      if (!file.startsWith(folder + sep)) throw new Error('outside the lab');
      const bytes = await readFile(file);
      response.writeHead(200, {'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': bytes.length});
      response.end(bytes);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const paths = {assets: `${origin}/distr`, smart: `${origin}/smart`, source: `${origin}/ui-source`};
  return {
    origin,
    url: (query = {}) => `${origin}/lab/${fixture}?${new URLSearchParams({...paths, ...query})}`,
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}
