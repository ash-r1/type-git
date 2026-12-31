/**
 * Whether type-git passes or refuses a Git LFS `include` / `exclude` filter, checked against what
 * a real `git-lfs` selects with it.
 *
 * type-git refuses a filter exactly when Git LFS would not apply it as written: it reads it as no
 * filter, trims a pattern, or reduces a pattern to an empty one that matches nothing. Each case
 * states that reading, and the test checks it against `git lfs ls-files --include/--exclude` run
 * directly, so that a change in Git LFS (or in type-git's checks) shows up here.
 *
 * When `git-lfs` is missing the suite is skipped, unless `TYPE_GIT_REQUIRE_LFS=true` (set in CI),
 * as in `lfs-real.test.ts`.
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';

const REQUIRE_LFS = process.env.TYPE_GIT_REQUIRE_LFS === 'true';

function detectGitLfs(): boolean {
  try {
    execFileSync('git', ['lfs', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const HAS_GIT_LFS = detectGitLfs();

/**
 * Git LFS 2 (checked with 2.13.3) matches every file with an empty pattern, or one of separators
 * only, where Git LFS 3 matches nothing; type-git refuses such patterns with either.
 */
function gitLfsMajor(): number {
  try {
    const out = execFileSync('git', ['lfs', 'version'], { encoding: 'utf8' });
    return Number(/git-lfs\/(\d+)\./.exec(out)?.[1] ?? 3);
  } catch {
    return 3;
  }
}
const EMPTY_MATCHES_ALL = HAS_GIT_LFS && gitLfsMajor() < 3;

if (REQUIRE_LFS && !HAS_GIT_LFS) {
  throw new Error('TYPE_GIT_REQUIRE_LFS=true but `git lfs version` failed: install git-lfs');
}

/** LFS files of the test repository; two names start with characters Git LFS treats specially. */
const FILES = ['a.bin', 'd/b.bin', '\uFEFFa.bin', ' s.bin', 'c.txt'];

type Reading =
  /** Git LFS reads the filter as no filter: both options select every file. */
  | { kind: 'no filter' }
  /**
   * Git LFS reduces a pattern to an empty one: include selects nothing, exclude every file (Git
   * LFS 3), or both options match every file (Git LFS 2, see EMPTY_MATCHES_ALL).
   */
  | { kind: 'nothing' }
  /**
   * Git LFS trims or drops part of the filter: it selects what `value` selects. With `empty`, the
   * dropped part is an empty pattern, which Git LFS 2 reads as matching every file.
   */
  | { kind: 'like'; value: string; empty?: true }
  /** Git LFS applies the patterns as written; include selects `files`. */
  | { kind: 'as written'; files: string[] };

const CASES: [string, string | string[], Reading][] = [
  ['an empty string', '', { kind: 'no filter' }],
  ['a blank string', ' ', { kind: 'no filter' }],
  ['U+0085 alone, which Go trims', '\u0085', { kind: 'no filter' }],
  ['U+00A0 alone', '\u00A0', { kind: 'no filter' }],
  ['U+3000 alone', '\u3000', { kind: 'no filter' }],
  ['an empty list', [], { kind: 'no filter' }],
  ['a comma alone', ',', { kind: 'nothing' }],
  ['blank patterns between commas', ' , ', { kind: 'nothing' }],
  ['a separator alone', '/', { kind: 'nothing' }],
  ['a backslash alone', '\\', { kind: 'nothing' }],
  ['a list item of a separator alone', ['/'], { kind: 'nothing' }],
  [
    'a list item naming a file that starts with a space',
    [' s.bin'],
    { kind: 'like', value: 's.bin' },
  ],
  ['a trailing comma', '*.bin,', { kind: 'like', value: '*.bin', empty: true }],
  ['a separator pattern after a comma', '*.bin, /', { kind: 'like', value: '*.bin', empty: true }],
  ['a list item with a leading space', [' a.bin'], { kind: 'like', value: 'a.bin' }],
  ['a list item with a trailing U+0085', ['a.bin\u0085'], { kind: 'like', value: 'a.bin' }],
  ['a plain pattern', 'a.bin', { kind: 'as written', files: ['a.bin'] }],
  ['a directory with two separators', 'd//', { kind: 'as written', files: ['d/b.bin'] }],
  ['two separators', '//', { kind: 'nothing' }],
  ['a slash and a backslash', '/\\', { kind: 'nothing' }],
  ['U+FEFF alone, which Go keeps', '\uFEFF', { kind: 'as written', files: [] }],
  ['a leading U+FEFF', '\uFEFFa.bin', { kind: 'as written', files: ['\uFEFFa.bin'] }],
  ['a list', ['a.bin', '\uFEFFa.bin'], { kind: 'as written', files: ['a.bin', '\uFEFFa.bin'] }],
];

