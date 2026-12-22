// Run the `--check` mode of the native corpus scripts (scripts/*-corpus.mjs) against the Git and
// git-lfs releases each one was recorded with. A check regenerates its fixture or type witnesses
// with the real binaries and fails when they differ from the committed files.
//
//   node scripts/corpus-check.mjs --plan
//     Print the scripts, the release each needs and the releases to provide, as JSON.
//   node scripts/corpus-check.mjs --git=2.55.0:/opt/git-2.55.0/bin --lfs=3.8.0:/opt/lfs [--shard=1/4]
//     Run the checks of one shard (round robin over the sorted scripts) with the given binaries.
//
// The release of a script comes from the version check it makes before running ('git version X',
// 'git-lfs/X'), or is the baseline of record when it calls gitBaseline(); the scripts listed in
// OVERRIDES choose it in code instead. A script whose release cannot be read is an error, so a new
// corpus script is never skipped silently.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { gitBaseline } from './upstream-baseline.mjs';

const scriptsDir = new URL('./', import.meta.url);
const repoRoot = new URL('../', import.meta.url);

/** Scripts whose `--check` cannot run here, with the reason. */
const EXCLUDED = {
  'revision-timestamp-corpus.mjs':
    'compares witnesses recorded from several Git binaries passed in order on the command line; the recorded set is not stored',
};

/** Scripts that pick the release in code rather than in a literal version check. */
const OVERRIDES = {
  // The check mode compares with the fixture recorded by Git 2.56.0; --observe uses 2.55.0.
  'stash-show-corpus.mjs': () => '2.56.0',
  // TYPE_GIT_PULL_ORACLE_VERSION defaults to 2.55.0, the release of the committed fixture.
  'pull-forwarding-corpus.mjs': () => '2.55.0',
};

const single = (values, name, kind) => {
  const unique = [...new Set(values)];
  if (unique.length > 1) throw new Error(`${name} checks several ${kind} releases: ${unique.join(', ')}`);
  return unique[0];
};

/** The corpus scripts with the releases they need, sorted by name. */
async function corpusPlan() {
  const names = readdirSync(scriptsDir).filter((name) => name.endsWith('-corpus.mjs')).sort();
  const checks = [];
  const skipped = [];
  for (const name of names) {
    const text = readFileSync(new URL(name, scriptsDir), 'utf8');
    if (EXCLUDED[name]) {
      skipped.push({ script: name, reason: EXCLUDED[name] });
      continue;
    }
    if (!text.includes("'--check'")) {
      skipped.push({ script: name, reason: 'has no --check mode' });
      continue;
    }
    const literal = [...text.matchAll(/git version (\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    const git = OVERRIDES[name]
      ? OVERRIDES[name]()
      : text.includes('gitBaseline()')
        ? single([...literal, await gitBaseline()], name, 'Git')
        : single(literal, name, 'Git');
    if (!git) throw new Error(`Cannot read the Git release that ${name} checks; add it to OVERRIDES`);
    const lfs = single([...text.matchAll(/git-lfs\/(\d+\.\d+\.\d+)/g)].map((m) => m[1]), name, 'git-lfs');
    checks.push(lfs ? { script: name, git, lfs } : { script: name, git });
  }
  const releases = (key) => [...new Set(checks.map((c) => c[key]).filter(Boolean))].sort();
  return { checks, skipped, git: releases('git'), lfs: releases('lfs') };
}

const option = (name) =>
  process.argv.filter((arg) => arg.startsWith(`--${name}=`)).map((arg) => arg.slice(name.length + 3));

/** Parse `<release>:<directory>` pairs. */
const binaries = (name) =>
  new Map(
    option(name).map((value) => {
      const at = value.indexOf(':');
      if (at < 1) throw new Error(`--${name} takes <release>:<directory>, got ${value}`);
      return [value.slice(0, at), value.slice(at + 1)];
    }),
  );

const plan = await corpusPlan();
if (process.argv.includes('--plan')) {
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}

const shardArg = option('shard')[0] ?? '1/1';
const shard = /^(\d+)\/(\d+)$/.exec(shardArg);
if (!shard || +shard[1] < 1 || +shard[1] > +shard[2]) throw new Error(`Bad --shard ${shardArg}`);
const [index, count] = [+shard[1], +shard[2]];
const gits = binaries('git');
const lfses = binaries('lfs');
const selected = plan.checks.filter((_, i) => i % count === index - 1);

const failures = [];
for (const { script, git, lfs } of selected) {
  const dirs = [gits.get(git), lfs && lfses.get(lfs)];
  if (!dirs[0] || (lfs && !dirs[1])) {
    failures.push(script);
    console.log(`FAIL ${script}: needs Git ${git}${lfs ? ` and git-lfs ${lfs}` : ''}, not given`);
    continue;
  }
  const PATH = [...dirs.filter(Boolean), process.env.PATH].join(delimiter);
  const started = Date.now();
  const result = spawnSync(process.execPath, [join('scripts', script), '--check'], {
    cwd: repoRoot,
    env: { ...process.env, PATH },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (result.status === 0) {
    console.log(`ok   ${script} (Git ${git}${lfs ? `, git-lfs ${lfs}` : ''}) ${seconds}s`);
  } else {
    failures.push(script);
    console.log(`FAIL ${script} (Git ${git}) exit ${result.status ?? result.signal} ${seconds}s`);
    const output = `${result.stdout}${result.stderr}`.trimEnd().split('\n');
    console.log(output.slice(-40).join('\n'));
  }
}
console.log(`${selected.length - failures.length}/${selected.length} checks passed in shard ${index}/${count}`);
if (failures.length) process.exit(1);
