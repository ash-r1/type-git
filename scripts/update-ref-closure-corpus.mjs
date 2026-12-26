// Independent native oracle for the update-ref completion closure
// (docs/design/audit-completion.md). Every word of a fixed vocabulary runs alone and with each
// operand shape, and every ordered pair of distinct words runs with no operand and with a ref
// and value. Cases run in one repository with one commit on main, with empty file-backed stdin,
// so --stdin reads no command; HEAD, main and the refs a case writes are reset after every case.
// Object names and ref updates that Git decides at runtime are recorded as delegated, with the
// outcome of the same argv once valid values replace them. The stdin protocol is runtime input.
// The corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/update-ref-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-update-ref-closure-')));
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
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );
/** Refusals decided by argv, labeled by obligation. */
const RULES = [
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^usage: git update-ref /, 'usage'],
  [/^fatal: Refusing to perform update with empty message\.$/, 'message'],
  [/^fatal: --batch-updates can only be used with --stdin$/, 'batch-updates'],
  [/^fatal: update_ref failed for ref '.*': refusing to update (pseudoref|ref with bad name) /, 'refnames'],
  [/^error: refusing to update (pseudoref|ref with bad name) /, 'refnames'],
];
/** Refusals decided at runtime, recorded with the outcome once valid values replace them. */
const DELEGATED = [
  [/^fatal: .*: not a valid (old )?SHA1$/, 'object-names'],
  [/^(fatal: update_ref failed for ref '[^']*': )?(error: )?cannot lock ref /, 'ref-updates'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['-m', 'x'],
  ['-m', ''],
  ['-d'],
  ['--no-deref'],
  ['--deref'],
  ['-z'],
  ['--stdin'],
  ['--no-stdin'],
  ['--create-reflog'],
  ['--no-create-reflog'],
  ['--batch-updates'],
  ['-0'],
  ['--no-batch-updates'],
];
/** Words that only exit as the sole parser word; paired, they are unknown options. */
const SOLE = [['--git-completion-helper'], ['--git-completion-helper-all']];
const REF = 'refs/heads/x';
const NULL_OID = '0'.repeat(40);
const OPERANDS = [
  [],
  [operand(REF)],
  [operand(REF), operand('HEAD')],
  [operand(REF), operand('HEAD'), operand('')],
  [operand(REF), operand('HEAD'), operand(NULL_OID)],
  [operand(REF), operand('HEAD'), operand('HEAD'), operand('HEAD')],
  [operand(REF), operand('nope')],
  [operand(REF), operand('')],
  [operand(REF), operand(NULL_OID)],
  [operand('x'), operand('HEAD')],
  [operand(''), operand('HEAD')],
  [operand('bad..ref'), operand('HEAD')],
  [operand('HEAD'), operand('HEAD')],
  [operand('FETCH_HEAD'), operand('HEAD')],
  [operand('refs/heads/x.lock'), operand('HEAD')],
  [operand('MERGE_HEAD'), operand('HEAD')],
  [operand('x'), operand(NULL_OID)],
  [operand('X_HEAD'), operand(NULL_OID)],
  [operand('refs/heads/x'), operand('0'.repeat(64))],
  [operand('x'), operand('0'.repeat(64))],
  [['--'], operand('-x'), operand('HEAD')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'a\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', 'a'],
    ['commit', '-q', '-m', 'a'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const commit = git(['rev-parse', 'HEAD']).stdout.trim();
  /** Put HEAD, main and the refs a case may write back to the seeded state. */
  const reset = async () => {
    await writeFile(join(directory, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    await mkdir(join(directory, '.git', 'refs', 'heads'), { recursive: true });
    await writeFile(join(directory, '.git', 'refs', 'heads', 'main'), `${commit}\n`);
    for (const name of ['x', 'FETCH_HEAD', 'refs/heads/x', 'refs/heads/x.lock', 'logs/x', 'logs/refs/heads/x']) {
      await rm(join(directory, '.git', name), { force: true });
    }
  };
  const cases = [];
  const unexpected = [];
  /** The outcome of the same argv once a missing object or a lock failure no longer applies. */
  const resolve = async (tokens, delegated) => {
    if (delegated === 'ref-updates') return true;
    const replaced = tokens.map((token) =>
      // The SHA-256 null object ID does not resolve in this SHA-1 repository; it stands for the
      // null object ID of a SHA-256 repository, so the SHA-1 one takes its place.
      Array.isArray(token) ? token : token.operand === 'nope' ? operand('HEAD') : token.operand === '0'.repeat(64) ? operand(NULL_OID) : token,
    );
    const result = git(['update-ref', ...serialize(replaced)]);
    await reset();
    return result.status === 0 || DELEGATED.some(([pattern, id]) => id === 'ref-updates' && pattern.test(result.stderr.split('\n')[0]));
  };
  const record = async (tokens) => {
    const argv = ['update-ref', ...serialize(tokens)];
    const result = git(argv);
    await reset();
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = /^usage: git update-ref /.test(result.stdout) && result.status === 0;
    const refused = result.status !== 0;
    const diagnostic = (result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '') || (refused ? (result.stdout.split('\n').find((line) => /^usage:/.test(line)) ?? '') : '');
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command: 'update-ref',
      tokens,
      argv,
      valid: !refused,
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated, resolved: await resolve(tokens, delegated) } : {}),
    });
  };
  for (const tail of OPERANDS) {
    await record(tail);
    for (const first of [...WORDS, ...SOLE]) await record([first, ...tail]);
  }
  for (const tail of [OPERANDS[0], OPERANDS[2]]) {
    for (const first of WORDS) {
      for (const second of WORDS) if (first !== second) await record([first, second, ...tail]);
    }
  }
  for (const tokens of [
    // A missing -m value (the option is the last word) is refused; the empty message is refused
    // after parsing, so a later -h still exits.
    [['-m']],
    [operand(REF), ['-m']],
    [['-m', ''], ['-h']],
    [['-m', ''], ['-m', 'x'], operand(REF), operand('HEAD')],
    [['-m', 'x'], ['-m', ''], operand(REF), operand('HEAD')],
    // The empty message is refused before the stdin and mode checks.
    [['-m', ''], ['--stdin'], operand(REF)],
    [['-m', ''], ['--batch-updates']],
    // Final states of negated words.
    [['--stdin'], ['--no-stdin'], operand(REF), operand('HEAD')],
    [['--batch-updates'], ['--no-batch-updates'], operand(REF), operand('HEAD')],
    [['-d'], ['--stdin']],
    [['-z'], ['--stdin'], ['--batch-updates']],
    [['-d'], ['-z'], operand(REF)],
    [['--batch-updates'], ['-z']],
    [['-d'], operand(REF), operand('HEAD'), operand('HEAD')],
    [['-d'], operand(''), ['--'], operand(REF)],
    // refname_is_safe accepts names that check_refname_format refuses, and the reverse.
    [operand('refs/heads/a..b'), operand(NULL_OID)],
    [operand('refs//x'), operand(NULL_OID)],
    [operand('refs/heads/a.lock'), operand(NULL_OID)],
    [['-d'], operand('refs/heads/a..b')],
    [['-d'], operand('refs//x')],
    [['-d'], operand('refs/heads/a/../b')],
  ]) {
    await record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  // One case per line keeps the fixture short to read and to review.
  const fixture = `{\n  "profile": ${JSON.stringify(`Git ${baseline}; one repository with one commit on main; each case starts without refs/heads/x; no global or system configuration; empty file-backed stdin`)},\n  "cases": [\n${cases.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
  // Literal checks keep two rows per diagnostic family and length; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  // refname_is_safe (a delete, or an update to the null object ID) is checked by the runtime
  // builder only; the compiler accepts those names.
  const runtimeOnly = (row) =>
    row.site === 'refnames' &&
    row.tokens.some((token) => (Array.isArray(token) ? token[0] === '-d' : /^0+$/.test(token.operand)));
  for (const row of cases.filter((candidate) => !candidate.delegated && candidate.site !== 'parse-options' && !runtimeOnly(candidate))) {
    const family = `${row.diagnostic}:${row.tokens.length}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/update-ref-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'update-ref'>[]> = [CheckedCommandArguments<'update-ref', A>] extends [never] ? false : true;\nexport type NativeUpdateRefClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/update-ref-closure-corpus.json', root), fixture],
    [new URL('test/types/update-ref-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent update-ref closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
