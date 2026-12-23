// Independent native oracle for the checkout completion closure
// (docs/design/audit-completion.md). Each argv-decided refusal site of cmd_checkout,
// checkout_main, checkout_branch, checkout_paths and parse_branchname_arg is exercised by every
// single word and every ordered pair of distinct items of a fixed vocabulary (an item is never
// paired with itself), with each operand shape. Checkout picks branch or path mode from whether
// its first operand resolves, so a lone operand is tried both as a branch (side) and as a path
// (file); a refusal that only one of the two reaches is recorded as mode-dependent, and outcomes
// that Git decides from repository state are recorded as delegated. The corpus witnesses the
// closure's mappings; it is not a completeness argument.
//
//   node scripts/checkout-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-checkout-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_COUNT: '0',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
function git(args) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, {
      cwd: directory,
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
/**
 * Spell tokens without importing production serialization: long values attach with '=', short
 * option values follow as their own word.
 */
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
/** Refusals decided by argv (and the operand's mode) in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^fatal: '--(unified|inter-hunk-context)' cannot be negative$/, 'context-negative'],
  [/^fatal: the option '--(unified|inter-hunk-context|no-auto-advance)' requires '--patch'$/, 'patch-only'],
  [/^fatal: options '-b', '-B', and '--orphan' cannot be used together$/, 'creation-modes'],
  [/^fatal: options '-p' and '--overlay' cannot be used together$/, 'patch-overlay'],
  [/^fatal: --track needs a branch name$/, 'track-name'],
  [/^fatal: missing branch name; try -b$/, 'track-name'],
  [/^fatal: invalid path specification$/, 'pathspec-result'],
  [/^fatal: git checkout: --detach does not take a path argument '.*'$/, 'detach-paths'],
  [/^fatal: '--pathspec-from-file' and pathspec arguments cannot be used together$/, 'pathspec-file'],
  [/^fatal: options '--pathspec-from-file' and '--detach' cannot be used together$/, 'pathspec-file'],
  [/^fatal: options '--pathspec-from-file' and '--patch' cannot be used together$/, 'pathspec-file'],
  [/^fatal: the option '--pathspec-file-nul' requires '--pathspec-from-file'$/, 'pathspec-file'],
  [/^fatal: git checkout: --ours\/--theirs, --force and --merge are incompatible when$/, 'index-modes'],
  [/^fatal: paths cannot be used with switching branches$/, 'branch-mode'],
  [/^fatal: '--patch' cannot be used with switching branches$/, 'branch-mode'],
  [/^fatal: '--\[no\]-overlay' cannot be used with switching branches$/, 'branch-mode'],
  [/^fatal: '--ours\/--theirs' (cannot be used with switching branches|needs the paths to check out)$/, 'branch-mode'],
  [/^fatal: '-f' cannot be used with '-m'$/, 'force-merge'],
  [/^fatal: '--detach' cannot be used with '-b\/-B\/--orphan'$/, 'detach-and-orphan'],
  [/^fatal: '--orphan' cannot be used with '-t'$/, 'detach-and-orphan'],
  [/^fatal: '--detach' cannot be used with '-t'$/, 'detach-and-orphan'],
  [/^fatal: only one reference expected, \d+ given\.$/, 'reference-arity'],
  [/^fatal: '(--track|-l|--force|--detach)' cannot be used with updating paths$/, 'path-mode'],
  [/^fatal: options '--merge' and '--patch' cannot be used together$/, 'path-mode'],
  [/^fatal: options '--force' and '-m' cannot be used together$/, 'path-mode'],
  [/^fatal: Cannot update paths and switch to branch '.*' at the same time\.$/, 'path-mode'],
  [/^fatal: '--merge', '--ours', or '--theirs' cannot be used when checking out of a tree$/, 'path-mode'],
  [/^error: unknown conflict style '.*'$/, 'conflict-style'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-names'],
  [/^fatal: '.*' is not a valid branch name$/, 'branch-name-syntax'],
];
/** Outcomes decided from repository state; the typed API leaves them to Git. */
const DELEGATED = [
  /^fatal: invalid reference: /,
  /^fatal: reference is not a tree: /,
  /^fatal: Cannot switch branch to a non-commit /,
  /^fatal: '.*' is not a commit and a branch '.*' cannot be created from it$/,
  /^fatal: cannot set up tracking information/,
  /^error: path '.*' does not have (our|their|necessary|all necessary) versions?$/,
  /^error: pathspec '/,
  /^fatal: no upstream configured for branch /,
  /^fatal: cannot force update the (current )?branch/,
  /^fatal: [Aa] branch named '.*' already exists\.?$/,
];
const WORDS = [
  ['-b', 'neu'],
  ['-B', 'neu'],
  ['--orphan', 'neu'],
  ['-l'],
  ['--detach'],
  ['--track'],
  ['--track', 'inherit'],
  ['--no-track'],
  ['--force'],
  ['--merge'],
  ['--no-merge'],
  ['--conflict', 'diff3'],
  ['--no-conflict'],
  ['--no-guess'],
  ['--ours'],
  ['--theirs'],
  ['--patch'],
  ['--no-patch'],
  ['--overlay'],
  ['--no-overlay'],
  ['--pathspec-from-file', '../oracle-paths'],
  ['--pathspec-file-nul'],
  ['--unified', '1'],
  ['--unified', '-2'],
  ['--inter-hunk-context', '1'],
  ['--no-auto-advance'],
  ['--ignore-skip-worktree-bits'],
  ['--ignore-other-worktrees'],
];
/** Operand shapes: a lone operand both as a branch and as a path, explicit separators, arity. */
const OPERANDS = [
  [],
  [operand('side')],
  [operand('file')],
  [operand('side'), operand('file')],
  [operand('file'), operand('file')],
  [['--'], operand('file')],
  [operand('side'), ['--']],
  [operand('side'), ['--'], operand('file')],
  [operand('side'), operand('main'), ['--'], operand('file')],
  [operand('')],
];
/** New branch names for -b, -B and --orphan. */
const NEW_BRANCH_NAMES = [
  '',
  'ok/name',
  'a..b',
  'HEAD',
  '-x',
  'a.lock',
  'a b',
  'x~1',
  'a/.b',
  '.a',
  'a/',
  'a//b',
  'a@{b',
  '@{-1}',
  'main@{u}',
];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  await writeFile(join(base, 'oracle-paths'), 'file\n');
  await writeFile(join(base, 'oracle-paths-nul'), 'file\0');
  await writeFile(join(base, 'oracle-paths-empty'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [
    ['add', '--', 'file'],
    ['commit', '-qm', 'seed'],
    ['branch', 'side'],
    ['config', 'remote.origin.url', directory],
    ['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'],
    ['update-ref', 'refs/remotes/origin/feat', 'HEAD'],
    ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/feat'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  /** Restore HEAD, the work tree, the branch list and @{-1} (side) before every case. */
  const reset = () => {
    for (const args of [['switch', '-qf', 'side'], ['switch', '-qf', 'main'], ['reset', '-q', '--hard']]) {
      if (git(args).status !== 0) throw new Error(`Cannot reset oracle: ${args.join(' ')}`);
    }
    const refs = git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']);
    if (refs.status !== 0) throw new Error(`Cannot list oracle branches: ${refs.stderr}`);
    for (const name of refs.stdout.split('\n')) {
      if (!name || name === 'main' || name === 'side') continue;
      const removed = git(['branch', '-qD', name]);
      if (removed.status !== 0) throw new Error(`Cannot delete oracle branch ${name}: ${removed.stderr}`);
    }
  };
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    reset();
    const argv = ['checkout', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error):/.test(line)) ?? '';
    const delegated = result.status !== 0 && DELEGATED.some((pattern) => pattern.test(diagnostic));
    const site = result.status !== 0 && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.stderr}`);
    }
    const row = { command: 'checkout', tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) };
    // A pathspec file selects path mode only when it yields a pathspec, which its content decides.
    // A refusal that an empty file avoids depends on that content and is left to Git.
    if (!row.valid && tokens.some((token) => Array.isArray(token) && token[1] === '../oracle-paths')) {
      reset();
      const empty = git(argv.map((word) => word.replace(/=\.\.\/oracle-paths$/, '=../oracle-paths-empty')));
      if (empty.status === 0) row.fileDependent = true;
    }
    cases.push(row);
    return row;
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  // NUL-terminated pathspec files are accepted with --pathspec-file-nul, with and without a tree.
  for (const extra of [[], [operand('side')], [['--force']], [['--ours']]]) {
    record([['--pathspec-from-file', '../oracle-paths-nul'], ['--pathspec-file-nul'], ...extra]);
  }
  for (const name of NEW_BRANCH_NAMES) {
    for (const option of ['-b', '-B', '--orphan']) {
      record([[option, name]]);
      record([[option, name], operand('side')]);
    }
  }
  // The derived name is checked only after the start point resolves, so the start points exist.
  for (const start of [
    'origin/HEAD',
    'refs/remotes/origin/HEAD',
    'remotes/origin/HEAD',
    'origin/feat',
    'refs/remotes/origin/feat',
    'remotes/origin/feat',
    'origin/feat@{0}',
    'origin/feat^{commit}',
    'refs/x',
    'remotes/',
    '@{u}',
    '-',
    'origin',
    'side',
  ]) {
    for (const option of [['--track'], ['--no-track'], ['--track', 'inherit']]) record([option, operand(start)]);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // The first operand selects branch mode or a tree to check paths out of when it resolves (side),
  // and is a path otherwise (file). A refusal that only one of the two reaches depends on that
  // resolution, so the typed API, which sees an operand only, accepts both and leaves it to Git.
  const keyOf = (row, name) => {
    let first = true;
    return JSON.stringify(
      row.tokens.map((token) => {
        if (Array.isArray(token) || !first) return token;
        first = false;
        return { operand: name };
      }),
    );
  };
  const byShape = new Map(cases.map((row) => [JSON.stringify(row.tokens), row]));
  for (const row of cases) {
    if (row.valid || row.delegated) continue;
    if (row.tokens.some((token) => Array.isArray(token) && token[0] === '--')) continue;
    const firstOperand = row.tokens.find((token) => !Array.isArray(token));
    const other = firstOperand && { side: 'file', file: 'side' }[firstOperand.operand];
    const counterpart = other && byShape.get(keyOf(row, other));
    if (counterpart && (counterpart.valid || counterpart.fileDependent)) row.modeDependent = true;
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with main, side, a tracked file and a configured origin remote-tracking branch origin/feat; HEAD, work tree, branches and @{-1} (side) reset before every case; empty file-backed stdin; LF and NUL pathspec files outside the work tree`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.modeDependent && !candidate.fileDependent)) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/checkout-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'checkout'>[]> = [CheckedCommandArguments<'checkout', A, ${profile}>] extends [never] ? false : true;\nexport type NativeCheckoutClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/checkout-closure-corpus.json', root), fixture],
    [new URL('test/types/checkout-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent checkout closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
