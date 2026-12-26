// Independent native oracle for the ls-tree completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_ls_tree is exercised by
// each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with HEAD. Cases run in one repository whose commit holds a
// and d/b. Outcomes decided by object lookup, pathspec magic or the entries listed (the --format
// language) are recorded as delegated. The corpus witnesses the closure's mappings; it is not a
// completeness argument.
//
//   node scripts/ls-tree-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-ls-tree-closure-')));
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
/** Option values attach: long values with '=', short optional values directly. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}${token[0].startsWith('--') ? '=' : ''}${token[1]}`],
  );
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^fatal: --format can't be combined with other format-altering options$/, 'format-modes'],
  [/^usage: git ls-tree /, 'arity'],
  [/^error: options '-[-a-z]*' and '-[-a-z]*' cannot be used together$/, 'parse-options'],
  [/^fatal: Not a valid object name $/, 'empty-operand'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-operand'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Refusals decided by the repository or the environment, recorded but not compared. */
const DELEGATED = [
  [/^fatal: Not a valid object name ./, 'tree-ish'],
  [/^fatal: not a tree object$/, 'tree-ish'],
  [/^fatal: .*: pathspec magic not supported by this command: /, 'pathspec-magic'],
  [/^fatal: bad ls-tree format: /, 'format-language'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-d'],
  ['-r'],
  ['-t'],
  ['-z'],
  ['-l'],
  ['--long'],
  ['--name-only'],
  ['--name-status'],
  ['--object-only'],
  ['--full-name'],
  ['--no-full-name'],
  ['--full-tree'],
  ['--no-full-tree'],
  ['--format', '%(path)'],
  ['--format', ''],
  ['--format', '%(bogus)'],
  ['--abbrev'],
  ['--abbrev', '5'],
  ['--no-abbrev'],
  ['--no-format'],
  ['--no-long'],
  ['-z=1'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('')],
  [operand('HEAD'), operand('')],
  [operand('HEAD'), operand('a')],
  [operand('HEAD'), operand('a'), operand('d')],
  [operand('HEAD'), operand('nope')],
  [operand('HEAD'), operand(':(glob)a')],
  [operand('HEAD'), operand(':(literal)a')],
  [operand('HEAD'), operand(':/a')],
  [operand('nope')],
  [operand('HEAD:a')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(directory, 'd'), { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  await writeFile(join(directory, 'd', 'b'), 'y\n');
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
    const argv = ['ls-tree', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = (result.status === 0 || result.status === 129) && /^usage: git ls-tree /.test(result.stdout);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const site = refused ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'ls-tree',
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
  const unknown = ['--no-format', '--no-long', '-z=1', '--git-completion-helper-all'];
  const paired = WORDS.filter((word) => !unknown.includes(word[0]));
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Options after operands, a repeated mode, and a format that is reached only for an entry.
  for (const tokens of [
    [operand('HEAD'), ['--long'], ['--format', '%(path)']],
    [['-l'], ['--long'], operand('HEAD')],
    [['--format', '%(bogus)'], operand('HEAD'), operand('nope')],
    [['--format', '%(path)'], ['--format', '%(bogus)'], operand('HEAD')],
    [['--format', '%(bogus)'], ['--format', '%(path)'], operand('HEAD')],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository whose commit on main holds the files a and d/b; no global or system configuration; no GIT_*_PATHSPECS variables; empty file-backed stdin`,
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
  const types = `// Generated by node scripts/ls-tree-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'ls-tree'>[]> = [CheckedCommandArguments<'ls-tree', A, ${profile}>] extends [never] ? false : true;\nexport type NativeLsTreeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/ls-tree-closure-corpus.json', root), fixture],
    [new URL('test/types/ls-tree-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent ls-tree closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
