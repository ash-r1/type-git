/**
 * `literalPathspecs: true` makes Git read path arguments literally.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import { GitArgumentError } from '../core/types.js';

function staged(work: string): string[] {
  return execFileSync('git', ['-C', work, 'diff', '--cached', '--name-only', '-z'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter((name) => name !== '')
    .sort();
}

describe('openRepo with literalPathspecs', () => {
  const git = { runtime: createNodeAdapters() };
  let tempDir: string;
  let work: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-literal-'));
    work = join(tempDir, 'work');
    execFileSync('git', ['init', '-q', work]);
    await writeFile(join(work, 'a.txt'), 'a');
    await writeFile(join(work, 'b.txt'), 'b');
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('reads wildcards as pathspecs by default', async () => {
    const repo = await tg.openRepo(git, work);
    await tg.add(repo, ['*.txt']);
    expect(staged(work)).toEqual(['a.txt', 'b.txt']);
  });

  it('reads a wildcard and pathspec magic literally', async () => {
    // Win32 does not allow `*` or `:` in a file name.
    if (process.platform !== 'win32') {
      await writeFile(join(work, '*.txt'), 'star');
      await writeFile(join(work, ':(exclude)a.txt'), 'magic');
    }
    const repo = await tg.openRepo(git, work, { literalPathspecs: true });
    if (process.platform !== 'win32') {
      await tg.add(repo, ['*.txt', ':(exclude)a.txt']);
      expect(staged(work)).toEqual([':(exclude)a.txt', '*.txt'].sort());
    }
    await expect(tg.add(repo, ['*.md'])).rejects.toThrow(/did not match/);
  });

  it('overrides the other global pathspec settings, which Git refuses alongside it', async () => {
    const repo = await tg.openRepo(git, work, {
      literalPathspecs: true,
      env: { GIT_GLOB_PATHSPECS: '1', GIT_ICASE_PATHSPECS: '1' },
    });
    await tg.add(repo, ['a.txt']);
    expect(staged(work)).toEqual(['a.txt']);
  });

  it('refuses a value that is not a boolean', async () => {
    await expect(
      tg.openRepo(git, work, { literalPathspecs: 'yes' as unknown as boolean }),
    ).rejects.toThrow(new GitArgumentError('openRepo: literalPathspecs must be a boolean'));
  });
});
