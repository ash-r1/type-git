// Independent native oracle for the rev-parse completion closure
// (docs/design/audit-completion.md). cmd_rev_parse walks argv by hand: options are recognized
// until --end-of-options, unknown dash words are passed through, and every other word before
// "--" is a revision or (when it does not resolve) the first of the file arguments. --verify and
// --short count the plain revisions after them. Every single word of a fixed vocabulary runs
// with each operand shape, and every ordered pair of distinct words runs with zero to two
// revisions; fixed sequences cover range and parent shorthands under --verify and the
// --exclude-hidden order rules. Outcomes decided by object resolution or the file system are
// recorded as delegated. The corpus witnesses the closure's mappings; it is not a completeness
// argument.
//
//   node scripts/rev-parse-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-rev-parse-closure-')));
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
/** Options whose value is a separate word; the others join theirs with "=". */
const SEPARATE = ['--resolve-git-dir', '--git-path', '--default', '--prefix', '-n'];
const serialize = (tokens) =>
  tokens.flatMap((token) => {
    if (!Array.isArray(token)) return [token.operand];
    if (token.length === 1) return token;
    return SEPARATE.includes(token[0]) ? [token[0], String(token[1])] : [`${token[0]}=${token[1]}`];
  });
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^fatal: Needed a single revision$/, 'verify'],
  [/^fatal: ambiguous argument '': unknown revision or path not in the working tree\.$/, 'empty-operand'],
  [/^fatal: bad revision ''$/, 'empty-operand'],
  [/^fatal: bad revision '\^'$/, 'empty-operand'],
  [/^fatal: unknown argument to --path-format: /, 'option-values'],
  [/^fatal: unknown mode for --abbrev-ref: /, 'option-values'],
  [/^fatal: unknown mode for --show-object-format: /, 'option-values'],
  [/^fatal: unsupported object format: bogus$/, 'option-values'],
  [/^fatal: unsupported section for hidden refs: /, 'option-values'],
  [/^fatal: --exclude-hidden= passed more than once$/, 'exclude-hidden'],
  [/^error: options '--exclude-hidden' and '--(branches|tags|remotes)' cannot be used together$/, 'exclude-hidden'],
  [/^usage: git rev-parse /, 'usage'],
];
/** Refusals decided by the repository or the file system, recorded but not compared with the builder. */
const DELEGATED = [
  [/^fatal: (ambiguous argument|bad revision) '(?!')/, 'revisions'],
  [/^fatal: unsupported object format: sha256$/, 'object-format'],
  [/^fatal: not a gitdir /, 'filesystem'],
];
const WORDS = [
  ['--local-env-vars'],
  ['--resolve-git-dir', '.git'],
  ['--git-path', 'x'],
  ['--default', 'HEAD'],
  ['--default', 'nope'],
  ['--prefix', 'sub/'],
  ['--revs-only'],
  ['--no-revs'],
  ['--flags'],
  ['--no-flags'],
  ['--verify'],
  ['--quiet'],
  ['-q'],
  ['--sq'],
  ['--not'],
  ['--symbolic'],
  ['--symbolic-full-name'],
  ['--all'],
  ['--bisect'],
  ['--show-toplevel'],
  ['--show-prefix'],
  ['--show-cdup'],
  ['--git-dir'],
  ['--absolute-git-dir'],
  ['--git-common-dir'],
  ['--is-inside-work-tree'],
  ['--is-bare-repository'],
  ['--shared-index-path'],
  ['--show-ref-format'],
  ['-n', '1'],
  ['--disambiguate', '8'],
  ['--glob', 'refs/heads/*'],
  ['--exclude', 'refs/heads/side'],
  ['--since', '2020-01-01'],
  ['--branches'],
  ['--tags', 'v*'],
  ['--remotes'],
  ['--short'],
  ['--short', '7'],
  ['--path-format', 'absolute'],
  ['--path-format', 'bogus'],
  ['--output-object-format', 'sha1'],
  ['--output-object-format', 'sha256'],
  ['--output-object-format', 'bogus'],
  ['--show-object-format'],
  ['--show-object-format', 'compat'],
  ['--show-object-format', 'bogus'],
  ['--abbrev-ref'],
  ['--abbrev-ref', 'strict'],
  ['--abbrev-ref', 'bogus'],
  ['--exclude-hidden', 'fetch'],
  ['--exclude-hidden', 'bogus'],
  ['--help-all'],
  ['--'],
];
const HEAD = operand('HEAD');
const OPERANDS = [
  [],
  [HEAD],
  [HEAD, operand('side')],
  [operand('HEAD..side')],
  [operand('HEAD^@')],
  [operand('')],
  [operand('nope')],
  [HEAD, ['--'], operand('a')],
  [['--'], operand('')],
];
/** Words the typed API cannot spell, and values outside its vocabulary. */
const untyped = (token) =>
  Array.isArray(token) && ['--path-format:bogus', '--output-object-format:bogus', '--show-object-format:bogus', '--abbrev-ref:bogus', '--exclude-hidden:bogus'].includes(`${token[0]}:${token[1]}`);

