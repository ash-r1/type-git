// Independent native oracle for the ls-remote completion closure (docs/design/audit-completion.md).
// Every argv-decided refusal of cmd_ls_remote is exercised by each single word of a fixed
// vocabulary with each operand shape, and by every ordered pair of distinct words with no operand
// and with the configured remote. Cases run in a clone whose origin is a local bare repository,
// so no network is used. Outcomes decided by the transport, the remote or the configuration are
// recorded as delegated. The corpus witnesses the closure's mappings; it is not a completeness
// argument.
//
//   node scripts/ls-remote-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-ls-remote-closure-'));
const directory = join(base, 'repo');
const outside = join(base, 'outside');
const rewrite = join(base, 'rewrite');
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
/** Long values attach with '='; short option values follow as their own word. */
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
/** Refusals decided by argv in the baseline Git, labeled by refusal site or obligation. */
const RULES = [
  [/^(fatal|error): (unknown|malformed) field name: /, 'sort-values'],
  [/^fatal: unrecognized %\(.*\) argument: /, 'sort-values'],
  [/^fatal: positive value expected /, 'sort-values'],
  // ref-filter.c color_atom_parser and color.c color_parse_mem.
  [/^fatal: expected format: %\(color:<color>\)$/, 'sort-values'],
  [/^error: invalid color value: /, 'sort-values'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Outcomes decided by the transport, the remote, the configuration or the environment. */
const DELEGATED = [
  // remote_get() fails for the empty word under the default configuration only.
  /^fatal: bad repository '.*'$/,
  /^fatal: strange pathname '.*' blocked$/,
  /^fatal: Could not read from remote repository\.$/,
  /^fatal: No remote configured to list refs from\.$/,
  /^fatal: '.+' does not appear to be a git repository$/,
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--'],
  ['-q'],
  ['--quiet'],
  ['--no-quiet'],
  ['--upload-pack', 'git-upload-pack'],
  ['--upload-pack', 'bogus-upload-pack'],
  ['--exec', 'git-upload-pack'],
  ['--no-upload-pack'],
  ['-t'],
  ['--tags'],
  ['--no-tags'],
  ['-b'],
  ['--branches'],
  ['--heads'],
  ['--refs'],
  ['--no-refs'],
  ['--get-url'],
  ['--no-get-url'],
  ['--sort', 'refname'],
  ['--sort', '-v:refname'],
  ['--sort', 'bogus'],
  ['--sort', ''],
  ['--no-sort'],
  ['--exit-code'],
  ['--no-exit-code'],
  ['--symref'],
  ['-o', 'x'],
  ['--server-option', ''],
  ['--no-server-option'],
];
const OPERANDS = [
  [],
  [operand('origin')],
  [operand('origin'), operand('main')],
  [operand('origin'), operand('nomatch')],
  [operand('../remote.git')],
  [operand('')],
  [operand('missing')],
  [operand('origin'), operand('--tags')],
  [operand('origin'), operand('-h')],
];
/** Sort keys, checked independently by ls-remote itself on the configured remote. */
const SORT_KEYS = ['refname', '-refname', 'v:refname', 'version:-refname', 'objectname', 'objectname:short', 'creatordate', '', '-', 'foo', 'refname:bogus', 'objectname:short=0', 'color:red', 'color:', 'color', 'color:bogus', 'rest', 'upstream', 'HEAD'];

try {
  await mkdir(outside);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  for (const [args, cwd] of [
    [['init', '-q', '--bare', '-b', 'main', 'remote.git'], base],
    [['clone', '-q', 'remote.git', 'repo'], base],
    [['commit', '-q', '--allow-empty', '-m', 'seed'], directory],
    [['tag', '-a', '-m', 'v1', 'v1'], directory],
    [['push', '-q', 'origin', 'main', 'v1'], directory],
    [['clone', '-q', 'remote.git', 'rewrite'], base],
    // An empty insteadOf rewrites the empty repository word to the bare repository.
    [['config', `url.${join(base, 'remote.git')}.insteadOf`, ''], rewrite],
  ]) {
    const result = git(args, cwd);
    if (result.status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}: ${result.stderr}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens, state = 'clone') => {
    const argv = ['ls-remote', ...serialize(tokens)];
    const result = git(argv, { clone: directory, outside, rewrite }[state]);
    if (![0, 2, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // A help exit prints usage on stdout with status 129; --exit-code without a match exits 2.
    const help = (result.status === 0 || result.status === 129) && /^usage: git ls-remote /.test(result.stdout);
    const ran = result.status === 0 || result.status === 2 || help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = !ran && DELEGATED.some((pattern) => pattern.test(diagnostic));
    const site = !ran && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (!ran && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'ls-remote',
      state,
      tokens,
      argv,
      valid: ran,
      delegated,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
    });
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // -- only ends the options before an operand.
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of WORDS) {
      if (first[0] === '--') continue;
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  for (const key of SORT_KEYS) {
    for (const extra of [[], [['--get-url']], [['--upload-pack', 'bogus-upload-pack']]]) {
      record([...extra, ['--sort', key], operand('origin')]);
    }
  }
  record([['--'], operand('-x')]);
  // Without a repository operand Git needs a configured remote.
  for (const words of [[], [['--get-url']], [['--sort', 'bogus']], [['-h']]]) record(words, 'outside');
  // The empty repository word is decided by the configuration, not by argv: rewritten, Git runs.
  for (const words of [[], [['--get-url']], [['--tags']], [['--sort', 'refname']], [['--sort', 'bogus']]]) {
    record([...words, operand('')], 'rewrite');
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; a clone (state clone) whose origin is a local bare repository with main and the annotated tag v1, a second clone whose configuration rewrites the empty URL to that bare repository with an empty url.<base>.insteadOf (state rewrite), or a directory outside any repository (state outside); no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. The ref-filter sort grammar is checked by the runtime builder only, and
  // unknown spellings are not argument types at all.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !['sort-values', 'parse-options'].includes(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.exit ?? ''}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/ls-remote-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'ls-remote'>[]> = [CheckedCommandArguments<'ls-remote', A, ${profile}>] extends [never] ? false : true;\nexport type NativeLsRemoteClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/ls-remote-closure-corpus.json', root), fixture],
    [new URL('test/types/ls-remote-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent ls-remote closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
