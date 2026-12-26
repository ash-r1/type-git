// Independent native oracle for the blame completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of cmd_blame and setup_scoreboard is exercised by every single
// word and every ordered pair of distinct items of a fixed vocabulary (an item is never paired
// with itself), with each operand shape. Outcomes that Git decides from refs, objects, history,
// file content or the file system are recorded as delegated. The corpus witnesses the closure's
// mappings; it is not a completeness argument.
//
//   node scripts/blame-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-blame-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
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
 * Spell tokens without importing production serialization: long values attach with '=', the
 * optional -C and -M scores attach, and other short option values follow as their own word.
 */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : token[0] === '-C' || token[0] === '-M'
            ? [`${token[0]}${token[1]}`]
            : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^fatal: Cannot stat '': /, 'empty-contents'],
  [/^fatal: --progress can't be used with --incremental or porcelain formats$/, 'progress'],
  // usage() for an -L value prints only the synopsis; usage_with_options lists the options too.
  [/^usage: git blame /, 'usage'],
  [/^fatal: cannot find revision {2}to ignore$/, 'ignore-rev'],
  [/^fatal: reading graft file '' failed: /, 'revs-file'],
  [/^fatal: no such path '' in /, 'empty-path'],
  [/^fatal: no such path {2}in /, 'empty-path'],
  [/^fatal: Cannot lstat '': /, 'empty-path'],
  [/^fatal: --contents and --reverse do not blend well\.$/, 'contents-reverse'],
  [/^fatal: -L invalid line number: /, 'line-range'],
  [/^fatal: -L invalid empty range$/, 'line-range'],
  [/^error: option diff-algorithm accepts /, 'diff-algorithm'],
  [/^fatal: unknown date format /, 'revision-options'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean|ambiguous option) /, 'parse-options'],
];
/** Outcomes decided from refs, objects, history, file content or the file system. */
const DELEGATED = [
  /^fatal: No commit to dig up from\?$/,
  /^fatal: More than one commit to dig (up )?from,? /,
  /^fatal: bad revision '/,
  /^fatal: no such path '.+' in /,
  /^fatal: file .* has only \d+ lines?$/,
  /^fatal: -L parameter '.*' starting at line \d+: [Nn]o match$/,
  /^fatal: --reverse and --first-parent together require specified latest commit$/,
  /^fatal: --reverse --first-parent together require range along first-parent chain$/,
  /^fatal: reading graft file '.+' failed: /,
  /^fatal: Cannot stat '.+': /,
  /^fatal: cannot find revision .+ to ignore$/,
  /^fatal: could not open object name list: /,
];
/** Revision options that add pending commits from refs. */
const REF_OPTIONS = new Set(['--all', '--branches', '--tags', '--remotes', '--glob', '--reflog', '--bisect', '--alternate-refs', '--indexed-objects']);
const WORDS = [
  ['--incremental'],
  ['-p'],
  ['--line-porcelain'],
  ['--no-line-porcelain'],
  ['--progress'],
  ['--no-progress'],
  ['-s'],
  ['--abbrev', '0'],
  ['--ignore-rev', 'HEAD'],
  ['--ignore-rev', ''],
  ['--ignore-revs-file', ''],
  ['--ignore-revs-file', '../missing'],
  ['-S', '../revs'],
  ['-S', ''],
  ['--contents', '../contents'],
  ['--contents', ''],
  ['-C'],
  ['-C', '50'],
  ['-M', 'x'],
  ['-L', '1,1'],
  ['-L', '0'],
  ['-L', ''],
  ['-L', ':x'],
  ['-L', '3'],
  ['-L', '1,+0'],
  ['--reverse'],
  ['--first-parent'],
  ['--date', 'iso'],
  ['--date', 'bogus'],
  ['--all'],
  ['--not'],
  ['--glob', 'x'],
  ['--exclude', 'x'],
  ['--no-walk'],
  ['--diff-algorithm', 'histogram'],
  ['--diff-algorithm', 'bogus'],
  ['--minimal'],
  ['--color-lines'],
  ['--root'],
  ['-w'],
];
const LINE_RANGES = ['x', ',', '1,', ',1', '1,x', '1,,', '/', '/a', '/one/', '^/one/', '/one/,/two/', ':a', ':', ' 1', '1 ', '+1', '-1', '1,+1', '1,-1', '1,-0', '1,+0', '2,1', '0x1', '1e1', '08', '99', '1,99', '-0', '^', '^,2', '^,', '^x', '^1', '1,^2', ':a:', '^:a'];
const OPERANDS = [
  [],
  [operand('file')],
  [operand('HEAD'), operand('file')],
  [operand('file'), operand('HEAD')],
  [['--'], operand('file')],
  [operand('HEAD'), ['--'], operand('file')],
  [['--'], operand('file'), operand('HEAD')],
  [['--'], operand('file'), operand('HEAD'), operand('x')],
  [operand('')],
  [operand(''), operand('file')],
  [['--'], operand('file'), operand('')],
  [operand('HEAD'), ['--'], operand('')],
  [operand('HEAD'), operand('HEAD'), ['--'], operand('file')],
  [operand('HEAD~1..HEAD'), ['--'], operand('file')],
  [operand('HEAD~1'), ['--'], operand('file')],
  [operand('^HEAD~1'), ['--'], operand('file')],
];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  await writeFile(join(base, 'revs'), '');
  await writeFile(join(base, 'contents'), 'x\n');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'one']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  await writeFile(join(directory, 'file'), 'one\ntwo\n');
  for (const args of [['commit', '-qam', 'two'], ['tag', '-a', '-m', 'v1', 'v1']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['blame', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    // With --reverse and only the path, nothing is pending whatever the repository holds; with
    // revisions or ref options the pending set depends on refs and history.
    const reverseStart =
      /^fatal: No commit to dig up from\?$/.test(diagnostic) &&
      tokens.filter((token) => !Array.isArray(token)).length === 1 &&
      !tokens.some((token) => Array.isArray(token) && REF_OPTIONS.has(token[0]));
    const matched =
      result.status !== 0
        ? reverseStart
          ? 'reverse-start'
          : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]
        : undefined;
    const site =
      matched === 'usage' ? (/\n {4}<rev-opts> are documented/.test(result.stderr) ? 'operand-shape' : 'line-range-syntax') : matched;
    const delegated =
      result.status !== 0 && site === undefined && DELEGATED.some((pattern) => pattern.test(diagnostic));
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command: 'blame', tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Line-range syntax: each value alone, then after a valid range (the anchor moves).
  for (const value of LINE_RANGES) {
    record([['-L', value], operand('file')]);
    record([['-L', '1,1'], ['-L', value], operand('file')]);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with two commits changing the two-line file and the annotated tag v1; empty file-backed stdin; an empty revisions file and a one-line contents file outside the work tree`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  // The -L syntax beyond its numeric part is checked by the runtime builder only; the compiler
  // accepts those strings.
  const runtimeOnly = new Set(['line-range-syntax']);
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/blame-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'blame'>[]> = [CheckedCommandArguments<'blame', A, ${profile}>] extends [never] ? false : true;\nexport type NativeBlameClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/blame-closure-corpus.json', root), fixture],
    [new URL('test/types/blame-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent blame closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
