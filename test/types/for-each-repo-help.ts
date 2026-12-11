import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'for-each-repo', [['--help-all']]);
command(git, 'for-each-repo', [['--git-completion-helper']]);
command(git, 'for-each-repo', [['--git-completion-helper-all']]);
command(git, 'for-each-repo', [['--keep-going'], ['--help']]);
command(git, 'for-each-repo', [['--config', '--help-all']]);
command(git, 'for-each-repo', [['--config', '--help-all'], ['--help-all']]);
command(git, 'for-each-repo', [['--help-all'], ['--git-completion-helper']]);
command(git, 'for-each-repo', [['--config', 'typegit.missing'], { operand: 'unused' }, { operand: '--help-all' }]);
// @ts-expect-error Option tuples cannot resume after the first operand.
command(git, 'for-each-repo', [['--config', 'typegit.missing'], { operand: 'unused' }, ['--help-all']]);
// @ts-expect-error A reached multiword completion helper fails before help.
command(git, 'for-each-repo', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error End markers preserve literal operand representation.
command(git, 'for-each-repo', [['--config', 'typegit.missing'], ['--'], ['--help-all']]);
// @ts-expect-error Flag shape survives help.
command(git, 'for-each-repo', [['--help-all'], ['--keep-going', true]]);
// @ts-expect-error NUL is never an argv byte.
command(git, 'for-each-repo', [['--help-all'], { operand: '\0' }]);
declare const forEachRepoMaybeHelp: '--help-all' | '--git-completion-helper';
// @ts-expect-error A failed completion arm must remain in the whole union check.
command(git, 'for-each-repo', [[forEachRepoMaybeHelp], ['--help-all']]);
