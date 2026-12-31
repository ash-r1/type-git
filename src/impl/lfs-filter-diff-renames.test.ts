/**
 * Values that Git or Git LFS would read differently from what the caller wrote:
 *
 * - A blank Git LFS `--include` / `--exclude` filter means "no filter" (and, for pull and fetch,
 *   overrides `lfs.fetchinclude` / `lfs.fetchexclude`), Git LFS splits a value at commas and trims
 *   each pattern. An empty list therefore selected every object instead of none.
 * - An empty `detectRenames` / `detectCopies` / `detectRewrites` string sent a bare `-M` / `-C` /
 *   `-B`; `detectRenames: 'no'` sends `--no-renames`.
 * - The LFS functions refuse such values with Git LFS disabled too, before they return without
 *   running Git.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, type LfsMode } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

function recording(calls: string[][]): RuntimeAdapters {
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      spawn: async (options) => {
        calls.push([...options.argv]);
        return { stdout: '', stderr: '', exitCode: 0, aborted: false };
      },
    },
    fs: {
      createTempFile: async () => '/tmp/type-git-lfs-filter/temp',
      tail: async () => undefined,
      deleteFile: async () => undefined,
      deleteDirectory: async () => undefined,
      exists: async () => true,
      writeFile: async () => undefined,
    },
  } as RuntimeAdapters;
}

/** The argv of each Git run, or the GitArgumentError that refused the call. */
async function argvOf(
  call: (repo: WorktreeRepo) => Promise<unknown>,
  lfs: LfsMode = 'enabled',
): Promise<string[][]> {
  const calls: string[][] = [];
  const repo = createWorktreeRepo(new CliRunner(recording(calls)), '/repo', lfs);
  await call(repo).catch((error: unknown) => {
    if (error instanceof GitArgumentError || error instanceof RangeError) {
      // A refusal must come before Git runs.
      expect(calls).toEqual([]);
    }
    // The recorded runs succeed with empty output, which every call here accepts, so any
    // other error is a failure.
    throw error;
  });
  return calls;
}

type Call = (repo: WorktreeRepo) => Promise<unknown>;

/** One call per LFS function and filter key, with the filter value given. */
function filterCalls(value: string | string[]): [string, Call][] {
  const list = typeof value === 'string' ? [value] : value;
  return [
    ['lfsPull include', (r) => tg.lfsPull(r, { include: list })],
    ['lfsPull exclude', (r) => tg.lfsPull(r, { exclude: list })],
    ['lfsFetch include', (r) => tg.lfsFetch(r, { include: value })],
    ['lfsFetch exclude', (r) => tg.lfsFetch(r, { exclude: value })],
    ['lfsLsFiles include', (r) => tg.lfsLsFiles(r, { include: value })],
    ['lfsLsFiles exclude', (r) => tg.lfsLsFiles(r, { exclude: value })],
    ['lfsMigrateInfo include', (r) => tg.lfsMigrateInfo(r, { include: value })],
    ['lfsMigrateImport include', (r) => tg.lfsMigrateImport(r, { include: value })],
    [
      'lfsMigrateExport exclude',
      (r) => tg.lfsMigrateExport(r, { include: '*.bin', exclude: value }),
    ],
  ];
}

