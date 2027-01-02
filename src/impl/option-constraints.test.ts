import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import { COMMAND_CONSTRAINTS } from '../constraints/commands.js';
import { type Assignment, assignments } from '../constraints/explore.js';
import { INPUT_CONSTRAINTS } from '../constraints/inputs.js';
import { violations } from '../constraints/model.js';
import type { GitContext } from '../core/context.js';
import type { CloneOpts } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';

const supportsSubmoduleFilter = spawnSync('git', ['clone', '-h'], {
  encoding: 'utf8',
}).stdout.includes('also-filter-submodules');
// The rebase backend comparison runs every option the audit covers, the newest being
// --update-refs (Git 2.38); older Git refuses it as unknown, which is not the rule under test.
// Git 2.38 and 2.39 also let --update-refs pass with apply-backend options such as
// --whitespace=fix (observed); Git 2.40 refuses that pair, as the pinned grammar does.
const supportsRebaseUpdateRefs = gitAtLeast(2, 40);
// Git that knows --empty but not its stop value (for example 2.43) refuses the value in the option
// callback (exit 128); Git without --empty (2.25) reports an unknown option. Both happen before a
// later -h, so only a release that accepts --empty=stop reaches the plain usage exit.
const emptyStopProbe = spawnSync('git', ['rebase', '--empty=stop', '-h'], { encoding: 'utf8' });
const supportsRebaseEmptyStop = emptyStopProbe.status === 129 && emptyStopProbe.stderr === '';
// `git worktree add --orphan` arrived in Git 2.42; older Git (2.25) refuses it as unknown.
const supportsWorktreeOrphan = spawnSync('git', ['worktree', 'add', '-h'], {
  encoding: 'utf8',
}).stdout.includes('--orphan');

