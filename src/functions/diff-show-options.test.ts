/**
 * The whitespace, algorithm and conflict-stage options of `diff()` and the diff options of
 * `show()`, against real Git.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { DiffOutput, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { diff, hasDiff } from './diff.js';
import { diffEx } from './extended/diff.js';
import { show } from './show.js';

const identity = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

describe('diff and show diff options', () => {
  let root: string;
  let git: GitContext;
  const sh = (repo: WorktreeRepo, ...args: string[]): string =>
    execFileSync('git', ['-C', repo.workdir, ...args], {
      env: {
        ...withoutRepositoryEnv(process.env),
        HOME: join(root, 'home'),
        GIT_CONFIG_NOSYSTEM: '1',
        ...identity,
      },
      encoding: 'utf8',
    });
  const raw = async (repo: WorktreeRepo, opts: object, target?: string): Promise<string> =>
    ((await diff(repo, target as never, opts as never)) as unknown as DiffOutput).raw;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-diff-show-'));
    git = { runtime: createNodeAdapters(), home: join(root, 'home'), env: identity };
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  describe('whitespace and algorithm', () => {
    let repo: WorktreeRepo;
    beforeAll(async () => {
      repo = (await initRepo(git, join(root, 'ws'), { initialBranch: 'main' })) as WorktreeRepo;
      await writeFile(join(repo.workdir, 'a.txt'), 'one two\nend\n');
      await writeFile(join(repo.workdir, 'b.txt'), 'x\ny\n');
      await writeFile(join(repo.workdir, 'c.txt'), 'line\n');
      await writeFile(join(repo.workdir, 'd.txt'), 'tail\n');
      sh(repo, 'add', '.');
      sh(repo, 'commit', '-q', '-m', 'base');
      sh(repo, 'tag', 'base');
      await writeFile(join(repo.workdir, 'a.txt'), 'one   two\nend\n');
      await writeFile(join(repo.workdir, 'b.txt'), 'x\n\n\ny\n');
      await writeFile(join(repo.workdir, 'c.txt'), 'line\r\n');
      await writeFile(join(repo.workdir, 'd.txt'), 'tail   \n');
      sh(repo, 'commit', '-q', '-am', 'whitespace');
    });

    const files = (patch: string): string[] =>
      [...patch.matchAll(/^diff --git a\/(\S+)/gm)].map((match) => match[1]!);

    it('passes each whitespace option, as git diff applies it', async () => {
      expect(files(await raw(repo, {}, 'base'))).toEqual(['a.txt', 'b.txt', 'c.txt', 'd.txt']);
      for (const [key, flag] of [
        ['ignoreSpaceChange', '-b'],
        ['ignoreBlankLines', '--ignore-blank-lines'],
        ['ignoreCrAtEol', '--ignore-cr-at-eol'],
        ['ignoreSpaceAtEol', '--ignore-space-at-eol'],
      ] as const) {
        const ours = await raw(repo, { [key]: true }, 'base');
        expect(ours).toBe(sh(repo, 'diff', '--no-color', flag, 'base', '--'));
      }
      // With -b the change in the amount of space is gone; the trailing space too.
      expect(files(await raw(repo, { ignoreSpaceChange: true }, 'base'))).not.toContain('a.txt');
    });

    it('answers hasDiff with each whitespace option, as git diff --quiet does', async () => {
      // Each file changed only in whitespace of its own kind.
      const answer = async (opts: object, file: string): Promise<boolean> =>
        await hasDiff(repo, 'base', { ...opts, paths: [file] });
      const quiet = (flag: string, file: string): boolean => {
        try {
          sh(
            repo,
            ...['diff', '--quiet', '--no-ext-diff', '--no-textconv', '--no-renames'],
            ...(flag ? [flag] : []),
            ...['base', '--', file],
          );
          return false;
        } catch {
          return true;
        }
      };
      for (const [key, flag] of [
        ['', ''],
        ['ignoreWhitespace', '-w'],
        ['ignoreSpaceChange', '-b'],
        ['ignoreCrAtEol', '--ignore-cr-at-eol'],
        ['ignoreSpaceAtEol', '--ignore-space-at-eol'],
      ] as const) {
        for (const file of ['a.txt', 'b.txt', 'c.txt', 'd.txt']) {
          expect([key, file, await answer(key ? { [key]: true } : {}, file)]).toEqual([
            key,
            file,
            quiet(flag, file),
          ]);
        }
      }
      expect(await answer({ ignoreSpaceChange: true }, 'a.txt')).toBe(false);
      expect(await answer({ ignoreCrAtEol: true }, 'c.txt')).toBe(false);
      expect(await answer({ ignoreSpaceAtEol: true }, 'd.txt')).toBe(false);
      // hasDiff leaves out ignoreBlankLines: with --no-ext-diff, Git's --quiet does not apply it.
      expect(quiet('--ignore-blank-lines', 'b.txt')).toBe(true);
    });

    it('passes the same options to show', async () => {
      for (const [key, flag] of [
        ['ignoreWhitespace', '-w'],
        ['ignoreSpaceChange', '-b'],
        ['ignoreBlankLines', '--ignore-blank-lines'],
        ['ignoreCrAtEol', '--ignore-cr-at-eol'],
        ['ignoreSpaceAtEol', '--ignore-space-at-eol'],
        ['numstat', '--numstat'],
      ] as const) {
        expect(await show(repo, 'HEAD', { [key]: true })).toBe(
          sh(repo, 'show', '--no-color', flag, 'HEAD', '--'),
        );
      }
    });

    it('passes diffAlgorithm and refuses a name Git does not know', async () => {
      for (const algorithm of ['default', 'myers', 'minimal', 'patience', 'histogram'] as const) {
        expect(await raw(repo, { diffAlgorithm: algorithm }, 'base')).toBe(
          sh(repo, 'diff', '--no-color', `--diff-algorithm=${algorithm}`, 'base', '--'),
        );
        expect(await show(repo, 'HEAD', { diffAlgorithm: algorithm })).toBe(
          sh(repo, 'show', '--no-color', `--diff-algorithm=${algorithm}`, 'HEAD', '--'),
        );
      }
      // Git reads the name in any letter case; the types take lowercase.
      const upper = 'Patience' as 'patience';
      expect(await raw(repo, { diffAlgorithm: upper }, 'base')).toBe(
        sh(repo, 'diff', '--no-color', '--diff-algorithm=patience', 'base', '--'),
      );
      // @ts-expect-error -- not an algorithm Git knows
      await expect(diff(repo, 'base', { diffAlgorithm: 'fast' })).rejects.toThrow(GitArgumentError);
      // A value JSON cannot show is refused the same way.
      await expect(diff(repo, 'base', { diffAlgorithm: 1n as never })).rejects.toThrow(
        GitArgumentError,
      );
      // @ts-expect-error -- not an algorithm Git knows
      await expect(show(repo, 'HEAD', { diffAlgorithm: 'fast' })).rejects.toThrow(GitArgumentError);
    });
  });

  describe('a merge commit in show', () => {
    let repo: WorktreeRepo;
    beforeAll(async () => {
      repo = (await initRepo(git, join(root, 'merge'), { initialBranch: 'main' })) as WorktreeRepo;
      await writeFile(join(repo.workdir, 'f'), 'a\nx\n');
      await writeFile(join(repo.workdir, 'g'), 'q\n');
      sh(repo, 'add', '.');
      sh(repo, 'commit', '-q', '-m', 'one');
      sh(repo, 'checkout', '-q', '-b', 'side');
      await writeFile(join(repo.workdir, 'f'), 'b\nx\n');
      sh(repo, 'commit', '-q', '-am', 'side');
      sh(repo, 'checkout', '-q', 'main');
      await writeFile(join(repo.workdir, 'g'), 'w\n');
      sh(repo, 'commit', '-q', '-am', 'main');
      sh(repo, 'merge', '-q', '--no-edit', '-m', 'merge', 'side');
    });

    it('shows the first-parent diff with firstParent', async () => {
      const shown = await show(repo, 'HEAD', { firstParent: true, nameStatus: true });
      expect(shown).toBe(
        sh(repo, 'show', '--no-color', '--first-parent', '--name-status', 'HEAD', '--'),
      );
      expect(shown).toMatch(/^M\tf$/m);
    });

    it.skipIf(!gitAtLeast(2, 31))(
      'passes each diffMerges value its Git release knows',
      async () => {
        const values = [
          ['off', 31],
          ['none', 31],
          ['first-parent', 31],
          ['1', 31],
          ['separate', 31],
          ['m', 31],
          ['combined', 31],
          ['c', 31],
          ['dense-combined', 31],
          ['cc', 31],
          ['on', 32],
          ['remerge', 36],
          ['r', 36],
        ] as const;
        for (const [value, minor] of values) {
          if (!gitAtLeast(2, minor)) {
            await expect(show(repo, 'HEAD', { diffMerges: value })).rejects.toThrow(GitError);
            continue;
          }
          expect(await show(repo, 'HEAD', { diffMerges: value, nameStatus: true })).toBe(
            sh(repo, 'show', '--no-color', '--name-status', `--diff-merges=${value}`, 'HEAD', '--'),
          );
        }
        // An explicit diffMerges wins over the first-parent diff of firstParent...
        expect(
          await show(repo, 'HEAD', { firstParent: true, diffMerges: 'off', format: '%s' }),
        ).toBe('merge\n');
        // ...except that with separate, firstParent still shows the first parent only.
        const separate = await show(repo, 'HEAD', {
          firstParent: true,
          diffMerges: 'separate',
          nameStatus: true,
          format: '%s',
        });
        expect(separate).toMatch(/^M\tf$/m);
        expect(separate).not.toMatch(/^M\tg$/m);
      },
    );

    it('refuses a diffMerges value Git does not know, and older Git refuses the option', async () => {
      // @ts-expect-error -- not a --diff-merges value
      await expect(show(repo, 'HEAD', { diffMerges: 'all' })).rejects.toThrow(GitArgumentError);
      if (!gitAtLeast(2, 31)) {
        await expect(show(repo, 'HEAD', { diffMerges: 'off' })).rejects.toThrow(GitError);
      }
    });

    it('prints numstat with quiet only on Git 2.42 and later', async () => {
      const shown = await show(repo, 'HEAD', { quiet: true, numstat: true, format: '%s' });
      if (gitAtLeast(2, 42)) {
        expect(shown).toMatch(/^1\t1\tf$/m);
      } else {
        expect(shown).toBe('merge\n');
      }
    });
  });

  describe('stage during a merge conflict', () => {
    let repo: WorktreeRepo;
    beforeAll(async () => {
      repo = (await initRepo(git, join(root, 'conflict'), {
        initialBranch: 'main',
      })) as WorktreeRepo;
      await writeFile(join(repo.workdir, 'f'), 'base\n');
      sh(repo, 'add', '.');
      sh(repo, 'commit', '-q', '-m', 'base');
      sh(repo, 'checkout', '-q', '-b', 'side');
      await writeFile(join(repo.workdir, 'f'), 'theirs\n');
      sh(repo, 'commit', '-q', '-am', 'side');
      sh(repo, 'checkout', '-q', 'main');
      await writeFile(join(repo.workdir, 'f'), 'ours\n');
      sh(repo, 'commit', '-q', '-am', 'main');
      try {
        sh(repo, 'merge', '-q', 'side');
      } catch {
        // The conflict is the point.
      }
    });

    it('compares the working tree with the base, ours or theirs stage', async () => {
      const blob = (spec: string): string => sh(repo, 'rev-parse', '--short', spec).trim();
      for (const [stage, spec] of [
        ['base', ':1:f'],
        ['ours', ':2:f'],
        ['theirs', ':3:f'],
      ] as const) {
        const patch = await raw(repo, { stage });
        expect(patch).toBe(sh(repo, 'diff', '--no-color', `--${stage}`, '--'));
        expect(patch).toContain(`index ${blob(spec)}..`);
      }
      // Without it Git shows the combined diff.
      expect(await raw(repo, {})).toMatch(/^diff --cc f$/m);
    });

    it('lists the unmerged path twice with nameStatus, as Git does', async () => {
      const result = await diff(repo, undefined, { stage: 'ours', nameStatus: true });
      expect(result).toEqual({
        files: [
          { status: 'U', path: 'f' },
          { status: 'M', path: 'f' },
        ],
      });
    });

    it('pairs the counts with the twice-listed path in diffEx', async () => {
      const { files, patch } = await diffEx(repo, undefined, { stage: 'ours', withPatch: true });
      expect(files.map(({ status, path }) => [status, path])).toEqual([
        ['U', 'f'],
        ['M', 'f'],
      ]);
      expect(files[0]).toMatchObject({ additions: 0, deletions: 0 });
      expect(files[1]!.additions).toBeGreaterThan(0);
      expect(patch).toBe(await raw(repo, { stage: 'ours' }));
    });

    it('passes stage to hasDiff, where Git counts the unmerged path either way', async () => {
      for (const stage of ['base', 'ours', 'theirs'] as const) {
        expect(await hasDiff(repo, undefined, { stage })).toBe(true);
      }
      // Even with the working tree equal to the ours stage, the unmerged path is a difference.
      const conflicted = await readFile(join(repo.workdir, 'f'));
      await writeFile(join(repo.workdir, 'f'), sh(repo, 'show', ':2:f'));
      try {
        expect(await hasDiff(repo, undefined, { stage: 'ours' })).toBe(true);
      } finally {
        await writeFile(join(repo.workdir, 'f'), conflicted);
      }
      // @ts-expect-error -- Git compares a stage only with the working tree
      await expect(hasDiff(repo, undefined, { stage: 'ours', staged: true })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(hasDiff(repo, 'HEAD', { stage: 'theirs' })).rejects.toThrow(/stage/);
      // @ts-expect-error -- not a stage
      await expect(hasDiff(repo, undefined, { stage: 'mine' })).rejects.toThrow(GitArgumentError);
    });

    it('refuses stage with staged or a target, which Git refuses', async () => {
      // @ts-expect-error -- Git compares a stage only with the working tree
      await expect(diff(repo, undefined, { stage: 'ours', staged: true })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(diff(repo, 'HEAD', { stage: 'ours' })).rejects.toThrow(/stage/);
      // @ts-expect-error -- not a stage
      await expect(diff(repo, undefined, { stage: 'mine' })).rejects.toThrow(GitArgumentError);
      expect(await raw(repo, { stage: 'ours', staged: false })).toBe(
        await raw(repo, { stage: 'ours' }),
      );
    });
  });
});
