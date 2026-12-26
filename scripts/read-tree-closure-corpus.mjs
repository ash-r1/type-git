// Independent native oracle for the read-tree completion closure
// (docs/design/audit-completion.md). Every word of a fixed vocabulary runs alone and with each
// operand shape, and every ordered pair of distinct mode words runs with no tree and with one
// tree. Cases run in one repository with one commit (a, sub/b) on main; the index, the work tree
// and the alternate index file are reset after every case. Object names that Git resolves at
// runtime are recorded as delegated, with the outcome of the same argv once valid trees replace
// them. The corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/read-tree-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-read-tree-closure-')));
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
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Long option values attach with '='; short option values follow as their own word. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );
/** Refusals decided by argv, labeled by obligation. */
const RULES = [
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^error: .* takes no value$/, 'parse-options'],
  [/^usage: git read-tree /, 'parse-options'],
  [/^fatal: bad recurse-submodules argument: /, 'recurse-submodules'],
  [/^fatal: --exclude-per-directory /, 'exclude-per-directory'],
  [/^fatal: Which one\? /, 'modes'],
  [/^fatal: Invalid prefix, /, 'prefix'],
  [/^fatal: I cannot read more than 8 trees$/, 'trees'],
  [/^fatal: passing trees as arguments contradicts --empty$/, 'trees'],
  [/^fatal: -u and -i at the same time makes no sense$/, 'update'],
  [/^fatal: -[ui] is meaningless without -m, --reset, or --prefix$/, 'update'],
  [/^fatal: you must specify at least one tree to merge$/, 'trees'],
];
/** Refusals decided at runtime, recorded with the outcome once valid values replace them. */
const DELEGATED = [
  [/^fatal: Not a valid object name /, 'object-names'],
  [/^fatal: failed to unpack tree object /, 'object-names'],
  [/^error: (Entry '.*' overlaps with '.*'\. {2}Cannot bind\.|Entry '.*' not uptodate\. Cannot merge\.|.*would be overwritten by|Path '.*' already exists)/, 'unpack'],
];
const PAIR_WORDS = [
  ['-h'],
  ['-m'],
  ['--reset'],
  ['--prefix', 'p/'],
  ['--prefix', '/p'],
  ['-u'],
  ['-i'],
  ['--empty'],
  ['--trivial'],
  ['--aggressive'],
  ['--exclude-per-directory', '.gitignore'],
  ['-n'],
  ['--debug-unpack'],
  ['--no-sparse-checkout'],
];
const WORDS = [
  ...PAIR_WORDS,
  ['--help-all'],
  ['--prefix', ''],
  ['--prefix', 'p'],
  ['--no-prefix'],
  ['--no-reset'],
  ['--no-trivial'],
  ['--no-aggressive'],
  ['--no-empty'],
  ['--index-output', 'out'],
  ['--no-index-output'],
  ['--exclude-per-directory', 'x'],
  ['--no-exclude-per-directory'],
  ['--dry-run'],
  ['--no-dry-run'],
  ['-v'],
  ['--verbose'],
  ['-q'],
  ['--quiet'],
  ['--sparse-checkout'],
  ['--no-debug-unpack'],
  ['--recurse-submodules'],
  ['--recurse-submodules', 'yes'],
  ['--recurse-submodules', 'false'],
  ['--recurse-submodules', 'x'],
  ['--no-recurse-submodules'],
  ['--super-prefix', 'q/'],
  ['--no-super-prefix'],
];
/** Words that only exit as the sole parser word; paired, they are unknown options. */
const SOLE = [['--git-completion-helper'], ['--git-completion-helper-all']];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('HEAD'), operand('HEAD')],
  [operand('HEAD'), operand('HEAD'), operand('HEAD')],
  [operand('HEAD'), operand('HEAD'), operand('HEAD'), operand('HEAD')],
  Array.from({ length: 8 }, () => operand('HEAD')),
  Array.from({ length: 9 }, () => operand('HEAD')),
  [operand('nope')],
  [operand('')],
  [operand('HEAD:a')],
  [operand('HEAD:sub')],
  [operand('HEAD'), operand('nope')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(directory, 'sub'), { recursive: true });
  await writeFile(join(directory, 'a'), 'a\n');
  await writeFile(join(directory, 'sub', 'b'), 'b\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', 'a', 'sub/b'],
    ['commit', '-q', '-m', 'a'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  let index = await readFile(join(directory, '.git', 'index'));
  /** Put the index, the work tree and the alternate index file back to the seeded state. */
  const reset = async () => {
    await writeFile(join(directory, '.git', 'index'), index);
    for (const name of ['p', 'out', '.git/index.lock']) await rm(join(directory, name), { recursive: true, force: true });
    const intact = await Promise.all([
      readFile(join(directory, 'a'), 'utf8').then((text) => text === 'a\n', () => false),
      readFile(join(directory, 'sub', 'b'), 'utf8').then((text) => text === 'b\n', () => false),
      readdir(join(directory, 'sub')).then((names) => names.length === 1, () => false),
    ]);
    if (intact.every(Boolean)) return;
    // A rewritten file has a new mtime, so the index is refreshed and kept as the new seed.
    for (const name of ['a', 'sub']) await rm(join(directory, name), { recursive: true, force: true });
    await mkdir(join(directory, 'sub'));
    await writeFile(join(directory, 'a'), 'a\n');
    await writeFile(join(directory, 'sub', 'b'), 'b\n');
    if (git(['update-index', '-q', '--refresh']).status !== 0) throw new Error('Cannot refresh the index');
    index = await readFile(join(directory, '.git', 'index'));
  };
  const cases = [];
  const unexpected = [];
  /** The outcome of the same argv once every operand names a tree that binds without conflict. */
  const resolve = async (tokens, delegated) => {
    if (delegated === 'unpack') return true;
    const replaced = tokens.map((token) =>
      Array.isArray(token) ? token : operand('HEAD'),
    );
    const result = git(['read-tree', ...serialize(replaced)]);
    await reset();
    return result.status === 0 || DELEGATED.some(([pattern, id]) => id === 'unpack' && pattern.test(result.stderr.split('\n').find((line) => /^(fatal|error):/.test(line)) ?? ''));
  };
  const record = async (tokens) => {
    const argv = ['read-tree', ...serialize(tokens)];
    const result = git(argv);
    await reset();
    // A crash is recorded as a refusal: a native crash is never acceptance.
    if (result.signal === 'SIGSEGV') {
      cases.push({ command: 'read-tree', tokens, argv, valid: false, status: result.signal, diagnostic: '', site: 'crash' });
      return;
    }
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const refused = result.status !== 0;
    const diagnostic = refused
      ? (result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '') || (result.stdout.split('\n').find((line) => /^usage:/.test(line)) ?? '')
      : (result.stderr.split('\n').find((line) => /^warning:/.test(line)) ?? '');
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'read-tree',
      tokens,
      argv,
      valid: !refused,
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated, resolved: await resolve(tokens, delegated) } : {}),
    });
  };
  for (const tail of OPERANDS) {
    await record(tail);
    for (const first of [...WORDS, ...SOLE]) await record([first, ...tail]);
  }
  for (const tail of [OPERANDS[0], OPERANDS[1]]) {
    for (const first of PAIR_WORDS) {
      for (const second of PAIR_WORDS) if (first !== second) await record([first, second, ...tail]);
    }
  }
  for (const tokens of [
    // --exclude-per-directory checks -u when it is parsed, so the order matters.
    [['-m'], ['-u'], ['--exclude-per-directory', '.gitignore'], operand('HEAD')],
    [['-m'], ['--exclude-per-directory', '.gitignore'], ['-u'], operand('HEAD')],
    [['-u'], ['--exclude-per-directory', 'x'], ['-m'], operand('HEAD')],
    [['-u'], ['--no-exclude-per-directory']],
    // A missing value of an option that needs one.
    [['--prefix']],
    [['--index-output']],
    [['--exclude-per-directory']],
    // Final states of negated words.
    [['-m'], ['--reset'], ['--no-reset'], operand('HEAD')],
    [['--empty'], ['--no-empty'], operand('HEAD')],
    [['--prefix', '/p'], ['-h']],
    [['-m'], ['--prefix', 'p/'], operand('HEAD')],
    // An empty prefix is still a supplied prefix.
    [['-m'], ['--prefix', ''], operand('HEAD')],
    [['--prefix', ''], ['--reset'], operand('HEAD')],
    // --debug-unpack crashes Git with a nonempty prefix only.
    [['--prefix', ''], ['--debug-unpack'], operand('HEAD')],
    [['--prefix', ''], ['--debug-unpack'], operand('HEAD'), operand('HEAD')],
    [['--prefix', 'p'], ['--debug-unpack'], operand('HEAD')],
    [['--prefix', './'], ['--debug-unpack'], operand('HEAD')],
    [['--debug-unpack'], ['--prefix', 'p/'], ['-h']],
    [['--prefix', 'p/'], ['--prefix', '/q'], operand('HEAD')],
    [['--reset'], ['-u'], ['-i'], operand('HEAD')],
    [['-m'], ['-u'], operand('HEAD'), operand('HEAD'), operand('HEAD')],
    [['--empty'], ['-m']],
    [['--empty'], ['-u']],
    [['--empty'], operand('nope')],
  ]) {
    await record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // One case per line keeps the fixture short to read and to review.
  const fixture = `{\n  "profile": ${JSON.stringify(`Git ${baseline}; one repository with one commit (a, sub/b) on main; the index and the work tree are reset after every case; no global or system configuration; empty file-backed stdin`)},\n  "cases": [\n${cases.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
  // Literal checks keep two rows per diagnostic family and length; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  // Nine operand tuples exceed the compiler's instantiation depth; the runtime test replays them.
  for (const row of cases.filter((candidate) => !candidate.delegated && candidate.site !== 'parse-options' && candidate.tokens.length <= 6)) {
    const family = `${row.diagnostic}:${row.tokens.length}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/read-tree-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'read-tree'>[]> = [CheckedCommandArguments<'read-tree', A, { readTreeExclude: 'modern' }>] extends [never] ? false : true;\nexport type NativeReadTreeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/read-tree-closure-corpus.json', root), fixture],
    [new URL('test/types/read-tree-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent read-tree closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
