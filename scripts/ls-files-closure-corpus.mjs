// Independent native oracle for the ls-files completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_ls_files is exercised by
// each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with one path. Cases run in one repository whose commit
// holds a and d/b, with the untracked file u. Outcomes decided by object lookup, pathspec magic
// or the entries listed (the --format language) are recorded as delegated. The corpus witnesses
// the closure's mappings; it is not a completeness argument.
//
//   node scripts/ls-files-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-ls-files-closure-')));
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
  [/^fatal: --format cannot be used with /, 'format-modes'],
  [/^fatal: ls-files --recurse-submodules unsupported mode$/, 'recurse-modes'],
  [/^fatal: ls-files --recurse-submodules does not support --error-unmatch$/, 'recurse-modes'],
  [/^fatal: ls-files -i must be used with either -o or -c$/, 'ignored-mode'],
  [/^fatal: ls-files --ignored needs some exclude pattern$/, 'ignored-patterns'],
  [/^fatal: options 'ls-files --with-tree' and '-s\/-u' cannot be used together$/, 'with-tree-stage'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-path'],
  [/^fatal: cannot use  as an exclude file$/, 'exclude-file-empty'],
  [/^fatal: tree-ish  not found\.$/, 'empty-tree'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Refusals decided by the repository, the files or the environment, recorded but not compared. */
const DELEGATED = [
  [/^fatal: tree-ish \S.* not found\.$/, 'tree-ish'],
  [/^fatal: cannot use \S.* as an exclude file$/, 'exclude-file'],
  [/^fatal: bad ls-files format: /, 'format-language'],
  [/^fatal: .*: pathspec magic not supported by this command: /, 'pathspec-magic'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-z'],
  ['-t'],
  ['-v'],
  ['-f'],
  ['-c'],
  ['--cached'],
  ['--no-cached'],
  ['-d'],
  ['-m'],
  ['-o'],
  ['--no-others'],
  ['-i'],
  ['--no-ignored'],
  ['-s'],
  ['-k'],
  ['--directory'],
  ['--no-empty-directory'],
  ['--eol'],
  ['-u'],
  ['--resolve-undo'],
  ['-x', '*.o'],
  ['--exclude', ''],
  ['-X', '../ignore-list'],
  ['--exclude-from', 'missing-file'],
  ['-X', ''],
  ['--exclude-from', ''],
  ['--exclude-per-directory', '.gitignore'],
  ['--no-exclude-per-directory'],
  ['--exclude-standard'],
  ['--full-name'],
  ['--recurse-submodules'],
  ['--no-recurse-submodules'],
  ['--error-unmatch'],
  ['--with-tree', 'HEAD'],
  ['--with-tree', ''],
  ['--with-tree', 'nope'],
  ['--abbrev'],
  ['--abbrev', '5'],
  ['--debug'],
  ['--deduplicate'],
  ['--sparse'],
  ['--format', '%(path)'],
  ['--format', ''],
  ['--format', '%(bogus)'],
  ['--no-format'],
  ['--no-full-name'],
  ['--no-exclude-standard'],
];
const OPERANDS = [
  [],
  [operand('a')],
  [operand('')],
  [operand('a'), operand('d')],
  [operand('a'), operand('')],
  [operand('nope')],
  [operand(':(glob)a')],
  [operand(':/a')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(directory, 'd'), { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  await writeFile(join(directory, 'd', 'b'), 'y\n');
  await writeFile(join(base, 'ignore-list'), '*.o\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
    ['commit', '-q', '-m', 'a'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  await writeFile(join(directory, 'u'), 'z\n');
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['ls-files', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = (result.status === 0 || result.status === 129) && /^usage: git ls-files /.test(result.stdout);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // An unresolvable tree-ish or a format placeholder that Git expands only for listed entries
    // hides the later checks; the same argv with HEAD or %(path) in their place shows whether Git
    // accepts the rest.
    let resolved;
    if (delegated) {
      const words = argv.map((word) => word.replace(/^(--with-tree=)nope$/, '$1HEAD').replace(/^(--exclude-from=)missing-file$/, '$1../ignore-list').replace('%(bogus)', '%(path)'));
      const again = git(words);
      const line = again.stderr.split('\n').find((text) => /^(fatal|error|usage):/.test(text)) ?? '';
      if (words.join('\0') === argv.join('\0') || DELEGATED.some(([pattern]) => pattern.test(line))) {
        throw new Error(`Cannot resolve ${JSON.stringify(argv)}: ${diagnostic}`);
      }
      resolved = !(again.status >= 128 && !(again.status === 129 && /^usage: git ls-files /.test(again.stdout)));
    }
    cases.push({
      command: 'ls-files',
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
  const unknown = ['--no-format', '--no-full-name', '--no-exclude-standard', '--git-completion-helper-all'];
  const paired = WORDS.filter((word) => !unknown.includes(word[0]));
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Options after operands, final states of negated words, -u implying -s, and repeated values.
  for (const tokens of [
    [operand('a'), ['--format', '%(path)'], ['-s']],
    [['-s'], ['--no-stage'], ['--format', '%(path)']],
    [['-u'], ['--format', '%(path)']],
    [['-u'], ['--with-tree', 'HEAD']],
    [['-i'], ['-o'], ['--exclude-per-directory', '.gitignore'], ['--no-exclude-per-directory']],
    [['-i'], ['-c'], ['--exclude-per-directory', '.gitignore']],
    [['-i'], ['-c'], ['-x', '']],
    [['-i'], ['--no-ignored'], ['-x', '*.o']],
    [['-i'], ['-o'], ['-c'], ['--no-cached'], ['--exclude-standard']],
    [['--recurse-submodules'], ['--no-recurse-submodules'], ['-o']],
    [['--recurse-submodules'], ['--with-tree', 'HEAD'], ['--no-recurse-submodules']],
    [['--with-tree', 'HEAD'], ['--with-tree', 'nope']],
    [['--format', '%(bogus)'], ['--format', '%(path)']],
    [['--format', '%(path)'], ['--format', '%(bogus)'], operand('nope')],
    [['--error-unmatch'], operand('nope')],
    [['-o'], ['--directory'], ['--format', '%(path)']],
  ]) {
    record(tokens);
  }
  // Rows that the literal checks always keep: a later value or a negation replaces an empty
  // --with-tree, an empty path after another path, and an empty exclude file read before -h.
  const PINNED = [
    [['--with-tree', ''], ['--with-tree', 'HEAD']],
    [['--with-tree', 'HEAD'], ['--with-tree', '']],
    [['--with-tree', ''], ['--no-with-tree']],
    [operand('a'), operand('')],
    [['-X', ''], ['-h']],
    [['-h'], ['-X', '']],
    [['--exclude-from', ''], ['-h']],
  ];
  for (const tokens of PINNED.slice(0, 3)) record(tokens);
  for (const tokens of PINNED.slice(4)) record(tokens);
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository whose commit on main holds a and d/b, with the untracked file u; an exclude file ../ignore-list; no global or system configuration; no GIT_*_PATHSPECS variables; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types.
  const runtimeOnly = new Set(['parse-options']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const pinned = new Set(PINNED.map((tokens) => JSON.stringify(tokens)));
  for (const row of cases) {
    if (pinned.delete(JSON.stringify(row.tokens)) && !typeRows.includes(row)) typeRows.push(row);
  }
  if (pinned.size > 0) throw new Error(`Pinned rows were not recorded: ${[...pinned].join(', ')}`);
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/ls-files-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'ls-files'>[]> = [CheckedCommandArguments<'ls-files', A, ${profile}>] extends [never] ? false : true;\nexport type NativeLsFilesClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/ls-files-closure-corpus.json', root), fixture],
    [new URL('test/types/ls-files-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent ls-files closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
