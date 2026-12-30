/**
 * File names that are not valid UTF-8, against real Git: the functions that return file names
 * give such a name in Git's C-quoted form (`"caf\351.txt"`), as `clean()` does, and every other
 * name (UTF-8, spaces, tabs, newlines, quotes, renames) as it is.
 *
 * Linux only: APFS refuses such names, and Windows stores names as UTF-16.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';

const IDENTITY: Record<string, string> = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

const name = (...parts: (string | number[])[]): Buffer =>
  Buffer.concat(
    parts.map((part) => (typeof part === 'string' ? Buffer.from(part) : Buffer.from(part))),
  );

// Latin-1 "café.txt", Shift_JIS "日本.txt" (renamed) and an untracked name with 0xff.
const CAFE = name('caf', [0xe9], '.txt');
const SJIS = name([0x93, 0xfa, 0x96, 0x7b], '.txt');
const MOVED = name('moved-', [0x93, 0xfa], '.txt');
const UNTRACKED = name('unt', [0xff], '.txt');
const Q_CAFE = '"caf\\351.txt"';
const Q_SJIS = '"\\223\\372\\226{.txt"';
const Q_MOVED = '"moved-\\223\\372.txt"';
const Q_UNTRACKED = '"unt\\377.txt"';
// Names that are valid UTF-8 come back as they are.
const PLAIN = [
  'ü.txt',
  'a b.txt',
  'tab\there.txt',
  'new\nline.txt',
  'quo"te.txt',
  'back\\slash.txt',
];

describe.skipIf(process.platform !== 'linux')('file names that are not valid UTF-8', () => {
  let git: GitContext;
  let tempDir: string;
  let repo: WorktreeRepo;
  const at = (file: Buffer | string): Buffer =>
    Buffer.concat([Buffer.from(`${repo.workdir}/`), Buffer.from(file)]);

  beforeAll(async () => {
    git = { runtime: createNodeAdapters(), env: IDENTITY };
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-non-utf8-'));
    repo = (await tg.init(git, join(tempDir, 'work'))) as WorktreeRepo;
    await tg.raw(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main'], { throwOnNonZero: true });
    for (const file of [CAFE, SJIS, ...PLAIN]) {
      await writeFile(at(file), `one\n${String(file)}\n`);
    }
    await tg.add(repo, '.');
    await tg.commit(repo, { message: 'base' });
    // Renames in the index: a name that is not UTF-8 and one with a space.
    await rename(at(SJIS), at(MOVED));
    await rename(at('a b.txt'), at('c d.txt'));
    await tg.add(repo, '.');
    await writeFile(at(CAFE), 'changed\n');
    await writeFile(at(UNTRACKED), 'untracked\n');
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('status', async () => {
    const { entries } = await tg.status(repo);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    expect(byPath.get(Q_CAFE)).toMatchObject({ index: '.', workdir: 'M' });
    expect(byPath.get(Q_UNTRACKED)).toMatchObject({ index: '?', workdir: '?' });
    expect(byPath.get(Q_MOVED)).toMatchObject({ index: 'R', originalPath: Q_SJIS });
    expect(byPath.get('c d.txt')).toMatchObject({ index: 'R', originalPath: 'a b.txt' });
    expect(JSON.stringify(entries)).not.toContain('\uFFFD');
  });

  it('diff with nameOnly and nameStatus', async () => {
    expect(await tg.diff(repo, undefined, { nameOnly: true })).toEqual([Q_CAFE]);
    const { files } = (await tg.diff(repo, undefined, { staged: true, nameStatus: true })) as {
      files: tg.DiffEntry[];
    };
    expect(files).toContainEqual(
      expect.objectContaining({ status: 'R', path: Q_MOVED, oldPath: Q_SJIS }),
    );
    expect(files).toContainEqual(
      expect.objectContaining({ status: 'R', path: 'c d.txt', oldPath: 'a b.txt' }),
    );
  });

  it('lsFiles and lsTree', async () => {
    const tracked = (await tg.lsFiles(repo)).map((entry) => entry.path);
    expect(tracked).toEqual(
      expect.arrayContaining([
        Q_CAFE,
        Q_MOVED,
        'c d.txt',
        ...PLAIN.slice(1).filter((p) => p !== 'a b.txt'),
        'ü.txt',
      ]),
    );
    expect((await tg.lsFiles(repo, { others: true })).map((entry) => entry.path)).toEqual([
      Q_UNTRACKED,
    ]);
    const tree = await tg.lsTree(repo, 'HEAD', { nameOnly: true });
    expect(tree).toEqual(expect.arrayContaining([Q_CAFE, Q_SJIS, ...PLAIN]));
    const entries = await tg.lsTree(repo, 'HEAD');
    expect(entries.map((entry) => entry.path)).toEqual(tree);
  });

  it('grep and grepFiles', async () => {
    const { matches } = await tg.grep(repo, 'one', { cached: true });
    const paths = matches.map((match) => match.path);
    expect(paths).toEqual(
      expect.arrayContaining([Q_MOVED, ...PLAIN.filter((p) => p !== 'a b.txt')]),
    );
    // The text of a line keeps reading as before.
    expect(matches.find((match) => match.path === Q_MOVED)?.content).toBe('one');
    expect((await tg.grepFiles(repo, 'one', { revs: ['HEAD'] })).map((file) => file.path)).toEqual(
      expect.arrayContaining([Q_CAFE, Q_SJIS, ...PLAIN]),
    );
  });

  it('stashShow', async () => {
    await tg.stashPush(repo);
    try {
      const entries = await tg.stashShow(repo);
      expect(entries).toContainEqual(expect.objectContaining({ status: 'M', path: Q_CAFE }));
      expect(entries).toContainEqual(
        expect.objectContaining({ status: 'R', path: Q_MOVED, oldPath: Q_SJIS }),
      );
    } finally {
      await tg.stashPop(repo, { reinstateIndex: true });
    }
  });

  it('blame follows a rename from such a name', async () => {
    const other = (await tg.init(git, join(tempDir, 'blame'))) as WorktreeRepo;
    const file = (part: Buffer | string): Buffer =>
      Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(part)]);
    await writeFile(file(CAFE), 'line one\nline two\nline three\n');
    await tg.add(other, '.');
    await tg.commit(other, { message: 'base' });
    await rename(file(CAFE), file('now.txt'));
    await tg.add(other, '.');
    await tg.commit(other, { message: 'rename' });
    const { lines } = await tg.blame(other, 'now.txt');
    expect(lines.map((line) => line.path)).toEqual([Q_CAFE, Q_CAFE, Q_CAFE]);
  });

  it('logFiles lists such a name, also across a rename', async () => {
    const other = (await tg.init(git, join(tempDir, 'log-files'))) as WorktreeRepo;
    const file = (part: Buffer | string): Buffer =>
      Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(part)]);
    await writeFile(file(CAFE), 'line one\nline two\nline three\n');
    await tg.add(other, '.');
    await tg.commit(other, { message: `base ${String(CAFE)}` });
    await rename(file(CAFE), file(SJIS));
    await tg.add(other, '.');
    await tg.commit(other, { message: 'rename' });
    const commits = await tg.logFiles(other, { detectRenames: true });
    expect(commits.map((commit) => commit.files)).toEqual([
      [{ status: 'R', path: Q_SJIS, oldPath: Q_CAFE, similarity: 100 }],
      [{ status: 'A', path: Q_CAFE }],
    ]);
    // The commit fields read as text, as log() reads them.
    expect(commits[1]!.subject).toBe((await tg.log(other))[1]!.subject);
  });

  it('diffEx pairs the line counts with such a name', async () => {
    const { files } = await tg.diffEx(repo, undefined, { staged: true });
    expect(files).toContainEqual(
      expect.objectContaining({ status: 'R', path: Q_MOVED, oldPath: Q_SJIS, additions: 0 }),
    );
    expect(await tg.diffEx(repo)).toEqual({
      files: [{ status: 'M', path: Q_CAFE, additions: 1, deletions: 2 }],
    });
  });

  it('diffEx with a valid name that looks quoted', async () => {
    const other = (await tg.init(git, join(tempDir, 'looks-quoted'))) as WorktreeRepo;
    const literal = '"caf\\351.txt"';
    for (const file of [literal, CAFE, 'z.txt']) {
      await writeFile(Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(file)]), 'a\n');
    }
    await tg.add(other, '.');
    await tg.commit(other, { message: 'base' });
    const changes: [string | Buffer, string][] = [
      [literal, 'b\nc\n'],
      [CAFE, 'b\nc\nd\n'],
      ['z.txt', 'b\n'],
    ];
    for (const [file, content] of changes) {
      await writeFile(
        Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(file)]),
        content,
      );
    }
    // The literal name and the Latin-1 one both come back as "caf\351.txt" (see the README).
    expect((await tg.diffEx(other)).files.map((file) => [file.path, file.additions])).toEqual([
      [literal, 2],
      [Q_CAFE, 3],
      ['z.txt', 1],
    ]);
  });

  it('diffEx pairs the counts by bytes when ignoreWhitespace drops a numstat record', async () => {
    const other = (await tg.init(git, join(tempDir, 'looks-quoted-w'))) as WorktreeRepo;
    const literal = '"caf\\351.txt"';
    for (const file of [literal, CAFE]) {
      await writeFile(Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(file)]), 'a\n');
    }
    await tg.add(other, '.');
    await tg.commit(other, { message: 'base' });
    // A whitespace-only change to the literal name, which some Git versions list in --name-status
    // but not in --numstat with -w; the Latin-1 name, which quotes the same, gets real lines.
    await writeFile(
      Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(literal)]),
      'a \n',
    );
    await writeFile(Buffer.concat([Buffer.from(`${other.workdir}/`), Buffer.from(CAFE)]), 'b\nc\n');
    const files = (await tg.diffEx(other, undefined, { ignoreWhitespace: true })).files;
    // Both names come back as "caf\351.txt"; the literal one sorts first.
    const counts = files.map((file) => [file.path, file.additions, file.deletions]);
    expect(counts).toEqual(
      counts.length === 2
        ? [
            [Q_CAFE, 0, 0],
            [Q_CAFE, 2, 1],
          ]
        : [[Q_CAFE, 2, 1]],
    );
  });

  it('diffNoIndex', async () => {
    const left = join(tempDir, 'left');
    const right = join(tempDir, 'right');
    await tg.raw(git, ['init', '-q', left], { throwOnNonZero: true });
    await rm(join(left, '.git'), { recursive: true });
    await tg.raw(git, ['init', '-q', right], { throwOnNonZero: true });
    await rm(join(right, '.git'), { recursive: true });
    await writeFile(Buffer.concat([Buffer.from(`${left}/`), CAFE]), 'a\n');
    await writeFile(Buffer.concat([Buffer.from(`${right}/`), CAFE]), 'b\n');
    await writeFile(join(right, 'ü.txt'), 'c\n');
    const { files } = await tg.diffNoIndex(git, left, right);
    expect(files.map((file) => [file.status, file.path])).toEqual([
      ['M', Q_CAFE],
      ['A', 'ü.txt'],
    ]);
  });

  it('mergeEx lists such a conflicted name', async () => {
    const other = (await tg.init(git, join(tempDir, 'merge'))) as WorktreeRepo;
    await tg.raw(other, ['symbolic-ref', 'HEAD', 'refs/heads/main'], { throwOnNonZero: true });
    const file = Buffer.concat([Buffer.from(`${other.workdir}/`), CAFE]);
    await writeFile(file, 'base\n');
    await tg.add(other, '.');
    await tg.commit(other, { message: 'base' });
    await tg.raw(other, ['switch', '-q', '-c', 'side'], { throwOnNonZero: true });
    await writeFile(file, 'side\n');
    await tg.commit(other, { message: 'side', all: true });
    await tg.raw(other, ['switch', '-q', 'main'], { throwOnNonZero: true });
    await writeFile(file, 'main\n');
    await tg.commit(other, { message: 'main', all: true });
    expect(await tg.mergeEx(other, 'side')).toEqual({ success: false, conflicts: [Q_CAFE] });
  });

  it('worktreeList', async () => {
    const dir = Buffer.concat([Buffer.from(`${tempDir}/wt-`), CAFE.subarray(0, 4)]);
    // Arguments reach Git as UTF-8, so the worktree is added elsewhere and moved.
    await tg.raw(repo, ['worktree', 'add', '-q', '--detach', `${tempDir}/wt-tmp`], {
      throwOnNonZero: true,
    });
    await rename(`${tempDir}/wt-tmp`, dir);
    // Point the worktree's record at its new directory, as `git worktree repair <dir>` would.
    await writeFile(
      join(repo.workdir, '.git', 'worktrees', 'wt-tmp', 'gitdir'),
      Buffer.concat([dir, Buffer.from('/.git\n')]),
    );
    const listed = (await tg.worktreeList(repo)).map((worktree) => worktree.path);
    expect(listed).toContain(`"${tempDir}/wt-caf\\351"`);
  });

  it('worktreeList with a newline in the path', async () => {
    // Git 2.36 and later have -z; without it every Git prints the path's bytes as they are.
    const dir = `${tempDir}/wt-new\nline`;
    await tg.raw(repo, ['worktree', 'add', '-q', '--detach', dir], { throwOnNonZero: true });
    await tg.raw(repo, ['worktree', 'lock', '--reason', 'why\nnot', dir], { throwOnNonZero: true });
    // A line in the path that looks like Git's own HEAD line, but with no object name.
    const tricky = `${tempDir}/wt-head\nHEAD 1234`;
    await tg.raw(repo, ['worktree', 'add', '-q', '--detach', tricky], { throwOnNonZero: true });
    expect((await tg.worktreeList(repo)).map((worktree) => worktree.path)).toContain(tricky);
    await tg.raw(repo, ['worktree', 'remove', '--force', tricky], { throwOnNonZero: true });
    // Git 2.31 and later also print the lock, with the reason quoted.
    const paths = (await tg.worktreeList(repo)).map((worktree) => worktree.path);
    expect(paths).toContain(dir);
    expect(paths.filter((path) => path.startsWith(`${tempDir}/wt-new`))).toEqual([dir]);
    await tg.raw(repo, ['worktree', 'remove', '--force', '--force', dir], { throwOnNonZero: true });
  });

  it('submoduleList', async () => {
    const top = (await tg.init(git, join(tempDir, 'top'))) as WorktreeRepo;
    await tg.commit(top, { message: 'top', allowEmpty: true });
    const head = (await tg.raw(top, ['rev-parse', 'HEAD'], { throwOnNonZero: true })).stdout.trim();
    // Arguments reach Git as UTF-8, so the gitlink with a name that is not goes in through stdin.
    execFileSync('git', ['-C', top.workdir, 'update-index', '--index-info'], {
      input: Buffer.concat([Buffer.from(`160000 ${head}\t`), CAFE, Buffer.from('\n')]),
    });
    await writeFile(
      join(top.workdir, '.gitmodules'),
      Buffer.concat([
        Buffer.from('[submodule "s"]\n\tpath = '),
        CAFE,
        Buffer.from('\n\turl = ./s\n'),
      ]),
    );
    expect(await tg.submoduleList(top)).toEqual([
      { state: 'uninitialized', commit: head, pathAndDescribe: Q_CAFE },
    ]);
  });

  it('clean, as before', async () => {
    expect(await tg.clean(repo, { dryRun: true })).toEqual([Q_UNTRACKED]);
  });
});

const HAS_GIT_LFS = (() => {
  try {
    execFileSync('git', ['lfs', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(process.platform !== 'linux' || !HAS_GIT_LFS)('lfsStatus names', () => {
  let tempDir: string;

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('decodes the quoted names Git LFS reports and keeps a name that is not UTF-8 quoted', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-lfs-names-'));
    const git: GitContext = {
      runtime: createNodeAdapters(),
      // core.quotePath=false would leave the names unquoted for Git LFS, which then drops the
      // bytes that are not UTF-8; lfsStatus turns it back on.
      env: {
        ...IDENTITY,
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'core.quotePath',
        GIT_CONFIG_VALUE_0: 'false',
      },
    };
    const repo = (await tg.init(git, join(tempDir, 'work'))) as WorktreeRepo;
    await tg.raw(repo, ['lfs', 'install', '--local'], { throwOnNonZero: true });
    await writeFile(
      join(repo.workdir, '.gitattributes'),
      '*.bin filter=lfs diff=lfs merge=lfs -text\n',
    );
    await writeFile(join(repo.workdir, 'café.bin'), 'a');
    await tg.add(repo, '.');
    await tg.commit(repo, { message: 'base' });
    await tg.raw(repo, ['mv', 'café.bin', 'mo vé.bin'], { throwOnNonZero: true });
    await writeFile(
      Buffer.concat([Buffer.from(`${repo.workdir}/`), Buffer.from('new\xe9.bin', 'latin1')]),
      'b',
    );
    await tg.add(repo, '.');
    const files = (await tg.lfsStatus(repo)).files.map((file) => ({
      name: file.name,
      from: file.from,
      status: file.status,
    }));
    expect(files).toEqual(
      expect.arrayContaining([
        { name: 'mo vé.bin', from: 'café.bin', status: 'R' },
        { name: '"new\\351.bin"', from: undefined, status: 'A' },
      ]),
    );
  });
});
