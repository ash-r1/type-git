// Independent native oracle for the grep completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of cmd_grep and of pattern compilation is exercised by every
// single word and every ordered pair of distinct items of a fixed vocabulary (an item is never
// paired with itself), with each operand shape. Exit status 1 (nothing matched) is an accepted
// run. Outcomes that Git decides from refs, objects, the work tree or the file system are recorded
// as delegated. The corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/grep-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-grep-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  // A pager other than cat keeps -O active (git_pager treats cat as no pager).
  GIT_PAGER: 'true',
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
/** Spell tokens without importing production serialization: long values attach with '='. */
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
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^fatal: no pattern given$/, 'no-pattern'],
  [/^fatal: --no-index or --untracked cannot be used with revs$/, 'revs-without-index'],
  [/^fatal: --untracked not supported with --recurse-submodules$/, 'untracked-submodules'],
  [/^fatal: invalid number of threads specified/, 'threads'],
  [/^fatal: --open-files-in-pager only works on the worktree$/, 'pager-worktree'],
  [/^fatal: options '.*' and '.*' cannot be used together$/, 'sources'],
  [/^fatal: --\[no-\]exclude-standard cannot be used for tracked contents$/, 'exclude-standard'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-pathspec'],
  [/^fatal: cannot open '': /, 'pattern-file'],
  [/pattern expression|unmatched [()]|parenthesis/, 'pattern-expression'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean|ambiguous option) /, 'parse-options'],
  [/^usage: git grep /, 'parse-options'],
];
/** Outcomes decided from refs, objects, the work tree or the file system. */
const DELEGATED = [
  // A tree operand is a word that resolves to a tree-ish in the repository.
  /^fatal: both --cached and trees are given$/,
  // Regex compilation depends on the regex engine of the platform build.
  /^fatal: command line, '.*': /,
  /^fatal: unable to resolve revision: /,
  /^fatal: ambiguous argument '/,
  /^fatal: cannot open '.+': /,
  /^fatal: could not open '/,
  /no such path in the working tree/,
];
const WORDS = [
  ['--cached'],
  ['--no-index'],
  ['--untracked'],
  ['--exclude-standard'],
  ['--no-exclude-standard'],
  ['--recurse-submodules'],
  ['-O'],
  ['-m', '0'],
  ['-m', '1'],
  ['--threads', '-1'],
  ['--threads', '2'],
  ['-e', 'one'],
  ['-e', ''],
  ['-f', '../patterns'],
  ['-f', '../empty'],
  ['-f', ''],
  ['--and'],
  ['--or'],
  ['--not'],
  ['('],
  [')'],
  ['--all-match'],
  ['-P'],
  ['-E'],
  ['-F'],
  ['-v'],
  ['-o'],
  ['-l'],
  ['-c'],
  ['--max-depth', '0'],
  ['-W'],
  ['-C', '1'],
  ['--column'],
];
const OPERANDS = [
  [],
  [operand('one')],
  [operand('')],
  [operand('one'), operand('HEAD')],
  [operand('one'), operand('file')],
  // grep stops parsing options at the first operand and finds -- among the remaining words, so
  // a later -- is an operand word.
  [operand('one'), operand('HEAD'), operand('--'), operand('file')],
  [operand('one'), operand('--'), operand('file')],
  [operand('one'), operand('--'), operand('')],
  [operand('one'), operand('HEAD'), operand('--')],
  [operand('one'), operand('missing')],
  [operand('one'), operand('missing'), operand('--')],
  [operand('[')],
  // A separator token is the word -- right after the options; without -e it is skipped before
  // the first operand becomes the pattern.
  [['--'], operand('one'), operand('file')],
  [['--'], operand('one'), operand('--'), operand('file')],
  [['--'], operand('one'), operand('HEAD'), operand('--'), operand('file')],
];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  await writeFile(join(base, 'patterns'), 'one\n');
  await writeFile(join(base, 'empty'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'one']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  // The recorded outcomes assume -P works; a build without PCRE2 refuses every -P row.
  if (git(['grep', '-P', 'one']).status !== 0) {
    throw new Error(`The oracle requires Git ${baseline} built with USE_LIBPCRE2=1 (git grep -P failed)`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['grep', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    // Exit status 1 only reports that nothing matched.
    const failed = result.status > 1;
    const matched = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // With -f the pattern list also holds the lines of the file, so whether the expression or
    // the list is complete depends on the file content.
    // So does the role of the first operand: an empty file leaves it the pattern (after a leading
    // --), a nonempty one leaves it a revision or path, and the refusal of revisions can differ.
    const withFile = tokens.some((token) => Array.isArray(token) && token[0] === '-f');
    const words = tokens
      .filter((token) => !Array.isArray(token) || (token.length === 1 && token[0] === '--'))
      .map((token) => (Array.isArray(token) ? '--' : token.operand));
    const asPattern = (words[0] === '--' ? words.slice(1) : words).slice(1);
    // Another list item (-e, parentheses, --and, --not) makes the list nonempty whatever the
    // file holds, so the first operand is never the pattern and only the expression stays open.
    const listItem = tokens.some(
      (token) => Array.isArray(token) && ['-e', '(', ')', '--and', '--not'].includes(token[0]),
    );
    const fromFile =
      withFile &&
      (matched === 'pattern-expression' ||
        (!listItem && matched === 'no-pattern') ||
        (!listItem &&
          matched === 'revs-without-index' &&
          words.indexOf('--') > 0 !== asPattern.indexOf('--') > 0));
    // -O with a tree refuses only when the word resolves; with --cached it always refuses.
    const pagerTree =
      matched === 'pager-worktree' &&
      !tokens.some((token) => Array.isArray(token) && token[0] === '--cached');
    const site = fromFile || pagerTree ? undefined : matched;
    const delegated =
      failed &&
      site === undefined &&
      (fromFile || pagerTree || DELEGATED.some((pattern) => pattern.test(diagnostic)));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command: 'grep', tokens, argv, valid: !failed, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  // -e with -f fixes the role of the first operand whatever the file holds; with --no-index a
  // revision before -- is then refused (three words, outside the pair sweep).
  for (const file of [['-f', '../empty'], ['-f', '../patterns']]) {
    for (const tail of [
      [operand('one'), operand('HEAD'), operand('--'), operand('file')],
      [operand('HEAD'), operand('--'), operand('file')],
      [operand('one'), operand('--'), operand('file')],
      [operand('one'), operand('file')],
    ]) {
      record([['--no-index'], ['-e', 'one'], file, ...tail]);
      record([['--no-index'], ['--not'], file, ...tail]);
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with one commit of the file "file" containing "one"; GIT_PAGER=true; empty file-backed stdin; a pattern file ("one") and an empty file outside the work tree`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  // The pattern expression and the roles of the words after the pattern are checked by the
  // runtime builder only; the compiler accepts them.
  const runtimeOnly = new Set(['pattern-expression', 'empty-pathspec', 'revs-without-index']);
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/grep-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'grep'>[]> = [CheckedCommandArguments<'grep', A, ${profile}>] extends [never] ? false : true;\nexport type NativeGrepClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/grep-closure-corpus.json', root), fixture],
    [new URL('test/types/grep-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent grep closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
