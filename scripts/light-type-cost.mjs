#!/usr/bin/env node
// Checks the type cost of one call of each priority command of the main (light) API after
// `pnpm build`.
//
// Each call is written alone in a consumer file that imports the built package as `type-git`,
// and checked with TypeScript 7 on one thread. The cost of a call is the number of types and type
// instantiations it adds to a file that only imports the package. Counts, unlike times, do not
// depend on the machine; they do depend on the TypeScript release the lockfile pins.
//
// The option rules of a command (src/constraints/commands/) become one intersection type per
// call. A rule set whose alternatives multiply instead of combining raised one `rebase()` call
// from about 5,800 to 20,600 types (TypeScript 5.9 took 1.6 s on it instead of 0.15 s), while
// its instantiations barely changed, so both counts are bounded. The bounds are about twice the
// counts with the light combination rules and their rebase reordering (before those rules, rebase
// and pull sit at about 3.5 and 2.5 times below theirs), so they catch such a change without
// tracking ordinary growth of the rules. See docs/design/option-constraints.md, "Type cost of
// rules".
//
// Usage: node scripts/light-type-cost.mjs [--json]

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
// TypeScript 7's `exports` hides `bin/tsc`, so resolve the compiler from the package's `bin`.
const typescriptPackage = require.resolve('typescript/package.json');
const tsc = join(dirname(typescriptPackage), require(typescriptPackage).bin.tsc);

/** One representative call per command, with the most common options; the bounds per call. */
const CALLS = {
  status: { call: "git.status(repo, { untracked: 'all' })", types: 3_000, instantiations: 8_000 },
  diff: {
    call: 'git.diff(repo, undefined, { staged: true })',
    types: 3_000,
    instantiations: 9_000,
  },
  log: { call: 'git.log(repo, { maxCount: 5 })', types: 3_000, instantiations: 8_000 },
  show: { call: "git.show(repo, 'HEAD', { stat: true })", types: 2_500, instantiations: 6_000 },
  add: { call: "git.add(repo, ['a'])", types: 3_000, instantiations: 8_000 },
  commit: { call: "git.commit(repo, { message: 'm' })", types: 6_000, instantiations: 21_000 },
  switch: {
    call: "git.switch(repo, 'b', { create: true })",
    types: 5_000,
    instantiations: 19_000,
  },
  restore: {
    call: "git.restore(repo, ['a'], { staged: true })",
    types: 4_000,
    instantiations: 16_000,
  },
  // Branch creation has no rule set yet; the bound catches one that multiplies alternatives.
  branchCreate: {
    call: "git.branchCreate(repo, 'b', { force: true })",
    types: 1_000,
    instantiations: 1_000,
  },
  clone: {
    call: "git.clone(ctx, 'https://example.com/r.git', '/tmp/r', { depth: 1 })",
    types: 8_000,
    instantiations: 28_000,
  },
  fetch: { call: "git.fetch(repo, { remote: 'origin' })", types: 7_000, instantiations: 25_000 },
  pull: { call: 'git.pull(repo, { rebase: true })', types: 10_000, instantiations: 28_000 },
  push: { call: "git.push(repo, { remote: 'origin' })", types: 6_000, instantiations: 25_000 },
  merge: { call: "git.merge(repo, 'b', { ff: 'no' })", types: 6_000, instantiations: 39_000 },
  rebase: {
    call: "git.rebase(repo, { upstream: 'origin/main' })",
    types: 12_000,
    instantiations: 46_000,
  },
  reset: {
    call: "git.reset(repo, 'HEAD~1', { mode: 'hard' })",
    types: 2_500,
    instantiations: 5_000,
  },
  stashPush: { call: "git.stashPush(repo, { message: 'm' })", types: 2_500, instantiations: 6_000 },
};

const HEADER = [
  "import * as git from 'type-git';",
  "import type { GitContext, WorktreeRepo } from 'type-git';",
  'declare const repo: WorktreeRepo;',
  'declare const ctx: GitContext;',
].join('\n');

const work = await mkdtemp(join(tmpdir(), 'type-git-type-cost-'));

/** Type-check one consumer file and return its counts and the errors it reports. */
async function check(name, body) {
  const file = join(work, `${name}.ts`);
  await writeFile(file, `${HEADER}\n${body}\n`);
  const result = spawnSync(
    process.execPath,
    [
      tsc,
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--target',
      'es2022',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--lib',
      'es2022',
      '--types',
      '',
      '--skipLibCheck',
      '--singleThreaded',
      '--extendedDiagnostics',
      '--pretty',
      'false',
      file,
    ],
    { encoding: 'utf8' },
  );
  if (result.error) {
    throw result.error;
  }
  const count = (label) => {
    const match = new RegExp(`^${label}:\\s+(\\d+)`, 'm').exec(result.stdout);
    if (!match) {
      throw new Error(`no ${label} count for ${name}:\n${result.stdout}${result.stderr}`);
    }
    return Number(match[1]);
  };
  const errors = result.stdout.split('\n').filter((line) => /error TS\d+/.test(line));
  return { types: count('Types'), instantiations: count('Instantiations'), errors };
}

const results = {};
const failures = [];
try {
  // The package resolves as a consumer sees it: `type-git` through its `exports`.
  await mkdir(join(work, 'node_modules'));
  await symlink(root, join(work, 'node_modules', 'type-git'), 'junction');

  const base = await check('base', 'export {};');
  if (base.errors.length > 0) {
    failures.push(`the import alone reports errors:\n  ${base.errors.join('\n  ')}`);
  }
  for (const [name, { call, types, instantiations }] of Object.entries(CALLS)) {
    const body = `export async function run(): Promise<void> {\n  await ${call};\n}`;
    const counts = await check(name, body);
    const cost = {
      types: counts.types - base.types,
      instantiations: counts.instantiations - base.instantiations,
    };
    results[name] = cost;
    if (counts.errors.length > 0) {
      failures.push(`${name}: ${call} is refused:\n  ${counts.errors.join('\n  ')}`);
    }
    if (cost.types > types) {
      failures.push(`${name}: ${cost.types} types exceed the bound of ${types}`);
    }
    if (cost.instantiations > instantiations) {
      failures.push(
        `${name}: ${cost.instantiations} instantiations exceed the bound of ${instantiations}`,
      );
    }
  }
} finally {
  await rm(work, { recursive: true, force: true });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const [name, cost] of Object.entries(results)) {
    const { types, instantiations } = CALLS[name];
    console.log(
      `${name.padEnd(13)} types ${String(cost.types).padStart(6)} / ${types}` +
        `  instantiations ${String(cost.instantiations).padStart(6)} / ${instantiations}`,
    );
  }
}
if (failures.length > 0) {
  console.error(`\nLight API type cost check failed:\n- ${failures.join('\n- ')}`);
  process.exitCode = 1;
}
