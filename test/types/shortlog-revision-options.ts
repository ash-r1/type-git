import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
// shortlog hands only the pseudo revision arguments on to setup_revisions.
git.command('shortlog', [['--all']]);
git.command('shortlog', [['--not'], { operand: 'HEAD' }]);
// @ts-expect-error --single-worktree is unknown to shortlog.
git.command('shortlog', [['--single-worktree']]);
// @ts-expect-error --stdin is unknown to shortlog.
git.command('shortlog', [{ operand: 'HEAD' }, ['--stdin']]);
// @ts-expect-error --filter is unknown to shortlog.
git.command('shortlog', [['--filter', 'blob:none']]);
// @ts-expect-error --no-filter is unknown to shortlog.
git.command('shortlog', [['--no-filter']]);
// A help request that comes first exits before the option is reached.
git.command('shortlog', [['-h'], ['--stdin']]);
