// Independent native oracle for the name-rev completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_name_rev is exercised by
// each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with HEAD. Cases run in one repository with a commit on
// main and the lightweight tag v1, with empty file-backed stdin. Outcomes decided by the refs
// and history are recorded as delegated. The corpus witnesses the closure's mappings; it is not
// a completeness argument.
//
//   node scripts/name-rev-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-name-rev-closure-')));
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
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}: ${JSON.stringify(args)}`);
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
  [/^error: Specify either a list, or --all, not both!$/, 'input-sources'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Refusals decided by the repository, recorded but not compared. */
const DELEGATED = [[/^fatal: cannot describe '/, 'undescribed']];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['--name-only'],
  ['--no-name-only'],
  ['--tags'],
  ['--refs', 'refs/heads/*'],
  ['--refs', ''],
  ['--no-refs'],
  ['--exclude', 'refs/tags/*'],
  ['--exclude', ''],
  ['--no-exclude'],
  ['--all'],
  ['--no-all'],
  ['--stdin'],
  ['--no-stdin'],
  ['--annotate-stdin'],
  ['--no-annotate-stdin'],
  ['--undefined'],
  ['--no-undefined'],
  ['--always'],
  ['--peel-tag'],
  ['-z'],
  ['--name-only', 'x'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('')],
  [operand('HEAD'), operand('v1')],
  [operand('nope')],
  [operand('HEAD^{tree}')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
    ['commit', '-q', '-m', 'a'],
    ['tag', 'v1'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  // A build with WITH_BREAKING_CHANGES reports the same version but has no --stdin; its outcomes
  // are not the audited ones, so neither compare nor write them.
  if (git(['name-rev', '--stdin']).status !== 0) {
    throw new Error(`The oracle requires a Git ${baseline} build with name-rev --stdin (built without WITH_BREAKING_CHANGES)`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['name-rev', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = (result.status === 0 || result.status === 129) && /^usage: git name-rev /.test(result.stdout);
    const refused = result.status >= 128 && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
      // show_name refuses an undescribed name only after the options, the sources and every
    // revision were accepted, so a delegated row has nothing else left to check.
    const resolved = delegated ? true : undefined;
    cases.push({
      command: 'name-rev',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(resolved !== undefined ? { resolved } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // unknown words are not paired and -- only ends the options before an operand.
  const unknown = ['-z', '--git-completion-helper-all'];
  const paired = WORDS.filter((word) =>
      (!unknown.includes(word[0]) && word.length === 1) || ['--refs', '--exclude'].includes(word[0]),
  );
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Final states of negated words and the deprecated --stdin with the other sources.
  for (const tokens of [
    [['--all'], ['--no-all'], operand('HEAD')],
    [['--stdin'], ['--no-stdin'], operand('HEAD')],
    [['--stdin'], ['--annotate-stdin']],
    [['--stdin'], ['--all']],
    [['--annotate-stdin'], ['--no-annotate-stdin'], ['--all']],
    [operand('HEAD'), ['--all']],
    [['--no-undefined'], operand('HEAD^{tree}')],
    [['--no-undefined'], ['--always'], operand('HEAD^{tree}')],
    // --stdin and --annotate-stdin keep separate final values; either one makes stdin a source.
    [['--stdin'], ['--no-annotate-stdin'], operand('HEAD')],
    [['--annotate-stdin'], ['--no-stdin'], operand('HEAD')],
    // A missing value (the option is the last word) is refused; an empty value is a pattern.
    [['--refs']],
    [operand('HEAD'), ['--refs']],
    [['--exclude']],
    [operand('HEAD'), ['--exclude']],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository whose commit on main holds the file a, with the lightweight tag v1; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types.
  const runtimeOnly = new Set(['parse-options']);
  // Pattern values (a pattern and an empty one) stay literal checks whatever the family limit.
  const pinned = new Set(
    [
      ['--refs=refs/heads/*', 'HEAD'],
      ['--refs=', 'HEAD'],
      ['--exclude=refs/tags/*', 'HEAD'],
      ['--exclude=', 'HEAD'],
      ['--refs=refs/heads/*', '--exclude=refs/tags/*', 'HEAD'],
    ].map((argv) => ['name-rev', ...argv].join('\0')),
  );
  const typeRows = cases.filter((row) => pinned.has(row.argv.join('\0')));
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if (pinned.has(row.argv.join('\0'))) continue;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/name-rev-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'name-rev'>[]> = [CheckedCommandArguments<'name-rev', A, ${profile}>] extends [never] ? false : true;\nexport type NativeNameRevClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/name-rev-closure-corpus.json', root), fixture],
    [new URL('test/types/name-rev-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent name-rev closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