/** try_difference (builtin/rev-parse.c) takes any word with "..", except "..". */
const rangeWord = (word) => word.includes('..') && word !== '..';
/** try_parent_shorthands: the first "^!", else "^@", ending the word, else "^-" with nothing or a
 * strtoul number after it whose int value is positive. */
function parentMark(word) {
  for (const mark of ['!', '@']) {
    const index = word.indexOf(`^${mark}`);
    if (index >= 0) return index + 2 === word.length ? mark : undefined;
  }
  const index = word.indexOf('^-');
  if (index < 0) return undefined;
  const rest = word.slice(index + 2);
  if (rest === '') return '-';
  const number = /^[ \t\n\v\f\r]*([+-]?)([0-9]+)$/.exec(rest);
  if (number === null) return undefined;
  // strtoul's value is kept in an int and compared with an unsigned parent count.
  const max = (1n << 64n) - 1n;
  let value = BigInt(number[2]);
  if (value > max) value = max;
  else if (number[1] === '-') value = (max + 1n - value) & max;
  const low = value & 0xffffffffn;
  return low >= 1n && low <= 0x7fffffffn ? '-' : undefined;
}
const shorthand = (word) => rangeWord(word) || parentMark(word) !== undefined;
// A word whose only shorthand is a final "^@" shows nothing for a root commit and keeps --default.
const parentsOnly = (word) => !rangeWord(word) && parentMark(word) === '@';
/** The --verify count with a --default and no --no-revs read before the shorthand words. */
function verifyDefaultWords(words) {
  const whole = (word) => word.includes(':') || word.includes('{') || word.startsWith('^');
  if (words.includes('^')) return false;
  const plain = words.filter((word) => !shorthand(word)).length;
  if (plain > 1) return false;
  if (!words.some((word) => shorthand(word) && !whole(word) && !parentsOnly(word))) return true;
  return plain === 1 || words.some((word) => shorthand(word) && whole(word));
}

/** Plain words that never resolve in the seeded repository (a shorthand mark Git does not take). */
const NONRESOLVING = ['nope', 'HEAD^-x', 'HEAD^-4294967296', 'HEAD^--1', 'HEAD^@junk', 'side^!x', 'side^-x', 'side^-0', '..'];

