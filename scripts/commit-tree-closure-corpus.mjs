// Independent native oracle for the commit-tree completion closure
// (docs/design/audit-completion.md). Every word of a fixed vocabulary runs alone and with each
// operand shape, and every ordered pair of distinct words runs with no operand and with the tree
// of HEAD. Cases run in one repository with one commit on main and the message file m, with empty
// file-backed stdin. Object names, files and signing that Git decides at runtime are recorded as
// delegated, with the outcome of the same argv once valid values replace them. The corpus
// witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/commit-tree-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-commit-tree-closure-')));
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
  // Signing runs `false`, so it fails the same way whether or not gpg is installed.
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'gpg.program',
  GIT_CONFIG_VALUE_0: 'false',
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
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );
/** Refusals decided by argv, labeled by obligation. */
const RULES = [
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^fatal: must give exactly one tree$/, 'tree-count'],
];
/** Refusals decided at runtime, recorded with the outcome once valid values replace them. */
const DELEGATED = [
  [/^fatal: not a valid object name /, 'object-names'],
  [/^fatal: [0-9a-f]+ is not a valid '(tree|commit)' object$/, 'object-names'],
  [/^fatal: could not open '/, 'message-files'],
  [/^error: gpg failed to sign the data/, 'signing'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['-p', 'HEAD'],
  ['-p', 'nope'],
  ['-p', ''],
  ['-m', 'x'],
  ['-m', ''],
  ['-F', 'm'],
  ['-F', '-'],
  ['-F', 'nope'],
  ['-F', ''],
  ['-S'],
  ['--gpg-sign'],
  ['--gpg-sign', 'key'],
  ['--no-gpg-sign'],
];
/** Words that only exit as the sole parser word; paired, they are unknown options. */
const SOLE = [['--git-completion-helper'], ['--git-completion-helper-all']];
const TREE = 'HEAD^{tree}';
const OPERANDS = [[], [operand(TREE)], [operand(TREE), operand(TREE)], [operand('nope')], [operand('')], [operand('HEAD')], [['--'], operand('-x')]];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'a\n');
  await writeFile(join(directory, 'm'), 'message\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', 'a'],
    ['commit', '-q', '-m', 'a'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  /** Valid values for the runtime inputs of one row, so the rest of argv can be judged. */
  const VALID = new Map([
    ['nope', TREE],
    ['', TREE],
    ['HEAD', TREE],
    ['-x', TREE],
  ]);
  const replace = (tokens) =>
    tokens.map((token) => {
      if (!Array.isArray(token)) return VALID.has(token.operand) ? operand(VALID.get(token.operand)) : token;
      if (token[0] === '-p' && token[1] !== 'HEAD') return ['-p', 'HEAD'];
      if (token[0] === '-F' && !['m', '-'].includes(token[1])) return ['-F', 'm'];
      if (['-S', '--gpg-sign'].includes(token[0])) return ['--no-gpg-sign'];
      return token;
    });
  /** The outcome of the same argv once every runtime input is valid. */
  const resolve = (tokens) => git(['commit-tree', ...serialize(replace(tokens))]).status === 0;
  const record = (tokens) => {
    const argv = ['commit-tree', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const refused = result.status !== 0;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'commit-tree',
      tokens,
      argv,
      valid: !refused,
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated, resolved: resolve(tokens) } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of [...WORDS, ...SOLE]) record([first, ...tail]);
  }
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of WORDS) {
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  for (const tokens of [
    // A missing value (the option is the last word) is refused.
    [['-p']],
    [['-m']],
    [['-F']],
    [operand(TREE), ['-p']],
    // The -p and -F callbacks run at their position, so they refuse before a later -h exits.
    [['-p', 'nope'], ['-h'], operand(TREE)],
    [['-F', 'nope'], ['-h'], operand(TREE)],
    [['-h'], ['-p', 'nope'], operand(TREE)],
    // A repeated parent is reported and ignored; messages accumulate.
    [['-p', 'HEAD'], ['-p', 'HEAD'], operand(TREE)],
    [['-m', 'x'], ['-F', 'm'], ['-m', ''], operand(TREE)],
    [['--gpg-sign', 'key'], ['--no-gpg-sign'], operand(TREE)],
    [operand(TREE), ['--'], operand(TREE)],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // One case per line keeps the fixture short to read and to review.
  const fixture = `{\n  "profile": ${JSON.stringify(`Git ${baseline}; one repository with one commit on main holding the file a, and the message file m; no global or system configuration; gpg.program=false; empty file-backed stdin`)},\n  "cases": [\n${cases.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
  // Literal checks keep two rows per diagnostic family and length; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && candidate.site !== 'parse-options')) {
    const family = `${row.diagnostic}:${row.tokens.length}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/commit-tree-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'commit-tree'>[]> = [CheckedCommandArguments<'commit-tree', A>] extends [never] ? false : true;\nexport type NativeCommitTreeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/commit-tree-closure-corpus.json', root), fixture],
    [new URL('test/types/commit-tree-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent commit-tree closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
