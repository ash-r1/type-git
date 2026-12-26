// Independent native oracle for the cherry-pick and revert completion closures
// (docs/design/audit-completion.md). Each argv-decided refusal site of run_sequencer is exercised by every single word and every ordered
// pair of distinct items of a fixed vocabulary (an item is never paired with itself), with each
// operand shape; a further vocabulary (EXTRA) is paired with every word over the first two
// operand shapes only, and a few explicit cases (SPECIFIC) cover revision options whose value
// or operand interplay a pair cannot reach. Outcomes that Git decides from repository state, object resolution or signing
// are recorded as delegated. The corpus witnesses the closure's mappings; it is not a
// completeness argument.
//
//   node scripts/sequencer-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-sequencer-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  // Signing always fails, so a signed commit is refused from the environment, never created.
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'gpg.program',
  GIT_CONFIG_VALUE_0: 'false',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  // Fixed dates keep commit ids, and so the recorded diagnostics, reproducible.
  GIT_AUTHOR_DATE: '1700000000 +0000',
  GIT_COMMITTER_DATE: '1700000000 +0000',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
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
/**
 * Spell tokens without importing production serialization: long values attach with '=',
 * except revision options that setup_revisions reads only as a separate word (--default).
 */
const SEPARATE = ['--default'];
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--') && !SEPARATE.includes(token[0])
          ? [`${token[0]}=${token[1]}`]
          : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git (cherry-pick|revert) /, 'usage'],
  [/^error: option `mainline' expects a number greater than zero$/, 'mainline'],
  [/^error: invalid value for '--empty': /, 'empty'],
  [/^fatal: Invalid cleanup mode /, 'cleanup'],
  [/^fatal: (cherry-pick|revert): .* cannot be used with /, 'incompatible'],
  [/^error: options '.*' and '.*' cannot be used together$/, 'cmdmode'],
  [/^fatal: bad revision ''$/, 'empty-revision'],
  [/^error: empty commit set passed$/, 'empty-set'],
  // setup_revisions (revision.c) resolves an empty --default only when no revision was given.
  [/^fatal: your current branch appears to be broken$/, 'empty-default'],
];
/** Outcomes decided from repository state, object resolution or signing. */
const DELEGATED = [
  /^fatal: bad revision '.+'$/,
  /^error: commit [0-9a-f]+ is a merge but no -m option was given\.$/,
  /^error: gpg failed to sign the data/,
  /^error: no (cherry-pick or revert|cherry-pick|revert) in progress$/,
  // The replay runs git merge-<strategy>; whether that program exists depends on the install.
  /^error: could not apply [0-9a-f]+\.\.\. /,
];
const COMMON = [
  ['--quit'],
  ['--continue'],
  ['--abort'],
  ['--skip'],
  ['--cleanup', 'strip'],
  ['--cleanup', 'bogus'],
  ['-n'],
  ['-e'],
  ['--no-edit'],
  ['-r'],
  ['-s'],
  ['-m', '1'],
  ['-m', '0'],
  ['-m', 'x'],
  ['--no-mainline'],
  ['--rerere-autoupdate'],
  ['--no-rerere-autoupdate'],
  ['--strategy', 'ort'],
  ['-X', 'ours'],
  ['-S'],
  ['--no-gpg-sign'],
  ['--no-walk'],
  ['--reverse'],
  ['-1'],
  ['--bogus'],
  ['--all'],
  ['--branches', 'side'],
  ['--stdin'],
];
/** Further words, paired with every word over the first two operand tails only, to bound size. */
const EXTRA = [
  ['--tags'],
  ['--max-count', '1'],
  ['--not'],
  ['--strategy', ''],
  ['-m', '+1'],
  ['--no-ff'],
];
/** Explicit cases: --default supplies a commit, --ignore-missing skips an empty revision. */
const SPECIFIC = {
  'cherry-pick': [
    [['--default', 'side']],
    [['--default', '']],
    [['--default', ''], operand('side')],
    [['--ignore-missing'], operand(''), operand('side')],
    [['--ignore-missing'], operand('')],
    [['--ignore-missing'], operand('nope'), operand('side')],
    [['--empty', 'drop'], operand('side')],
  ],
  revert: [
    [['--default', 'HEAD']],
    [['--default', '']],
    [['--default', ''], operand('HEAD')],
    [['--ignore-missing'], operand(''), operand('HEAD')],
    [['--ignore-missing'], operand('')],
    [['--ignore-missing'], operand('nope'), operand('HEAD')],
    [['--empty', 'drop'], operand('HEAD')],
  ],
};
const WORDS = {
  'cherry-pick': [
    ...COMMON,
    ['-x'],
    ['--ff'],
    ['--allow-empty'],
    ['--allow-empty-message'],
    ['--keep-redundant-commits'],
    ['--empty', 'drop'],
    ['--empty', 'bogus'],
  ],
  revert: [...COMMON, ['--reference']],
};
const OPERANDS = {
  'cherry-pick': [
    [],
    [operand('side')],
    [operand('side~1'), operand('side')],
    [operand('main..side')],
    [operand('mrg')],
    [operand('')],
    [operand('-')],
    [operand('side'), ['--']],
    [['--'], operand('side')],
    [operand('side'), ['--'], operand('')],
    [operand('nope')],
    [operand('^side')],
  ],
  revert: [
    [],
    [operand('HEAD')],
    [operand('HEAD~1..HEAD')],
    [operand('mrg')],
    [operand('')],
    [operand('-')],
    [operand('HEAD'), ['--']],
    [['--'], operand('HEAD')],
    [operand('nope')],
    [operand('^HEAD')],
  ],
};

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const seed = async (args, file, text) => {
    if (file) await writeFile(join(directory, file), text);
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  };
  await seed(['init', '-qb', 'main']);
  await seed(['add', '--', 'file'], 'file', 'one\n');
  await seed(['commit', '-qm', 'c1']);
  await seed(['switch', '-qc', 'side']);
  await seed(['add', '--', 'a'], 'a', 'a\n');
  await seed(['commit', '-qm', 's1']);
  await seed(['add', '--', 'b'], 'b', 'b\n');
  await seed(['commit', '-qm', 's2']);
  await seed(['switch', '-q', 'main']);
  await seed(['add', '--', 'file'], 'file', 'two\n');
  await seed(['commit', '-qm', 'c2']);
  await seed(['switch', '-qc', 'mrg']);
  await seed(['merge', '-q', '--no-ff', '-m', 'merge', 'side']);
  await seed(['switch', '-q', 'side']);
  await seed(['switch', '-q', 'main']);
  const tip = git(['rev-parse', 'HEAD']).stdout.trim();
  /** Return to main at c2 with a clean tree and no sequencer state before every case. */
  const reset = () => {
    for (const args of [
      ['cherry-pick', '--quit'],
      ['revert', '--quit'],
      ['reset', '-q', '--hard', tip],
      ['clean', '-qfdx'],
    ]) {
      const result = git(args);
      if (result.status !== 0 && args[1] !== '--quit') throw new Error(`Cannot reset oracle: ${args.join(' ')}: ${result.stderr}`);
    }
    if (git(['update-ref', 'refs/heads/main', tip]).status !== 0) throw new Error('Cannot restore main');
    if (git(['symbolic-ref', 'HEAD', 'refs/heads/main']).status !== 0) throw new Error('Cannot restore HEAD');
    if (git(['reset', '-q', '--hard', tip]).status !== 0) throw new Error('Cannot restore the tree');
  };
  const cases = [];
  const unexpected = [];
  const record = (command, tokens) => {
    reset();
    const argv = [command, ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    // A conflicted replay exits 1 without a diagnostic line; an empty commit set after a
    // revision operand or a ref option depends on what the revisions or refs resolve to.
    // Refs matched by a pattern, listed by --tags or read from stdin depend on the repository
    // and the input.
    const operands = tokens.some(
      (token) => !Array.isArray(token) || ['--all', '--branches', '--tags', '--stdin'].includes(token[0]),
    );
    const delegated =
      result.status !== 0 &&
      (DELEGATED.some((pattern) => pattern.test(diagnostic)) ||
        (result.status === 1 && diagnostic === '') ||
        (operands && diagnostic === 'error: empty commit set passed'));
    const site = result.status !== 0 && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr.split('\n')[0]}`);
    }
    cases.push({ command, tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const command of ['cherry-pick', 'revert']) {
    for (const tail of OPERANDS[command]) {
      for (const first of WORDS[command]) {
        record(command, [first, ...tail]);
        for (const second of WORDS[command]) if (first !== second) record(command, [first, second, ...tail]);
      }
    }
    for (const tail of OPERANDS[command].slice(0, 2)) {
      for (const extra of EXTRA) {
        record(command, [extra, ...tail]);
        for (const word of [...WORDS[command], ...EXTRA]) {
          if (word === extra) continue;
          record(command, [extra, word, ...tail]);
          if (!EXTRA.includes(word)) record(command, [word, extra, ...tail]);
        }
      }
    }
  }
  for (const command of ['cherry-pick', 'revert']) {
    for (const tokens of SPECIFIC[command]) record(command, tokens);
  }
  if (process.env.DUMP) {
    const counts = new Map();
    const examples = new Map();
    for (const line of unexpected) { const k = line.replace(/^\[.*?\]: /, '').replace(/[0-9a-f]{7,}/g, 'H'); counts.set(k, (counts.get(k) ?? 0) + 1); const e = examples.get(k) ?? []; if (e.length < 4) e.push(line.match(/^\[.*?\]/)[0]); examples.set(k, e); }
    for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1])) console.log(v, k, '\n    ', examples.get(k).join('\n     '));
    process.exit(0);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository: main at c2 over c1, side with two commits adding new files, mrg merging side into c2, @{-1} naming side; main, the tree and sequencer state restored before every case; gpg.program=false; GIT_EDITOR=true; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  // Every control option with every EXTRA word and every SPECIFIC case is kept first, so a
  // rule that only those combinations reach keeps a literal check.
  const controls = ['--quit', '--continue', '--abort', '--skip'];
  // revert has no --no-ff or --empty, so those rows have no literal argument type.
  const untyped = (row) =>
    row.command === 'revert' &&
    row.tokens.some((token) => Array.isArray(token) && ['--no-ff', '--empty'].includes(token[0]));
  const pinned = (row) =>
    !untyped(row) &&
    (SPECIFIC[row.command].includes(row.tokens) ||
    (row.tokens.length === 2 &&
      controls.includes(row.tokens[0][0]) &&
      EXTRA.includes(row.tokens[1])));
  for (const row of cases.filter((candidate) => !candidate.delegated && pinned(candidate))) {
    typeRows.push(row);
  }
  for (const row of cases.filter(
    (candidate) => !candidate.delegated && !pinned(candidate) && !untyped(candidate),
  )) {
    const family = `${row.command}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/sequencer-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends 'cherry-pick' | 'revert', A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeSequencerClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<'${row.command}', ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/sequencer-closure-corpus.json', root), fixture],
    [new URL('test/types/sequencer-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent cherry-pick and revert closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
