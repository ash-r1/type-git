// Independent native oracle for the am completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of git am is exercised by every single option word and every
// ordered pair of distinct option words of a fixed vocabulary, with each operand shape, from two
// states: no session, with a mailbox whose patch applies, and a session stopped on a patch that
// does not apply. Every run starts from a fresh copy of that state with empty, non-terminal stdin.
// Outcomes that Git decides from the session, the mailbox or the patch application are recorded
// as delegated. The corpus witnesses the closure's mapping; it is not a completeness argument.
//
//   node scripts/am-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-am-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: join(base, 'global-config'),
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
/** Execute native Git with empty file-backed stdin; an abort is recorded, not thrown. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error) throw result.error;
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) => [
  'am',
  ...tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : [token[0], token[1]],
  ),
];
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^error: bad action '.*' for '--quoted-cr'$/, 'quoted-cr'],
  [/^error: invalid value for '--empty': '/, 'empty'],
  [/^error: invalid value for '--patch-format': '/, 'patch-format'],
  [/^error: invalid value for '--show-current-patch': '/, 'show-current-patch'],
  [/^error: options '.*' and '.*' cannot be used together$/, 'cmdmode'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^usage: git am /, 'usage'],
];
/** Outcomes decided from the session, the mailbox or patch application. */
const DELEGATED = [
  /^fatal: Resolve operation not in progress, we are not resuming\.$/,
  /^fatal: previous rebase directory .* still exists but mbox given\.$/,
  /^fatal: interactive mode requires patches on the command line$/,
  /^error: (Patch failed at|patch failed:|.*: patch does not apply|could not build fake ancestor|Failed to merge in the changes)/,
  /^Patch failed at /,
  /^error: unrecognized whitespace option '/,
  /^error: unable to normalize directory: /,
  /^BUG: /,
  /^fatal: unable to read from stdin; aborting$/,
  /^fatal: could not open '.*' for reading/,
  /^Patch format detection failed\.$/,
  /^error: Patch is empty\.?/,
  /^(fatal|error): (could not|failed to|cannot|Could not)/,
  /^fatal: Dirty index: cannot apply patches/,
  /^(fatal|error): You (still have|seem to have moved HEAD)/,
  /^No changes - did you forget to use 'git add'\?/,
  /^error: Failed to merge/,
];
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper'], ['--git-completion-helper-all']];
const WORDS = [
  ...HELP,
  ['--quoted-cr', 'strip'],
  ['--quoted-cr', 'bogus'],
  ['--empty', 'drop'],
  ['--empty', ''],
  ['--patch-format', 'mbox'],
  ['--patch-format', 'bogus'],
  ['--no-patch-format'],
  ['--show-current-patch'],
  ['--show-current-patch', 'diff'],
  ['--show-current-patch', 'bogus'],
  ['--continue'],
  ['--skip'],
  ['--abort'],
  ['--quit'],
  ['--allow-empty'],
  ['-3'],
  ['-i'],
  ['--whitespace', 'bogus'],
  ['--directory', '..'],
  ['--no-whitespace'],
  ['--no-directory'],
];

