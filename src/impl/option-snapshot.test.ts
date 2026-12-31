/**
 * Functions that await between validating their options and building the command read one
 * snapshot of the options, so a caller changing the object meanwhile cannot slip an unchecked
 * value into the arguments.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { UNTRUSTED_REPO_MIN_GIT_VERSION } from '../core/untrusted-repo.js';
import { branchCreate } from '../functions/branch.js';
import { cherryPick } from '../functions/cherry-pick.js';
import { openUntrustedRepo } from '../functions/extended/open.js';
import { fetch } from '../functions/fetch.js';
import { clone } from '../functions/git/clone.js';
import { openRepo } from '../functions/git/open.js';
import { raw } from '../functions/repository.js';
import { revert } from '../functions/revert.js';
import { compareVersions } from '../internal/version.js';

const GIT_VERSION = (/(\d+\.\d+\.\d+)/.exec(
  execFileSync('git', ['--version'], { encoding: 'utf8' }),
) ?? ['', '0.0.0'])[1] as string;

describe('options are read once', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  /** Runs a fixture command and fails loudly, so a broken fixture is not read as a result. */
  async function run(repo: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  function path(name: string): string {
    counter += 1;
    return join(tempDir, `${name}-${counter}`);
  }

  /** A repository on `main` whose tip merges a side branch. */
  async function withMerge(): Promise<WorktreeRepo> {
    const repo = (await initRepo(git, path('repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    await run(repo, ['add', 'a.txt']);
    await run(repo, ['commit', '-m', 'root']);
    await run(repo, ['checkout', '-q', '-b', 'side']);
    await writeFile(join(repo.workdir, 'b.txt'), 'b\n');
    await run(repo, ['add', 'b.txt']);
    await run(repo, ['commit', '-m', 'side']);
    await run(repo, ['checkout', '-q', 'main']);
    await writeFile(join(repo.workdir, 'c.txt'), 'c\n');
    await run(repo, ['add', 'c.txt']);
    await run(repo, ['commit', '-m', 'main']);
    await run(repo, ['merge', '-q', '--no-ff', '-m', 'merge side', 'side']);
    return repo;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-option-snapshot-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('cherryPick uses the mainline it validated', async () => {
    const repo = await withMerge();
    const merge = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['checkout', '-q', '-b', 'target', 'main~1']);
    const opts: { mainline?: number } = { mainline: 1 };
    const pending = cherryPick(repo, merge, opts);
    opts.mainline = 0;
    await pending;
    expect(await run(repo, ['log', '-1', '--format=%s'])).toBe('merge side');
  });

  it('revert uses the mainline it validated', async () => {
    const repo = await withMerge();
    const opts: { mainline?: number } = { mainline: 1 };
    const pending = revert(repo, 'HEAD', opts);
    opts.mainline = 0;
    await pending;
    expect(await run(repo, ['log', '-1', '--format=%s'])).toMatch(/^Revert "merge side"/);
  });

  it('clone keeps the kind of repository it was asked for', async () => {
    const source = await withMerge();
    const opts: { bare?: boolean } = {};
    const pending = clone(git, source.workdir, path('clone'), opts);
    opts.bare = true;
    const cloned = await pending;
    expect(cloned.kind).toBe('worktree');
  });

  it('fetch uses the depth it validated', async () => {
    const source = await withMerge();
    const repo = (await clone(git, `file://${source.workdir}`, path('clone'), {
      depth: 1,
    })) as WorktreeRepo;
    const opts: { remote: string; depth?: number } = { remote: 'origin', depth: 2 };
    const pending = fetch(repo, opts);
    opts.depth = -1;
    await pending;
    expect(Number(await run(repo, ['rev-list', '--count', 'HEAD']))).toBeGreaterThan(1);
  });

  it('branchCreate uses the start point it validated, not one added after the call', async () => {
    const repo = await withMerge();
    const opts: { startPoint?: string } = {};
    const pending = branchCreate(repo, 'topic', opts);
    opts.startPoint = 'HEAD~1';
    await pending;
    const topic = await raw(repo, ['rev-parse', 'topic']);
    const head = await raw(repo, ['rev-parse', 'HEAD']);
    expect(topic.stdout).toBe(head.stdout);
  });

  it('fetch uses the server options it validated, even if the caller changes the array', async () => {
    const source = await withMerge();
    const repo = (await clone(git, `file://${source.workdir}`, path('clone'))) as WorktreeRepo;
    // Server options need protocol version 2, which Git before 2.26 does not use by default.
    execFileSync('git', ['-C', repo.workdir, 'config', 'protocol.version', '2']);
    const trace = join(tempDir, `trace-${counter}.log`);
    const traced: GitContext = { ...git, env: { ...git.env, GIT_TRACE: trace } };
    const tracedRepo = await openRepo(traced, repo.workdir);
    const serverOption = ['checked'];
    const pending = fetch(tracedRepo as WorktreeRepo, { remote: 'origin', serverOption });
    serverOption[0] = 'changed\nline';
    await pending;
    const log = await readFile(trace, 'utf8');
    expect(log).toContain('--server-option=checked');
    expect(log).not.toContain('changed');
  });

  it('init keeps the kind of repository it was asked for', async () => {
    const opts: { bare?: boolean } = {};
    const pending = initRepo(git, path('init'), opts);
    opts.bare = true;
    expect((await pending).kind).toBe('worktree');
  });

  it.runIf(compareVersions(GIT_VERSION, UNTRUSTED_REPO_MIN_GIT_VERSION) >= 0)(
    'openUntrustedRepo keeps its checks when the options change after the call',
    async () => {
      const repo = await withMerge();
      await run(repo, ['config', 'core.fsmonitor', 'false']);
      const opts: { env?: Record<string, string> } = {};
      const pending = openUntrustedRepo(git, repo.workdir, opts);
      opts.env = { GIT_CONFIG_PARAMETERS: "'core.fsmonitor'=''" };
      await expect(pending).rejects.toThrow(/core\.fsmonitor/);
    },
  );

  it('keeps options inherited from a prototype, such as getters of a class instance', async () => {
    class InitOptions {
      get bare(): boolean {
        return true;
      }
    }
    expect((await initRepo(git, path('init'), new InitOptions())).kind).toBe('bare');
  });
});