describe('option constraints against independent Git executions', () => {
  let root: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let environment: Record<string, string>;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-options-'));
    environment = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_GLOBAL: join(root, 'empty-config'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_TERMINAL_PROMPT: '0',
    };
    await writeFile(join(root, 'empty-config'), '');
    git = {
      runtime: createNodeAdapters(),
      home: root,
      inheritEnv: false,
      env: environment,
    };
    repo = await initRepo(git, join(root, 'source'));
    await tg.raw(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    await writeFile(join(repo.workdir, 'file'), 'initial\n');
    await tg.add(repo, 'file');
    await tg.commit(repo, { message: 'initial' });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  function raw(args: string[]) {
    // A single Git call has exceeded 15 s on hosted Windows runners.
    const result = spawnSync('git', args, { env: environment, encoding: 'utf8', timeout: 60_000 });
    if (result.error) {
      throw result.error;
    }
    expect(result.signal).toBeNull();
    return result;
  }

  it('checks ls-remote sort keys like Git for every client', async () => {
    const bare = await tg.clone(git, repo.workdir, join(root, 'bare-sort'), { bare: true });
    for (const sort of [
      'refname',
      '-refname',
      'v:refname',
      'objectname:short',
      'color:red',
      '',
      '-',
      'foo',
      'refname:bogus',
      'objectname:short=0',
      'color:',
      'color:bogus',
    ]) {
      const native = raw(['ls-remote', `--sort=${sort}`, repo.workdir]);
      const label = `${JSON.stringify(sort)}: ${native.stderr}`;
      for (const run of [
        () => tg.lsRemote(git, repo.workdir, { sort }),
        () => tg.lsRemote(repo, repo.workdir, { sort }),
        () => tg.lsRemote(bare, repo.workdir, { sort }),
      ]) {
        if (native.status === 0) {
          await expect(run(), label).resolves.toBeDefined();
        } else {
          await expect(run(), label).rejects.toBeInstanceOf(GitArgumentError);
        }
      }
    }
  });

  it('checks init --shared modes and initial branch names like Git', async () => {
    let index = 0;
    const target = () => {
      index += 1;
      return join(root, `init-${index}`);
    };
    for (const shared of [
      true,
      false,
      'group',
      'umask',
      'all',
      'world',
      'everybody',
      0,
      1,
      2,
      3,
      0o640,
      0o660,
      0o600,
      0o700,
      0o400,
      0o044,
      0o1600,
      -1,
      -0o177,
      2 ** 31 - 1,
      -(2 ** 31),
      1.5,
    ] as const) {
      const spelled =
        shared === true
          ? ['--shared']
          : shared === false
            ? []
            : typeof shared === 'number'
              ? [`--shared=${shared.toString(8)}`]
              : [`--shared=${shared}`];
      const native = raw(['init', '-q', ...spelled, target()]);
      const label = `${String(shared)}: ${native.stderr}`;
      if (native.status === 0) {
        await expect(initRepo(git, target(), { shared }), label).resolves.toBeDefined();
      } else {
        await expect(initRepo(git, target(), { shared }), label).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      }
    }
    // Outside the C int range, a 64-bit long keeps the low 32 bits of the mode and a 32-bit one
    // saturates it, so the same value means different modes: refused before Git runs.
    for (const shared of [2 ** 31 + 0o600, 2 ** 32 + 0o660, -(2 ** 31) - 1]) {
      const directory = target();
      await expect(tg.init(git, directory, { shared }), String(shared)).rejects.toThrow(
        'init: shared must be from',
      );
      expect(existsSync(directory)).toBe(false);
    }
    // check_refname_format of refs/heads/<name> decides the initial branch; Git refuses a bad
    // name only after creating the repository files, so type-git refuses it before running.
    for (const name of ['main', 'a/b', 'HEAD', '-x', '', 'a..b', 'a.lock', 'a b', '.a', 'a/']) {
      const valid = raw(['check-ref-format', `refs/heads/${name}`]).status === 0;
      const directory = target();
      if (valid) {
        await expect(
          initRepo(git, directory, { initialBranch: name }),
          name,
        ).resolves.toBeDefined();
      } else {
        // Refused before Git runs, so on every Git version.
        await expect(tg.init(git, directory, { initialBranch: name }), name).rejects.toBeInstanceOf(
          GitArgumentError,
        );
        expect(existsSync(directory), name).toBe(false);
      }
    }
    expect(raw(['-C', root, 'init', '-q', '']).status).not.toBe(0);
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    await expect(initRepo(git, '')).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('refuses numbers outside the C int range, which Git builds read differently', async () => {
    // A 64-bit long narrows 4294967297 to 1 where a 32-bit one saturates it.
    const head = await tg.revParse(repo, 'HEAD');
    const refused: [string, () => Promise<unknown>][] = [
      ['fetch.deepen', () => tg.fetch(repo, { remote: 'origin', deepen: 4294967297 })],
      ['fetch.deepen', () => tg.fetch(repo, { remote: 'origin', deepen: 2147483648 })],
      ['pull.deepen', () => tg.pull(repo, { remote: 'origin', deepen: 2147483648 })],
      ['pull.depth', () => tg.pull(repo, { remote: 'origin', depth: 4294967297 })],
      ['fetch.jobs', () => tg.fetch(repo, { remote: 'origin', jobs: 4294967297 })],
      ['log.maxCount', () => tg.log(repo, { maxCount: 4294967297 })],
      ['log.skip', () => tg.log(repo, { skip: -4294967295 })],
      ['diff.context', () => tg.diff(repo, 'HEAD', { context: 2147483648 })],
      ['diff.renameLimit', () => tg.diff(repo, 'HEAD', { renameLimit: 4294967297 })],
      ['lsTree.abbrev', () => tg.lsTree(repo, head, { abbrev: 4294967297 })],
    ];
    for (const [id, call] of refused) {
      await expect(call(), id).rejects.toThrow(`[${id}]`);
    }
    // Checked in the functions themselves, with the same range.
    const checked: [string, () => Promise<unknown>][] = [
      ['tagList: lines', () => tg.tagList(repo, { lines: 4294967297 })],
      ['merge: log', () => tg.merge(repo, 'HEAD', { log: 2147483648 })],
      ['pull: log', () => tg.pull(repo, { remote: 'origin', log: 4294967297 })],
      ['submoduleSummary: limit', () => tg.submoduleSummary(repo, { limit: 4294967297 })],
      ['revParse: short', () => tg.revParse(repo, 'HEAD', { short: 2 ** 32 + 40 })],
      ['lfsMigrateInfo: top', () => tg.lfsMigrateInfo(repo, { top: 2 ** 32 + 1 })],
    ];
    for (const [prefix, call] of checked) {
      await expect(call(), prefix).rejects.toThrow(`${prefix} must be an integer from -2147483648`);
    }
    await expect(tg.fetch(repo, { remote: 'origin', filter: 'blob:limit=4g' })).rejects.toThrow(
      '[fetch.filter-grammar]',
    );
    // The bounds themselves pass the check (Git may still refuse them).
    expect(await tg.revParse(repo, 'HEAD', { short: 2147483647 })).toMatch(/^[0-9a-f]{40,64}$/);
    expect((await tg.log(repo, { maxCount: 2147483647 })).length).toBeGreaterThan(0);
  });

  it('preserves boolean ls-tree abbreviation for worktree and bare repositories', async () => {
    const bare = await tg.clone(git, repo.workdir, join(root, 'bare'), { bare: true });
    for (const client of [repo, bare]) {
      for (const abbrev of [true, false, 7]) {
        const entries = await tg.lsTree(client, 'HEAD', { abbrev });
        expect(entries).toHaveLength(1);
        expect(entries[0]?.path).toBe('file');
      }
    }
  });

  it('compares every LFS checkout stage/destination combination with the LFS parser', async () => {
    for (const options of assignments({
      base: [false, true],
      ours: [false, true],
      theirs: [false, true],
      to: [undefined, '', 'output'],
    })) {
      const args = ['-C', repo.workdir, 'lfs', 'checkout'];
      if (options.base) {
        args.push('--base');
      }
      if (options.ours) {
        args.push('--ours');
      }
      if (options.theirs) {
        args.push('--theirs');
      }
      if (options.to !== undefined) {
        args.push(`--to=${options.to}`);
      }
      args.push('file');
      const result = raw(args);
      const optionError = /at most one of|must be used together/.test(
        result.stderr + result.stdout,
      );
      expect(optionError, `${JSON.stringify(options)}: ${result.stderr}`).toBe(
        violations(COMMAND_CONSTRAINTS.lfsCheckout, options).length > 0,
      );
      // A valid conflict invocation can still fail: this fixture has no unmerged index.
      if (!(options.base || options.ours || options.theirs || options.to)) {
        expect(result.status).toBe(0);
      }
    }
    await expect(tg.lfsCheckout(repo, 'file', { ours: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await tg.lfsCheckout(repo, 'file', { onProgress: () => undefined });
    const result = raw(['-C', repo.workdir, 'lfs', 'checkout', '--include=*.bin']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('unknown flag');
  });

  it('checks cached LFS lock constraints without contacting a server', async () => {
    for (const options of assignments({
      cached: [true],
      local: [false, true],
      verify: [false, true],
      limit: [undefined, -1, 0, 1],
      id: [undefined, '', '1'],
    })) {
      const args = ['-C', repo.workdir, 'lfs', 'locks', '--json', '--cached'];
      if (options.local) {
        args.push('--local');
      }
      if (options.verify) {
        args.push('--verify');
      }
      if (options.limit !== undefined) {
        args.push(`--limit=${options.limit}`);
      }
      if (options.id !== undefined) {
        args.push(`--id=${options.id}`);
      }
      const result = raw(args);
      expect(result.status === 0, `${JSON.stringify(options)}: ${result.stderr}`).toBe(
        // The command line carries --json, which lets a cached search with a negative limit exit 0.
        violations(COMMAND_CONSTRAINTS.lfsLocks, { ...options, json: true }).length === 0,
      );
    }
    expect(await tg.lfsLocks(repo, { cached: true })).toEqual([]);
    expect(await tg.lfsLocks(repo, { cached: true, verify: true })).toEqual([]);
  }, 30000);

  it('compares LFS migrate info fixup combinations, including empty filters and default pointers', async () => {
    for (const options of assignments({
      fixup: [false, true],
      include: [undefined, '', '*.bin'],
      pointers: [undefined, 'follow', 'no-follow', 'ignore'],
    })) {
      const args = ['-C', repo.workdir, 'lfs', 'migrate', 'info', '--skip-fetch'];
      if (options.fixup) {
        args.push('--fixup');
      }
      if (options.include !== undefined) {
        args.push(`--include=${options.include}`);
      }
      if (options.pointers !== undefined) {
        args.push(`--pointers=${options.pointers}`);
      }
      const result = raw(args);
      expect(result.status === 0, `${JSON.stringify(options)}: ${result.stderr}`).toBe(
        violations(COMMAND_CONSTRAINTS.lfsMigrateInfo, options).length === 0,
      );
    }
    await expect(
      tg.lfsMigrateInfo(repo, { fixup: true, pointers: 'follow' } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await tg.lfsMigrateInfo(repo, { fixup: true, pointers: 'ignore', skipFetch: true });
  }, 30000);

  it('checks LFS migrate import size thresholds and no-rewrite prerequisites', async () => {
    for (const above of ['0', '0.5b', '1b', '0.001kb']) {
      const options = { above, include: '*.bin' };
      const result = raw([
        '-C',
        repo.workdir,
        'lfs',
        'migrate',
        'import',
        '--skip-fetch',
        `--above=${above}`,
        '--include=*.bin',
      ]);
      expect(/Cannot use --above/.test(result.stderr), result.stderr).toBe(
        violations(COMMAND_CONSTRAINTS.lfsMigrateImport, options).length > 0,
      );
      if (above === '0' || above === '0.5b') {
        expect(result.status, result.stderr).toBe(0);
      }
    }
    const result = raw(['-C', repo.workdir, 'lfs', 'migrate', 'import', '--no-rewrite']);
    expect(result.stderr).toContain('Expected one or more files');
    await expect(tg.lfsMigrateImport(repo, { noRewrite: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(
      tg.lfsMigrateImport(repo, { above: '1kb', include: '*.bin' }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tg.lfsMigrateExport(repo, {} as never)).rejects.toBeInstanceOf(GitArgumentError);
    const missing = raw(['-C', repo.workdir, 'lfs', 'migrate', 'export', '--skip-fetch']);
    expect(missing.stderr).toContain('must be specified with --include');
  });

  it('checks all reset modes and intent-to-add states against Git', async () => {
    for (const options of assignments({
      mode: [undefined, 'soft', 'mixed', 'hard', 'merge', 'keep'],
      intentToAdd: [undefined, false, true],
    })) {
      const args = ['-C', repo.workdir, 'reset'];
      if (options.mode) {
        args.push(`--${options.mode}`);
      }
      if (options.intentToAdd) {
        args.push('-N');
      }
      args.push('HEAD');
      const result = raw(args);
      expect(result.status === 0, `${JSON.stringify(options)}: ${result.stderr}`).toBe(
        violations(COMMAND_CONSTRAINTS.reset, options).length === 0,
      );
    }
    await expect(
      tg.reset(repo, 'HEAD', { mode: 'hard', intentToAdd: true } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it.skipIf(!supportsRebaseUpdateRefs)(
    'checks rebase backend selections and actions against Git',
    async () => {
      await tg.raw(repo, ['checkout', '-q', '-b', 'topic']);
      await writeFile(join(repo.workdir, 'topic'), 'topic\n');
      await tg.add(repo, 'topic');
      await tg.commit(repo, { message: 'topic' });
      await tg.raw(repo, ['checkout', '-q', 'main']);
      await writeFile(join(repo.workdir, 'main'), 'main\n');
      await tg.add(repo, 'main');
      await tg.commit(repo, { message: 'main' });
      await tg.raw(repo, ['checkout', '-q', 'topic']);
      const start = (await tg.raw(repo, ['rev-parse', 'topic'])).stdout.trim();
      for (const options of assignments({
        apply: [undefined, true],
        whitespace: [undefined, 'fix'],
        root: [undefined, true],
        onto: [undefined, 'main'],
        keepBase: [undefined, true],
        reapplyCherryPicks: [undefined, true],
        ignoreWhitespace: [undefined, true],
        updateRefs: [undefined, true],
      })) {
        // A refused native run leaves nothing to undo; a successful one is undone below.
        const args = ['-C', repo.workdir, 'rebase', '-q'];
        for (const [key, flag] of [
          ['apply', '--apply'],
          ['root', '--root'],
          ['keepBase', '--keep-base'],
          ['reapplyCherryPicks', '--reapply-cherry-picks'],
          ['ignoreWhitespace', '--ignore-whitespace'],
          ['updateRefs', '--update-refs'],
        ] as const) {
          if (options[key]) {
            args.push(flag);
          }
        }
        if (options.whitespace) {
          args.push('--whitespace', String(options.whitespace));
        }
        if (options.onto) {
          args.push('--onto', String(options.onto));
        }
        if (!options.root) {
          args.push('main');
        }
        const result = raw(args);
        if (result.status === 0) {
          raw(['-C', repo.workdir, 'reset', '-q', '--hard', start]);
        }
        const opts = { ...options, quiet: true, ...(options.root ? {} : { upstream: 'main' }) };
        const refused = await tg.rebase(repo, opts as never).then(
          () => false,
          (error) => {
            if (error instanceof GitArgumentError) {
              return true;
            }
            throw error;
          },
        );
        raw(['-C', repo.workdir, 'reset', '-q', '--hard', start]);
        expect(refused, `${JSON.stringify(options)}: ${result.stderr}`).toBe(result.status !== 0);
      }
      // @ts-expect-error -- the types refuse options next to a rebase action too
      await expect(tg.rebase(repo, { abort: true, quiet: true })).rejects.toBeInstanceOf(
        GitArgumentError,
      );
      // check_exec_cmd refuses a command with a newline, a blank one, and an empty one in a list.
      for (const exec of ['', 'a\nb', ' \t']) {
        await expect(tg.rebase(repo, { upstream: 'main', exec })).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      }
      await expect(
        tg.rebase(repo, { upstream: 'main', exec: ['true', ''] } as never),
      ).rejects.toBeInstanceOf(GitArgumentError);
      for (const exec of ['', 'a\nb', ' \t']) {
        expect(raw(['-C', repo.workdir, 'rebase', '--exec', exec, 'main']).status).not.toBe(0);
      }
      await expect(
        tg.rebase(repo, { upstream: 'main', whitespace: 'bogus' } as never),
      ).rejects.toBeInstanceOf(GitArgumentError);
      expect(raw(['-C', repo.workdir, 'rebase', '--whitespace', 'bogus', 'main']).status).not.toBe(
        0,
      );
    },
    180_000,
  );

  it.skipIf(!supportsRebaseEmptyStop)('passes rebase --empty=stop to Git', async () => {
    await tg.rebase(repo, { upstream: 'main', empty: 'stop' });
  });

  it('checks show output-format and first-pass quiet combinations against Git', async () => {
    for (const options of assignments({
      stat: [undefined, false, true],
      nameOnly: [undefined, false, true],
      nameStatus: [undefined, false, true],
      quiet: [undefined, false, true],
    })) {
      // Same emission order as WorktreeRepo.show; Git parses --quiet in its first pass.
      const args = ['-C', repo.workdir, 'show'];
      if (options.stat) {
        args.push('--stat');
      }
      if (options.nameOnly) {
        args.push('--name-only');
      }
      if (options.nameStatus) {
        args.push('--name-status');
      }
      if (options.quiet) {
        args.push('--quiet');
      }
      args.push('HEAD');
      const result = raw(args);
      const accepted = violations(COMMAND_CONSTRAINTS.show, options).length === 0;
      // Newer Git lets --stat clear the first-pass --quiet; the model keeps the Git 2.25 refusal.
      const portableRefusal = Boolean(options.quiet && options.stat) && !accepted;
      expect(
        result.status === 0 ? accepted || portableRefusal : !accepted,
        `${JSON.stringify(options)}: ${result.stderr}`,
      ).toBe(true);
    }
    await expect(
      tg.show(repo, 'HEAD', { nameOnly: true, nameStatus: true } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await expect(
      tg.show(repo, 'HEAD', { quiet: true, nameOnly: true } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await expect(
      tg.show(repo, 'HEAD', { quiet: true, stat: true, nameOnly: true } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    // Git releases differ on whether --stat output survives --quiet; only acceptance is portable.
    await expect(tg.show(repo, 'HEAD', { quiet: true, stat: true })).resolves.toMatch(/^commit /);
  });

  it('checks add mode, dry-run and executable-bit combinations against Git', async () => {
    for (const options of assignments({
      all: [undefined, true],
      dryRun: [undefined, true],
      update: [undefined, true],
      ignoreRemoval: [undefined, true],
      ignoreMissing: [undefined, true],
      chmod: [undefined, '+x', '-x', 'x'],
    })) {
      // Same emission order as WorktreeRepo.add.
      const args = ['-C', repo.workdir, 'add'];
      if (options.all) {
        args.push('--all');
      }
      if (options.dryRun) {
        args.push('--dry-run');
      }
      if (options.update) {
        args.push('--update');
      }
      if (options.ignoreRemoval) {
        args.push('--ignore-removal');
      }
      if (options.ignoreMissing) {
        args.push('--ignore-missing');
      }
      if (options.chmod) {
        args.push(`--chmod=${options.chmod}`);
      }
      args.push('--', 'file');
      const result = raw(args);
      const rejected = violations(COMMAND_CONSTRAINTS.add, options).map((rule) => rule.id);
      // The only type-git rule rejects a combination that Git silently reinterprets as --no-all.
      expect(
        result.status === 0,
        `${JSON.stringify(options)}: ${result.stderr} ${rejected.join(',')}`,
      ).toBe(rejected.filter((id) => id !== 'add.all-ignoreRemoval').length === 0);
      // Kept independent of the rule table so that dropping the type-git rule still fails here.
      const reinterpretedAll = options.all === true && options.ignoreRemoval === true;
      expect(rejected.includes('add.all-ignoreRemoval')).toBe(reinterpretedAll);
      if (rejected.length > 0 || reinterpretedAll) {
        await expect(tg.add(repo, 'file', options as never)).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      } else {
        // The real emission order must reach the same native acceptance.
        await expect(tg.add(repo, 'file', options as never)).resolves.toBeUndefined();
      }
    }
  });

  it('checks empty pathspecs in add, rm, path checkout and restore against Git', async () => {
    // rm runs as a dry run so every case starts from the same tracked file.
    const commands = [
      { name: 'add', argv: ['add'], run: (paths: string[]) => tg.add(repo, paths) },
      {
        name: 'rm',
        argv: ['rm', '--dry-run'],
        run: (paths: string[]) => tg.rm(repo, paths, { dryRun: true }),
      },
      { name: 'checkout', argv: ['checkout'], run: (paths: string[]) => tg.checkout(repo, paths) },
      { name: 'restore', argv: ['restore'], run: (paths: string[]) => tg.restore(repo, paths) },
      {
        name: 'restore --staged',
        argv: ['restore', '--staged'],
        run: (paths: string[]) => tg.restore(repo, paths, { staged: true }),
      },
    ];
    for (const command of commands) {
      for (const paths of [[''], ['file'], ['file', ''], ['', 'file']]) {
        const result = raw(['-C', repo.workdir, ...command.argv, '--', ...paths]);
        const rejected = violations(INPUT_CONSTRAINTS.pathspec, { paths, emptyPathspec: '' });
        const label = `${command.name} ${JSON.stringify(paths)}: ${result.stderr}`;
        // Kept independent of the rule table: Git refuses exactly the lists with an empty entry.
        expect(result.status === 0, label).toBe(!paths.includes(''));
        expect(rejected.length === 0, label).toBe(!paths.includes(''));
        if (paths.includes('')) {
          expect(result.stderr, label).toContain('empty string is not a valid pathspec');
          await expect(command.run(paths), label).rejects.toBeInstanceOf(GitArgumentError);
        } else {
          await expect(command.run(paths), label).resolves.toBeUndefined();
        }
      }
    }
    // A single string is checked like a one-element list.
    await expect(tg.add(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tg.restore(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tg.rm(repo, '', { dryRun: true })).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('checks empty switch targets against Git', async () => {
    for (const [argv, opts] of [
      [[], undefined],
      [['-c'], { create: true }],
      [['-C'], { forceCreate: true }],
      [['--detach'], { detach: true }],
    ] as const) {
      const result = raw(['-C', repo.workdir, 'switch', ...argv, '']);
      const label = `${JSON.stringify(argv)}: ${result.stderr}`;
      // Kept independent of the rule table: Git never accepts an empty target.
      expect(result.status, label).toBe(128);
      expect(violations(INPUT_CONSTRAINTS.switchTarget, { branch: '' }), label).toHaveLength(1);
      // @ts-expect-error -- the literal empty target is refused in the types too.
      await expect(tg.switch(repo, '', opts), label).rejects.toBeInstanceOf(GitArgumentError);
    }
    expect(violations(INPUT_CONSTRAINTS.switchTarget, { branch: 'main' })).toHaveLength(0);
    await expect(tg.switch(repo, 'main')).resolves.toBeUndefined();
  });

  it('checks switch modes, tracking, start points and conflict styles against Git', async () => {
    raw(['-C', repo.workdir, 'branch', 'other']);
    raw(['-C', repo.workdir, 'config', 'remote.origin.url', repo.workdir]);
    raw([
      '-C',
      repo.workdir,
      'config',
      'remote.origin.fetch',
      '+refs/heads/*:refs/remotes/origin/*',
    ]);
    raw(['-C', repo.workdir, 'update-ref', 'refs/remotes/origin/feat', 'HEAD']);
    // Only an accepted switch changes HEAD or creates a branch.
    const reset = () => {
      raw(['-C', repo.workdir, 'switch', '-qf', 'main']);
      raw(['-C', repo.workdir, 'branch', '-qD', 'neu', 'feat']);
    };
    for (const options of assignments({
      create: [undefined, true],
      forceCreate: [undefined, true],
      orphan: [undefined, true],
      detach: [undefined, true],
      track: [undefined, true],
      conflict: [undefined, 'diff3'],
      force: [undefined, true],
      startPoint: [undefined, 'main'],
    })) {
      const creates = options.create || options.forceCreate || options.orphan;
      // Without a creation mode, --track derives the new branch name from a slashed target; a
      // plain switch to a remote-tracking branch is refused from repository state instead.
      const targets = creates
        ? ['neu']
        : options.track || options.detach
          ? ['other', 'origin/feat']
          : ['other'];
      for (const target of targets) {
        // Independent of WorktreeRepo.switch: options first, then the target as the value of
        // -c/-C/--orphan or as the first operand, then the start point.
        const args = ['-C', repo.workdir, 'switch'];
        if (options.detach) {
          args.push('--detach');
        }
        if (options.track) {
          args.push('--track');
        }
        if (options.conflict) {
          args.push(`--conflict=${options.conflict}`);
        }
        if (options.force) {
          args.push('--force');
        }
        if (options.create) {
          args.push('-c');
        }
        if (options.forceCreate) {
          args.push('-C');
        }
        if (options.orphan) {
          args.push('--orphan');
        }
        args.push(target);
        if (options.startPoint) {
          args.push(String(options.startPoint));
        }
        const result = raw(args);
        const rejected = [
          ...violations(COMMAND_CONSTRAINTS.switch, options),
          ...violations(INPUT_CONSTRAINTS.switchTarget, { ...options, branch: target }),
        ].map((rule) => rule.id);
        const label = `${JSON.stringify(args.slice(3))}: ${result.stderr} ${rejected.join(',')}`;
        expect(result.status === 0, label).toBe(rejected.length === 0);
        if (rejected.length > 0) {
          await expect(tg.switch(repo, target, options as never), label).rejects.toBeInstanceOf(
            GitArgumentError,
          );
        } else {
          reset();
          await expect(tg.switch(repo, target, options as never), label).resolves.toBeUndefined();
          reset();
        }
      }
    }
  }, 30000);

  it('checks checkout branch modes, tracking, start points and names against Git', async () => {
    raw(['-C', repo.workdir, 'branch', 'other']);
    // The start point differs from main, so a dropped start point would create a different branch.
    // A local branch, so --track accepts it as a start point.
    raw(['-C', repo.workdir, 'branch', 'base']);
    raw(['-C', repo.workdir, 'commit', '-q', '--allow-empty', '-m', 'second']);
    const startCommit = raw(['-C', repo.workdir, 'rev-parse', 'base']).stdout.trim();
    const branchCommit = (name: string) =>
      raw(['-C', repo.workdir, 'rev-parse', '--verify', '-q', `refs/heads/${name}`]).stdout.trim();
    raw(['-C', repo.workdir, 'config', 'remote.origin.url', repo.workdir]);
    raw([
      '-C',
      repo.workdir,
      'config',
      'remote.origin.fetch',
      '+refs/heads/*:refs/remotes/origin/*',
    ]);
    raw(['-C', repo.workdir, 'update-ref', 'refs/remotes/origin/feat', 'HEAD']);
    // Only an accepted checkout changes HEAD or creates a branch, so the repository is reset
    // after a run that succeeded and not before each case (two native runs per case otherwise).
    let dirty = true;
    const reset = () => {
      raw(['-C', repo.workdir, 'checkout', '-qf', 'main']);
      raw(['-C', repo.workdir, 'branch', '-qD', 'neu', 'feat', 'a..b']);
      dirty = false;
    };
    for (const options of assignments({
      createBranch: [undefined, true],
      forceCreateBranch: [undefined, true],
      orphan: [undefined, true],
      detach: [undefined, true],
      track: [undefined, true],
      createReflog: [undefined, true],
      conflict: [undefined, 'diff3'],
      force: [undefined, true],
      startPoint: [undefined, 'base'],
    })) {
      const creates = options.createBranch || options.forceCreateBranch || options.orphan;
      // A new branch (not an orphan) must start at the requested start point.
      const startsAt = (target: string) =>
        (options.createBranch || options.forceCreateBranch) && !options.orphan && options.startPoint
          ? branchCommit(target)
          : startCommit;
      const targets = creates ? ['neu', 'a..b', ''] : ['other', 'origin/feat', 'main', ''];
      for (const target of targets) {
        // Independent of WorktreeRepo.checkout: options first, then the target as the value of
        // -b/-B/--orphan or as the first operand, then the start point.
        const args = ['-C', repo.workdir, 'checkout'];
        if (options.detach) {
          args.push('--detach');
        }
        if (options.track) {
          args.push('--track');
        }
        if (options.createReflog) {
          args.push('-l');
        }
        if (options.conflict) {
          args.push(`--conflict=${options.conflict}`);
        }
        if (options.force) {
          args.push('--force');
        }
        // Every requested creation mode names the target, so Git sees each conflicting mode.
        for (const [set, flag] of [
          [options.createBranch, '-b'],
          [options.forceCreateBranch, '-B'],
          [options.orphan, '--orphan'],
        ] as const) {
          if (set) {
            args.push(flag, target);
          }
        }
        if (!creates) {
          args.push(target);
        }
        if (options.startPoint) {
          args.push(String(options.startPoint));
        }
        if (dirty) {
          reset();
        }
        const result = raw(args);
        dirty ||= result.status === 0;
        const rejected = [
          ...violations(COMMAND_CONSTRAINTS.checkoutBranch, options),
          ...violations(INPUT_CONSTRAINTS.checkoutTarget, { ...options, target }),
        ].map((rule) => rule.id);
        const label = `${JSON.stringify(args.slice(3))}: ${result.stderr} ${rejected.join(',')}`;
        if (rejected.length === 0 && creates && target !== '' && result.status !== 0) {
          // An invalid new branch name is refused at runtime by checkedNewBranchName.
          expect(result.stderr, label).toMatch(/is not a valid branch name/);
          await expect(tg.checkout(repo, target, options as never), label).rejects.toBeInstanceOf(
            GitArgumentError,
          );
          continue;
        }
        if (rejected.length > 0) {
          expect(result.status, label).not.toBe(0);
          await expect(tg.checkout(repo, target, options as never), label).rejects.toBeInstanceOf(
            GitArgumentError,
          );
        } else {
          expect(result.status, label).toBe(0);
          expect(startsAt(target), label).toBe(startCommit);
          reset();
          await expect(tg.checkout(repo, target, options as never), label).resolves.toBeUndefined();
          dirty = true;
          expect(startsAt(target), label).toBe(startCommit);
        }
      }
    }
    reset();
    // Thousands of native runs: process creation is much slower on Windows runners.
  }, 300000);

  it('refuses a path checkout without paths, which Git would run as a branch switch', async () => {
    raw(['-C', repo.workdir, 'branch', 'side']);
    // Independent of WorktreeRepo.checkout: without paths Git switches branches, so it refuses
    // --ours and --no-overlay as branch-switch options and moves HEAD to a source.
    const ours = raw(['-C', repo.workdir, 'checkout', '--ours', '--']);
    expect(ours.status).not.toBe(0);
    expect(ours.stderr).toMatch(
      // Git 2.25 words the same refusal as "cannot be used with switching branches".
      /'--ours\/--theirs' (needs the paths to check out|cannot be used with switching branches)/,
    );
    expect(raw(['-C', repo.workdir, 'checkout', '--no-overlay', '--']).stderr).toMatch(
      /cannot be used with switching branches/,
    );
    expect(raw(['-C', repo.workdir, 'checkout', '-q', 'side', '--']).status).toBe(0);
    expect(raw(['-C', repo.workdir, 'symbolic-ref', '--short', 'HEAD']).stdout.trim()).toBe('side');
    expect(raw(['-C', repo.workdir, 'checkout', '-q', 'main']).status).toBe(0);
    for (const opts of [
      { ours: true },
      { overlay: false },
      { source: 'side' },
      { force: true },
      { source: 'side', pathspecFromFile: '' },
    ]) {
      await expect(
        tg.checkout(repo, [], opts as never),
        JSON.stringify(opts),
      ).rejects.toBeInstanceOf(GitArgumentError);
    }
    expect(raw(['-C', repo.workdir, 'symbolic-ref', '--short', 'HEAD']).stdout.trim()).toBe('main');
  });

  it('checks new switch branch names, including the --track derived name, against Git', async () => {
    raw(['-C', repo.workdir, 'config', 'remote.origin.url', repo.workdir]);
    raw([
      '-C',
      repo.workdir,
      'config',
      'remote.origin.fetch',
      '+refs/heads/*:refs/remotes/origin/*',
    ]);
    raw(['-C', repo.workdir, 'update-ref', 'refs/remotes/origin/feat', 'HEAD']);
    raw([
      '-C',
      repo.workdir,
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/feat',
    ]);
    const reset = () => {
      raw(['-C', repo.workdir, 'switch', '-qf', 'main']);
      raw(['-C', repo.workdir, 'branch', '-qD', 'ok/x', 'feat']);
    };
    raw(['-C', repo.workdir, 'branch', 'side']);
    const cases: [string, Record<string, unknown>, string[]][] = [];
    for (const name of ['ok/x', 'a..b', 'HEAD', 'a.lock', 'x~1']) {
      cases.push([name, { create: true }, ['-c', name]]);
      cases.push([name, { forceCreate: true }, ['-C', name]]);
      cases.push([name, { orphan: true }, ['--orphan', name]]);
    }
    for (const start of ['origin/HEAD', 'origin/feat']) {
      cases.push([start, { track: true }, ['--track', start]]);
    }
    for (const [target, options, argv] of cases) {
      reset();
      const result = raw(['-C', repo.workdir, 'switch', ...argv]);
      const label = `${JSON.stringify(argv)}: ${result.stderr}`;
      reset();
      if (result.status === 0) {
        await expect(tg.switch(repo, target, options as never), label).resolves.toBeUndefined();
      } else {
        expect(result.stderr, label).toMatch(/is not a valid branch name/);
        await expect(tg.switch(repo, target, options as never), label).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      }
    }
    reset();
    // An empty startPoint is emitted as an operand, which Git refuses with or without a creation
    // mode, so repo.switch refuses it before Git runs.
    for (const [target, options, argv] of [
      ['side', { startPoint: '' }, ['side', '']],
      ['ok/x', { create: true, startPoint: '' }, ['-c', 'ok/x', '']],
      ['ok/x', { orphan: true, startPoint: '' }, ['--orphan', 'ok/x', '']],
    ] as const) {
      reset();
      const result = raw(['-C', repo.workdir, 'switch', ...argv]);
      const label = `${JSON.stringify(argv)}: ${result.stderr}`;
      reset();
      expect(result.status, label).toBe(128);
      await expect(tg.switch(repo, target, options), label).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    reset();
  });

  it('checks restore stage, merge, unmerged, source and path requirements against Git', async () => {
    const pathsFile = join(root, 'restore-paths');
    await writeFile(pathsFile, 'file\n');
    // Older Git (for example 2.25) checks out --ours/--theirs/--merge/--conflict paths from a
    // --source tree without refusing; the model keeps the current refusal, so on such Git only the
    // source rules may reject what Git accepts.
    const sourceStageProbe = raw([
      '-C',
      repo.workdir,
      'restore',
      '--source=HEAD',
      '--ours',
      '--',
      'file',
    ]);
    const refusesSourceStage = sourceStageProbe.status === 128;
    const SOURCE_STAGE_RULES = new Set([
      'restore.source-ours',
      'restore.source-theirs',
      'restore.source-merge',
      'restore.source-conflict',
    ]);
    for (const options of assignments({
      staged: [undefined, true],
      source: [undefined, 'HEAD', ''],
      ours: [undefined, true],
      merge: [undefined, true],
      conflict: [undefined, 'merge'],
      ignoreUnmerged: [undefined, true],
      pathspecFromFile: [undefined, pathsFile],
    })) {
      for (const paths of options.pathspecFromFile ? [[]] : [[], ['file']]) {
        const args = ['-C', repo.workdir, 'restore'];
        if (options.staged) {
          args.push('--staged');
        }
        if (options.source !== undefined) {
          args.push(`--source=${options.source}`);
        }
        if (options.ours) {
          args.push('--ours');
        }
        if (options.ignoreUnmerged) {
          args.push('--ignore-unmerged');
        }
        if (options.merge) {
          args.push('--merge');
        }
        if (options.conflict) {
          args.push(`--conflict=${options.conflict}`);
        }
        if (options.pathspecFromFile) {
          args.push(`--pathspec-from-file=${options.pathspecFromFile}`);
        }
        args.push('--', ...paths);
        const result = raw(args);
        const rejected = [
          ...violations(COMMAND_CONSTRAINTS.restore, options),
          ...violations(INPUT_CONSTRAINTS.restorePaths, { ...options, paths }),
        ].map((rule) => rule.id);
        const label = `${JSON.stringify(args.slice(3))}: ${result.stderr} ${rejected.join(',')}`;
        // Argument refusals die (128); stage lookups on a clean index are per-path errors (1).
        const legacyAccepted =
          !refusesSourceStage &&
          rejected.length > 0 &&
          rejected.every((id) => SOURCE_STAGE_RULES.has(id));
        if (!legacyAccepted) {
          expect(result.status === 128, label).toBe(rejected.length > 0);
        }
        if (rejected.length === 0 && result.status !== 0) {
          // The only accepted failure: --ours or --merge finds no stage entry for the clean path.
          expect(result.status, label).toBe(1);
          expect(Boolean(options.ours || options.merge || options.conflict), label).toBe(true);
          expect(result.stderr, label).toMatch(
            /^error: path 'file' does not have (our version|all necessary versions)$/m,
          );
        }
        if (rejected.length > 0) {
          await expect(tg.restore(repo, paths, options as never), label).rejects.toBeInstanceOf(
            GitArgumentError,
          );
        }
      }
    }
  });

  it('forwards an empty pathspec file option and follows the executing Git', async () => {
    // Git 2.43 cannot open an empty pathspec file; newer Git ignores the empty value.
    for (const [command, call] of [
      ['restore', () => tg.restore(repo, ['file'], { pathspecFromFile: '' } as never)],
      ['add', () => tg.add(repo, ['file'], { pathspecFromFile: '' } as never)],
    ] as const) {
      const result = raw(['-C', repo.workdir, command, '--pathspec-from-file=', '--', 'file']);
      if (result.status === 0) {
        await expect(call(), command).resolves.toBeUndefined();
      } else {
        await expect(call(), `${command}: ${result.stderr}`).rejects.toThrow();
      }
    }
    // A non-empty pathspec file still replaces command-line paths.
    await expect(
      tg.restore(repo, ['file'], { pathspecFromFile: 'paths' } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('checks stash staged, untracked, all, file and explicit path combinations against Git', async () => {
    const file = join(root, 'paths');
    await writeFile(file, 'file\n');
    const help = raw(['-C', repo.workdir, 'stash', 'push', '-h']);
    const supportsStaged = (help.stdout + help.stderr).includes('--staged');
    for (const options of assignments({
      staged: supportsStaged ? [undefined, false, true] : [undefined, false],
      includeUntracked: [undefined, false, true],
      all: [undefined, false, true],
      pathspecFromFile: (help.stdout + help.stderr).includes('--pathspec-from-file')
        ? [undefined, file]
        : [undefined],
      paths: [undefined, [], ['file']],
    })) {
      const args = ['-C', repo.workdir, 'stash', 'push'];
      if (options.staged) {
        args.push('--staged');
      }
      if (options.includeUntracked) {
        args.push('--include-untracked');
      }
      if (options.all) {
        args.push('--all');
      }
      if (options.pathspecFromFile) {
        args.push(`--pathspec-from-file=${file}`);
      }
      if (Array.isArray(options.paths) && options.paths.length > 0) {
        args.push('--', ...options.paths);
      }
      const result = raw(args);
      expect(result.status === 0, `${JSON.stringify(options)}: ${result.stderr}`).toBe(
        violations(COMMAND_CONSTRAINTS.stashPush, options).length === 0,
      );
    }
    await expect(tg.stashPush(repo, { staged: true, all: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  }, 30000);

  it('checks remote mirror modes and branch tracking against Git', async () => {
    let index = 0;
    for (const options of assignments({
      mirror: [undefined, 'fetch', 'push'],
      track: [undefined, 'main'],
    })) {
      const args = ['-C', repo.workdir, 'remote', 'add'];
      if (options.mirror) {
        args.push(`--mirror=${options.mirror}`);
      }
      if (options.track) {
        args.push('-t', String(options.track));
      }
      args.push(`remote-${index++}`, repo.workdir);
      const result = raw(args);
      expect(result.status === 0, result.stderr).toBe(
        violations(COMMAND_CONSTRAINTS.remoteAdd, options).length === 0,
      );
    }
    await expect(
      tg.remoteAdd(repo, 'invalid', repo.workdir, { mirror: 'push', track: 'main' } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  // Each case builds and fetches two repositories; hosted Windows runners take 25-30 s for the
  // whole set and have exceeded 60 s when slow.
  it('checks remote names, renames and set-head refs against Git', async () => {
    const setup = (args: string[]) => {
      const result = raw(args);
      expect(result.status, `${args.join(' ')}: ${result.stderr}`).toBe(0);
    };
    const isolated = async (name: string) => {
      const workdir = join(root, `remote-${name}`);
      setup(['init', '-q', workdir]);
      setup(['-C', workdir, 'remote', 'add', 'o', repo.workdir]);
      // The fetch creates refs/remotes/o/main, so `set-head o main` can succeed.
      setup(['-C', workdir, 'fetch', '-q', 'o']);
      return { workdir, opened: await tg.openRepo(git, workdir) };
    };
    let index = 0;
    type Outcome = 'ok' | 'argument' | 'git';
    /** Each case states its class: an invalid name is 'argument', a state refusal 'git'. */
    const outcome = async (
      args: string[],
      call: (r: WorktreeRepo) => Promise<unknown>,
      expected: Outcome,
    ) => {
      const { workdir } = await isolated(String(index++));
      const { opened } = await isolated(String(index++));
      const result = raw(['-C', workdir, ...args]);
      const typed = await call(opened).then(
        () => 'ok',
        (error) => (error instanceof GitArgumentError ? 'argument' : 'git'),
      );
      expect(typed, `${args.join(' ')}: ${result.stderr}`).toBe(expected);
      // Git agrees: it succeeds exactly when the library does.
      expect(result.status === 0, `${args.join(' ')}: ${result.stderr}`).toBe(expected === 'ok');
    };
    for (const [name, expected] of [
      ['n', 'ok'],
      ['a.b', 'ok'],
      ['a/b', 'ok'],
      ['', 'argument'],
      ['a b', 'argument'],
      ['n/', 'argument'],
      ['.n', 'argument'],
      ['a..b', 'argument'],
      ['x.lock', 'argument'],
      ['a:b', 'argument'],
      ['*', 'argument'],
      // A configured remote is refused as existing before its name is checked.
      ['o', 'git'],
    ] as const) {
      await outcome(
        ['remote', 'add', name, repo.workdir],
        (r) => tg.remoteAdd(r, name, repo.workdir),
        expected,
      );
    }
    for (const [track, expected] of [
      ['main', 'ok'],
      ['*', 'ok'],
      ['', 'argument'],
      ['a:b', 'argument'],
    ] as const) {
      await outcome(
        ['remote', 'add', '-f', '-t', track, 'n', repo.workdir],
        (r) => tg.remoteAdd(r, 'n', repo.workdir, { track, fetch: true }),
        expected,
      );
    }
    for (const [oldName, newName, expected] of [
      ['o', 'n', 'ok'],
      ['o', '', 'argument'],
      ['o', 'a b', 'argument'],
      ['o', 'n/', 'argument'],
      // Git reports the missing remote first; the library refuses the new name before spawning.
      ['nope', 'a b', 'argument'],
      ['nope', 'n', 'git'],
    ] as const) {
      await outcome(
        ['remote', 'rename', oldName, newName],
        (r) => tg.remoteRename(r, oldName, newName),
        expected,
      );
    }
    for (const [branch, expected] of [
      ['main', 'ok'],
      ['nope', 'git'],
      ['', 'argument'],
      ['a b', 'argument'],
      ['a..b', 'argument'],
      ['x.lock', 'argument'],
    ] as const) {
      await outcome(
        ['remote', 'set-head', 'o', branch],
        (r) => tg.remoteSetHead(r, 'o', branch),
        expected,
      );
    }
    for (const [name, expected] of [
      ['o', 'ok'],
      ['nope', 'ok'],
      ['a b', 'ok'],
      ['', 'argument'],
      ['.', 'argument'],
      ['a/../b', 'argument'],
      ['a//b', 'argument'],
      ['n/', 'argument'],
      ['a/./b', 'argument'],
    ] as const) {
      await outcome(
        ['remote', 'set-head', '-d', name],
        (r) => tg.remoteSetHead(r, name, undefined, { delete: true }),
        expected,
      );
    }
  }, 180_000);

  it('checks worktree branch names, default branches, tracking and expiry dates against Git', async () => {
    let index = 0;
    const isolated = async () => {
      const workdir = join(root, `worktree-${index++}`);
      raw(['clone', '-q', repo.workdir, workdir]);
      return { workdir, opened: await tg.openRepo(git, workdir) };
    };
    const outcome = async (
      args: (place: string) => string[],
      call: (r: WorktreeRepo, place: string) => Promise<unknown>,
    ) => {
      const native = await isolated();
      const typed = await isolated();
      const result = raw(['-C', native.workdir, ...args(`${native.workdir}-trees`)]);
      const verdict = await call(typed.opened, `${typed.workdir}-trees`).then(
        () => 'ok',
        (error) => (error instanceof GitArgumentError ? 'argument' : 'git'),
      );
      const label = `${args('<place>').join(' ')}: ${result.stderr}`;
      expect(verdict, label).toBe(
        result.status === 0 ? 'ok' : verdict === 'argument' ? 'argument' : 'git',
      );
      if (verdict === 'argument') {
        expect(result.status, label).not.toBe(0);
      }
      return verdict;
    };
    // -b reaches a `git branch` child without `--`; '' was dropped before and is now refused.
    for (const [branch, expected] of [
      ['n', 'ok'],
      ['-D', 'argument'],
      ['--list', 'argument'],
      ['', 'argument'],
      ['a b', 'argument'],
      ['HEAD', 'argument'],
      ['x.lock', 'argument'],
      ['main', 'git'],
      ['@{-1}', 'git'],
    ] as const) {
      const at = `b-${index}`;
      expect(
        await outcome(
          (place) => ['worktree', 'add', '-b', branch, join(place, at)],
          (r, place) => tg.worktreeAdd(r, join(place, at), { branch }),
        ),
        branch,
      ).toBe(expected);
    }
    // --orphan -b names the orphan branch instead of dropping -b.
    const orphan = await isolated();
    if (supportsWorktreeOrphan) {
      await tg.worktreeAdd(orphan.opened, `${orphan.workdir}-trees/orphan`, {
        orphan: true,
        branch: 'named',
      });
      expect(raw(['-C', `${orphan.workdir}-trees/orphan`, 'symbolic-ref', 'HEAD']).stdout).toBe(
        'refs/heads/named\n',
      );
    }
    // Without -b, --detach or a commit-ish the branch is named after the path.
    for (const [name, expected] of [
      ['topic', 'ok'],
      ['-D', 'argument'],
      ['--list', 'argument'],
      ['HEAD', 'argument'],
      ['a b', 'argument'],
      ['x.', 'argument'],
    ] as const) {
      expect(
        await outcome(
          (place) => ['worktree', 'add', '--', join(place, name)],
          (r, place) => tg.worktreeAdd(r, join(place, name)),
        ),
        name,
      ).toBe(expected);
    }
    // Git 2.55 keeps the trailing separator in the derived name and refuses it; Git 2.56 drops it.
    expect(
      await outcome(
        (place) => ['worktree', 'add', `${join(place, 'slash')}/`],
        (r, place) => tg.worktreeAdd(r, `${join(place, 'slash')}/`),
      ),
    ).not.toBe('argument');
    expect(
      await outcome(
        (place) => ['worktree', 'add', `${join(place, 'HEAD')}/`],
        (r, place) => tg.worktreeAdd(r, `${join(place, 'HEAD')}/`),
      ),
    ).toBe('argument');
    for (const [name, opts] of [
      ['detached-D', { detach: true }],
      ['commit-D', { commitish: 'main', force: true }],
      ['branch-D', { branch: 'b' }],
    ] as const) {
      await expect(
        tg.worktreeAdd(orphan.opened, join(`${orphan.workdir}-trees`, name, '-D'), opts),
      ).resolves.toBeDefined();
    }
    expect(
      await outcome(
        (place) => ['worktree', 'add', '--detach', '--track', join(place, 'tracked')],
        (r, place) =>
          // @ts-expect-error -- the types refuse --track with --detach too
          tg.worktreeAdd(r, join(place, 'tracked'), { detach: true, track: true }),
      ),
    ).toBe('argument');
    expect(
      await outcome(
        (place) => ['worktree', 'add', '--detach', '--no-track', join(place, 'untracked')],
        (r, place) =>
          // @ts-expect-error -- the types refuse --no-track with --detach too
          tg.worktreeAdd(r, join(place, 'untracked'), { detach: true, track: 'no' }),
      ),
    ).toBe('argument');
    for (const [expire, expected] of [
      ['2.weeks.ago', 'ok'],
      ['never', 'ok'],
      ['jan', 'ok'],
      ['bogus', 'argument'],
      ['', 'argument'],
      ['ja', 'argument'],
    ] as const) {
      expect(
        await outcome(
          () => ['worktree', 'prune', '-n', `--expire=${expire}`],
          (r) => tg.worktreePrune(r, { dryRun: true, expire }),
        ),
        expire,
      ).toBe(expected);
    }
  }, 30000);

  it.runIf(supportsSubmoduleFilter)(
    'accepts successive submodule strategies and requires init for filtering',
    async () => {
      const result = raw([
        '-C',
        repo.workdir,
        'submodule',
        'update',
        '--checkout',
        '--merge',
        '--rebase',
      ]);
      expect(result.status, result.stderr).toBe(0);
      await tg.submoduleUpdate(repo, { checkout: true, merge: true, rebase: true });
      const bad = raw(['-C', repo.workdir, 'submodule', 'update', '--filter=blob:none']);
      expect(bad.status).not.toBe(0);
      await expect(
        tg.submoduleUpdate(repo, { filter: 'blob:none' } as never),
      ).rejects.toBeInstanceOf(GitArgumentError);
      await tg.submoduleUpdate(repo, { init: true, filter: 'blob:none' });
    },
  );

  it('checks config keys and new section names against Git before spawning', async () => {
    const keys: [string, boolean][] = [
      ['a.k', true],
      ['A.Sub Section.K-1', true],
      ['a', false],
      ['.k', false],
      ['a.', false],
      ['a.1k', false],
      ['a_b.k', false],
      ['a.k_1', false],
      ['', false],
    ];
    for (const [key, valid] of keys) {
      const native = raw(['-C', repo.workdir, 'config', '--', key, 'v']);
      expect(native.status === 0, `${key}: ${native.stderr}`).toBe(valid);
      raw(['-C', repo.workdir, 'config', '--unset', key]);
      if (valid) {
        await tg.configSetRaw(repo, key, 'v');
        expect(await tg.configGetRaw(repo, key)).toBe('v');
        await tg.configUnsetRaw(repo, key);
        expect(await tg.configGetRaw(repo, key)).toBeUndefined();
      } else {
        // Git exits 1 for an invalid key, the status of a missing key, so getRaw used to return
        // undefined; the key is now refused before Git runs.
        expect(raw(['-C', repo.workdir, 'config', '--get', key]).status).toBe(1);
        await expect(tg.configGetRaw(repo, key)).rejects.toBeInstanceOf(GitArgumentError);
        await expect(tg.configSetRaw(repo, key, 'v')).rejects.toBeInstanceOf(GitArgumentError);
        await expect(tg.configUnsetRaw(repo, key)).rejects.toBeInstanceOf(GitArgumentError);
      }
    }
    for (const [name, valid] of [
      ['t', true],
      ['t-1.Sub', true],
      ['t.a b', true],
      ['', false],
      ['t_x', false],
      ['t x', false],
    ] as const) {
      raw(['-C', repo.workdir, 'config', 's.k', 'x']);
      const native = raw(['-C', repo.workdir, 'config', '--rename-section', 's', name]);
      expect(native.status === 0, `${name}: ${native.stderr}`).toBe(valid);
      if (valid) {
        raw(['-C', repo.workdir, 'config', '--rename-section', name, 's']);
        await tg.configRenameSection(repo, 's', name);
        expect(await tg.configGetRaw(repo, `${name}.k`)).toBe('x');
        expect(await tg.configGetRaw(repo, 's.k')).toBeUndefined();
        await tg.configRenameSection(repo, name, 's');
        expect(await tg.configGetRaw(repo, 's.k')).toBe('x');
      } else {
        await expect(tg.configRenameSection(repo, 's', name)).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      }
    }
  }, 30000);

  it('checks tag message sources and forwards empty messages', async () => {
    const file = join(root, 'message');
    await writeFile(file, 'annotation');
    const bad = raw(['-C', repo.workdir, 'tag', '-m', '', '-F', file, 'invalid']);
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toMatch(/cannot be used together|only one -F or -m option/);
    await expect(
      tg.tagCreate(repo, 'invalid', { message: '', file } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await tg.tagCreate(repo, 'empty-message', { message: '' });
    expect((await tg.raw(repo, ['cat-file', '-t', 'empty-message'])).stdout.trim()).toBe('tag');
  });

  it('checks cherry-pick and revert commits and control options against Git', async () => {
    const head = () => raw(['-C', repo.workdir, 'rev-parse', 'HEAD']).stdout.trim();
    const before = head();
    for (const command of ['cherry-pick', 'revert'] as const) {
      const call =
        command === 'cherry-pick'
          ? (commits: string | string[], opts?: object) =>
              tg.cherryPick(repo, commits, opts as never)
          : (commits: string | string[], opts?: object) => tg.revert(repo, commits, opts as never);
      // Independent of WorktreeRepo: no commit prints usage, and an empty word is a bad revision.
      expect(raw(['-C', repo.workdir, command]).status).toBe(129);
      const empty = raw(['-C', repo.workdir, command, '']);
      expect(empty.status).not.toBe(0);
      expect(empty.stderr).toMatch(/bad revision ''/);
      await expect(call([]), command).rejects.toBeInstanceOf(GitArgumentError);
      await expect(call(''), command).rejects.toBeInstanceOf(GitArgumentError);
      await expect(call(['HEAD', '']), command).rejects.toBeInstanceOf(GitArgumentError);
      // Git 2.55.0 (and 2.48) applies --strategy after the control-option check, so it accepts
      // it with --quit, and --abort fails only because nothing is in progress. Older Git (such
      // as the legacy 2.25 job) still lists --strategy among the control-option conflicts, so
      // the installed Git is probed rather than its version compared.
      const quit = raw(['-C', repo.workdir, command, '--quit', '--strategy=ort']);
      const abort = raw(['-C', repo.workdir, command, '--abort', '--strategy=ort']);
      const legacy = quit.status !== 0;
      if (legacy) {
        expect(quit.stderr).toMatch(/cannot be used with/);
      } else {
        expect(quit.status).toBe(0);
        expect(abort.stderr).toMatch(/in progress/);
      }
      const refused = await call([], { abort: true, strategy: 'ort' }).catch((error) => error);
      // Git, not the argument checks, refuses it.
      expect(refused, command).toBeInstanceOf(Error);
      expect(refused, command).not.toBeInstanceOf(GitArgumentError);
      // --quit and --abort leave an empty --strategy unused.
      if (!legacy) {
        expect(raw(['-C', repo.workdir, command, '--quit', '--strategy', '']).status).toBe(0);
      }
      const emptyStrategy = await call([], { abort: true, strategy: '' }).catch((error) => error);
      expect(emptyStrategy, command).not.toBeInstanceOf(GitArgumentError);
      // --continue and --skip resume the remaining commits with the strategy, so an empty one
      // is refused before Git runs.
      for (const control of ['continue', 'skip']) {
        await expect(call([], { [control]: true, strategy: '' }), command).rejects.toThrow(
          GitArgumentError,
        );
      }
    }
    // A replay without a control option passes the checks and runs.
    await tg.revert(repo, 'HEAD', { noCommit: true });
    expect(raw(['-C', repo.workdir, 'diff', '--cached', '--quiet']).status).toBe(1);
    raw(['-C', repo.workdir, 'reset', '--hard', '-q']);
    // Undo HEAD with plain Git, then pick the original change back onto it.
    expect(raw(['-C', repo.workdir, 'revert', '--no-edit', 'HEAD']).status).toBe(0);
    await tg.cherryPick(repo, before, { noCommit: true });
    expect(raw(['-C', repo.workdir, 'diff', '--cached', '--quiet']).status).toBe(1);
    raw(['-C', repo.workdir, 'reset', '--hard', '-q', before]);
    expect(head()).toBe(before);
  });

  it('checks clean and rm pathspecs against Git', async () => {
    await writeFile(join(repo.workdir, 'untracked.txt'), 'u\n');
    // Independent of WorktreeRepo: an empty pathspec is refused, also after --.
    for (const args of [
      ['clean', '-n', '--', ''],
      ['rm', '-n', '--', ''],
    ]) {
      const result = raw(['-C', repo.workdir, ...args]);
      expect(result.status, args.join(' ')).toBe(128);
      expect(result.stderr, args.join(' ')).toMatch(/empty string is not a valid pathspec/);
    }
    // Without operands Git takes the current directory below the top level as the pathspec, so
    // only Git knows whether "No pathspec was given" applies; type-git leaves it to Git.
    await mkdir(join(repo.workdir, 'sub'));
    await writeFile(join(repo.workdir, 'sub', 'kept'), 'k\n');
    raw(['-C', repo.workdir, 'add', '--', 'sub/kept']);
    raw(['-C', repo.workdir, 'commit', '-qm', 'sub']);
    // Git 2.25 (the legacy job) prints the usage for rm without a pathspec in every directory
    // and has no --pathspec-from-file; the cwd-dependent checks below are for newer Git.
    const legacy = raw(['-C', repo.workdir, 'rm', '-n']).status === 129;
    for (const args of [
      ['rm', '-n'],
      ['rm', '-n', '--pathspec-from-file='],
    ]) {
      const result = raw(['-C', repo.workdir, ...args]);
      if (legacy) {
        expect(result.status, args.join(' ')).toBe(129);
        expect(result.stderr, args.join(' ')).toMatch(/usage: git rm|unknown option/);
        continue;
      }
      expect(result.status, args.join(' ')).toBe(128);
      // Git before 2.47 opens the empty --pathspec-from-file= name instead of reading no file.
      expect(result.stderr, args.join(' ')).toMatch(
        args.includes('--pathspec-from-file=') && !gitAtLeast(2, 47)
          ? /could not open '' for reading/
          : /No pathspec was given/,
      );
    }
    const below = raw(['-C', join(repo.workdir, 'sub'), 'rm', '-r', '-n']);
    const nested = await tg.openRepo(git, join(repo.workdir, 'sub'));
    if (legacy) {
      expect(below.status, below.stderr).toBe(129);
      await expect(tg.rm(nested, [], { recursive: true, dryRun: true })).rejects.toThrow(
        /usage: git rm/,
      );
    } else {
      expect(below.status, below.stderr).toBe(0);
      expect(below.stdout).toContain("rm 'sub/kept'");
      await expect(tg.rm(nested, [], { recursive: true, dryRun: true })).resolves.toBeUndefined();
    }
    const refused = tg.rm(repo, [], { dryRun: true });
    await expect(refused).rejects.toThrow(/No pathspec was given|usage: git rm/);
    await expect(refused).rejects.not.toBeInstanceOf(GitArgumentError);
    await expect(tg.clean(repo, { dryRun: true, paths: [''] })).rejects.toThrow(/empty-pathspec/);
    await expect(tg.clean(repo, { dryRun: true, paths: ['untracked.txt', ''] })).rejects.toThrow(
      /empty-pathspec/,
    );
    await expect(tg.rm(repo, '')).rejects.toThrow(/empty-pathspec/);
    // Accepted calls still reach Git.
    await expect(tg.clean(repo, { dryRun: true, paths: ['untracked.txt'] })).resolves.toEqual([
      'untracked.txt',
    ]);
    await expect(tg.clean(repo, { dryRun: true })).resolves.toEqual(['untracked.txt']);
    const tracked = raw(['-C', repo.workdir, 'ls-files']).stdout.split('\n')[0] ?? '';
    expect(tracked).not.toBe('');
    await expect(tg.rm(repo, tracked, { dryRun: true })).resolves.toBeUndefined();
    await rm(join(repo.workdir, 'untracked.txt'));
  });

  it('checks tag names, deleted names and cleanup modes against Git', async () => {
    const tags = () =>
      raw(['-C', repo.workdir, 'for-each-ref', '--format=%(refname:short)', 'refs/tags']).stdout;
    for (const name of ['ok/name', 'v1.0', '@', '', 'HEAD', '-x', 'a..b', 'a.lock', 'a b', '.a']) {
      // Independent of WorktreeRepo.tag: create the tag with plain Git, then delete it.
      const created = raw(['-C', repo.workdir, 'tag', '--', name]);
      const label = `${JSON.stringify(name)}: ${created.stderr}`;
      if (created.status === 0 && ['HEAD', '-x'].includes(name)) {
        // Older Git (the legacy 2.25 job) still creates these; the Git 2.55.0 baseline refuses
        // them in every repository, and so does type-git.
        raw(['-C', repo.workdir, 'tag', '-d', '--', name]);
        await expect(tg.tagCreate(repo, name), label).rejects.toBeInstanceOf(GitArgumentError);
      } else if (created.status === 0) {
        raw(['-C', repo.workdir, 'tag', '-d', '--', name]);
        await expect(tg.tagCreate(repo, name), label).resolves.toBeUndefined();
        await expect(tg.tagDelete(repo, name), label).resolves.toBeUndefined();
      } else {
        expect(created.stderr, label).toMatch(/is not a valid tag name/);
        await expect(tg.tagCreate(repo, name), label).rejects.toBeInstanceOf(GitArgumentError);
      }
    }
    // A tag named -x can still exist (fetched, or made by update-ref or an older Git), and
    // `git tag -d -- -x` deletes it.
    raw(['-C', repo.workdir, 'update-ref', 'refs/tags/-x', 'HEAD']);
    await expect(tg.tagDelete(repo, '-x')).resolves.toBeUndefined();
    expect(tags()).not.toMatch(/^-x$/m);
    // A name whose refs/tags/<name> is malformed can never exist: Git reports it as not found
    // and still deletes the other names.
    const heads = raw(['-C', repo.workdir, 'for-each-ref', 'refs/heads']).stdout;
    const head = raw(['-C', repo.workdir, 'symbolic-ref', '--short', 'HEAD']).stdout.trim();
    for (const name of ['', 'a..b', 'a.lock', 'a b', '.a', `../heads/${head}`]) {
      const deleted = raw(['-C', repo.workdir, 'tag', '-d', '--', name]);
      expect(deleted.stderr, name).toMatch(/not found/);
      raw(['-C', repo.workdir, 'tag', 'other']);
      const error = await tg.tagDelete(repo, [name, 'other']).catch((e: unknown) => e);
      expect(error, name).toBeInstanceOf(GitError);
      expect((error as GitError).message, name).toMatch(/not found/);
      expect(tags(), name).not.toMatch(/^other$/m);
    }
    expect(raw(['-C', repo.workdir, 'for-each-ref', 'refs/heads']).stdout).toBe(heads);
    for (const cleanup of ['strip', 'verbatim', 'whitespace', 'bogus', 'Strip', 'scissors']) {
      const result = raw(['-C', repo.workdir, 'tag', '-a', '-m', 'm', `--cleanup=${cleanup}`, 'c']);
      raw(['-C', repo.workdir, 'tag', '-d', 'c']);
      const options = { message: 'm', cleanup } as never;
      if (result.status === 0) {
        await expect(tg.tagCreate(repo, 'c', options), cleanup).resolves.toBeUndefined();
        raw(['-C', repo.workdir, 'tag', '-d', 'c']);
      } else {
        expect(result.stderr, cleanup).toMatch(/Invalid cleanup mode/);
        await expect(tg.tagCreate(repo, 'c', options), cleanup).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      }
    }
    // Git refuses an empty cleanup too, so it is refused rather than dropped.
    expect(raw(['-C', repo.workdir, 'tag', '-a', '-m', 'm', '--cleanup=', 'c']).stderr).toMatch(
      /Invalid cleanup mode/,
    );
    await expect(
      tg.tagCreate(repo, 'c', { message: 'm', cleanup: '' } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(raw(['-C', repo.workdir, 'tag', '-l', '--sort=bogus']).stderr).toMatch(
      /unknown field name: bogus/,
    );
    await expect(tg.tagList(repo, { sort: 'bogus' })).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tg.tagList(repo, { sort: '-version:refname' })).resolves.toEqual([]);
    expect(tags()).toBe('');
  });

  it('exhaustively checks clone layout combinations against Git, including successful cases', async () => {
    let index = 0;
    for (const o of assignments({
      bare: [undefined, false, true],
      mirror: [undefined, false, true],
      separateGitDir: [undefined, 'separate'],
    })) {
      const options: Assignment = {
        ...o,
        ...(o.separateGitDir ? { separateGitDir: join(root, `gitdir-${index}`) } : {}),
      };
      // Hand-written CLI oracle: does not use the library argument builder or rule predicates.
      const args = ['clone'];
      if (options.bare === true) {
        args.push('--bare');
      }
      if (options.mirror === true) {
        args.push('--mirror');
      }
      if (options.separateGitDir) {
        args.push('--separate-git-dir', String(options.separateGitDir));
      }
      args.push(repo.workdir, join(root, `raw-${index}`));
      const result = raw(args);
      const rejected = violations(COMMAND_CONSTRAINTS.clone, options).length > 0;
      expect(result.status === 0, `${JSON.stringify(o)}: ${result.stderr}`).toBe(!rejected);
      const typedOptions = {
        ...options,
        ...(o.separateGitDir ? { separateGitDir: join(root, `typed-gitdir-${index}`) } : {}),
      } as CloneOpts;
      const call = tg.clone(git, repo.workdir, join(root, `typed-${index++}`), typedOptions);
      if (rejected) {
        await expect(call).rejects.toBeInstanceOf(GitArgumentError);
      } else {
        expect((await call).kind).toBe(options.bare || options.mirror ? 'bare' : 'worktree');
      }
    }
  }, 30000);

  it.runIf(supportsSubmoduleFilter)(
    'exhaustively checks submodule filter prerequisites against Git',
    async () => {
      let index = 0;
      for (const options of assignments({
        alsoFilterSubmodules: [undefined, false, true],
        filter: [undefined, 'blob:none'],
        recurseSubmodules: [undefined, false, true],
      })) {
        const args = ['clone'];
        if (options.alsoFilterSubmodules === true) {
          args.push('--also-filter-submodules');
        }
        if (options.filter) {
          args.push('--filter', String(options.filter));
        }
        if (options.recurseSubmodules === true) {
          args.push('--recurse-submodules');
        }
        args.push(repo.workdir, join(root, `filter-raw-${index}`));
        const result = raw(args);
        const rejected = violations(COMMAND_CONSTRAINTS.clone, options).length > 0;
        expect(result.status === 0, `${JSON.stringify(options)}: ${result.stderr}`).toBe(!rejected);
        const call = tg.clone(
          git,
          repo.workdir,
          join(root, `filter-typed-${index++}`),
          options as CloneOpts,
        );
        if (rejected) {
          await expect(call).rejects.toBeInstanceOf(GitArgumentError);
        } else {
          await expect(call).resolves.toHaveProperty('kind', 'worktree');
        }
      }
    },
    30000,
  );

  it('accepts locally ignored shallow combinations, zero jobs, and both address-family flags', async () => {
    const options = {
      depth: 1,
      shallowSince: '2020-01-01',
      shallowExclude: 'main',
      jobs: 0,
      ipv4: true,
      ipv6: true,
    };
    const result = raw([
      'clone',
      '--depth=1',
      '--shallow-since=2020-01-01',
      '--shallow-exclude=main',
      '--jobs=0',
      '--ipv4',
      '--ipv6',
      repo.workdir,
      join(root, 'raw-shallow'),
    ]);
    expect(result.status, result.stderr).toBe(0);
    await expect(
      tg.clone(git, repo.workdir, join(root, 'typed-shallow'), options),
    ).resolves.toHaveProperty('kind', 'worktree');
  });

  it('passes noTags with mirror, whose refspec copies the tags anyway', async () => {
    await tg.tagCreate(repo, 'v1');
    const url = pathToFileURL(repo.workdir).href;
    const mirror = join(root, 'raw-mirror');
    expect(raw(['clone', '--mirror', '--no-tags', url, mirror]).status).toBe(0);
    expect(raw(['-C', mirror, 'tag']).stdout.trim()).toBe('v1');
    const typed = join(root, 'typed-mirror');
    await expect(tg.clone(git, url, typed, { mirror: true, noTags: true })).resolves.toHaveProperty(
      'kind',
      'bare',
    );
    expect(raw(['-C', typed, 'tag']).stdout.trim()).toBe('v1');
  });

  it('refuses a fetch or pull depth with shallowSince or shallowExclude, which upload-pack refuses', async () => {
    const url = pathToFileURL(repo.workdir).href;
    const shallow = (await tg.clone(git, url, join(root, 'shallow'), { depth: 1 })) as WorktreeRepo;
    for (const [flags, options] of [
      [['--depth=1', '--shallow-since=2000-01-01'], { depth: 1, shallowSince: '2000-01-01' }],
      [
        ['--depth=1', '--shallow-since=2000-01-01T00:00:00.000Z'],
        { depth: 1, shallowSince: new Date('2000-01-01T00:00:00Z') },
      ],
      [['--deepen=1', '--shallow-exclude=main'], { deepen: 1, shallowExclude: 'main' }],
      [['--unshallow', '--shallow-exclude=main'], { unshallow: true, shallowExclude: ['main'] }],
    ] as const) {
      const result = raw(['-C', shallow.workdir, 'fetch', ...flags, 'origin']);
      expect(result.status, result.stderr).not.toBe(0);
      expect(result.stderr).toContain('cannot be used together');
      await expect(tg.fetch(shallow, options as never)).rejects.toThrow(
        /fetch\.depth-shallow-since-exclude/,
      );
      await expect(tg.pull(shallow, options as never)).rejects.toThrow(
        /pull\.depth-shallow-since-exclude/,
      );
    }
    // deepen: 0 sends no depth, so Git accepts it next to shallowSince.
    expect(
      raw(['-C', shallow.workdir, 'fetch', '--deepen=0', '--shallow-since=2000-01-01', 'origin'])
        .status,
    ).toBe(0);
    await expect(
      tg.fetch(shallow, { deepen: 0, shallowSince: '2000-01-01' }),
    ).resolves.toBeUndefined();
    // An empty shallowSince is sent like any other, so it cannot go with a depth either.
    // @ts-expect-error -- an empty shallowSince is sent, so it conflicts with depth.
    await expect(tg.fetch(shallow, { depth: 1, shallowSince: '' })).rejects.toThrow(
      /fetch\.depth-shallow-since-exclude/,
    );
    // @ts-expect-error -- an empty shallowSince is sent, so it conflicts with depth.
    await expect(tg.pull(shallow, { depth: 1, shallowSince: '' })).rejects.toThrow(
      /pull\.depth-shallow-since-exclude/,
    );
  });

  it('preserves Git precedence for diff output, status rename controls, date aliases, and signing', async () => {
    await writeFile(join(repo.workdir, 'file'), 'changed\n');
    expect(
      await tg.diff(repo, undefined, { nameOnly: true, patch: true, stat: true, context: 1 }),
    ).toEqual(['file']);
    expect(
      (await tg.diff(repo, undefined, { nameStatus: true, numstat: true, patchWithStat: true }))
        .files,
    ).toEqual([{ path: 'file', status: 'M' }]);
    expect(
      (await tg.diff(repo, undefined, { stat: true, numstat: true, patch: true })).raw,
    ).toContain('diff --git');
    const result = raw([
      '-C',
      repo.workdir,
      'log',
      '--since=2100-01-01',
      '--after=2000-01-01',
      '--format=%H',
    ]);
    expect(result.status, result.stderr).toBe(0);
    expect(
      (await tg.log(repo, { since: '2100-01-01', after: '2000-01-01' })).map((c) => c.hash),
    ).toEqual(result.stdout.trim().split('\n'));
    expect(await tg.log(repo, { merges: true, noMerges: true })).toEqual([]);
    await expect(tg.status(repo, { noRenames: true, findRenames: true })).resolves.toHaveProperty(
      'entries',
    );
    expect((await tg.log(repo, { maxCount: -1, skip: -1 })).length).toBeGreaterThan(0);
    await expect(tg.diff(repo, undefined, { abbrev: -1, renameLimit: -1 })).resolves.toHaveProperty(
      'raw',
    );
    await expect(tg.lsTree(repo, 'HEAD', { abbrev: -1 })).resolves.toHaveLength(1);
    await tg.add(repo, 'file');
    await expect(
      tg.commitEx(repo, { message: 'unsigned', gpgSign: true, noGpgSign: true }),
    ).resolves.toHaveProperty('hash');
    await tg.raw(repo, ['mv', 'file', 'renamed']);
    expect((await tg.status(repo, { noRenames: true, findRenames: true })).entries).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'renamed', index: 'R' })]),
    );
  });

  it('refuses status ignored/untracked combinations exactly when Git does', async () => {
    const untracked = [undefined, 'no', 'normal', 'all'] as const;
    const ignored = [undefined, 'traditional', 'no', 'matching'] as const;
    for (const u of untracked) {
      for (const i of ignored) {
        const args = ['-C', repo.workdir, 'status', '--porcelain=v2', '-z'];
        if (u) {
          args.push(`--untracked-files=${u}`);
        }
        if (i) {
          args.push(`--ignored=${i}`);
        }
        const result = raw(args);
        const outcome = await tg.status(repo, { untracked: u, ignored: i } as never).then(
          () => 'accepted',
          (error: unknown) => (error instanceof GitArgumentError ? 'refused' : 'failed'),
        );
        expect(outcome, `${u}/${i}: ${result.stderr}`).toBe(
          result.status === 0 ? 'accepted' : 'refused',
        );
      }
    }
  });

  it('reads a numeric status rename threshold as a percentage', async () => {
    // 3 of 10 lines survive the move, so the pair is a rename at 5% or 20% but not at 50%.
    // Git reads a bare 5 as 0.5 (50%), so only the percentage spelling separates these.
    const lines = Array.from({ length: 10 }, (_, n) => `line ${n}\n`);
    await writeFile(join(repo.workdir, 'moved'), lines.join(''));
    await tg.add(repo, 'moved');
    await tg.commit(repo, { message: 'moved' });
    await tg.raw(repo, ['mv', 'moved', 'target']);
    const replaced = Array.from({ length: 7 }, (_, n) => `other ${n}\n`);
    await writeFile(join(repo.workdir, 'target'), [...lines.slice(0, 3), ...replaced].join(''));
    await tg.add(repo, 'target');
    const renamed = async (findRenames: number) =>
      (await tg.status(repo, { findRenames })).entries.some(
        (e) => e.path === 'target' && e.index === 'R',
      );
    expect(await renamed(5)).toBe(true);
    expect(await renamed(20)).toBe(true);
    expect(await renamed(50)).toBe(false);
    expect(await renamed(100)).toBe(false);
    // Git turns a zero score into its 50% default, so 0 is refused rather than misread.
    for (const bad of [0, -1, 101, 50.5, Number.NaN]) {
      await expect(tg.status(repo, { findRenames: bad })).rejects.toBeInstanceOf(GitArgumentError);
    }
  });

  it('passes accepted force/lease and tag combinations through to Git', async () => {
    const remote = await initRepo(git, join(root, 'remote'), { bare: true });
    await tg.remoteAdd(repo, 'origin', remote.gitDir);
    await tg.push(repo, {
      remote: 'origin',
      repo: remote.gitDir,
      refspec: 'main',
      force: true,
      forceWithLease: { refname: 'refs/heads/main', expect: '' },
    });
    // Git 2.39 hits BUG() for `fetch --jobs=0` (observed; fixed in 2.40, RelNotes 2.40.0).
    const jobs = gitAtLeast(2, 39) && !gitAtLeast(2, 40) ? 1 : 0;
    await tg.fetch(repo, { remote: 'origin', tags: true, noTags: true, jobs, deepen: 0 });
    expect((await tg.raw(remote, ['rev-parse', 'main'])).stdout.trim()).toBe(
      (await tg.raw(repo, ['rev-parse', 'HEAD'])).stdout.trim(),
    );
  });

  it('refuses a lease on an invalid ref name before any spawn', async () => {
    const adapters = createNodeAdapters();
    const spy = vi.spyOn(adapters.exec, 'spawn');
    const checked = await tg.openRepo(
      { runtime: adapters, home: root, env: environment },
      repo.workdir,
    );
    spy.mockClear();
    // Git 2.98 refuses these; earlier releases silently ignore the lease and do not force.
    for (const refname of ['', 'a..b', 'refs/heads/x.lock', 'main~1', '@']) {
      await expect(
        tg.push(checked, { remote: 'origin', forceWithLease: { refname } }),
      ).rejects.toBeInstanceOf(GitArgumentError);
      await expect(
        tg.push(checked, { remote: 'origin', forceWithLease: { refname, expect: '' } }),
      ).rejects.toBeInstanceOf(GitArgumentError);
    }
    await expect(
      // @ts-expect-error -- a JavaScript caller can pass a non-string ref name.
      tg.push(checked, { remote: 'origin', forceWithLease: { refname: undefined } }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await expect(
      // @ts-expect-error -- a value that JSON.stringify cannot serialize.
      tg.push(checked, { remote: 'origin', forceWithLease: { refname: 1n } }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(spy).not.toHaveBeenCalled();
    // A one-level name such as `main` is a valid lease ref.
    await expect(
      tg.push(checked, { remote: 'missing', forceWithLease: { refname: 'main' } }),
    ).rejects.not.toBeInstanceOf(GitArgumentError);
  });

  it('rejects missing clone dependencies before any spawn and preserves sequencer options', async () => {
    const adapters = createNodeAdapters();
    const spy = vi.spyOn(adapters.exec, 'spawn');
    const client = { runtime: adapters, home: root, env: environment };
    await expect(
      tg.clone(client, repo.workdir, join(root, 'bad'), { alsoFilterSubmodules: true } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(spy).not.toHaveBeenCalled();
    const checked = await tg.openRepo(client, repo.workdir);
    // A rebase action must be the only argument: Git prints usage whatever the state.
    // @ts-expect-error -- the types refuse options next to a rebase action too
    await expect(tg.rebase(checked, { abort: true, quiet: true })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    // No operation is in progress: the error must come from Git, after serialization.
    await expect(
      tg.cherryPick(checked, [], { continue: true, cleanup: 'strip' }),
    ).rejects.not.toBeInstanceOf(GitArgumentError);
    await expect(
      tg.push(checked, { remote: 'missing', force: true, forceWithLease: true }),
    ).rejects.not.toBeInstanceOf(GitArgumentError);
    expect(
      spy.mock.calls.some(
        ([{ argv }]) => argv.includes('--force') && argv.includes('--force-with-lease'),
      ),
    ).toBe(true);
    expect(
      spy.mock.calls.some(([{ argv }]) => argv.includes('rebase') && argv.includes('--abort')),
    ).toBe(false);
    expect(
      spy.mock.calls.some(
        ([{ argv }]) => argv.includes('--continue') && argv.includes('--cleanup'),
      ),
    ).toBe(true);
  });
});
