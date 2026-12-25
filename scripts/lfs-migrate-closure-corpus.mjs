// Independent native oracle for the `lfs migrate info`, `lfs migrate import` and
// `lfs migrate export` completion closures (docs/design/audit-completion.md, "Git LFS closures").
// Every typed word of each command is run alone with each operand shape, and every ordered pair of
// distinct words other than -- is run with the first operand shapes. Each case runs in a fresh
// copy of a clean repository whose main branch holds an LFS-tracked a.bin, b.txt and c.txt
// and the tag v1, cloned from a local bare origin, with fresh global configuration that installs the
// LFS filters and fresh system configuration. The corpus witnesses the closures' mappings; it is
// not a completeness argument.
//
//   PATH=<git ${baseline}>:<git-lfs 3.8.0>:$PATH node scripts/lfs-migrate-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';
import { gitBaseline } from './upstream-baseline.mjs';

const baseline = await gitBaseline();
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-lfs-migrate-closure-'));
const directory = join(base, 'work');
const template = join(base, 'template');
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
  GIT_AUTHOR_DATE: '2005-04-07T22:13:13Z',
  GIT_COMMITTER_DATE: '2005-04-07T22:13:13Z',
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
 * A value attaches to a long flag with '='; a short flag takes a string or a number as its own
 * word, as the strict builder spells them. A boolean value always attaches with '='.
 */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : typeof token[1] !== 'boolean' && !token[0].startsWith('--')
          ? [token[0], String(token[1])]
          : [`${token[0]}=${token[1]}`],
  );

/**
 * Refusals in git-lfs 3.8.0, labeled by obligation. Sites in DELEGATED are decided by the
 * repository, its remotes or the attributes; the strict builder accepts their arguments.
 */
