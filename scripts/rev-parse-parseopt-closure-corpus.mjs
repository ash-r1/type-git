// Independent native oracle for the rev-parse --parseopt and rev-parse --sq-quote completion
// closures (docs/design/audit-completion.md). cmd_parseopt runs one ordinary option pass with
// PARSE_OPT_KEEP_DASHDASH before it reads stdin, and the first retained word must be --; the
// words after it are parsed by the option specification read from stdin, so their outcomes are
// recorded as delegated. cmd_sq_quote has no option parser and quotes every word. Each word of a
// fixed vocabulary is run with each tail, and every ordered pair of distinct known words with the
// separator and with a separator and one argument. The corpus witnesses the closure's mappings;
// it is not a completeness argument.
//
//   node scripts/rev-parse-parseopt-closure-corpus.mjs [--check]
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
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-rev-parse-parseopt-closure-')));
const directory = join(base, 'work');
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
/** The option specification every --parseopt case reads from stdin. */
const SPEC = 'probe [<options>]\n--\nf,flag    a flag\nv,value=  a value\n';
/** Execute native Git with the specification as file-backed stdin and report abnormal termination. */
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
/** Refusals decided by the argv before the separator in the baseline Git, labeled by obligation. */
const RULES = [
  [/^error: (option|switch|unknown option|unknown switch|ambiguous option|did you mean)[: ]/, 'parse-options'],
  [/^usage: git rev-parse --parseopt /, 'separator'],
];
const WORDS = [
  ['-h'],
  ['--help'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--keep-dashdash'],
  ['--no-keep-dashdash'],
  ['--stop-at-non-option'],
  ['--no-stop-at-non-option'],
  ['--stuck-long'],
  ['--no-stuck-long'],
  // Spellings the typed arguments do not offer.
  ['--keep'],
  ['--no-k'],
  ['--stu'],
  ['--s'],
  ['--no-s'],
  ['--keep-dashdash=1'],
  ['--no-help-all'],
  ['-k'],
  ['--end-of-options'],
  ['-'],
];
/** Abbreviations, --end-of-options and a lone - as an option word, which the typed arguments cannot spell (a type-git restriction). */
const UNSPELLED = ['--keep', '--no-k', '--stu', '--end-of-options', '-'];
/** Words the typed arguments cannot name at all; rows that use them are not argument types. */
const UNTYPED = [...UNSPELLED, '--s', '--no-s', '--keep-dashdash=1', '--no-help-all', '-k'];
const UNPAIRED = ['--git-completion-helper-all', '--keep', '--no-k', '--stu', '--s', '--no-s', '--keep-dashdash=1', '--no-help-all', '-k', '--end-of-options', '-'];
const TAILS = [
  [],
  [['--']],
  [['--'], operand('-f')],
  [['--'], operand('--flag')],
  [['--'], operand('-v'), operand('x')],
  [['--'], operand('arg'), operand('-f')],
  [['--'], operand('')],
  [['--'], operand('--')],
  [['--'], operand('--'), operand('-f')],
  [['--'], operand('-x')],
  [['--'], operand('-v')],
  [['--'], operand('--flag=1')],
  [['--'], operand('-h')],
  [['--'], operand('--help-all')],
  [['--'], operand('--git-completion-helper')],
  [['--'], operand('--keep-dashdash')],
  [operand('arg')],
  [operand('arg'), ['--']],
  [operand(''), ['--']],
  [operand('-')],
  [operand('-h')],
  [operand('--help-all')],
  [operand('--git-completion-helper')],
  [operand('-h'), ['--']],
];
const QUOTED = [
  [],
  [operand('')],
  [operand('a b')],
  [operand("it's")],
  [operand('!')],
  [operand('--')],
  [operand('-h')],
  [operand('--help-all')],
  [operand('--git-completion-helper')],
  [operand('--parseopt')],
  [operand('--sq-quote')],
  [operand('--'), operand('-h')],
  [operand('a\nb'), operand('')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), SPEC);
  await mkdir(directory);
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const cases = [];
  const unexpected = [];
  const record = (command, tokens) => {
    const argv = [...command.split(' '), ...serialize(tokens)];
    const result = git(argv);
    if (![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Help prints the --parseopt usage on stdout; a refusal prints it on stderr. Under
    // PARSE_OPT_SHELL_EVAL the specification's own help and refusals show its usage line.
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const help = (result.status === 0 || result.status === 129) && diagnostic === '' && /^usage: git rev-parse --parseopt /.test(result.stdout);
    // parseopt_opts has no option that takes a value, so the first retained -- ends the first pass.
    // When the argv cut after it succeeds, the first pass accepted these words and the outcome
    // belongs to the stdin specification.
    const separator = argv.indexOf('--', 2);
    const specification = command === 'rev-parse --parseopt' && result.status !== 0 && !help && separator >= 0 && git(argv.slice(0, separator + 1)).status === 0;
    const refused = result.status !== 0 && !help;
    const site = refused && !specification ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = specification ? 'input-specification' : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({
      command,
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...((!refused || specification) && tokens.some((token) => Array.isArray(token) && UNSPELLED.includes(token[0])) ? { restricted: 'spelling' } : {}),
      ...(command === 'rev-parse --sq-quote' ? { stdout: result.stdout } : {}),
    });
  };
  for (const tail of TAILS) {
    record('rev-parse --parseopt', tail);
    for (const first of WORDS) record('rev-parse --parseopt', [first, ...tail]);
  }
  const paired = WORDS.filter((word) => !UNPAIRED.includes(word[0]));
  for (const tail of [[['--']], [['--'], operand('-f')]]) {
    for (const first of paired) {
      for (const second of paired) if (first !== second) record('rev-parse --parseopt', [first, second, ...tail]);
    }
  }
  // An unknown word spelled as an operand: help before it exits first, after it Git refuses.
  for (const tokens of [
    [operand('--bogus'), ['--']],
    [['--help'], operand('--bogus'), ['--']],
    [operand('--bogus'), ['--help'], ['--']],
  ]) {
    record('rev-parse --parseopt', tokens);
  }
  for (const tokens of QUOTED) record('rev-parse --sq-quote', tokens);
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile: `Git ${baseline}; outside any repository; no global or system configuration; file-backed stdin holding the option specification ${JSON.stringify(SPEC)}`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows and unknown spellings are not argument types.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.restricted && !candidate.tokens.some((token) => Array.isArray(token) && UNTYPED.includes(token[0])))) {
    const family = `${row.command}:${row.exit ?? ''}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    // Every word of the vocabulary keeps its single-word row, so each exit spelling is pinned.
    if (row.tokens.length === 1 || (taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/rev-parse-parseopt-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends 'rev-parse --parseopt' | 'rev-parse --sq-quote', A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeRevParseParseoptClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/rev-parse-parseopt-closure-corpus.json', root), fixture],
    [new URL('test/types/rev-parse-parseopt-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent rev-parse --parseopt and --sq-quote closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
