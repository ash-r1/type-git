// Independent native oracle for the shortlog completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_shortlog is exercised by
// each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with HEAD. Cases run in one repository with two commits on
// main, with empty file-backed stdin (not a terminal, so a call without revisions reads the log
// from stdin). The revision option language that shortlog shares with log is sampled here and
// compared in full by its own corpora. Outcomes decided by object lookup or by stdin not being a
// terminal are recorded as delegated. The corpus witnesses the closure's mappings; it is not a
// completeness argument.
//
//   node scripts/shortlog-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-shortlog-closure-')));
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
    if (result.error) throw result.error;
    if (result.signal) throw new Error(`Git terminated: ${result.signal}: ${JSON.stringify(args)}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Long option values attach with '='; the optional -w value attaches; other short option values
 * follow as their own word. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--') || token[0] === '-w'
          ? [token[0] === '-w' ? `-w${token[1]}` : `${token[0]}=${token[1]}`]
          : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^error: unrecognized argument: /, 'unrecognized'],
  [/^error: too many arguments given outside repository$/, 'outside-repository'],
  [/^error: unknown group type: /, 'group-values'],
  [/^error: -w\[<width>/, 'wrap-values'],
  [/^fatal: ambiguous argument '': /, 'empty-revision'],
  [/^fatal: empty string is not a valid pathspec\. /, 'empty-pathspec'],
  [/^fatal: bad revision '\^'$/, 'revision-words'],
  [/^fatal: option '[^']*' must come before non-option arguments$/, 'revision-words'],
  [/^fatal: --combined-all-paths makes no sense without -c or --cc$/, 'revision-final'],
  [/^(error|fatal): (option|switch|unknown option|unknown switch|did you mean|.*requires a value|.* requires an argument|.*expects|.*cannot be used together)/, 'parse-options'],
];
/** Refusals decided by the repository or by stdin, recorded but not compared. */
const DELEGATED = [
  [/^fatal: ambiguous argument '(?!')/, 'object-resolution'],
  [/^fatal: bad revision '(?!\^')/, 'object-resolution'],
  [/^fatal: using .* with stdin is not supported$/, 'stdin-log'],
  [/^fatal: using multiple --group options with stdin is not supported$/, 'stdin-log'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-c'],
  ['--committer'],
  ['--no-committer'],
  ['-n'],
  ['-s'],
  ['-e'],
  ['-w'],
  ['-w', '76,6,9'],
  ['-w', '10,20'],
  ['-w', '0,5,5'],
  ['-w', '-1'],
  ['-w', 'x'],
  ['--group', 'author'],
  ['--group', 'Committer'],
  ['--group', 'trailer:x'],
  ['--group', 'format:%an'],
  ['--group', '%ae'],
  ['--group', 'bogus'],
  ['--group', ''],
  ['--no-group'],
  ['--format', '%an'],
  ['--max-count', '1'],
  ['--all'],
  ['--not'],
  ['--stdin'],
  ['--filter', 'blob:none'],
  ['--single-worktree'],
  ['--combined-all-paths'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('HEAD~1..HEAD')],
  [operand('')],
  [operand('nope')],
  [operand('^')],
  [['--'], operand('a')],
  [operand('HEAD'), ['--'], operand('a')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
    ['commit', '-q', '-m', 'one'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  await writeFile(join(directory, 'a'), 'y\n');
  if (git(['commit', '-q', '-am', 'two']).status !== 0) throw new Error('Cannot seed the repository');
  const outside = join(base, 'outside');
  await mkdir(outside, { recursive: true });
  const cases = [];
  const unexpected = [];
  const isHelp = (result) => (result.status === 0 || result.status === 129) && /^usage: git shortlog /.test(result.stdout);
  const completion = (word) => word === '--git-completion-helper' || word === '--git-completion-helper-all';
  const record = (tokens, inRepository = true) => {
    const argv = ['shortlog', ...serialize(tokens)];
    const result = git(argv, inRepository ? directory : outside);
    if (result.status !== 0 && result.status !== 128 && result.status !== 129) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = isHelp(result);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    let delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // Outside a repository shortlog always reads the log from stdin, so its group checks are
    // decided by argv.
    const outsideStdin = !inRepository && delegated === 'stdin-log';
    if (outsideStdin) delegated = undefined;
    const site = outsideStdin
      ? 'outside-stdin-groups'
      : refused && delegated === undefined
        ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]
        : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // A delegated row is run again with HEAD for an unresolvable name, or with HEAD added as a
    // revision when Git read the log from stdin, which shows whether Git accepts the rest.
    let resolved;
    if (delegated && !inRepository) throw new Error(`Delegated outside a repository: ${JSON.stringify(argv)}`);
    if (delegated) {
      const separator = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--');
      const kept =
        delegated === 'stdin-log'
          ? separator < 0
            ? [...tokens, operand('HEAD')]
            : [...tokens.slice(0, separator), operand('HEAD'), ...tokens.slice(separator)]
          : tokens;
      const words = ['shortlog', ...serialize(kept)].map((word) => (word === 'nope' ? 'HEAD' : word));
      const again = git(words);
      const line = again.stderr.split('\n').find((text) => /^(fatal|error|usage):/.test(text)) ?? '';
      if (words.join('\0') === argv.join('\0') || DELEGATED.some(([pattern]) => pattern.test(line))) {
        throw new Error(`Cannot resolve ${JSON.stringify(argv)}: ${diagnostic}`);
      }
      resolved = !(again.status >= 128 && !isHelp(again));
    }
    // The typed API spells a completion helper only as the sole word (a restriction).
    // Outside a repository setup_revisions does not run, so its final checks (such as
    // --combined-all-paths without -c or --cc) do not apply; the typed API still applies them.
    const restricted = !refused && !help && argv.some(completion) && argv.length > 2
      ? 'completion'
      : !refused && !help && !inRepository && argv.includes('--combined-all-paths')
        ? 'outside-revision-final'
        : undefined;
    cases.push({
      command: 'shortlog',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(resolved !== undefined ? { resolved } : {}),
      ...(restricted ? { restricted } : {}),
      ...(inRepository ? {} : { inRepository: false }),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || !tail.some((token) => Array.isArray(token) && token[0] === '--')) record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // -- only ends the options before an operand.
  for (const tail of [OPERANDS[0], OPERANDS[1]]) {
    for (const first of WORDS) {
      if (first[0] === '--') continue;
      for (const second of WORDS) if (first !== second && second[0] !== '--') record([first, second, ...tail]);
    }
  }
  // An option after a word that is not a revision (a path such as . or ..) is refused; before it
  // the option is accepted.
  for (const tokens of [
    [operand('.'), ['--all']],
    [operand('..'), ['--all']],
    [['--all'], operand('.')],
  ]) {
    record(tokens);
  }
  // Outside a repository cmd_shortlog runs no setup_revisions, so every word that only
  // setup_revisions reads (operands, "--" and the ref-selection pseudo-options) is left over.
  for (const tail of [[], [operand('HEAD')], [['--']], [['--'], operand('a')]]) {
    record(tail, false);
    for (const first of WORDS) if (first[0] !== '--' || tail.length === 0) record([first, ...tail], false);
  }
  // Final group states outside a repository: -c sets the committer bit that --no-group clears.
  for (const tokens of [
    [['-c'], ['--group', 'author']],
    [['-c'], ['--no-group'], ['--group', 'author']],
    [['--group', 'author'], ['--no-group'], ['-c']],
    [['-c'], ['--no-committer'], ['--group', 'author']],
    [['--group', 'author'], ['--group', 'Committer']],
    [['--group', 'author'], ['--group', 'Author']],
    [['--group', 'committer'], ['-c']],
    [['--group', 'trailer:x'], ['--no-group']],
    [['--group', '%an']],
    // --no-committer clears the committer bit however it was set, and --committer sets it.
    [['--group', 'author'], ['--group', 'committer'], ['--no-committer']],
    [['--group', 'committer'], ['--no-committer'], ['--group', 'author']],
    [['--group', 'committer'], ['--no-committer']],
    [['--group', 'author'], ['--committer']],
    [['--committer'], ['--no-committer'], ['--group', 'author']],
    [['--group', 'trailer:x'], ['--no-committer']],
    [['--group', 'trailer:x'], ['--no-group'], ['--group', 'author']],
  ]) {
    record(tokens, false);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository with two commits on main, and a directory outside any repository (rows with inRepository false); no global or system configuration; empty file-backed stdin that is not a terminal`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types, and the
  // group and wrap value languages and the sole-word completion restriction are checked by the
  // runtime builder only.
  const runtimeOnly = new Set(['parse-options', 'group-values', 'wrap-values', 'outside-stdin-groups']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter(
    (candidate) =>
      !candidate.delegated &&
      !candidate.restricted &&
      candidate.inRepository !== false &&
      !runtimeOnly.has(candidate.site),
  )) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/shortlog-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'shortlog'>[]> = [CheckedCommandArguments<'shortlog', A, ${profile}>] extends [never] ? false : true;\nexport type NativeShortlogClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/shortlog-closure-corpus.json', root), fixture],
    [new URL('test/types/shortlog-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent shortlog closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
