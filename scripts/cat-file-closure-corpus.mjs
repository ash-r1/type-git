// Independent native oracle for the cat-file completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_cat_file is exercised by
// each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with HEAD:a. Cases run in one repository whose commit holds
// the file a, with empty file-backed stdin for the batch modes. Outcomes decided by object lookup
// are recorded as delegated, with the result of the same argv where a resolvable name replaces
// the unresolvable one. The corpus witnesses the closure's mappings; it is not a completeness
// argument.
//
//   node scripts/cat-file-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-cat-file-closure-')));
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
/** Long option values attach with '='; short option values follow as their own word. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^error: only one batch option may be specified$/, 'batch-once'],
  [/^usage: objects filter only supported in batch mode$/, 'filter-batch'],
  [/^usage: objects filter not supported: /, 'filter-kind'],
  [/^fatal: '--path=<path\|tree-ish>' needs '--filters' or '--textconv'$/, 'path-mode'],
  [/^fatal: '(--follow-symlinks|--buffer|--batch-all-objects|-z|-Z)' requires a batch mode$/, 'batch-required'],
  [/^fatal: '-[eptsb]' is incompatible with batch mode$/, 'batch-query'],
  [/^fatal: batch modes take no arguments$/, 'batch-operands'],
  [/^fatal: <rev> required with '--(textconv|filters)'$/, 'mode-operands'],
  [/^fatal: <object> required with '-[epts]'$/, 'mode-operands'],
  [/^fatal: too many arguments$/, 'mode-operands'],
  [/^usage: git cat-file <type> <object>$/, 'type-operands'],
  [/^fatal: only two arguments allowed in <type> <object> mode, not \d+$/, 'type-operands'],
  [/^fatal: Not a valid object name $/, 'empty-object'],
  [/^fatal: (Not a valid object name :|path '(|\/.*)' does not exist )/, 'index-name'],
  [/^fatal: invalid object type "/, 'type-name'],
  [/^fatal: <object>:<path> required, only <object> '.*' given$/, 'require-path'],
  [/^fatal: bad cat-file format: /, 'batch-format'],
  [/^fatal: invalid filter-spec /, 'filter-grammar'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean|invalid filter-spec|expected|unknown|options|'[^']*' for 'object:type=<type>' is not a valid object type) /, 'parse-options'],
  [/^error: (invalid filter-spec|expected something after combine:|must escape char in sub-filter-spec)/, 'parse-options'],
];
/** Refusals decided by the repository, recorded but not compared. */
const DELEGATED = [
  [/^fatal: Not a valid object name [^\s:]/, 'object-name'],
  [/^fatal: path '.*' does not exist in '.*'$/, 'object-name'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-e'],
  ['-p'],
  ['-t'],
  ['-s'],
  ['--allow-unknown-type'],
  ['--use-mailmap'],
  ['--mailmap'],
  ['--no-use-mailmap'],
  ['--batch'],
  ['--batch', '%(objectname)'],
  ['--batch', '%(bogus)'],
  ['--batch', ''],
  ['--batch-check'],
  ['--batch-check', '%(objectname'],
  ['--batch-check', '%(rest) %% %n'],
  ['--batch-command'],
  ['--batch-command', '%(objectsize:disk)'],
  ['-z'],
  ['-Z'],
  ['--batch-all-objects'],
  ['--buffer'],
  ['--no-buffer'],
  ['--follow-symlinks'],
  ['--no-follow-symlinks'],
  ['--unordered'],
  ['--textconv'],
  ['--filters'],
  ['--path', 'a'],
  ['--path', ''],
  ['--filter', 'blob:none'],
  ['--filter', 'object:type=blob'],
  ['--filter', 'tree:0'],
  ['--filter', 'bogus'],
  ['--no-filter'],
  ['--no-batch'],
  ['--no-textconv'],
  ['--no-path'],
];
const OPERANDS = [
  [],
  [operand('HEAD:a')],
  [operand('HEAD')],
  [operand('')],
  [operand('nope')],
  [operand('blob'), operand('HEAD:a')],
  [operand('commit'), operand('HEAD')],
  [operand('bogus'), operand('HEAD')],
  [operand('blob'), operand('')],
  [operand('commit'), operand('nope')],
  [operand('blob'), operand('HEAD:a'), operand('x')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
    ['commit', '-q', '-m', 'a'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['cat-file', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = (result.status === 0 || result.status === 129) && /^usage: git cat-file /.test(result.stdout);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // An unresolvable object name hides the later checks; the same argv with HEAD in its place
    // shows whether Git accepts the rest (with --textconv or --filters and no --path, a name
    // without ':' is refused whether or not it resolves).
    let resolved;
    if (delegated) {
      const words = argv.map((word) => (word === 'nope' || word === '-x' ? 'HEAD' : word));
      const again = git(words);
      const line = again.stderr.split('\n').find((text) => /^(fatal|error|usage):/.test(text)) ?? '';
      if (words.join('\0') === argv.join('\0') || DELEGATED.some(([pattern]) => pattern.test(line))) {
        throw new Error(`Cannot resolve ${JSON.stringify(argv)}: ${diagnostic}`);
      }
      resolved = !(again.status >= 128 && !(again.status === 129 && /^usage: git cat-file /.test(again.stdout)));
    }
    cases.push({
      command: 'cat-file',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(resolved !== undefined ? { resolved } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // unknown words are not paired and -- only ends the options before an operand.
  const unknown = ['--no-batch', '--no-textconv', '--git-completion-helper-all'];
  const paired = WORDS.filter((word) => !unknown.includes(word[0]));
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Options after operands, final states of negated words, and the other modes with operands.
  for (const tokens of [
    [operand('HEAD'), ['-t']],
    [['--batch'], ['--textconv'], operand('HEAD:a')],
    [['--batch-check'], ['--filters'], operand('HEAD'), operand('x')],
    [['--buffer'], ['--no-buffer']],
    [['--path', 'a'], ['--no-path'], ['-p'], operand('HEAD')],
    [['--filter', 'blob:none'], ['--no-filter'], ['-p'], operand('HEAD')],
    [['--path', 'a'], ['--textconv'], operand('HEAD')],
    [['--path', 'a'], ['--filters'], operand('HEAD:a')],
    [['--textconv'], operand('HEAD^{tree}')],
    [['-t'], operand('HEAD'), operand('HEAD')],
    [['--batch-all-objects'], ['--batch-check'], ['--unordered']],
    [['--batch-check'], ['--filter', 'blob:limit=1k']],
    [['--batch-check'], ['--filter', 'combine:blob:none+tree:0']],
    [['--batch', '%(objectname) %(objecttype) %(objectsize) %(deltabase) %(objectmode) %(rest)']],
    [['--batch', '%(objectname)%(']],
    [['--batch', '%%(bogus)']],
    [operand('tree'), operand('HEAD')],
    [['--batch-check'], ['--filter', 'blob:none'], ['--filter', 'blob:none']],
    [['--batch-check'], ['--filter', 'blob:none'], ['--no-filter'], ['--filter', 'blob:none']],
    [['--batch-check'], ['--filter', 'blob:none'], ['--filter', 'blob:none'], ['-h']],
    [['--filters'], operand('HEAD@{0}:a')],
    [['--filters'], operand(':a')],
    [['--filters'], operand('HEAD^{/a:*}')],
    [['--textconv'], ['--path', ''], operand('HEAD')],
    [['-p'], operand(':/a')],
    [['-e'], operand(':a')],
    [['-t'], operand(':0:a')],
    [operand('blob'), operand(':/a')],
    [operand('blob'), operand(':a')],
    [['--textconv'], operand(':')],
    [['--filters'], operand(':0:')],
    [['--filters'], operand(':3:/a')],
    [['--batch'], ['--textconv'], operand(':/a')],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository whose commit on main holds the file a; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types, and the
  // batch format language, the path that --textconv and --filters require and index names are
  // checked by the runtime builder only.
  const runtimeOnly = new Set(['parse-options', 'batch-format', 'require-path', 'index-name']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/cat-file-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'cat-file'>[]> = [CheckedCommandArguments<'cat-file', A, ${profile}>] extends [never] ? false : true;\nexport type NativeCatFileClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/cat-file-closure-corpus.json', root), fixture],
    [new URL('test/types/cat-file-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent cat-file closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
