// Independent native oracle for the init completion closure (docs/design/audit-completion.md).
// Every argv-decided refusal site of cmd_init_db and the --shared callback is exercised by each
// single word of a fixed vocabulary with each operand shape, and by every ordered pair of
// distinct words with no operand and with one directory. Each case runs in a fresh, empty
// working directory. Invalid initial branch names are also run against an existing repository,
// where Git only warns: type-git refuses them in both states (a type-git restriction). The
// corpus witnesses the closure's mappings; it is not a completeness argument.
//
//   node scripts/init-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-init-closure-'));
const caseRoot = join(base, 'case');
const directory = join(caseRoot, 'work');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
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
  [/^usage: git init /, 'arity'],
  [/^fatal: options '--separate-git-dir' and '--bare' cannot be used together$/, 'bare-separate'],
  [/^fatal: unknown hash algorithm '.*'$/, 'object-format'],
  [/^fatal: unknown ref storage format '.*'$/, 'ref-format'],
  [/^fatal: problem with core\.sharedRepository filemode value /, 'shared-values'],
  [/^fatal: bad (boolean|numeric) config value '.*' for 'arg'/, 'shared-values'],
  [/^fatal: invalid initial branch name: /, 'initial-branch'],
  [/^fatal: cannot mkdir /, 'mkdir'],
  [/^fatal: The empty string is not a valid path$/, 'separate-git-dir-path'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
const SHARED = [
  'group', 'umask', 'all', 'world', 'everybody', 'true', 'false', 'TRUE', 'Group', 'on', '',
  '1k', '0x10', '08', '0', '1', '2', '3', '0640', '0660', '0600', '0400', '0044', '0700', '-1',
  '+0660', ' 0660', '0660 ', '01600', '0777', '99999999999999999999', '077777777777', 'bogus',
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
  ['--bare'],
  ['--no-bare'],
  ['--template', '../tpl'],
  ['--template', ''],
  ['--no-template'],
  ['--shared'],
  ['--shared', 'group'],
  ['--shared', '0400'],
  ['--shared', 'bogus'],
  ['--no-shared'],
  ['--separate-git-dir', '../sep'],
  ['--separate-git-dir', ''],
  ['--no-separate-git-dir'],
  ['-b', 'main'],
  ['-b', ''],
  ['-b', 'a..b'],
  ['--initial-branch', 'HEAD'],
  ['--no-initial-branch'],
  ['--object-format', 'sha1'],
  ['--object-format', 'sha256'],
  ['--object-format', 'SHA1'],
  ['--object-format', ''],
  ['--no-object-format'],
  ['--ref-format', 'files'],
  ['--ref-format', 'reftable'],
  ['--ref-format', 'bogus'],
  ['--ref-format', ''],
  ['--no-ref-format'],
];
const OPERANDS = [
  [],
  [operand('r')],
  [operand('a/b/r')],
  [operand('')],
  [operand('.')],
  [operand('r'), operand('s')],
];
/** Initial branch names, checked independently with git check-ref-format. */
const NAMES = ['', 'main', 'a/b', 'a..b', 'HEAD', '-x', 'a.lock', 'a b', 'x~1', 'a/.b', '.a', 'a/', 'a//b', 'a@{b', '@', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\\b', 'a.', '/a'];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const cases = [];
  const unexpected = [];
  /** Run one case in a fresh working directory, optionally holding an existing repository. */
  const record = async (tokens, state = 'empty') => {
    await rm(caseRoot, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    if (state === 'existing' && git(['init', '-q', 'r']).status !== 0) throw new Error('Cannot seed an existing repository');
    const argv = ['init', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // A help exit prints usage on stdout with status 129; the builder accepts it like Git's parser.
    const help = (result.status === 0 || result.status === 129) && /^usage: git init /.test(result.stdout);
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const site = result.status !== 0 && !help ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !help && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Git ignores the initial branch when it reinitializes; the name is still one that Git
    // refuses for every new repository.
    const ignoredBranch = /^warning: re-init: ignored --initial-branch=/m.test(result.stderr);
    cases.push({
      command: 'init',
      state,
      tokens,
      argv,
      valid: result.status === 0 || help,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(ignoredBranch ? { ignoredInitialBranch: true } : {}),
    });
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) await record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // --no-shared is not paired and -- only ends the options before an operand.
  const paired = WORDS.filter((word) => word[0] !== '--no-shared');
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) await record([first, second, ...tail]);
    }
  }
  for (const value of SHARED) {
    for (const tail of OPERANDS.slice(0, 2)) await record([['--shared', value], ...tail]);
  }
  for (const name of NAMES) {
    const refname = git(['check-ref-format', `refs/heads/${name}`], base).status === 0;
    for (const option of ['-b', '--initial-branch']) {
      await record([[option, name], operand('r')]);
      await record([[option, name], operand('r')], 'existing');
    }
    const row = cases.at(-4);
    if (row.valid !== refname) throw new Error(`check-ref-format disagrees with init for ${JSON.stringify(name)}`);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh empty working directory for every case (state empty), or one holding the repository r (state existing); no global or system configuration; empty file-backed stdin; ../tpl does not exist`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  // The --shared mode grammar is checked by the runtime builder only; the compiler accepts it
  // as a broad string. Unknown spellings such as --no-shared are not argument types at all.
  for (const row of cases.filter((candidate) => candidate.state === 'empty' && !['shared-values', 'parse-options'].includes(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  // The completion words exit only as the single word; after -q the parser reaches them as
  // unknown options. Both outcomes are checked literally for both spellings.
  for (const word of ['--git-completion-helper', '--git-completion-helper-all']) {
    for (const tokens of [[[word]], [['-q'], [word]]]) {
      const row = cases.find((candidate) => candidate.state === 'empty' && JSON.stringify(candidate.tokens) === JSON.stringify(tokens));
      if (row === undefined) throw new Error(`Missing completion case ${JSON.stringify(tokens)}`);
      if (!typeRows.includes(row)) typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/init-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'init'>[]> = [CheckedCommandArguments<'init', A, ${profile}>] extends [never] ? false : true;\nexport type NativeInitClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/init-closure-corpus.json', root), fixture],
    [new URL('test/types/init-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent init closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
