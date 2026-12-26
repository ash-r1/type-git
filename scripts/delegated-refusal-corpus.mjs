// Native witnesses for refusals that audit closures delegate to native Git
// (docs/design/audit-completion.md). Each witness runs one argv that the strict API accepts in two
// or more prepared states of the repository, configuration, environment or file system, and
// records how the baseline Git answers in each. The same argv reaching different outcomes shows
// that argv alone does not decide the refusal; the generator stops if Git does not answer as each
// witness expects. The corpus is evidence for the delegation, not a completeness argument.
//
//   node scripts/delegated-refusal-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const output = new URL('test/fixtures/delegated-refusal-corpus.json', root);
const base = await mkdtemp(join(tmpdir(), 'type-git-delegated-refusals-'));
const repository = join(base, 'repo');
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
function git(args, { cwd = repository, extra = {} } = {}) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env: { ...env, ...extra }, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8' });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
/** Run a setup command that must succeed. */
function must(args, cwd = repository) {
  const result = git(args, { cwd });
  if (result.status !== 0) throw new Error(`Setup failed: git ${args.join(' ')}: ${result.stderr}`);
}
/** A fresh repository on main with one commit tracking `file`. */
function fresh() {
  rmSync(base, { recursive: true, force: true });
  mkdirSync(repository, { recursive: true });
  writeFileSync(join(base, 'oracle-stdin'), '');
  must(['init', '-qb', 'main']);
  writeFileSync(join(repository, 'file'), 'one\n');
  must(['add', 'file']);
  must(['commit', '-qm', 'one']);
}
const operand = (value) => ({ operand: value });
const hookLog = () => join(base, 'hook-log');
const hookRuns = () => {
  try {
    return readFileSync(hookLog(), 'utf8').split('\n').filter(Boolean).length;
  } catch {
    return 0;
  }
};

/**
 * Witnesses: the closure obligation they back, the argv the strict API accepts, and the prepared
 * states with the outcome Git must reach in each (status, first diagnostic line, and for the
 * maintenance hook what the run did).
 */
const WITNESSES = [
  {
    obligation: 'mv#bad-move',
    note: 'A destination below a symbolic link is refused; the same destination below a directory is moved.',
    command: 'mv',
    tokens: [operand('file'), operand('link/file')],
    states: [
      {
        state: 'link is a symbolic link to a directory',
        prepare: () => {
          mkdirSync(join(repository, 'dir'));
          symlinkSync('dir', join(repository, 'link'));
        },
        status: 128,
        diagnostic: 'fatal: destination is beyond a symbolic link, source=file, destination=link/file',
      },
      { state: 'link is a directory', prepare: () => mkdirSync(join(repository, 'link')), status: 0, diagnostic: '' },
    ],
  },
  {
    obligation: 'apply#patch-content',
    note: 'A patch file of 1023 MiB or more is refused while it is read; the same path naming a small patch applies.',
    command: 'apply',
    tokens: [['--check'], operand('change.patch')],
    states: [
      {
        state: 'change.patch is a sparse file of 1023 MiB',
        prepare: () => {
          writeFileSync(join(repository, 'change.patch'), '');
          truncateSync(join(repository, 'change.patch'), 1024 * 1024 * 1023);
        },
        status: 128,
        diagnostic: 'error: patch too large',
      },
      {
        state: 'change.patch changes file',
        prepare: () => {
          writeFileSync(join(repository, 'file'), 'two\n');
          writeFileSync(join(repository, 'change.patch'), git(['diff']).stdout);
          must(['checkout', '--', 'file']);
        },
        status: 0,
        diagnostic: '',
      },
    ],
  },
  ...[[], [['--local']]].flatMap((scope) =>
    [
      ['config edit', [...scope]],
      ['config', [['-e'], ...scope]],
    ].map(([command, tokens]) => ({
      obligation: 'config edit#editor',
      note: 'The editor is launched on the configuration file; a failing editor is refused and a succeeding one is not.',
      command,
      tokens,
      states: [
        { state: 'GIT_EDITOR=false', env: { GIT_EDITOR: 'false' }, status: 255, diagnostic: "error: there was a problem with the editor 'false'" },
        { state: 'GIT_EDITOR=true', env: { GIT_EDITOR: 'true' }, status: 0, diagnostic: '' },
      ],
    })),
  ),
  ...[
    [['--guess-remote'], operand('../topic')],
    [operand('../tree'), operand('topic')],
  ].map((tokens) => ({
    obligation: 'worktree add#ambiguous-remote',
    note: 'A branch name guessed from remote-tracking branches is refused when two remotes have it, and checked out when one has it.',
    command: 'worktree add',
    tokens,
    states: [
      {
        state: 'remotes one and two both have topic',
        prepare: () => {
          for (const remote of ['one', 'two']) {
            must(['config', `remote.${remote}.url`, '/dev/null']);
            must(['config', `remote.${remote}.fetch`, `+refs/heads/*:refs/remotes/${remote}/*`]);
            must(['update-ref', `refs/remotes/${remote}/topic`, 'HEAD']);
          }
        },
        status: 128,
        diagnostic: "fatal: 'topic' matched multiple (2) remote tracking branches",
      },
      {
        state: 'only remote one has topic',
        prepare: () => {
          must(['config', 'remote.one.url', '/dev/null']);
          must(['config', 'remote.one.fetch', '+refs/heads/*:refs/remotes/one/*']);
          must(['update-ref', 'refs/remotes/one/topic', 'HEAD']);
        },
        status: 0,
        diagnostic: '',
      },
    ],
  })),
  {
    obligation: 'worktree add#candidate-path',
    note: 'An empty path is refused at the top level, where it has no last component; Git prefixes it with the current subdirectory, so in an empty subdirectory it adds the worktree there.',
    command: 'worktree add',
    tokens: [['--detach'], operand('')],
    states: [
      { state: 'run at the top level', status: 128, diagnostic: "fatal: invalid path ''" },
      { state: 'run in an empty subdirectory', prepare: () => mkdirSync(join(repository, 'sub')), cwd: 'sub', status: 0, diagnostic: '' },
    ],
  },
  {
    obligation: 'maintenance run#task-config',
    note: 'Under --auto the pre-auto-gc hook runs once, before the first task that needs to run; when it fails every task is skipped and the run still succeeds.',
    command: 'maintenance run',
    tokens: [['--auto'], ['--task', 'commit-graph'], ['--task', 'loose-objects']],
    config: { 'maintenance.commit-graph.auto': '1', 'maintenance.loose-objects.auto': '1' },
    states: [0, 1].map((exit) => ({
      state: `pre-auto-gc exits ${exit}`,
      prepare: () => {
        for (const message of ['two', 'three']) must(['commit', '-q', '--allow-empty', '-m', message]);
        const hook = join(repository, '.git', 'hooks', 'pre-auto-gc');
        writeFileSync(hook, `#!/bin/sh\necho run >> '${hookLog()}'\nexit ${exit}\n`);
        chmodSync(hook, 0o755);
      },
      status: 0,
      diagnostic: '',
      observe: () => ({
        hookRuns: hookRuns(),
        commitGraph: ['commit-graph', 'commit-graphs'].some((name) => existsSync(join(repository, '.git', 'objects', 'info', name))),
      }),
      expect: { hookRuns: 1, commitGraph: exit === 0 },
    })),
  },
];

