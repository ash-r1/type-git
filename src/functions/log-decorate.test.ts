/**
 * `log()` with `decorate` and `source` against real Git: decorations come back as full ref names
 * with the HEAD, grafted and replaced markers kept apart from branches of the same name.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { CommitDecoration, WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';
import { createGit } from '../impl/git-impl.js';
import { parseFullDecorations } from '../parsers/index.js';
import { log } from './log.js';

const sorted = (decorations: CommitDecoration[] | undefined): string[] =>
  (decorations ?? []).map((d) => JSON.stringify(d)).sort();

describe('log decorate and source', () => {
  let tempDir: string;
  let git: Git;
  let repo: WorktreeRepo;
  let first: string;
  let second: string;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-log-decorate-'));
    const env = {
      GIT_CONFIG_GLOBAL: join(tempDir, 'empty-global-config'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
    await writeFile(env.GIT_CONFIG_GLOBAL, '');
    git = await createGit({
      adapters: createNodeAdapters(),
      env,
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
    repo = await git.init(join(tempDir, 'repo'), { initialBranch: 'main' });
    await repo.raw(['config', 'user.email', 'test@example.com']);
    await repo.raw(['config', 'user.name', 'Test User']);
    await repo.raw(['commit', '--allow-empty', '-m', 'first']);
    first = (await repo.raw(['rev-parse', 'HEAD'])).stdout.trim();
    await repo.raw(['tag', 'v1']);
    await repo.raw(['tag', '-a', '-m', 'annotated', 'v2']);
    // A branch named like Git's shallow marker must still read as a branch.
    await repo.raw(['branch', 'grafted']);
    await repo.raw(['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    await repo.raw(['commit', '--allow-empty', '-m', 'second']);
    second = (await repo.raw(['rev-parse', 'HEAD'])).stdout.trim();
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns full ref names and the attached HEAD', async () => {
    const commits = await log(repo, { decorate: true });
    expect(commits.map((c) => c.hash)).toEqual([second, first]);
    expect(commits[0]?.decorations).toEqual([
      { kind: 'head', target: 'refs/heads/main' },
      { kind: 'ref', ref: 'refs/heads/main' },
    ]);
    expect(sorted(commits[1]?.decorations)).toEqual(
      sorted([
        { kind: 'ref', ref: 'refs/tags/v1' },
        { kind: 'ref', ref: 'refs/tags/v2' },
        { kind: 'ref', ref: 'refs/remotes/origin/main' },
        { kind: 'ref', ref: 'refs/heads/grafted' },
      ]),
    );
    expect(commits[0]).not.toHaveProperty('source');
  });

  it('leaves decorations out unless asked', async () => {
    const [head] = await log(repo, { maxCount: 1 });
    expect(head).not.toHaveProperty('decorations');
    expect(head).not.toHaveProperty('source');
  });

  it('ignores log.decorate=short because type-git asks for full names', async () => {
    await repo.raw(['config', 'log.decorate', 'short']);
    try {
      const [head] = await log(repo, { decorate: true, maxCount: 1 });
      expect(head?.decorations).toContainEqual({ kind: 'ref', ref: 'refs/heads/main' });
    } finally {
      await repo.raw(['config', '--unset', 'log.decorate']);
    }
  });

  it('filters with decorateRefs and decorateRefsExclude', async () => {
    const tagsOnly = await log(repo, {
      decorate: true,
      decorateRefs: ['refs/tags/', 'refs/remotes/*/main'],
    });
    // A pattern list that does not match HEAD drops the HEAD decoration too.
    expect(tagsOnly[0]?.decorations).toEqual([]);
    expect(sorted(tagsOnly[1]?.decorations)).toEqual(
      sorted([
        { kind: 'ref', ref: 'refs/tags/v1' },
        { kind: 'ref', ref: 'refs/tags/v2' },
        { kind: 'ref', ref: 'refs/remotes/origin/main' },
      ]),
    );

    const noTags = await log(repo, { decorate: true, decorateRefsExclude: 'refs/tags/*' });
    expect(sorted(noTags[1]?.decorations)).toEqual(
      sorted([
        { kind: 'ref', ref: 'refs/remotes/origin/main' },
        { kind: 'ref', ref: 'refs/heads/grafted' },
      ]),
    );
  });

  it('refuses decoration filters without decorate', async () => {
    await expect(log(repo, { decorateRefs: 'refs/tags/' } as never)).rejects.toThrow(/decorate/);
    await expect(log(repo, { decorateRefsExclude: ['refs/tags/'] } as never)).rejects.toThrow(
      /decorate/,
    );
  });

  it('refuses empty patterns and non-boolean switches', async () => {
    await expect(log(repo, { decorate: true, decorateRefs: '' })).rejects.toThrow(/empty/);
    await expect(
      log(repo, { decorate: true, decorateRefsExclude: ['refs/tags/', ''] }),
    ).rejects.toThrow(/empty/);
    await expect(log(repo, { decorate: 'full' } as never)).rejects.toThrow(/decorate/);
    await expect(log(repo, { source: 'yes' } as never)).rejects.toThrow(/source/);
  });

  it('drops the target when a filter hides the branch HEAD is on', async () => {
    const [head] = await log(repo, {
      decorate: true,
      decorateRefsExclude: 'refs/heads/main',
      maxCount: 1,
    });
    // HEAD is still attached to main; Git only names the target when it is decorated.
    expect(head?.decorations).toEqual([{ kind: 'head' }]);
  });

  it('reports a detached HEAD without a target', async () => {
    await repo.raw(['checkout', '-q', '--detach']);
    try {
      const [head] = await log(repo, { decorate: true, maxCount: 1 });
      expect(head?.decorations).toEqual([
        { kind: 'head' },
        { kind: 'ref', ref: 'refs/heads/main' },
      ]);
    } finally {
      await repo.raw(['checkout', '-q', 'main']);
    }
  });

  it('marks shallow boundaries as grafted', async () => {
    const shallow = await git.clone(pathToFileURL(repo.workdir).href, join(tempDir, 'shallow'), {
      depth: 1,
    });
    const commits = await log(shallow, { decorate: true });
    expect(commits).toHaveLength(1);
    expect(commits[0]?.decorations).toContainEqual({ kind: 'grafted' });
    expect(commits[0]?.decorations).toContainEqual({ kind: 'head', target: 'refs/heads/main' });
  });

  it('marks replaced commits', async () => {
    const other = await git.init(join(tempDir, 'replace'), { initialBranch: 'main' });
    await other.raw(['config', 'user.email', 'test@example.com']);
    await other.raw(['config', 'user.name', 'Test User']);
    await other.raw(['commit', '--allow-empty', '-m', 'one']);
    await other.raw(['commit', '--allow-empty', '-m', 'two']);
    await other.raw(['commit', '--allow-empty', '-m', 'three']);
    await other.raw(['replace', 'HEAD~2', 'HEAD~1']);
    const commits = await log(other, { decorate: true });
    expect(commits.some((c) => c.decorations?.some((d) => d.kind === 'replaced'))).toBe(true);
  });

  it('fills source with the ref that reached each commit', async () => {
    const [byHead] = await log(repo, { source: true, maxCount: 1 });
    expect(byHead?.source).toBe('HEAD');

    const byName = await log(repo, { source: true, ref: 'grafted' });
    expect(byName.map((c) => [c.hash, c.source])).toEqual([[first, 'grafted']]);

    // Exclusions never become a source; the first positive tip wins.
    const range = await log(repo, { source: true, ref: 'v1..main' });
    expect(range.map((c) => [c.hash, c.source])).toEqual([[second, 'main']]);

    const all = await log(repo, { source: true, all: true });
    expect(all.find((c) => c.hash === second)?.source).toBe('refs/heads/main');
  });

  it('keeps decorations and source apart when both are asked', async () => {
    const [head] = await log(repo, { decorate: true, source: true, maxCount: 1 });
    expect(head?.source).toBe('HEAD');
    expect(head?.decorations).toContainEqual({ kind: 'head', target: 'refs/heads/main' });
  });
});

describe('parseFullDecorations', () => {
  it('parses every entry kind', () => {
    expect(
      parseFullDecorations(
        'grafted, HEAD -> refs/heads/a,b, tag: refs/tags/v1, refs/stash, replaced',
      ),
    ).toEqual([
      { kind: 'grafted' },
      { kind: 'head', target: 'refs/heads/a,b' },
      { kind: 'ref', ref: 'refs/heads/a,b' },
      { kind: 'ref', ref: 'refs/tags/v1' },
      { kind: 'ref', ref: 'refs/stash' },
      { kind: 'replaced' },
    ]);
    expect(parseFullDecorations('')).toEqual([]);
  });

  it('refuses short names it cannot classify', () => {
    expect(() => parseFullDecorations('main')).toThrow(GitError);
    expect(() => parseFullDecorations('HEAD -> main')).toThrow(GitError);
    expect(() => parseFullDecorations('tag: v1')).toThrow(GitError);
    expect(() => parseFullDecorations('refs/')).toThrow(GitError);
  });
});
