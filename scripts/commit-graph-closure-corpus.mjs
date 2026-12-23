// Independent native oracle for the commit-graph completion closures
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_commit_graph,
// graph_verify and graph_write in builtin/commit-graph.c is exercised by each single word of a
// fixed vocabulary with each operand shape, by every ordered pair of distinct words, and by
// --object-dir before the subcommand. Each case starts from a repository with two commits and
// no commit-graph file, with empty file-backed stdin. Outcomes decided by the filesystem are
// recorded as delegated. The corpus witnesses the closures' mappings; it is not a completeness
// argument.
//
//   node scripts/commit-graph-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-commit-graph-closure-')));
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
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}: ${JSON.stringify(args)}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Long option values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) => (!Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`]));
/** Refusals decided by argv in the pinned Git baseline, labeled by obligation. */
const RULES = [
  [/^fatal: use at most one of --reachable, --stdin-commits, or --stdin-packs$/, 'write-sources'],
  [/^fatal: unrecognized --split argument, /, 'split-value'],
  [/^error: option `max-new-filters' expects a numerical value$/, 'max-new-filters-value'],
  [/^error: value .* for option `[a-z-]*' not in range /, 'integer-range'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean|ambiguous option|malformed expiration date) /, 'parse-options'],
  [/^fatal: The empty string is not a valid path$/, 'object-dir-empty'],
  [/^fatal: malformed expiration date '/, 'expire-time-value'],
  [/^error: need a subcommand$/, 'subcommand'],
  [/^error: unknown subcommand: /, 'subcommand'],
  [/^usage: git commit-graph /, 'usage'],
];
/** Refusals decided by the filesystem, recorded but not compared. */
const DELEGATED = [[/^fatal: could not find object directory matching /, 'object-directory']];
const OBJECTS = '.git/objects';
const COMMON = [
  ['--object-dir', OBJECTS],
  ['--object-dir', ''],
  ['--object-dir', 'missing'],
  ['--no-object-dir'],
  ['--progress'],
  ['--no-progress'],
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
];
const WORDS = {
  write: [
    ...COMMON,
    ['--reachable'],
    ['--no-reachable'],
    ['--stdin-packs'],
    ['--no-stdin-packs'],
    ['--stdin-commits'],
    ['--no-stdin-commits'],
    ['--append'],
    ['--no-append'],
    ['--changed-paths'],
    ['--no-changed-paths'],
    ['--split'],
    ['--split', 'no-merge'],
    ['--split', 'replace'],
    ['--split', 'bogus'],
    ['--split', ''],
    ['--no-split'],
    ['--max-commits', '5'],
    ['--max-commits', 'x'],
    ['--max-commits', ''],
    ['--max-commits', '1k'],
    ['--max-commits', '-1'],
    ['--max-commits', '99999999999'],
    ['--no-max-commits'],
    ['--size-multiple', '3'],
    ['--size-multiple', 'x'],
    ['--size-multiple', '0'],
    ['--size-multiple', '2g'],
    ['--expire-time', 'now'],
    ['--expire-time', 'bogus'],
    ['--expire-time', ''],
    ['--expire-time', 'never'],
    ['--expire-time', '2.weeks.ago'],
    ['--expire-time', 'yesterday'],
    ['--no-expire-time'],
    ['--max-new-filters', '3'],
    ['--max-new-filters', '-1'],
    ['--max-new-filters', 'x'],
    ['--max-new-filters', ''],
    ['--max-new-filters', ' 3'],
    ['--max-new-filters', '+3'],
    ['--max-new-filters', '3x'],
    ['--max-new-filters', '0x10'],
    ['--max-new-filters', '-'],
    ['--max-new-filters', '99999999999999999999'],
    ['--max-new-filters', '\t-2'],
    ['--no-max-new-filters'],
    ['--shallow'],
  ],
  verify: [...COMMON, ['--shallow'], ['--no-shallow'], ['--reachable']],
};
const OPERANDS = [[], [operand('x')], [operand('')], [operand('-x')]];
/** Words whose pair outcome adds nothing: help requests end parsing, -- ends the options. */
const UNPAIRED = new Set(['-h', '--help-all', '--']);

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'one'],
    ['commit', '-q', '--allow-empty', '-m', 'two'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const reset = () => {
    for (const name of ['commit-graph', 'commit-graphs']) {
      rmSync(join(directory, '.git', 'objects', 'info', name), { recursive: true, force: true });
    }
  };
  const cases = [];
  const unexpected = [];
  const record = (command, tokens) => {
    reset();
    const argv = [...command.split(' '), ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = [0, 129].includes(result.status) && /^usage: git commit-graph /.test(result.stdout);
    const refused = result.status !== 0 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // type-git refuses --object-dir before the operation word (Git 2.98 refuses it too).
    const restricted =
      command === 'commit-graph' && tokens.some((token) => Array.isArray(token) && /^--(no-)?object-dir$/.test(token[0]))
        ? { restricted: 'root-object-dir' }
        : {};
    cases.push({
      command,
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...restricted,
    });
  };
  for (const [operation, words] of Object.entries(WORDS)) {
    const command = `commit-graph ${operation}`;
    for (const tail of OPERANDS) {
      record(command, tail);
      for (const first of words) record(command, [first, ...tail]);
    }
    const paired = words.filter((word) => !UNPAIRED.has(word[0]));
    for (const first of paired) {
      for (const second of paired) if (first !== second) record(command, [first, second]);
    }
    for (const tokens of [
      // Each source word is a separate boolean: the last state of each counts.
      [['--reachable'], ['--stdin-packs'], ['--no-reachable']],
      [['--stdin-commits'], ['--stdin-packs'], ['--no-stdin-packs'], ['--reachable']],
      // A refused --split value dies at once, even when a later value would be valid.
      [['--split', 'bogus'], ['--split', 'replace']],
      [['--split', 'replace'], ['--split', 'bogus']],
      // A missing value (the option is the last word).
      [['--object-dir']],
      [['--max-commits']],
      [['--expire-time']],
      [['--max-new-filters']],
      // -- ends the options; a later word is an operand.
      [['--'], operand('--shallow')],
      [['--'], ['--']],
    ]) {
      if (operation === 'write' || !tokens.some((token) => Array.isArray(token) && /reachable|stdin|split|max|expire/.test(token[0]))) {
        record(command, tokens);
      }
    }
  }
  // The root command: its own options and help before the operation word. The operation's own
  // words are forwarded as literal operands; their outcomes belong to the operation grammars above.
  const ROOT = [
    [],
    [['--object-dir', OBJECTS]],
    [['--object-dir', '']],
    [['--object-dir', 'missing']],
    [['--no-object-dir']],
    [['--progress']],
    [['-h']],
    [['--help-all']],
    [['--git-completion-helper']],
    [['--git-completion-helper-all']],
    [['--']],
  ];
  for (const head of ROOT) {
    for (const tail of [[], [operand('write')], [operand('verify')], [operand('bogus')], [operand('verify'), operand('--shallow')]]) {
      record('commit-graph', [...head, ...tail]);
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile: `Git ${baseline}; one repository on main with two empty commits and no commit-graph file before each case; --object-dir values relative to the work tree; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family, command and length; the runtime
  // test replays every case. Delegated rows and unknown spellings are not argument types.
  const runtimeOnly = new Set(['parse-options', 'usage', 'subcommand']);
  const typeRows = new Map();
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.restricted && !runtimeOnly.has(candidate.site))) {
    const family = `${row.command}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      if (!typeRows.has(row.command)) typeRows.set(row.command, []);
      typeRows.get(row.command).push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const literal = [...typeRows].map(([command, rows], index) => {
    const name = `Accepted${index}`;
    return `type ${name}<A extends readonly GitCommandArgument<'${command}'>[]> = [CheckedCommandArguments<'${command}', A, ${profile}>] extends [never] ? false : true;\nexport type NativeCommitGraphClosureCases${index} = readonly [\n${rows.map((row) => `  Check<${name}<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  });
  const types = `// Generated by node scripts/commit-graph-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\n${literal.join('')}`;
  const outputs = [
    [new URL('test/fixtures/commit-graph-closure-corpus.json', root), fixture],
    [new URL('test/types/commit-graph-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent commit-graph closure outcomes (${[...typeRows.values()].flat().length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
