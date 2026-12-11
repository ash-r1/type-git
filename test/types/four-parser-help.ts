import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['hash-object', 'rerere', 'merge-file', 'check-attr'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  // @ts-expect-error A reached multiword completion helper is an unknown option.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
}
strictCommand(git, 'hash-object', [['--stdin'], ['--stdin-paths'], ['--help']]);
strictCommand(git, 'rerere', [['--rerere-autoupdate'], ['--help']]);
strictCommand(git, 'merge-file', [['--help-all'], ['--marker-size', 'invalid']]);
strictCommand(git, 'merge-file', [['--help-all'], ['--diff-algorithm', 'invalid']]);
strictCommand(git, 'check-attr', [['--all'], ['--stdin'], ['--help']]);
// @ts-expect-error Earlier integer callbacks still reject invalid values.
strictCommand(git, 'merge-file', [['--marker-size', 'invalid'], ['--help-all']]);
// @ts-expect-error Earlier enum callbacks still reject invalid values.
strictCommand(git, 'merge-file', [['--diff-algorithm', 'invalid'], ['--help-all']]);
// @ts-expect-error Missing merge files remain invalid without help.
strictCommand(git, 'merge-file', []);
// @ts-expect-error Help cannot permit an embedded NUL in argv.
strictCommand(git, 'hash-object', [['--help-all'], ['--path', '\0']]);
// @ts-expect-error Help does not allow a value on a value-less option.
strictCommand(git, 'rerere', [['--help-all'], ['--rerere-autoupdate', true]]);