/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );

try {
  fresh();
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const cases = [];
  for (const witness of WITNESSES) {
    const argv = [...witness.command.split(' '), ...serialize(witness.tokens)];
    const outcomes = [];
    for (const state of witness.states) {
      fresh();
      state.prepare?.();
      const config = Object.entries(witness.config ?? {}).flatMap(([key, value]) => ['-c', `${key}=${value}`]);
      const result = git([...config, ...argv], { cwd: state.cwd ? join(repository, state.cwd) : repository, extra: state.env });
      const diagnostic = `${result.stderr}`.split('\n').find((line) => /^(?:usage|fatal|error):/.test(line)) ?? '';
      const observed = state.observe?.();
      if (result.status !== state.status || diagnostic !== state.diagnostic || JSON.stringify(observed) !== JSON.stringify(state.expect)) {
        throw new Error(
          `${JSON.stringify(argv)} in "${state.state}": expected ${state.status} ${JSON.stringify(state.diagnostic)} ${JSON.stringify(state.expect)}, got ${result.status} ${JSON.stringify(diagnostic)} ${JSON.stringify(observed)}\n${result.stderr}`,
        );
      }
      outcomes.push({ state: state.state, status: result.status, diagnostic, ...(observed ? { observed } : {}) });
    }
    cases.push({
      obligation: witness.obligation,
      note: witness.note,
      command: witness.command,
      tokens: witness.tokens,
      argv,
      ...(witness.config ? { config: witness.config } : {}),
      outcomes,
    });
  }
  const profile = `Git ${baseline}; each witness runs in a fresh repository on main with one commit tracking file, prepared per state; HOME and XDG_CONFIG_HOME in a temporary directory, no system or global configuration; empty file-backed stdin`;
  const text = `${JSON.stringify({ profile, cases }, null, 2)}\n`;
  if (check) {
    if ((await readFile(output, 'utf8').catch(() => '')) !== text) throw new Error('delegated-refusal-corpus.json is stale');
  } else {
    await writeFile(output, text);
  }
  console.log(`Generated/checked ${cases.length} delegated refusal witnesses.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
