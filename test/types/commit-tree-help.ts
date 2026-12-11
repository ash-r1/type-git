import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'commit-tree', [['--help-all']]);
command(git, 'commit-tree', [['--git-completion-helper']]);
command(git, 'commit-tree', [['--git-completion-helper-all']]);
command(git, 'commit-tree', [['-m', 'message'], ['--help']]);
command(git, 'commit-tree', [['-p', 'missing'], ['--help-all']]);
command(git, 'commit-tree', [['--help-all'], ['-F', 'missing']]);
command(git, 'commit-tree', [['--help-all'], ['--git-completion-helper']]);
command(git, 'commit-tree', [['--'], { operand: '--help-all' }]);
// @ts-expect-error A required message value is not help and still needs a tree.
command(git, 'commit-tree', [['-m', '--help-all']]);
// @ts-expect-error A reached multiword completion helper fails before help.
command(git, 'commit-tree', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error Options cannot resume after the end marker.
command(git, 'commit-tree', [['--'], ['--help-all']]);
// @ts-expect-error Flag shape survives help.
command(git, 'commit-tree', [['--help-all'], ['--help-all', true]]);
// @ts-expect-error NUL is never an argv byte.
command(git, 'commit-tree', [['--help-all'], { operand: '\0' }]);
declare const commitTreeMaybeHelp: '--help-all' | '--git-completion-helper';
// @ts-expect-error The failed completion branch cannot disappear from the union.
command(git, 'commit-tree', [[commitTreeMaybeHelp], ['--help-all']]);
