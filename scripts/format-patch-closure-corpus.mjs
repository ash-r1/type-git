// Independent native oracle for the format-patch completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of git format-patch is exercised by every single option word and
// every ordered pair of distinct option words of a fixed vocabulary, with no revision, a single
// patch (HEAD~1), a two-patch series (HEAD~2) and an empty revision word, from a repository of
// three commits without an upstream. Every run starts from a fresh copy with empty, non-terminal
// stdin. Outcomes that Git decides from the repository, the resolved series, files or the
// revision words are recorded as delegated. The corpus witnesses the closure's mapping; it is not
// a completeness argument.
//
//   node scripts/format-patch-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-format-patch-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: join(base, 'global-config'),
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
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
  'format-patch',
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
  [/^fatal: unrecognized argument: /, 'unrecognized-argument'],
  [/^fatal: invalid ident line: /, 'from-ident'],
  [/^fatal: options '-n' and '-k' cannot be used together$/, 'numbered-keep'],
  [/^fatal: options '--subject-prefix\/--rfc' and '-k' cannot be used together$/, 'prefix-keep'],
  [/^fatal: --(name-only|name-status|check|remerge-diff) does not make sense$/, 'diff-output'],
  [/^fatal: options '.*' cannot be used together$/, 'destination'],
  [/^fatal: .*: invalid cover from description mode$/, 'cover-mode'],
  [/^fatal: two output directories\?$/, 'output-directory'],
  [/^error: malformed object name ''$/, 'object-name-empty'],
  [/^(error|fatal): (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^usage: git format-patch /, 'usage'],
];
/** Outcomes decided from the repository, the resolved series, files or revision words. */
const DELEGATED = [
  /^fatal: ambiguous argument /,
  /^fatal: bad revision /,
  /^error: malformed object name '.+'$/,
  /^fatal: --interdiff requires --cover-letter or single patch$/,
  /^fatal: the option '--creation-factor' requires '--range-diff'$/,
  /^fatal: --range-diff requires --cover-letter or single patch$/,
  /^fatal: insane in-reply-to: /,
  /^fatal: '.*' is not a valid format string$/,
  /^fatal: failed to infer range-diff origin of current series$/,
  /^fatal: (unknown commit|failed to resolve|could not find exact merge base|failed to get upstream|failed to find exact merge base|base commit should|base commit shouldn't)/,
  /^fatal: unable to read signature file /,
  /^fatal: could not create /,
];
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper']];
const WORDS = [
  ...HELP,
  ['-n'],
  ['-N'],
  ['-k'],
  ['--subject-prefix', 'X'],
  ['--subject-prefix', ''],
  ['--rfc'],
  ['--rfc', ''],
  ['-v', '2'],
  ['--thread', 'deep'],
  ['--thread', 'bogus'],
  ['--no-thread'],
  ['--cover-from-description', 'auto'],
  ['--cover-from-description', 'bogus'],
  ['--from', 'A <a@example.test>'],
  ['--from', 'bogus'],
  ['--from', ''],
  ['--from'],
  ['--no-from'],
  ['--in-reply-to', '<>'],
  ['--in-reply-to', 'id@example.test'],
  ['--cover-letter'],
  ['--commit-list-format', 'bogus'],
  ['--creation-factor', '5'],
  ['--range-diff', 'HEAD~1'],
  ['--interdiff', 'HEAD~1'],
  ['--interdiff', ''],
  ['--stdout'],
  ['-o', 'out'],
  ['--output', 'x.patch'],
  ['--name-only'],
  ['--check'],
  ['--remerge-diff'],
  ['--diff-merges', 'r'],
  ['--start-number', 'bogus'],
  ['--base', 'HEAD~2'],
  ['--base', 'auto'],
  ['--signature-file', 'missing'],
  ['--no-keep-subject'],
  ['--no-output-directory'],
  ['--no-inline'],
  ['--inline'],
];

try {
  const series = join(base, 'series');
  await mkdir(series);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main'], series).status !== 0) throw new Error('Cannot initialize oracle');
  for (const [content, message] of [['one\n', 'one'], ['one\ntwo\n', 'two'], ['one\ntwo\nthree\n', 'three']]) {
    await writeFile(join(series, 'file'), content);
    for (const args of [['add', '--', 'file'], ['commit', '-qm', message]]) {
      if (git(args, series).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
    }
  }
  const cases = [];
  const unexpected = [];
  const record = (state, template, tokens) => {
    const command = 'format-patch';
    const argv = serialize(tokens);
    rmSync(directory, { recursive: true, force: true });
    cpSync(template, directory, { recursive: true });
    const result = git(argv);
    const aborted = result.signal !== null;
    if (!aborted && ![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 129; the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = aborted || (result.status !== 0 && !help);
    const completion =
      // Since Git 2.56 a help word before the helper also exits 0, after printing the usage.
      result.status === 0 && !result.stdout.startsWith('usage: ') && tokens.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'));
    const lines = [...result.stderr.split('\n'), ...result.stdout.split('\n')];
    const diagnostic = failed ? (lines.find((line) => /^(fatal|error|usage|BUG):/.test(line)) ?? lines.find((line) => line !== '') ?? '') : '';
    // A callback such as thread_callback fails with status 129 and no diagnostic.
    const silent = failed && result.status === 129 && result.stderr === '' && result.stdout === '';
    const site = failed ? (silent ? 'silent-callback' : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]) : undefined;
    const delegated = failed && site === undefined && lines.some((line) => DELEGATED.some((pattern) => pattern.test(line)));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${state} ${JSON.stringify(argv)}`);
    }
    // type-git restriction (wrapper.format-patch.unreached-noneg-negation): the negations of the
    // NONEG options -k, -o and --inline are kept for setup_revisions, which refuses them only when
    // no help or completion exit comes first; the typed API refuses them unless a reached help exit
    // comes first, after which Git reads no word.
    const negationAt = tokens.findIndex((token) => Array.isArray(token) && ['--no-keep-subject', '--no-output-directory', '--no-inline'].includes(token[0]));
    const helpAt = tokens.findIndex((token) => Array.isArray(token) && ['-h', '--help', '--help-all'].includes(token[0]));
    const restriction =
      !failed && negationAt !== -1 && (helpAt === -1 || negationAt < helpAt)
        ? 'unreached-noneg-negation'
        : undefined;
    cases.push({ state, command, tokens, argv, valid: !failed, delegated, ...(restriction ? { restriction } : {}), status: result.status, ...(aborted ? { signal: result.signal } : {}), diagnostic, ...(help ? { help } : {}), ...(completion ? { completion } : {}), ...(site ? { site } : {}) });
  };
  for (const [state, template] of [['series', series]]) {
    for (const tail of [[], [operand('HEAD~1')], [operand('HEAD~2')], [operand('')]]) {
      record(state, template, tail);
      for (const first of WORDS) {
        record(state, template, [first, ...tail]);
        for (const second of WORDS) if (first !== second) record(state, template, [first, second, ...tail]);
      }
    }
  }
  // Checks between the option pass and the revision parser, with a completion word retained for
  // that parser, which exits only when the word is the last retained word (ctx->total counts the
  // words left), so a helper after a revision exits and a helper before one does not.
  for (const pre of [
    [['-n'], ['-k']],
    [['-k'], ['--subject-prefix', 'X']],
    [['--rfc'], ['-k']],
    [['--from', 'bogus']],
    [['--from', '']],
    [['--from', 'bogus'], ['--from', 'A <a@example.test>']],
    [['--from', 'bogus'], ['--no-from']],
    [['--cover-from-description', 'bogus']],
    [['--cover-from-description', 'bogus'], ['--cover-from-description', 'auto']],
    [['-o', 'out'], ['-o', 'out']],
    [['--stdout'], ['-o', 'out']],
  ]) {
    for (const helper of [['--git-completion-helper'], ['--git-completion-helper-all']]) {
      for (const tail of [[], [operand('HEAD~1')]]) {
        record('series', series, [...pre, helper, ...tail]);
        record('series', series, [helper, ...pre, ...tail]);
      }
      record('series', series, [...pre, operand('HEAD~1'), helper]);
    }
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy for every run of a repository with three commits on main and no upstream; empty non-terminal stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep three decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  // Words the typed API does not spell (the NONEG negations) stay with the runtime test.
  const unspelled = ['--no-keep-subject', '--no-output-directory', '--no-inline'];
  for (const row of cases.filter(
    (candidate) =>
      !candidate.delegated &&
      !candidate.restriction &&
      !candidate.tokens.some((token) => Array.isArray(token) && unspelled.includes(token[0])),
  )) {
    const family = `${row.valid}:${row.site ?? ''}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 3 && !typeRows.some((other) => JSON.stringify(other.argv) === JSON.stringify(row.argv))) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/format-patch-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'format-patch'>[]> = [CheckedCommandArguments<'format-patch', A, ${profile}>] extends [never] ? false : true;\nexport type NativeFormatPatchClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/format-patch-closure-corpus.json', root), fixture],
    [new URL('test/types/format-patch-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent format-patch closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
