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
/** Refusals decided by argv in Git 2.55.0, labeled by obligation. */
const RULES = [
  [/^error: unrecognized argument: /, 'unrecognized'],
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
  if (git(['--version'], base).stdout.trim() !== 'git version 2.55.0') throw new Error('The oracle requires Git 2.55.0');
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
  const cases = [];
  const unexpected = [];
  const isHelp = (result) => result.status === 129 && /^usage: git shortlog /.test(result.stdout);
  const completion = (word) => word === '--git-completion-helper' || word === '--git-completion-helper-all';
  const record = (tokens) => {
    const argv = ['shortlog', ...serialize(tokens)];
    const result = git(argv);
    if (result.status !== 0 && result.status !== 128 && result.status !== 129) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = isHelp(result);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // A delegated row is run again with HEAD for an unresolvable name, or with HEAD added as a
    // revision when Git read the log from stdin, which shows whether Git accepts the rest.
    let resolved;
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
    const restricted = !refused && !help && argv.some(completion) && argv.length > 2 ? 'completion' : undefined;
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
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        'Git 2.55.0; one repository with two commits on main; no global or system configuration; empty file-backed stdin that is not a terminal',
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types, and the
  // group and wrap value languages and the sole-word completion restriction are checked by the
  // runtime builder only.
  const runtimeOnly = new Set(['parse-options', 'group-values', 'wrap-values']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter(
    (candidate) =>
      !candidate.delegated &&
      !candidate.restricted &&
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
