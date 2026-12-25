// Independent native oracle for the `lfs fetch`, `lfs pull`, `lfs push`, `lfs checkout` and
// `lfs prune` completion closures (docs/design/audit-completion.md, "Git LFS closures"). Every
// typed word of each command is run alone with each operand shape, and every ordered pair of
// distinct words is run with the first operand shapes. Each case runs in a fresh copy of a
// repository with one empty commit whose origin remote is a local bare repository holding that
// commit, with fresh global configuration that installs the LFS filters and fresh system
// configuration. The corpus witnesses the closures' mappings; it is not a completeness argument.
//
//   PATH=<git ${baseline}>:<git-lfs 3.8.0>:$PATH node scripts/lfs-transfer-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-lfs-transfer-closure-'));
const caseRoot = join(base, 'case');
const directory = join(caseRoot, 'work');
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
  // Fixed dates keep the template commit id, which some diagnostics name, reproducible.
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
 * repository state, the remotes, the file system or object resolution; the strict builder
 * accepts their arguments.
 */
const RULES = [
  [/^Error: unknown (shorthand )?flag: /, 'parser'],
  [/^Error: invalid argument /, 'parser'],
  [/^Error: flag needs an argument: /, 'parser'],
  [/^Invalid remote name ".*": /s, 'remote'],
  [/^Further command line arguments are ignored with --stdin$/, 'stdin-operands'],
  [/^Cannot combine --json with --prune$/, 'json-prune'],
  [/^Cannot combine --all with --recent$/, 'all-recent'],
  [/^Cannot combine --all with --include or --exclude$/, 'all-filters'],
  [/^Specify a remote and a remote branch name /, 'push-remote'],
  [/^At least one object ID must be supplied with --object-id$/, 'push-object-ids'],
  [/^At least one ref must be supplied without --all$/, 'push-refs'],
  [/^Unable to find local media path:: too short object ID: /, 'short-object-id'],
  [/^Unable to stat local media path/, 'object-path'],
  [/^Invalid ref argument: /, 'reference'],
  // git rev-list --stdin refuses a dash-prefixed line it does not know.
  [/^ref ".*":: Error in `git rev-list .*invalid option '-/, 'dash-reference'],
  [/^ref ".*":: /, 'scan'],
  [/^Could not scan for Git LFS files$/, 'scan'],
  [/^Error getting local refs\.$/, 'reference'],
  [/^Error parsing args: at most one of --base, --theirs, and --ours is allowed$/, 'stage'],
  [/^--to requires exactly one Git LFS object file path$/, 'to-operands'],
  [/^--to and exactly one of --theirs, --ours, and --base must be used together$/, 'to-stage'],
  [/^Could not checkout \(are you not in the middle of a merge\?\)/, 'conflict'],
  [/^Cannot specify both --verify-remote and --no-verify-remote$/, 'verify'],
  [/^Invalid value for --when-unverified: /, 'when-unverified'],
  // wildmatch v2.0.1 panics while git-lfs builds the --include/--exclude or checkout path filter.
  [/^panic: (wildmatch: unknown class: |unclosed character class$|wildmatch: unclosed escape$|runtime error: index out of range )/, 'patterns'],
];
// patterns-location: an lfs checkout operand panics at the top of the working tree but not two
// directories below it, where filepath.Rel cleans the operand.
const DELEGATED = new Set(['remote', 'reference', 'scan', 'dash-reference', 'object-path', 'conflict', 'patterns-location']);
const HELP = [['-h'], ['--help'], ['--help', false]];
const FILTERS = [['-I', 'x'], ['--include', 'x'], ['--include', ''], ['-X', 'y'], ['--exclude', 'y'], ['--exclude', '']];
/**
 * Pattern lists that wildmatch v2.0.1 parses or panics on, each run with -I and -X and with no
 * operand or the origin remote: an unknown, unclosed or upper-case class, a range or escape that
 * ends a component, a backslash that becomes a slash, and a bad pattern after a good one.
 */
const PATTERNS = [
  '[[:bogus:]]',
  '[[:alpha',
  'x[a-',
  'x[a-\\\\\\',
  'x[a\\',
  'a/[a-/b',
  '[a-,b',
  'ok,[[:x:]]',
  'x/[^[:nope:]]',
  '[[:ALPHA:]]',
  '[[:d\u0130git:]]',
  '\\[[:x:]]',
  'a\\',
  'a[',
  ' , ',
];
/**
 * Operands that wildmatch v2.0.1 parses or panics on as path patterns: lfs checkout neither
 * splits nor trims them, keeps a trailing slash or backslash, and cleans them only below the
 * top of the working tree.
 */
const CHECKOUT_PATTERNS = [
  '[[:bogus:]]',
  '[[:alpha',
  'x[a-',
  './x[a-',
  'a//[[:x:]]',
  'x[a-/',
  'a/../[[:x:]]',
  '[[:x:]]/..',
  'x[a-/../y',
  ' [[:x:]]',
  '[a-,b',
  'ok,[[:x:]]',
  'x\\[a-',
  '[[:ALPHA:]]',
  '[[:d\u0130git:]]',
  'a[',
];
const patternRows = PATTERNS.flatMap((pattern) =>
  [['-I', pattern], ['--exclude', pattern]].flatMap((word) => [[word], [word, operand('origin')]]),
);
/** The SHA-256 of empty content, which git-lfs maps to the null device. */
const EMPTY_OID = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const COMMANDS = {
  'lfs fetch': {
    words: [
      ...HELP,
      ['--'],
      ...FILTERS,
      ['-r'],
      ['--recent'],
      ['--recent', false],
      ['-a'],
      ['--all'],
      ['--all', false],
      ['-p'],
      ['--prune'],
      ['--prune', false],
      ['--refetch'],
      ['-d'],
      ['--dry-run'],
      ['-j'],
      ['--json'],
      ['--json', false],
      ['--stdin'],
      ['--stdin', false],
    ],
    operands: [
      [],
      [operand('origin'), operand('main')],
      [operand('origin')],
      [operand('origin'), operand('main'), operand('HEAD')],
      [operand('')],
      [operand('missing')],
      [operand('-x')],
      [operand('-')],
      [operand('origin'), operand('')],
      [operand('origin'), operand('missing')],
      [operand('origin'), operand('-x')],
      // git rev-parse reads these as options, and git-lfs then fetches for every ref.
      [operand('origin'), operand('--all')],
      [operand('origin'), operand('--branches')],
      // A configured remote may start with a dash; type-git still refuses it.
      [operand('-dash')],
    ],
    // A later false clears the conflict, so these witness that the last spelling wins.
    extra: [
      [['--json'], ['--prune'], ['--prune', false]],
      [['--prune'], ['--json'], ['--json', false]],
      ...patternRows,
      // --all refuses any filter before git-lfs builds it.
      [['--all'], ['-I', '[[:bogus:]]']],
    ],
  },
  'lfs pull': {
    words: [...HELP, ['--'], ...FILTERS],
    extra: patternRows,
    operands: [
      [],
      [operand('origin')],
      [operand('origin'), operand('x')],
      [operand('')],
      [operand('missing')],
      [operand('-x')],
      [operand('-')],
      [operand('-dash')],
    ],
  },
  'lfs push': {
    words: [
      ...HELP,
      ['--'],
      ['-d'],
      ['--dry-run'],
      ['--dry-run', false],
      ['-o'],
      ['--object-id'],
      ['--object-id', false],
      ['--stdin'],
      ['--stdin', false],
      ['-a'],
      ['--all'],
      ['--all', false],
    ],
    operands: [
      [operand('origin'), operand('main')],
      [operand('origin'), operand(EMPTY_OID)],
      [],
      [operand('origin')],
      [operand('origin'), operand('HEAD')],
      [operand('origin'), operand('main'), operand('HEAD')],
      [operand(''), operand('main')],
      [operand('missing'), operand('main')],
      [operand('-x'), operand('main')],
      [operand('origin'), operand('')],
      [operand('origin'), operand('missing')],
      [operand('origin'), operand('-x')],
      [operand('origin'), operand('abc')],
      [operand('origin'), operand('abcd')],
      [operand('origin'), operand(EMPTY_OID), operand('abc')],
      // An ID with ../ names <case>/outside, a file outside the object store, which lfs push
      // uploads; IDs of another length or case name no object.
      [operand('origin'), operand('../../../outside')],
      [operand('origin'), operand(EMPTY_OID.toUpperCase())],
      [operand('origin'), operand(EMPTY_OID.slice(1))],
      [operand('origin'), operand(`${EMPTY_OID}0`)],
      [operand('origin'), operand('--all')],
      [operand('-dash'), operand('main')],
    ],
  },
  'lfs checkout': {
    words: [
      ...HELP,
      ['--'],
      ['--to', 'out'],
      ['--to', ''],
      ['--ours'],
      ['--ours', false],
      ['--theirs'],
      ['--theirs', false],
      ['--base'],
      ['--base', false],
    ],
    operands: [
      [],
      [operand('x')],
      [operand('x'), operand('y')],
      [operand('')],
      [operand('-x')],
      [operand('-')],
    ],
    extra: CHECKOUT_PATTERNS.flatMap((pattern) => [
      [operand(pattern)],
      [operand('ok'), operand(pattern)],
      [['--to', ''], operand(pattern)],
    ]),
  },
  'lfs prune': {
    words: [
      ...HELP,
      ['--'],
      ['-d'],
      ['--dry-run'],
      ['-v'],
      ['--verbose'],
      ['--recent'],
      ['-f'],
      ['--force'],
      ['-c'],
      ['--verify-remote'],
      ['--verify-remote', false],
      ['--no-verify-remote'],
      ['--no-verify-remote', false],
      ['--verify-unreachable'],
      ['--no-verify-unreachable'],
      ['--when-unverified', 'halt'],
      ['--when-unverified', 'continue'],
      ['--when-unverified', ''],
      ['--when-unverified', 'x'],
    ],
    operands: [[], [operand('x')], [operand('-x')], [operand('')]],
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
  // One template: a repository with one empty commit on main whose origin is a bare
  // repository holding that commit, and a global configuration that installs the LFS filters.
  // Every case copies it to the same paths, so the origin URL never changes.
  await mkdir(join(template, 'work'), { recursive: true });
  const setup = [
    [['init', '-q', '--bare', join(caseRoot, 'remote.git')], base],
    [['init', '-q', '-b', 'main'], join(template, 'work')],
    [['commit', '-q', '--allow-empty', '-m', 'initial'], join(template, 'work')],
    [['remote', 'add', 'origin', join(caseRoot, 'remote.git')], join(template, 'work')],
    [['remote', 'add', '--', '-dash', join(caseRoot, 'remote.git')], join(template, 'work')],
    [['push', '-q', 'origin', 'main'], join(template, 'work')],
    [['lfs', 'install', '--skip-repo'], base],
  ];
  for (const [args, cwd] of setup) {
    if (git(args, cwd).status !== 0) throw new Error(`Cannot set up: git ${args.join(' ')}`);
  }
  await cp(join(caseRoot, 'remote.git'), join(template, 'remote.git'), { recursive: true });
  await mkdir(join(template, 'work', 'sub', 'deeper'), { recursive: true });
  await writeFile(join(template, 'outside'), 'outside the object store\n');
  await cp(env.GIT_CONFIG_GLOBAL, join(base, 'template-global-config'));
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  /** Run argv in a fresh copy of the template with fresh global and system configuration. */
  const run = async (argv, cwd = directory) => {
    await rm(caseRoot, { recursive: true, force: true });
    await rm(env.GIT_CONFIG_SYSTEM, { force: true });
    await cp(template, caseRoot, { recursive: true });
    await cp(join(base, 'template-global-config'), env.GIT_CONFIG_GLOBAL);
    const result = git(argv, cwd);
    if (![0, 1, 2, 127, 128].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const lines = `${result.stderr}\n${result.stdout}`.split('\n');
    // Diagnostics name the temporary directory; the fixture keeps them stable.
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
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    return { result, diagnostic, site };
  };
  /** Record one case, and what an origin remote would reach when the remote is refused. */
  const record = async (command, rawTokens) => {
    const tokens = placeSeparator(rawTokens);
    const argv = [...command.split(' '), ...serialize(tokens)];
    const key = JSON.stringify([command, tokens]);
    if (seen.has(key)) return;
    seen.add(key);
    const first = await run(argv);
    const { result, diagnostic } = first;
    let { site } = first;
    // lfs checkout cleans its operands with filepath.Rel below the top of the working tree, so a
    // panic that a `..` removes there depends on the directory git-lfs runs in.
    if (command === 'lfs checkout' && site === 'patterns') {
      const below = await run(argv, join(directory, 'sub', 'deeper'));
      if (below.site !== 'patterns') site = 'patterns-location';
    }
    // git-lfs validates the remote before it checks the operand counts and the object IDs, so
    // a refused remote hides a refusal that argv alone decides; run the case again with origin
    // in its place to find it.
    let masked;
    if (site === 'remote') {
      const index = tokens.findIndex((token) => !Array.isArray(token));
      const again = tokens.map((token, at) => (at === index ? operand('origin') : token));
      const second = await run([...command.split(' '), ...serialize(again)]);
      if (second.site !== undefined && !DELEGATED.has(second.site)) masked = second.site;
    }
    // cobra prints the usage on stdout and exits 0 for an active help flag.
    const help = result.status === 0 && /^git lfs [a-z-]+( [[<]|\n)/.test(result.stdout);
    // type-git refuses a dash-prefixed remote or reference operand of lfs fetch and lfs push,
    // even after --: git-lfs resolves a reference with git rev-parse <ref>, which reads --all or
    // --branches as an option, and lfs push passes it to git rev-list --stdin as a line
    // (cli.lfs.fetch.option-word, cli.lfs.push.option-word).
    const operands = tokens.filter((token) => !Array.isArray(token));
    // Under --object-id, lfs push joins each object ID into a path below .git/lfs/objects
    // without checking its form, so ../ in an ID names a file outside the object store, which
    // it uploads; type-git accepts only 64 lowercase hexadecimal digits there
    // (cli.lfs.push.object-id-form).
    const objectIdWords = tokens.filter(
      (token) => Array.isArray(token) && ['-o', '--object-id'].includes(token[0]),
    );
    // pflag keeps the last spelling, so --object-id=false after -o turns the mode off.
    const objectIds = objectIdWords.length > 0 && objectIdWords[objectIdWords.length - 1][1] !== false;
    const restricted =
      (command === 'lfs fetch' || command === 'lfs push') &&
      !help &&
      (operands.some((token) => token.operand.startsWith('-') && token.operand !== '-') ||
        (command === 'lfs push' &&
          objectIds &&
          operands.slice(1).some((token) => !/^[0-9a-f]{64}$/.test(token.operand))));
    cases.push({
      command,
      tokens,
      argv,
      valid: result.status === 0,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      diagnostic,
      ...(site ? { site, delegated: DELEGATED.has(site) } : {}),
      ...(masked ? { masked } : {}),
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
        `Git ${baseline} and git-lfs 3.8.0; for every case a fresh copy of a repository with one empty commit on main whose origin and -dash remotes both name a local bare repository holding it, an untracked directory sub/deeper in its working tree (lfs checkout cases that panic run again there), and a file named outside next to the repository; fresh global configuration with the LFS filters installed and fresh system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length, and one
  // row per refusal site and word; the runtime test replays every case.
  const FILTER_FLAGS = new Set(['-I', '--include', '-X', '--exclude']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter(
    // Rows that type-git refuses although git-lfs leaves them to the repository stay checked.
    (candidate) => !candidate.delegated || candidate.restricted || candidate.masked,
  )) {
    // The rows of the wildmatch pattern lists take their own families, so they add checks
    // rather than displace the rows of the plainer shapes.
    const wildmatch = row.tokens.some((token) =>
      Array.isArray(token)
        ? FILTER_FLAGS.has(token[0]) && PATTERNS.includes(token[1])
        : row.command === 'lfs checkout' && CHECKOUT_PATTERNS.includes(token.operand),
    );
    const families = [
      `${row.command}:${row.site ?? row.exit ?? 'ok'}${row.restricted ? ':restricted' : ''}:${wildmatch}:${row.tokens.length}`,
      ...(row.site && row.site !== 'parser'
        ? [`${row.command}:${row.site}:${JSON.stringify(row.tokens.filter(Array.isArray))}`]
        : []),
      // Each operand shape with and without --stdin, which decides the operand counts. The
      // separator keeps the accepted rows after -- apart from the refused rows before it.
      `${row.command}:${row.valid}:${row.tokens.some((token) => token[0] === '--stdin' && token[1] !== false)}:${row.tokens.some((token) => Array.isArray(token) && token[0] === '--')}:${wildmatch}:${JSON.stringify(row.tokens.filter((token) => !Array.isArray(token)))}`,
    ];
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
  const types = `// Generated by node scripts/lfs-transfer-closure-corpus.mjs from independent git-lfs outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends ${names}, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeLfsTransferClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid && !row.restricted && !row.masked} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/lfs-transfer-closure-corpus.json', root), fixture],
    [new URL('test/types/lfs-transfer-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent lfs fetch/pull/push/checkout/prune closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
