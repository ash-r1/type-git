import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

command(git, 'bundle create', [['-h'], ['--version', 'invalid']]);
command(git, 'bundle verify', [['-h'], ['--type-git-ignored-tail']]);
command(git, 'bundle list-heads', [['--help-all'], ['--type-git-ignored-tail']]);
command(git, 'bundle unbundle', [['--help'], ['--type-git-ignored-tail']]);
command(git, 'bundle create', [['--git-completion-helper']]);
command(git, 'bundle verify', [['--git-completion-helper-all']]);
command(git, 'bundle list-heads', [['--git-completion-helper']]);
command(git, 'bundle unbundle', [['--git-completion-helper-all']]);
command(git, 'bundle create', [['--version', 4], ['--help-all']]);
command(git, 'bundle create', [{ operand: 'missing.bundle' }, { operand: '-h' }]);
// @ts-expect-error A callback reached before help remains invalid.
command(git, 'bundle create', [['--version', 'invalid'], ['-h']]);
// @ts-expect-error A valid later value cannot repair an earlier invalid callback.
command(git, 'bundle create', [['--version', 'invalid'], ['--version', 3], ['-h']]);
// @ts-expect-error The first file operand ends option parsing before help.
command(git, 'bundle create', [{ operand: 'missing.bundle' }, ['-h'], ['--version', 'invalid']]);
// @ts-expect-error Unknown options before help are still reached.
command(git, 'bundle verify', [['--type-git-unknown-prefix'], ['-h']]);
// @ts-expect-error Completion is recognized only as a sole parser word.
command(git, 'bundle list-heads', [['--git-completion-helper'], ['-h']]);
// @ts-expect-error A separator ends parsing before later help.
command(git, 'bundle unbundle', [['--'], ['-h'], ['--type-git-tail']]);
// @ts-expect-error Ignored tails still require well-formed declared option tuples.
command(git, 'bundle create', [['-h'], ['--version']]);
// @ts-expect-error Usage exits do not bypass argv NUL boundaries.
command(git, 'bundle verify', [['-h'], ['--type-git-tail', '\0']]);
