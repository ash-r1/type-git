// Snapshot the refusal sites and same-file references of every function that a completion
// closure in spec/command-audit.json lists, extracted from the pinned Git source.
//
//   node scripts/import-refusal-sites.mjs <git-source>
//
// A source of the baseline of record writes spec/upstream/git-refusal-sites.json for the
// closures that name the baseline. A source of an earlier release writes
// git-refusal-sites-<release>.json for the closures that still name that release, which
// happens only between a baseline change and the re-audit of those scopes.
//
// command-coverage.mjs compares closures with this snapshot in CI, where the Git source is
// not available; verify-upstream.mjs reproduces it byte for byte from the source.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  referencedFunctions,
  refusalSites,
  shellReferencedFunctions,
  shellRefusalSites,
} from './refusal-sites.mjs';
import { refusalSnapshotName } from './audit-completion.mjs';
import { gitSourceVersion } from './upstream-baseline.mjs';

const [gitInput] = process.argv.slice(2);
if (!gitInput) throw new Error('Usage: node scripts/import-refusal-sites.mjs <git-source>');
const git = resolve(gitInput);
const release = await gitSourceVersion(git);
const root = new URL('../', import.meta.url);
const audit = JSON.parse(await readFile(new URL('spec/command-audit.json', root), 'utf8'));
const inventory = JSON.parse(await readFile(new URL('spec/upstream/command-inventory.json', root), 'utf8'));
const wanted = new Map();
for (const record of Object.values(audit.commands)) {
  // Git LFS closures read the git-lfs tree; import-lfs-refusal-sites.mjs snapshots them.
  if (record.closure?.lfs) continue;
  if (record.closure && record.closure.git !== release) continue;
  for (const [file, names] of Object.entries(record.closure?.sources ?? {})) {
    const set = wanted.get(file) ?? new Set();
    for (const name of names) set.add(name);
    wanted.set(file, set);
  }
}
const name = refusalSnapshotName(release, inventory.baselines.git);
if (release !== inventory.baselines.git && wanted.size === 0) {
  throw new Error(`No closure names Git ${release}; only the baseline ${inventory.baselines.git} needs a snapshot`);
}
const files = {};
for (const file of [...wanted.keys()].sort()) {
  const bytes = await readFile(join(git, file));
  const source = bytes.toString('utf8');
  const functions = {};
  for (const name of [...wanted.get(file)].sort()) {
    // Shell frontends (git-submodule.sh) have their own extractor; `main` is their top level.
    const shell = file.endsWith('.sh');
    functions[name] = {
      sites: (shell ? shellRefusalSites : refusalSites)(source, name).map(({ call, text, line }) => ({
        call,
        text,
        line,
      })),
      references: (shell ? shellReferencedFunctions : referencedFunctions)(source, name),
    };
  }
  files[file] = { sha256: createHash('sha256').update(bytes).digest('hex'), functions };
}
const snapshot = { baseline: release, extractor: 'scripts/refusal-sites.mjs', files };
await writeFile(new URL(`spec/upstream/${name}.json`, root), `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Recorded refusal sites for ${Object.values(files).reduce((n, f) => n + Object.keys(f.functions).length, 0)} functions.`);
