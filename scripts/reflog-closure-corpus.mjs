// Independent native oracle for the reflog subcommand completion closures
// (docs/design/audit-completion.md). Each argv-decided refusal site of cmd_reflog_list, _exists,
// _write, _delete, _drop and _expire is exercised by every single option word and every ordered
// pair of distinct option words of a fixed vocabulary, with each operand shape. The reflogs are
// restored before every run, so outcomes do not depend on earlier runs. Outcomes that Git decides
// from refs, objects or reflog contents are recorded as delegated. The corpus witnesses the
// closures' mappings; it is not a completeness argument.
//
//   node scripts/reflog-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-reflog-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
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
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`],
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^error: list does not accept arguments: '/, 'list-arguments'],
  [/^usage: git reflog exists /, 'exists-usage'],
  [/^fatal: invalid ref format: /, 'exists-refname'],
  [/^usage: git reflog write /, 'write-usage'],
  [/^fatal: invalid reference name: /, 'write-refname'],
  [/^fatal: invalid (old|new) object ID: '/, 'write-oid'],
  [/^error: no reflog specified to delete$/, 'delete-arity'],
  [/^error: not a reflog: /, 'delete-selector'],
  [/^error: no reflog for '@\{/, 'delete-selector'],
  [/^(fatal|usage): references specified along with --all$/, 'drop-all'],
  [/^error: reflog could not be found: ''$/, 'empty-operand'],
  [/^fatal: invalid timestamp '.*' given to '--expire(-unreachable)?'$/, 'expiry-date'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Outcomes decided from refs, objects or reflog contents. */
const DELEGATED = [
  /^error: reflog could not be found: '.+'$/,
  /^error: no reflog for '[^@]/,
  /^fatal: (old|new) object '.*' does not exist$/,
  /^fatal: cannot (start transaction|queue reflog update|commit reflog update): /,
];
const ZERO = '0'.repeat(40);
const MISSING = 'd'.repeat(40);
/** Internal help and completion words that every subcommand parser handles. */
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper']];
/** Per subcommand: option words and operand shapes. HEAD_OID is replaced by the seeded commit. */
const SUBCOMMANDS = {
  list: {
    words: HELP,
    operands: [[], [operand('x')], [operand('')], [['--'], operand('-x')], [['--']]],
  },
  exists: {
    words: HELP,
    operands: [
      [],
      [operand('HEAD')],
      [operand('main')],
      [operand('refs/heads/main')],
      [operand('missing')],
      [operand('')],
      [operand('@')],
      [operand('a..b')],
      [operand('refs/heads/a.lock')],
      [operand('a b')],
      [operand('HEAD'), operand('a..b')],
      [['--'], operand('-x')],
      [['--'], operand('--')],
    ],
  },
  write: {
    words: HELP,
    operands: [
      [],
      ['refs/heads/main', 'HEAD_OID', 'HEAD_OID'],
      ['refs/heads/main', 'HEAD_OID', 'HEAD_OID', 'm', 'x'],
      ...['HEAD', 'ORIG_HEAD', 'FETCH_HEAD', 'MERGE_HEAD', 'BISECT_EXPECTED_REV', 'FOO', 'main', 'refs/heads/main', 'refs/heads/new', 'a/b', 'a..b/c', 'refs/heads/a.lock', '', '-x'].map((ref) => [ref, 'HEAD_OID', 'HEAD_OID', 'm']),
      ...[ZERO, MISSING, 'xyz', '', ZERO.slice(1), `${ZERO}x`, 'HEAD_OID', 'HEAD', 'G'.repeat(40)].flatMap((oid) => [
        ['refs/heads/main', oid, 'HEAD_OID', 'm'],
        ['refs/heads/main', 'HEAD_OID', oid, ''],
        ['a..b', oid, oid, 'm'],
      ]),
    ].map((words) => words.map(operand)),
  },
  delete: {
    words: [...HELP, ['--dry-run'], ['-n'], ['--no-dry-run'], ['--rewrite'], ['--updateref'], ['--verbose'], ['--no-verbose']],
    operands: [
      [],
      [operand('HEAD@{0}')],
      [operand('main@{0}')],
      [operand('HEAD@{1.day.ago}')],
      [operand('HEAD@{x}')],
      [operand('missing@{0}')],
      [operand('HEAD')],
      [operand('')],
      [operand('@{0}')],
      [operand('@{0}x@{1}')],
      [operand('HEAD@{0}'), operand('HEAD')],
      [['--'], operand('-x@{0}')],
    ],
  },
  drop: {
    words: [...HELP, ['--all'], ['--no-all'], ['--single-worktree'], ['--no-single-worktree']],
    operands: [[], [operand('HEAD')], [operand('main')], [operand('missing')], [operand('')], [operand('HEAD'), operand('')], [['--'], operand('-x')]],
  },
  expire: {
    words: [
      ...HELP,
      ['--dry-run'],
      ['--rewrite'],
      ['--updateref'],
      ['--verbose'],
      ['--stale-fix'],
      ['--all'],
      ['--no-all'],
      ['--single-worktree'],
      ...['now', 'never', 'all', 'false', 'NOW', '', 'bogus', 'ja', 'jan', 'Mon', 'one', 'x never', '2.weeks.ago', '1'].map((date) => ['--expire', date]),
      ['--expire-unreachable', 'bogus'],
      ['--expire-unreachable', '90.days.ago'],
    ],
    operands: [[], [operand('HEAD')], [operand('main')], [operand('missing')], [operand('')], [operand('HEAD'), operand('')], [['--'], operand('-x')]],
  },
};

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [
    ['add', '--', 'file'],
    ['commit', '-qm', 'one'],
    ['commit', '-q', '--allow-empty', '-m', 'two'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const head = git(['rev-parse', 'HEAD']).stdout.trim();
  const gitDir = join(directory, '.git');
  const saved = join(base, 'saved');
  for (const name of ['logs', 'refs']) cpSync(join(gitDir, name), join(saved, name), { recursive: true });
  /** Restore the seeded refs and reflogs so that every run starts from the same repository. */
  const restore = () => {
    for (const name of ['logs', 'refs']) {
      rmSync(join(gitDir, name), { recursive: true, force: true });
      cpSync(join(saved, name), join(gitDir, name), { recursive: true });
    }
  };
  const cases = [];
  const unexpected = [];
  const record = (subcommand, tokens) => {
    const command = `reflog ${subcommand}`;
    const argv = ['reflog', subcommand, ...serialize(tokens)];
    restore();
    const result = git(argv);
    // exists answers 1 for a missing reflog; list, delete, drop and expire report errors with 255.
    if (![0, 1, 128, 129, 255].includes(result.status) || (result.status === 1 && subcommand !== 'exists')) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 129; the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = result.status !== 0 && !help && !(result.status === 1 && subcommand === 'exists');
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = failed && site === undefined && DELEGATED.some((pattern) => pattern.test(diagnostic));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command, tokens, argv, valid: !failed, delegated, status: result.status, diagnostic: failed ? diagnostic : '', ...(help ? { help } : {}), ...(site ? { site } : {}) });
  };
  for (const [subcommand, { words, operands }] of Object.entries(SUBCOMMANDS)) {
    for (const shape of operands) {
      const tail = shape.map((token) => (Array.isArray(token) || token.operand !== 'HEAD_OID' ? token : operand(head)));
      record(subcommand, tail);
      for (const first of words) {
        record(subcommand, [first, ...tail]);
        for (const second of words) if (first !== second) record(subcommand, [first, second, ...tail]);
      }
    }
  }
  restore();
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated SHA-1 repository with two commits on main, refs and reflogs restored before every run; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per subcommand, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated)) {
    const family = `${row.command}:${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''").replace(/: .*$/, '')}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/reflog-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeReflogClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/reflog-closure-corpus.json', root), fixture],
    [new URL('test/types/reflog-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent reflog closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
