/**
 * shortlog and nameRev against real Git.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { cherry } from './cherry.js';
import { openRepo } from './git/open.js';
import { nameRev } from './name-rev.js';
import { raw } from './repository.js';
import { parseShortlog, shortlog } from './shortlog.js';

describe('shortlog and nameRev', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  async function commitAs(name: string, email: string, message: string): Promise<void> {
    // The committer stays Test User.
    await run(['commit', '--allow-empty', `--author=${name} <${email}>`, '-m', message]);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-history-rest-'));
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await commitAs('Ann', 'ann@example.com', 'one');
    await commitAs('Bob', 'bob@example.com', 'two');
    await run(['tag', 'v1']);
    await commitAs('Ann', 'ann@example.com', 'three');
    await commitAs('Jörg', 'joerg@example.com', 'four');
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('shortlog counts commits per author, by name or by count', async () => {
    expect(await shortlog(repo)).toEqual([
      { name: 'Ann', count: 2 },
      { name: 'Bob', count: 1 },
      { name: 'Jörg', count: 1 },
    ]);
    const numbered = await shortlog(repo, { numbered: true, email: true });
    expect(numbered[0]).toEqual({ name: 'Ann', email: 'ann@example.com', count: 2 });
    expect(await shortlog(repo, { revs: 'v1', committer: true })).toEqual([
      { name: 'Test User', count: 2 },
    ]);
    expect(await shortlog(repo, { revs: ['v1..main'] })).toEqual([
      { name: 'Ann', count: 1 },
      { name: 'Jörg', count: 1 },
    ]);
    expect(await shortlog(repo, { paths: 'nothing-here' })).toEqual([]);
  });

  it('shortlog reads names as UTF-8 whatever i18n.logOutputEncoding says', async () => {
    await run(['config', 'i18n.logOutputEncoding', 'ISO-8859-1']);
    try {
      expect((await shortlog(repo, { revs: 'v1..main' })).map((e) => e.name)).toContain('Jörg');
    } finally {
      await run(['config', '--unset', 'i18n.logOutputEncoding']);
    }
  });

  it('shortlog applies the mailmap', async () => {
    await writeFile(join(repo.workdir, '.mailmap'), 'Bobby <bob@example.com>\n');
    try {
      expect((await shortlog(repo)).map((e) => e.name)).toEqual(['Ann', 'Bobby', 'Jörg']);
    } finally {
      await rm(join(repo.workdir, '.mailmap'));
    }
  });

  it('parseShortlog reads names with angle brackets and empty names', () => {
    expect(parseShortlog('     3\tA <b> <a@x>\n     1\t<c@x>\n', true)).toEqual([
      { name: 'A <b>', email: 'a@x', count: 3 },
      { name: '', email: 'c@x', count: 1 },
    ]);
    expect(() => parseShortlog('junk\n', false)).toThrow(GitError);
    expect(parseShortlog('     1\tCar\rRet\u2028x <a@b>\n', true)).toEqual([
      { name: 'Car\rRet\u2028x', email: 'a@b', count: 1 },
    ]);
  });

  it('nameRev names a commit by a ref that reaches it', async () => {
    expect(await nameRev(repo, 'HEAD~1')).toBe('main~1');
    expect(await nameRev(repo, 'HEAD~2', { tags: true })).toBe('v1');
    expect(await nameRev(repo, 'HEAD~3', { refs: 'refs/tags/*' })).toMatch(/^tags\/v1~1$|^v1~1$/);
  });

  it('nameRev returns undefined when no ref reaches the commit', async () => {
    expect(await nameRev(repo, 'HEAD', { tags: true })).toBeUndefined();
    expect(await nameRev(repo, 'HEAD', { exclude: 'main' })).toBeUndefined();
    const traced = await openRepo({ ...git, env: { ...git.env, GIT_TRACE: '1' } }, repo.workdir);
    expect(await nameRev(traced, 'HEAD', { tags: true })).toBeUndefined();
  });

  it('nameRev passes empty patterns to Git', async () => {
    // Git accepts them: an empty refs pattern matches no ref, an empty exclude pattern none.
    expect(await nameRev(repo, 'HEAD~1', { refs: '' })).toBeUndefined();
    expect(await nameRev(repo, 'HEAD~1', { refs: ['', 'refs/heads/*'] })).toBe('main~1');
    expect(await nameRev(repo, 'HEAD~1', { exclude: '' })).toBe('main~1');
    expect(await nameRev(repo, 'HEAD~2', { tags: true, exclude: [''] })).toBe('v1');
  });

  it('nameRev throws for an unknown revision, which Git skips with exit 0', async () => {
    await expect(nameRev(repo, 'nope')).rejects.toBeInstanceOf(GitError);
  });

  it('cherry marks the commits whose change upstream already has', async () => {
    await run(['checkout', '-q', '-b', 'topic', 'v1']);
    await writeFile(join(repo.workdir, 'a'), 'a\n');
    await run(['add', 'a']);
    await run(['commit', '-m', 'add a']);
    const picked = await run(['rev-parse', 'HEAD']);
    await writeFile(join(repo.workdir, 'b'), 'b\n');
    await run(['add', 'b']);
    await run(['commit', '-m', 'add b']);
    const pending = await run(['rev-parse', 'HEAD']);
    await run(['checkout', '-q', 'main']);
    await run(['cherry-pick', picked]);
    try {
      expect(await cherry(repo, 'main', { head: 'topic' })).toEqual([
        { hash: picked, upstreamHasEquivalent: true },
        { hash: pending, upstreamHasEquivalent: false },
      ]);
      expect(await cherry(repo, 'main', { head: 'topic', limit: picked })).toEqual([
        { hash: pending, upstreamHasEquivalent: false },
      ]);
      expect(await cherry(repo, 'topic', { head: 'topic' })).toEqual([]);
    } finally {
      await run(['reset', '-q', '--hard', 'HEAD~1']);
    }
    await expect(cherry(repo, 'nope')).rejects.toBeInstanceOf(GitError);
  });

  it('refuses option-like arguments before Git runs', async () => {
    await expect(nameRev(repo, '-x')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(nameRev(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(shortlog(repo, { revs: '--all' })).rejects.toBeInstanceOf(GitArgumentError);
  });
});
