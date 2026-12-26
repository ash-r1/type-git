// Run the `--check` mode of the native corpus scripts (scripts/*-corpus.mjs) against the Git and
// git-lfs releases each one was recorded with. A check regenerates its fixture or type witnesses
// with the real binaries and fails when they differ from the committed files.
//
//   node scripts/corpus-check.mjs --plan
//     Print the scripts, the release each needs and the releases to provide, as JSON.
//   node scripts/corpus-check.mjs --git=2.56.1:/opt/git-2.56.1/bin --lfs=3.8.0:/opt/lfs [--shard=1/4]
//     Run the checks of one shard with the given binaries. The shards are balanced by the times
//     in scripts/corpus-timings.json (scripts/corpus-shards.mjs).
//     Pass one --git for each release the plan lists; '2.56.1+unsigned-char' is Git 2.56.1
//     built with -funsigned-char (the default x86_64 profile has a signed char).
//
// The release of a script comes from the version check it makes before running ('git version X',
// 'git-lfs/X', or a pinned `const baseline = 'X'`), or is the baseline of record when it calls
// gitBaseline(); the scripts listed in OVERRIDES choose it in code instead. A script whose release
// cannot be read is an error, so a new corpus script is never skipped silently.
//
// The checks run in a temporary worktree of HEAD, so they check the committed files (the plan of a
// run is read from that worktree too), and no file of the caller's working tree is written,
// restored or deleted.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assignShards } from './corpus-shards.mjs';

const repoRoot = new URL('../', import.meta.url);

// Variables that point Git at another repository or index (a caller running this from a Git hook
// has them set); every git command below and in the checks must use the worktree it runs in.
for (const name of [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
]) {
  delete process.env[name];
}

/** Scripts whose `--check` cannot run here, with the reason. */
const EXCLUDED = {
  'revision-timestamp-corpus.mjs':
    'compares witnesses recorded from several Git binaries passed in order on the command line; the recorded set is not stored',
};

/** Scripts that pick the release in code rather than in a literal version check. */
const OVERRIDES = {
  // The check mode compares with the fixture recorded by the baseline; --observe uses 2.55.0.
  'stash-show-corpus.mjs': [{ git: '2.56.1', args: ['--check'] }],
  // TYPE_GIT_PULL_ORACLE_VERSION defaults to the baseline, the release of the committed fixture.
  'pull-forwarding-corpus.mjs': [{ git: '2.56.1', args: ['--check'] }],
  // One fixture per C char profile: the default is unsigned char, --signed-char the other one.
  'object-filter-corpus.mjs': [
    { git: '2.56.1+unsigned-char', args: ['--check'] },
    { git: '2.56.1', args: ['--signed-char', '--check'] },
  ],
};

/** Variables that make a script stop before it compares, or pick another release. */
const STRIPPED_ENV = ['DUMP', 'ORACLE_SINGLES', 'TYPE_GIT_PULL_ORACLE_VERSION'];
/** A script that runs longer than this is stopped and counted as failed. */
const TIMEOUT_MS = 30 * 60 * 1000;

const single = (values, name, kind) => {
  const unique = [...new Set(values)];
  if (unique.length > 1) throw new Error(`${name} checks several ${kind} releases: ${unique.join(', ')}`);
  return unique[0];
};

