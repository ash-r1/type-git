import type { GitContext } from '../../src/core/context.js';
import type { BareRepo, WorktreeRepo } from '../../src/core/repo.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'config', [{ operand: 'test.value' }]);
command(git, 'config', [['--edit'], { operand: 'ignored' }]);
command(git, 'config', [{ operand: 'get' }, ['--all'], { operand: 'test.value' }]);
// @ts-expect-error Child get forbids default with all.
command(git, 'config', [{ operand: 'get' }, ['--all'], ['--default', ''], { operand: 'test.value' }]);
// @ts-expect-error Explicit edit takes no operands, unlike the legacy --edit action.
command(git, 'config', [{ operand: 'edit' }, { operand: 'ignored' }]);
// @ts-expect-error A child-only option cannot be used in the fallback grammar.
command(git, 'config', [['--append'], { operand: 'test.value' }, { operand: 'v' }]);
// @ts-expect-error Implicit action needs at least one operand.
command(git, 'config', []);
// @ts-expect-error Name-only is unavailable for implicit get.
command(git, 'config', [['--name-only'], { operand: 'test.value' }]);
// @ts-expect-error Fixed matching needs a value pattern.
command(git, 'config', [['--get'], ['--fixed-value'], { operand: 'test.value' }]);
command(git, 'config', [['--get'], ['--fixed-value'], { operand: 'test.value' }, { operand: '' }]);
command(git, 'stash', [{ operand: 'push' }, { operand: 'tracked' }]);
command(git, 'stash', [['--'], { operand: 'tracked' }]);
// @ts-expect-error Implicit push needs a separator before non-patch paths.
command(git, 'stash', [{ operand: 'tracked' }]);
command(git, 'stash', [{ operand: 'list' }, { operand: '--format=%gd' }]);
// @ts-expect-error Child constraints apply after dispatch.
command(git, 'stash', [{ operand: 'push' }, ['--patch'], ['--include-untracked']]);
command(git, 'reflog', [{ operand: 'show' }, ['--format', '%gd']]);
// @ts-expect-error Reflog walking cannot reverse, including through root dispatch.
command(git, 'reflog', [{ operand: 'show' }, ['--reverse']]);
command(git, 'reflog', [{ operand: 'exists' }, { operand: 'HEAD' }, { operand: 'extra' }]);
// @ts-expect-error Exists needs at least one reference.
command(git, 'reflog', [{ operand: 'exists' }]);

import type { RawResult } from '../../src/core/types.js';
declare const worktree: WorktreeRepo;
declare const bare: BareRepo;
const bytes: Promise<RawResult<Uint8Array>> = command(git, 'config', [{ operand: 'get' }, { operand: 'test.value' }], { stdout: 'bytes' });
const worktreeBytes: Promise<RawResult<Uint8Array>> = command(worktree, 'config', [{ operand: 'get' }, { operand: 'test.value' }], { stdout: 'bytes' });
const bareBytes: Promise<RawResult<Uint8Array>> = command(bare, 'config', [{ operand: 'get' }, { operand: 'test.value' }], { stdout: 'bytes' });
void [bytes, worktreeBytes, bareBytes];
declare const mixedOperation: 'get' | 'edit';
// @ts-expect-error The edit alternative cannot accept the get operand.
command(git, 'config', [{ operand: mixedOperation }, { operand: 'test.value' }]);

declare const opaqueOperation: string & { readonly __operation: unique symbol };
command(git, 'config', [{ operand: opaqueOperation }, ['--all'], { operand: 'test.value' }]);
declare const templateOperation: `g${string}`;
command(git, 'config', [{ operand: templateOperation }, ['--all'], { operand: 'test.value' }]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type MixedDispatchArguments = readonly [
  { readonly operand: 'get' | 'edit' },
  { readonly operand: 'test.value' },
];
type AssertNever<T extends never> = T;
export type MixedDispatchMustRejectEveryAlternative = AssertNever<
  CheckedCommandArguments<'config', MixedDispatchArguments>
>;
declare const validOperation: 'get' | 'unset';
command(git, 'config', [{ operand: validOperation }, { operand: 'test.value' }]);
declare const mixedUnknownOperation: 'get' | 'invalid-operation';
// @ts-expect-error Both child dispatch and fallback alternatives must accept the arguments.
command(git, 'config', [{ operand: mixedUnknownOperation }, ['--all'], { operand: 'test.value' }]);
