// Independent native oracle for the `lfs status`, `lfs ls-files`, `lfs install`,
// `lfs install hooks`, `lfs uninstall`, `lfs uninstall hooks`, `lfs env` and `lfs version`
// completion closures
// (docs/design/audit-completion.md, "Git LFS closures"). Every typed word of each command is
// run alone with each operand shape, and every ordered pair of distinct words is run with the
// first operand shapes. Each case runs in a fresh repository with one empty commit and fresh
// global and system configuration files. The corpus witnesses the closures' mappings; it is
// not a completeness argument.
//
//   PATH=<git ${baseline}>:<git-lfs 3.8.0>:$PATH node scripts/lfs-status-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-lfs-status-closure-'));
const directory = join(base, 'work');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_GLOBAL: join(base, 'global-config'),
  GIT_CONFIG_SYSTEM: join(base, 'system-config'),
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
    if (result.error || result.signal) {
      throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    }
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/**
 * Pattern lists that wildmatch v2.0.1 parses or panics on (see lfs-transfer-closure-corpus.mjs),
 * each run with -I and --exclude and with no operand or one reference.
 */
const PATTERNS = [
  '[[:bogus:]]',
  '[[:alpha',
  'x[a-',
  'x[a-\\\\\\',
  'a/[a-/b',
  '[a-,b',
  'ok,[[:x:]]',
  'x/[^[:nope:]]',
  '[[:ALPHA:]]',
  '[[:d\u0130git:]]',
  '\\[[:x:]]',
  'x[a\\',
  'a[',
  ' , ',
];
/**
 * A boolean value attaches with '=' (pflag reads `-j=false` too); a string value attaches to
 * a long flag and follows a short one as its own word, as the strict builder spells them.
 */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : typeof token[1] === 'string' && !token[0].startsWith('--')
          ? token
          : [`${token[0]}=${token[1]}`],
  );

/**
 * Refusals in git-lfs 3.8.0, labeled by obligation. Sites in DELEGATED are decided by
 * repository state or object resolution; the strict builder accepts their arguments.
 */
