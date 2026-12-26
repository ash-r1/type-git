// Independent native oracle for the describe completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of cmd_describe is exercised by every single word and every
// ordered pair of distinct items of a fixed vocabulary (an item is never paired with itself), with
// each operand shape. Outcomes that Git decides from refs, objects or the work tree are recorded as
// delegated. The corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/describe-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-describe-closure-'));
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
  [/^fatal: options '--long' and '--abbrev=0' cannot be used together$/, 'long-abbrev'],
  [/^fatal: option '--dirty' and commit-ishes cannot be used together$/, 'dirty-commitishes'],
  [/^fatal: option '--broken' and commit-ishes cannot be used together$/, 'broken-commitishes'],
  [/^fatal: Not a valid object name $/, 'object-name'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^error: Specify either a list, or --all, not both!$/, 'name-rev-options'],
];
/** Outcomes decided from refs, objects or the work tree. */
const DELEGATED = [
  /^fatal: Not a valid object name .+$/,
  /^fatal: No names found, cannot describe anything\.$/,
  /^fatal: no tag exactly matches '/,
  /^fatal: No (annotated )?tags can describe '/,
  /^fatal: cannot describe '/,
  /^fatal: .* is neither a commit nor blob$/,
  /^fatal: blob '.*' not reachable from HEAD$/,
];
const WORDS = [
  ['--contains'],
  ['--no-contains'],
  ['--all'],
  ['--tags'],
  ['--long'],
  ['--no-long'],
  ['--first-parent'],
  ['--abbrev', '0'],
  ['--abbrev', '-0'],
  ['--abbrev', '7'],
  ['--abbrev', '4294967296'],
  ['--no-abbrev'],
  ['--exact-match'],
  ['--no-exact-match'],
  ['--candidates', '0'],
  ['--candidates', '-1'],
  ['--match', 'v*'],
  ['--match', ''],
  ['--exclude', 'v1'],
  ['--always'],
  ['--dirty'],
  ['--dirty', '-x'],
  ['--dirty', ''],
  ['--no-dirty'],
  ['--broken'],
  ['--broken', '-b'],
  ['--no-broken'],
  ['--debug'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('')],
  [operand('HEAD'), operand('')],
  [operand('HEAD'), operand('HEAD')],
  [operand('v1')],
  [operand('missing')],
  [operand('HEAD:file')],
  [['--'], operand('-')],
  [['--'], operand('--all')],
  [['--'], operand('--annotate-stdin')],
  [['--'], operand('-x')],
  [['--'], operand('--')],
  [operand('HEAD'), ['--'], operand('--all')],
];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [
    ['add', '--', 'file'],
    ['commit', '-qm', 'seed'],
    ['tag', '-a', '-m', 'v1', 'v1'],
    ['tag', 'light'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['describe', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = result.status !== 0 && DELEGATED.some((pattern) => pattern.test(diagnostic));
    const site = result.status !== 0 && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command: 'describe', tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with one commit, the annotated tag v1 and the lightweight tag light; clean work tree; empty file-backed stdin`,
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
    const family = `${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  // A native success whose operand name-rev read as an option is a deliberate type-git refusal.
  const expected = (row) => row.valid && !optionWordForNameRev(row.tokens);
  const types = `// Generated by node scripts/describe-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'describe'>[]> = [CheckedCommandArguments<'describe', A, ${profile}>] extends [never] ? false : true;\nexport type NativeDescribeClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${expected(row)} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/describe-closure-corpus.json', root), fixture],
    [new URL('test/types/describe-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent describe closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}

/**
 * Whether --contains is in effect and an operand starts with '-' (other than a lone '-'):
 * describe then hands that word to name-rev, which reads it as an option.
 */
export function optionWordForNameRev(tokens) {
  let contains = false;
  for (const token of tokens) {
    if (!Array.isArray(token)) continue;
    if (token[0] === '--contains') contains = true;
    if (token[0] === '--no-contains') contains = false;
  }
  return (
    contains &&
    tokens.some((token) => !Array.isArray(token) && token.operand.startsWith('-') && token.operand !== '-')
  );
}
