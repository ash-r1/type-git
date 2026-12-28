// Independent native oracle for --end-of-options in the audited mid-frequency commands (am, apply,
// cherry-pick, revert, clean, config and its subcommands, describe, format-patch, grep, ls-files,
// ls-remote, mv, notes and notes add, rm, tag, remote and its subcommands, and the worktree
// subcommands). Their option pass stops at the marker; the ordinary passes consume it, and the
// revision passes of cherry-pick, revert and format-patch hand it to setup_revisions.
//
// Each "--" row runs one argv three times in fresh copies of a seeded repository: as written, with
// the "--" removed, and with the "--" replaced by the word "zz-dd" (the seed holds a file of that
// name next to the file "--", and outputs spell it back as "--"). The outcome is the exit status,
// stdout, stderr and the repository state afterwards. The reading is `boundary` when the argv
// behaves as without the "--", `word` when it behaves as with an ordinary word there, and is left
// out when both or neither match. The typed API spells a boundary as ["--"] and a literal word as
// { operand: '--' }, so a row fixes which of the two spellings type-git may accept for that argv.
// Plain rows record whether Git accepts the operand and option words after the marker; type-git
// refuses an option tuple there (a restriction) and accepts the operand spelling. A marker that
// follows a tag LASTARG_DEFAULT option is that option's value. The rows witness the marker, not
// the closure.
//
//   node scripts/end-of-options-mid-frequency-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, readdirSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const fixture = new URL('test/fixtures/end-of-options-mid-frequency-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-eoo-mid-'));
// The seed tree holds the repository, its worktrees (linked with relative paths) and p.diff; each
// run works in a fresh copy of the whole tree.
const seedTree = join(base, 'seed');
const seed = join(seedTree, 'repo');
const runTree = join(base, 'run');
const directory = join(runTree, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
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
/** Run Git and require success: the seeding and observation steps. */
function must(args, cwd = directory) {
  const result = git(args, cwd);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const operand = (value) => ({ operand: value });
const E = ['--end-of-options'];
const B = ['--'];
const WORD = 'zz-dd';
const lines = (text) => text.split('\n').filter((line) => line !== '');

// The seeded repository: "--", "zz-dd", "a" and "b" are committed on main (tag v1) and "a" is
// changed in the worktree; branch "other" has one more commit; "u" is untracked; remote "o"
// points at the repository itself; worktree "wt" is unlocked and "wtl" is locked; section zz holds one key; p.mbox
// holds the commit of "other" as a patch.
await writeFile(join(base, 'oracle-stdin'), '');
const version = git(['version'], base).stdout.trim();
if (version !== `git version ${baseline}`) throw new Error(`expected git version ${baseline}, got ${version}`);
await mkdir(seedTree);
must(['init', '-q', '-b', 'main', seed], base);
must(['config', 'worktree.useRelativePaths', 'true'], seed);
for (const name of ['--', WORD, 'a', 'b']) await writeFile(join(seed, name), 'x\n');
must(['add', '.'], seed);
must(['commit', '-q', '-m', 'one'], seed);
must(['tag', 'v1'], seed);
must(['branch', 'other'], seed);
must(['switch', '-q', 'other'], seed);
await writeFile(join(seed, 'c'), 'c\n');
must(['add', 'c'], seed);
must(['commit', '-q', '-m', 'two'], seed);
await writeFile(join(seed, 'p.mbox'), must(['format-patch', '--stdout', '-1'], seed));
must(['switch', '-q', 'main'], seed);
await writeFile(join(seed, 'a'), 'x\nchanged\n');
await writeFile(join(seed, 'u'), 'u\n');
must(['config', 'zz.k', 'v'], seed);
must(['config', 'a.b', 'v'], seed);
must(['remote', 'add', 'o', '.'], seed);
must(['fetch', '-q', 'o'], seed);
must(['worktree', 'add', '-q', '../wt', 'other'], seed);
must(['worktree', 'add', '-q', '--lock', '../wtl', 'v1'], seed);
// A stash entry that leaves the working tree as it is: the stash subcommands act on it.
must(['stash', 'store', '-m', 's', must(['stash', 'create'], seed).trim()], seed);
// The diff that apply reads: the changed "a".
await writeFile(join(seedTree, 'p.diff'), must(['diff'], seed));

/** Fixed words that make each command's argv runnable, before and after the marker. */
const COMMANDS = {
  am: { options: [], target: ['p.mbox'] },
  apply: { options: [['--check'], ['-R']], target: ['../p.diff'] },
  'cherry-pick': { options: [['-n']], target: ['other'] },
  revert: { options: [['-n']], target: ['other'] },
  clean: { options: [['-n']], target: ['u'] },
  config: { options: [], target: ['zz.k'] },
  'config get': { options: [], target: ['zz.k'] },
  'config list': { options: [['--local']], target: [] },
  'config set': { options: [], target: ['a.b', 'c'] },
  'config unset': { options: [], target: ['a.b'] },
  'config remove-section': { options: [], target: ['zz'] },
  'config rename-section': { options: [], target: ['zz', 'yy'] },
  describe: { options: [['--always'], ['--tags']], target: ['main'] },
  'format-patch': { options: [['--stdout']], target: ['main..other'] },
  // A path that limits the series: the reading of "--" changes which commits are output.
  'format-patch path': { command: 'format-patch', options: [['--stdout']], target: ['main..other', 'c'] },
  grep: { options: [['-e', 'x']], target: ['main', 'b'] },
  // With no -e, the first operand is the pattern: grep skips a "--" before it.
  'grep pattern': { command: 'grep', options: [], target: ['x', 'main', 'b'] },
  'ls-files': { options: [], target: ['b'] },
  'ls-remote': { options: [], target: ['.'] },
  mv: { options: [['-n']], target: ['b', 'd'] },
  notes: { options: [], target: [] },
  'notes add': { options: [['-m', 'n']], target: ['main'] },
  rm: { options: [['-n']], target: ['b'] },
  // --contains, --merged and --points-at are LASTARG_DEFAULT: they take the next word.
  tag: {
    options: [],
    target: ['t1'],
    extra: [[['--contains'], E, operand('main')], [['-l'], ['--points-at'], E, operand('main')]],
  },
  remote: { options: [], target: [] },
  'remote add': { options: [], target: ['o2', 'u2'] },
  'remote get-url': { options: [], target: ['o'] },
  'remote prune': { options: [['-n']], target: ['o'] },
  'remote rename': { options: [], target: ['o', 'p'] },
  'remote rm': { options: [], target: ['o'] },
  'remote set-branches': { options: [], target: ['o', 'main'] },
  'remote set-head': { options: [], target: ['o', 'main'] },
  'remote set-url': { options: [], target: ['o', 'u2'] },
  'remote show': { options: [['-n']], target: ['o'] },
  'remote update': { options: [], target: ['o'] },
  'worktree add': { options: [['-q']], target: ['../wt2', 'v1'] },
  'worktree list': { options: [], target: [] },
  'worktree lock': { options: [], target: ['../wt'] },
  'worktree move': { options: [], target: ['../wt', '../wt3'] },
  'worktree prune': { options: [['-n']], target: [] },
  'worktree remove': { options: [], target: ['../wt'] },
  'worktree repair': { options: [], target: [] },
  'worktree unlock': { options: [], target: ['../wtl'] },
  // The stash subcommands whose parser consumes the marker. store keeps it (KEEP_UNKNOWN_OPT) and
  // create reads no options, so Git refuses or keeps the marker there.
  'stash apply': { options: [['-q']], target: ['stash@{0}'] },
  'stash drop': { options: [['-q']], target: ['stash@{0}'] },
  'stash pop': { options: [['-q']], target: ['stash@{0}'] },
  'stash branch': { options: [], target: ['nb', 'stash@{0}'] },
  'stash clear': { options: [], target: [] },
  'stash save': { options: [['-q']], target: ['msg'] },
  // The implicit push: cmd_stash keeps the marker for push_stash, which consumes it. After it,
  // paths still need a leading "--" (the dash-dash rows) unless patch mode is active.
  stash: {
    options: [['-q']],
    target: [],
    extra: [
      [E, operand('a')],
      [['-k'], E, operand('a')],
      [['-m', 'msg'], E],
    ],
  },
};

/** Token shapes after the command's fixed words; `X` is the "--" spelling under test. */
function shapes(spec) {
  const target = spec.target.map(operand);
  const rows = [
    { tokens: (X) => [E, X, ...target] },
    { tokens: (X) => [E, ...target, X, operand('b')] },
    ...(target.length ? [{ tokens: (X) => [target[0], E, X, ...target.slice(1)] }] : []),
    ...(target.length > 1 ? [{ tokens: (X) => [E, target[0], X, ...target.slice(1)] }] : []),
  ];
  const plain = [
    [E, ...target],
    [E, operand('-q'), ...target.slice(1)],
    [E, ['-q'], ...target.slice(1)],
    [E, ['-h']],
    [E, operand('-h')],
    [['-h'], E, operand('-x')],
    [E, E, ...target],
    ...(target.length ? [[target[0], E, ...target.slice(1)]] : []),
  ];
  return { rows, plain: [...plain, ...(spec.extra ?? [])] };
}

/** The repository state that a command may change, with temporary paths normalized. */
function snapshot() {
  const state = [
    must(['status', '--porcelain=v1', '-uall']),
    must(['for-each-ref', '--format=%(refname) %(objectname)']),
    must(['config', '--local', '--list']),
    must(['worktree', 'list', '--porcelain']),
    git(['notes', 'list']).stdout,
    readdirSync(runTree).sort().join(' '),
  ].join('\n');
  return state.replaceAll(base, '<tmp>');
}
/** Run one argv in a fresh copy of the seed: the outcome Git reports and the state it leaves. */
function outcome(argv) {
  rmSync(runTree, { recursive: true, force: true });
  cpSync(seedTree, runTree, { recursive: true });
  const result = git(argv);
  const normalize = (text) => text.replaceAll(base, '<tmp>');
  const stderr = lines(normalize(result.stderr));
  const diagnostic = stderr.find((line) => /^(fatal|error|usage):/.test(line)) ?? stderr[0] ?? '';
  return {
    status: result.status,
    diagnostic,
    // Listings follow name order, so the lines are compared as a set: "--" and "zz-dd" sort apart.
    text: [result.status, lines(normalize(result.stdout)).sort().join('\n'), normalize(result.stderr), snapshot()].join('\0'),
  };
}
/** Spell tokens without importing production serialization: a short value is the next word. */
const serialize = (tokens) => tokens.flatMap((token) => (Array.isArray(token) ? token : [token.operand]));

const cases = [];
for (const [name, spec] of Object.entries(COMMANDS)) {
  const command = spec.command ?? name;
  const { rows, plain } = shapes(spec);
  for (const row of rows) {
    const boundaryTokens = [...spec.options, ...row.tokens(B)];
    const wordTokens = [...spec.options, ...row.tokens(operand('--'))];
    const argv = [...command.split(' '), ...serialize(boundaryTokens)];
    const marker = argv.indexOf('--end-of-options');
    const at = argv.indexOf('--', marker);
    const written = outcome(argv);
    const removed = outcome(argv.toSpliced(at, 1));
    const replaced = outcome(argv.toSpliced(at, 1, WORD));
    const asWord = replaced.text.replaceAll(WORD, '--');
    const sorted = (text) => text.split('\0').map((part) => part.split('\n').sort().join('\n')).join('\0');
    const boundary = written.text === removed.text;
    const word = sorted(written.text) === sorted(asWord);
    const reading = boundary === word ? undefined : boundary ? 'boundary' : 'word';
    // Both spellings serialize to the same argv; Git's reading decides which one is the API's.
    cases.push({
      command,
      kind: 'dash-dash',
      boundaryTokens,
      wordTokens,
      argv,
      valid: written.status === 0,
      status: written.status,
      diagnostic: written.diagnostic,
      ...(reading ? { reading } : {}),
    });
  }
  for (const shape of plain) {
    const tokens = [...spec.options, ...shape];
    const argv = [...command.split(' '), ...serialize(tokens)];
    const { status, diagnostic } = outcome(argv);
    cases.push({ command, kind: 'plain', tokens, argv, valid: status === 0, status, diagnostic });
  }
}
await rm(base, { recursive: true, force: true });

const text = `${JSON.stringify({ git: baseline, cases }, null, 2)}\n`;
if (check) {
  if ((await readFile(fixture, 'utf8')) !== text) {
    console.error('test/fixtures/end-of-options-mid-frequency-corpus.json differs from the native outcomes');
    process.exit(1);
  }
  console.log(`Checked ${cases.length} --end-of-options mid-frequency outcomes.`);
} else {
  await mkdir(new URL('test/fixtures/', root), { recursive: true });
  await writeFile(fixture, text);
  console.log(`Wrote ${cases.length} --end-of-options mid-frequency outcomes.`);
}
