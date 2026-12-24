#!/usr/bin/env node
// Type-checks the Vitest suite (tsconfig.tests.json) as a fixed number of shards (one today),
// one TypeScript program per shard, run one after another.
//
// Every root of tsconfig.tests.json is checked exactly once: the test files are split across
// the shards by size, and each shard also holds the support files under test/support. A test
// file is an ES module that declares no globals, so its diagnostics do not depend on which
// other test files share the program. Each shard pulls in the sources it imports, so the
// sources are checked again in every shard; `tsc --noEmit` (`pnpm typecheck`) owns them.
//
// Usage:
//   node scripts/typecheck-tests.mjs              # check every shard
//   node scripts/typecheck-tests.mjs --shard 1    # check one shard
//   node scripts/typecheck-tests.mjs --list       # print the shard plan
//   node scripts/typecheck-tests.mjs --diagnostics  # pass --extendedDiagnostics

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Measured with TypeScript 7.1 on the 380 test files of 2026-12-22 (4 vCPUs, default parallel
// checkers): one program took 32 s and peaked at 6.6 GB, while two shards took 64 s in all
// (each shard checks the sources it imports again). One program stays under the 8 GiB
// GOMEMLIMIT below on a 16 GB CI runner; raise the count if the suite outgrows it.
const SHARD_COUNT = 1;
const testsConfig = join(root, 'tsconfig.tests.json');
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
    console.error('Usage: node scripts/typecheck-tests.mjs [--list] [--shard <n>] [--diagnostics]');
    process.exit(2);
  }
}

// The shard plan only covers the roots this script knows how to collect. Fail loudly if
// tsconfig.tests.json gains a root the plan ignores.
const testsConfigJson = JSON.parse(readFileSync(testsConfig, 'utf8'));
const expectedInclude = ['src/**/*.test.ts', 'test/**/*.test.ts', 'test/support/**/*.ts'];
const expectedExclude = ['node_modules', 'dist', 'test/bun', 'test/deno', 'test/npm-integration'];
if (
  JSON.stringify(testsConfigJson.include) !== JSON.stringify(expectedInclude) ||
  JSON.stringify(testsConfigJson.exclude) !== JSON.stringify(expectedExclude) ||
  testsConfigJson.files !== undefined ||
  testsConfigJson.references !== undefined
) {
  console.error('tsconfig.tests.json roots changed; update scripts/typecheck-tests.mjs to cover them.');
  process.exit(2);
}

/** Every `.ts` file under `dir` (relative to the root) that `keep` selects, skipping excluded dirs. */
function collect(dir, keep) {
  const found = [];
  const excluded = new Set(expectedExclude.map((entry) => join(root, entry)));
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (excluded.has(path) || entry.name.startsWith('.')) continue;
      if (entry.isSymbolicLink()) {
        console.error(`Symlinked entries are not sharded: ${relative(root, path)}`);
        process.exit(2);
      }
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && keep(entry.name)) found.push(path);
    }
  };
  walk(join(root, dir));
  return found;
}

const isTest = (name) => name.endsWith('.test.ts');
const tests = [...collect('src', isTest), ...collect('test', isTest)].sort();
const support = collect(`test${sep}support`, (name) => name.endsWith('.ts')).sort();

// Deterministic greedy bin packing by file size: largest file first, into the lightest shard
// (lowest index on ties).
const shards = Array.from({ length: SHARD_COUNT }, (_, index) => ({
  index: index + 1,
  weight: 0,
  files: [],
}));
const bySize = tests
  .map((file) => ({ file, size: statSync(file).size }))
  .sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
for (const { file, size } of bySize) {
  const target = shards.reduce((best, shard) => (shard.weight < best.weight ? shard : best));
  target.files.push(file);
  target.weight += size;
}
for (const shard of shards) shard.files.sort();

const covered = shards.flatMap((shard) => shard.files);
if (covered.length !== tests.length || new Set(covered).size !== tests.length) {
  console.error('Shard plan does not cover every test file exactly once.');
  process.exit(2);
}

if (listOnly) {
  for (const shard of shards) {
    console.log(`shard ${shard.index}: ${shard.files.length} test files, ${shard.weight} bytes`);
    for (const file of shard.files) console.log(`  ${relative(root, file)}`);
  }
  console.log(`every shard: ${support.length} support files`);
  process.exit(0);
}

// A private directory per run, so concurrent runs cannot remove each other's shard configs.
// It is removed when the run ends.
mkdirSync(cacheDir, { recursive: true });
const shardDir = mkdtempSync(join(cacheDir, 'type-git-typecheck-tests-'));
process.on('exit', () => rmSync(shardDir, { recursive: true, force: true }));

let failed = 0;
for (const shard of shards) {
  if (onlyShard !== undefined && shard.index !== onlyShard) continue;
  const configPath = join(shardDir, `shard-${shard.index}.json`);
  const config = { extends: testsConfig, files: [...shard.files, ...support], include: [] };
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  const label = `typecheck:tests shard ${shard.index}/${SHARD_COUNT} (${shard.files.length} test files)`;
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
    console.error(`x ${label} failed after ${seconds}s (exit ${result.status ?? result.signal})`);
  } else {
    console.log(`ok ${label} in ${seconds}s`);
  }
}

if (failed > 0) {
  console.error(`typecheck:tests: ${failed} shard(s) failed`);
  process.exit(1);
}
