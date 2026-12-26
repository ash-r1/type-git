// Independent native oracle for the write-tree completion closure
// (docs/design/audit-completion.md). Every word of a fixed vocabulary runs alone and with each
// operand shape, and every ordered pair of distinct words runs with no operand. Cases run in one
// repository whose index holds dir/a and b, with empty file-backed stdin. A --prefix that names no
// tree of the index is refused by the index state and is recorded as delegated. The corpus
// witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/write-tree-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-write-tree-closure-')));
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
/** Long option values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) => (!Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`]));
/** Refusals decided by argv, labeled by obligation. */
const RULES = [[/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options']];
/** Refusals decided by the index, recorded but not compared. */
const DELEGATED = [[/^fatal: git-write-tree: prefix .* not found$/, 'prefix-tree']];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--missing-ok'],
  ['--no-missing-ok'],
  ['--prefix', 'dir'],
  ['--prefix', 'dir/'],
  ['--prefix', ''],
  ['--prefix', 'nope'],
  ['--no-prefix'],
  ['--ignore-cache-tree'],
  ['--no-ignore-cache-tree'],
];
// write-tree never reads its operands: parse_options keeps them and cmd_write_tree ignores them.
const OPERANDS = [[], [operand('x')], [operand('')], [operand('-x')], [['--'], operand('-x')]];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(directory, 'dir'), { recursive: true });
  await writeFile(join(directory, 'dir', 'a'), 'a\n');
  await writeFile(join(directory, 'b'), 'b\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['write-tree', ...serialize(tokens)];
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
      command: 'write-tree',
      tokens,
      argv,
      valid: !refused,
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      // The prefix is looked up only after every option was parsed, so the argv itself was accepted.
      ...(delegated ? { delegated, resolved: true } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) record([first, ...tail]);
  }
  for (const first of WORDS) {
    for (const second of WORDS) if (first !== second) record([first, second]);
  }
  // A missing --prefix value (the option is the last word) is refused; an empty one is the root.
  for (const tokens of [[['--prefix']], [['--missing-ok'], ['--prefix']], [operand('x'), ['--prefix']]]) record(tokens);
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // One case per line keeps the fixture short to read and to review.
  const fixture = `{\n  "profile": ${JSON.stringify(`Git ${baseline}; one repository whose index holds dir/a and b; no global or system configuration; empty file-backed stdin`)},\n  "cases": [\n${cases.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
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
  const types = `// Generated by node scripts/write-tree-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'write-tree'>[]> = [CheckedCommandArguments<'write-tree', A>] extends [never] ? false : true;\nexport type NativeWriteTreeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/write-tree-closure-corpus.json', root), fixture],
    [new URL('test/types/write-tree-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent write-tree closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
