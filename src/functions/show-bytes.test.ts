/**
 * `show()` with `bytes`: the blob as Git stores it, byte for byte, where text would corrupt it.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from 'vitest';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { show } from './show.js';

describe('show bytes', () => {
  let root: string;
  let repo: WorktreeRepo;
  const binary = Uint8Array.from([0, 1, 0xff, 0xfe, 0x80, 0x0d, 0x0a, 0x42]);
  const identity = {
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const sh = (...args: string[]): Buffer =>
    execFileSync('git', ['-C', repo.workdir, ...args], {
      env: {
        ...withoutRepositoryEnv(process.env),
        HOME: join(root, 'home'),
        GIT_CONFIG_NOSYSTEM: '1',
        ...identity,
      },
    });

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-show-bytes-'));
    const textconv = join(root, 'textconv.sh');
    await writeFile(textconv, '#!/bin/sh\necho CONVERTED\n', { mode: 0o755 });
    // A textconv driver and CRLF conversion in the configuration must not change the bytes.
    // Git runs the driver through sh, so its path is quoted for sh (a space or a quote in the
    // temporary directory stays in it) and written with `/` (sh reads `\` as an escape on
    // Windows); GIT_CONFIG_PARAMETERS quotes each entry the same way again.
    const quoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
    const driver = quoted(textconv.replaceAll('\\', '/'));
    const git: GitContext = {
      runtime: createNodeAdapters(),
      home: join(root, 'home'),
      env: {
        ...identity,
        GIT_CONFIG_PARAMETERS: `${quoted(`diff.conv.textconv=${driver}`)} 'core.autocrlf=true'`,
      },
    };
    repo = (await initRepo(git, join(root, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'image.bin'), binary);
    await writeFile(join(repo.workdir, 'crlf.txt'), 'line\r\n');
    await writeFile(join(repo.workdir, '.gitattributes'), '*.bin diff=conv\n');
    sh('add', '.');
    sh('commit', '-q', '-m', 'binary');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('returns a binary blob byte for byte, as git show writes it', async () => {
    const bytes = await show(repo, 'HEAD:image.bin', { bytes: true });
    expectTypeOf(bytes).toEqualTypeOf<Uint8Array>();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect([...bytes]).toEqual([...binary]);
    expect([...bytes]).toEqual([...sh('show', 'HEAD:image.bin')]);
    // Text corrupts the same blob.
    const text = await show(repo, 'HEAD:image.bin');
    expectTypeOf(text).toEqualTypeOf<string>();
    expect(Buffer.from(text, 'utf8').equals(Buffer.from(binary))).toBe(false);
  });

  it('applies no end-of-line conversion', async () => {
    expect([...(await show(repo, 'HEAD:crlf.txt', { bytes: true }))]).toEqual([
      ...Buffer.from('line\r\n'),
    ]);
  });

  it('gives a commit as bytes too, with the same patch as text', async () => {
    const patch = await show(repo, 'HEAD', { bytes: true, format: '' });
    expect(Buffer.from(patch).toString('utf8')).toBe(await show(repo, 'HEAD', { format: '' }));
    const bytes = await show(repo, 'HEAD', { bytes: true, format: '%s', nameOnly: true });
    expect(Buffer.from(bytes).toString('utf8')).toBe(
      await show(repo, 'HEAD', { format: '%s', nameOnly: true }),
    );
  });

  it('throws the same errors', async () => {
    await expect(show(repo, 'HEAD:missing', { bytes: true })).rejects.toBeInstanceOf(GitError);
    await expect(show(repo, 'HEAD:missing', { bytes: true })).rejects.toThrow(/missing/);
    // @ts-expect-error -- bytes is a boolean
    await expect(show(repo, 'HEAD', { bytes: 'yes' })).rejects.toThrow(GitArgumentError);
  });
});
