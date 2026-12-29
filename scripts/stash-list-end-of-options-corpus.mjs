// Independent native oracle for --end-of-options in `stash list`. list_stash parses with no
// options and PARSE_OPT_KEEP_UNKNOWN_OPT, so its pass stops at the marker and keeps it, and
// cmd_log then reads `--format=%gd: %gs -g --first-parent <words> refs/stash --`: the
// revision parser consumes the marker and reads every later word as a revision, and a later
// "--" as the path separator. As in log, type-git refuses a typed option after the marker (site
// option-after-marker, a type-git restriction: a ref such as refs/heads/--oneline would make Git
// accept it) and leaves a dash operand to the repository (recorded as delegated). The rows run in
// a repository with one stash entry and no dash-named ref. They witness the marker, not the
// closure.
//
//   node scripts/stash-list-end-of-options-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/stash-list-end-of-options-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-stash-list-eoo-'));
const seed = join(base, 'seed');
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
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
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Spell tokens without importing production serialization: long values attach with '=', a short value is the next word. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );

const E = ['--end-of-options'];
const BEFORE = [[], [['--oneline']], [['-n', '1']], [['--stat']]];
const AFTER = [
  [],
  [operand('stash@{0}')],
  [operand('HEAD')],
  [operand('missing')],
  [operand('-x')],
  [operand('-p')],
  [operand('--oneline')],
  [['--oneline']],
  [['-p']],
  [E],
  [operand('--end-of-options')],
  [['-h']],
  [['--'], operand('a')],
  [['--']],
  [operand('--')],
  [operand('--'), operand('a')],
  [operand('stash@{0}'), ['--'], operand('a')],
];
const SHAPES = [
  ...BEFORE.flatMap((before) => AFTER.map((after) => [...before, E, ...after])),
  [operand('-x')],
  [['--'], operand('-x')],
  [['--'], operand('--end-of-options')],
];

/** Refusals decided by argv: an option word after the marker is a revision that never resolves. */
const RULES = [
  [/^fatal: bad revision '-[^']*'$/, 'option-after-marker'],
  // Without the marker log reads a retained dash word as an option, even after a "--" that
  // list_stash dropped.
  [/^fatal: unrecognized argument: -/, 'literal-option'],
];

/** Outcomes decided by the repository: a word that could name a ref, or a missing one. */
const DELEGATED = [/^fatal: bad revision '[^']*'$/, /^fatal: ambiguous argument '[^']*': unknown revision or path not in the working tree\.$/];

await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
git(['init', '-q', '-b', 'main', seed], base);
await writeFile(join(seed, 'a'), 'a\n');
git(['add', 'a'], seed);
git(['commit', '-q', '-m', 'one'], seed);
await writeFile(join(seed, 'a'), 'a\nchanged\n');
await writeFile(join(seed, 'u'), 'u\n');
if (git(['stash', '-q', '-u'], seed).status !== 0) throw new Error('Cannot seed the stash');

const cases = [];
const unexpected = [];
for (const tokens of SHAPES) {
  const argv = ['stash', 'list', ...serialize(tokens)];
  rmSync(directory, { recursive: true, force: true });
  cpSync(seed, directory, { recursive: true });
  const result = git(argv);
  const lines = result.stderr.split('\n').filter((line) => line !== '');
  const first = lines.find((line) => /^(fatal|error|usage):/.test(line)) ?? lines[0] ?? '';
  const marker = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--end-of-options');
  const after = marker < 0 ? [] : tokens.slice(marker + 1);
  const typedAfter = after.some((token) => Array.isArray(token) && token[0] !== '--');
  // A word after the marker that is an operand could name a ref: left to Git.
  const rule = result.status === 0 ? undefined : RULES.find(([pattern]) => pattern.test(first))?.[1];
  const site = rule === 'literal-option' || (rule !== undefined && typedAfter) ? rule : undefined;
  const delegated = result.status !== 0 && site === undefined && DELEGATED.some((pattern) => pattern.test(first));
  if (result.status !== 0 && site === undefined && !delegated) unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
  cases.push({ command: 'stash list', tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic: first, ...(site ? { site } : {}) });
}
await rm(base, { recursive: true, force: true });
if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.slice(0, 40).join('\n')}`);

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/stash-list-end-of-options-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} stash list --end-of-options outcomes.`);
} else {
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} stash list --end-of-options outcomes.`);
}
