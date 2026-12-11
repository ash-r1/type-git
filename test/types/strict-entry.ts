import type { GitCommandFunction } from '../../src/commands/types.js';
import type { GitContext } from '../../src/core/context.js';
import type { BareRepo, StatusPorcelain, WorktreeRepo } from '../../src/core/repo.js';
import type { RawResult } from '../../src/core/types.js';
import { status } from '../../src/index.js';
import { command } from '../../src/strict/index.js';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Check<T extends true> = T;

export async function strictEntry(
  ctx: GitContext,
  repo: WorktreeRepo,
  bare: BareRepo,
): Promise<void> {
  // Repository handles are plain values: the grammar-checked command() is a function of
  // type-git/strict, not a member.
  // @ts-expect-error repository handles carry no methods
  void repo.command;
  // @ts-expect-error repository handles carry no methods
  void bare.command;
  // @ts-expect-error a context carries no methods
  void ctx.command;

  // The same handle works with the main entry and with command().
  const parsed: StatusPorcelain = await status(repo);
  void parsed;
  const log: RawResult = await command(repo, 'log', [['--oneline'], ['-n', '5']]);
  void log;
  const bytes: RawResult<Uint8Array> = await command(
    bare,
    'cat-file',
    [['-p'], { operand: 'HEAD' }],
    { stdout: 'bytes' },
  );
  void bytes;
  const version: RawResult = await command(ctx, 'version', []);
  void version;
  // A plain object literal is a context too.
  const plain: RawResult = await command(
    { runtime: ctx.runtime, env: { GIT_TERMINAL_PROMPT: '0' } },
    'version',
    [],
  );
  void plain;
  // @ts-expect-error grammar checks apply to every target
  await command(repo, 'log', [['--no-such-option']]);
  // @ts-expect-error a value that is neither a context nor a repository handle
  await command({ workdir: '/repo' }, 'version', []);
}

export type StrictEntryCases = [
  Check<Equal<typeof command, GitCommandFunction>>,
];