describe('Git LFS include and exclude filters', () => {
  const refused: [string, string | string[], RegExp][] = [
    ['an empty list', [], /must name at least one pattern; .*Leave it out instead\./],
    ['an empty string', '', /must not be empty; .*Leave it out instead\./],
    ['a blank string', '  ', /must not be empty; .*Leave it out instead\./],
    ['an empty pattern', ['*.bin', ''], /pattern must name a path; this one is empty/],
    ['a blank pattern', ['*.bin', ' '], /pattern must name a path; this one is empty/],
    ['a pattern with a comma', ['a,b.bin'], /must not contain a comma, .* \(got "a,b\.bin"\)/],
    ['a pattern with outer whitespace', [' a.bin'], /must not start or end with whitespace/],
    [
      'a string with an empty pattern',
      '*.bin,',
      /must name a path in each comma-separated pattern; a pattern is empty/,
    ],
    [
      'a string of commas',
      ',',
      /must name a path in each comma-separated pattern; a pattern is empty/,
    ],
    [
      'a pattern of a separator alone',
      ['*.bin', '/'],
      /this one is made only of "\/" and "\\", .* \(got "\/"\)/,
    ],
    ['a backslash pattern alone', ['\\'], /this one is made only of/],
    [
      'a string with a separator pattern',
      '*.bin, /',
      /a pattern is made only of "\/" and "\\", which Git LFS 3/,
    ],
    // Go's strings.TrimSpace, which Git LFS uses, trims U+0085; JavaScript's trim() does not.
    ['a string of U+0085 alone', '\u0085', /must not be empty; .*Leave it out instead\./],
    ['a pattern of U+0085 alone', ['*.bin', '\u0085'], /this one is empty/],
    ['a pattern ending in U+0085', ['a.bin\u0085'], /must not start or end with whitespace/],
  ];
  for (const [what, value, message] of refused) {
    // An empty or blank string is only refused for the string-typed options; lfsPull takes a list.
    const calls = filterCalls(value).filter(
      ([name]) => !(typeof value === 'string' && name.startsWith('lfsPull')),
    );
    for (const [name, call] of calls) {
      for (const lfs of ['enabled', 'disabled'] as const) {
        it(`${name} refuses ${what} before running Git (LFS ${lfs})`, async () => {
          const error = await argvOf(call, lfs).then(
            () => undefined,
            (e: unknown) => e,
          );
          expect(error).toBeInstanceOf(GitArgumentError);
          expect((error as Error).message).toMatch(message);
        });
      }
    }
  }

  it('passes a pattern that starts with U+FEFF, which Git LFS keeps', async () => {
    const [pull] = await argvOf((r) => tg.lfsPull(r, { include: ['\uFEFFa.bin'] }));
    expect(pull?.slice(-3)).toEqual(['pull', '--include', '\uFEFFa.bin']);
    const [fetch] = await argvOf((r) => tg.lfsFetch(r, { include: '\uFEFFa.bin' }));
    expect(fetch?.slice(-3)).toEqual(['fetch', '--include', '\uFEFFa.bin']);
  });

  it('passes the patterns of a list joined with commas, and a string as written', async () => {
    const [pull] = await argvOf((r) => tg.lfsPull(r, { include: ['*.bin', 'a/*'] }));
    expect(pull?.slice(-3)).toEqual(['pull', '--include', '*.bin,a/*']);
    const [fetch] = await argvOf((r) => tg.lfsFetch(r, { exclude: '*.bin,a/*' }));
    expect(fetch?.slice(-3)).toEqual(['fetch', '--exclude', '*.bin,a/*']);
    const [info] = await argvOf((r) => tg.lfsMigrateInfo(r, { include: ['*.bin', '*.png'] }));
    expect(info).toContain('--include=*.bin,*.png');
  });

  it('refuses other invalid values with Git LFS disabled too, and runs nothing', async () => {
    await expect(argvOf((r) => tg.lfsLocks(r, { remote: '' }), 'disabled')).rejects.toThrow(
      'lfsLocks: remote must not be empty',
    );
    await expect(argvOf((r) => tg.lfsLocks(r, { limit: -1 }), 'disabled')).rejects.toThrow(
      GitArgumentError,
    );
    await expect(argvOf((r) => tg.lfsFetch(r, { remote: '' }), 'disabled')).rejects.toThrow(
      'lfsFetch: remote must not be empty',
    );
    await expect(
      argvOf((r) => tg.lfsPush(r, { remote: 'origin', ref: '-x' }), 'disabled'),
    ).rejects.toThrow(GitArgumentError);
    await expect(argvOf((r) => tg.lfsUnlock(r, '-x'), 'disabled')).rejects.toThrow(
      GitArgumentError,
    );
    await expect(argvOf((r) => tg.lfsPreUpload(r, { batchSize: 0 }), 'disabled')).rejects.toThrow(
      'batchSize must be a positive integer',
    );
    await expect(
      argvOf((r) => tg.lfsPreUpload(r, { oids: ['not-an-oid'] }), 'disabled'),
    ).rejects.toThrow(GitArgumentError);
    // Valid values still run nothing with Git LFS disabled (the lock functions run Git LFS in any
    // mode; lfs-operations.test.ts covers them).
    expect(await argvOf((r) => tg.lfsPreUpload(r), 'disabled')).toEqual([]);
    expect(await argvOf((r) => tg.lfsPull(r, { include: ['*.bin'] }), 'disabled')).toEqual([]);
  });
});

