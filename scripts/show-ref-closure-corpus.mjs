// Independent native oracle for the show-ref completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_show_ref and its mode
// handlers is exercised by each single word of a fixed vocabulary with each operand shape, and by
// every ordered pair of distinct words with no operand and one reference. Cases run in one
// repository with a branch main and a tag v1; stdin is empty. Outcomes decided by the refs are
// recorded as delegated. The corpus witnesses the closure's mappings; it is not a completeness
// argument.
//
//   node scripts/show-ref-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-show-ref-closure-')));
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
/** Option values attach: long values with '=', short optional values directly. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}${token[0].startsWith('--') ? '=' : ''}${token[1]}`],
  );
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^fatal: options '--[a-z-]+' and '--[a-z-]+' cannot be used together$/, 'modes'],
  [/^fatal: --verify requires a reference$/, 'verify-arity'],
  [/^fatal: --exists requires (a|exactly one) reference$/, 'exists-arity'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/**
 * cmd_show_ref__verify reads a name only when it starts with refs/ or passes refname_is_safe
 * (ASCII capitals and underscores elsewhere), and refs_read_ref finds nothing for a name that
 * fails check_refname_format with REFNAME_ALLOW_ONELEVEL. The format is checked independently
 * with git check-ref-format; the refname_is_safe half restates refs.c.
 */
const verifiable = (name) =>
  (name.startsWith('refs/') || /^[A-Z_]+$/.test(name)) &&
  git(['check-ref-format', '--allow-onelevel', name], base).status === 0;
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['--head'],
  ['--no-head'],
  ['--tags'],
  ['--no-tags'],
  ['--branches'],
  ['--heads'],
  ['--no-branches'],
  ['--verify'],
  ['--no-verify'],
  ['--exists'],
  ['--no-exists'],
  ['-d'],
  ['--dereference'],
  ['-s'],
  ['--hash'],
  ['--hash', '3'],
  ['-s', '0'],
  ['--hash', 'x'],
  ['--abbrev'],
  ['--abbrev', '5'],
  ['--abbrev', '100'],
  ['--no-abbrev'],
  ['-q'],
  ['--quiet'],
  ['--no-quiet'],
  ['--exclude-existing'],
  ['--exclude-existing', 'refs/'],
  ['--no-exclude-existing'],
  ['--verify=1'],
];
const OPERANDS = [
  [],
  [operand('refs/heads/main')],
  [operand('HEAD')],
  [operand('main')],
  [operand('')],
  [operand('refs/heads/a..b')],
  [operand('FOO_BAR')],
  [operand('refs/heads/nope')],
  [operand('refs/heads')],
  [operand('main'), operand('v1')],
  [operand('refs/heads/main'), operand('refs/tags/v1')],
  [operand('refs/heads/main'), operand('main')],
  [['--'], operand('-x')],
  [operand('FOO-BAR')],
  [operand('A.B')],
  [operand('FETCH_HEAD')],
  [operand('refs/heads/@')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory);
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'a'],
    ['tag', '-a', '-m', 'v1', 'v1'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['show-ref', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 2, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Help prints usage on stdout. Exits 1 and 2 are answers (no match, quiet verify failure,
    // missing reference) unless --exists reports a failed lookup.
    const help = (result.status === 0 || result.status === 129) && /^usage: git show-ref /.test(result.stdout);
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const refused = (result.status >= 128 && !help) || /^error: failed to look up reference/.test(diagnostic);
    const invalid = diagnostic.match(/^fatal: '(.*)' - not a valid ref$/)?.[1];
    const site = refused
      ? invalid !== undefined
        ? verifiable(invalid)
          ? undefined
          : 'verify-name'
        : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]
      : undefined;
    const delegated = refused && site === undefined && invalid !== undefined ? 'refs' : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'show-ref',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // unknown words are not paired and -- only ends the options before an operand.
  const unknown = ['--no-exclude-existing', '--verify=1', '--git-completion-helper-all'];
  const paired = WORDS.filter((word) => !unknown.includes(word[0]) && !(word[0] === '--hash' && word[1] === 'x'));
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Quiet counts, options after operands, and verify with a name that is checked first.
  for (const tokens of [
    [['-q'], ['--no-quiet'], ['--verify'], operand('main')],
    [['--no-quiet'], ['-q'], ['--verify'], operand('main')],
    [['-q'], ['-q'], ['--verify'], operand('main'), operand('HEAD')],
    [operand('main'), ['--verify']],
    [operand('HEAD'), ['--verify'], ['-q']],
    [['--verify'], operand('refs/heads/main'), operand('main')],
    [['--verify'], ['--no-verify'], ['--exists'], operand('main')],
    [['--exists'], ['--no-exists'], ['--verify'], operand('HEAD')],
    [['-q'], ['--verify'], operand('HEAD'), operand('main')],
    [['-q'], ['--verify'], operand('HEAD'), operand('main'), operand('refs/heads/main')],
    [['--verify'], operand('main'), ['-q'], ['--no-quiet']],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository with one commit on main and an annotated tag v1, files ref storage; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows, unknown spellings and the runtime-only verify-name and
  // abbreviation grammars are not compared at compile time.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !['parse-options', 'verify-name'].includes(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/show-ref-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'show-ref'>[]> = [CheckedCommandArguments<'show-ref', A, ${profile}>] extends [never] ? false : true;\nexport type NativeShowRefClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/show-ref-closure-corpus.json', root), fixture],
    [new URL('test/types/show-ref-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent show-ref closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
