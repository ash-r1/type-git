/**
 * diffNoIndex against real Git: directory and file comparisons, renames, modes, the patch, and
 * the exit 1 Git also uses for a path it cannot read.
 */
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../../adapters/node/index.js';
import type { GitContext } from '../../core/context.js';
import { GitArgumentError, GitError } from '../../core/types.js';
import { diffNoIndex, parseNoIndexRaw } from './diff-no-index.js';

describe('diffNoIndex', () => {
  let tempDir: string;
  let git: GitContext;
  let a: string;
  let b: string;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-diff-no-index-'));
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    // Settings that would change the output if they were not overridden.
    await writeFile(join(tempDir, '.gitconfig'), '[diff]\n\trenames = copies\n\trelative = true\n');
    git = { runtime: createNodeAdapters(), env };
    a = join(tempDir, 'a');
    b = join(tempDir, 'b');
    await mkdir(join(a, 'sub'), { recursive: true });
    await mkdir(join(b, 'sub'), { recursive: true });
    await writeFile(join(a, 'changed'), 'one\n');
    await writeFile(join(b, 'changed'), 'two\n');
    await writeFile(join(a, 'same'), 'same\n');
    await writeFile(join(b, 'same'), 'same\n');
    await writeFile(join(a, 'sub', 'gone'), 'gone\n');
    await writeFile(join(b, 'sub', 'new'), 'new\n');
    const long = `${'line\n'.repeat(20)}`;
    await writeFile(join(a, 'moved'), long);
    await writeFile(join(b, 'renamed'), long);
    await writeFile(join(a, 'mode'), 'x\n');
    await writeFile(join(b, 'mode'), 'x\n');
    await chmod(join(b, 'mode'), 0o755);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('lists the files that differ below two directories', async () => {
    const result = await diffNoIndex(git, a, b);
    expect(result.different).toBe(true);
    expect(result.patch).toBeUndefined();
    const byPath = Object.fromEntries(result.files.map((f) => [f.path, f]));
    expect(byPath['changed']).toEqual({
      status: 'M',
      path: 'changed',
      oldMode: '100644',
      newMode: '100644',
    });
    expect(byPath['sub/gone']).toEqual({ status: 'D', path: 'sub/gone', oldMode: '100644' });
    expect(byPath['sub/new']).toEqual({ status: 'A', path: 'sub/new', newMode: '100644' });
    expect(byPath['moved']?.status).toBe('D');
    expect(byPath['renamed']?.status).toBe('A');
    if (process.platform !== 'win32') {
      expect(byPath['mode']).toEqual({
        status: 'M',
        path: 'mode',
        oldMode: '100644',
        newMode: '100755',
      });
    }
    expect(byPath['same']).toBeUndefined();
  });

  it('pairs renames when asked, and accepts trailing separators', async () => {
    expect((await diffNoIndex(git, `${a}//`, `${b}//`)).files.map((f) => f.path)).toContain(
      'changed',
    );
    const result = await diffNoIndex(git, `${a}/`, `${b}/`, { findRenames: 90 });
    expect(result.files.find((f) => f.status === 'R')).toEqual({
      status: 'R',
      path: 'renamed',
      oldPath: 'moved',
      similarity: 100,
      oldMode: '100644',
      newMode: '100644',
    });
  });

  it('reads paths by side when one directory holds the other', async () => {
    const outer = join(tempDir, 'outer');
    await mkdir(join(outer, 'build'), { recursive: true });
    await writeFile(join(outer, 'f'), 'f\n');
    await writeFile(join(outer, 'build', 'new'), 'n\n');
    const result = await diffNoIndex(git, outer, join(outer, 'build'));
    expect(result.files.map((f) => `${f.status} ${f.path}`).sort()).toEqual([
      'A new',
      'D build/new',
      'D f',
    ]);
  });

  it.skipIf(process.platform === 'win32')(
    'passes a trailing slash through, so a symlink to a directory is followed',
    async () => {
      const link = join(tempDir, 'link');
      await symlink(a, link);
      const result = await diffNoIndex(git, `${link}/`, b);
      expect(result.files.find((f) => f.path === 'changed')?.status).toBe('M');
      expect(result.files.some((f) => f.status === 'D' && f.path === link)).toBe(false);
    },
  );

  it('compares two files and returns the patch', async () => {
    const result = await diffNoIndex(git, join(a, 'changed'), join(b, 'changed'), {
      patch: true,
      context: 0,
    });
    expect(result.different).toBe(true);
    expect(result.files).toEqual([
      { status: 'M', path: join(a, 'changed'), oldMode: '100644', newMode: '100644' },
    ]);
    expect(result.patch).toMatch(/^diff --git /);
    expect(result.patch).toContain('-one\n+two\n');
  });

  it('compares bytes whatever core.autocrlf says', async () => {
    const lf = join(tempDir, 'lf.txt');
    const crlf = join(tempDir, 'crlf.txt');
    await writeFile(lf, 'a\nb\n');
    await writeFile(crlf, 'a\r\nb\r\n');
    const autocrlf = {
      ...git,
      env: { ...git.env, GIT_CONFIG_PARAMETERS: "'core.autocrlf=true'" },
    };
    expect((await diffNoIndex(autocrlf, lf, crlf)).different).toBe(true);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'throws for a file it cannot read, without patch too',
    async () => {
      const locked = join(tempDir, 'locked');
      await writeFile(locked, 'same\n');
      await chmod(locked, 0o000);
      try {
        await expect(diffNoIndex(git, join(a, 'same'), locked)).rejects.toBeInstanceOf(GitError);
      } finally {
        await chmod(locked, 0o644);
      }
    },
  );

  it('reports no difference for equal sides', async () => {
    expect(await diffNoIndex(git, join(a, 'same'), join(b, 'same'), { patch: true })).toEqual({
      different: false,
      files: [],
      patch: '',
    });
  });

  it('throws for a path Git cannot read, although Git exits 1 there too', async () => {
    await expect(
      diffNoIndex(git, join(a, 'same'), join(tempDir, 'missing')),
    ).rejects.toBeInstanceOf(GitError);
  });

  it('refuses arguments before Git runs', async () => {
    const refused: [string, string, object][] = [
      ['relative', b, {}],
      [a, '', {}],
      [a, b, { context: 3 }],
      [a, b, { text: true }],
      [a, b, { patch: true, context: -1 }],
      [a, b, { findRenames: 0 }],
      [a, b, { findRenames: 101 }],
    ];
    for (const [x, y, opts] of refused) {
      await expect(diffNoIndex(git, x, y, opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
  });

  it('parses names that hold newlines and colons', () => {
    const zero = '0'.repeat(40);
    const out = `:100644 100644 ${zero} ${zero} M\0/r/a/x\n:y\0`;
    expect(parseNoIndexRaw(out, ['/r/a', '/r/b']).files).toEqual([
      { status: 'M', path: 'x\n:y', oldMode: '100644', newMode: '100644' },
    ]);
    expect(() => parseNoIndexRaw(':bad\0x\0', ['/r/a', '/r/b'])).toThrow(GitError);
  });
});
