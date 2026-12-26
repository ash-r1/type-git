// Independent native oracle for the check-ignore completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_check_ignore and the
// pathspec parse in check_ignore is exercised by each single word of a fixed vocabulary with each
// operand shape, and by every ordered pair of distinct words with no operand, one path and two
// paths. Cases run in one repository with an ignore rule and a tracked file; stdin is empty.
// Outcomes decided by the environment or the file system are recorded as delegated. The corpus
// witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/check-ignore-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-check-ignore-closure-')));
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
const serialize = (tokens) => tokens.flatMap((token) => (Array.isArray(token) ? token : [token.operand]));
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^fatal: cannot specify pathnames with --stdin$/, 'stdin-paths'],
  [/^fatal: -z only makes sense with --stdin$/, 'nul-input'],
  [/^fatal: no path specified$/, 'paths'],
  [/^fatal: --quiet is only valid with a single pathname$/, 'quiet-paths'],
  [/^fatal: cannot have both --quiet and --verbose$/, 'quiet-verbose'],
  [/^fatal: --non-matching is only valid with --verbose$/, 'non-matching'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-pathspec'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Refusals decided outside argv, recorded but not compared with the builder. */
const DELEGATED = [
  [/^fatal: .*: pathspec magic not supported by this command: /, 'pathspec-magic'],
  [/^fatal: .* is outside repository at /, 'pathspec-location'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-q'],
  ['--quiet'],
  ['--no-quiet'],
  ['-v'],
  ['--verbose'],
  ['--no-verbose'],
  ['--stdin'],
  ['--no-stdin'],
  ['-z'],
  ['-n'],
  ['--non-matching'],
  ['--no-non-matching'],
  ['--no-index'],
  ['--index'],
  ['--no-no-index'],
  ['--sti'],
  ['--no-z'],
  ['--stdin=1'],
  ['--verbose='],
];
const OPERANDS = [
  [],
  [operand('ignored')],
  [operand('tracked')],
  [operand('ignored'), operand('tracked')],
  [operand('')],
  [operand(':/ignored')],
  [operand(':(top)ignored')],
  [operand(':(glob)ignored')],
  [operand(':(exclude)ignored')],
  [['--'], operand('-q')],
  [operand('ignored'), operand('')],
  [operand('../outside')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory);
  await writeFile(join(directory, '.gitignore'), 'ignored\n!tracked\n');
  await writeFile(join(directory, 'tracked'), '');
  for (const args of [['init', '-q', '--template='], ['add', '.gitignore', 'tracked']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['check-ignore', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = (result.status === 0 || result.status === 129) && /^usage: git check-ignore /.test(result.stdout);
    const refused = result.status >= 128 && !help;
    // The temporary directory is replaced so that the fixture is reproducible.
    const diagnostic = (result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '').replaceAll(base, '<base>');
    const site = refused ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'check-ignore',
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
  const paired = WORDS.filter((word) => !['--sti', '--no-z', '--stdin=1', '--verbose=', '--git-completion-helper-all'].includes(word[0]));
  for (const tail of OPERANDS.slice(0, 4)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository whose .gitignore holds "ignored" and "!tracked", with .gitignore and tracked in the index; no global or system configuration; no GIT_*_PATHSPECS variables; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && candidate.site !== 'parse-options')) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/check-ignore-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'check-ignore'>[]> = [CheckedCommandArguments<'check-ignore', A, ${profile}>] extends [never] ? false : true;\nexport type NativeCheckIgnoreClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/check-ignore-closure-corpus.json', root), fixture],
    [new URL('test/types/check-ignore-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent check-ignore closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
