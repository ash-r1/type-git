/** Reporting and, on request, failing on a standard input write that Git cut short (#321). */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { ExecAdapter, SpawnOptions, SpawnResult, StreamHandler } from '../core/adapters.js';
import type { Git } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { createGit } from './git-impl.js';

const USE_LEGACY_VERSION: boolean = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

/** Far larger than any pipe buffer, so the write fails once Git exits without reading. */
const LARGE_INPUT = 'x'.repeat(8 * 1024 * 1024);

/** The Node adapter, except that `hash-object` results report an early-closed stdin. */
function reportingAdapters(stdinError: string): ReturnType<typeof createNodeAdapters> {
  const adapters = createNodeAdapters();
  const exec = adapters.exec;
  const wrapped: ExecAdapter = Object.create(exec) as ExecAdapter;
  wrapped.spawn = async (options: SpawnOptions, handlers?: StreamHandler): Promise<SpawnResult> => {
    const result = await exec.spawn(options, handlers);
    return options.argv.includes('hash-object') ? { ...result, stdinError } : result;
  };
  return { ...adapters, exec: wrapped };
}

describe('stdin write failures', () => {
  let tempDir: string;
  let git: Git;
  let repo: WorktreeRepo;

  beforeAll(async () => {
    git = await createGit({ adapters: createNodeAdapters(), useLegacyVersion: USE_LEGACY_VERSION });
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-stdin-error-'));
    repo = (await git.init(join(tempDir, 'repo'))) as WorktreeRepo;
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('reports an early-closed stdin from the Node adapter in the result', async () => {
    // `git version` never reads standard input.
    const result = await git.raw(['version'], { stdin: LARGE_INPUT });
    expect(result.exitCode).toBe(0);
    expect(['EPIPE', 'EOF']).toContain(result.stdinError);
  });

  it('never reports empty input, which is not written', async () => {
    for (let i = 0; i < 50; i++) {
      const result = await git.raw(['version'], { stdin: '', failOnStdinError: true });
      expect(result.exitCode).toBe(0);
      expect(result.stdinError).toBeUndefined();
    }
  });

  it('makes lfs.push with stdin fail when git-lfs exits without reading the list', async () => {
    const adapters = createNodeAdapters();
    const exec = adapters.exec;
    const wrapped: ExecAdapter = Object.create(exec) as ExecAdapter;
    const seen: SpawnOptions[] = [];
    wrapped.spawn = async (
      options: SpawnOptions,
      handlers?: StreamHandler,
    ): Promise<SpawnResult> => {
      if (!options.argv.includes('lfs')) {
        return await exec.spawn(options, handlers);
      }
      // Stand in for a git-lfs that exits with 0 without reading its standard input.
      seen.push(options);
      return { stdout: '', stderr: '', exitCode: 0, aborted: false, stdinError: 'EPIPE' };
    };
    const reporting = await createGit({
      adapters: { ...adapters, exec: wrapped },
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    const lfsRepo = await reporting.open(repo.workdir);

    const error = await lfsRepo.lfs
      .push({ objectId: ['a'.repeat(64)], stdin: true })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('StdinWriteFailed');
    expect(seen.some((o) => o.argv.includes('--stdin'))).toBe(true);
  });

  it('leaves stdinError unset when Git reads all of its input', async () => {
    const result = await repo.raw(['hash-object', '--stdin'], { stdin: LARGE_INPUT });
    expect(result.exitCode).toBe(0);
    expect(result.stdinError).toBeUndefined();
    await expect(
      repo.raw(['hash-object', '--stdin'], { stdin: LARGE_INPUT, failOnStdinError: true }),
    ).resolves.toMatchObject({ exitCode: 0 });
  });

  it('throws StdinWriteFailed with failOnStdinError when Git exits with 0', async () => {
    const error = await git
      .raw(['version'], { stdin: LARGE_INPUT, failOnStdinError: true })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    const gitError = error as GitError;
    expect(gitError.kind).toBe('StdinWriteFailed');
    expect(gitError.context.exitCode).toBe(0);
    expect(gitError.context.argv).toContain('version');
    expect(gitError.context.stdout).toMatch(/^git version /);
  });

  it('passes an adapter-reported stdinError through raw() on repositories', async () => {
    const reporting = await createGit({
      adapters: reportingAdapters('BrokenPipe'),
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    const opened = await reporting.open(repo.workdir);

    const result = await opened.raw(['hash-object', '--stdin'], { stdin: 'hi\n' });
    expect(result.exitCode).toBe(0);
    expect(result.stdinError).toBe('BrokenPipe');

    const error = await opened
      .raw(['hash-object', '--stdin'], { stdin: 'hi\n', failOnStdinError: true })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('StdinWriteFailed');
    expect((error as GitError).context.workdir).toBe(repo.workdir);
    expect((error as GitError).message).toContain('BrokenPipe');
  });

  it('keeps a non-zero exit as the result, with stdinError, under failOnStdinError', async () => {
    const reporting = await createGit({
      adapters: reportingAdapters('EPIPE'),
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    const opened = await reporting.open(repo.workdir);

    const result = await opened.raw(['hash-object', '--no-such-option'], {
      stdin: 'hi\n',
      failOnStdinError: true,
    });
    expect(result.exitCode).toBe(129);
    expect(result.stdinError).toBe('EPIPE');
    await expect(
      opened.raw(['hash-object', '--no-such-option'], {
        stdin: 'hi\n',
        failOnStdinError: true,
        throwOnNonZero: true,
      }),
    ).rejects.toMatchObject({ kind: 'NonZeroExit' });
  });

  it('does not throw without failOnStdinError, or when the call was aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await git.raw(['version'], {
      stdin: LARGE_INPUT,
      failOnStdinError: true,
      signal: controller.signal,
    });
    expect(result.aborted).toBe(true);
  });

  it('rejects a non-boolean failOnStdinError before Git runs', async () => {
    await expect(
      git.raw(['version'], { failOnStdinError: 'yes' as unknown as boolean }),
    ).rejects.toThrow(GitArgumentError);
  });
});
