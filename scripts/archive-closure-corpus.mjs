// Independent native oracle for the archive completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of cmd_archive and parse_archive_args is exercised by every
// single word and every ordered pair of distinct items of a fixed vocabulary (an item is never
// paired with itself), with each operand shape. --remote runs the server side in the same
// repository through git-upload-archive, so its refusals are the same parser's. Outcomes that Git
// decides from refs, objects, configuration or the file system are recorded as delegated. The
// corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/archive-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-archive-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin; a crash is reported in the result. */
function git(args) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, {
      cwd: directory,
      env,
      stdio: [input, 'pipe', 'pipe'],
      encoding: 'latin1',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 60000,
    });
    if (result.error) throw result.error;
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
/** Refusals decided by argv in Git 2.55.0, labeled by refusal site. */
const RULES = [
  [/^fatal: extra command line parameter '/, 'list-operands'],
  [/^fatal: options '--add-file' and '--remote' cannot be used together$/, 'remote-extra'],
  [/^fatal: Argument not supported for format 'tar': -/, 'tar-compression'],
  [/^fatal: missing colon: '/, 'virtual-file'],
  [/^fatal: empty file name: '/, 'virtual-file'],
  [/^fatal: unclosed quote: '/, 'virtual-file'],
  [/^fatal: File not found:$/, 'empty-add-file'],
  [/^fatal: not a valid object name:$/, 'empty-tree'],
  [/^fatal: no such ref:$/, 'empty-tree'],
  // The server prints its usage on the archive stream and exits 129, so the archiver dies.
  [/^fatal: sent error to the client: git upload-archive: archiver died with error$/, 'remote-help'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-pathspec'],
  [/^(error: (option|switch|unknown option|unknown switch|did you mean|ambiguous option) |usage: git archive )/, 'parse-options'],
];
/** Outcomes decided from refs, objects, configuration, the work tree or the file system. */
const DELEGATED = [
  // Formats other than tar and zip, and the zip and tar filter levels, can come from tar.* configuration.
  /^fatal: Unknown archive format '/,
  /^fatal: Argument not supported for format '(?!tar')/,
  /^fatal: deflateInit2: /,
  /^fatal: not a valid object name: .+/,
  /^fatal: no such ref: .+/,
  /^fatal: not a tree object: /,
  /^fatal: pathspec '.+' did not match any files$/,
  /^fatal: File not found: .+/,
  /^fatal: Not a regular file: /,
];
const WORDS = [
  ['--format', 'tar'],
  ['--format', 'zip'],
  ['--format', 'tgz'],
  ['--format', 'bogus'],
  ['--format', ''],
  ['--no-format'],
  ['--prefix', 'p/'],
  ['--no-prefix'],
  ['--add-file', '../extra'],
  ['--add-file', ''],
  ['--add-file', '../missing'],
  ['--no-add-file'],
  ['--add-virtual-file', 'a:b'],
  ['--add-virtual-file', '"a":b'],
  ['--add-virtual-file', '"a'],
  ['--add-virtual-file', 'ab'],
  ['--add-virtual-file', ':b'],
  ['--add-virtual-file', '""'],
  ['--add-virtual-file', '"":b'],
  ['--add-virtual-file', ''],
  ['--add-virtual-file', '"a\\101":b'],
  ['--add-virtual-file', '"a\\q":b'],
  ['--no-add-virtual-file'],
  ['-o', 'out.zip'],
  ['-o', 'out.tar'],
  ['-o', 'out'],
  ['-o', 'out.bogus'],
  ['-o', '../out'],
  ['-o', ''],
  ['--no-output'],
  ['--worktree-attributes'],
  ['-v'],
  ['--mtime', '2001-01-01'],
  ['--mtime', ''],
  ['-l'],
  ['--remote', '.'],
  ['--exec', 'git-upload-archive'],
  ['--no-remote'],
  ['--no-exec'],
  ['-0'],
  ['-9'],
  ['-10'],
  ['-4294967295'],
  ['-4294967296'],
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--bogus'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('')],
  [operand('HEAD'), operand('file')],
  [operand('HEAD'), operand('')],
  [operand('HEAD'), operand('missing')],
  [operand('missing')],
  [['--'], operand('HEAD')],
];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  await writeFile(join(base, 'extra'), 'extra\n');
  if (git(['--version']).stdout.trim() !== 'git version 2.55.0') throw new Error('The oracle requires Git 2.55.0');
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'one']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['archive', ...serialize(tokens)];
    for (const name of ['out.zip', 'out.tar', 'out', 'out.bogus']) spawnSync('rm', ['-f', join(directory, name)]);
    spawnSync('rm', ['-f', join(base, 'out')]);
    const result = git(argv);
    // --remote with --no-exec passes a NULL upload-archive program to git_connect, which
    // dereferences it; Git crashes before contacting the remote.
    if (result.signal) {
      if (result.signal !== 'SIGSEGV') throw new Error(`Git terminated: ${result.signal}`);
      cases.push({ command: 'archive', tokens, argv, valid: false, delegated: false, status: null, diagnostic: 'signal: SIGSEGV', site: 'no-exec' });
      return;
    }
    const separator = tokens.findIndex((token) => Array.isArray(token) && token.length === 1 && token[0] === '--');
    const options = separator === -1 ? tokens : tokens.slice(0, separator);
    const helpWord = options.some((token) => Array.isArray(token) && ['-h', '--help-all', '--git-completion-helper', '--git-completion-helper-all'].includes(token[0]));
    // Exit status 129 without a help word is usage_with_options for a missing tree-ish.
    const help = result.status === 129 && helpWord && !/^(error|fatal):/m.test(result.stderr);
    // A remote server reports its refusal on "remote:" lines; the local exit status is then 1.
    const lines = result.stderr
      .split('\n')
      .map((line) => line.replace(/^remote: /, '').trimEnd())
      .filter((line) => /^(fatal|error|usage):/.test(line));
    const diagnostic =
      lines.find((line) => !line.startsWith('fatal: sent error to the client')) ?? lines[0] ?? '';
    const failed = result.status !== 0 && !help;
    if (result.status !== 0 && !help && ![1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const matched = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // Without --format an -o name picks the format by extension, and a tar.<name>.command
    // configuration can define any extension; only a .tar name or a name with no '.' after its
    // first character can mean nothing but tar.
    const last = (flags) => options.filter((token) => Array.isArray(token) && flags.includes(token[0])).at(-1);
    const format = last(['--format', '--no-format']);
    const output = last(['-o', '--no-output']);
    const outputName = output?.[0] === '-o' && output[1] !== '' ? output[1] : undefined;
    const configurable =
      matched === 'tar-compression' &&
      format?.[0] !== '--format' &&
      outputName !== undefined &&
      !(outputName.length >= 5 && outputName.endsWith('.tar')) &&
      outputName.indexOf('.', 1) !== -1;
    const site = configurable ? undefined : matched;
    const delegated =
      failed && site === undefined && (configurable || DELEGATED.some((pattern) => pattern.test(diagnostic)));
    if (site === 'remote-help' && !helpWord) unexpected.push(`${diagnostic} <- ${JSON.stringify(argv)}`);
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${JSON.stringify(argv)}`);
    }
    // type-git restrictions, refused although Git accepts them: an unknown word is never a typed
    // spelling, even after a help exit, and a completion helper must be the sole argument, while
    // Git also honors it next to the -o, --remote and --exec words that its first parser removes.
    const restriction = failed
      ? undefined
      : help && options.some((token) => Array.isArray(token) && token[0] === '--bogus')
        ? 'unknown-after-help'
        : !help && tokens.length > 1 && options.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'))
          ? 'completion-with-first-pass-options'
          : undefined;
    cases.push({
      command: 'archive',
      tokens,
      argv,
      valid: !failed,
      delegated,
      status: result.status,
      diagnostic,
      ...(help ? { help } : {}),
      ...(site ? { site } : {}),
      ...(restriction ? { restriction } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        'Git 2.55.0; isolated repository with one commit of the file "file"; no tar.* configuration; --remote=. serves the same repository through git-upload-archive; empty file-backed stdin; a regular file "extra" outside the work tree',
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  // Quoted --add-virtual-file paths and a help word sent to a server are checked by the runtime
  // builder only; the compiler accepts them. Unknown words are not typed arguments at all.
  const runtimeOnly = new Set(['remote-help']);
  const quotedVirtualFile = (row) =>
    row.site === 'virtual-file' &&
    row.tokens.some((token) => Array.isArray(token) && token[0] === '--add-virtual-file' && token[1].startsWith('"'));
  const untyped = (row) => row.tokens.some((token) => Array.isArray(token) && token[0] === '--bogus');
  for (const row of cases.filter(
    (candidate) =>
      !candidate.delegated &&
      !runtimeOnly.has(candidate.site) &&
      !quotedVirtualFile(candidate) &&
      !untyped(candidate),
  )) {
    const family = `${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''").replace(/-\d+$/, '-N')}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/archive-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'archive'>[]> = [CheckedCommandArguments<'archive', A, ${profile}>] extends [never] ? false : true;\nexport type NativeArchiveClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid && !row.restriction} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/archive-closure-corpus.json', root), fixture],
    [new URL('test/types/archive-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent archive closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
