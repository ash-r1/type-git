/**
 * Read functions in a repository whose alternates entry points at a removed directory (as a
 * `--reference` clone leaves when its reference is gone): Git prints an error line and still
 * answers correctly.
 */
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { grep, grepFiles } from './grep.js';
import { nameRev } from './name-rev.js';
import { raw } from './repository.js';
import { stashCreate } from './stash.js';

describe('read functions with a stale alternates entry', () => {
  let tempDir: string;
  let repo: WorktreeRepo;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-stale-alt-'));
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    const git: GitContext = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a.txt'), 'hello\n');
    await run(['add', 'a.txt']);
    await run(['commit', '-m', 'one']);
    await writeFile(
      join(repo.workdir, '.git', 'objects', 'info', 'alternates'),
      `${join(tempDir, 'gone', 'objects')}\n`,
    );
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('grep and grepFiles answer', async () => {
    expect((await grep(repo, 'hello')).matches.map((match) => match.path)).toEqual(['a.txt']);
    expect(await grep(repo, 'absent')).toEqual({ matches: [], binaryMatches: [] });
    expect(await grepFiles(repo, 'hello')).toEqual([{ path: 'a.txt' }]);
    expect(await grepFiles(repo, 'absent')).toEqual([]);
  });

  it('nameRev returns undefined when no ref reaches the commit', async () => {
    const tree = await run(['rev-parse', 'HEAD^{tree}']);
    const loose = await run(['commit-tree', tree, '-m', 'loose']);
    expect(await nameRev(repo, loose)).toBeUndefined();
  });

  it('stashCreate tells a silent exit 1 apart from an error Git reports', async () => {
    expect(await stashCreate(repo)).toBeUndefined();
    const future = new Date(Date.now() + 60_000);
    await utimes(join(repo.workdir, 'a.txt'), future, future);
    const [major = 0, minor = 0] = (await run(['version'])).match(/\d+/g)?.map(Number) ?? [];
    if (major > 2 || (major === 2 && minor >= 98)) {
      // Git 2.98 refreshes the index here and answers nothing to stash.
      expect(await stashCreate(repo)).toBeUndefined();
      return;
    }
    await expect(stashCreate(repo)).rejects.toThrow('without a message');
  });

  it('grepFiles names itself in its errors', async () => {
    await expect(grepFiles(repo, 'x', { maxDepth: 1.5 })).rejects.toThrow(
      new GitArgumentError(
        'grepFiles: maxDepth must be an integer from -1 to 2147483647 (got 1.5)',
      ),
    );
  });
});