describe.skipIf(!HAS_GIT_LFS)('Git LFS filters against real git-lfs', () => {
  let tempDir: string;
  let home: string;
  let repo: WorktreeRepo;

  /** The LFS files `git lfs ls-files` lists with the filter, run directly. */
  function lfsSelects(option: '--include' | '--exclude', value: string | string[]): string[] {
    const filter = typeof value === 'string' ? value : value.join(',');
    const out = execFileSync('git', ['lfs', 'ls-files', '--name-only', option, filter], {
      cwd: repo.workdir,
      encoding: 'utf8',
      env: {
        ...withoutRepositoryEnv(process.env),
        HOME: home,
        XDG_CONFIG_HOME: join(home, '.config'),
      },
    });
    return out
      .split('\n')
      .filter((line) => line !== '')
      .sort();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-lfs-filter-'));
    home = join(tempDir, 'home');
    await mkdir(home);
    const git: GitContext = { runtime: createNodeAdapters(), home };
    const created = await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' });
    if (!('workdir' in created)) {
      throw new Error('Expected a worktree repository');
    }
    repo = created;
    await tg.configSet(repo, 'user.name', 'LFS test');
    await tg.configSet(repo, 'user.email', 'lfs@example.com');
    await tg.lfsInstall(repo);
    await tg.lfsTrack(repo, '*.bin');
    await tg.lfsTrack(repo, '*.txt');
    await mkdir(join(repo.workdir, 'd'));
    for (const file of FILES) {
      await writeFile(join(repo.workdir, file), `${file}\n`);
    }
    await tg.add(repo, ['.gitattributes', ...FILES]);
    await tg.commit(repo, { message: 'Add LFS files' });
  });

  afterAll(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('tracks every test file in LFS', () => {
    expect(lfsSelects('--exclude', 'none-such')).toEqual([...FILES].sort());
  });

  for (const [what, value, reading] of CASES) {
    const passes = reading.kind === 'as written';
    const how =
      reading.kind === 'like'
        ? `like ${JSON.stringify(reading.value)}`
        : reading.kind === 'as written'
          ? 'as written'
          : reading.kind === 'nothing'
            ? 'as matching nothing'
            : 'as no filter';
    it(`${passes ? 'passes' : 'refuses'} ${what}: Git LFS reads it ${how}`, async () => {
      const all = [...FILES].sort();
      const included = lfsSelects('--include', value);
      const excluded = lfsSelects('--exclude', value);
      switch (reading.kind) {
        case 'no filter':
          expect(included).toEqual(all);
          expect(excluded).toEqual(all);
          break;
        case 'nothing':
          expect(included).toEqual(EMPTY_MATCHES_ALL ? all : []);
          expect(excluded).toEqual(EMPTY_MATCHES_ALL ? [] : all);
          break;
        case 'like':
          if (reading.empty && EMPTY_MATCHES_ALL) {
            expect(included).toEqual(all);
            expect(excluded).toEqual([]);
          } else {
            expect(included).toEqual(lfsSelects('--include', reading.value));
            expect(excluded).toEqual(lfsSelects('--exclude', reading.value));
          }
          break;
        case 'as written':
          expect(included).toEqual([...reading.files].sort());
          expect(excluded).toEqual(all.filter((file) => !reading.files.includes(file)));
          break;
      }

      for (const option of ['include', 'exclude'] as const) {
        const result = tg.lfsLsFiles(repo, { [option]: value });
        if (passes) {
          const paths = (await result).map((entry) => entry.path).sort();
          expect(paths).toEqual(option === 'include' ? included : excluded);
        } else {
          await expect(result).rejects.toThrow(GitArgumentError);
        }
      }
    });
  }
});
