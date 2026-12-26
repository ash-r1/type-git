// Independent native oracle for the apply completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of git apply is exercised by every single option word and every
// ordered pair of distinct option words of a fixed vocabulary, with each operand shape. Every run
// starts from a fresh copy of a repository whose work tree and index match HEAD, with a patch that
// applies cleanly. Outcomes that Git decides from the patch, the index or the work tree are
// recorded as delegated. The corpus witnesses the closure's mapping; it is not a completeness
// argument.
//
//   node scripts/apply-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-apply-closure-'));
const template = join(base, 'template');
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: join(base, 'global-config'),
  LC_ALL: 'C',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin; an abort is recorded, not thrown. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error) throw result.error;
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) => [
  'apply',
  ...tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : [token[0], token[1]],
  ),
];
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^fatal: option -p expects a non-negative integer, got '/, 'strip-count'],
  [/^error: unrecognized whitespace option '/, 'whitespace'],
  [/^error: unable to normalize directory: '/, 'directory'],
  [/^fatal: --ours, --theirs, and --union require --3way$/, 'merge-variant'],
  [/^error: options '--reject' and '--3way' cannot be used together$/, 'reject-threeway'],
  [/^error: can't open patch '': /, 'empty-operand'],
  [/^BUG: /, 'negated-callback'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^usage: git apply /, 'usage'],
];
/** Outcomes decided from the patch, the index or the work tree. */
const DELEGATED = [
  /^error: git diff header lacks filename information /,
  /^error: patch failed: /,
  /^error: .*: patch does not apply$/,
  /^error: .*: does not exist in index$/,
  /^error: .*: does not match index$/,
  /^error: .*: No such file or directory$/,
  /^error: invalid path '/,
  /^error: .*: already exists in (index|working directory)$/,
  /^error: No valid patches in input/,
  /^error: can't open patch '.+': /,
  /^error: (could not build fake ancestor|sha1 information is lacking)/,
  /^fatal: (could not write temporary index|unable to write)/,
];
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper']];
const WORDS = [
  ...HELP,
  ['-p', '1'],
  ['-p', '-1'],
  ['-p', 'x'],
  ['--whitespace', 'fix'],
  ['--whitespace', 'bogus'],
  ['--whitespace', ''],
  ['--no-whitespace'],
  ['--directory', 'sub'],
  ['--directory', '..'],
  ['--directory', 'a/../..'],
  ['--directory', ''],
  ['--no-directory'],
  ['--reject'],
  ['--no-reject'],
  ['--3way'],
  ['--no-3way'],
  ['--ours'],
  ['--cached'],
  ['--index'],
  ['--check'],
  ['--stat'],
  ['-R'],
  ['-C', '1'],
  ['--include', 'x'],
  ['--exclude', 'x'],
  ['--build-fake-ancestor', 'ancestor'],
  ['--allow-empty'],
];
const OPERANDS = [[operand('change.diff')], [operand('')], [['--'], operand('change.diff')], [operand('missing.diff')]];

try {
  await mkdir(template);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main'], template).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(template, 'file'), 'one\ntwo\nthree\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'one']]) {
    if (git(args, template).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  await writeFile(join(template, 'file'), 'one\n2\nthree\n');
  const diff = git(['diff'], template);
  await writeFile(join(template, 'change.diff'), diff.stdout);
  if (git(['checkout', '--', 'file'], template).status !== 0) throw new Error('Cannot reset oracle');
  await writeFile(join(template, '.git', 'info', 'exclude'), '*.diff\nancestor\n');
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const command = 'apply';
    const argv = serialize(tokens);
    rmSync(directory, { recursive: true, force: true });
    cpSync(template, directory, { recursive: true });
    const result = git(argv);
    const aborted = result.signal !== null;
    if (!aborted && ![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 0 from Git 2.56 (129 in earlier releases);
    // the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = aborted || (result.status !== 0 && !help);
    const completion =
      result.status === 0 &&
      !help &&
      tokens.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'));
    const lines = result.stderr.split('\n');
    const diagnostic = failed ? (lines.find((line) => /^(fatal|error|usage|BUG):/.test(line)) ?? lines.find((line) => line !== '') ?? '') : '';
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = failed && site === undefined && lines.some((line) => DELEGATED.some((pattern) => pattern.test(line)));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${JSON.stringify(argv)}`);
    }
    cases.push({ command, tokens, argv, valid: !failed, delegated, status: result.status, ...(aborted ? { signal: result.signal } : {}), diagnostic, ...(help ? { help } : {}), ...(completion ? { completion } : {}), ...(site ? { site } : {}) });
  };
  for (const tail of [[], ...OPERANDS]) {
    record(tail);
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Boundary values of the position-checked callbacks, alone and around an internal help exit.
  for (const option of [
    ...['+1', ' 1', '\t1', '-0', '0', '2147483647', '2147483648', ''].map((value) => ['-p', value]),
    ...['/..', './..', 'a/./..', 'a//..//..', '...', '..a', 'a/..', '/'].map((value) => ['--directory', value]),
  ]) {
    for (const tokens of [[option], [option, ['-h']], [['-h'], option]]) record([...tokens, ...OPERANDS[0]]);
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy of a one-commit repository with a clean work tree and index and a patch that applies for every run; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated)) {
    const family = `${row.valid}:${row.site ?? ''}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 3) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/apply-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'apply'>[]> = [CheckedCommandArguments<'apply', A, ${profile}>] extends [never] ? false : true;\nexport type NativeApplyClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/apply-closure-corpus.json', root), fixture],
    [new URL('test/types/apply-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent apply closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
