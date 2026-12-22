#!/usr/bin/env node
// Checks the compile-time contract suite (tsconfig.contracts.json) as a fixed
// set of shards, one TypeScript program per shard, run one after another.
//
// Every root of tsconfig.contracts.json is checked exactly once:
// - shard 1 holds `src/**/*` plus its share of `test/types/*.ts`;
// - the other shards hold only their share of `test/types/*.ts`.
// Each contract file is an ES module that imports no other contract file, and
// none declares globals, so its diagnostics do not depend on which other
// contract files share the program. Splitting therefore keeps every diagnostic
// while letting each compiler process start from an empty heap.
//
// Usage:
//   node scripts/test-types.mjs              # check every shard
//   node scripts/test-types.mjs --shard 2    # check one shard
//   node scripts/test-types.mjs --list       # print the shard plan
//   node scripts/test-types.mjs --diagnostics  # pass --extendedDiagnostics

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Measured with TypeScript 7.1 on the 381 contract files of 2026-12-22 (4 vCPUs, default parallel
// checkers, one process at a time): six shards took 207 s in all and peaked at 2.8-4.0 GB, three
// took 151 s and peaked at 4.7-6.6 GB, two took 125 s and peaked at 7.6 GB, and one program took
// 163 s at 10.1 GB. Three shards keep each process well under the 8 GiB GOMEMLIMIT below with
// room for the corpus to grow, on a 16 GB CI runner.
const SHARD_COUNT = 3;
const contractsConfig = join(root, 'tsconfig.contracts.json');
const contractsDir = join(root, 'test/types');
const cacheDir = join(root, 'node_modules/.cache');
// TypeScript 7's tsc is a native executable started by a small Node launcher, so a V8 heap
// flag would not reach it. GOMEMLIMIT is the Go runtime's soft memory limit: it makes the
// compiler collect garbage harder near the limit instead of failing. A caller's value wins.
const MEMORY_LIMIT = process.env.GOMEMLIMIT ?? '8GiB';
const typescriptDir = join(root, 'node_modules/typescript');
const tscBin = join(
  typescriptDir,
  JSON.parse(readFileSync(join(typescriptDir, 'package.json'), 'utf8')).bin.tsc,
);

let listOnly = false;
let diagnostics = false;
let onlyShard;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--list') listOnly = true;
  else if (arg === '--diagnostics') diagnostics = true;
  else if (arg === '--shard' || arg.startsWith('--shard=')) {
    const value = arg === '--shard' ? args[++i] : arg.slice('--shard='.length);
    if (!/^[1-9][0-9]*$/.test(value ?? '') || Number(value) > SHARD_COUNT) {
      console.error(`--shard expects an integer from 1 to ${SHARD_COUNT}`);
      process.exit(2);
    }
    onlyShard = Number(value);
  } else {
    console.error(`Unknown argument: ${arg}`);
    console.error('Usage: node scripts/test-types.mjs [--list] [--shard <n>] [--diagnostics]');
    process.exit(2);
  }
}

// The shard plan only covers the roots this script knows how to split. Fail
// loudly if tsconfig.contracts.json gains a root or option the plan ignores.
const contracts = JSON.parse(readFileSync(contractsConfig, 'utf8'));
const expectedInclude = ['src/**/*', 'test/types/**/*.ts'];
if (
  JSON.stringify(contracts.include) !== JSON.stringify(expectedInclude) ||
  JSON.stringify(contracts.exclude) !==
    JSON.stringify(['node_modules', 'dist', '**/*.test.ts', '**/*.spec.ts']) ||
  contracts.files !== undefined ||
  contracts.references !== undefined
) {
  console.error(
    'tsconfig.contracts.json roots changed; update scripts/test-types.mjs to cover them.',
  );
  process.exit(2);
}

