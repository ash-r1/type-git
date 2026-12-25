// Independent native oracle for --end-of-options in `stash show`. show_stash keeps unknown words,
// sends every retained word that starts with "-" (the marker included) to setup_revisions and the
// other words to the stash lookup, so the marker ends the options there as it does in log. After
// it Git reads every dash word as a revision word, which fails unless a ref has that name. As in
// log, type-git refuses a typed option there (site option-after-marker, a type-git restriction:
// a ref such as refs/heads/-p would make Git accept it) and leaves a dash operand to the
// repository (recorded as delegated). The rows run in a repository with one stash entry and no
// dash-named ref. They witness the marker, not the closure.
//
//   node scripts/stash-show-end-of-options-corpus.mjs [--check]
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
const fixture = new URL('test/fixtures/stash-show-end-of-options-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-stash-show-eoo-'));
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
const BEFORE = [[], [['-p']], [['--stat']], [['-u']], [['--only-untracked']], [operand('stash@{0}')], [['-p'], operand('stash@{0}')]];
const AFTER = [
  [],
  [operand('stash@{0}')],
  [operand('0')],
  [operand('missing')],
  [operand('-p')],
  [operand('-x')],
  [['-p']],
  [['--stat']],
  [['-u']],
  [E],
  [['-h']],
  [['--help-all']],
  [['--'], operand('a')],
  [['--']],
  [operand('stash@{0}'), operand('stash@{0}')],
];
const SHAPES = [...BEFORE.flatMap((before) => AFTER.map((after) => [...before, E, ...after])), [['--'], operand('--end-of-options')], [operand('stash@{0}'), ['--'], operand('--end-of-options')]];

/** Refusals decided by argv. */
const RULES = [
  [/^fatal: option '[^']*' must come before non-option arguments$/, 'option-after-operand'],
  [/^(?:error: )?Too many revisions specified:/, 'stash-count'],
  [/^error: unknown (?:option|switch) [`']/, 'unknown-option'],
];
/** Outcomes decided by the repository: stash lookup, and a dash word that could name a ref. */
const DELEGATED = [/^error: [^ ]* is not a valid reference$/, /^fatal: log for 'refs\/stash' only has /, /^error: stash@\{[^}]*\} is not a valid reference$/];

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
  const argv = ['stash', 'show', ...serialize(tokens)];
  rmSync(directory, { recursive: true, force: true });
  cpSync(seed, directory, { recursive: true });
  const result = git(argv);
  const help = result.status === 0 && result.stdout.startsWith('usage: ');
  const lines = result.stderr.split('\n').filter((line) => line !== '');
  const first = lines.find((line) => /^(fatal|error|usage):/.test(line)) ?? lines[0] ?? '';
  const after = tokens.slice(tokens.findIndex((token) => Array.isArray(token) && token[0] === '--end-of-options') + 1);
  // A dash word after the marker that is an operand could name a ref: left to Git.
  const dashOperand = after.some((token) => !Array.isArray(token) && token.operand.startsWith('-'));
  let site = result.status === 0 ? undefined : RULES.find(([pattern]) => pattern.test(first))?.[1];
  const typedAfter = after.some((token) => Array.isArray(token) && token[0] !== '--');
  if (site === 'option-after-operand' && typedAfter) site = 'option-after-marker';
  else if (site === 'option-after-operand' && dashOperand) site = undefined;
  const delegated = result.status !== 0 && site === undefined && ((dashOperand && /^fatal: option '[^']*' must come before non-option arguments$/.test(first)) || DELEGATED.some((pattern) => pattern.test(first)));
  if (result.status !== 0 && site === undefined && !delegated) unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
  cases.push({ command: 'stash show', tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic: first, ...(help ? { help } : {}), ...(site ? { site } : {}) });
}
await rm(base, { recursive: true, force: true });
if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.slice(0, 40).join('\n')}`);

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/stash-show-end-of-options-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} stash show --end-of-options outcomes.`);
} else {
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} stash show --end-of-options outcomes.`);
}
