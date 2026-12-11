import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['describe', 'name-rev'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  strictCommand(git, command, [['--help-all'], ['--'], { operand: '-h' }]);
  // @ts-expect-error Reached multiword completion is unknown to native Git.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
  // @ts-expect-error Tagged help-looking operands do not select an exit.
  strictCommand(git, command, [{ operand: '-h' }, ['--git-completion-helper']]);
}
strictCommand(git, 'describe', [['--always'], ['--help']]);
strictCommand(git, 'name-rev', [['--name-only'], ['--help']]);
strictCommand(git, 'describe', [['--help-all'], ['--candidates', 'invalid']]);
strictCommand(git, 'describe', [['--help-all'], ['--abbrev', 'invalid']]);
strictCommand(git, 'describe', [['--long'], ['--abbrev', 0], ['--help-all']]);
strictCommand(git, 'name-rev', [['--all'], ['--stdin'], ['--help-all']]);
// @ts-expect-error Earlier integer callbacks still reject malformed values.
strictCommand(git, 'describe', [['--candidates', 'invalid'], ['--help-all']]);
// @ts-expect-error Earlier abbreviation callbacks still reject malformed values.
strictCommand(git, 'describe', [['--abbrev', 'invalid'], ['--help-all']]);
// @ts-expect-error A consumed help-looking match value cannot bypass the callback.
strictCommand(git, 'describe', [['--match', '--help-all'], ['--candidates', 'invalid']]);
// @ts-expect-error The final long/zero-abbreviation restriction applies without help.
strictCommand(git, 'describe', [['--long'], ['--abbrev', 0]]);
// @ts-expect-error The final input-source conflict applies without help.
strictCommand(git, 'name-rev', [['--all'], ['--stdin']]);
// @ts-expect-error Help cannot permit embedded NUL.
strictCommand(git, 'describe', [['--help-all'], ['--match', '\0']]);
// @ts-expect-error Help cannot permit a value on a value-less flag.
strictCommand(git, 'name-rev', [['--help-all'], ['--all', true]]);
