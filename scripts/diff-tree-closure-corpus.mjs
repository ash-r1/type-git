// Independent native oracle for the diff-tree completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_diff_tree is exercised by
// each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with two commits. Cases run in one repository with two
// commits on main (the file a changes), with empty file-backed stdin. The diff and revision
// option languages that diff-tree shares with diff and log are sampled here and compared in
// full by their own corpora. Outcomes decided by object lookup are recorded as delegated. The
// corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/diff-tree-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-diff-tree-closure-')));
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
    if (result.error) throw result.error;
    // diff_get_merge_base passes the NULL commit of a tree or blob to the merge-base walk, so
    // --merge-base with non-commits crashes the baseline Git; that depends on the object kinds.
    if (result.signal && !(result.signal === 'SIGSEGV' && args.includes('--merge-base'))) {
      throw new Error(`Git terminated: ${result.signal}: ${JSON.stringify(args)}`);
    }
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Long option values attach with '='; short option values follow as their own word. */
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
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^usage: git diff-tree /, 'usage'],
  [/^fatal: ambiguous argument '': /, 'empty-revision'],
  [/^fatal: empty string is not a valid pathspec\. /, 'empty-pathspec'],
  [/^fatal: options '--stdin' and '--merge-base' cannot be used together$/, 'stdin-merge-base'],
  [/^fatal: --merge-base only works with two commits$/, 'merge-base-count'],
  [/^fatal: --merge-base does not work with ranges$/, 'merge-base-ranges'],
  [/^fatal: --combined-all-paths makes no sense without -c or --cc$/, 'revision-final'],
  [/^(error|fatal): (option|switch|unknown option|unknown switch|did you mean|unrecognized argument|.*requires a value|.* requires an argument|.*expects)/, 'parse-options'],
];
/** Refusals decided by the objects that revisions name, recorded but not compared. */
const DELEGATED = [
  [/^fatal: ambiguous argument '(?!')/, 'object-resolution'],
  [/^fatal: bad revision '/, 'object-resolution'],
  [/^error: object [0-9a-f]+ is a (tree|blob), not a commit$/, 'object-kinds'],
];
const LEFTOVER = ['--help-all', '--merge-base=x'];
const REF_LISTING = ['--all', '--branches', '--tags', '--remotes', '--glob', '--reflog', '--indexed-objects', '--alternate-refs', '--bisect', '--merge'];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['--stdin'],
  ['--merge-base'],
  ['-r'],
  ['-t'],
  ['--root'],
  ['-m'],
  ['-c'],
  ['--cc'],
  ['--combined-all-paths'],
  ['-s'],
  ['-v'],
  ['--pretty'],
  ['--no-commit-id'],
  ['--always'],
  ['-p'],
  ['--name-only'],
  ['-z'],
  ['--find-object', 'HEAD'],
  ['--max-depth', '1'],
  ['--ignore-missing'],
  ['--all'],
  ['--not'],
  ['--no-walk'],
  ['--first-parent'],
  ['-n', '1'],
  ['--merge-base', 'x'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('HEAD~1'), operand('HEAD')],
  [operand('HEAD~1..HEAD')],
  [operand('HEAD~1...HEAD')],
  [operand('^HEAD~1'), operand('HEAD')],
  [operand('HEAD'), operand('HEAD~1'), operand('HEAD')],
  [operand('HEAD^{tree}'), operand('HEAD~1^{tree}')],
  [operand('HEAD:a')],
  [operand('')],
  [operand('nope')],
  [operand('HEAD~1'), operand('HEAD'), ['--'], operand('a')],
  [['--'], operand('a')],
  // The root commit has no parent, so HEAD~1^! adds one object; :/1..x names the root commit by
  // its message because 1 does not resolve; before "--" every word is a revision.
  [operand('HEAD'), operand('HEAD~1^!')],
  [operand('HEAD'), operand(':/1..x')],
  [operand('HEAD~1'), operand('HEAD'), operand('HEAD'), ['--'], operand('a')],
  // Without "--" a later word that starts with "^" is a revision when every word before it is
  // one, and a path once a word that names no revision but a file (a) starts the paths.
  [operand('HEAD'), operand('^HEAD~1')],
  [operand('HEAD~1'), operand('HEAD'), operand('a'), operand('^x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
    ['commit', '-q', '-m', 'fix 1..x'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  await writeFile(join(directory, 'a'), 'y\n');
  // An untracked file whose name starts with "^", so that a word after a path can name it.
  await writeFile(join(directory, '^x'), '');
  if (git(['commit', '-q', '-am', 'two']).status !== 0) throw new Error('Cannot seed the repository');
  const cases = [];
  const unexpected = [];
  const usage = (result) =>
    (result.status === 0 || result.status === 129) && /^usage: git diff-tree /.test(result.stdout || result.stderr);
  // show_usage_if_asked prints usage on stdout for a sole -h or --help-all; any other -h before
  // "--" is a word that setup_revisions leaves over, and cmd_diff_tree prints the same usage on
  // stderr for it, so both are help requests. Another word that setup_revisions leaves over
  // (--help-all after other words, or an unknown --merge-base=x) makes the same usage a refusal.
  const isHelp = (argv, result) => {
    const end = argv.indexOf('--');
    const words = argv.slice(1, end < 0 ? undefined : end);
    return usage(result) && (result.stdout !== '' || (words.includes('-h') && !words.some((word) => LEFTOVER.includes(word))));
  };
  const listing = (word) => REF_LISTING.some((option) => word === option || word.startsWith(`${option}=`));
  const negativeWord = (token) => token.operand.startsWith('^') && token.operand !== '^';
  const completion = (word) => word === '--git-completion-helper' || word === '--git-completion-helper-all';
  const record = (tokens) => {
    const argv = ['diff-tree', ...serialize(tokens)];
    const result = git(argv);
    if (result.signal) result.status = 139;
    if (result.status !== 0 && result.status !== 128 && result.status !== 129 && result.status !== 139) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = isHelp(argv, result);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const separator = tokens.findIndex((token) => Array.isArray(token) && token[0] === '--');
    const revisions = tokens.slice(0, separator < 0 ? undefined : separator).filter((token) => !Array.isArray(token));
    let delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // With --ignore-missing an unresolvable word adds nothing, and the ref-listing options or
    // more than two words (a word that is not a revision but names a file is a path) decide how
    // many objects --merge-base sees.
    if (refused && delegated === undefined) {
      if (argv.includes('--ignore-missing') && argv.includes('nope')) delegated = 'object-resolution';
      else if (argv.includes('--merge-base') && ((revisions.length > 2 && separator < 0) || argv.some(listing))) {
        delegated = 'pending-count';
      } else if (argv.includes('--merge-base') && separator < 0 && revisions.slice(1).some(negativeWord)) {
        delegated = 'path-words';
      }
    }
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // A delegated row is run again with the repository-dependent part replaced (HEAD for an
    // unresolvable name, the commit for a tree, two revisions and no ref listing for a count),
    // which shows whether Git accepts the rest.
    let resolved;
    if (delegated) {
      const kept = delegated === 'pending-count'
        ? tokens.filter((token) => (Array.isArray(token) ? !listing(token[0]) : !revisions.slice(2).includes(token)))
        : tokens;
      // A later "^x" that would be a path after a non-revision is replaced by x.
      const plain = delegated === 'path-words'
        ? kept.map((token) => (!Array.isArray(token) && token !== kept.find((first) => !Array.isArray(first)) && negativeWord(token) ? operand(token.operand.slice(1)) : token))
        : kept;
      const words = ['diff-tree', ...serialize(plain)].map((word) =>
        word === 'nope' || word === 'HEAD:a' ? 'HEAD' : word.replace(/\^\{tree\}$/, ''),
      );
      const again = git(words);
      const line = again.stderr.split('\n').find((text) => /^(fatal|error|usage):/.test(text)) ?? '';
      if (words.join('\0') === argv.join('\0') || DELEGATED.some(([pattern]) => pattern.test(line))) {
        throw new Error(`Cannot resolve ${JSON.stringify(argv)}: ${diagnostic}`);
      }
      resolved = !(again.status >= 128 && !isHelp(words, again));
    }
    // The typed API spells a completion helper only as the sole word, and refuses --not with
    // --merge-base in any order (restrictions).
    const restricted = refused
      ? undefined
      : argv.some(completion) && argv.length > 2
        ? 'completion'
        : argv.includes('--merge-base') && argv.includes('--not')
          ? 'merge-base-not'
          : undefined;
    cases.push({
      command: 'diff-tree',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(resolved !== undefined ? { resolved } : {}),
      ...(restricted ? { restricted } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // -- only ends the options before an operand.
  for (const tail of [OPERANDS[0], OPERANDS[2]]) {
    for (const first of WORDS) {
      if (first[0] === '--') continue;
      for (const second of WORDS) if (first !== second && second[0] !== '--') record([first, second, ...tail]);
    }
  }
  // Final states that the pairs above do not reach.
  for (const tokens of [
    [['--ignore-missing'], operand(''), ['--default', 'HEAD']],
    [['--merge-base'], ['--ignore-missing'], operand('HEAD')],
    [['--merge-base'], operand('HEAD~1'), operand('HEAD'), ['--not']],
    [['--merge-base'], operand('HEAD~1'), operand('HEAD'), operand('HEAD'), ['--']],
    [['--merge-base'], operand('HEAD~1'), operand(':/1..x'), ['--']],
    [['-m'], ['-c'], ['--combined-all-paths'], operand('HEAD')],
    [['--combined-all-paths'], ['-c'], ['-m'], operand('HEAD')],
    [['--diff-merges', 'on'], ['--combined-all-paths'], operand('HEAD')],
    [['--diff-merges', 'cc'], ['--combined-all-paths'], operand('HEAD')],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository with two commits on main that change the file a; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types, and the
  // revision words that --merge-base and --ignore-missing need and the sole-word completion
  // restriction are checked by the runtime builder only.
  const runtimeOnly = new Set(['parse-options', 'merge-base-count', 'merge-base-ranges']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter(
    (candidate) =>
      !candidate.delegated &&
      !candidate.restricted &&
      !runtimeOnly.has(candidate.site) &&
      !(candidate.site === 'usage' && candidate.argv.includes('--ignore-missing')),
  )) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/diff-tree-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'diff-tree'>[]> = [CheckedCommandArguments<'diff-tree', A, ${profile}>] extends [never] ? false : true;\nexport type NativeDiffTreeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/diff-tree-closure-corpus.json', root), fixture],
    [new URL('test/types/diff-tree-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent diff-tree closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
