import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['interpret-trailers', 'mktag'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  strictCommand(git, command, [['--help-all'], ['--'], { operand: '-h' }]);
  // @ts-expect-error Reached multiword completion is unknown to ordinary native parsers.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
  // @ts-expect-error Tagged help-looking operands do not select an exit.
  strictCommand(git, command, [{ operand: '-h' }, ['--git-completion-helper']]);
}
strictCommand(git, 'interpret-trailers', [['--only-input'], ['--help']]);
strictCommand(git, 'mktag', [['--strict'], ['--help']]);
strictCommand(git, 'interpret-trailers', [['--help-all'], ['--where', 'invalid']]);
strictCommand(git, 'interpret-trailers', [['--help-all'], ['--if-exists', 'invalid']]);
strictCommand(git, 'interpret-trailers', [['--help-all'], ['--if-missing', 'invalid']]);
strictCommand(git, 'interpret-trailers', [['--only-input'], ['--trailer', 'Key: value'], ['--help-all']]);
// @ts-expect-error A reached enum callback rejects invalid values before help.
strictCommand(git, 'interpret-trailers', [['--where', 'invalid'], ['--help-all']]);
// @ts-expect-error A reached enum callback rejects invalid values before help.
strictCommand(git, 'interpret-trailers', [['--if-exists', 'invalid'], ['--help-all']]);
// @ts-expect-error A reached enum callback rejects invalid values before help.
strictCommand(git, 'interpret-trailers', [['--if-missing', 'invalid'], ['--help-all']]);
// @ts-expect-error Final trailer input-source restrictions remain active without help.
strictCommand(git, 'interpret-trailers', [['--only-input'], ['--trailer', 'Key: value']]);
// @ts-expect-error A consumed help-looking required value cannot bypass the callback.
strictCommand(git, 'interpret-trailers', [['--trailer', '--help-all'], ['--where', 'invalid']]);
// @ts-expect-error Help cannot permit embedded NUL.
strictCommand(git, 'interpret-trailers', [['--help-all'], ['--trailer', '\0']]);
// @ts-expect-error Help cannot permit a value on a value-less flag.
strictCommand(git, 'mktag', [['--help-all'], ['--strict', true]]);
