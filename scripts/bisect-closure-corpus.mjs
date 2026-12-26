// Independent native oracle for the bisect subcommand completion closures
// (docs/design/audit-completion.md). bisect parses its subcommand words by hand. Every argv-decided
// refusal site of the bisect subcommands is exercised by every single word and every ordered pair
// of distinct words of a fixed vocabulary, with each operand shape, from three repository states: no
// bisection, a bisection started with main as bad and main~3 as good, and the same bisection with
// the new/old terms. Every run starts from a fresh copy of that state with empty, non-terminal
// stdin. Outcomes that Git decides from the
// bisection state, revision resolution or files are recorded as delegated. The corpus witnesses
// the closures' mappings; it is not a completeness argument.
//
//   node scripts/bisect-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-bisect-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: join(base, 'global-config'),
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  PAGER: 'cat',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
// bisect visualize starts gitk when any of these is set and gitk is on PATH (bisect.c:bisect_visualize).
for (const name of ['DISPLAY', 'SESSIONNAME', 'MSYSTEM', 'SECURITYSESSIONID']) delete env[name];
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
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (subcommand, tokens) => [
  'bisect',
  subcommand,
  ...tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`],
  ),
];
/** Refusals decided by argv in the pinned Git baseline, labeled by refusal site. */
const RULES = [
  [/^error: '.*' is not a valid term$/, 'term-format'],
  // Revisions given to start are recorded under refs/bisect/<term>-<oid> before the terms are checked.
  [/^error: update_ref failed for ref 'refs\/bisect\/.*': refusing to update ref with bad name /, 'term-format'],
  [/^error: can't use the builtin command '.*' as a term$/, 'term-builtin'],
  [/^error: can't change the meaning of the term '.*'$/, 'term-meaning'],
  [/^error: please use two different terms$/, 'term-distinct'],
  [/^error: 'git bisect reset' requires either no argument or a commit$/, 'reset-arity'],
  [/^error: '' is not a valid commit$/, 'reset-empty'],
  [/^error: 'git bisect terms' requires 0 or 1 argument$/, 'terms-arity'],
  [/^error: invalid argument .* for 'git bisect terms'\.$/, 'terms-option'],
  [/^error: 'git bisect next' requires 0 arguments$/, 'next-arity'],
  [/^error: no logfile given$/, 'replay-arity'],
  [/^error: cannot read file '' for replaying$/, 'replay-empty'],
  [/^error: 'git bisect run' failed: no command provided\.$/, 'run-arity'],
  // Git 2.56: a leading --reset-when-found[=<where>] of run is consumed before the command.
  [/^error: bisect run failed: no command provided\.$/, 'run-arity'],
  [/^error: invalid value for '--reset-when-found': '.*'$/, 'reset-when-found-value'],
  [/^error: options '--reset-when-found' and '--no-checkout' cannot be used together$/, 'reset-when-found-no-checkout'],
  [/^error: 'git bisect (bad|new)' can take only one argument\.$/, 'bad-arity'],
  [/^error: Bad rev input: $/, 'rev-empty'],
  [/^fatal: '' does not appear to be a valid revision$/, 'start-empty-revision'],
];
/** Outcomes decided from the bisection state, revision resolution or files. */
const DELEGATED = [
  /^You need to start by "git bisect start"$/,
  /^error: no terms defined$/,
  /^error: '.+' is not a valid commit$/,
  /^error: cannot read file '.+' for replaying$/,
  /^error: Bad rev input: .+$/,
  /^fatal: Bad rev input \(not a commit\): /,
  /^error: We are not bisecting\.$/,
  /^fatal: '.*' does not appear to be a valid revision$/,
  /^fatal: (ambiguous argument|bad revision|empty string is not a valid pathspec)/,
  /^error: bisect run failed/,
  // The command is run: a word like --reset-when-foundx is a command that is not found.
  /^error: bogus exit code 127 for '.+' revision$/,
  /^error: Invalid command: you're currently in a .* bisect$/,
];
const REVS = [[], [operand('main~1')], [operand('')], [operand('nonrev')], [operand('main~1'), operand('main~2')]];
const START_WORDS = [
  ['--no-checkout'],
  ['--first-parent'],
  ['--term-good', 'fixed'],
  ['--term-old', 'fixed'],
  ['--term-bad', 'broken'],
  ['--term-new', 'broken'],
  ['--term-bad', 'fixed'],
  ['--term-good', 'help'],
  ['--term-good', 'bad'],
  ['--term-bad', 'good'],
  ['--term-good', 'a..b'],
  ['--term-bad', 'x.lock'],
  ['--term-good', ''],
  ['--reset-when-found'],
  ['--reset-when-found', 'original'],
  ['--reset-when-found', 'found'],
  ['--reset-when-found', 'bogus'],
  ['--reset-when-found', ''],
];
const SUBCOMMANDS = {
  start: {
    words: START_WORDS,
    operands: [[], [operand('main'), operand('main~2')], [operand('nonrev')], [['--'], operand('file')], [operand('main'), ['--'], operand('file')], [operand(''), ['--'], operand('file')], [operand('')]],
  },
  reset: { words: [], operands: [[], [operand('main')], [operand('')], [operand('nonrev')], [operand('main'), operand('main')]] },
  terms: { words: [['--term-good'], ['--term-old'], ['--term-bad'], ['--term-new']], operands: [[], [operand('x')], [operand('')]] },
  next: { words: [], operands: [[], [operand('x')]] },
  log: { words: [], operands: [[], [operand('x')]] },
  replay: { words: [], operands: [[], [operand('replay.log')], [operand('')], [operand('missing')], [operand('a'), operand('b')]] },
  skip: { words: [], operands: [...REVS, [operand('main~2..main')]] },
  visualize: { words: [], operands: [[], [operand('--oneline')]] },
  view: { words: [], operands: [[], [operand('--oneline')]] },
  run: {
    words: [],
    operands: [
      [],
      [operand('true')],
      [operand('--reset-when-found')],
      [operand('--reset-when-found'), operand('true')],
      [operand('--reset-when-found=found'), operand('true')],
      [operand('--reset-when-found=original'), operand('true')],
      [operand('--reset-when-found=bogus'), operand('true')],
      [operand('--reset-when-found='), operand('true')],
      [operand('--reset-when-found=found')],
      [operand('--reset-when-found=bogus')],
      [operand('--reset-when-foundx')],
      [operand('true'), operand('--reset-when-found')],
    ],
  },
  good: { words: [], operands: REVS },
  old: { words: [], operands: REVS },
  bad: { words: [], operands: REVS },
  new: { words: [], operands: REVS },
};

try {
  const idle = join(base, 'idle');
  const bisecting = join(base, 'bisecting');
  await mkdir(idle);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main'], idle).status !== 0) throw new Error('Cannot initialize oracle');
  for (const content of ['one', 'two', 'three', 'four']) {
    await writeFile(join(idle, 'file'), `${content}\n`);
    for (const args of [['add', '--', 'file'], ['commit', '-qm', content]]) {
      if (git(args, idle).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
    }
  }
  await writeFile(join(idle, '.git', 'info', 'exclude'), 'replay.log\n');
  await writeFile(join(idle, 'replay.log'), "git bisect start 'main' 'main~3'\n");
  cpSync(idle, bisecting, { recursive: true });
  if (git(['bisect', 'start', 'main', 'main~3'], bisecting).status !== 0) throw new Error('Cannot start bisection');
  const oldNew = join(base, 'old-new');
  cpSync(idle, oldNew, { recursive: true });
  if (git(['bisect', 'start', '--term-new=new', '--term-old=old', 'main', 'main~3'], oldNew).status !== 0) {
    throw new Error('Cannot start the old/new bisection');
  }
  const cases = [];
  const unexpected = [];
  const record = (state, template, subcommand, tokens, restriction) => {
    const command = `bisect ${subcommand}`;
    const argv = serialize(subcommand, tokens);
    rmSync(directory, { recursive: true, force: true });
    cpSync(template, directory, { recursive: true });
    const result = git(argv);
    if (result.status > 129) throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    const failed = result.status !== 0;
    const lines = result.stderr.split('\n');
    const diagnostic = failed ? (lines.find((line) => /^(fatal|error|usage):/.test(line)) ?? lines.find((line) => line !== '') ?? '') : '';
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // A failure without a diagnostic is a bisection result (for example only skipped commits
    // left), or, without a bisection, visualize and run finding no terms: both are state.
    const silent = failed && result.stderr === '';
    // Without a "--", bisect start reads a --reset-when-found value after an operand only when
    // every earlier operand names a commit, so a refusal of the first invalid value is the
    // repository's when an operand precedes it. With a "--" every earlier word must be an option
    // or a commit, so the refusal is decided by the argv.
    const firstOperand = tokens.findIndex((token) => !Array.isArray(token));
    const firstInvalid = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--reset-when-found' && token.length === 2 && !['original', 'found'].includes(token[1]));
    const valueAfterOperand =
      subcommand === 'start' &&
      site === 'reset-when-found-value' &&
      !tokens.some((token) => Array.isArray(token) && token.length === 1 && token[0] === '--') &&
      firstOperand >= 0 &&
      firstOperand < firstInvalid;
    const delegated = valueAfterOperand || (failed && site === undefined && (silent || lines.some((line) => DELEGATED.some((pattern) => pattern.test(line)))));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${state} ${JSON.stringify(argv)}`);
    }
    cases.push({ state, command, tokens, argv, valid: !failed, delegated, status: result.status, diagnostic, ...(site ? { site } : {}), ...(restriction ? { restriction } : {}) });
  };
  for (const [state, template] of [['idle', idle], ['bisecting', bisecting], ['old-new', oldNew]]) {
    for (const [subcommand, { words, operands }] of Object.entries(SUBCOMMANDS)) {
      for (const tail of operands) {
        record(state, template, subcommand, tail);
        for (const first of words) {
          record(state, template, subcommand, [first, ...tail]);
          for (const second of words) if (first !== second) record(state, template, subcommand, [first, second, ...tail]);
        }
      }
    }
  }
  // type-git restriction: an option word after an operand is still read as an option, while Git
  // reads it as a pathspec once a word is not a commit. These rows record Git's acceptance.
  for (const [state, template] of [['idle', idle]]) {
    for (const tail of [[operand('nonrev'), ['--term-good', 'a b']], [operand('nonrev'), ['--term-bad', 'help']], [operand('nonrev'), ['--reset-when-found'], ['--no-checkout']]]) {
      record(state, template, 'start', tail, 'option-after-non-revision');
    }
  }
  // A --reset-when-found value after an operand is parsed only when every earlier word names a
  // commit; the typed API leaves it to Git. These rows witness both repository outcomes.
  for (const [state, template] of [['idle', idle]]) {
    for (const tail of [[operand('nonrev'), ['--reset-when-found', 'bogus']], [operand('main~1'), ['--reset-when-found', 'bogus']], [operand('main~1'), operand('nonrev'), ['--reset-when-found', '']], [['--reset-when-found', 'found'], operand('main~1'), ['--reset-when-found', 'bogus']], [operand('main~1'), ['--reset-when-found', 'bogus'], ['--'], operand('file')], [operand('main~1'), ['--reset-when-found', ''], ['--']], [operand('main~1'), ['--reset-when-found', 'found'], ['--'], operand('file')]]) {
      record(state, template, 'start', tail);
    }
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy of a four-commit repository for every run, either idle or bisecting (bad main, good main~3) with bad/good or new/old terms; empty non-terminal stdin; no DISPLAY`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per subcommand, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.restriction)) {
    const family = `${row.command}:${row.valid}:${row.site ?? ''}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2 && !typeRows.some((other) => JSON.stringify(other.argv) === JSON.stringify(row.argv))) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }  // Every argv-decided --reset-when-found value that follows an operand is a type witness.
  const valueAfterOperand = (row) => row.command === 'bisect start' && row.tokens.findIndex((token) => !Array.isArray(token)) >= 0 && row.tokens.findIndex((token) => !Array.isArray(token)) < row.tokens.findIndex((token) => Array.isArray(token) && token[0] === '--reset-when-found' && token.length === 2);
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.restriction && valueAfterOperand(candidate))) {
    if (!typeRows.includes(row)) typeRows.push(row);
  }

  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/bisect-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeBisectClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/bisect-closure-corpus.json', root), fixture],
    [new URL('test/types/bisect-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent bisect closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
