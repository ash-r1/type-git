import type { GitContext } from '../../src/core/context.js';
import type { BareRepo, WorktreeRepo } from '../../src/core/repo.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'scalar version', [['--build-options']]);
command(git, 'scalar', [{ operand: 'version' }, ['--build-options']]);
command(git, 'scalar clone', [['--no-maintenance'], { operand: 'url' }]);
command(git, 'scalar run', [{ operand: 'commit-graph' }]);
// @ts-expect-error Scalar run only recognizes its registered tasks.
command(git, 'scalar run', [{ operand: 'unknown' }]);
// @ts-expect-error Scalar clone requires a URL.
command(git, 'scalar clone', []);
// @ts-expect-error Root dispatch selects version's operand restriction.
command(git, 'scalar', [{ operand: 'version' }, { operand: 'extra' }]);
// @ts-expect-error Scalar list never accepts operands.
command(git, 'scalar list', [{ operand: 'extra' }]);
command(git, 'scalar reconfigure', [['--maintenance', 'ignored-without-all']]);
// @ts-expect-error Maintenance mode is validated in all mode.
command(git, 'scalar reconfigure', [['--all'], ['--maintenance', 'invalid']]);
command(git, 'scalar reconfigure', [['--all'], ['--maintenance', 'invalid'], ['--maintenance', 'keep']]);
command(git, 'gitk', [['--select-commit', 'HEAD'], { operand: '--all' }]);
command(git, 'gitweb', [['--nproc', -1]]);


import type { RawResult } from '../../src/core/types.js';
declare const worktree: WorktreeRepo;
declare const bare: BareRepo;
const globalBytes: Promise<RawResult<Uint8Array>> = command(git, 'scalar version', [], { stdout: 'bytes' });
const worktreeBytes: Promise<RawResult<Uint8Array>> = command(worktree, 'scalar version', [], { stdout: 'bytes' });
const bareBytes: Promise<RawResult<Uint8Array>> = command(bare, 'scalar version', [], { stdout: 'bytes' });
void [globalBytes, worktreeBytes, bareBytes];


command(git, 'scalar', [['-c', 'test.fixture=yes'], { operand: 'version' }, ['--build-options']]);
// @ts-expect-error Child arity still applies after Scalar global options.
command(git, 'scalar', [['-c', 'test.fixture=yes'], { operand: 'version' }, { operand: 'extra' }]);
declare const prefixedOperation: 'version' | 'delete';
// @ts-expect-error Every operation alternative must accept the arguments after global options.
command(git, 'scalar', [['-c', 'test.fixture=yes'], { operand: prefixedOperation }]);
