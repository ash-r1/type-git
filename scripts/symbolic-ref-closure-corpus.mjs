// Independent native oracle for the symbolic-ref completion closure
// (docs/design/audit-completion.md). Every argv-decided refusal of cmd_symbolic_ref is exercised
// by each single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with one name and with a name and a target. Each case runs in a fresh copy of a
// repository whose HEAD points at main and whose SYM points at main. Outcomes decided by the
// refs or the ref store are recorded as delegated. The corpus witnesses the closure's mappings;
// it is not a completeness argument.
//
//   node scripts/symbolic-ref-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-symbolic-ref-closure-')));
const seed = join(base, 'seed');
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
  [/^usage: git symbolic-ref /, 'arity'],
  [/^fatal: Refusing to perform update with empty message$/, 'message'],
  [/^fatal: deleting 'HEAD' is not allowed$/, 'delete-head'],
  [/^fatal: Refusing to point HEAD outside of refs\/$/, 'head-target'],
  [/^fatal: Refusing to set '.*' to invalid ref '.*'$/, 'target-format'],
  [/^error: refusing to update (ref with bad name|pseudoref) '.*'$/, 'update-name'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Refusals decided by the refs, recorded but not compared with the builder. */
const DELEGATED = [
  [/^fatal: No such ref: /, 'refs'],
  [/^fatal: ref .* is not a symbolic ref$/, 'refs'],
  [/^fatal: Cannot delete .*, not a symbolic ref$/, 'refs'],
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
  ['-d'],
  ['--delete'],
  ['--no-delete'],
  ['--short'],
  ['--no-short'],
  ['--recurse'],
  ['--no-recurse'],
  ['-m', 'why'],
  ['-m', ''],
  ['--no-m'],
  ['--short=1'],
];
const OPERANDS = [
  [],
  [operand('HEAD')],
  [operand('SYM')],
  [operand('refs/heads/main')],
  [operand('')],
  [operand('HEAD'), operand('refs/heads/x')],
  [operand('HEAD'), operand('heads/x')],
  [operand('HEAD'), operand('refs/heads/a..b')],
  [operand('HEAD'), operand('refs/')],
  [operand('FOO'), operand('x')],
  [operand('FOO'), operand('HEAD')],
  [operand('FOO'), operand('')],
  [operand('FOO'), operand('-x')],
  [operand('a..b'), operand('refs/heads/x')],
  [operand(''), operand('refs/heads/x')],
  [operand('head'), operand('heads/x')],
  [operand('HEAD'), operand('refs/heads/x'), operand('extra')],
  [operand('a..b')],
  [operand('foo')],
  [operand('refs/heads/')],
  [operand('@')],
  [operand('refs/heads/@'), operand('refs/heads/main')],
  [operand('@'), operand('refs/heads/main')],
  [operand('foo'), operand('refs/heads/main')],
  [operand('FETCH_HEAD'), operand('refs/heads/main')],
  [operand('ORIG_HEAD'), operand('refs/heads/main')],
  [operand('refs/a/../b'), operand('refs/heads/main')],
  [operand('refs/heads//x'), operand('refs/heads/main')],
  [operand('refs/heads/a b'), operand('refs/heads/main')],
  [operand('FOO'), operand('@')],
  [operand('FOO'), operand('refs/heads/@')],
  [operand('FOO'), operand('refs/heads/a*')],
  [operand('FOO'), operand('refs/heads/x.lock')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(seed);
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['commit', '-q', '--allow-empty', '-m', 'a'],
    ['symbolic-ref', 'SYM', 'refs/heads/main'],
  ]) {
    if (git(args, seed).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = async (tokens) => {
    await rm(directory, { recursive: true, force: true });
    await cp(seed, directory, { recursive: true });
    const argv = ['symbolic-ref', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Help prints usage on stdout; an arity refusal prints it on stderr. Exit 1 is a quiet
    // answer unless Git reports an error.
    const help = (result.status === 0 || result.status === 129) && /^usage: git symbolic-ref /.test(result.stdout);
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const refused = (result.status >= 128 && !help) || (result.status === 1 && diagnostic !== '');
    // check_symref finds no ref for a name that check-ref-format refuses; other names it cannot
    // find (a symbolic ref loop, for example) depend on the refs. The name is checked
    // independently with git check-ref-format.
    const lookup = diagnostic.match(/^fatal: No such ref: (.*)$/)?.[1];
    const badName = lookup !== undefined && git(['check-ref-format', '--allow-onelevel', lookup], base).status !== 0;
    const site = refused ? (badName ? 'lookup-name' : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1]) : undefined;
    const delegated = refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'symbolic-ref',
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
    await record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') await record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // unknown words are not paired and -- only ends the options before an operand.
  const paired = WORDS.filter((word) => !['--no-m', '--short=1', '--git-completion-helper-all'].includes(word[0]));
  for (const tail of [OPERANDS[2], OPERANDS[5]]) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) await record([first, second, ...tail]);
    }
  }
  // Options after operands and dash targets after --.
  for (const tokens of [
    [operand('SYM'), ['-d']],
    [operand('HEAD'), ['-m', ''], operand('refs/heads/x')],
    [operand('HEAD'), ['-d'], operand('refs/heads/x')],
    [['--'], operand('FOO'), operand('-x')],
    [['--'], operand('HEAD'), operand('-x')],
  ]) {
    await record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; a fresh copy for every case of one repository with one commit on main, HEAD and SYM pointing at refs/heads/main, files ref storage; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types.
  const typeRows = [];
  const taken = new Map();
  // The update-name grammar is checked by the runtime builder only; the compiler accepts it as a
  // broad string.
  for (const row of cases.filter((candidate) => !candidate.delegated && !['parse-options', 'update-name'].includes(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/symbolic-ref-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'symbolic-ref'>[]> = [CheckedCommandArguments<'symbolic-ref', A, ${profile}>] extends [never] ? false : true;\nexport type NativeSymbolicRefClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/symbolic-ref-closure-corpus.json', root), fixture],
    [new URL('test/types/symbolic-ref-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent symbolic-ref closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
