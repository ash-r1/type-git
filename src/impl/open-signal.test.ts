/**
 * openRepo, openBareRepo and openAnyRepo take a `signal` that applies while the repository is
 * opened: every Git process of the open gets it, an aborted signal stops the open with
 * `GitError` kind `Aborted`, and the handle does not keep it.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import { GitError } from '../core/types.js';

type Open = 'openRepo' | 'openBareRepo' | 'openAnyRepo';

describe('the signal of openRepo, openBareRepo and openAnyRepo', () => {
  let base: string;
  let worktree: string;
  let bare: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'type-git-open-signal-'));
    worktree = join(base, 'repo');
    bare = join(base, 'bare.git');
    execFileSync('git', ['init', '-q', worktree]);
    execFileSync('git', ['init', '-q', '--bare', bare]);
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  /** A Node runtime that records the signal of each spawn, runs `before` first and `after` last. */
  function recording(
    signals: (AbortSignal | undefined)[],
    before?: () => void,
    after?: () => void,
  ): RuntimeAdapters {
    const real = createNodeAdapters();
    return {
      ...real,
      exec: {
        ...real.exec,
        getCapabilities: () => real.exec.getCapabilities(),
        spawn: (options: SpawnOptions, handlers) => {
          signals.push(options.signal);
          before?.();
          return real.exec.spawn(options, handlers).then((result) => {
            after?.();
            return result;
          });
        },
      },
    };
  }

  const UNTRUSTED = {
    openRepo: 'openUntrustedRepo',
    openBareRepo: 'openUntrustedBareRepo',
    openAnyRepo: 'openUntrustedAnyRepo',
  } as const;
  const cases: [Open, () => string, boolean][] = [
    ['openRepo', () => worktree, false],
    ['openBareRepo', () => bare, false],
    ['openAnyRepo', () => worktree, false],
    ['openRepo', () => worktree, true],
    ['openBareRepo', () => bare, true],
  ];

  for (const [name, path, untrusted] of cases) {
    it.skipIf(untrusted && !gitAtLeast(2, 38))(
      `${name}${untrusted ? ' (untrusted)' : ''} hands the signal to each Git process`,
      async () => {
        const signals: (AbortSignal | undefined)[] = [];
        const ctx: GitContext = { runtime: recording(signals) };
        const controller = new AbortController();
        const open = untrusted ? tg[UNTRUSTED[name]] : tg[name];
        const repo = await open(ctx, path(), { signal: controller.signal });
        expect(signals.length).toBeGreaterThan(0);
        controller.abort();
        expect(signals.map((signal) => signal?.aborted)).toEqual(signals.map(() => true));

        // The handle does not keep the signal: later calls run although it is aborted.
        signals.length = 0;
        await tg.revParse(repo, 'HEAD').catch(() => undefined);
        expect(signals.length).toBeGreaterThan(0);
        expect(signals.some((signal) => signal?.aborted)).toBe(false);
      },
    );
  }

  it('starts no process with a signal that is already aborted', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const ctx: GitContext = { runtime: recording(signals) };
    for (const name of ['openRepo', 'openBareRepo', 'openAnyRepo'] as const) {
      const error = await tg[name](ctx, name === 'openBareRepo' ? bare : worktree, {
        signal: AbortSignal.abort(),
      }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).kind).toBe('Aborted');
    }
    expect(signals).toEqual([]);
  });

  it('stops the open when the signal aborts while Git runs', async () => {
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const ctx: GitContext = { runtime: recording(signals, () => controller.abort()) };
    const error = await tg
      .openRepo(ctx, worktree, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    expect(signals).toHaveLength(1);
  });

  it('stops the open when the signal aborts after the last Git process', async () => {
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const ctx: GitContext = {
      runtime: recording(signals, undefined, () => controller.abort()),
    };
    const error = await tg
      .openRepo(ctx, worktree, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
  });

  it('reports the abort, not the refusal, when the signal aborts as a refusing Git ends', async () => {
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const ctx: GitContext = {
      runtime: recording(signals, undefined, () => controller.abort()),
    };
    // Not a repository: Git refuses it, and the signal aborts after the process has ended.
    const error = await tg
      .openRepo(ctx, base, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    expect(signals).toHaveLength(1);
  });
});
