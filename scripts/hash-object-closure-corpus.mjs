// Independent native oracle for the hash-object completion closure
// (docs/design/audit-completion.md). Every word of a fixed vocabulary runs alone and with each
// operand shape, and every ordered pair of distinct parser words runs with no operand and with
// the file a. Cases run in one repository holding the file a, with empty file-backed stdin, so
// --stdin hashes an empty blob and --stdin-paths reads no path. Refusals decided by the files and
// their content are recorded as delegated. The corpus witnesses the closure's mappings; it is not
// a completeness argument.
//
//   node scripts/hash-object-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-hash-object-closure-')));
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
  [/^error: (Can't use --stdin-paths with --stdin|Can't specify files with --stdin-paths|Can't use --stdin-paths with --path)$/, 'stdin-paths'],
  [/^error: Multiple --stdin arguments are not supported$/, 'stdin-count'],
  [/^error: Can't use --path with --no-filters$/, 'path-filters'],
  [/^fatal: invalid object type "/, 'object-type'],
];
/** Refusals decided by the files and their content, recorded but not compared. */
const DELEGATED = [
  [/^fatal: could not open '/, 'files'],
  [/^error: (too-short tree object|object fails fsck: )/, 'object-format'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['-t', 'blob'],
  ['-t', 'commit'],
  ['-t', 'bogus'],
  ['-t', ''],
  ['-w'],
  ['--stdin'],
  ['--no-stdin'],
  ['--stdin-paths'],
  ['--no-stdin-paths'],
  ['--no-filters'],
  ['--filters'],
  ['--literally'],
  ['--no-literally'],
  ['--path', 'x'],
  ['--path', ''],
  ['--no-path'],
];
/** Words that only exit as the sole parser word; paired, they are unknown options. */
const SOLE = [['--git-completion-helper'], ['--git-completion-helper-all']];
const OPERANDS = [[], [operand('a')], [operand('nope')], [operand('a'), operand('a')], [['--'], operand('-a')]];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'a\n');
  await writeFile(join(directory, '-a'), 'a\n');
  for (const args of [['init', '-q', '--template=', '-b', 'main']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  /** The outcome of the same argv with every missing file replaced by the existing file a. */
  const resolve = (tokens, delegated) => {
    if (delegated !== 'files') return true;
    const replaced = tokens.map((token) => (!Array.isArray(token) && token.operand === 'nope' ? operand('a') : token));
    const result = git(['hash-object', ...serialize(replaced)]);
    // A content refusal of the file a comes after every argv check.
    return result.status === 0 || DELEGATED.some(([pattern, id]) => id === 'object-format' && pattern.test(result.stderr.split('\n')[0]));
  };
  const record = (tokens) => {
    const argv = ['hash-object', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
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
      command: 'hash-object',
      tokens,
      argv,
      valid: !refused,
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      // A missing file is opened before the object type is read, so the argv is resolved as Git
      // decides it with an existing file in its place.
      ...(delegated ? { delegated, resolved: resolve(tokens, delegated) } : {}),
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
    [['-t']],
    [['--path']],
    [operand('a'), ['--path']],
    // Final states: the --stdin count and --stdin-paths are reset by their negations.
    [['--stdin'], ['--no-stdin'], ['--stdin']],
    [['--stdin'], ['--stdin'], ['--no-stdin']],
    [['--stdin-paths'], ['--no-stdin-paths'], ['--stdin'], operand('a')],
    [['--path', 'x'], ['--no-path'], ['--no-filters']],
    // --stdin-paths reports one conflict; without it, --path with --no-filters is reported last.
    [['--stdin-paths'], ['--stdin'], ['--path', 'x'], operand('a')],
    [['--path', 'x'], ['--no-filters'], ['--stdin'], ['--stdin']],
    // An invalid type is refused only when something is hashed.
    [['-t', 'bogus'], ['--stdin-paths']],
    [['-t', 'bogus'], ['--literally'], operand('a')],
    [['-t', 'tree'], ['--literally'], operand('a')],
    [['-t', 'tree'], operand('a')],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // One case per line keeps the fixture short to read and to review.
  const fixture = `{\n  "profile": ${JSON.stringify(`Git ${baseline}; one repository holding the files a and -a; no global or system configuration; empty file-backed stdin`)},\n  "cases": [\n${cases.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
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
  const types = `// Generated by node scripts/hash-object-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'hash-object'>[]> = [CheckedCommandArguments<'hash-object', A>] extends [never] ? false : true;\nexport type NativeHashObjectClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/hash-object-closure-corpus.json', root), fixture],
    [new URL('test/types/hash-object-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent hash-object closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
