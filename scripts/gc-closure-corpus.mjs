// Independent native oracle for the gc completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of cmd_gc is exercised by every single word and every ordered
// pair of distinct words of a fixed vocabulary, with each operand shape. Outcomes that Git decides
// from the repository, locks or child commands are recorded as delegated. The corpus witnesses
// the closure's mapping; it is not a completeness argument.
//
//   node scripts/gc-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-gc-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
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
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`],
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git gc /, 'operands'],
  [/^fatal: failed to parse prune expiry value /, 'prune-expiry'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Outcomes decided from the repository, locks or child commands. */
const DELEGATED = [/^fatal: failed to run /, /^fatal: gc is already running /];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['-q'],
  ['--no-quiet'],
  ['--prune'],
  ['--prune', 'now'],
  ['--prune', ''],
  ['--prune', 'bogus'],
  ['--prune', '2.weeks.ago'],
  ['--prune', 'x never'],
  ['--no-prune'],
  ['--cruft'],
  ['--no-cruft'],
  ['--max-cruft-size', '1'],
  ['--max-cruft-size', '1k'],
  ['--aggressive'],
  ['--auto'],
  ['--no-detach'],
  ['--force'],
  ['--keep-largest-pack'],
  ['--expire-to', 'expired'],
  ['--no-expire-to'],
  ['--skip-foreground-tasks'],
];
const OPERANDS = [[], [operand('x')], [['--'], operand('x')]];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [
    ['add', '--', 'file'],
    ['commit', '-qm', 'one'],
    ['config', 'gc.writeCommitGraph', 'false'],
    ['config', 'gc.autoDetach', 'false'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['gc', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 0 from Git 2.56 (129 in earlier releases);
    // the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = result.status !== 0 && !help;
    const diagnostic = failed
      ? (result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '')
      : '';
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = failed && site === undefined && DELEGATED.some((pattern) => pattern.test(diagnostic));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command: 'gc', tokens, argv, valid: !failed, delegated, status: result.status, diagnostic, ...(help ? { help } : {}), ...(site ? { site } : {}) });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.slice(0, 40).join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with one commit; gc.writeCommitGraph and gc.autoDetach false; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated)) {
    const family = `${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''").replace(/ value .*$/, '')}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/gc-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'gc'>[]> = [CheckedCommandArguments<'gc', A, ${profile}>] extends [never] ? false : true;\nexport type NativeGcClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/gc-closure-corpus.json', root), fixture],
    [new URL('test/types/gc-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent gc closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
