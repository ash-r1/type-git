// Independent native oracle for parse-options' internal --help-all in the audited porcelain scopes
// whose grammar did not list it (add, rm, mv, clean, commit, status, checkout, switch, restore,
// reset, merge, rebase and stash with its subcommands). parse-options.c answers an exact --help-all
// with the full usage at its position, also as the first word (git.c dispatches only --help to the
// manual), and stops before later words. The corpus pairs it with the words around it, after `--`,
// as an option value and after options and operands; outcomes Git decides from repository state
// are recorded as delegated. It witnesses the scopes' parser exit, not their completeness.
//
//   node scripts/internal-help-all-corpus.mjs [--check]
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
const fixture = new URL('test/fixtures/internal-help-all-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-internal-help-all-'));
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

const SCOPES = [
  'add',
  'rm',
  'mv',
  'clean',
  'commit',
  'status',
  'checkout',
  'switch',
  'restore',
  'reset',
  'merge',
  'rebase',
  'stash',
  ...['clear', 'apply', 'drop', 'pop', 'branch', 'store', 'push', 'save', 'import', 'export', 'list', 'show'].map(
    (name) => `stash ${name}`,
  ),
];
const H = ['--help-all'];
/** --help-all among the words around it; the exit comes first wherever it stands. */
const HELP_SHAPES = [
  [H],
  [H, H],
  [H, ['-h']],
  [['-h'], H],
  [['--help'], H],
  [H, operand('zz')],
  [operand('zz'), H],
  [H, ['--git-completion-helper']],
  [['--git-completion-helper'], H],
];
/** After `--` the word is an operand; `stash branch` and `stash import` fail on the stash first. */
const SEPARATOR_SHAPES = [[['--'], operand('--help-all')]];
const NO_SEPARATOR = new Set(['stash branch', 'stash import']);
/** --help-all after an option and after an operand that follows one. */
const AFTER_OPTION_SHAPES = [
  [['-q'], H],
  [['-q'], operand('zz'), H],
];
/** --help-all as an option value is no exit, and help after an option value or a revision. */
const VALUE_SHAPES = {
  commit: [[['-m', '--help-all']]],
  checkout: [[['-b', '--help-all']]],
  switch: [[['-c', '--help-all']]],
  restore: [[['--source', 'HEAD'], H]],
  reset: [[operand('HEAD'), H]],
  stash: [[['-m', '--help-all']]],
  merge: [[['-m', '--help-all']], [['-s', 'ort'], H], [['-X', 'ours'], H], [operand('HEAD'), H]],
  rebase: [[['--onto', 'HEAD'], H], [['-s', 'ort'], H], [['-X', 'ours'], H], [operand('HEAD'), H]],
  'stash push': [[['-m', '--help-all']], [operand('zz'), H]],
};
/**
 * Near spellings that parse-options refuses (no abbreviation of an internal help word, no value and
 * no negation) and --help-all after an option. `stash list`, `stash show` and `stash store` hand
 * unknown words on (to log, diff or the store argument), so their outcome is not parse-options' and
 * the shapes are left out there.
 */
const NEAR_SHAPES = [[['--help-al']], [['--help-a']], [['--help-all=x']], [['--no-help-all']], ...AFTER_OPTION_SHAPES];
const FORWARDING = new Set(['stash list', 'stash show', 'stash store']);

/** Refusals decided by argv: parse-options' unknown words and the usage it prints after them. */
/**
 * Outcomes decided by the work tree, refs or configuration: the help word after a separator, or
 * as an operand, names a path or ref that the seed repository lacks.
 */
const DELEGATED = [
  /^(?:error|fatal): pathspec '(?::\(prefix:0\))?--help-all' did not match any (?:file\(s\) known to git|files)$/,
  /^error: --help-all is not a valid reference$/,
  /^fatal: invalid reference: --help-all$/,
  /^merge: --help-all - not something we can merge$/,
  /^fatal: invalid upstream '--help-all'$/,
  /^Cannot update refs\/stash with --help-all$/,
  /^No stash entries found\.$/,
  /^fatal: clean\.requireForce is true and -f not given: refusing to clean$/,
  /^On branch main$/,
  /^fatal: No remote for the current branch\.$/,
];
const unexpected = [];
const RULES = [
  [/^error: unknown (?:option|switch) [`']/, 'unknown-option'],
  [/^fatal: '--help-all' is not a valid branch name$/, 'branch-name'],
  [/^error: exactly one of --print and --to-ref is required$/, 'stash-export-destination'],
  [/^fatal: subcommand wasn't specified; 'push' can't be assumed/, 'assumed-push'],
  [/^error: git stash clear with arguments is unimplemented$/, 'stash-clear-arity'],
  [/^usage: git /, 'usage'],
];

await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
git(['init', '-q', '-b', 'main', seed], base);
await writeFile(join(seed, 'a'), 'a\n');
git(['add', 'a'], seed);
git(['commit', '-q', '-m', 'one'], seed);

const cases = [];
for (const command of SCOPES) {
  const shapes = [
    ...HELP_SHAPES,
    ...(NO_SEPARATOR.has(command) ? [] : SEPARATOR_SHAPES),
    ...(FORWARDING.has(command) ? [] : NEAR_SHAPES),
    ...(VALUE_SHAPES[command] ?? []),
  ];
  for (const tokens of shapes) {
    const argv = [...command.split(' '), ...serialize(tokens)];
    rmSync(directory, { recursive: true, force: true });
    cpSync(seed, directory, { recursive: true });
    const result = git(argv);
    const output = `${result.stdout}${result.stderr}`.trim();
    const first = output.split('\n')[0] ?? '';
    const help = result.status === 0 && /^usage: git /.test(output);
    const rule = result.status === 0 ? undefined : RULES.find(([pattern]) => pattern.test(first))?.[1];
    if (result.status !== 0 && rule === undefined && !DELEGATED.some((pattern) => pattern.test(first))) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${first}`);
    }
    cases.push({
      command,
      tokens,
      argv,
      valid: result.status === 0 || rule === undefined,
      delegated: result.status !== 0 && rule === undefined,
      status: result.status,
      diagnostic: result.status === 0 ? '' : rule ? `${rule}: ${first}` : first,
      help,
    });
  }
}
await rm(base, { recursive: true, force: true });
if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.slice(0, 40).join('\n')}`);

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  const committed = await readFile(fixture, 'utf8');
  if (committed !== text) {
    console.error('test/fixtures/internal-help-all-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} internal --help-all outcomes.`);
} else {
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} internal --help-all outcomes.`);
}