describe('diff rename, copy and rewrite detection values', () => {
  for (const key of ['detectRenames', 'detectCopies', 'detectRewrites'] as const) {
    it(`refuses an empty ${key} before running Git`, async () => {
      await expect(argvOf((r) => tg.diff(r, undefined, { [key]: '' }))).rejects.toThrow(
        `diff: ${key} must be a boolean`,
      );
    });
  }

  it("sends --no-renames for detectRenames: 'no'", async () => {
    const [argv] = await argvOf((r) => tg.diff(r, undefined, { detectRenames: 'no' }));
    expect(argv).toContain('--no-renames');
    expect(argv?.some((word) => word.startsWith('-M'))).toBe(false);
  });

  it("refuses detectRenames: 'no' with detectCopies or findCopiesHarder", async () => {
    await expect(
      argvOf((r) => tg.diff(r, undefined, { detectRenames: 'no', detectCopies: true })),
    ).rejects.toThrow(GitArgumentError);
    await expect(
      argvOf((r) => tg.diff(r, undefined, { detectRenames: 'no', findCopiesHarder: true })),
    ).rejects.toThrow(GitArgumentError);
  });

  describe('against real Git', () => {
    let tempDir: string;
    let repo: WorktreeRepo;

    beforeAll(async () => {
      tempDir = await mkdtemp(join(tmpdir(), 'type-git-diff-renames-'));
      const home = join(tempDir, 'home');
      const git: GitContext = {
        runtime: createNodeAdapters(),
        env: { HOME: home, XDG_CONFIG_HOME: join(home, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' },
      };
      const workdir = join(tempDir, 'repo');
      repo = (await initRepo(git, workdir, { initialBranch: 'main' })) as WorktreeRepo;
      const sh = (...argv: string[]): string =>
        execFileSync('git', ['-C', workdir, ...argv], {
          encoding: 'utf8',
          env: { ...withoutRepositoryEnv(process.env), ...git.env },
        });
      sh('config', 'user.name', 'Test');
      sh('config', 'user.email', 'test@example.com');
      await writeFile(join(workdir, 'a.txt'), 'one\ntwo\nthree\nfour\nfive\n');
      sh('add', 'a.txt');
      sh('commit', '-q', '-m', 'one');
      sh('mv', 'a.txt', 'b.txt');
      sh('commit', '-q', '-m', 'rename');
      // diff.renames=true is Git's default from 2.9; set it so the result does not depend on it.
      sh('config', 'diff.renames', 'true');
    });

    afterAll(async () => {
      await rm(tempDir, { recursive: true, force: true });
    });

    it("'no' turns off the rename detection that diff.renames enables; false leaves it", async () => {
      const off = await tg.diff(repo, 'HEAD~1', { detectRenames: 'no', nameStatus: true });
      const left = await tg.diff(repo, 'HEAD~1', { detectRenames: false, nameStatus: true });
      const files = (result: tg.DiffNameStatus): string[] =>
        result.files.map((file) => `${file.status}:${file.path}`).sort();
      expect(files(off)).toEqual(['A:b.txt', 'D:a.txt']);
      expect(files(left)).toEqual(['R:b.txt']);
    });
  });
});
