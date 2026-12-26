// Independent native oracle for the update-index completion closure
// (docs/design/audit-completion.md). Every word of a fixed vocabulary runs alone and with each
// operand shape, and every ordered pair of distinct words from a smaller set runs with no path and
// with one path. Cases run in one repository with one commit (a, sub/b) on main, with empty
// file-backed stdin; the index, the work tree and the files a case writes are reset after every
// case. Paths, index entries and object names that Git decides at runtime are recorded as
// delegated, with the outcome of the same argv once they no longer apply. The corpus witnesses the
// closure's mappings; it is not a completeness argument.
//
//   node scripts/update-index-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-update-index-closure-')));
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
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Long option values attach with '=', except --cacheinfo, which takes no attached value; short option values follow as their own word. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1 || token[0] === '--cacheinfo' || !token[0].startsWith('--')
        ? token
        : [`${token[0]}=${token[1]}`],
  );
/** Refusals decided by argv, labeled by obligation. */
const RULES = [
  [/^error: option 'chmod' expects /, 'chmod'],
  [/^error: option 'cacheinfo' expects /, 'cacheinfo'],
  [/^fatal: git update-index: --cacheinfo cannot add /, 'cacheinfo'],
  [/^error: option '(stdin|index-info)' must be the last argument$/, 'stdin'],
  [/^fatal: index-version -?\d+ not in range: /, 'index-version'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean|ambiguous option) /, 'parse-options'],
  [/^error: .* takes no value$/, 'parse-options'],
  [/^usage: git update-index /, 'parse-options'],
];
/** Refusals decided at runtime, recorded with the outcome once they no longer apply. */
const DELEGATED = [
  [/^error: .*: (does not exist and --remove not passed|is a directory - add (individual )?files (inside )?instead|cannot add to the index - missing --add option\?)$/, 'paths'],
  [/^fatal: Unable to mark file /, 'paths'],
  [/^fatal: git update-index: cannot chmod /, 'paths'],
  [/^fatal: .* is outside repository at /, 'paths'],
  [/^error: .*: not in (HEAD|MERGE_HEAD) branch\.$/, 'paths'],
  [/^error: Invalid path /, 'cacheinfo-path'],
];
const OID = '78981922613b2afb6025042ff6bd878ac1994e85';
const PAIR_WORDS = [
  ['-h'],
  ['-q'],
  ['--add'],
  ['--remove'],
  ['--refresh'],
  ['--cacheinfo', `100644,${OID},a`],
  ['--chmod', '+x'],
  ['--assume-unchanged'],
  ['--force-remove'],
  ['-z'],
  ['--stdin'],
  ['--index-info'],
  ['--unresolve'],
  ['--again'],
  ['--index-version', '4'],
  ['--show-index-version'],
];
const WORDS = [
  ...PAIR_WORDS,
  ['--help-all'],
  ['--ignore-submodules'],
  ['--replace'],
  ['--unmerged'],
  ['--really-refresh'],
  ['--cacheinfo', 'x'],
  ['--cacheinfo', `100644,${OID},.git/x`],
  ['--cacheinfo', `100644,${OID}`],
  ['--chmod', 'x'],
  ['--chmod', '-x'],
  ['--no-assume-unchanged'],
  ['--skip-worktree'],
  ['--no-skip-worktree'],
  ['--ignore-skip-worktree-entries'],
  ['--no-ignore-skip-worktree-entries'],
  ['--info-only'],
  ['--no-info-only'],
  ['--no-force-remove'],
  ['--no-stdin'],
  ['-g'],
  ['--ignore-missing'],
  ['--verbose'],
  ['--clear-resolve-undo'],
  ['--index-version', '2'],
  ['--index-version', '5'],
  ['--index-version', '0'],
  ['--index-version', '-1'],
  ['--index-version', 'x'],
  ['--no-index-version'],
  ['--split-index'],
  ['--no-split-index'],
  ['--untracked-cache'],
  ['--no-untracked-cache'],
  ['--test-untracked-cache'],
  ['--force-untracked-cache'],
  ['--force-write-index'],
  ['--fsmonitor-valid'],
  ['--no-fsmonitor-valid'],
  ['--no-add'],
  ['--no-refresh'],
];
/** Words that only exit as the sole parser word; paired, they are unknown options. */
const SOLE = [['--git-completion-helper'], ['--git-completion-helper-all']];
const OPERANDS = [
  [],
  [operand('a')],
  [operand('a'), operand('sub/b')],
  [operand('nope')],
  [operand('sub')],
  [operand('.git/x')],
  [operand('../x')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(directory, 'sub'), { recursive: true });
  await writeFile(join(directory, 'a'), 'a\n');
  await writeFile(join(directory, 'sub', 'b'), 'b\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', 'a', 'sub/b'],
    ['commit', '-q', '-m', 'a'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  if (git(['rev-parse', 'HEAD:a']).stdout.trim() !== OID) throw new Error('Unexpected blob ID');
  let index = await readFile(join(directory, '.git', 'index'));
  /** Put the index, the work tree and the files a case writes back to the seeded state. */
  const reset = async () => {
    await writeFile(join(directory, '.git', 'index'), index);
    for (const name of await readdir(join(directory, '.git'))) {
      if (name.startsWith('sharedindex.') || name === 'index.lock') await rm(join(directory, '.git', name), { force: true });
    }
    const intact = await Promise.all([
      readFile(join(directory, 'a'), 'utf8').then((text) => text === 'a\n', () => false),
      readFile(join(directory, 'sub', 'b'), 'utf8').then((text) => text === 'b\n', () => false),
      readdir(directory).then((names) => names.length === 3, () => false),
    ]);
    if (intact.every(Boolean)) return;
    // A rewritten file has a new mtime, so the index is refreshed and kept as the new seed.
    for (const name of await readdir(directory)) if (name !== '.git') await rm(join(directory, name), { recursive: true, force: true });
    await mkdir(join(directory, 'sub'));
    await writeFile(join(directory, 'a'), 'a\n');
    await writeFile(join(directory, 'sub', 'b'), 'b\n');
    if (git(['update-index', '-q', '--refresh']).status !== 0) throw new Error('Cannot refresh the index');
    index = await readFile(join(directory, '.git', 'index'));
  };
  const cases = [];
  const unexpected = [];
  const firstDiagnostic = (result) =>
    (result.stderr.split('\n').find((line) => /^(fatal|error):/.test(line)) ?? '') ||
    (result.stdout.split('\n').find((line) => /^usage:/.test(line)) ?? '') ||
    (result.stderr.split('\n').find((line) => /^usage:/.test(line)) ?? '');
  /** The outcome of the same argv once every path, the --cacheinfo one included, names a tracked file. */
  const resolve = async (tokens) => {
    const replaced = tokens.map((token) =>
      Array.isArray(token)
        ? token[0] === '--cacheinfo'
          ? [token[0], token[1].replace(new RegExp(`^(\\d+,${OID},).*$`), '$1a')]
          : token
        : token.operand === OID
          ? token
          : operand('a'),
    );
    const result = git(['update-index', ...serialize(replaced)]);
    await reset();
    return result.status === 0 || DELEGATED.some(([pattern]) => pattern.test(firstDiagnostic(result)));
  };
  const record = async (written) => {
    // Words after a callback that consumes the rest are paths, written as operands.
    const rest = written.findIndex((token) => Array.isArray(token) && ['--unresolve', '--again', '-g'].includes(token[0]));
    const tokens = rest < 0 ? written : [...written.slice(0, rest + 1), ...serialize(written.slice(rest + 1)).map(operand)];
    const argv = ['update-index', ...serialize(tokens)];
    const result = git(argv);
    await reset();
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const refused = result.status !== 0;
    const diagnostic = refused ? firstDiagnostic(result) : (result.stderr.split('\n').find((line) => /^(warning:|Ignoring path)/.test(line)) ?? '');
    // An invalid --cacheinfo path is decided by argv unless turning off core.protectNTFS and
    // core.protectHFS lets the same argv through.
    const protectedOnly =
      /^error: Invalid path /.test(diagnostic) &&
      git(['-c', 'core.protectNTFS=false', '-c', 'core.protectHFS=false', ...argv]).status === 0;
    if (/^error: Invalid path /.test(diagnostic)) await reset();
    const delegated = refused
      ? /^error: Invalid path /.test(diagnostic)
        ? protectedOnly
          ? 'cacheinfo-path'
          : undefined
        : DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1]
      : undefined;
    const site = refused && delegated === undefined
      ? /^error: Invalid path /.test(diagnostic) ? 'cacheinfo' : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]
      : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}${result.stdout.slice(0, 200)}`);
    }
    cases.push({
      command: 'update-index',
      tokens,
      argv,
      valid: !refused,
      status: result.status,
      // The temporary repository path differs on every run.
      diagnostic: diagnostic.replaceAll(directory, '<repository>'),
      ...(site ? { site } : {}),
      ...(delegated ? { delegated, resolved: await resolve(tokens) } : {}),
    });
  };
  for (const tail of OPERANDS) {
    await record(tail);
    for (const first of [...WORDS, ...SOLE]) await record([first, ...tail]);
  }
  for (const tail of [OPERANDS[0], OPERANDS[1]]) {
    for (const first of PAIR_WORDS) {
      for (const second of PAIR_WORDS) if (first !== second) await record([first, second, ...tail]);
    }
  }
  for (const tokens of [
    // The legacy --cacheinfo form takes three words.
    [['--cacheinfo', '100644'], operand(OID), operand('a')],
    [['--cacheinfo', '100644'], operand(OID)],
    [['--cacheinfo', 'x'], operand(OID), operand('a')],
    [['--cacheinfo', '100644'], operand('x'), operand('a')],
    [['--cacheinfo', '100644'], operand(OID), operand('.git/x')],
    [['--cacheinfo', '100644'], operand(OID), operand('a'), ['-h']],
    // The one-word form: strtoul reads an octal mode that fits an unsigned int, then the full
    // object ID and a comma must follow; anything else falls back to the three-word form.
    ...[' 100644', '+100644', '0100644', '-0', '-1', '37777777777', '40000000000', '100648', 'x100644', ''].map((mode) => [
      ['--cacheinfo', `${mode},${OID},a`],
    ]),
    [['--cacheinfo', `100644,${OID.toUpperCase()},a`]],
    [['--cacheinfo', `100644,${OID.slice(1)},a`]],
    [['--cacheinfo', `100644,${OID}x,a`]],
    [['--cacheinfo', `100644,${OID},`]],
    [['--cacheinfo', `100644,,a`]],
    // add_cacheinfo checks the path with verify_path: empty, '.', '..' and '.git' components are
    // refused whatever the settings, '.gitmodules' too for a symbolic link; the NTFS and HFS
    // names depend on core.protectNTFS and core.protectHFS.
    ...['/a', 'a/', 'a//b', '.', './a', 'a/../b', '.GIT/x', 'sub/.Git', '.gitmodules', 'a.git', '...', 'git~1/x', '.git ', '.git./x', 'a\\.git\\x'].map((path) => [
      ['--add'],
      ['--cacheinfo', `100644,${OID},${path}`],
    ]),
    ...['.gitmodules', 'sub/.GitModules', '.gitmodules/x', 'x.gitmodules'].map((path) => [['--add'], ['--cacheinfo', `120000,${OID},${path}`]]),
    [['--add'], ['--cacheinfo', '100644'], operand(OID), operand('a/')],
    [['--add'], ['--cacheinfo', '120000'], operand(OID), operand('.gitmodules')],
    // The three-word form reads its words raw, so a path may start with a dash; a later word is
    // parsed again.
    [['--add'], ['--cacheinfo', '100644'], operand(OID), operand('-h')],
    [['--add'], ['--cacheinfo', '100644'], operand(OID), operand('--')],
    [['--add'], ['--cacheinfo', '100644'], operand(OID), operand('--add')],
    [['--add'], ['--cacheinfo', '100644'], operand(OID), operand('-h'), ['--chmod', '+x'], ['-h']],
    [['--add'], ['--cacheinfo', '100644'], operand(OID), operand('a'), ['-h']],
    [['--cacheinfo', `100644,${OID},a`], operand('x'), operand('y')],
    // The three-word form: strtoul_ui takes the whole mode word without '-', and get_oid_hex reads
    // the leading digits of the object word only.
    ...[' 100644', '+100644', '100644 ', '-0', '37777777777', '40000000000', '100648', '0x1'].map((mode) => [
      ['--cacheinfo', mode],
      operand(OID),
      operand('a'),
    ]),
    [['--cacheinfo', '100644'], operand(`${OID}x`), operand('a')],
    [['--cacheinfo', '100644'], operand(OID.slice(1)), operand('a')],
    [['--cacheinfo', '100644'], operand(OID), operand('a'), operand('sub/b')],
    [['--cacheinfo', '100644,x'], operand(OID), operand('a')],
    // Negations of options that refuse them.
    ...['--no-cacheinfo', '--no-chmod', '--no-unresolve', '--no-again', '--no-index-info', '--no-no-assume-unchanged'].map((word) => [[word]]),
    // A missing value of an option that needs one.
    [['--chmod']],
    [['--index-version']],
    [['--cacheinfo']],
    // Options apply to the paths after them, and later options still parse.
    [operand('a'), ['--chmod', 'x']],
    [operand('a'), ['-h']],
    [operand('a'), ['--stdin']],
    [['--index-version', '5'], ['-h']],
    [['--index-version', '5'], ['--index-version', '2']],
    [['--show-index-version'], ['--index-version', '5']],
    [['--index-version', '5'], ['--no-index-version']],
    [['--unresolve'], ['-h']],
    [['--again'], ['--bogus']],
  ]) {
    await record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // One case per line keeps the fixture short to read and to review.
  const fixture = `{\n  "profile": ${JSON.stringify(`Git ${baseline}; one repository with one commit (a, sub/b) on main; the index, the work tree and split index files are reset after every case; no global or system configuration; empty file-backed stdin`)},\n  "cases": [\n${cases.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
  // Literal checks keep two rows per diagnostic family and length; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  // The --cacheinfo grammar is checked by the runtime builder only; the compiler accepts any value.
  for (const row of cases.filter((candidate) => !candidate.delegated && !['parse-options', 'cacheinfo'].includes(candidate.site))) {
    const family = `${row.diagnostic}:${row.tokens.length}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/update-index-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'update-index'>[]> = [CheckedCommandArguments<'update-index', A>] extends [never] ? false : true;\nexport type NativeUpdateIndexClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/update-index-closure-corpus.json', root), fixture],
    [new URL('test/types/update-index-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent update-index closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
