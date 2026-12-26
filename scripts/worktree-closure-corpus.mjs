// Independent native oracle for the worktree completion closures (docs/design/audit-completion.md).
// Every worktree subcommand runs each word and ordered pair of distinct words of its vocabulary
// crossed with operand shapes, in a fresh copy of a seed area holding the main worktree, a linked
// worktree, a locked worktree and a local bare upstream, so accepted cases really execute.
// Outcomes that Git decides from refs, worktree state or the file system are recorded as
// delegated. The corpus witnesses the closures' mappings; it is not a completeness argument.
//
//   node scripts/worktree-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-worktree-closure-'));
const seed = join(base, 'seed');
// Worktree administrative files hold absolute paths, so every case runs in the same place.
const area = join(base, 'area');
const directory = join(area, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_COUNT: '0',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'false',
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );
/** The value of the last -b/-B tuple, if any. */
const branchValue = (tokens) =>
  tokens.filter((token) => Array.isArray(token) && (token[0] === '-b' || token[0] === '-B')).at(-1)?.[1];
/**
 * The name worktree_basename and dwim_branch derive at the top level, split at '/' only as on
 * POSIX (an independent restatement of builtin/worktree.c, not the production code).
 */
const defaultBranchName = (path) => {
  const end = path.replace(/\/+$/, '').length;
  if (end === 0) return undefined;
  const separator = path.lastIndexOf('/', end - 1);
  const start = separator > 0 ? separator + 1 : 0;
  return path.slice(start, start + end);
};
const has = (tokens, ...flags) => tokens.some((token) => Array.isArray(token) && flags.includes(token[0]));
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git worktree /, 'usage'],
  [/^error: need a subcommand$/, 'subcommand'],
  [/^error: unknown subcommand: /, 'unknown-subcommand'],
  [/^fatal: options '-b', '-B', and '--detach' cannot be used together$/, 'branch-mode'],
  [/^fatal: options '--orphan' and '--(?:detach|track|no-checkout)' cannot be used together$/, 'orphan-options'],
  [/^fatal: option '--orphan' and commit-ish cannot be used together$/, 'orphan-commit'],
  [/^fatal: the option '--reason' requires '--lock'$/, 'reason-lock'],
  [/^fatal: options '--verbose' and '--porcelain' cannot be used together$/, 'porcelain-verbose'],
  [/^fatal: the option '-z' requires '--porcelain'$/, 'nul-porcelain'],
  [/^fatal: malformed expiration date /, 'expire'],
  [/^fatal: '.*' is not a valid branch name$/, 'branch-name'],
  [/^fatal: --\[no-\]track can only be used if a new branch is created$/, 'track-branch'],
  [/^error: (?:unknown (?:option|switch)|(?:option|switch) `[^']*' (?:takes no value|requires a value))/, 'parse-options'],
];
/** Outcomes decided from refs, worktree state or the file system. */
const DELEGATED = [
  /^fatal: invalid reference: /,
  /^fatal: a branch named '.*' already exists$/,
  /^fatal: '.*' is already (?:checked out|used by worktree) at '/,
  /^fatal: '.*' already exists$/,
  /^fatal: '.*' is not a working tree$/,
  /^fatal: '.*' is a main working tree$/,
  /^fatal: The main working tree cannot be locked or unlocked$/,
  /^fatal: '.*' is already locked/,
  /^fatal: '.*' is not locked$/,
  /^fatal: cannot (?:move|remove) a locked working tree/,
  /^fatal: '.*' contains modified or untracked files, use --force to delete it$/,
  /^fatal: '.*' is a missing but (?:locked|already registered) worktree;$/,
  /^fatal: could not figure out destination name from /,
  /^fatal: validation failed, cannot (?:move|remove) working tree: /,
  /^error: (?:worktree\.|gitdir )/,
  // repair reports a path that is not a worktree and continues.
  /^error: not a valid path: /,
  // @{upstream} and @{push} marks are resolved from the repository.
  /^fatal: no such branch: /,
  // The new worktree cannot be read back, for example when its name is '@'.
  /^error: could not find created worktree /,
];

const BRANCH_WORDS = [['-b', 'x'], ['-B', 'x'], ['-b', ''], ['-B', '']];
const WORDS = {
  add: [['-f'], ['--force'], ...BRANCH_WORDS, ['--orphan'], ['-d'], ['--detach'], ['--no-detach'], ['--checkout'], ['--no-checkout'], ['--lock'], ['--reason', 'r'], ['-q'], ['--track'], ['--no-track'], ['--guess-remote'], ['--no-guess-remote'], ['--relative-paths'], ['--bogus']],
  prune: [['-n'], ['--dry-run'], ['-v'], ['--verbose'], ['--expire', 'now'], ['--expire', 'bogus'], ['--expire', ''], ['--no-expire'], ['--bogus']],
  list: [['--porcelain'], ['--no-porcelain'], ['-v'], ['--verbose'], ['--expire', 'now'], ['--expire', 'bogus'], ['-z'], ['--bogus']],
  lock: [['--reason', 'r'], ['--reason', ''], ['--no-reason'], ['--bogus']],
  unlock: [['--bogus']],
  move: [['-f'], ['--force'], ['--relative-paths'], ['--no-relative-paths'], ['--bogus']],
  remove: [['-f'], ['--force'], ['--bogus']],
  repair: [['--relative-paths'], ['--no-relative-paths'], ['--bogus']],
  '': [['--bogus']],
};
const OPERANDS = {
  add: [[], [operand('../p')], [operand('../p'), operand('main')], [operand('../p'), operand('other')], [operand('../p'), operand('nope')], [operand('../p'), operand('rt')], [operand('../p'), operand('-')], [operand('../p'), operand('main'), operand('x')], [operand('../wt')], [operand('../other')]],
  prune: [[], [operand('x')]],
  list: [[], [operand('x')]],
  lock: [[], [operand('../wt')], [operand('../lk')], [operand('.')], [operand('../nope')], [operand('../wt'), operand('x')]],
  unlock: [[], [operand('../wt')], [operand('../lk')], [operand('.')], [operand('../nope')], [operand('../lk'), operand('x')]],
  move: [[], [operand('../wt')], [operand('../wt'), operand('../moved')], [operand('../lk'), operand('../moved')], [operand('.'), operand('../moved')], [operand('../wt'), operand('../lk')], [operand('../nope'), operand('../m')], [operand('../wt'), operand('../m'), operand('x')]],
  remove: [[], [operand('../wt')], [operand('../lk')], [operand('../dirty')], [operand('.')], [operand('../nope')], [operand('../wt'), operand('x')]],
  repair: [[], [operand('.')], [operand('../wt')], [operand('../nope')], [operand('../wt'), operand('../lk')]],
  '': [[], [operand('bogus')], [operand('-')], [operand('list'), ['--porcelain']], [operand('list'), operand('x')]],
};
/** Branch names for -b, -B and --orphan, and the last path components of a default branch. */
const NAMES = ['n', 'a/b', '-D', '-f', '--list', '-x', 'HEAD', 'main', 'other', '@', '@{-1}', 'x@{u}', 'a b', 'n/', '/n', '.n', 'a/.b', 'a..b', 'x.lock', 'x.lock/y', 'a:b', '*', 'a~b', 'a^b', 'a?b', 'a[b', 'a\\b', 'a@{b', 'a//b', 'n.'];
const EXPIRY = ['now', 'never', 'false', 'all', 'NEVER', 'FALSE', 'all ', '', 'bogus', 'jan', 'ja', 'Mayo', 'friday', 'weeks', '1', '2.weeks.ago', 'x.ten', 'tea', 'last', 'yesterday', 'é'];

try {
  await mkdir(seed);
  await mkdir(area);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], area).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory);
  for (const args of [
    ['init', '-q', '--bare', '-b', 'main', '../up'],
    ['init', '-qb', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'seed'],
    ['branch', 'other'],
    ['push', '-q', '../up', 'main', 'main:rt'],
    ['remote', 'add', 'o', '../up'],
    ['fetch', '-q', 'o'],
    ['worktree', 'add', '-q', '-b', 'wtb', '../wt'],
    ['worktree', 'add', '-q', '--detach', '--lock', '--reason', 'r', '../lk'],
    ['worktree', 'add', '-q', '--detach', '../dirty'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  await writeFile(join(area, 'dirty', 'untracked'), 'u\n');
  rmSync(seed, { recursive: true, force: true });
  cpSync(area, seed, { recursive: true });
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  const record = (command, tokens, parser = false) => {
    const key = JSON.stringify([command, tokens, parser]);
    if (seen.has(key)) return;
    seen.add(key);
    rmSync(area, { recursive: true, force: true });
    cpSync(seed, area, { recursive: true });
    const sub = command === 'worktree' ? [] : [command.slice('worktree '.length)];
    const argv = ['worktree', ...sub, ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129, 255].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Diagnostics that name the temporary oracle area are normalized for reproducibility.
    result.stderr = result.stderr.replaceAll(area, '<area>');
    if (parser) {
      // A help exit that prints usage on stdout without an error ends a successful parse.
      const valid = result.status === 0 || (result.status === 129 && result.stdout.startsWith('usage:') && !result.stderr);
      const diagnostic = result.stderr.split('\n')[0];
      // A help word after -- is an operand, which then names a missing worktree.
      const delegated = !valid && DELEGATED.some((pattern) => pattern.test(diagnostic));
      cases.push({ command, tokens, argv, valid, delegated, parser: true, status: result.status, diagnostic });
      return;
    }
    const lines = result.stderr.split('\n').filter((line) => line && !/^(?:hint|warning): /.test(line));
    const diagnostic = lines.find((line) => /^(?:usage|fatal|error):/.test(line)) ?? '';
    const operands = tokens.filter((token) => !Array.isArray(token)).map((token) => token.operand);
    let site;
    let delegated = false;
    if (result.status !== 0) {
      const branch = branchValue(tokens);
      const pathOnly = command === 'worktree add' && operands.length === 1 && branch === undefined && !has(tokens, '-d', '--detach');
      const name = branch ?? (pathOnly ? defaultBranchName(operands[0]) : undefined);
      if (name?.startsWith('-')) {
        // The `git branch` child reads the name as an option; what it then does varies.
        site = 'branch-child-option';
      } else if (/^fatal: '.*' is not a valid branch name$/.test(diagnostic) && /@\{(?:-\d+|u|upstream|push)\}/i.test(name ?? '')) {
        // @{-N}, @{upstream} and @{push} are rewritten from the repository first; any other @{
        // fails the name syntax.
        delegated = true;
      } else if (
        /^fatal: '.*' is not a valid branch name$/.test(diagnostic) &&
        pathOnly &&
        name?.endsWith('/') &&
        git(['check-ref-format', '--branch', name.replace(/\/+$/, '')], base).status === 0
      ) {
        // Git 2.55 keeps trailing separators after an inner separator in the derived name; Git
        // 2.56 drops them, so only the component itself is certain.
        delegated = true;
      } else if (/^fatal: '.*' is not a valid branch name$/.test(diagnostic) && pathOnly && (name === undefined || operands[0].includes('\\'))) {
        // An empty or separator-only path names the current subdirectory, and Windows also
        // splits the path at '\\'.
        delegated = true;
      } else if (/^fatal: invalid reference: $/.test(diagnostic) && operands[1] === '') {
        // An empty commit-ish never resolves, whatever the repository holds.
        site = 'empty-commit-ish';
      } else if (/^fatal: --\[no-\]track can only be used if a new branch is created$/.test(diagnostic) && !has(tokens, '-d', '--detach')) {
        // Without --detach, whether a branch is created depends on the commit-ish resolving.
        delegated = true;
      } else {
        delegated = DELEGATED.some((pattern) => pattern.test(diagnostic));
        site = delegated ? undefined : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1];
      }
      if (!delegated && site === undefined) {
        unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
      }
    }
    cases.push({ command, tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const [sub, words] of Object.entries(WORDS)) {
    const command = sub ? `worktree ${sub}` : 'worktree';
    for (const tail of OPERANDS[sub]) {
      record(command, tail);
      for (const first of words) {
        record(command, [first, ...tail]);
        for (const second of words) if (first !== second) record(command, [first, second, ...tail]);
      }
    }
  }
  for (const name of NAMES) {
    record('worktree add', [['-b', name], operand('../p')]);
    record('worktree add', [['-B', name], operand('../p'), operand('main')]);
    record('worktree add', [['--orphan'], ['-b', name], operand('../p')]);
    record('worktree add', [['--'], operand(`../${name}`)]);
    record('worktree add', [['--orphan'], ['--'], operand(`../${name}`)]);
    record('worktree add', [['-d'], ['--'], operand(`../${name}`)]);
    record('worktree add', [['-b', 'n'], ['--'], operand('../p'), operand(name)]);
  }
  for (const path of ['', 'q', 'q/', 'q//', '../q/', '../HEAD/', '../x./', 'a/-D', '-D/', '../-x', '../q\\-D']) {
    record('worktree add', [['--'], operand(path)]);
  }
  // An empty commit-ish is refused after parsing in every branch mode; a help word exits first.
  for (const words of [[], [['-b', 'n']], [['-B', 'n']], [['-d']], [['-f']], [['--no-checkout']], [['--track']]]) {
    record('worktree add', [...words, operand('../p'), operand('')]);
    record('worktree add', [...words, operand('../p'), operand(''), ['-h']]);
  }
  record('worktree move', [['-f'], ['-f'], operand('../lk'), operand('../moved')]);
  record('worktree remove', [['-f'], ['-f'], operand('../lk')]);
  for (const value of EXPIRY) {
    record('worktree prune', [['--expire', value]]);
    record('worktree list', [['--expire', value]]);
    record('worktree prune', [['--expire', value], ['--no-expire']]);
  }
  // Parse-options words from the pinned option tables: every long prefix, its negations and value
  // suffixes, single-dash spellings and short clusters, each followed by two help words so that
  // a successful parse ends at usage without touching the repository.
  const upstream = JSON.parse(await readFile(new URL('spec/upstream/git-option-tables.json', root), 'utf8'));
  const tables = upstream.files.find((file) => file.file === 'builtin/worktree.c').tables;
  const FUNCTIONS = { add: 'add', prune: 'prune', list: 'list', lock: 'lock_worktree', unlock: 'unlock_worktree', move: 'move_worktree', remove: 'remove_worktree', repair: 'repair', '': 'cmd_worktree' };
  for (const [sub, fn] of Object.entries(FUNCTIONS)) {
    const command = sub ? `worktree ${sub}` : 'worktree';
    const options = tables.find((table) => table.function === fn && table.name === 'options').options.filter((option) => sub);
    const words = new Set(['--n', '--no', '--no-', '--unknown']);
    for (const option of options) if (option.long) {
      for (const name of [option.long, `no-${option.long}`, `no-no-${option.long}`]) {
        for (let size = 1; size <= name.length; size++) words.add(`--${name.slice(0, size)}`);
      }
    }
    const sequences = [];
    for (const word of [...words].sort()) for (const suffix of ['', '=', '=1', '=now']) sequences.push([operand(word + suffix), ['-h'], ['-h']]);
    for (const option of options) {
      if (option.short) for (const word of [`-${option.short}`, `-${option.short}h`, `-x${option.short}h`, `-${option.short}xh`]) sequences.push([operand(word), ['-h'], ['-h']]);
      if (option.long) sequences.push([operand(`-${option.long}`), ['-h'], ['-h']]);
    }
    // A first-word --help of the root command belongs to git.c documentation dispatch.
    sequences.push([operand('x'), ['-h']], [['-h'], operand('-unknown')], [['--'], ['-h']], [operand('--end-of-options'), ['-h']], ...(sub ? [[['--help'], operand('-unknown')]] : []));
    for (const word of ['--git-completion-helper', '--git-completion-helper-all']) sequences.push([[word]]);
    for (const tokens of sequences) record(command, tokens, true);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy of a seed area: repo on main with one commit and a branch other, remote o fetched from a local bare ../up holding main and rt, a linked worktree ../wt on wtb, a locked worktree ../lk (reason r) and a worktree ../dirty with an untracked file; single words and ordered pairs of distinct words per subcommand crossed with operand shapes, branch names and default-branch paths, expiry dates; parse-options words from the pinned option tables before two help words, and completion helpers; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length; the runtime
  // test replays every case. --bogus is not a typed option and expiry dates are checked at
  // runtime only (like commit --date), so those rows are runtime-only.
  const typeRows = [];
  const taken = new Map();
  const untyped = (row) =>
    row.tokens.some((token) => Array.isArray(token) && (token[0] === '--bogus' || token[0] === '--expire')) ||
    // Expiry dates, like commit dates, are checked at run time only, also after a raw --e word.
    /^fatal: malformed expiration date /.test(row.diagnostic);
  for (const row of cases.filter((candidate) => !candidate.delegated && !untyped(candidate))) {
    const family = `${row.command}:${row.parser ? 'parser:' : ''}${row.site ?? ''}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/worktree-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A>] extends [never] ? false : true;\nexport type NativeWorktreeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/worktree-closure-corpus.json', root), fixture],
    [new URL('test/types/worktree-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent worktree closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
