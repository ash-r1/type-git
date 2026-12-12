// Snapshot the refusal sites and package references of every Go function that a Git LFS
// completion closure (`closure.lfs`) in spec/command-audit.json lists, extracted from the
// pinned git-lfs source.
//
//   node scripts/import-lfs-refusal-sites.mjs <git-lfs-baseline-source>
//
// command-coverage.mjs compares LFS closures with this snapshot in CI, where the source is
// not available; verify-upstream.mjs reproduces it byte for byte from the source.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { goPackageFunctions, goReferencedFunctions, goRefusalSites, goRefusingMethods } from './refusal-sites.mjs';
import { requireLfsSource } from './upstream-baseline.mjs';

const [lfsInput] = process.argv.slice(2);
if (!lfsInput) throw new Error('Usage: node scripts/import-lfs-refusal-sites.mjs <git-lfs-baseline-source>');
const lfs = resolve(lfsInput);
const baseline = await requireLfsSource(lfs);
const root = new URL('../', import.meta.url);
const audit = JSON.parse(await readFile(new URL('spec/command-audit.json', root), 'utf8'));
const wanted = new Map();
for (const record of Object.values(audit.commands)) {
  if (!record.closure?.lfs) continue;
  for (const [file, names] of Object.entries(record.closure.sources ?? {})) {
    const set = wanted.get(file) ?? new Set();
    for (const name of names) set.add(name);
    wanted.set(file, set);
  }
}
// A Go package spans its directory, so references resolve against every non-test file in it,
// and a method selector references the package methods of that name that reach a refusal.
const packages = new Map();
async function packageFunctions(directory) {
  if (!packages.has(directory)) {
    const names = (await readdir(join(lfs, directory))).filter((n) => n.endsWith('.go') && !n.endsWith('_test.go')).sort();
    const sources = await Promise.all(names.map((n) => readFile(join(lfs, directory, n), 'utf8')));
    packages.set(directory, { known: goPackageFunctions(sources), refusing: goRefusingMethods(sources) });
  }
  return packages.get(directory);
}
const files = {};
for (const file of [...wanted.keys()].sort()) {
  const bytes = await readFile(join(lfs, file));
  const source = bytes.toString('utf8');
  const { known, refusing } = await packageFunctions(dirname(file));
  const functions = {};
  for (const name of [...wanted.get(file)].sort()) {
    functions[name] = {
      sites: goRefusalSites(source, name).map(({ call, text, line }) => ({ call, text, line })),
      references: goReferencedFunctions(source, name, known, refusing),
    };
  }
  files[file] = { sha256: createHash('sha256').update(bytes).digest('hex'), functions };
}
const snapshot = { baseline, extractor: 'scripts/refusal-sites.mjs', files };
await writeFile(new URL('spec/upstream/lfs-refusal-sites.json', root), `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Recorded Git LFS refusal sites for ${Object.values(files).reduce((n, f) => n + Object.keys(f.functions).length, 0)} functions.`);
