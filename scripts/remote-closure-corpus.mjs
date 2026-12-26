// Independent native oracle for the remote completion closures (docs/design/audit-completion.md).
// Every remote subcommand runs each word and ordered pair of distinct words of its vocabulary
// crossed with operand shapes, in a fresh copy of a seed repository whose remote o points at a
// local bare repository, so accepted cases really execute without a network. Outcomes that Git
// decides from configuration, refs or the transport are recorded as delegated. The corpus
// witnesses the closures' mappings; it is not a completeness argument.
//
//   node scripts/remote-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// Diagnostics print the resolved work tree, so a symbolic-link TMPDIR (macOS) is resolved first.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-remote-closure-')));
const seed = join(base, 'seed');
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
  GIT_TERMINAL_PROMPT: '0',
  // An scp-like name must never reach a network: the transport runs this instead of ssh.
  GIT_SSH_COMMAND: 'false',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/**
 * Execute native Git with empty file-backed stdin and report abnormal termination. Git (2.55.0
 * through 2.56.1) `remote show` dereferences the missing remote after "No such remote" for a name that
 * remote_get() cannot resolve (the empty name), so that crash is kept as an outcome.
 */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    const crash = result.signal === 'SIGSEGV' && args[1] === 'show' && /^error: No such remote: /m.test(result.stderr);
    if (result.error || (result.signal && !crash)) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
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
/** Whether Git accepts a full refname (check_refname_format through check-ref-format). */
const refnameValid = (name) => git(['check-ref-format', name], seed).status === 0;
/** Whether refs.c refname_is_safe accepts refs/<rest>: no empty, '.' or '..' component. */
const refnameSafe = (rest) => rest.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git remote /, 'usage'],
  [/^error: unknown subcommand: /, 'unknown-subcommand'],
  [/^fatal: '.*' is not a valid remote name$/, 'remote-name'],
  [/^error: unknown --mirror argument: /, 'mirror-value'],
  [/^fatal: specifying a master branch makes no sense with --mirror$/, 'mirror-master'],
  [/^fatal: specifying branches to track makes sense only with fetch mirrors$/, 'mirror-track'],
  [/^fatal: --add --delete doesn't make sense$/, 'url-mode'],
  [/^error: no remote specified$/, 'branches-remote'],
  [/^error: (?:unknown (?:option|switch)|(?:option|switch) `[^']*' (?:takes no value|requires a value))/, 'parse-options'],
  [/^error: Not a valid ref: /, 'head-ref'],
  [/^error: refusing to update ref with bad name /, 'head-delete'],
  [/^fatal: Will not delete all non-push URLs$/, 'delete-all-urls'],
  [/^fatal: invalid refspec '\+refs\/heads\//, 'fetch-track'],
];
/** Outcomes decided from configuration, refs or the transport. */
const DELEGATED = [
  /^error: remote .* already exists\.$/,
  /^fatal: remote name '.*' is a (?:subset|superset) of existing remote '.*'$/,
  /^error: No such remote:? '.*'$/,
  /^fatal: No such URL found: /,
  // regcomp() syntax is the platform's regex library.
  /^fatal: Invalid old URL pattern: /,
  /^fatal: could not unset '/,
  /^error: Not a valid ref: /,
  /^fatal: Will not delete all non-push URLs$/,
  /^fatal: no such remote or remote group: /,
  /^fatal: '.*' does not appear to be a git repository$/,
  /^error: Could not fetch /,
  // A fetch mirror of the seed would overwrite its checked-out main.
  /^fatal: refusing to fetch into branch '.*' checked out at '/,
  // A name with ':' is read as an scp-like URL; GIT_SSH_COMMAND=false fails the transport.
  /^error: cannot run ssh: /,
  /^fatal: Could not read from remote repository\.$/,
  // The transport refuses a dash-prefixed path that an unconfigured name is read as.
  /^fatal: strange pathname '.*' blocked$/,
];
const WORDS = {
  add: [['-f'], ['--tags'], ['--no-tags'], ['-t', 'main'], ['-t', ''], ['-m', 'main'], ['-m', ''], ['--mirror'], ['--mirror', 'fetch'], ['--mirror', 'push'], ['--mirror', 'bogus'], ['--mirror', ''], ['--no-mirror'], ['--no-track'], ['--bogus']],
  rename: [['--progress'], ['--no-progress'], ['--bogus']],
  remove: [['--bogus']],
  rm: [['--bogus']],
  'set-head': [['-a'], ['-d'], ['--no-auto'], ['--no-delete'], ['--bogus']],
  'set-branches': [['--add'], ['--no-add'], ['--bogus']],
  'get-url': [['--push'], ['--all'], ['--bogus']],
  'set-url': [['--push'], ['--add'], ['--delete'], ['--no-add'], ['--bogus']],
  show: [['-n'], ['--bogus']],
  prune: [['-n'], ['--dry-run'], ['--bogus']],
  update: [['-p'], ['--prune'], ['--no-prune'], ['--bogus']],
  '': [['-v'], ['--verbose'], ['--no-verbose'], ['--bogus']],
};
const OPERANDS = {
  add: [[], [operand('n')], [operand('n'), operand('../up')], [operand('n'), operand('../up'), operand('x')], [operand(''), operand('../up')], [operand('n'), operand('')], [operand('o'), operand('../up')], [operand('o/x'), operand('../up')]],
  rename: [[], [operand('o')], [operand('o'), operand('n')], [operand('o'), operand('o')], [operand('o'), operand('')], [operand(''), operand('n')], [operand('o'), operand('n'), operand('x')], [operand('nope'), operand('n')]],
  remove: [[], [operand('o')], [operand('')], [operand('o'), operand('x')], [operand('nope')]],
  rm: [[], [operand('o')], [operand('')], [operand('o'), operand('x')]],
  'set-head': [[], [operand('o')], [operand('o'), operand('main')], [operand('o'), operand('nope')], [operand('o'), operand('')], [operand('o'), operand('a'), operand('b')], [operand('')], [operand('nope')]],
  'set-branches': [[], [operand('o')], [operand('o'), operand('main')], [operand('o'), operand('')], [operand('')], [operand('nope'), operand('main')]],
  'get-url': [[], [operand('o')], [operand('o'), operand('x')], [operand('')], [operand('nope')]],
  'set-url': [[], [operand('o')], [operand('o'), operand('u')], [operand('o'), operand('u'), operand('up')], [operand('o'), operand('u'), operand('nomatch')], [operand('o'), operand('u'), operand('[')], [operand('o'), operand('u'), operand('a'), operand('b')], [operand(''), operand('u')], [operand('o'), operand('')], [operand('o'), operand('up')]],
  show: [[], [operand('o')], [operand('o'), operand('o')], [operand('')], [operand('nope')]],
  prune: [[], [operand('o')], [operand('o'), operand('o')], [operand('')], [operand('nope')]],
  update: [[], [operand('o')], [operand('o'), operand('o')], [operand('')], [operand('nope')]],
  '': [[], [operand('bogus')], [operand('-')]],
};
/** Names checked by valid_remote_name, explicit set-head refs and set-head --delete refs. */
const NAMES = ['n', 'a.b', 'a/b', 'a b', 'n/', '/n', '.n', 'a/.b', 'a..b', 'x.lock', 'x.lock/y', 'a:b', '*', 'a~b', 'a^b', 'a?b', 'a[b', 'a\\b', 'a@{b', '@', 'a//b', 'n.', 'a/./b', 'a/../b', '.', '..'];

try {
  await mkdir(seed);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], seed).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  for (const args of [['init', '-q', '--bare', '-b', 'main', '../up'], ['init', '-qb', 'main'], ['commit', '-q', '--allow-empty', '-m', 'seed'], ['push', '-q', '../up', 'main'], ['remote', 'add', 'o', '../up'], ['fetch', '-q', 'o']]) {
    if (git(args, seed).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const probe = join(base, 'probe');
  for (const args of [['init', '-q', probe], ['-C', probe, 'config', 'remote.q.url', '']]) {
    if (git(args, base).status !== 0) throw new Error(`Cannot seed probe: ${args.join(' ')}`);
  }
  const universalPattern = (pattern) =>
    /^fatal: Will not delete all non-push URLs$/m.test(git(['remote', 'set-url', '--delete', 'q', pattern], probe).stderr);
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  const record = (command, tokens, parser = false) => {
    const key = JSON.stringify([command, tokens, parser]);
    if (seen.has(key)) return;
    seen.add(key);
    rmSync(directory, { recursive: true, force: true });
    cpSync(seed, directory, { recursive: true });
    const sub = command === 'remote' ? [] : [command.slice('remote '.length)];
    const argv = ['remote', ...sub, ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 2, 3, 128, 129].includes(result.status) && result.signal !== 'SIGSEGV') {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Diagnostics that name the temporary oracle directory are normalized for reproducibility.
    result.stderr = result.stderr.replaceAll(directory, '<repo>');
    if (parser) {
      // A help exit that prints usage on stdout without an error ends a successful parse.
      // The valueless --mirror warning is not an error.
      const errors = result.stderr.replace(/^warning: --mirror is dangerous and deprecated; please\n\t use --mirror=fetch or --mirror=push instead\n/m, '');
      const valid = result.status === 0 || (result.status === 129 && result.stdout.startsWith('usage:') && !errors);
      const diagnostic = errors.split('\n')[0];
      // A help word after -- is an operand, which then names a remote that does not exist.
      const delegated = !valid && DELEGATED.some((pattern) => pattern.test(diagnostic));
      cases.push({ command, tokens, argv, valid, delegated, parser: true, status: result.status, diagnostic });
      return;
    }
    const lines = result.stderr.split('\n').filter((line) => line && !/^(?:hint|warning): /.test(line));
    const diagnostic = lines.find((line) => /^(?:usage|fatal|error):/.test(line)) ?? '';
    const operands = tokens.filter((token) => !Array.isArray(token)).map((token) => token.operand);
    // A ref that fails the format never exists; a delete of an unsafe ref name is always refused.
    const badRef = /^error: Not a valid ref: (.*)$/.exec(diagnostic)?.[1];
    const malformedRef = badRef !== undefined && !refnameValid(badRef);
    // A pattern that matches the empty string matches every URL, so a non-push delete of it
    // always fails. Git itself decides that: a remote whose only URL is empty is refused the same
    // way exactly when the pattern matches the empty string.
    const emptyDelete =
      /^fatal: Will not delete all non-push URLs$/.test(diagnostic) &&
      !argv.includes('--push') &&
      universalPattern(operands[1]) &&
      // Empty groups or alternatives, `\\<letter or digit>` and `{` without a leading count are
      // undefined in POSIX extended regexes; their reading belongs to the platform regcomp.
      !/\\[A-Za-z0-9]|\(\)|\(\||\|\)|\|\||^\||\|$|\{(?!\d)/.test(operands[1]);
    const delegated = result.status !== 0 && !malformedRef && !emptyDelete && DELEGATED.some((pattern) => pattern.test(diagnostic));
    const site = result.status !== 0 && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command, tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const [sub, words] of Object.entries(WORDS)) {
    const command = sub ? `remote ${sub}` : 'remote';
    for (const tail of OPERANDS[sub]) {
      record(command, tail);
      for (const first of words) {
        record(command, [first, ...tail]);
        for (const second of words) if (first !== second) record(command, [first, second, ...tail]);
      }
    }
  }
  // Patterns that match every URL (the empty string) and patterns whose match depends on the URLs.
  for (const pattern of ['', '^', '$', '.*', 'x*', '(.*)', 'a|.*', 'x{0}', '^$', '^.*$', 'u', '../up', '(a|)', '\\w*', '[', 'a{,2}', '[[:alpha:]]*', '^(.*)?$', '^(.*){0}$', '^(.)*$', '^(..)*$', '^$|^.+$', '(^.*$){2,}', '(^.*$){1,}|old', 'a{2,1}']) {
    record('remote set-url', [['--delete'], operand('o'), operand(pattern)]);
    record('remote set-url', [['--delete'], ['--push'], operand('o'), operand(pattern)]);
    record('remote set-url', [['--delete'], operand('nope'), operand(pattern)]);
  }
  // A known subcommand word selects its grammar after the parent's --verbose.
  for (const tail of [[operand('get-url'), operand('o')], [['-v'], operand('show'), operand('o')], [['--verbose'], operand('get-url'), operand('o')], [['-v'], operand('bogus')], [['--no-verbose'], operand('show'), operand('o')]]) {
    record('remote', tail);
  }
  for (const name of NAMES) {
    record('remote add', [operand(name), operand('../up')]);
    record('remote add', [['-f'], operand(name), operand('../up')]);
    record('remote rename', [operand('o'), operand(name)]);
    record('remote set-head', [operand('o'), operand(name)]);
    record('remote set-head', [operand(name), operand('main')]);
    record('remote set-head', [['-d'], operand(name)]);
    record('remote set-head', [['-a'], operand(name)]);
  }
  // Parse-options words from the pinned option tables: every long prefix, its negations and value
  // suffixes, single-dash spellings and short clusters, each followed by two help words so that
  // a successful parse ends at usage without touching the repository.
  const upstream = JSON.parse(await readFile(new URL('spec/upstream/git-option-tables.json', root), 'utf8'));
  const tables = upstream.files.find((file) => file.file === 'builtin/remote.c').tables;
  const FUNCTIONS = { add: 'add', rename: 'mv', remove: 'rm', rm: 'rm', 'set-head': 'set_head', 'set-branches': 'set_branches', 'get-url': 'get_url', 'set-url': 'set_url', show: 'show', prune: 'prune', update: 'update', '': 'cmd_remote' };
  for (const [sub, fn] of Object.entries(FUNCTIONS)) {
    const command = sub ? `remote ${sub}` : 'remote';
    const options = tables.find((table) => table.function === fn && table.name === 'options').options.filter((option) => sub || option.short || option.long === 'verbose');
    const words = new Set(['--n', '--no', '--no-', '--unknown']);
    for (const option of options) if (option.long) {
      for (const name of [option.long, `no-${option.long}`, `no-no-${option.long}`]) {
        for (let size = 1; size <= name.length; size++) words.add(`--${name.slice(0, size)}`);
      }
    }
    const sequences = [];
    for (const word of [...words].sort()) for (const suffix of ['', '=', '=1', '=fetch']) sequences.push([operand(word + suffix), ['-h'], ['-h']]);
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
        `Git ${baseline}; fresh copy of a seed repository on main with one commit whose remote o points at a local bare repository ../up holding main and has been fetched (refs/remotes/o/main); single words and ordered pairs of distinct words per subcommand crossed with operand shapes, and remote, ref and delete names per position; parse-options words from the pinned option tables before two help words, and completion helpers; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length; the runtime
  // test replays every case. --bogus is not a typed option and other --mirror values are not
  // typed values, so their rows are runtime-only.
  const typeRows = [];
  const taken = new Map();
  const untyped = (row) =>
    row.tokens.some((token) => Array.isArray(token) && (token[0] === '--bogus' || (token[0] === '--mirror' && token.length === 2 && !['fetch', 'push'].includes(token[1]))));
  for (const row of cases.filter((candidate) => !candidate.delegated && !untyped(candidate))) {
    const family = `${row.command}:${row.parser ? 'parser:' : ''}${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/remote-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A>] extends [never] ? false : true;\nexport type NativeRemoteClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/remote-closure-corpus.json', root), fixture],
    [new URL('test/types/remote-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent remote closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
