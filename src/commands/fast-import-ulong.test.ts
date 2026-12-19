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

const fixture = readJsonFixture<typeof import('../../test/fixtures/fast-import-ulong-native.json')>(
  'fast-import-ulong-native.json',
);

let root: string;
let repo: WorktreeRepo;
let env: Record<string, string>;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'type-git-import-ulong-'));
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
  const binaryPrefix = /^[ \t\r\n\v\f]*\+?0[bB][01]+$/.test(String(value));
  if (row.nativeExit === 0 && binaryPrefix && native.status !== 0) {
    // A non-C23 runtime can reject this portable grammar arm; preserve its actual failure.
    expect(native.status).toBe(128);
    expect(native.stderr).toContain('non-negative integer');
  } else {
    expect(native.status, native.stderr).toBe(row.nativeExit);
  }
  const build = () => commandArguments('fast-import', tokens, true);
  if (row.nativeExit !== 0) {
    expect(build).toThrow(GitArgumentError);
    await expect(
      command(repo, 'fast-import', tokens as never, { stdin: 'done\n' }),
    ).rejects.toBeInstanceOf(GitArgumentError);
  } else {
    expect(build()).toEqual(words);
    const actual = await command(repo, 'fast-import', tokens as never, { stdin: 'done\n' });
    expect(actual.exitCode).toBe(native.status);
  }
});
it('rejects a reached invalid value before overwrite/help and preserves NUL guards', () => {
  for (const flag of ['--active-branches', '--depth', '--cat-blob-fd']) {
    const native = spawnSync(
      'git',
      ['-C', repo.workdir, 'fast-import', `${flag}=bad`, `${flag}=1`, '-h'],
      { env, input: 'done\n', encoding: 'utf8', timeout: 10000 },
    );
    expect(native.error).toBeUndefined();
    expect(native.signal).toBeNull();
    expect(native.status).toBe(128);
    expect(() => commandArguments('fast-import', [[flag, 'bad'], [flag, 1], ['-h']], true)).toThrow(
      GitArgumentError,
    );
    expect(() => commandArguments('fast-import', [['-h'], [flag, '1\0']], true)).toThrow(
      GitArgumentError,
    );
  }
});
