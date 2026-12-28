// Independent native oracle for --end-of-options in git diff. setup_revisions consumes the marker
// and reads every later word as a revision or path, as for log, and a later "--" is the path
// separator. cmd_diff first scans the words before the first "--" for --no-index and reads past
// the marker, so an operand "--no-index" after it selects the no-index mode; and with exactly two
// words after the scan, one outside the repository also selects it (implicitly), where the
// no-index option pass reads a "--" after the marker as a third path.
//
// Each row runs one argv in a fresh copy of a seeded repository and records Git's outcome. The
// rows cover the worktree, --cached, two revisions, ranges, paths, "--", dash words and the
// no-index scan, with and without the marker, and the no-index scope (`diff --no-index`), whose
// option pass consumes the marker and reads every later word, "--" included, as a path. OUTSIDE
// in a token stands for a file outside the repository (an absolute path, which differs per run),
// so the rows keep the placeholder.
//
//   node scripts/diff-end-of-options-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/diff-end-of-options-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-diff-eoo-'));
const seed = join(base, 'seed');
const directory = join(base, 'repo');
const outside = join(base, 'outside');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, {
      cwd,
      env,
      stdio: [input, 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: 60000,
    });
    if (result.error || result.signal) {
      throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    }
    return result;
  } finally {
    closeSync(input);
  }
}
/** Run Git and require success: the seeding steps. */
function must(args, cwd = directory) {
  const result = git(args, cwd);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const o = (value) => ({ operand: value });
const E = ['--end-of-options'];
const B = ['--'];
const lines = (text) => text.split('\n').filter((line) => line !== '');

// The seeded repository: "--", "-x", "a" and "b" are committed on main and changed in the
// worktree, "a" is also staged, and tag "t1" names the commit; branch "other" has one more commit.
// Two files outside the repository differ.
await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) {
  throw new Error(`expected git version ${baseline}, got ${version}`);
}
must(['init', '-q', '-b', 'main', seed], base);
for (const name of ['--', '-x', 'a', 'b']) await writeFile(join(seed, name), `${name}\n`);
must(['add', '.'], seed);
must(['commit', '-q', '-m', 'one'], seed);
must(['tag', 't1'], seed);
must(['branch', 'other'], seed);
must(['switch', '-q', 'other'], seed);
await writeFile(join(seed, 'c'), 'c\n');
must(['add', 'c'], seed);
must(['commit', '-q', '-m', 'two'], seed);
must(['switch', '-q', 'main'], seed);
await writeFile(join(seed, 'a'), 'a\nstaged\n');
must(['add', 'a'], seed);
for (const name of ['--', '-x', 'a', 'b']) await writeFile(join(seed, name), `${name}\nchanged\n`);
await mkdir(outside);
await writeFile(join(outside, 'p'), 'p\n');
await writeFile(join(outside, 'q'), 'q\n');
const P = o('OUTSIDE/p');
const Q = o('OUTSIDE/q');

/** Token lists; each also runs with the marker removed when it has one. */
const SHAPES = [
  // The worktree against the index.
  [E],
  [['--stat'], E],
  [E, ['--stat']],
  [E, E],
  [E, o('a')],
  [E, B, o('a')],
  [E, B, o('--')],
  [E, B, o('--'), o('a')],
  [E, o('-x')],
  [E, B, o('-x')],
  [E, o('-')],
  [E, o(':')],
  [E, o(':'), o('-x')],
  [E, o('a'), o('-x')],
  // --cached.
  [['--cached'], E],
  [['--cached'], E, o('HEAD')],
  [['--cached'], E, o('HEAD'), B, o('a')],
  [E, ['--cached']],
  [E, o('--cached')],
  [['--merge-base'], E, o('other')],
  // Revisions.
  [E, o('HEAD')],
  [E, o('HEAD'), o('other')],
  [E, o('t1..other')],
  [E, o('HEAD...other')],
  [E, o('HEAD'), B, o('a')],
  [E, o('HEAD'), o('other'), B, o('c')],
  [E, o('HEAD'), o('-x')],
  [E, o('HEAD'), B, o('-x')],
  [E, o('HEAD'), ['--stat']],
  [E, o('HEAD^-1')],
  [E, o('HEAD:a'), o('other:c')],
  // The no-index scan.
  [E, o('--no-index'), P, Q],
  [E, o('-x'), o('--no-index')],
  [E, o('HEAD'), o('--no-index')],
  [E, B, o('--no-index')],
  [E, P, Q],
  [E, B, P, Q],
  [['--stat'], E, B, P, Q],
  [E, B, o('a'), o('b')],
  [E, B, P, Q, o('a')],
  [E, o('HEAD'), B, P, Q],
  [B, P, Q],
  [B, o('a'), o('b')],
  [['--no-index'], E, P, Q],
  // The scan reads past dash operands after the marker, so a path outside the repository can
  // still select the implicit no-index mode.
  [E, o('-x'), B, P, Q],
  [E, o('-x'), P, Q],
  [['--cached'], E, B, o('a'), o('b')],
  // A "^-" parent number that is not positive, or "..", starts the paths.
  [E, o('HEAD^-0'), o('-x')],
  [E, o('..'), o('-x')],
  [E, o('HEAD^-0'), o('a'), o('-x')],
];

/** `diff --no-index` token lists (the no-index scope), run in the repository on its files. */
const NO_INDEX_SHAPES = [
  [E, o('a'), o('b')],
  [E, o('-x'), o('b')],
  [E, B, o('-x'), o('b')],
  [E, o('--'), o('b')],
  [E, o('--'), o('a'), o('b')],
  [['--stat'], E, o('a'), o('b')],
  [E, ['--stat'], o('a'), o('b')],
  [E, o('--stat'), o('a')],
  [E, o('-'), o('b')],
  [E, E, o('b')],
  [E, o('--end-of-options'), o('a')],
  [B, o('-x'), o('b')],
];

/** Spell tokens without importing production serialization. */
const serialize = (tokens) =>
  tokens.flatMap((token) => (Array.isArray(token) ? token : [token.operand]));

/** Run one argv in a fresh copy of the seed and report the outcome. */
function run(tokens, command = 'diff') {
  rmSync(directory, { recursive: true, force: true });
  cpSync(seed, directory, { recursive: true });
  const argv = [...command.split(' '), ...serialize(tokens)];
  const result = git(argv.map((word) => word.replace('OUTSIDE', outside)));
  const stderr = lines(result.stderr.replaceAll(base, '<tmp>'));
  const diagnostic = stderr.find((line) => /^(fatal|error|usage):/.test(line)) ?? stderr[0] ?? '';
  // Exit 1 is a no-index diff that found differences.
  const valid = result.status === 0 || (result.status === 1 && diagnostic === '');
  return { argv, valid, status: result.status, diagnostic };
}

const cases = [];
const seen = new Set();
for (const shape of SHAPES) {
  const variants = [shape];
  if (shape.includes(E)) variants.push(shape.filter((token) => token !== E));
  for (const tokens of variants) {
    const key = JSON.stringify(tokens);
    if (seen.has(key)) continue;
    seen.add(key);
    cases.push({ command: 'diff', tokens, ...run(tokens) });
  }
}
for (const tokens of NO_INDEX_SHAPES) {
  cases.push({ command: 'diff --no-index', tokens, ...run(tokens, 'diff --no-index') });
}
await rm(base, { recursive: true, force: true });

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/diff-end-of-options-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} diff --end-of-options outcomes.`);
} else {
  await mkdir(new URL('test/fixtures/', root), { recursive: true });
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} diff --end-of-options outcomes.`);
}
