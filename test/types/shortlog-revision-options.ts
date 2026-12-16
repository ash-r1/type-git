import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
// shortlog hands only the pseudo revision arguments on to setup_revisions.
command(git, 'shortlog', [['--all']]);
command(git, 'shortlog', [['--not'], { operand: 'HEAD' }]);
// @ts-expect-error --single-worktree is unknown to shortlog.
command(git, 'shortlog', [['--single-worktree']]);
// @ts-expect-error --stdin is unknown to shortlog.
command(git, 'shortlog', [{ operand: 'HEAD' }, ['--stdin']]);
// @ts-expect-error --filter is unknown to shortlog.
command(git, 'shortlog', [['--filter', 'blob:none']]);
// @ts-expect-error --no-filter is unknown to shortlog.
command(git, 'shortlog', [['--no-filter']]);
// A help request that comes first exits before the option is reached.
command(git, 'shortlog', [['-h'], ['--stdin']]);
