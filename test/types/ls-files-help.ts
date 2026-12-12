import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'ls-files', [['--help-all']]);
command(git, 'ls-files', [['--git-completion-helper']]);
command(git, 'ls-files', [['--git-completion-helper-all']]);
command(git, 'ls-files', [['--help-all'], ['--git-completion-helper']]);
command(git, 'ls-files', [['-h'], ['--abbrev', 'bad']]);
command(git, 'ls-files', [['--cached'], ['--help']]);
command(git, 'ls-files', [['--format', '%(path)'], ['-s'], ['--help-all']]);
command(git, 'ls-files', [['--with-tree', 'missing'], ['-s'], ['-h']]);
command(git, 'ls-files', [['--'], { operand: '-h' }]);
// @ts-expect-error Reached malformed numeric callbacks still fail before help.
command(git, 'ls-files', [['--abbrev', 'bad'], ['-h']]);
// @ts-expect-error A reached completion helper must be the sole parser word.
command(git, 'ls-files', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error Consumed help-looking values do not exit the parser.
command(git, 'ls-files', [['--exclude', '-h'], ['--abbrev', 'bad']]);
// @ts-expect-error Tagged operands do not create an internal help exit.
command(git, 'ls-files', [{ operand: '-h' }, ['--git-completion-helper']]);
// @ts-expect-error Options cannot resume after an end marker.
command(git, 'ls-files', [['--'], { operand: '-h' }, ['--abbrev', 'bad']]);
// @ts-expect-error Help does not permit NUL in argv.
command(git, 'ls-files', [['-h'], ['--exclude', '\0']]);
// @ts-expect-error Value-less flags retain shape requirements after help.
command(git, 'ls-files', [['-h'], ['--cached', true]]);
declare const maybeHelp: '-h' | '--cached';
// @ts-expect-error The cached union arm still reaches the invalid numeric callback.
command(git, 'ls-files', [[maybeHelp], ['--abbrev', 'bad']]);