const RULES = [
  [/^Error: unknown (shorthand )?flag: /, 'parser'],
  [/^Error: invalid argument /, 'parser'],
  [/^Error: flag needs an argument: /, 'parser'],
  [/^[Cc]annot parse --above=<n>/, 'above'],
  [/^cannot parse --unit=<unit>/, 'unit'],
  [/^Unsupported --pointers option value$/, 'pointers'],
  [/^Cannot use --fixup with --include, --exclude$/, 'fixup-patterns'],
  [/^Cannot use --fixup with --pointers=/, 'fixup-pointers'],
  [/^--no-rewrite and --fixup cannot be combined$/, 'no-rewrite-fixup'],
  [/^Expected one or more files with --no-rewrite$/, 'no-rewrite-files'],
  [/^Cannot use --above with --include, --exclude, --fixup$/, 'above-patterns'],
  [/^One or more files must be specified with --include$/, 'export-include'],
  [/^Cannot use --everything with explicit reference arguments$/, 'everything-refs'],
  [/^Cannot use --everything with --include-ref or --exclude-ref$/, 'everything-include-ref'],
  [/^Invalid remote .* provided$/, 'remote'],
  [/did not match any Git LFS filters in '.gitattributes'$/, 'attributes'],
  [/^Could not rewrite /, 'attributes'],
  // ^ is resolved as the empty name, and no name made only of carets ever resolves.
  [/^Git can't resolve ref: "\^*"$/, 'caret-ref'],
  [/^Git can't resolve ref: /, 'ref'],
  [/^Cannot migrate non-local ref: /, 'ref'],
  // A ref operand reaches git rev-list --stdin, which reads a leading dash as an option.
  [/invalid option '-.*' in --stdin mode$/, 'dash-ref'],
  // includeExcludeRefs tests strings.HasPrefix("^", name) with its arguments swapped, so an
  // empty ref operand (the only one with that prefix besides ^) is sliced past its end.
  [/^panic: runtime error: slice bounds out of range \[1:0\]$/, 'empty-ref'],
  // wildmatch v2.0.1 panics while git-lfs builds the --include/--exclude filter.
  [/^panic: (wildmatch: unknown class: |unclosed character class$|wildmatch: unclosed escape$|runtime error: index out of range )/, 'patterns'],
  // An --exclude-ref field reaches git rev-list --stdin after ^, and no field is resolved first.
  [/fatal: bad revision '\^-/, 'dash-ref'],
  [/fatal: bad revision /, 'ref'],
];
const DELEGATED = new Set(['remote', 'attributes', 'ref']);
const HELP = [['-h'], ['--help'], ['--help', false]];
const COMMON = [
  ...HELP,
  ['-I', '*.bin'],
  ['--include', '*.bin'],
  ['--include', ''],
  ['-X', '*.txt'],
  ['--exclude', '*.txt'],
  ['--exclude', ''],
  ['--include-ref', 'refs/heads/main'],
  ['--include-ref', ''],
  ['--include-ref', '"'],
  ['--include-ref', '-x'],
  ['--exclude-ref', '-x'],
  ['--exclude-ref', 'refs/tags/v1'],
  ['--everything'],
  ['--everything', false],
  ['--skip-fetch'],
  ['-y'],
  ['--yes', false],
];
const REFS = [[], [operand('main')], [operand('missing')], [operand('-x')], [operand('')]];
const COMMANDS = {
  'lfs migrate info': {
    words: [
      ...COMMON,
      ['--top', 1],
      ['--top', 0],
      ['--top', -1],
      ['--above', '1b'],
      ['--above', ''],
      ['--above', 'x'],
      ['--unit', 'kb'],
      ['--unit', ''],
      ['--unit', 'x'],
      ['--pointers', 'follow'],
      ['--pointers', 'no-follow'],
      ['--pointers', 'ignore'],
      ['--pointers', ''],
      ['--pointers', 'x'],
      ['--fixup'],
      ['--fixup', false],
      ['--'],
    ],
    operands: REFS,
  },
  'lfs migrate import': {
    words: [
      ...COMMON,
      ['--above', '1b'],
      ['--above', '0'],
      ['--above', ''],
      ['--above', 'x'],
      ['--verbose'],
      ['--object-map', '../object-map'],
      ['--no-rewrite'],
      ['--no-rewrite', false],
      ['-m', 'msg'],
      ['--message', ''],
      ['--fixup'],
      ['--fixup', false],
      ['--'],
    ],
    operands: [...REFS.slice(0, 2), [operand('a.bin')], ...REFS.slice(2)],
  },
  'lfs migrate export': {
    words: [
      ...COMMON,
      ['--verbose'],
      ['--object-map', '../object-map'],
      ['--remote', 'origin'],
      ['--remote', ''],
      ['--remote', 'missing'],
      ['--'],
    ],
    operands: REFS,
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

/**
 * type-git refuses an --include-ref or --exclude-ref field that starts with a dash or holds a
 * line end, which git rev-list --stdin may accept as an option or as more lines, also with
 * --no-rewrite, which never reads them.
 */
const policy = (tokens) =>
  tokens.some(
    (token) =>
      Array.isArray(token) &&
      ['--include-ref', '--exclude-ref'].includes(token[0]) &&
      (/[\r\n]/.test(token[1]) ||
        token[1].split(',').some((field) => field.replace(/^"/, '').startsWith('-'))),
  );

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) {
    throw new Error(`The oracle requires Git ${baseline}`);
  }
  if (!git(['lfs', 'version'], base).stdout.startsWith('git-lfs/3.8.0 ')) {
    throw new Error('The oracle requires git-lfs 3.8.0');
  }
  // One template: a clean clone of a local bare origin whose main branch holds an LFS-tracked
  // a.bin, b.txt and, one commit after the tag v1, c.txt.
  const origin = join(base, 'origin.git');
  const seed = join(base, 'seed');
  const work = join(template, 'work');
  await mkdir(seed, { recursive: true });
  await mkdir(template, { recursive: true });
  const setup = [
    [['lfs', 'install', '--skip-repo'], base],
    [['init', '-q', '--bare', '-b', 'main', origin], base],
    [['init', '-q', '-b', 'main'], seed],
  ];
  for (const [args, cwd] of setup) {
    if (git(args, cwd).status !== 0) throw new Error(`Cannot set up: git ${args.join(' ')}`);
  }
  await writeFile(join(seed, '.gitattributes'), '*.bin filter=lfs diff=lfs merge=lfs -text\n');
  await writeFile(join(seed, 'a.bin'), 'a\n');
  await writeFile(join(seed, 'b.txt'), 'b\n');
  await writeFile(join(seed, 'c.txt'), 'c\n');
  const seeding = [
    ['add', '.gitattributes', 'a.bin', 'b.txt'],
    ['commit', '-q', '-m', 'initial'],
    ['tag', 'v1'],
    ['add', 'c.txt'],
    ['commit', '-q', '-m', 'data'],
    ['remote', 'add', 'origin', origin],
    ['push', '-q', 'origin', 'main', 'v1'],
  ];
  for (const args of seeding) {
    if (git(args, seed).status !== 0) throw new Error(`Cannot set up: git ${args.join(' ')}`);
  }
  if (git(['clone', '-q', origin, work], base).status !== 0) throw new Error('Cannot clone');
  await cp(env.GIT_CONFIG_GLOBAL, join(base, 'template-global-config'));
  const cases = [];
  const unexpected = [];
  const seen = new Map();
  /** Run argv in a fresh copy of the template with fresh global and system configuration. */
  const run = async (argv) => {
    await rm(directory, { recursive: true, force: true });
    await rm(env.GIT_CONFIG_SYSTEM, { force: true });
    await rm(join(base, 'object-map'), { force: true });
    await cp(work, directory, { recursive: true });
    await cp(join(base, 'template-global-config'), env.GIT_CONFIG_GLOBAL);
    const result = git(argv);
    if (![0, 1, 2, 127, 128].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const lines = `${result.stderr}\n${result.stdout}`.split('\n');
    const diagnostic = (
      result.status === 0
        ? ''
        : (lines.find((line) => RULES.some(([pattern]) => pattern.test(line))) ??
          lines.find(Boolean) ??
          '')
    ).replaceAll(base, '<tmp>');
    const site =
      result.status !== 0 ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr.replaceAll("\n", " | ").slice(0, 400)}`);
    }
    return { result, diagnostic, site };
  };
  const record = async (command, rawTokens, pinned = false) => {
    const tokens = placeSeparator(rawTokens);
    const argv = [...command.split(' '), ...serialize(tokens)];
    const key = JSON.stringify([command, tokens]);
    const earlier = seen.get(key);
    if (earlier !== undefined) {
      // A VALUES row that an earlier loop already ran stays a literal type check.
      if (pinned) earlier.pinned = true;
      return;
    }
    const { result, diagnostic, site } = await run(argv);
    // cobra prints the usage on stdout and exits 0 for an active help flag.
    const help = result.status === 0 && /^git lfs [a-z-]+( [[<]|\n)/.test(result.stdout);
    const entry = {
      command,
      tokens,
      argv,
      valid: result.status === 0,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site, delegated: DELEGATED.has(site) } : {}),
      // A help exit runs nothing, so the policy does not apply to it.
      ...(policy(tokens) && !help ? { policy: true } : {}),
      ...(pinned ? { pinned: true } : {}),
    };
    seen.set(key, entry);
    cases.push(entry);
  };
  for (const [command, { words, operands }] of Object.entries(COMMANDS)) {
    for (const tail of operands) {
      await record(command, tail);
      for (const first of words) await record(command, [first, ...tail]);
    }
    // A word after -- is an operand in typed arguments, so -- only ends the options.
    if (process.env.ORACLE_SINGLES) continue;
    for (const tail of operands.slice(0, 2)) {
      for (const first of words) {
        if (first[0] === '--') continue;
        for (const second of words) {
          if (first !== second && second[0] !== '--') await record(command, [first, second, ...tail]);
        }
      }
    }
  }
  // --json lets a cached search with a negative limit exit 0, and a later =false lifts a switch,
  // so these triples decide which negative limits the two limit rules refuse.
  // Byte sizes, byte units and reference names that git-lfs reads after the flags, each alone.
  const VALUES = {
    'lfs migrate info': [
      ...[
        '1b',
        'x',
        '1,000kb',
        '.5 MiB',
        '1.',
        '.',
        '1.2.3',
        '1e5',
        ',,',
        ' kb',
        'KB\u0085',
        'kb\ufeff',
        '\u0663',
        '1\u0663',
        '18446744073709551615',
        '18446744073709549568',
        '16383pib',
        '16384pib',
        '18446744073709550591',
        '18446744073709550592',
        '1k\u0130b',
        '1\u212ab',
      ].map((value) => [['--above', value]]),
      ...['KiB', ' b ', '\u0085kb', 'k'].map((value) => [['--unit', value]]),
      ...['^', '^^', '^main', 'v1'].map((value) => [operand(value)]),
      // pflag reads --include-ref and --exclude-ref as one CSV record each.
      ...[
        'a"b',
        '"main"',
        '"main",v1',
        '"ma""in"',
        '"main',
        '"main"x',
        ' "main"',
        'main,v1',
        ',',
        'main,-x',
        '"-x"',
        '--all',
        '--not',
        '\n',
        '\r',
        '\nmain',
        'main\n--all',
        '"main\n--all"',
      ].map((value) => [['--include-ref', value]]),
      ...['"', '--all', 'v1,-x'].map((value) => [['--exclude-ref', value]]),
      // wildmatch v2.0.1 parses each pattern of --include and --exclude.
      ...[
        '[[:bogus:]]',
        '[[:alpha:]]',
        '[[:ALNUM:]]',
        '[[:d\u0130git:]]',
        '[[:a',
        '[[:]',
        '[a-',
        '[a-]',
        'x/[[:x:]]/y',
        '[[:x:]]\\',
        '\\[[:x:]]',
        '[^[:nope:]]',
        '*.bin,[[:x:]]',
        ' [[:x:]] ',
      ].map((value) => [['--include', value]]),
      ...['[[:bogus:]]', '[a-'].map((value) => [['--exclude', value]]),
    ],
    'lfs migrate import': [
      ...['1,000kb', 'x1', '1kib'].map((value) => [['--above', value]]),
      ...['^', '^main'].map((value) => [operand(value)]),
      // --no-rewrite returns before git-lfs reads --above or checks it against the filters.
      [['--no-rewrite'], ['--above', 'x'], operand('a.bin')],
      [['--no-rewrite'], ['--above', '1b'], ['-I', '*.bin'], operand('a.bin')],
      [['--above', '1b'], ['-I', '*.bin']],
      [['--above', '0'], ['-I', '*.bin']],
      [['--above', ''], ['--fixup']],
      [['--include-ref', 'a"b']],
      [['--include-ref', '--all']],
      // --no-rewrite never reads the references, but pflag still parses the flag.
      [['--no-rewrite'], ['--include-ref', '--all'], operand('a.bin')],
      [['--no-rewrite'], ['--include-ref', '"'], operand('a.bin')],
      [['--include', '[[:bogus:]]']],
      [['--exclude', '[a-']],
      [['--no-rewrite'], ['--include', '[[:bogus:]]'], operand('a.bin')],
    ],
    'lfs migrate export': [
      [['-I', '*.bin'], operand('^')],
      // tools.CleanPaths drops a list that strings.TrimSpace empties and keeps empty patterns.
      [['-I', ' ']],
      [['-I', ' \u0085']],
      [['-I', ',']],
      [['-I', '*.bin'], ['--include-ref', '"main"']],
      [['-I', '*.bin'], ['--include-ref', 'a"b']],
      [['-I', '*.bin'], ['--exclude-ref', '--all']],
      [['-I', '[[:bogus:]]']],
      [['-I', '*.bin,[a-']],
      [['-I', '*.bin'], ['-X', '[[:x:]]']],
      [['-I', '[[:alpha:]]']],
    ],
  };
  for (const [command, rows] of Object.entries(VALUES)) {
    // Each value row is kept in the literal checks, so every value rule has both outcomes there.
    for (const tokens of rows) await record(command, tokens, true);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${[...new Set(unexpected)].join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline} and git-lfs 3.8.0; for every case a fresh copy of a clean clone of a local bare origin whose main branch holds an LFS-tracked a.bin, b.txt and c.txt and the tag v1; fresh global configuration with the LFS filters installed and fresh system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length, and one
  // row per refusal site and word; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated)) {
    const families = [
      `${row.command}:${row.site ?? row.exit ?? 'ok'}:${row.tokens.length}`,
      ...(row.site && row.site !== 'parser'
        ? [`${row.command}:${row.site}:${JSON.stringify(row.tokens.filter(Array.isArray))}`]
        : []),
      `${row.command}:${row.valid}:${row.tokens.some((token) => Array.isArray(token) && token[0] === '--')}:${JSON.stringify(row.tokens.filter((token) => !Array.isArray(token)))}`,
    ];
    if (row.pinned) {
      typeRows.push(row);
      continue;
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
  const types = `// Generated by node scripts/lfs-migrate-closure-corpus.mjs from independent git-lfs outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends ${names}, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeLfsMigrateClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid && !row.policy} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/lfs-migrate-closure-corpus.json', root), fixture],
    [new URL('test/types/lfs-migrate-closure-corpus.ts', root), types],
  ];
  if (process.env.ORACLE_SINGLES) {
    // Without the ordered pairs the corpus is incomplete, so the checked-in outputs stay as they are.
    console.log(`ORACLE_SINGLES: ${cases.length} outcomes observed; outputs not written or checked.`);
  } else {
    for (const [url, text] of outputs) {
      if (check) {
        if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
      } else {
        await writeFile(url, text);
      }
    }
    console.log(`Generated/checked ${cases.length} independent lfs migrate closure outcomes.`);
  }
} finally {
  await rm(base, { recursive: true, force: true });
}
