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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-rev-list-closure-')));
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
/** Refusals decided by argv in the pinned Git baseline, labeled by obligation. */
const RULES = [
  [/^usage: git rev-list /, 'usage'],
  [/^fatal: -z option used with unsupported option$/, 'nul-output'],
  [/^fatal: options '--exclude_promisor_objects' and '--missing' cannot be used together$/, 'missing-promisor'],
  [/^fatal: invalid value for '--disk-usage=<format>': /, 'disk-usage'],
  [/^fatal: rev-list does not support display of notes$/, 'notes'],
  [/^fatal: marked counting and '--objects' cannot be used together$/, 'marked-count'],
  [/^fatal: empty string is not a valid pathspec\./, 'empty-pathspec'],
  [/^fatal: --missing-only requires --missing=print or --missing=print-info$/, 'missing-only'],
  [/^fatal: options '--missing-only' and '--(count|disk-usage)' cannot be used together$/, 'missing-only'],
  [/^fatal: options '--[a-z-]+' and '--[a-z-]+' cannot be used together$/, 'revision-options'],
  [/^error: (switch `[IO]' requires a value|bad --default argument)$/, 'detached-dashdash'],
  [/^fatal: invalid filter-spec '/, 'object-filter'],
  [/^fatal: unknown date format /, 'date-values'],
  [/^fatal: ambiguous argument '': unknown revision or path not in the working tree\.$/, 'empty-operand'],
  [/^fatal: bad revision ''$/, 'empty-operand'],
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
  ['--missing', 'print-info'],
  ['--missing-only'],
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
  ['-I', '--missing-only'],
  ['--default', '--missing=print'],
  ['--ignore-missing'],
];
const HEAD = operand('HEAD');
/** Words the raw pre-scan reads as options wherever they appear. */
const RAW = ['-z', '--exclude-promisor-objects', '--missing-only', ...['error', 'allow-any', 'print', 'print-info', 'allow-promisor'].map((action) => `--missing=${action}`)];
/** type-git refuses raw-scanned words as paths and detached values, and checks words after --test-bitmap (restrictions). */
function restricted(tokens) {
  const after = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--');
  const paths = after < 0 ? [] : tokens.slice(after + 1).map((token) => token.operand);
  const detached = tokens
    .filter((token) => Array.isArray(token) && token.length === 2 && ['-I', '-O', '--default'].includes(token[0]))
    .map((token) => token[1]);
  // Without a bitmap Git dies at --test-bitmap; with one it exits there. The builder still checks
  // a later --help-all or --disk-usage value wherever it appears.
  const bitmap = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--test-bitmap');
  const tail = bitmap < 0 ? [] : tokens.slice(bitmap + 1);
  if (tokens.some((token) => Array.isArray(token) && token[0] === '--git-completion-helper')) return 'completion-helper';
  if (tokens.some((token) => Array.isArray(token) && token[0] === '--end-of-options')) return 'end-of-options';
  if (
    tail.some(
      (token) =>
        Array.isArray(token) &&
        (token[0] === '--help-all' || (token[0] === '--disk-usage' && token[1] === 'bogus')),
    )
  ) {
    return 'test-bitmap-tail';
  }
  // A help word exits in the rev-list loop at its position; the builder still checks a later
  // --disk-usage value.
  const help = tokens.findIndex((token) => Array.isArray(token) && ['-h', '--help'].includes(token[0]));
  if (help >= 0 && tokens.slice(help + 1).some((token) => Array.isArray(token) && token[0] === '--disk-usage' && token[1] === 'bogus')) {
    return 'help-tail';
  }
  return (
    paths.some((path) => RAW.includes(path)) ||
    detached.some((value) => value === '-z' || value === '--exclude-promisor-objects' || value === '--missing-only' || value.startsWith('--missing='))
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
  [HEAD, ['--'], operand('--missing-only')],
];

/**
 * -h, --help-all or -h alone print usage on stdout; -h or --help beside other words is a help
 * request too: Git leaves it over and prints usage on stderr (exit 129), and the typed API passes
 * it through like any help word. --help-all beside other words stays a refusal.
 */
function classify(tokens, result) {
  const usage = result.status === 129 && /^usage: git rev-list /.test(result.stderr);
  const helpWord = tokens.some((token) => Array.isArray(token) && ['-h', '--help'].includes(token[0]));
  const fullHelp = tokens.some((token) => Array.isArray(token) && token[0] === '--help-all');
  const help =
    // A sole help word prints usage on stdout: exit 0 from Git 2.56, 129 before.
    ([0, 129].includes(result.status) && /^usage: git rev-list /.test(result.stdout)) ||
    (usage && helpWord && !fullHelp);
  const refused = result.status >= 128 && !help;
  const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
  const emptyDefault =
    /^fatal: your current branch appears to be broken$/.test(diagnostic) &&
    tokens.some((token) => Array.isArray(token) && token[0] === '--default' && token[1] === '');
  // With --stdin the revisions come from the input, which is empty here.
  const stdin = tokens.some((token) => Array.isArray(token) && token[0] === '--stdin');
  if (refused && emptyDefault && stdin) return { help, refused, diagnostic, site: undefined, delegated: 'stdin-input' };
  const site = refused ? (emptyDefault ? 'empty-default' : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]) : undefined;
  const delegated =
    refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
  return { help, refused, diagnostic, site, delegated };
}

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory);
  await writeFile(join(directory, 'a'), 'a\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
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
    const { help, refused, diagnostic, site, delegated } = classify(tokens, result);
    // A failed resolution (an unknown revision or --default name) dies in setup_revisions before
    // rev-list's own checks; the same words with HEAD show whether an argv-decided refusal is masked.
    let masked;
    if (delegated === 'revisions') {
      const resolvable = tokens.map((token) =>
        token.operand === 'nope'
          ? HEAD
          : Array.isArray(token) && token[0] === '--default' && token[1] !== ''
            ? ['--default', 'HEAD']
            : token,
      );
      const other = classify(resolvable, git(['rev-list', ...serialize(resolvable)]));
      if (other.refused) {
        masked = other.site;
        if (masked === undefined && other.delegated === undefined) unexpected.push(`masked ${JSON.stringify(argv)}: ${other.diagnostic}`);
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
    // Git 2.56: --missing-only needs a final recognized print or print-info action (raw pre-scan)
    // and refuses --count and --disk-usage after the rev-list loop.
    [['--missing', 'print'], ['--missing-only'], ['--missing', 'bogus'], HEAD],
    [['--missing', 'print'], ['--missing-only'], ['--missing', 'error'], HEAD],
    [['--missing', 'error'], ['--missing-only'], ['--missing', 'print-info'], HEAD],
    [['--missing-only'], ['--missing', 'allow-any'], HEAD],
    [['--missing-only'], ['--missing', 'allow-promisor'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--objects'], HEAD],
    [['--missing-only'], ['--missing', 'print-info'], ['--objects'], ['-z'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--count'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--disk-usage'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--disk-usage', 'human'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--count'], ['-h'], HEAD],
    [['--missing-only'], ['-h'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--count'], ['--test-bitmap'], HEAD],
    [['--missing-only'], ['--missing', 'print'], ['--exclude-promisor-objects'], HEAD],
    [['--missing', 'print'], ['-O', '--missing-only'], HEAD],
    [['--missing', 'print'], HEAD, ['--'], operand('--missing-only')],
    [['--missing', 'error'], ['--grep', '--missing-only'], HEAD],
    [['-h']],
    [['--help-all']],
    [['-h'], ['--help-all']],
    [['--help-all'], HEAD],
    [['--git-completion-helper']],
    [['--end-of-options'], HEAD],
    [HEAD, ['--help']],
    [['--count'], ['--help'], HEAD],
    [['--exclude-promisor-objects'], ['--missing', 'print'], ['-h']],
    [['-h'], ['--disk-usage', 'bogus'], HEAD],
    [['--disk-usage', 'bogus'], ['-h'], HEAD],
    [['-h'], ['--graph'], ['--reverse'], HEAD],
    [operand(''), ['--'], operand('a')],
    [operand(''), ['--ignore-missing']],
    [HEAD, operand(''), ['--ignore-missing']],
    [['--ignore-missing'], operand(''), ['--']],
    [['--ignore-missing'], ['--'], operand('')],
    [['--ignore-missing'], operand(''), operand('nope')],
    [['--ignore-missing'], operand(''), HEAD, ['--ignore-missing']],
    [operand(''), ['--ignore-missing'], ['--ignore-missing']],
    [['--default', 'nope'], ['-z'], ['--graph']],
    [['--default', '']],
    [['--default', ''], ['--count']],
    [['--default', ''], ['--objects']],
    [['--default', ''], ['--all']],
    [['--default', ''], ['--glob', 'nomatch']],
    [['--default', ''], ['--bisect']],
    [['--default', ''], HEAD],
    [['--default', ''], ['--stdin']],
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
        `Git ${baseline}; one repository with two commits on main (the second adds file a), a branch side at the first commit and no bitmap; no global or system configuration; empty file-backed stdin`,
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
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent rev-list closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
