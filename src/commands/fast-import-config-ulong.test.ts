import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command } from '../strict/index.js';
import { commandArguments } from './build.js';

const fixture = readJsonFixture<
  typeof import('../../test/fixtures/fast-import-config-ulong-native.json')
>('fast-import-config-ulong-native.json');

let root: string;
let repo: WorktreeRepo;
let env: Record<string, string>;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'type-git-config-ulong-'));
  env = {
    ...Object.fromEntries(
      Object.entries(processEnv()).filter(([key]) => !key.toUpperCase().startsWith('GIT_')),
    ),
    HOME: root,
    XDG_CONFIG_HOME: root,
    GIT_CONFIG_GLOBAL: join(root, 'no-config'),
    GIT_CONFIG_NOSYSTEM: '1',
    LC_ALL: 'C',
  };
  repo = await tg.init(createContext({ inheritEnv: false, env }), join(root, 'repo'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});
it.for(fixture.cases)('matches native $flag ($valueKind: $valueText)', async (row) => {
  const value =
    row.valueKind === 'number'
      ? Number(row.valueText)
      : row.valueKind === 'bigint'
        ? BigInt(row.valueText)
        : row.valueText;
  const words = ['fast-import', '--quiet', `${row.flag}=${String(value)}`];
  const tokens = [['--quiet'], [row.flag, value]];
  const native = spawnSync('git', ['-C', repo.workdir, ...words], {
    env,
    input: 'done\n',
    encoding: 'utf8',
    timeout: 10000,
  });
  expect(native.error).toBeUndefined();
  expect(native.signal).toBeNull();
  expect(native.status).not.toBeNull();
  // The fixture is pinned LP64 modern evidence; selected source, libc and ABI may differ.
  const selectedDependent =
    /^[ \t\r\n\v\f]*[-+]?0[bB]/.test(String(value)) ||
    /^[ \t\r\n\v\f]*-/.test(String(value)) ||
    ['18446744073709551615', '4294967296', '9007199254740992', '0xffffffffffffffff'].includes(
      String(value),
    );
  if (!selectedDependent) {
    expect(native.status, native.stderr).toBe(row.nativeExit);
  }
  const build = () => commandArguments('fast-import', tokens, true);
  if (native.status !== 0) {
    await expect(
      command(repo, 'fast-import', tokens as never, { stdin: 'done\n' }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    if (!selectedDependent) {
      expect(build).toThrow(GitArgumentError);
    }
  } else {
    const actual = await command(repo, 'fast-import', tokens as never, { stdin: 'done\n' });
    expect(actual.exitCode).toBe(0);
    if (!selectedDependent) {
      expect(build()).toEqual(words);
    }
  }
});

it('validates reached callbacks before overwrite/help and keeps representation guards', async () => {
  for (const flag of ['--max-pack-size', '--big-file-threshold']) {
    for (const suffix of [[[flag, '1k']], [['-h']]]) {
      const tokens = [[flag, '1kb'], ...suffix];
      const native = spawnSync(
        'git',
        [
          '-C',
          repo.workdir,
          'fast-import',
          `${flag}=1kb`,
          ...suffix.map(([key, value]) => (value === undefined ? key! : `${key}=${value}`)),
        ],
        { env, input: 'done\n', encoding: 'utf8', timeout: 10000 },
      );
      expect(native.error).toBeUndefined();
      expect(native.signal).toBeNull();
      expect(native.status).toBe(128);
      await expect(
        command(repo, 'fast-import', tokens as never, { stdin: 'done\n' }),
      ).rejects.toBeInstanceOf(GitArgumentError);
    }
    expect(() => commandArguments('fast-import', [['-h'], [flag, '1\0']], true)).toThrow(
      GitArgumentError,
    );
  }
});
it('applies the selected unsigned-long width without imposing safe-integer bounds', () => {
  for (const flag of ['--max-pack-size', '--big-file-threshold']) {
    expect(() =>
      commandArguments('fast-import', [[flag, 4294967296]], true, { longBits: 32, sizeTBits: 64 }),
    ).toThrow(GitArgumentError);
    expect(
      commandArguments('fast-import', [[flag, 9007199254740992]], true, {
        longBits: 64,
        sizeTBits: 64,
      }),
    ).toEqual(['fast-import', `${flag}=9007199254740992`]);
  }
});
