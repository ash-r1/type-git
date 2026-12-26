// Independent native oracle for the merge-base completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_merge_base and its mode
// handlers is exercised by each single word of a fixed vocabulary with each operand shape, and by
// every ordered pair of distinct words with zero to three revisions. Cases run in one repository
// with two diverged branches. Outcomes decided by object or ref resolution are recorded as
// delegated. The corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/merge-base-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-merge-base-closure-')));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CEILING_DIRECTORIES: base,
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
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
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
const serialize = (tokens) => tokens.flatMap((token) => (Array.isArray(token) ? token : [token.operand]));
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^usage: git merge-base /, 'arity'],
  [/^fatal: --is-ancestor takes exactly two commits$/, 'ancestor-arity'],
  [/^fatal: options '--(independent|is-ancestor)' and '--all' cannot be used together$/, 'all-modes'],
  [/^error: options '--[a-z-]+' and '--[a-z-]+' cannot be used together$/, 'command-modes'],
  [/^fatal: (Not a valid object name:? (''|)|No such ref: '')$/, 'empty-operand'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Refusals decided by object and ref resolution, recorded but not compared with the builder. */
const DELEGATED = [
  [/^fatal: (Not a valid object name|Not a valid commit name|No such ref: )/, 'revisions'],
  [/^error: object [0-9a-f]+ is a \w+, not a commit$/, 'revisions'],
  [/^fatal: Not a valid object name -$/, 'revisions'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-a'],
  ['--all'],
  ['--no-all'],
  ['--octopus'],
  ['--independent'],
  ['--is-ancestor'],
  ['--fork-point'],
  ['--no-octopus'],
  ['--all=1'],
];
const OPERANDS = [
  [],
  [operand('main')],
  [operand('main'), operand('side')],
  [operand('main'), operand('side'), operand('HEAD')],
  [operand('')],
  [operand('main'), operand('')],
  [operand('nope'), operand('main')],
  [operand('main^{tree}'), operand('main')],
  [['--'], operand('-a'), operand('main')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory);
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'a'],
    ['branch', 'side'],
    ['commit', '-q', '--allow-empty', '-m', 'b'],
    ['checkout', '-q', 'side'],
    ['commit', '-q', '--allow-empty', '-m', 'c'],
    ['checkout', '-q', 'main'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['merge-base', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Help prints usage on stdout; an arity refusal prints it on stderr.
    const help = (result.status === 0 || result.status === 129) && /^usage: git merge-base /.test(result.stdout);
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    // Exit 1 without a diagnostic is "no merge base" (or not an ancestor); --fork-point also exits 1
    // when an object is not a commit, which object resolution decides.
    const lookup = result.status === 1 && DELEGATED.some(([pattern]) => pattern.test(diagnostic));
    const refused = (result.status >= 128 && !help) || lookup;
    const site = refused ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'merge-base',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // unknown words are not paired and -- only ends the options before an operand.
  const paired = WORDS.filter((word) => !['--no-octopus', '--all=1', '--git-completion-helper-all'].includes(word[0]));
  for (const tail of OPERANDS.slice(0, 4)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Each mode with up to four revisions, and a repeated mode word.
  const revisions = [operand('main'), operand('side'), operand('HEAD'), operand('main')];
  for (const mode of [[], [['--octopus']], [['--independent']], [['--is-ancestor']], [['--fork-point']], [['--octopus'], ['--octopus']]]) {
    for (const all of [[], [['--all']]]) record([...mode, ...all, ...revisions]);
  }
  // Words after a revision, negation before a mode, and the revisions - and @.
  for (const tokens of [
    [operand('main'), ['--is-ancestor'], ['--all']],
    [operand('main'), ['--is-ancestor'], operand('side')],
    [['--all'], ['--no-all'], ['--independent'], operand('main')],
    [['--no-all'], ['--all'], ['--independent'], operand('main')],
    [['--fork-point'], operand(''), ['--all']],
    [operand(''), ['-h']],
    [['--'], operand('-'), operand('main')],
    [['--fork-point'], ['--'], operand('-')],
    [operand('@'), operand('main')],
    [['--fork-point'], operand('side'), operand('HEAD^{tree}')],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository whose branches main and side diverge after a shared root commit, with main checked out; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && candidate.site !== 'parse-options')) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/merge-base-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'merge-base'>[]> = [CheckedCommandArguments<'merge-base', A, ${profile}>] extends [never] ? false : true;\nexport type NativeMergeBaseClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/merge-base-closure-corpus.json', root), fixture],
    [new URL('test/types/merge-base-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent merge-base closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
