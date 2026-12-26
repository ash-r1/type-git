// Independent native oracle for the maintenance subcommand completion closures
// (docs/design/audit-completion.md). Each argv-decided refusal site of the maintenance
// subcommands is exercised by every single option word and every ordered pair of distinct option
// words of a fixed vocabulary, with each operand shape. The schedulers are replaced through
// GIT_TEST_MAINT_SCHEDULER, and the repository and global configuration are restored before every
// run, so outcomes do not depend on earlier runs. Outcomes that Git decides from configuration,
// the repository or the platform are recorded as delegated. The corpus witnesses the closures'
// mappings; it is not a completeness argument.
//
//   node scripts/maintenance-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-maintenance-closure-'));
const directory = join(base, 'repo');
const globalConfig = join(base, 'global-config');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: globalConfig,
  // Every scheduler is available and runs `true`, so no real scheduler is touched.
  GIT_TEST_MAINT_SCHEDULER: 'crontab:true,systemctl:true,launchctl:true,schtasks:true',
  LC_ALL: 'C',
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
const serialize = (subcommand, tokens) => [
  'maintenance',
  subcommand,
  ...tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : [token[0], token[1]],
  ),
];
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^fatal: --no-schedule is not allowed$/, 'no-schedule'],
  [/^fatal: unrecognized --schedule argument '/, 'schedule-value'],
  [/^error: '.*' is not a valid task$/, 'task-value'],
  [/^error: task '.*' cannot be selected multiple times$/, 'task-duplicate'],
  [/^error: unrecognized --scheduler argument '/, 'scheduler-value'],
  [/^fatal: options '--(auto|task=)' and '--schedule=' cannot be used together$/, 'schedule-conflict'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^usage: git maintenance /, 'usage'],
];
/** Outcomes decided from configuration, the repository or the platform. */
const DELEGATED = [/^fatal: unable to add '/, /^fatal: unable to unset '/, /^fatal: repository '.*' is not registered$/];
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper']];
const NONE = [[], [operand('x')], [operand('')], [['--'], operand('x')]];
const TASKS = [['--task', 'gc'], ['--task', 'GC'], ['--task', 'commit-graph'], ['--task', 'geometric-repack'], ['--task', 'bogus'], ['--task', ''], ['--no-task']];
const SUBCOMMANDS = {
  run: {
    words: [
      ...HELP,
      ['--auto'],
      ['--no-auto'],
      ['--no-detach'],
      ['--quiet'],
      ['--no-quiet'],
      ['--schedule', 'hourly'],
      ['--schedule', 'WEEKLY'],
      ['--schedule', 'bogus'],
      ['--schedule', ''],
      ['--no-schedule'],
      ...TASKS,
    ],
    operands: NONE,
  },
  'is-needed': { words: [...HELP, ['--auto'], ['--no-auto'], ...TASKS], operands: NONE },
  register: { words: [...HELP, ['--config-file', '../other-config'], ['--config-file', ''], ['--no-config-file']], operands: NONE },
  unregister: {
    words: [...HELP, ['--config-file', '../other-config'], ['--config-file', ''], ['--no-config-file'], ['--force'], ['-f'], ['--no-force']],
    operands: NONE,
  },
  start: {
    words: [...HELP, ['--scheduler', 'auto'], ['--scheduler', 'CRON'], ['--scheduler', 'systemd-timer'], ['--scheduler', 'launchctl'], ['--scheduler', 'bogus'], ['--scheduler', ''], ['--no-scheduler']],
    operands: NONE,
  },
  stop: { words: HELP, operands: NONE },
};

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'one']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const repoConfig = join(directory, '.git', 'config');
  copyFileSync(repoConfig, join(base, 'saved-config'));
  /** Restore the repository and global configuration and drop scheduler state. */
  const restore = () => {
    copyFileSync(join(base, 'saved-config'), repoConfig);
    for (const path of [globalConfig, join(base, 'other-config'), join(base, 'systemd'), join(base, 'Library'), join(directory, '.git', 'objects', 'schedule.lock')]) {
      rmSync(path, { recursive: true, force: true });
    }
  };
  const cases = [];
  const unexpected = [];
  const record = (subcommand, tokens) => {
    const command = `maintenance ${subcommand}`;
    const argv = serialize(subcommand, tokens);
    restore();
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 0 from Git 2.56 (129 in earlier releases);
    // the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    // is-needed reports with exit status 1 that no maintenance is needed.
    const failed = result.status !== 0 && !help && !(subcommand === 'is-needed' && result.status === 1 && result.stderr === '');
    const completion =
      result.status === 0 &&
      !help &&
      tokens.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'));
    const lines = result.stderr.split('\n');
    const diagnostic = failed ? (lines.find((line) => /^(fatal|error|usage):/.test(line)) ?? lines.find((line) => line !== '') ?? '') : '';
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated = failed && site === undefined && DELEGATED.some((pattern) => lines.some((line) => pattern.test(line)));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${JSON.stringify(argv)}`);
    }
    // The temporary root differs per run, so the stored diagnostic names it by a fixed string.
    // The reason for an unwritable config file comes from the file system and differs between
    // hosts ("Not a directory" locally, "Directory not empty" on the CI runner).
    const stored = diagnostic
      .split(base)
      .join('<oracle>')
      .replace(/^(error: could not write config file .*: ).+$/, '$1<system error>');
    cases.push({ command, tokens, argv, valid: !failed, delegated, status: result.status, diagnostic: stored, ...(help ? { help } : {}), ...(completion ? { completion } : {}), ...(site ? { site } : {}) });
  };
  for (const [subcommand, { words, operands }] of Object.entries(SUBCOMMANDS)) {
    for (const tail of operands) {
      record(subcommand, tail);
      for (const first of words) {
        record(subcommand, [first, ...tail]);
        for (const second of words) if (first !== second) record(subcommand, [first, second, ...tail]);
      }
    }
  }
  // A repeated --task with the same spelling (refused) and with another case (accepted). These
  // rows are always kept as literal type checks.
  const repeatedTask = new Set();
  for (const subcommand of ['run', 'is-needed']) {
    for (const tokens of [[['--task', 'gc'], ['--task', 'gc']], [['--task', 'gc'], ['--task', 'GC']]]) {
      record(subcommand, tokens);
      repeatedTask.add(cases.at(-1));
    }
  }
  restore();
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with one commit; GIT_TEST_MAINT_SCHEDULER mocks every scheduler with true; repository and global configuration restored before every run; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per subcommand, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  typeRows.push(...repeatedTask);
  for (const row of cases.filter((candidate) => !candidate.delegated && !repeatedTask.has(candidate))) {
    const family = `${row.command}:${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/maintenance-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeMaintenanceClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/maintenance-closure-corpus.json', root), fixture],
    [new URL('test/types/maintenance-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent maintenance closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