try {
  const idle = join(base, 'idle');
  const session = join(base, 'session');
  await mkdir(idle);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main'], idle).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(idle, 'file'), 'one\ntwo\nthree\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'one']]) {
    if (git(args, idle).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  await writeFile(join(idle, 'file'), 'one\n2\nthree\n');
  for (const args of [['commit', '-qam', 'two']]) {
    if (git(args, idle).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const mbox = git(['format-patch', '--stdout', '-1'], idle).stdout;
  if (git(['reset', '-q', '--hard', 'HEAD~1'], idle).status !== 0) throw new Error('Cannot reset oracle');
  await writeFile(join(idle, '.git', 'info', 'exclude'), 'mbox\n');
  await writeFile(join(idle, 'mbox'), mbox);
  cpSync(idle, session, { recursive: true });
  await writeFile(join(session, 'file'), 'one\nTWO\nthree\n');
  if (git(['commit', '-qam', 'conflict'], session).status !== 0) throw new Error('Cannot seed session');
  if (git(['am', 'mbox'], session).status === 0) throw new Error('The session patch applied');
  const cases = [];
  const unexpected = [];
  const record = (state, template, tokens) => {
    const command = 'am';
    const argv = serialize(tokens);
    rmSync(directory, { recursive: true, force: true });
    cpSync(template, directory, { recursive: true });
    const result = git(argv);
    const aborted = result.signal !== null;
    if (!aborted && ![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 129; the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = aborted || (result.status !== 0 && !help);
    const completion =
      // Since Git 2.56 a help word before the helper also exits 0, after printing the usage.
      result.status === 0 && !result.stdout.startsWith('usage: ') && tokens.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'));
    const lines = [...result.stderr.split('\n'), ...result.stdout.split('\n')];
    const diagnostic = failed ? (lines.find((line) => /^(fatal|error|usage|BUG):/.test(line)) ?? lines.find((line) => line !== '') ?? '') : '';
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = failed && site === undefined && (result.stderr === '' || lines.some((line) => DELEGATED.some((pattern) => pattern.test(line))));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${state} ${JSON.stringify(argv)}`);
    }
    // type-git restriction (wrapper.am.aborting-apply-negation): negated --whitespace and
    // --directory are refused unless internal help or a mode returns before patch application,
    // even when Git applies no patch with them (no patch left, or a resume that reloads the saved
    // session options).
    const restriction =
      !failed &&
      tokens.some((token) => Array.isArray(token) && ['--no-whitespace', '--no-directory'].includes(token[0])) &&
      !tokens.some((token) => Array.isArray(token) && ['--abort', '--quit', '--show-current-patch', '-h', '--help', '--help-all'].includes(token[0]))
        ? 'aborting-apply-negation'
        : undefined;
    cases.push({ state, command, tokens, argv, valid: !failed, delegated, ...(restriction ? { restriction } : {}), status: result.status, ...(aborted ? { signal: result.signal } : {}), diagnostic, ...(help ? { help } : {}), ...(completion ? { completion } : {}), ...(site ? { site } : {}) });
  };
  for (const [state, template] of [['idle', idle], ['session', session]]) {
    for (const tail of [[], [operand('mbox')], [operand('')]]) {
      record(state, template, tail);
      for (const first of WORDS) {
        record(state, template, [first, ...tail]);
        for (const second of WORDS) if (first !== second) record(state, template, [first, second, ...tail]);
      }
    }
  }
  // A later --help is an internal help exit (a first --help is documentation dispatch, which the
  // vocabulary leaves out), so these rows are recorded explicitly.
  for (const [state, template] of [['idle', idle], ['session', session]]) {
    for (const tokens of [
      [['--no-directory'], ['--help'], operand('mbox')],
      [['--no-whitespace'], ['--help'], operand('mbox')],
      [['--quoted-cr', 'bogus'], ['--help']],
      [['-h'], ['--help']],
    ]) {
      record(state, template, tokens);
    }
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy for every run of either a repository with no session and a mailbox whose patch applies, or a session stopped on a patch that does not apply; empty non-terminal stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep three decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  // Rows that decide help placement are always kept, so another row of the same family and length
  // cannot replace them.
  const pinned = [
    [['-h'], ['--quoted-cr', 'bogus']],
    [['--quoted-cr', 'bogus'], ['-h']],
    [['-h'], ['--quoted-cr', 'strip']],
    [['--git-completion-helper-all']],
    [['--git-completion-helper-all'], ['-h']],
    [['--no-directory'], ['--help'], { operand: 'mbox' }],
    [['--quoted-cr', 'bogus'], ['--help']],
  ].map((tokens) => JSON.stringify(tokens));
  const typeRows = cases.filter(
    (row) => !row.delegated && !row.restriction && row.state === 'idle' && pinned.includes(JSON.stringify(row.tokens)),
  );
  if (typeRows.length !== pinned.length) throw new Error('A pinned literal row is missing from the corpus');
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.restriction)) {
    const family = `${row.valid}:${row.site ?? ''}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 3 && !typeRows.some((other) => JSON.stringify(other.argv) === JSON.stringify(row.argv))) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/am-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'am'>[]> = [CheckedCommandArguments<'am', A, ${profile}>] extends [never] ? false : true;\nexport type NativeAmClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/am-closure-corpus.json', root), fixture],
    [new URL('test/types/am-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent am closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
