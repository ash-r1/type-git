// Independent native oracle for the built-in aliases `stage` (cmd_add) and `init-db`
// (cmd_init_db): git.c dispatches each to the same function and flags as `add` and `init`. Every
// typed argv of the add and init corpora, plus the help and completion words, runs twice in
// identical fresh copies of the corpus' starting state (the add corpus' modified tracked file,
// pathspec files and stdin answer; an empty directory or one holding the repository r for init),
// once per name, and the outcomes (status, stdout and stderr) must match. The fixture records the alias
// argv with its outcome; the test checks that the strict builder treats the alias exactly like the
// command it names. It witnesses the alias parity, not the commands' completeness.
//
//   node scripts/alias-parity-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/alias-parity-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-alias-parity-'));
const seed = join(base, 'seed');
// Each run gets a fresh parent too, since init operands such as ../sep reach outside the work tree.
const work = join(base, 'work');
const directory = join(work, 'repo');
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
function git(args, cwd = directory, stdin = 'oracle-stdin') {
  const input = openSync(join(base, stdin), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}

/** Alias, the command it names, the corpus whose typed rows it replays, and the starting state. */
const PAIRS = [
  { alias: 'stage', command: 'add', corpus: 'add-rule-corpus.json', stdin: 'add-stdin' },
  { alias: 'init-db', command: 'init', corpus: 'init-closure-corpus.json', stdin: 'oracle-stdin' },
];
/** Help and completion words, which the add corpus does not record. */
const EXTRA = [
  [['-h']],
  [['--help-all']],
  [['-v'], ['--help']],
  [['-n'], ['-h']],
  [['--git-completion-helper']],
  [['--git-completion-helper-all']],
  [['-h'], ['--git-completion-helper']],
];

await writeFile(join(base, 'oracle-stdin'), '');
await writeFile(join(base, 'add-stdin'), 'file\n');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
// The add corpus' repository: one tracked file with a modification.
git(['init', '-q', '-b', 'main', seed], base);
await writeFile(join(seed, 'file'), 'one\n');
git(['add', '--', 'file'], seed);
git(['commit', '-q', '-m', 'seed'], seed);
await writeFile(join(seed, 'file'), 'one\ntwo\n');

/** Run argv in a fresh copy of the starting state and return its outcome. */
function run(state, argv, stdin) {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work);
  if (state === 'repository') {
    cpSync(seed, directory, { recursive: true });
    git(['update-index', '-q', '--refresh']);
    // The add corpus reads its pathspec files from ../oracle-paths and ../oracle-paths-nul.
    writeFileSync(join(work, 'oracle-paths'), 'file\n');
    writeFileSync(join(work, 'oracle-paths-nul'), 'file\0');
  } else {
    mkdirSync(directory);
    if (state === 'existing' && git(['init', '-q', 'r']).status !== 0) throw new Error('Cannot seed r');
  }
  const result = git(argv, directory, stdin);
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const cases = [];
const differences = [];
for (const { alias, command, corpus, stdin } of PAIRS) {
  const source = JSON.parse(await readFile(new URL(`test/fixtures/${corpus}`, root), 'utf8'));
  const start = command === 'add' ? 'repository' : 'empty';
  const rows = [
    ...source.cases.filter((row) => row.command === command),
    ...EXTRA.map((tokens) => ({ tokens, argv: [command, ...tokens.flat()] })),
  ];
  const seen = new Set();
  for (const row of rows) {
    const state = row.state ?? start;
    const key = JSON.stringify([state, row.tokens]);
    if (seen.has(key)) continue;
    seen.add(key);
    const words = row.argv.slice(command.split(' ').length);
    const named = run(state, [...command.split(' '), ...words], stdin);
    const aliased = run(state, [alias, ...words], stdin);
    if (named.status !== aliased.status || named.stdout !== aliased.stdout || named.stderr !== aliased.stderr) {
      differences.push(`${JSON.stringify(words)}: ${command} ${named.status} / ${alias} ${aliased.status}`);
    }
    const first = aliased.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    cases.push({
      alias,
      command,
      ...(state === start ? {} : { state }),
      tokens: row.tokens,
      argv: [alias, ...words],
      status: aliased.status,
      diagnostic: aliased.status === 0 ? '' : first.replaceAll(work, '<work>'),
    });
  }
}
await rm(base, { recursive: true, force: true });
if (differences.length > 0) throw new Error(`Alias outcomes differ:\n${differences.slice(0, 40).join('\n')}`);

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
// Compiler witnesses: every literal row of the add and init corpus type files, checked against
// the alias with the same expectation.
const typeSections = [];
for (const { alias, command, corpus } of PAIRS) {
  const source = await readFile(new URL(`test/types/${corpus.replace(/\.json$/, '.ts')}`, root), 'utf8');
  const accepted = source.split('\n').find((line) => line.startsWith('type Accepted<'));
  if (!accepted) throw new Error(`No Accepted type in the ${command} type witnesses`);
  const name = `Accepted${alias.replace(/(^|-)([a-z])/g, (_, __, letter) => letter.toUpperCase())}`;
  const rows = source.split('\n').filter((line) => line.startsWith('  Check<Accepted<'));
  typeSections.push(
    accepted.replace('type Accepted<', `type ${name}<`).replaceAll(`'${command}'`, `'${alias}'`),
    `export type ${name}Cases = readonly [`,
    ...rows.map((line) => line.replace('Check<Accepted<', `Check<${name}<`)),
    '];',
  );
}
const types = `// Generated by node scripts/alias-parity-corpus.mjs from the add and init corpus type witnesses.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\n${typeSections.join('\n')}\n`;
const typeFile = new URL('test/types/alias-parity-corpus.ts', root);
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/alias-parity-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  if ((await readFile(typeFile, 'utf8').catch(() => '')) !== types) {
    console.error('test/types/alias-parity-corpus.ts is stale');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} alias parity outcomes.`);
} else {
  await writeFile(fixture, text);
  await writeFile(typeFile, types);
  console.log(`Wrote ${cases.length} alias parity outcomes.`);
}
