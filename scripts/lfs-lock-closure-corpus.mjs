// Independent native oracle for the `lfs lock`, `lfs locks` and `lfs unlock` completion closures
// (docs/design/audit-completion.md, "Git LFS closures"). Every typed word of each command is run
// alone with each operand shape, and every ordered pair of distinct words other than -- is run
// with the first operand shapes. Each case runs in a fresh copy of a repository with one commit
// holding the file a.bin and the directory d, no remote (so every lock server request fails),
// and cached results of an empty remote and verifiable lock search, with fresh global
// configuration that installs the LFS filters and fresh system configuration. The corpus
// witnesses the closures' mappings; it is not a completeness argument.
//
//   PATH=<git ${baseline}>:<git-lfs 3.8.0>:$PATH node scripts/lfs-lock-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-lfs-lock-closure-'));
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
 * Refusals in git-lfs 3.8.0, labeled by obligation. Sites in DELEGATED are decided by the lock
 * server, the file system or the working tree; the strict builder accepts their arguments.
 */
const RULES = [
  [/^Error: unknown (shorthand )?flag: /, 'parser'],
  [/^Error: invalid argument /, 'parser'],
  [/^Error: flag needs an argument: /, 'parser'],
  [/^Exactly one of --id or a set of paths must be provided$/, 'one-input'],
  [/^--cached option can't be combined with --limit$/, 'cached-limit'],
  [/^--cached option can't be combined with filters$/, 'cached-filters'],
  [/^--cached option can't be combined with --local$/, 'cached-local'],
  [/^--verify option can't be combined with filters$/, 'verify-filters'],
  [/^--verify option can't be combined with --local$/, 'verify-local'],
  [/^panic: runtime error: makeslice: cap out of range$/, 'negative-limit'],
  [/^Error while retrieving locks: can't search cached locks when (filter or )?limit is set$/, 'negative-limit'],
  [/^Error building filters: /, 'path'],
  [/^Unable to determine path: /, 'path'],
  [/^cannot lock directory: /, 'path'],
  [/^unable to canonicalize path /, 'path'],
  [/^Locking .* failed: /, 'remote'],
  [/^Unable to unlock .*: /, 'remote'],
  // --force looks up the lock ID of a path on the server.
  [/^unable to get lock ID: /, 'remote'],
  [/^Error while retrieving locks: /, 'remote'],
];
const DELEGATED = new Set(['path', 'remote']);
const HELP = [['-h'], ['--help'], ['--help', false]];
const REMOTE = [['-r', 'origin'], ['--remote', 'origin'], ['--remote', '']];
const JSON_WORDS = [['-j'], ['--json'], ['--json', false]];
const COMMANDS = {
  'lfs lock': {
    words: [...HELP, ['--'], ...REMOTE, ...JSON_WORDS],
    operands: [
      [],
      [operand('a.bin')],
      [operand('a.bin'), operand('b.bin')],
      [operand('-x')],
      [operand('')],
      [operand('d')],
      [operand('../x')],
    ],
  },
  'lfs locks': {
    words: [
      ...HELP,
      ...REMOTE,
      ...JSON_WORDS,
      ['-p', 'a.bin'],
      ['--path', 'a.bin'],
      ['--path', ''],
      ['--path', '../x'],
      ['-i', '1'],
      ['--id', '1'],
      ['--id', ''],
      ['-l', 1],
      ['--limit', 0],
      ['--limit', 1],
      ['--limit', -1],
      ['--local'],
      ['--local', false],
      ['--cached'],
      ['--cached', false],
      ['--verify'],
      ['--verify', false],
    ],
    operands: [[], [operand('x')]],
  },
  'lfs unlock': {
    words: [
      ...HELP,
      ['--'],
      ...REMOTE,
      ...JSON_WORDS,
      ['-i', '1'],
      ['--id', '1'],
      ['--id', ''],
      ['-f'],
      ['--force'],
      ['--force', false],
    ],
    operands: [
      [],
      [operand('a.bin')],
      [operand('a.bin'), operand('b.bin')],
      [operand('-x')],
      [operand('')],
      [operand('d')],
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
  // One template: a repository with one commit holding a.bin and d/f, no remote, and cached
  // empty results of a remote and a verifiable lock search for main.
  const work = join(template, 'work');
  await mkdir(join(work, 'd'), { recursive: true });
  const setup = [
    [['init', '-q', '-b', 'main'], work],
    [['lfs', 'install', '--skip-repo'], base],
  ];
  for (const [args, cwd] of setup) {
    if (git(args, cwd).status !== 0) throw new Error(`Cannot set up: git ${args.join(' ')}`);
  }
  await writeFile(join(work, 'a.bin'), 'a\n');
  await writeFile(join(work, 'd', 'f'), 'f\n');
  for (const args of [['add', '.'], ['commit', '-q', '-m', 'initial']]) {
    if (git(args, work).status !== 0) throw new Error(`Cannot set up: git ${args.join(' ')}`);
  }
  const cache = join(work, '.git', 'lfs', 'cache', 'locks', 'refs', 'heads', 'main');
  await mkdir(cache, { recursive: true });
  await writeFile(join(cache, 'remote'), '[]\n');
  await writeFile(join(cache, 'verifiable'), '{"ours":[],"theirs":[]}\n');
  await cp(env.GIT_CONFIG_GLOBAL, join(base, 'template-global-config'));
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  /** Run argv in a fresh copy of the template with fresh global and system configuration. */
  const run = async (argv) => {
    await rm(directory, { recursive: true, force: true });
    await rm(env.GIT_CONFIG_SYSTEM, { force: true });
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
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    return { result, diagnostic, site };
  };
  const record = async (command, rawTokens) => {
    const tokens = placeSeparator(rawTokens);
    const argv = [...command.split(' '), ...serialize(tokens)];
    const key = JSON.stringify([command, tokens]);
    if (seen.has(key)) return;
    seen.add(key);
    const { result, diagnostic, site } = await run(argv);
    // lfs locks builds its path filter before it checks --cached, --verify and the limit, so a
    // path that the file system refuses hides a refusal that argv alone decides; run the case
    // again with a.bin in its place to find it.
    let masked;
    if (site === 'path') {
      const again = tokens.map((token) =>
        !Array.isArray(token)
          ? operand('a.bin')
          : ['-p', '--path'].includes(token[0])
            ? [token[0], 'a.bin']
            : token,
      );
      const second = await run([...command.split(' '), ...serialize(again)]);
      if (second.site !== undefined && !DELEGATED.has(second.site)) masked = second.site;
    }
    // cobra prints the usage on stdout and exits 0 for an active help flag.
    const help = result.status === 0 && /^git lfs [a-z-]+( [[<]|\n)/.test(result.stdout);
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
    });
  };
  for (const [command, { words, operands }] of Object.entries(COMMANDS)) {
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
  // --json lets a cached search with a negative limit exit 0, and a later =false lifts a switch,
  // so these triples decide which negative limits the two limit rules refuse.
  const EXTRA = {
    'lfs locks': [
      [['--cached'], ['--json'], ['--limit', -1]],
      [['--cached'], ['-j'], ['-l', -1]],
      [['--cached'], ['--json'], ['--json', false], ['--limit', -1]],
      [['--cached'], ['--cached', false], ['--json'], ['--limit', -1]],
      [['--verify'], ['--json'], ['--limit', -1]],
      [['--cached'], ['--verify'], ['--json'], ['--limit', -1]],
      [['--local'], ['--local', false], ['--limit', -1]],
      [['--local'], ['--json'], ['--limit', -1]],
    ],
  };
  for (const [command, extras] of Object.entries(EXTRA)) {
    for (const tokens of extras) await record(command, tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline} and git-lfs 3.8.0; for every case a fresh copy of a repository with one commit holding a.bin and d/f, no remote, and cached empty results of a remote and a verifiable lock search for main; fresh global configuration with the LFS filters installed and fresh system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length, and one
  // row per refusal site and word; the runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated || candidate.masked)) {
    // Every accepted combination of switches with a negative limit keeps one row, so the
    // --local and --cached --json searches are witnessed at the type level too.
    const negative =
      row.valid &&
      !row.masked &&
      row.tokens.some(
      (token) => Array.isArray(token) && ['--limit', '-l'].includes(token[0]) && token[1] < 0,
    );
    const families = [
      ...(negative
        ? [
            `${row.command}:negative-limit:${JSON.stringify(
              row.tokens
                .filter((token) => Array.isArray(token) && !['--limit', '-l'].includes(token[0]))
                .map((token) => token.join('='))
                .sort(),
            )}`,
          ]
        : []),
      `${row.command}:${row.site ?? row.exit ?? 'ok'}:${row.tokens.length}`,
      ...(row.site && row.site !== 'parser'
        ? [`${row.command}:${row.site}:${JSON.stringify(row.tokens.filter(Array.isArray))}`]
        : []),
      `${row.command}:${row.valid}:${row.tokens.some((token) => Array.isArray(token) && token[0] === '--')}:${JSON.stringify(row.tokens.filter((token) => !Array.isArray(token)))}`,
    ];
    const family = families.find(
      (name) =>
        (taken.get(name) ?? 0) < (name === families[0] && !name.includes(':negative-limit:') ? 2 : 1),
    );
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
  const types = `// Generated by node scripts/lfs-lock-closure-corpus.mjs from independent git-lfs outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends ${names}, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeLfsLockClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid && !row.masked} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/lfs-lock-closure-corpus.json', root), fixture],
    [new URL('test/types/lfs-lock-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent lfs lock/locks/unlock closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