/** The corpus scripts of the checkout at `root` with the releases they need, sorted by name. */
async function corpusPlan(root) {
  const scriptsDir = new URL('scripts/', root);
  const { gitBaseline } = await import(new URL('upstream-baseline.mjs', scriptsDir).href);
  const names = readdirSync(scriptsDir).filter((name) => name.endsWith('-corpus.mjs')).sort();
  const checks = [];
  const skipped = [];
  for (const name of names) {
    const text = readFileSync(new URL(name, scriptsDir), 'utf8');
    if (EXCLUDED[name]) {
      skipped.push({ script: name, reason: EXCLUDED[name] });
      continue;
    }
    if (!/process\.argv\.includes\((['"`])--check\1\)/.test(text)) {
      throw new Error(`Cannot find the --check mode of ${name}; add it to EXCLUDED with the reason`);
    }
    const lfs = single([...text.matchAll(/git-lfs\/(\d+\.\d+\.\d+)/g)].map((m) => m[1]), name, 'git-lfs');
    const extra = lfs ? { lfs } : {};
    if (OVERRIDES[name]) {
      for (const variant of OVERRIDES[name]) checks.push({ script: name, ...variant, ...extra });
      continue;
    }
    // A literal check, or a constant pinned until the scope's re-audit (const baseline = '2.56.1').
    const literal = [
      ...text.matchAll(/git version (\d+\.\d+\.\d+)/g),
      ...text.matchAll(/^\s*const (?:baseline|version) = '(\d+\.\d+\.\d+)';$/gm),
    ].map((m) => m[1]);
    const git = text.includes('gitBaseline()')
      ? single([...literal, await gitBaseline()], name, 'Git')
      : single(literal, name, 'Git');
    if (!git) throw new Error(`Cannot read the Git release that ${name} checks; add it to OVERRIDES`);
    checks.push({ script: name, git, args: ['--check'], ...extra });
  }
  const releases = (key) => [...new Set(checks.map((c) => c[key]).filter(Boolean))].sort();
  return { checks, skipped, git: releases('git'), lfs: releases('lfs') };
}

const KNOWN = ['--plan', '--git=', '--lfs=', '--shard='];
for (const arg of process.argv.slice(2)) {
  if (!KNOWN.some((known) => (known.endsWith('=') ? arg.startsWith(known) : arg === known))) {
    throw new Error(`Unknown argument ${arg}`);
  }
}

const option = (name) =>
  process.argv.filter((arg) => arg.startsWith(`--${name}=`)).map((arg) => arg.slice(name.length + 3));

/**
 * Parse `<release>:<directory>` pairs. The directory is made absolute, because the checks run in
 * another directory, and must hold the binary, so a check never falls back to one found later on
 * PATH.
 */
const binaries = (name, binary) =>
  new Map(
    option(name).map((value) => {
      const at = value.indexOf(':');
      if (at < 1 || at === value.length - 1) {
        throw new Error(`--${name} takes <release>:<directory>, got ${value}`);
      }
      const dir = resolve(value.slice(at + 1));
      const file = join(dir, process.platform === 'win32' ? `${binary}.exe` : binary);
      if (!existsSync(file)) throw new Error(`--${name}=${value}: ${file} does not exist`);
      return [value.slice(0, at), dir];
    }),
  );

/** The temporary worktree of HEAD that the checks run in; created after the plan. */
let work;
/** Files under test/ and spec/ that differ from HEAD, so a run that wrote a fixture is caught. */
const changedFiles = () => {
  const result = spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', 'test', 'spec'], {
    cwd: work,
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`git status failed: ${result.stderr}`);
  return result.stdout;
};

if (process.argv.includes('--plan')) {
  console.log(JSON.stringify(await corpusPlan(repoRoot), null, 2));
  process.exit(0);
}

if (option('shard').length > 1) throw new Error('Give --shard once');
const shardArg = option('shard')[0] ?? '1/1';
const shard = /^(\d+)\/(\d+)$/.exec(shardArg);
if (!shard || +shard[1] < 1 || +shard[1] > +shard[2]) throw new Error(`Bad --shard ${shardArg}`);
const [index, count] = [+shard[1], +shard[2]];
const gits = binaries('git', 'git');
const lfses = binaries('lfs', 'git-lfs');

const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !STRIPPED_ENV.includes(name)),
);
work = mkdtempSync(join(tmpdir(), 'type-git-corpus-check-'));
const added = spawnSync('git', ['worktree', 'add', '--detach', '--quiet', work, 'HEAD'], {
  cwd: repoRoot,
  encoding: 'utf8',
});
if (added.status !== 0) throw new Error(`git worktree add failed: ${added.stderr}`);
// Some scripts import installed packages; the worktree shares the caller's node_modules.
const modules = fileURLToPath(new URL('node_modules', repoRoot));
if (existsSync(modules)) symlinkSync(modules, join(work, 'node_modules'), 'dir');
process.on('exit', () => {
  spawnSync('git', ['worktree', 'remove', '--force', work], { cwd: repoRoot });
  rmSync(work, { recursive: true, force: true });
});
// An interrupted run still removes the worktree: exit through the handler above. The loop yields
// between checks, so a signal received during a check is handled when that check ends.
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.on(signal, () => process.exit(code));
}
const plan = await corpusPlan(pathToFileURL(`${work}/`));
const { seconds } = JSON.parse(readFileSync(new URL('scripts/corpus-timings.json', repoRoot), 'utf8'));
const selected = assignShards(plan.checks, seconds, count)[index - 1];
/** Put test/ and spec/ of the worktree back to HEAD after a check wrote to them. */
function restoreFiles() {
  for (const args of [['checkout', '--', 'test', 'spec'], ['clean', '-fdq', '--', 'test', 'spec']]) {
    const result = spawnSync('git', args, { cwd: work, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  }
  if (changedFiles() !== '') throw new Error('Cannot restore test/ and spec/ in the check worktree');
}
/**
 * After a failed comparison, run the script once more without --check and print what it would
 * change, so a stale fixture can be read from the log; the files are restored afterwards.
 */
function showRegenerated(script, args, env, PATH) {
  const regenerated = spawnSync(process.execPath, [join('scripts', script), ...args.slice(0, -1)], {
    cwd: work,
    env: { ...env, PATH },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: TIMEOUT_MS,
  });
  if (regenerated.error || regenerated.status !== 0) {
    const why = regenerated.error?.message ?? `exit ${regenerated.status ?? regenerated.signal}`;
    console.log(`--- regenerating without --check failed (${why}); the diff below may be partial`);
  }
  const diff = spawnSync('git', ['diff', '--stat', '--patch', '--', 'test', 'spec'], {
    cwd: work,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const lines = (diff.stdout ?? '').trimEnd().split('\n');
  console.log(`--- regenerated without --check\n${lines.slice(0, 200).join('\n')}`);
  if (lines.length > 200) console.log(`... ${lines.length - 200} more diff lines`);
  restoreFiles();
}

const failures = [];
for (const { script, git, lfs, args } of selected) {
  await new Promise((done) => setImmediate(done));
  const label = `${script} ${args.join(' ')} (Git ${git}${lfs ? `, git-lfs ${lfs}` : ''})`;
  const dirs = [gits.get(git), lfs && lfses.get(lfs)];
  if (!dirs[0] || (lfs && !dirs[1])) {
    failures.push(label);
    console.log(`FAIL ${label}: binaries not given`);
    continue;
  }
  const PATH = [...dirs.filter(Boolean), process.env.PATH].join(delimiter);
  const started = Date.now();
  const result = spawnSync(process.execPath, [join('scripts', script), ...args], {
    cwd: work,
    env: { ...env, PATH },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: TIMEOUT_MS,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const after = changedFiles();
  if (result.status === 0 && !result.error && after === '') {
    console.log(`ok   ${label} ${seconds}s`);
    continue;
  }
  failures.push(label);
  const why = result.error
    ? result.error.message
    : result.status === 0
      ? 'exit 0 but it changed files under test/ or spec/'
      : `exit ${result.status ?? result.signal}`;
  console.log(`FAIL ${label}: ${why} after ${seconds}s`);
  if (after !== '') {
    console.log(after);
    restoreFiles();
  }
  for (const [stream, text] of [['stdout', result.stdout], ['stderr', result.stderr]]) {
    const lines = (text ?? '').trimEnd().split('\n').filter(Boolean);
    if (!lines.length) continue;
    const shown = lines.length > 80 ? [...lines.slice(0, 20), '...', ...lines.slice(-60)] : lines;
    console.log(`--- ${stream}\n${shown.join('\n')}`);
  }
  if (result.status === 1 && after === '' && args.at(-1) === '--check') showRegenerated(script, args, env, PATH);
}
console.log(`${selected.length - failures.length}/${selected.length} checks passed in shard ${index}/${count}`);
if (failures.length) process.exit(1);