// `test/types/**/*.ts` is flat today; reject nested contract directories so a
// new subdirectory cannot silently fall outside every shard.
const entries = readdirSync(contractsDir, { withFileTypes: true });
const nested = entries.filter((entry) => entry.isDirectory());
if (nested.length > 0) {
  console.error(
    `Nested contract directories are not sharded: ${nested.map((d) => d.name).join(', ')}`,
  );
  process.exit(2);
}
// tsc follows symlinks and its `*` wildcard skips dot-prefixed names; the plan
// below does neither, so reject both rather than drift from the project roots.
// Only symlinks that could add roots matter: `.ts` names and directories.
const linksToDirectory = (entry) => {
  try {
    return statSync(join(contractsDir, entry.name)).isDirectory();
  } catch {
    return false; // A dangling link adds no root.
  }
};
const unsupported = entries.filter((entry) =>
  entry.isSymbolicLink()
    ? entry.name.endsWith('.ts') || linksToDirectory(entry)
    : entry.name.startsWith('.') && entry.name.endsWith('.ts'),
);
if (unsupported.length > 0) {
  console.error(
    'Symlinked or dot-prefixed contract entries are not sharded: ' +
      unsupported.map((entry) => entry.name).join(', '),
  );
  process.exit(2);
}
// Explicit `files` bypass `exclude`, so apply the inherited `**/*.test.ts` and
// `**/*.spec.ts` excludes here (the check above pins that exclude list).
const isExcluded = (name) => name.endsWith('.test.ts') || name.endsWith('.spec.ts');
const files = entries
  .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !isExcluded(entry.name))
  .map((entry) => join(contractsDir, entry.name))
  .sort();

// Deterministic greedy bin packing by file size: largest file first, into the
// lightest shard (lowest index on ties).
const shards = Array.from({ length: SHARD_COUNT }, (_, index) => ({
  index: index + 1,
  weight: 0,
  files: [],
}));
const bySize = files
  .map((file) => ({ file, size: statSync(file).size }))
  .sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
for (const { file, size } of bySize) {
  const target = shards.reduce((best, shard) => (shard.weight < best.weight ? shard : best));
  target.files.push(file);
  target.weight += size;
}
for (const shard of shards) shard.files.sort();

const covered = shards.flatMap((shard) => shard.files);
if (covered.length !== files.length || new Set(covered).size !== files.length) {
  console.error('Shard plan does not cover every contract file exactly once.');
  process.exit(2);
}

if (listOnly) {
  for (const shard of shards) {
    const extra = shard.index === 1 ? ' + src/**/*' : '';
    console.log(`shard ${shard.index}: ${shard.files.length} files, ${shard.weight} bytes${extra}`);
    for (const file of shard.files) console.log(`  ${relative(root, file)}`);
  }
  process.exit(0);
}

// A private directory per run, so concurrent runs cannot remove each other's
// shard configs. It is removed when the run ends.
mkdirSync(cacheDir, { recursive: true });
const shardDir = mkdtempSync(join(cacheDir, 'type-git-test-types-'));
process.on('exit', () => rmSync(shardDir, { recursive: true, force: true }));

let failed = 0;
for (const shard of shards) {
  if (onlyShard !== undefined && shard.index !== onlyShard) continue;
  const configPath = join(shardDir, `shard-${shard.index}.json`);
  const config = {
    extends: contractsConfig,
    files: shard.files,
    include: shard.index === 1 ? [join(root, 'src/**/*')] : [],
  };
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  const roots = `${shard.files.length} contract files${shard.index === 1 ? ' + src' : ''}`;
  const label = `test:types shard ${shard.index}/${SHARD_COUNT} (${roots})`;
  console.log(`> ${label}`);
  const started = Date.now();
  const result = spawnSync(
    process.execPath,
    [
      tscBin,
      '--project',
      configPath,
      ...(diagnostics ? ['--extendedDiagnostics'] : []),
    ],
    { cwd: root, stdio: 'inherit', env: { ...process.env, GOMEMLIMIT: MEMORY_LIMIT } },
  );
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (result.error) console.error(result.error);
  if (result.status !== 0) {
    failed += 1;
    console.error(
      `x ${label} failed after ${seconds}s (exit ${result.status ?? result.signal})`,
    );
  } else {
    console.log(`ok ${label} in ${seconds}s`);
  }
}

if (failed > 0) {
  console.error(`test:types: ${failed} shard(s) failed`);
  process.exit(1);
}
