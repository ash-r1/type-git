import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'mailinfo', [['--help-all']]);
command(git, 'mailinfo', [['--git-completion-helper']]);
command(git, 'mailinfo', [['--git-completion-helper-all']]);
command(git, 'mailinfo', [['--message-id'], ['--help']]);
command(git, 'mailinfo', [['--quoted-cr', 'warn'], ['--help-all']]);
command(git, 'mailinfo', [['--help-all'], ['--quoted-cr', 'invalid-action']]);
command(git, 'mailinfo', [['--encoding', '--help-all'], ['--help-all']]);
command(git, 'mailinfo', [['--help-all'], ['--git-completion-helper']]);
// @ts-expect-error A reached invalid callback fails before later help.
command(git, 'mailinfo', [['--quoted-cr', 'invalid-action'], ['--help-all']]);
// @ts-expect-error A consumed encoding value alone does not bypass final arity.
command(git, 'mailinfo', [['--encoding', '--help-all']]);
// @ts-expect-error A multiword completion helper fails before later help.
command(git, 'mailinfo', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error A literal after the end marker still needs two output paths.
command(git, 'mailinfo', [['--'], { operand: '--help-all' }]);
// @ts-expect-error Option tuples cannot follow the end marker.
command(git, 'mailinfo', [['--'], ['--help-all']]);
// @ts-expect-error Flag shape survives help.
command(git, 'mailinfo', [['--help-all'], ['--message-id', true]]);
// @ts-expect-error NUL is never an argv byte.
command(git, 'mailinfo', [['--help-all'], { operand: '\0' }]);
declare const mailinfoMaybeHelp: '--help-all' | '--git-completion-helper';
// @ts-expect-error A failed completion arm must remain in the whole union check.
command(git, 'mailinfo', [[mailinfoMaybeHelp], ['--help-all']]);
