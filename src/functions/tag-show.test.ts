/**
 * Real-Git tests for tagShow: one `git for-each-ref` call per lookup.
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { openRepo } from './git/open.js';
import { raw } from './repository.js';
import { tagShow } from './tag.js';

describe('tagShow', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let head: string;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-tag-show-'));
    git = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: {
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'Tagger Name',
        GIT_AUTHOR_EMAIL: 'tagger@example.com',
        GIT_COMMITTER_NAME: 'Tagger Name',
        GIT_COMMITTER_EMAIL: 'tagger@example.com',
        GIT_COMMITTER_DATE: '1700000000 +0900',
      },
    };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await run(['commit', '--allow-empty', '-m', 'first commit message']);
    head = await run(['rev-parse', 'HEAD']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns the signature of a signed tag apart from its message', async () => {
    const signature = '-----BEGIN PGP SIGNATURE-----\n\nabc\n-----END PGP SIGNATURE-----\n';
    const file = join(tempDir, 'signed-tag');
    await writeFile(
      file,
      `object ${head}\ntype commit\ntag signed\ntagger Tagger Name <tagger@example.com> 1700000000 +0900\n\nSigned release\n\nbody\n${signature}`,
    );
    const object = await run(['hash-object', '-t', 'tag', '-w', file]);
    await run(['update-ref', 'refs/tags/signed', object]);
    const tag = await tagShow(repo, 'signed');
    expect(tag?.message).toBe('Signed release\n\nbody\n');
    expect(tag?.signature).toBe(signature);
    // An unsigned tag has no signature.
    await run(['tag', '-a', 'unsigned', '-m', 'plain']);
    expect(await tagShow(repo, 'unsigned')).not.toHaveProperty('signature');
    // A quoted block in the message stays in it: Git takes the signature from the last block.
    const quoted = `Quoting\n${signature}after\n`;
    await writeFile(
      file,
      `object ${head}\ntype commit\ntag quoted\ntagger Tagger Name <tagger@example.com> 1700000000 +0900\n\n${quoted}${signature}`,
    );
    await run([
      'update-ref',
      'refs/tags/quoted',
      await run(['hash-object', '-t', 'tag', '-w', file]),
    ]);
    const tagQuoted = await tagShow(repo, 'quoted');
    expect(tagQuoted?.message).toBe(quoted);
    expect(tagQuoted?.signature).toBe(signature);
  });

  it('reads an SSH signature apart from Git 2.34, and leaves it in the message before', async () => {
    const signature = '-----BEGIN SSH SIGNATURE-----\nabc\n-----END SSH SIGNATURE-----\n';
    const file = join(tempDir, 'ssh-tag');
    await writeFile(
      file,
      `object ${head}\ntype commit\ntag sshsigned\ntagger Tagger Name <tagger@example.com> 1700000000 +0900\n\nSSH release\n${signature}`,
    );
    await run([
      'update-ref',
      'refs/tags/sshsigned',
      await run(['hash-object', '-t', 'tag', '-w', file]),
    ]);
    const tag = await tagShow(repo, 'sshsigned');
    if (gitAtLeast(2, 34)) {
      expect(tag?.message).toBe('SSH release\n');
      expect(tag?.signature).toBe(signature);
    } else {
      expect(tag?.message).toBe(`SSH release\n${signature}`);
      expect(tag).not.toHaveProperty('signature');
    }
  });

  it('reads an annotated tag: the object it points to, its tagger and its message', async () => {
    await run(['tag', '-a', 'v1', '-m', 'Release 1\n\nbody line']);
    expect(await tagShow(repo, 'v1')).toEqual({
      name: 'v1',
      object: head,
      objectType: 'commit',
      peeled: head,
      commit: head,
      annotated: true,
      message: 'Release 1\n\nbody line\n',
      tagger: {
        name: 'Tagger Name',
        email: 'tagger@example.com',
        date: new Date(1700000000 * 1000),
      },
    });
  });

  it('reads a lightweight tag without the commit message', async () => {
    await run(['tag', 'light']);
    expect(await tagShow(repo, 'light')).toEqual({
      name: 'light',
      object: head,
      objectType: 'commit',
      peeled: head,
      commit: head,
      annotated: false,
    });
  });

  it('gives the object a tag of a tag points to, not the commit below it', async () => {
    await run(['tag', '-a', 'inner', '-m', 'inner']);
    await run(['tag', '-a', 'outer', '-m', 'outer', 'inner']);
    const inner = await run(['rev-parse', 'refs/tags/inner']);
    const outer = await tagShow(repo, 'outer');
    expect(outer?.commit).toBe(inner);
    expect(outer?.object).toBe(inner);
    expect(outer?.objectType).toBe('tag');
    // Git 2.44+ peels %(*objectname) fully; older Git peels only once and gives no peeled value.
    if (gitAtLeast(2, 44)) {
      expect(outer?.peeled).toBe(head);
    } else {
      expect(outer).not.toHaveProperty('peeled');
    }
    // A tag of a tree names the tree.
    await run(['tag', '-a', 'treetag', '-m', 'tree', 'HEAD^{tree}']);
    const tree = await run(['rev-parse', 'HEAD^{tree}']);
    expect(await tagShow(repo, 'treetag')).toMatchObject({
      object: tree,
      objectType: 'tree',
      peeled: tree,
    });
    // A lightweight tag of a tree or a blob names that object itself.
    await run(['tag', 'lighttree', 'HEAD^{tree}']);
    expect(await tagShow(repo, 'lighttree')).toMatchObject({
      object: tree,
      objectType: 'tree',
      peeled: tree,
    });
    await writeFile(join(tempDir, 'blob.txt'), 'blob\n');
    const blob = await run(['hash-object', '-w', join(tempDir, 'blob.txt')]);
    await run(['tag', 'lightblob', blob]);
    expect(await tagShow(repo, 'lightblob')).toMatchObject({
      object: blob,
      objectType: 'blob',
      peeled: blob,
    });
  });

  it('resolves to undefined for a missing tag, a tag directory and a non-tag name', async () => {
    await run(['tag', 'rel/1']);
    expect(await tagShow(repo, 'missing')).toBeUndefined();
    // refs/tags/rel is only a prefix of refs/tags/rel/1.
    expect(await tagShow(repo, 'rel')).toBeUndefined();
    expect((await tagShow(repo, 'rel/1'))?.annotated).toBe(false);
    // A branch or HEAD is not a tag.
    expect(await tagShow(repo, 'main')).toBeUndefined();
    expect(await tagShow(repo, 'HEAD')).toBeUndefined();
  });

  it('refuses a name that cannot be a tag before Git runs', async () => {
    await expect(tagShow(repo, 'v*')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tagShow(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('runs Git once', async () => {
    const trace = join(tempDir, 'trace');
    const traced = (await openRepo(
      { ...git, env: { ...git.env, GIT_TRACE: trace } },
      repo.workdir,
    )) as WorktreeRepo;
    await writeFile(trace, '');
    await tagShow(traced, 'v1');
    const commands = (await readFile(trace, 'utf8'))
      .split('\n')
      .filter((line) => /trace: (built-in|exec|run_command): git /.test(line));
    expect(commands).toHaveLength(1);
    expect(commands[0]).toContain('for-each-ref');
  });
});
