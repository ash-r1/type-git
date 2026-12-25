// Independent native oracle for the `lfs track` and `lfs untrack` completion closures
// (docs/design/audit-completion.md, "Git LFS closures"). Every typed word of both commands
// is run alone with each operand shape, and every ordered pair of distinct `lfs track` words
// is run with no operand and with one pattern. Each case runs in a fresh repository. A few
// cases run in a repository whose index holds `.gitignore`, where git-lfs refuses patterns
// that match only blocklisted files (a repository-state refusal left to git-lfs). The corpus
// witnesses the closures' mappings; it is not a completeness argument.
//
//   PATH=<git ${baseline}>:<git-lfs 3.8.0>:$PATH node scripts/lfs-track-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-lfs-track-closure-'));
const directory = join(base, 'work');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'A',
  GIT_AUTHOR_EMAIL: 'a@example.com',
  GIT_COMMITTER_NAME: 'A',
  GIT_COMMITTER_EMAIL: 'a@example.com',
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
/** A boolean value attaches with '=' (pflag reads `-j=false` too); other words stand alone. */
const serialize = (tokens) =>
  tokens.flatMap((token) => (!Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`]));
/** Refusals decided by argv or repository state in git-lfs 3.8.0, labeled by obligation. */
const RULES = [
  [/^--json option can't be combined with arguments$/, 'json-arguments'],
  [/^Error: unknown (shorthand )?flag: /, 'parser'],
  [/^Error: invalid argument /, 'parser'],
  [/^Pattern '.*' matches forbidden file '.*'\./, 'blocklist'],
];
const TRACK = [
  ['-h'],
  ['--help'],
  ['--help', false],
  ['--'],
  ['-l'],
  ['--lockable'],
  ['--lockable', false],
  ['--not-lockable'],
  ['-v'],
  ['--verbose'],
  ['-d'],
  ['--dry-run'],
  ['--dry-run', false],
  ['--no-modify-attrs'],
  ['--no-excluded'],
  ['--filename'],
  ['-j'],
  ['--json'],
  ['--json', true],
  ['--json', false],
  ['-j', false],
];
/** Attached values for the remaining boolean flags; they share one pflag path, so they run alone. */
const TRACK_VALUES = [
  ['-h', false],
  ['-l', false],
  ['--not-lockable', false],
  ['--not-lockable', true],
  ['-v', false],
  ['--verbose', false],
  ['-d', false],
  ['--no-modify-attrs', false],
  ['--no-excluded', false],
  ['--filename', false],
  ['--filename', true],
];
/** Words whose pairs decide the json arity rule and its interaction with help. */
const JSON_HELP = new Set(['-h', '--help', '-j', '--json']);
const UNTRACK = [['-h'], ['--help'], ['--help', false], ['--']];
const OPERANDS = [
  [],
  [operand('x')],
  [operand('*.bin')],
  [operand('')],
  [operand('-x')],
  [operand('.git/x')],
  [operand('x'), operand('y')],
];
/** Patterns run where the index holds `.gitignore` and `a.bin`. */
const BLOCKLISTED = [
  [operand('.gitignore')],
  [operand('.git*')],
  [operand('*')],
  [operand('.gitignore'), operand('a.bin')],
  [['--dry-run'], operand('.gitignore')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (!git(['lfs', 'version'], base).stdout.startsWith('git-lfs/3.8.0 ')) throw new Error('The oracle requires git-lfs 3.8.0');
  const cases = [];
  const unexpected = [];
  /** Run one case in a fresh repository, optionally with blocklisted files in its index. */
  const record = async (command, tokens, state = 'empty') => {
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    if (git(['init', '-q']).status !== 0) throw new Error('Cannot create a repository');
    if (state === 'blocklisted') {
      await writeFile(join(directory, '.gitignore'), 'tmp\n');
      await writeFile(join(directory, 'a.bin'), 'a\n');
      if (git(['add', '.gitignore', 'a.bin']).status !== 0) throw new Error('Cannot seed the index');
    }
    const argv = [...command.split(' '), ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 2, 127].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const lines = `${result.stderr}\n${result.stdout}`.split('\n');
    const diagnostic = result.status === 0 ? '' : (lines.find((line) => RULES.some(([pattern]) => pattern.test(line))) ?? lines.find(Boolean) ?? '');
    const site = result.status !== 0 ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && site === undefined) unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    // cobra prints the usage on stdout and exits 0 for an active help flag.
    const help = result.status === 0 && /^git lfs (un)?track /.test(result.stdout) && !/^(Tracking|Untracking|Listing)/m.test(result.stdout);
    cases.push({
      command,
      state,
      tokens,
      argv,
      valid: result.status === 0,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site } : {}),
    });
  };
  for (const [command, words] of [
    ['lfs track', [...TRACK, ...TRACK_VALUES]],
    ['lfs untrack', UNTRACK],
  ]) {
    for (const tail of OPERANDS) for (const first of words) await record(command, [first, ...tail]);
  }
  // A word after -- is an operand in typed arguments, so -- only ends the options before one.
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of TRACK) {
      if (first[0] === '--') continue;
      for (const second of TRACK) if (first !== second && second[0] !== '--') await record('lfs track', [first, second, ...tail]);
    }
  }
  for (const tokens of BLOCKLISTED) await record('lfs track', tokens, 'blocklisted');
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline} and git-lfs 3.8.0; a fresh repository for every case (state empty), or one whose index holds .gitignore and a.bin (state blocklisted); no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => candidate.state === 'empty')) {
    // Pairs of json and help words each get a row of their own: they decide the json arity
    // rule and how an active help flag overrides it.
    const pair =
      row.tokens.length >= 2 &&
      Array.isArray(row.tokens[1]) &&
      row.tokens.slice(0, 2).every((word) => JSON_HELP.has(word[0]))
        ? `:${JSON.stringify(row.tokens.slice(0, 2))}`
        : '';
    // A dash operand before and after -- keeps a row of its own: CobraDashOperandRejected must
    // refuse the first and, through ParsingEnded, accept the second.
    const dash = row.tokens.some((token) => !Array.isArray(token) && token.operand.startsWith('-'))
      ? `:dash:${row.tokens.some((token) => Array.isArray(token) && token[0] === '--')}`
      : '';
    const family = `${row.command}:${row.site ?? row.exit ?? 'ok'}:${row.tokens.length}${pair}${dash}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/lfs-track-closure-corpus.mjs from independent git-lfs outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends 'lfs track' | 'lfs untrack', A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeLfsTrackClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/lfs-track-closure-corpus.json', root), fixture],
    [new URL('test/types/lfs-track-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent lfs track/untrack closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
