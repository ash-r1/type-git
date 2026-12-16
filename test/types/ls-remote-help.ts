import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'ls-remote', [['-h']]);
command(git, 'ls-remote', [['--help-all']]);
command(git, 'ls-remote', [['--git-completion-helper']]);
command(git, 'ls-remote', [['--git-completion-helper-all']]);
command(git, 'ls-remote', [['--help-all'], ['--git-completion-helper']]);
command(git, 'ls-remote', [['--refs'], ['--help']]);
command(git, 'ls-remote', [['-h'], ['--help-all']]);
command(git, 'ls-remote', [['--get-url'], ['-h'], { operand: 'local' }]);
command(git, 'ls-remote', [['--upload-pack', '--help-all'], ['--help-all']]);
command(git, 'ls-remote', [['--server-option', '-h'], ['--help-all']]);
command(git, 'ls-remote', [['--get-url'], { operand: 'local' }, { operand: '--help-all' }]);
command(git, 'ls-remote', [['--get-url'], ['--'], { operand: 'local' }, { operand: '-h' }]);
// @ts-expect-error In a multiword call -h is heads and does not bypass a reached completion error.
command(git, 'ls-remote', [['-h'], ['--git-completion-helper']]);
// @ts-expect-error A completion helper must be the sole parser word unless earlier full help exits.
command(git, 'ls-remote', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error A consumed help-looking value does not bypass a later helper error.
command(git, 'ls-remote', [['--upload-pack', '--help-all'], ['--git-completion-helper']]);
// @ts-expect-error Option tuples cannot resume parsing after the first operand.
command(git, 'ls-remote', [['--get-url'], { operand: 'local' }, ['--help-all']]);
// @ts-expect-error Help does not remove value-less flag shape constraints.
command(git, 'ls-remote', [['--help-all'], ['--refs', true]]);
// @ts-expect-error NUL cannot occur in argv even after help.
command(git, 'ls-remote', [['--help-all'], { operand: '\0' }]);
declare const lsRemoteMaybeHelp: '--help-all' | '-h';
// @ts-expect-error The heads arm still reaches the invalid multiword helper.
command(git, 'ls-remote', [[lsRemoteMaybeHelp], ['--git-completion-helper']]);