function classify(tokens, result) {
  const help = (result.status === 0 || result.status === 129) && /^usage: git rev-parse /.test(result.stdout);
  const refused = result.status !== 0 && !help;
  // --quiet turns "Needed a single revision" into a silent exit 1.
  const diagnostic =
    result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ??
    (result.status === 1 && result.stderr === '' ? 'fatal: Needed a single revision' : '');
  // A --default of "--" resolves only when refs/heads/-- exists.
  const resolving = tokens.some(
    (token) =>
      NONRESOLVING.includes(token.operand) ||
      (Array.isArray(token) && token[0] === '--default' && ['nope', '--'].includes(token[1])),
  );
  let site = refused ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
  // A revision that does not resolve also fails --verify; the re-run with HEAD decides. A range
  // or parent shorthand whose ends do not resolve is counted only when it resolves as one object,
  // which needs a ":" or "{", so a --verify failure with such a word is left to Git.
  if (site === 'verify' && resolving) site = undefined;
  const whole = (word) => word.includes(':') || word.includes('{') || word.startsWith('^');
  const verify = tokens.findIndex((token) => Array.isArray(token) && ['--verify', '--short'].includes(token[0]));
  const separator = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--');
  const words = tokens
    .slice(verify + 1, separator < 0 || separator < verify ? undefined : separator)
    .filter((token) => !Array.isArray(token))
    .map((token) => token.operand);
  const defaulted = tokens.some((token) => Array.isArray(token) && token[0] === '--default');
  const wholeShorthand =
    site === 'verify' &&
    words.some((word) => shorthand(word) && (whole(word) || (defaulted && parentsOnly(word))));
  if (wholeShorthand) site = undefined;
  const refs = site === 'verify' && selectorClearsDefault(tokens);
  if (refs) site = undefined;
  const delegated =
    refused && site === undefined
      ? wholeShorthand
        ? 'shorthand'
        : refs
        ? 'refs'
        : resolving && /^fatal: Needed a single revision$/.test(diagnostic)
        ? 'revisions'
        : DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1]
      : undefined;
  return { help, refused, diagnostic, site, delegated };
}
/**
 * Under --verify without --no-revs, a ref selector after --default shows each matching ref, which
 * clears the default without being counted; whether any ref matches depends on the repository, so
 * the refusal is left to Git.
 */
function selectorClearsDefault(tokens) {
  return tokens.some((token, index) => {
    if (!Array.isArray(token) || !SELECTORS.includes(token[0])) return false;
    const earlier = tokens.slice(0, index).filter(Array.isArray).map((word) => word[0]);
    return (
      earlier.some((word) => ['--verify', '--short'].includes(word)) &&
      earlier.includes('--default') &&
      !earlier.includes('--no-revs')
    );
  });
}
const SELECTORS = ['--all', '--branches', '--tags', '--remotes', '--glob', '--disambiguate', '--bisect'];
/**
 * type-git restrictions: the first --verify or --short after a revision; repeating a separate-value
 * option after a "--" value; --prefix, --revs-only or --flags after an empty word, which Git takes as a file argument; an
 * empty file argument, which only a subdirectory's working-tree prefix can name; --verify with
 * --default and a "--" separator, which shows the default unverified; --verify with --default,
 * --no-revs and a file after "--", which clears the default unshown; and under --verify a shorthand
 * that clears --default wherever --default and --no-revs stand.
 */