const RULES = [
  [/^Error: unknown (shorthand )?flag: /, 'parser'],
  [/^Error: invalid argument /, 'parser'],
  [/^Cannot use --all with explicit reference$/, 'all-reference'],
  [/^Did you mean `git lfs ls-files --all --` \?$/, 'all-operand'],
  [/^Cannot use --deleted with reference range$/, 'deleted-range'],
  // git ls-tree reads an empty name or a dash-prefixed one as no tree or as an option; git
  // rev-list --stdin refuses a dash-prefixed line it does not know.
  [/^Could not scan for Git LFS tree: error in `git ls-tree`: exit status 128 fatal: Not a valid object name $/, 'empty-reference'],
  [/^Could not scan for Git LFS tree: .*(unknown option|Not a valid object name -$|bad revision '\^?-|invalid option '-)/, 'dash-reference'],
  [/^Could not scan for Git LFS tree: /, 'object-resolution'],
  [/^Only one of the --local, --system, --worktree, and --file options can be specified\.$/, 'destination'],
  [/^You cannot use --force and --manual options together$/, 'force-manual'],
  // wildmatch v2.0.1 panics while git-lfs builds the --include/--exclude filter.
  [/^panic: (wildmatch: unknown class: |unclosed character class$|wildmatch: unclosed escape$|runtime error: index out of range )/, 'patterns'],
];
const DELEGATED = new Set(['object-resolution']);
const HELP = [['-h'], ['--help'], ['--help', false]];
const COMMANDS = {
  'lfs status': {
    words: [...HELP, ['--'], ['-p'], ['--porcelain'], ['--porcelain', false], ['-j'], ['--json'], ['--json', false]],
    operands: [[], [operand('x')], [operand('')], [operand('-x')]],
  },
  'lfs ls-files': {
    words: [
      ...HELP,
      ['--'],
      ['-l'],
      ['--long'],
      ['--long', false],
      ['-s'],
      ['--size'],
      ['-n'],
      ['--name-only'],
      ['-d'],
      ['--debug'],
      ['-a'],
      ['--all'],
      ['--all', false],
      ['--deleted'],
      ['--deleted', false],
      ['-I', 'x'],
      ['--include', 'x'],
      ['--include', ''],
      ['-X', 'y'],
      ['--exclude', 'y'],
      ['-j'],
      ['--json'],
      ['--json', false],
    ],
    operands: [
      [],
      [operand('HEAD')],
      [operand('HEAD'), operand('HEAD')],
      [operand('HEAD'), operand('HEAD'), operand('HEAD')],
      [operand('')],
      [operand('HEAD'), operand('')],
      [operand(''), operand('HEAD')],
      [operand('missing')],
      [operand('--all')],
      [operand('--branches')],
      [operand('-')],
      [operand('HEAD'), operand('--not')],
      [operand('HEAD\n--branches')],
      [operand('HEAD'), operand('HEAD\n--not')],
    ],
    extra: PATTERNS.flatMap((pattern) =>
      [['-I', pattern], ['--exclude', pattern]].flatMap((word) => [[word], [word, operand('HEAD')]]),
    ),
  },
  'lfs install': {
    words: [
      ...HELP,
      ['--'],
      ['-f'],
      ['--force'],
      ['--force', false],
      ['-l'],
      ['--local'],
      ['--local', false],
      ['-w'],
      ['--worktree'],
      ['--system'],
      ['-s'],
      ['--skip-smudge'],
      ['--skip-repo'],
      ['-m'],
      ['--manual'],
      ['--manual', false],
      ['--file', 'file-config'],
      ['--file', ''],
    ],
    operands: [
      [],
      [operand('x')],
      [operand('-x')],
      [operand('hooks')],
      [operand('x'), operand('hooks')],
      [operand('')],
      [operand(''), operand('hooks')],
      [operand('-')],
      [operand('-'), operand('hooks')],
    ],
    extra: [
      [['--skip-repo'], ['--force'], ['--manual']],
      [['--local'], ['--force'], ['--manual']],
      [['--worktree'], ['--force'], ['--manual']],
      [['--skip-repo'], ['--local'], ['--force'], ['--manual']],
      [['--force', false], ['--manual'], ['--force']],
      // --help consumes the empty word while cobra looks for a subcommand, so hooks runs and
      // rejects the parent-only --force with exit 127.
      [['--force'], ['--help'], operand(''), operand('hooks')],
      [['--help'], operand(''), operand('hooks')],
      // --help also takes -- as its value, so hooks after it still selects the subcommand.
      [['--force'], ['--help'], ['--'], operand('hooks')],
      [['-h'], ['--'], operand('hooks')],
    ],
  },
  'lfs install hooks': {
    words: [...HELP, ['--']],
    operands: [[], [operand('x')], [operand('-x')]],
  },
  'lfs uninstall': {
    words: [
      ...HELP,
      ['--'],
      ['-l'],
      ['--local'],
      ['--local', false],
      ['-w'],
      ['--worktree'],
      ['--system'],
      ['--skip-repo'],
      ['--file', 'file-config'],
      ['--file', ''],
    ],
    operands: [
      [],
      [operand('x')],
      [operand('-x')],
      [operand('hooks')],
      [operand('x'), operand('hooks')],
      [operand('')],
      [operand(''), operand('hooks')],
      [operand('-')],
      [operand('-'), operand('hooks')],
    ],
    // --help takes -- as its value while cobra looks for a subcommand.
    extra: [[['-h'], ['--'], operand('hooks')]],
  },
  'lfs uninstall hooks': {
    words: [...HELP, ['--']],
    operands: [[], [operand('x')], [operand('-x')]],
  },
  // Neither command checks its operands; cobra reads them all as arguments.
  'lfs env': {
    words: [...HELP, ['-h', false], ['--']],
    operands: [[], [operand('x')], [operand('')], [operand('-x')], [operand('-')], [operand('env')]],
  },
  'lfs version': {
    words: [
      ...HELP,
      ['-h', false],
      ['--'],
      ['-c'],
      ['-c', true],
      ['-c', false],
      ['--comics'],
      ['--comics', true],
      ['--comics', false],
    ],
    operands: [
      [],
      [operand('x')],
      [operand('')],
      [operand('-x')],
      [operand('-')],
      [operand('version')],
    ],
  },
};
/** A dash operand is typed only after `--`; the typed builder needs the separator spelled. */
const placeSeparator = (tokens) => {
  const index = tokens.findIndex((token) => !Array.isArray(token));
  if (index < 0) return tokens;
  const words = tokens.slice(0, index);
  const operands = tokens.slice(index);
  if (words.some((word) => word[0] === '--')) return tokens;
  // pflag reads a lone dash as an operand, so it needs no separator.
  return operands.some((token) => token.operand.startsWith('-') && token.operand !== '-')
    ? [...words, ['--'], ...operands]
    : tokens;
};

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) {
    throw new Error(`The oracle requires Git ${baseline}`);
  }
  if (!git(['lfs', 'version'], base).stdout.startsWith('git-lfs/3.8.0 ')) {
    throw new Error('The oracle requires git-lfs 3.8.0');
  }
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  /** Run one case in a fresh repository with fresh global and system configuration. */
  const record = async (command, rawTokens) => {
    const tokens = placeSeparator(rawTokens);
    const argv = [...command.split(' '), ...serialize(tokens)];
    const key = JSON.stringify([command, tokens]);
    if (seen.has(key)) return;
    seen.add(key);
    await rm(directory, { recursive: true, force: true });
    await rm(env.GIT_CONFIG_GLOBAL, { force: true });
    await rm(env.GIT_CONFIG_SYSTEM, { force: true });
    await mkdir(directory, { recursive: true });
    if (git(['init', '-q']).status !== 0) throw new Error('Cannot create a repository');
    if (git(['commit', '-q', '--allow-empty', '-m', 'initial']).status !== 0) {
      throw new Error('Cannot create a commit');
    }
    const result = git(argv);
    if (![0, 1, 2, 127, 128].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const lines = `${result.stderr}\n${result.stdout}`.split('\n');
    const diagnostic =
      result.status === 0
        ? ''
        : (lines.find((line) => RULES.some(([pattern]) => pattern.test(line))) ??
          lines.find(Boolean) ??
          '');
    const site =
      result.status !== 0 ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // cobra prints the usage on stdout and exits 0 for an active help flag; git-lfs has no
    // usage text for lfs version and says so instead.
    const help =
      result.status === 0 &&
      /^(git lfs [a-z-]+( [[<]|\n)|Sorry, no usage text found for ")/.test(result.stdout);
    // type-git refuses a dash-prefixed reference operand of lfs ls-files, even after --, where
    // git-lfs may accept it as a rev-list pseudo-option (docs: cli.lfs.ls-files.dash-reference),
    // and a line feed inside a reference splits it for git rev-list --stdin
    // (cli.lfs.ls-files.newline-reference). cobra looks for a subcommand among the words before
    // it parses flags or prints help, skipping empty words and a lone dash and taking the word
    // after -h or --help as its value even when that word is --, so type-git refuses hooks as
    // any operand of lfs install and lfs uninstall, before or after --, with or without help.
    const operands = tokens.filter((token) => !Array.isArray(token));
    const restricted =
      (command === 'lfs ls-files' &&
        !help &&
        operands
          .slice(0, 2)
          .some((token) => token.operand.startsWith('-') || token.operand.includes('\n'))) ||
      ((command === 'lfs install' || command === 'lfs uninstall') &&
        operands.some((token) => token.operand === 'hooks'));
    cases.push({
      command,
      tokens,
      argv,
      valid: result.status === 0,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site, delegated: DELEGATED.has(site) } : {}),
      ...(restricted ? { restricted } : {}),
    });
  };
  for (const [command, { words, operands, extra = [] }] of Object.entries(COMMANDS)) {
    for (const tokens of extra) await record(command, tokens);
    for (const tail of operands) {
      await record(command, tail);
      for (const first of words) await record(command, [first, ...tail]);
    }
    // A word after -- is an operand in typed arguments, so -- only ends the options.
    for (const tail of operands.slice(0, 2)) {
      for (const first of words) {
        if (first[0] === '--') continue;
        for (const second of words) {
          if (first !== second && second[0] !== '--') await record(command, [first, second, ...tail]);
        }
      }
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline} and git-lfs 3.8.0; a fresh repository with one empty commit for every case; fresh global and system configuration files; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length, and one
  // row per refusal site and word; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  // The type level has no repository context: cli.lfs.install.hook-options-inRepository refuses
  // --force with --manual only at runtime inside a repository, so those rows stay runtime-only
  // unless -l, --local, -w or --worktree makes the refusal decidable from argv.
  const repositoryOnly = (row) =>
    row.site === 'force-manual' &&
    !row.tokens.some(
      (token) =>
        Array.isArray(token) &&
        ['-l', '--local', '-w', '--worktree'].includes(token[0]) &&
        token[1] !== false,
    );
  for (const row of cases.filter((candidate) => !candidate.delegated && !repositoryOnly(candidate))) {
    // The rows of the wildmatch pattern list take their own families, so they add checks
    // rather than displace the rows of the plainer shapes.
    const wildmatch = row.tokens.some(
      (token) =>
        Array.isArray(token) &&
        ['-I', '--include', '-X', '--exclude'].includes(token[0]) &&
        PATTERNS.includes(token[1]),
    );
    const families = [
      `${row.command}:${row.site ?? row.exit ?? 'ok'}${row.restricted ? ':restricted' : ''}:${wildmatch}:${row.tokens.length}`,
      ...(row.site && row.site !== 'parser'
        ? [`${row.command}:${row.site}:${JSON.stringify(row.tokens.filter(Array.isArray))}`]
        : []),
      // Each operand shape with and without --deleted, which decides the empty-reference rule.
      // The separator keeps the accepted rows after -- apart from the refused rows before it.
      `${row.command}:${row.valid}:${row.tokens.some((token) => token[0] === '--deleted' && token[1] !== false)}:${row.tokens.some((token) => Array.isArray(token) && token[0] === '--')}:${wildmatch}:${JSON.stringify(row.tokens.filter((token) => !Array.isArray(token)))}`,
    ];
    // Every word of lfs env and lfs version alone gets a compile-time row of its own.
    if ((row.command === 'lfs env' || row.command === 'lfs version') && row.tokens.length === 1) {
      families.push(`${row.command}:word:${JSON.stringify(row.tokens)}`);
    }
    const family = families.find((name) => (taken.get(name) ?? 0) < (name === families[0] ? 2 : 1));
    if (family !== undefined) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const names = Object.keys(COMMANDS)
    .map((name) => JSON.stringify(name))
    .join(' | ');
  const types = `// Generated by node scripts/lfs-status-closure-corpus.mjs from independent git-lfs outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends ${names}, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeLfsStatusClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid && !row.restricted} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/lfs-status-closure-corpus.json', root), fixture],
    [new URL('test/types/lfs-status-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent lfs status/ls-files/install/env/version closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
