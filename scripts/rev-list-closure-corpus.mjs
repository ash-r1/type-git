// Independent native oracle for the rev-list completion closure
// (docs/design/audit-completion.md). cmd_rev_list scans the raw argv before setup_revisions
// (-z, --exclude-promisor-objects and --missing=<action>, wherever they appear), lets
// setup_revisions consume the revision and diff options, and then walks the leftovers in its own
// loop. Every single word of a fixed vocabulary runs with each operand shape, and every ordered
// pair of distinct words runs with zero to two revisions. Fixed sequences place the raw-scanned
// words after "--" and as separate option values. Cases run in one repository with two commits
// and no bitmap. Outcomes decided by object resolution or by the bitmap are recorded as
// delegated. The corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/rev-list-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-rev-list-closure-'));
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
const serialize = (tokens) =>
  tokens.flatMap((token) => {
    if (!Array.isArray(token)) return [token.operand];
    if (token.length === 1) return token;
    // -I, -O, -n and --default take a separate value word; long options join theirs with "=".
    return ['-I', '-O', '-n', '--default'].includes(token[0]) ? [token[0], String(token[1])] : [`${token[0]}=${token[1]}`];
  });
/** Refusals decided by argv in Git 2.55.0, labeled by obligation. */
const RULES = [
  [/^usage: git rev-list /, 'usage'],
  [/^fatal: -z option used with unsupported option$/, 'nul-output'],
  [/^fatal: options '--exclude_promisor_objects' and '--missing' cannot be used together$/, 'missing-promisor'],
  [/^fatal: invalid value for '--disk-usage=<format>': /, 'disk-usage'],
  [/^fatal: rev-list does not support display of notes$/, 'notes'],
  [/^fatal: marked counting and '--objects' cannot be used together$/, 'marked-count'],
  [/^fatal: empty string is not a valid pathspec\./, 'empty-pathspec'],
  [/^fatal: options '--[a-z-]+' and '--[a-z-]+' cannot be used together$/, 'revision-options'],
  [/^error: (switch `[IO]' requires a value|bad --default argument)$/, 'detached-dashdash'],
  [/^fatal: invalid filter-spec '/, 'object-filter'],
  [/^fatal: unknown date format /, 'date-values'],
  [/^fatal: ambiguous argument '': unknown revision or path not in the working tree\.$/, 'empty-operand'],
];
/** Refusals decided by object resolution or the bitmap, recorded but not compared with the builder. */
const DELEGATED = [
  [/^fatal: (ambiguous argument|bad revision) /, 'revisions'],
  [/^fatal: your current branch appears to be broken$/, 'revisions'],
  [/^fatal: failed to load bitmap indexes$/, 'bitmap'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--'],
  ['--header'],
  ['--timestamp'],
  ['--bisect'],
  ['--bisect-all'],
  ['--bisect-vars'],
  ['--use-bitmap-index'],
  ['--test-bitmap'],
  ['--progress', 'x'],
  ['--filter-provided-objects'],
  ['--filter-print-omitted'],
  ['--exclude-promisor-objects'],
  ['--missing', 'print'],
  ['--missing', 'error'],
  ['--missing', 'bogus'],
  ['--object-names'],
  ['--no-object-names'],
  ['--commit-header'],
  ['--no-commit-header'],
  ['--disk-usage'],
  ['--disk-usage', 'human'],
  ['--disk-usage', 'bogus'],
  ['-z'],
  ['--notes'],
  ['--no-notes'],
  ['--objects'],
  ['--objects-edge'],
  ['--verify-objects'],
  ['--count'],
  ['--left-right'],
  ['--cherry-mark'],
  ['--graph'],
  ['--all'],
  ['--stdin'],
  ['-p'],
  ['--pretty', 'oneline'],
  ['--format', '%H'],
  ['--reverse'],
  ['-O', '-z'],
  ['-I', '--exclude-promisor-objects'],
  ['--default', '--missing=print'],
];
const HEAD = operand('HEAD');
/** Words the raw pre-scan reads as options wherever they appear. */
const RAW = ['-z', '--exclude-promisor-objects', ...['error', 'allow-any', 'print', 'print-info', 'allow-promisor'].map((action) => `--missing=${action}`)];
/** type-git refuses raw-scanned words as paths and detached values, and checks words after --test-bitmap (restrictions). */
function restricted(tokens) {
  const after = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--');
  const paths = after < 0 ? [] : tokens.slice(after + 1).map((token) => token.operand);
  const detached = tokens
    .filter((token) => Array.isArray(token) && token.length === 2 && ['-I', '-O', '--default'].includes(token[0]))
    .map((token) => token[1]);
  // Without a bitmap Git dies at --test-bitmap; with one it exits there. The builder still checks
  // a later -h, --help-all or --disk-usage value wherever it appears.
  const bitmap = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--test-bitmap');
  const tail = bitmap < 0 ? [] : tokens.slice(bitmap + 1);
  if (tokens.some((token) => Array.isArray(token) && token[0] === '--git-completion-helper')) return 'completion-helper';
  if (tokens.some((token) => Array.isArray(token) && token[0] === '--end-of-options')) return 'end-of-options';
  if (
    tail.some(
      (token) =>
        Array.isArray(token) &&
        (['-h', '--help-all'].includes(token[0]) || (token[0] === '--disk-usage' && token[1] === 'bogus')),
    )
  ) {
    return 'test-bitmap-tail';
  }
  return (
    paths.some((path) => RAW.includes(path)) ||
    detached.some((value) => value === '-z' || value === '--exclude-promisor-objects' || value.startsWith('--missing='))
  )
    ? 'raw-scan'
    : undefined;
}
const OPERANDS = [
  [],
  [HEAD],
  [HEAD, operand('side')],
  [operand('')],
  [operand('nope')],
  [HEAD, ['--'], operand('a')],
  [HEAD, ['--'], operand('')],
  [HEAD, ['--'], operand('-z')],
  [HEAD, ['--'], operand('--missing=allow-any')],
  [HEAD, ['--'], operand('--exclude-promisor-objects')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== 'git version 2.55.0') throw new Error('The oracle requires Git 2.55.0');
  await mkdir(directory);
  await writeFile(join(directory, 'a'), 'a\n');
  for (const args of [
    ['init', '-q', '-b', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'a'],
    ['branch', 'side'],
    ['add', 'a'],
    ['commit', '-q', '-m', 'b'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  const record = (tokens) => {
    const argv = ['rev-list', ...serialize(tokens)];
    const key = JSON.stringify(tokens);
    if (seen.has(key)) return;
    seen.add(key);
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // -h and --help-all as the only word print usage on stdout; other usage goes to stderr.
    const help = result.status === 129 && /^usage: git rev-list /.test(result.stdout);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const site = refused ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // An unresolvable revision dies in setup_revisions before rev-list's own checks; the same
    // words with HEAD show whether an argv-decided refusal is masked.
    let masked;
    if (delegated === 'revisions' && tokens.some((token) => token.operand === 'nope')) {
      const alternative = git(['rev-list', ...serialize(tokens.map((token) => (token.operand === 'nope' ? HEAD : token)))]);
      const line = alternative.stderr.split('\n').find((text) => /^(fatal|error|usage):/.test(text)) ?? '';
      if (alternative.status >= 128 && !/^usage: git rev-list /.test(alternative.stdout)) {
        masked = RULES.find(([pattern]) => pattern.test(line))?.[1];
        if (masked === undefined && !DELEGATED.some(([pattern]) => pattern.test(line))) unexpected.push(`masked ${JSON.stringify(argv)}: ${line}`);
      }
    }
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'rev-list',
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
  // Raw-scanned words in every position the typed API can place them.
  for (const tokens of [
    [HEAD, ['--graph'], ['--'], operand('-z')],
    [HEAD, ['--count'], ['--'], operand('-z')],
    [['-O', '-z'], ['--graph'], HEAD],
    [['-I', '-z'], ['--header'], HEAD],
    [['--default', '-z'], ['--timestamp']],
    [['--default', 'HEAD'], ['-z']],
    [['--default', 'HEAD'], ['-z'], ['--bisect']],
    [['--exclude-promisor-objects'], ['--missing', 'print'], ['--missing', 'error'], HEAD],
    [['--exclude-promisor-objects'], ['--missing', 'error'], ['--missing', 'print'], HEAD],
    [['--exclude-promisor-objects'], ['--missing', 'print'], ['--missing', 'bogus'], HEAD],
    [['--missing', 'allow-promisor'], HEAD, ['--'], operand('--exclude-promisor-objects')],
    [['--missing', 'print-info'], ['-O', '--exclude-promisor-objects'], HEAD],
    [['--exclude-promisor-objects'], ['-O', '--missing=print'], HEAD],
    [['--exclude-promisor-objects'], ['-O', '--missing=bogus'], HEAD],
    [['--exclude-promisor-objects'], ['-O', '--missing=error'], HEAD],
    [['--exclude-promisor-objects'], HEAD, ['--'], operand('--missing=print'), operand('--missing=error')],
    [['--exclude-promisor-objects'], HEAD, ['--'], operand('--missing=error'), operand('--missing=print')],
    [['--exclude-promisor-objects'], HEAD, ['--'], operand('--missing=')],
    [['--grep', '-z'], ['--graph'], HEAD],
    [['--author', '--exclude-promisor-objects'], ['--missing', 'print'], HEAD],
    [['--test-bitmap'], ['-z'], ['--graph'], HEAD],
    [['--test-bitmap'], ['--exclude-promisor-objects'], ['--missing', 'print'], HEAD],
    [['--count'], ['--objects'], ['--cherry-mark'], HEAD],
    [['--count'], ['--objects-edge'], ['--left-right'], HEAD],
    [['--count'], ['--verify-objects'], ['--left-right'], HEAD],
    [['--count'], ['--left-right'], HEAD],
    [['--objects'], ['--left-right'], HEAD],
    [['--notes'], ['--no-notes'], HEAD],
    [['--no-notes'], ['--notes'], HEAD],
    [['--pretty', 'oneline'], ['--no-commit-header'], ['-z'], HEAD],
    [['-z'], ['--objects'], ['--count'], HEAD],
    [['--stdin'], ['-z']],
    [['--all'], ['-z'], ['--timestamp']],
    [['-O', '--'], HEAD],
    [['-I', '--'], HEAD],
    [['--default', '--']],
    [HEAD, ['-O', '--']],
    [['-O', '--missing=bogus'], ['--exclude-promisor-objects'], HEAD],
    [['-h']],
    [['--help-all']],
    [['-h'], ['--help-all']],
    [['--help-all'], HEAD],
    [['--git-completion-helper']],
    [['--end-of-options'], HEAD],
    [['--git-completion-helper'], HEAD],
    [['--head'], HEAD],
    [['--objec'], HEAD],
    [['--disk'], HEAD],
    [['--no-header'], HEAD],
    [['--count=1'], HEAD],
    [['--date', 'iso'], ['--pretty', 'oneline'], HEAD],
    [['--date', 'format:%Y'], ['--format', '%ad'], HEAD],
    [['--date', 'bogus'], HEAD],
    [['--filter', 'blob:none'], ['--objects'], HEAD],
    [['--filter', 'bogus'], ['--objects'], HEAD],
    [['--max-count', 1], HEAD],
    [['-n', 1], HEAD],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        'Git 2.55.0; one repository with two commits on main (the second adds file a), a branch side at the first commit and no bitmap; no global or system configuration; empty file-backed stdin',
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows are not argument types.
  const typeRows = [];
  const taken = new Map();
  // Unknown spellings and values outside the typed vocabulary are not argument types.
  const untyped = ['--disk-usage:bogus', '--date:bogus', '--filter:bogus'];
  const typable = (row) =>
    !row.tokens.some((token) => Array.isArray(token) && (untyped.includes(`${token[0]}:${token[1]}`) || ['--git-completion-helper', '--end-of-options'].includes(token[0]) || ['--head', '--objec', '--disk', '--no-header', '--count=1'].includes(token[0])));
  for (const row of cases.filter((candidate) => !candidate.delegated && typable(candidate))) {
    const family = `${row.restricted ?? ''}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/rev-list-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'rev-list'>[]> = [CheckedCommandArguments<'rev-list', A, ${profile}>] extends [never] ? false : true;\nexport type NativeRevListClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid && !row.restricted} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/rev-list-closure-corpus.json', root), fixture],
    [new URL('test/types/rev-list-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent rev-list closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
