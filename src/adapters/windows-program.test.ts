/**
 * spawnProgram: the program name the Node and Bun adapters pass to the spawn.
 */

import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NodeExecAdapter } from './node/exec.js';
import { searchPathEntries, spawnProgram, windowsChildEnv } from './windows-program.js';

describe('spawnProgram', () => {
  it('leaves the name unchanged on other platforms', () => {
    expect(spawnProgram('git', [], { PATH: '' }, '/repo', 'linux')).toBe('git');
    expect(spawnProgram('git', [], { PATH: '' }, undefined, 'darwin')).toBe('git');
  });

  it('leaves a name with a directory or drive unchanged on Windows', () => {
    for (const name of ['.\\tools\\git', './tools/git', 'C:\\Git\\cmd\\git.exe', 'C:git']) {
      expect(spawnProgram(name, [], { PATH: '' }, 'C:\\repo', 'win32')).toBe(name);
    }
  });

  it('throws ENOENT on Windows when the name is on no PATH entry', () => {
    let error: unknown;
    try {
      spawnProgram('type-git-no-such-program', ['--version'], { PATH: ';' }, 'C:\\r', 'win32');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: 'ENOENT', path: 'type-git-no-such-program' });
  });
});

describe('searchPathEntries', () => {
  it('splits on semicolons outside quotes and removes one quote at each end', () => {
    expect(searchPathEntries('C:\\a;;"C:\\b;c";\'C:\\d\';rel;')).toEqual([
      'C:\\a',
      'C:\\b;c',
      'C:\\d',
      'rel',
    ]);
  });

  it('leaves out entries that are empty, also once their quotes are removed', () => {
    expect(searchPathEntries('')).toEqual([]);
    expect(searchPathEntries(';"";\'\';C:\\x')).toEqual(['C:\\x']);
  });

  it('reads an unterminated quote to the end', () => {
    expect(searchPathEntries('"C:\\a;b')).toEqual(['C:\\a;b']);
  });
});

describe('windowsChildEnv', () => {
  it('keeps the first key in sorting order of each case-insensitive group on Windows', () => {
    expect(windowsChildEnv({ Path: 'a', PATH: 'b', HOME: 'h' }, 'win32')).toEqual({
      HOME: 'h',
      PATH: 'b',
    });
  });

  it('leaves the environment unchanged on other platforms', () => {
    const env = { Path: 'a', PATH: 'b' };
    expect(windowsChildEnv(env, 'linux')).toBe(env);
  });
});

describe.skipIf(process.platform !== 'win32')('spawnProgram on Windows', () => {
  let dir: string;
  let standIn: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'type-git-spawn-program-'));
    standIn = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'hostname.exe');
    for (const sub of ['cwd', 'first', 'second', 'cwd\\rel']) {
      await mkdir(join(dir, sub), { recursive: true });
    }
    await copyFile(standIn, join(dir, 'cwd', 'tool.exe'));
    await copyFile(standIn, join(dir, 'second', 'tool.exe'));
    await copyFile(standIn, join(dir, 'cwd', 'rel', 'other.exe'));
  });

  afterAll(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('takes the PATH entry, not the working directory', () => {
    const env = { PATH: `${join(dir, 'first')};${join(dir, 'second')}` };
    expect(spawnProgram('tool', [], env, join(dir, 'cwd'))).toBe(join(dir, 'second', 'tool.exe'));
    expect(spawnProgram('tool.exe', [], env, join(dir, 'cwd'))).toBe(
      join(dir, 'second', 'tool.exe'),
    );
  });

  it('reads quoted entries and resolves relative entries against the working directory', () => {
    const env = { Path: `"${join(dir, 'second')}";rel` };
    expect(spawnProgram('tool', [], env, join(dir, 'cwd'))).toBe(join(dir, 'second', 'tool.exe'));
    expect(spawnProgram('other', [], env, join(dir, 'cwd'))).toBe(
      join(dir, 'cwd', 'rel', 'other.exe'),
    );
  });

  it('uses the variant that sorts first when PATH has several', () => {
    const env = { Path: join(dir, 'first'), PATH: join(dir, 'second') };
    expect(spawnProgram('tool', [], env, join(dir, 'cwd'))).toBe(join(dir, 'second', 'tool.exe'));
  });

  it('throws ENOENT instead of using a file in the working directory', () => {
    expect(() => spawnProgram('tool', [], { PATH: join(dir, 'first') }, join(dir, 'cwd'))).toThrow(
      /ENOENT/,
    );
  });

  it('fails every Node adapter entry point when the name is not on PATH', async () => {
    const adapter = new NodeExecAdapter();
    const options = {
      argv: ['tool', '--version'],
      env: { PATH: join(dir, 'first') },
      inheritEnv: false,
      cwd: join(dir, 'cwd'),
    };
    await expect(adapter.spawn(options)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(adapter.spawnBytes(options)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(adapter.spawnStreaming(options).wait()).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
