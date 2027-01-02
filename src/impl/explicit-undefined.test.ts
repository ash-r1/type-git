/**
 * Context, open and execution options given as `undefined` behave as options not given.
 *
 * The option types accept an explicit `undefined` (`?: T | undefined`) for callers that use
 * `exactOptionalPropertyTypes`, so the runtime must not tell `{ key: undefined }` from `{}`. Each
 * case runs real Git through a recording adapter and compares every spawned argv, environment
 * and stdin with the same call without the key. The option keys of the convenience functions of
 * the priority commands are compared in `light-strict-sync.test.ts`.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';

type Spawned = { argv: string[]; env: Record<string, string> | undefined; stdin: unknown };

function recording(spawned: Spawned[]): RuntimeAdapters {
  const real = createNodeAdapters();
  const record = (options: SpawnOptions): void => {
    spawned.push({ argv: [...options.argv], env: options.env, stdin: options.stdin });
  };
  return {
    ...real,
    exec: {
      ...real.exec,
      getCapabilities: () => real.exec.getCapabilities(),
      spawn: (options, handlers) => {
        record(options);
        return real.exec.spawn(options, handlers);
      },
      ...(real.exec.spawnStreaming
        ? {
            spawnStreaming: (options: SpawnOptions) => {
              record(options);
              return real.exec.spawnStreaming!(options);
            },
          }
        : {}),
    },
  };
}

describe('options given as undefined', () => {
  let tempDir: string;
  let workdir: string;
  let env: Record<string, string>;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-explicit-undefined-'));
    env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(join(tempDir, '.gitconfig'), '[user]\n\tname = T\n\temail = t@example.com\n');
    const git: GitContext = { runtime: createNodeAdapters(), env };
    const repo = await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' });
    workdir = (repo as tg.WorktreeRepo).workdir;
    await writeFile(join(workdir, 'f'), 'one\n');
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function run(
    context: Record<string, unknown>,
    open: Record<string, unknown>,
    exec: Record<string, unknown>,
  ): Promise<unknown> {
    const spawned: Spawned[] = [];
    const ctx = { runtime: recording(spawned), env, ...context } as GitContext;
    let error: string | undefined;
    try {
      const repo = await tg.openRepo(ctx, workdir, open);
      await tg.raw(repo, ['status', '--porcelain'], exec);
      await tg.raw(ctx, ['version'], exec);
      await tg.status(repo, exec);
    } catch (caught) {
      error = String(caught);
    }
    return { spawned, error };
  }

  it('runs the baseline calls without an error', async () => {
    const baseline = (await run({}, {}, {})) as { spawned: Spawned[]; error?: string };
    expect(baseline.error).toBeUndefined();
    expect(baseline.spawned.length).toBeGreaterThan(0);
  });

  const CONTEXT_KEYS = [
    'companionBinaries',
    'gitBinary',
    'inheritEnv',
    'localizedMessages',
    'pathPrefix',
    'home',
    'credential',
    'audit',
    'configOverrides',
  ];
  const OPEN_KEYS = [
    'home',
    'ignoreSystemConfig',
    'literalPathspecs',
    'credentialHelper',
    'env',
    'inheritEnv',
    'localizedMessages',
    'pathPrefix',
    'credential',
    'lfs',
    'untrusted',
    'probeBare',
  ];
  const EXEC_KEYS = ['signal', 'onProgress', 'onLfsProgress', 'stdin', 'failOnStdinError', 'env'];

  it.each(CONTEXT_KEYS)('context %s', async (key) => {
    expect(await run({ [key]: undefined }, {}, {})).toEqual(await run({}, {}, {}));
  });
  it.each(OPEN_KEYS)('openRepo %s', async (key) => {
    expect(await run({}, { [key]: undefined }, {})).toEqual(await run({}, {}, {}));
  });
  it.each(EXEC_KEYS)('exec %s', async (key) => {
    expect(await run({}, {}, { [key]: undefined })).toEqual(await run({}, {}, {}));
  });
  it.each([
    [
      'credential fields',
      {
        credential: {
          helper: 'store',
          helperPath: undefined,
          provider: undefined,
          username: undefined,
          password: undefined,
          token: undefined,
          url: undefined,
          fallback: undefined,
          onAuthFailure: undefined,
          configuredHelpers: undefined,
        },
      },
      { credential: { helper: 'store' } },
    ],
    ['audit fields', { audit: { onAudit: undefined, onTrace: undefined } }, { audit: {} }],
    [
      'inheritEnv fields',
      { inheritEnv: { add: undefined, remove: ['LANG'] } },
      { inheritEnv: { remove: ['LANG'] } },
    ],
  ])('context %s', async (_name, given, expected) => {
    expect(await run(given, {}, {})).toEqual(await run(expected, {}, {}));
  });
  it('openRepo lfs fields', async () => {
    expect(await run({}, { lfs: { skipSmudge: true, skipDownload: undefined } }, {})).toEqual(
      await run({}, { lfs: { skipSmudge: true } }, {}),
    );
  });
  it('clone config values', async () => {
    const spawned: Spawned[] = [];
    const ctx = { runtime: recording(spawned), env } as GitContext;
    const source = workdir;
    await tg.clone(ctx, source, join(tempDir, 'a'), { config: { 'core.autocrlf': undefined } });
    await tg.clone(ctx, source, join(tempDir, 'b'), { config: {} });
    const words = spawned.map((s) => s.argv.map((w) => w.replace(/[ab]$/, 'X')));
    expect(words.slice(words.length / 2)).toEqual(words.slice(0, words.length / 2));
  });
  it('context env', async () => {
    const spawned: Spawned[] = [];
    const without = { runtime: recording(spawned) } as GitContext;
    const withUndefined = { runtime: recording(spawned), env: undefined } as GitContext;
    await tg.raw(without, ['version']);
    await tg.raw(withUndefined, ['version']);
    expect(spawned[1]).toEqual(spawned[0]);
  });
});
