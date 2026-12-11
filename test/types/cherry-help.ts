import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'cherry', [['--help-all']]);
command(git, 'cherry', [['--git-completion-helper']]);
command(git, 'cherry', [['--git-completion-helper-all']]);
command(git, 'cherry', [['--verbose'], ['--help']]);
command(git, 'cherry', [['--abbrev', '-1'], ['--help-all']]);
command(git, 'cherry', [['--help-all'], ['--abbrev', 'bad']]);
command(git, 'cherry', [['--help-all'], ['--git-completion-helper']]);
command(git, 'cherry', [['--'], { operand: '--help-all' }]);
// @ts-expect-error The reached malformed callback fails before later help.
command(git, 'cherry', [['--abbrev', 'bad'], ['--help-all']]);
// @ts-expect-error A consumed help-looking value is not a parser exit.
command(git, 'cherry', [['--abbrev', '--help-all']]);
// @ts-expect-error A multiword completion helper fails before later help.
command(git, 'cherry', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error Option tuples cannot follow the end-of-options marker.
command(git, 'cherry', [['--'], ['--help-all']]);
// @ts-expect-error Shape constraints survive an earlier help exit.
command(git, 'cherry', [['--help-all'], ['--verbose', true]]);
// @ts-expect-error NUL is never a valid argv byte.
command(git, 'cherry', [['--help-all'], { operand: '\0' }]);
declare const cherryMaybeHelp: '--help-all' | '--git-completion-helper';
// @ts-expect-error The reached helper branch fails even though the help branch exits.
command(git, 'cherry', [[cherryMaybeHelp], ['--help-all']]);
