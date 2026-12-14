// The one staging step of the package probe runners (run-browser-probes.mjs,
// run-manifest-probes.mjs): a private smart/smart holding the free Smart
// components and, beside them, the package folders and the package rule file.
//
// The free output may hold symbolic links: a base built by linking smart/smart
// (or anything below it) to the shared ../ui checkout is one. A plain
// cpSync(..., {recursive: true}) copies such a link as a link, and the package
// folders copied in next then land where the link points -- in the shared tree
// (ui-control evidence 2026-12-14-pro-mail-structure-keys-accept, note N1).
// So every copy here dereferences -- by its own walk: Node's cpSync honours
// dereference only for the folder it is given, and still copies a link below it
// as a link (Node 24.21) -- nothing is written before the destination is
// proven to be a real folder of its own, and the staged tree is walked
// afterwards: a link left anywhere in it is an error, never a path written
// through.
import {copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync} from 'node:fs';
import {dirname, isAbsolute, join, relative, sep} from 'node:path';

// Throws when <path> or any folder above it up to <root> is a symbolic link.
function assertNoLinkOnPath(root, path) {
  const steps = relative(root, path).split(sep).filter(Boolean);
  let current = root;
  for (const step of [null, ...steps]) {
    if (step) current = join(current, step);
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
      throw new Error(`probe staging refuses to write through a symbolic link: ${current}`);
    }
  }
}

// Copies <from> to the new path <to>, following every link: files become files,
// folders become folders. A folder met twice on one branch (a link cycle) is an
// error.
function copyFollowingLinks(from, to, seen = new Set()) {
  const stat = statSync(from);
  if (stat.isDirectory()) {
    const real = realpathSync(from);
    if (seen.has(real)) throw new Error(`probe staging met a link cycle at ${from}`);
    mkdirSync(to);
    for (const name of readdirSync(from)) copyFollowingLinks(join(from, name), join(to, name), new Set([...seen, real]));
  } else if (stat.isFile()) {
    copyFileSync(from, to);
  } else {
    throw new Error(`probe staging copies files and folders only: ${from}`);
  }
}

// Every symbolic link under <root> (relative paths); [] for a private tree.
export function linksUnder(root) {
  const found = [];
  const walk = (folder) => {
    for (const entry of readdirSync(folder, {withFileTypes: true})) {
      const path = join(folder, entry.name);
      if (entry.isSymbolicLink()) found.push(relative(root, path));
      else if (entry.isDirectory()) walk(path);
    }
  };
  walk(root);
  return found;
}

// Lays <destination> (a new smart/smart inside <stagingRoot>, the runner's own
// output root) from the free smart/smart <freeSmart> and the package output's
// smart/ <packageSmart>. Both inputs are read only: their links are followed
// and copied as bytes. Returns <destination>. <copy> is the copy step, given
// only by the contract test, which needs a copy that leaves a link behind to
// reach the final guard.
export function stagePackageSmart({stagingRoot, freeSmart, packageSmart, destination, copy = copyFollowingLinks}) {
  if (!existsSync(freeSmart)) throw new Error(`the free output has no smart/smart: ${freeSmart}`);
  if (!existsSync(packageSmart)) throw new Error(`the package output has no smart: ${packageSmart}`);
  const inside = relative(stagingRoot, destination);
  // Path segments, not string prefixes: /a/bc is not inside /a/b.
  if (!inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw new Error(`probe staging writes only inside ${stagingRoot}: ${destination}`);
  assertNoLinkOnPath(stagingRoot, dirname(destination));
  rmSync(destination, {force: true, recursive: true});
  mkdirSync(dirname(destination), {recursive: true});
  assertNoLinkOnPath(stagingRoot, dirname(destination));

  copy(freeSmart, destination);
  if (lstatSync(destination).isSymbolicLink()) throw new Error(`probe staging made a link, not a copy: ${destination}`);
  const stagedReal = realpathSync(destination);
  const rootReal = realpathSync(stagingRoot);
  if (!stagedReal.startsWith(`${rootReal}${sep}`)) throw new Error(`probe staging left ${stagingRoot}: ${destination} is ${stagedReal}`);

  for (const entry of readdirSync(packageSmart)) {
    const target = join(destination, entry);
    if (existsSync(target)) {
      throw new Error(`the package output would replace the free smart/${entry}`);
    }
    copy(join(packageSmart, entry), target);
  }
  // Unreachable with copyFollowingLinks; kept so a future copy step cannot leave a
  // link for the next writer to follow.
  const links = linksUnder(destination);
  if (links.length) throw new Error(`probe staging left symbolic links in ${destination}: ${links.slice(0, 5).join(', ')}`);
  return destination;
}