function restricted(tokens) {
  const verify = tokens.findIndex((token) => Array.isArray(token) && ['--verify', '--short'].includes(token[0]));
  const separator = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--');
  const end = separator < 0 ? tokens.length : separator;
  const before = tokens.slice(0, verify < 0 ? 0 : verify);
  if (verify >= 0 && verify < end && before.some((token) => !Array.isArray(token))) return 'verify-after-revision';
  const options = tokens.slice(0, end).filter(Array.isArray).map((token) => token[0]);
  if (
    verify >= 0 &&
    verify < end &&
    separator >= 0 &&
    options.includes('--default') &&
    !options.includes('--no-revs')
  ) {
    return 'default-separator';
  }
  const operandsAfter = separator < 0 ? [] : tokens.slice(separator + 1).filter((token) => !Array.isArray(token));
  if (
    verify >= 0 &&
    verify < end &&
    options.includes('--default') &&
    options.includes('--no-revs') &&
    operandsAfter.length > 0
  ) {
    return 'default-no-revs-files';
  }
  // Git checks a shorthand against --default only when it is read after --default and before
  // --no-revs; type-git checks it wherever they stand.
  const defaultIndex = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--default');
  const verifyWords = tokens.slice(verify + 1, end).filter((token) => !Array.isArray(token)).map((token) => token.operand);
  if (
    verify >= 0 &&
    verify < end &&
    defaultIndex >= 0 &&
    defaultIndex < end &&
    !verifyDefaultWords(verifyWords) &&
    tokens.slice(0, end).some(
      (token, index) =>
        !Array.isArray(token) &&
        shorthand(token.operand) &&
        (index < defaultIndex || tokens.slice(0, index).some((word) => Array.isArray(word) && word[0] === '--no-revs')),
    )
  ) {
    return 'default-order';
  }
  const empty = tokens.slice(0, end).findIndex((token) => token.operand === '');
  if (
    empty >= 0 &&
    tokens.slice(empty + 1, end).some((token) => Array.isArray(token) && ['--prefix', '--revs-only', '--flags'].includes(token[0]))
  ) {
    return 'option-after-empty';
  }
  if (
    empty >= 0 &&
    separator < 0 &&
    !tokens.some((token) => Array.isArray(token) && token[1] === '--') &&
    !['--revs-only', '--flags', '--prefix', '--verify', '--short'].some((name) => options.includes(name))
  ) {
    return 'empty-file';
  }
  const last = new Map();
  for (const [index, token] of tokens.slice(0, end).entries()) {
    if (!Array.isArray(token)) continue;
    if (SEPARATE.includes(token[0])) {
      if (last.get(token[0]) === '--') return 'repeat-after-dashdash';
      last.set(token[0], String(token[1]));
    }
  }
  return undefined;
}

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(directory, 'sub'), { recursive: true });
  await writeFile(join(directory, 'a'), 'a\n');
  await writeFile(join(directory, 'sub', 'b'), 'b\n');
  await writeFile(join(directory, 'x..y'), 'x\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'a'],
    ['branch', 'side'],
    ['add', 'a', 'sub/b', 'x..y'],
    ['commit', '-q', '-m', 'b'],
    ['tag', 'v1'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  const record = (tokens) => {
    const key = JSON.stringify(tokens);
    if (seen.has(key)) return;
    seen.add(key);
    const argv = ['rev-parse', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129, 255].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const { help, refused, diagnostic, site, delegated } = classify(tokens, result);
    let masked;
    if (delegated !== undefined && delegated !== 'shorthand') {
      // The same words with a resolvable revision, the storage object format and a real git
      // directory show whether an argv-decided refusal is masked.
      const resolvable = tokens.map((token) =>
        NONRESOLVING.includes(token.operand)
          ? HEAD
          : !Array.isArray(token)
            ? token
            : token[0] === '--default' && ['nope', '--'].includes(token[1])
              ? ['--default', 'HEAD']
              : token[0] === '--output-object-format' && token[1] === 'sha256'
                ? ['--output-object-format', 'sha1']
                : token[0] === '--resolve-git-dir'
                  ? ['--resolve-git-dir', '.git']
                  : token,
      );
      const other = classify(resolvable, git(['rev-parse', ...serialize(resolvable)]));
      if (other.refused) {
        masked = other.site;
        if (masked === undefined && other.delegated === undefined) unexpected.push(`masked ${JSON.stringify(argv)}: ${other.diagnostic}`);
      }
    }
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'rev-parse',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(restricted(tokens) ? { restricted: restricted(tokens) } : {}),
      ...(masked ? { masked } : {}),
    });
  };
  const separated = (tail) => tail.some((token) => Array.isArray(token) && token[0] === '--');
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || !separated(tail)) record([first, ...tail]);
  }
  for (const tail of OPERANDS.slice(0, 3)) {
    for (const first of WORDS) {
      if (first[0] === '--') continue;
      for (const second of WORDS) if (first !== second && second[0] !== '--') record([first, second, ...tail]);
    }
  }
  for (const tokens of [
    [['--verify'], HEAD, operand('HEAD..side')],
    [['--verify'], operand('HEAD..side'), HEAD],
    [['--verify'], HEAD, operand('HEAD^!')],
    [['--verify'], HEAD, operand('HEAD^-')],
    [['--verify'], HEAD, operand('HEAD^-1')],
    [['--verify'], operand('HEAD^-x')],
    [['--verify'], operand('HEAD...side')],
    [['--verify'], operand('^HEAD')],
    [['--verify'], operand('HEAD^{tree}')],
    [['--verify'], operand('HEAD:a')],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD..side')],
    [['--verify'], ['--default', 'HEAD'], HEAD, operand('side')],
    [['--verify'], ['--quiet'], HEAD, operand('side')],
    [['--verify'], ['--'], HEAD],
    [['--verify'], HEAD, ['--'], operand('side')],
    [['--short', '4'], HEAD, operand('side')],
    [['--short'], ['--default', 'side']],
    [HEAD, ['--verify'], HEAD],
    [HEAD, ['--short']],
    [['--exclude-hidden', 'fetch'], ['--all'], ['--exclude-hidden', 'receive'], ['--branches']],
    [['--exclude-hidden', 'fetch'], ['--glob', 'refs/*'], ['--exclude-hidden', 'receive']],
    [['--exclude-hidden', 'fetch'], ['--glob', 'refs/*'], ['--branches']],
    [['--exclude-hidden', 'fetch'], ['--bisect'], ['--branches']],
    [['--exclude-hidden', 'fetch'], ['--tags']],
    [['--exclude-hidden', 'fetch'], ['--remotes'], HEAD],
    [['--exclude-hidden', 'fetch'], HEAD, ['--branches']],
    [['--branches'], ['--exclude-hidden', 'fetch'], ['--exclude-hidden', 'fetch']],
    [['--exclude-hidden', 'fetch'], ['--'], operand('--branches')],
    [operand(''), ['--verify']],
    [HEAD, operand('')],
    [['--default', ''], ['--verify']],
    [['--default', '--'], operand('nope')],
    [['--prefix', 'sub/'], ['--'], operand('b')],
    [['--revs-only'], operand('')],
    [operand(''), ['--revs-only']],
    [['--flags'], HEAD, operand('')],
    [operand(''), ['--flags']],
    [['--prefix', 'sub/'], operand('')],
    [operand(''), ['--prefix', 'sub/']],
    [['--revs-only'], operand(''), ['--']],
    [['--revs-only'], ['--default', '--'], operand('')],
    [['--flags'], ['-n', '--'], operand('')],
    [['--revs-only'], ['--verify'], operand('')],
    [['--no-revs'], operand('')],
    [['--resolve-git-dir', 'nope']],
    [['--resolve-git-dir', 'nope'], ['--verify']],
    [['--help-all']],
    [['--help-all'], HEAD],
    [['--verify'], HEAD, ['--short']],
    [['--verify'], HEAD, ['--short', '8']],
    [['--short'], HEAD, ['--verify']],
    [HEAD, ['--verify'], operand('side'), ['--short']],
    [['--verify'], operand('HEAD..side')],
    [['--short'], operand('HEAD..side')],
    [['--verify'], operand('HEAD^@')],
    [['--verify'], operand('HEAD:x..y')],
    [['--verify'], operand(':/b..c')],
    [['--verify'], operand('HEAD:x..y'), HEAD],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^!')],
    [['--verify'], ['--no-revs'], ['--default', 'HEAD'], operand('HEAD..side')],
    [['--verify'], ['--default', 'HEAD'], ['--all']],
    [['--verify'], ['--default', 'HEAD'], ['--branches']],
    [['--verify'], ['--default', 'HEAD'], ['--tags']],
    [['--verify'], ['--default', 'HEAD'], ['--glob', 'refs/heads/*']],
    [['--verify'], ['--default', 'HEAD'], ['--disambiguate', '8']],
    [['--verify'], ['--default', 'HEAD'], ['--bisect']],
    [['--verify'], ['--no-revs'], ['--default', 'HEAD'], ['--all']],
    [['--verify'], ['--all'], ['--default', 'HEAD']],
    [['--default', 'HEAD'], ['--verify'], ['--all']],
    [['--revs-only'], ['-n', '--'], ['-n', '5'], operand('')],
    [['--prefix', '--'], ['--prefix', 'sub/'], operand('')],
    [['--revs-only'], ['--default', '--'], ['--default', 'HEAD'], operand('')],
    [['--flags'], ['--default', '--'], ['--default', 'HEAD'], operand('')],
    [['--revs-only'], ['--git-path', '--'], ['--git-path', 'x'], operand('')],
    [['--resolve-git-dir', '--'], ['--resolve-git-dir', '.git']],
    [['--default', 'HEAD'], ['--default', '--']],
    [operand('^'), ['--']],
    [['--verify'], operand('^')],
    [['--verify'], ['--default', 'HEAD'], operand('^')],
    [operand('^')],
    [['--prefix', ''], operand('')],
    [['--prefix', ''], HEAD],
    [['--verify'], ['--default', '--']],
    [['--verify'], ['--default', '--'], HEAD],
    [['--verify'], ['--default', 'HEAD'], ['--']],
    [['--verify'], ['--default', 'HEAD'], ['--'], operand('a')],
    [['--verify'], ['--default', 'HEAD'], HEAD, ['--']],
    [['--verify'], ['--no-revs'], ['--default', 'HEAD'], ['--']],
    [['--verify'], ['--no-revs'], ['--default', 'HEAD'], ['--'], operand('a')],
    [['--verify'], ['--no-revs'], ['--default', 'HEAD'], HEAD, ['--'], operand('a')],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^!'), ['--no-revs']],
    [['--verify'], ['--default', 'HEAD'], ['--no-revs'], operand('HEAD^!')],
    [['--verify'], ['--no-revs'], ['--default', 'HEAD'], operand('HEAD^!')],
    [['--verify'], operand('HEAD^!'), ['--default', 'HEAD']],
    [['--verify'], operand('HEAD^!'), ['--default', 'HEAD'], HEAD],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^@junk')],
    [['--verify'], ['--default', 'HEAD'], operand('side^!x')],
    [['--verify'], ['--default', 'HEAD'], operand('side^-1')],
    [['--verify'], ['--default', 'HEAD'], operand('side^-0')],
    [['--verify'], ['--default', 'HEAD'], operand('side^-x')],
    [['--verify'], ['--default', 'HEAD'], operand('..')],
    [['--verify'], operand('HEAD^@junk'), HEAD],
    [['--verify'], operand('^@')],
    [['--verify'], ['--default', 'HEAD'], operand('^@')],
    [['--verify'], operand('^@'), HEAD],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^-4294967297')],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^-4294967296')],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^--1')],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^--4294967295')],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^-+1')],
    [['--short'], ['--default', 'HEAD'], ['--']],
    [['--verify'], ['--default', 'HEAD'], operand('side^@')],
    [['--verify'], ['--default', 'HEAD'], operand('side^@'), ['--']],
    [['--verify'], ['--default', 'HEAD'], operand('HEAD^@')],
    [['--verify'], operand('side^@')],
    [['--revs-only'], operand('^'), ['--default', '--']],
    [['--revs-only'], operand('^'), ['--prefix', '--']],
    [['--revs-only'], operand('^'), ['--git-path', '--']],
    [['--revs-only'], operand('^'), ['-n', '--']],
    [['--revs-only'], operand('^'), ['--resolve-git-dir', '--']],
    [['--revs-only'], operand('^'), ['--default', 'HEAD']],
    [['--revs-only'], operand(''), ['--prefix', 'sub/']],
    [['--revs-only'], operand(''), ['--flags']],
    [['--flags'], operand(''), ['--revs-only']],
    [['--revs-only'], operand(''), ['--short']],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one SHA-1 repository with two commits on main (the second adds a, sub/b and x..y, tagged v1) and a branch side at the first commit; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.tokens.some(untyped))) {
    const family = `${row.restricted ?? ''}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/rev-parse-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'rev-parse'>[]> = [CheckedCommandArguments<'rev-parse', A, { integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern' }>] extends [never] ? false : true;\nexport type NativeRevParseClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid && !row.restricted} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/rev-parse-closure-corpus.json', root), fixture],
    [new URL('test/types/rev-parse-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent rev-parse closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
