import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['merge-base', 'patch-id', 'stripspace'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  strictCommand(git, command, [['--help-all'], ['--'], { operand: '-h' }]);
  // @ts-expect-error Reached multiword completion is unknown to native Git.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
}
for (const command of ['patch-id', 'stripspace'] as const) {
  // @ts-expect-error A tagged help-looking operand cannot bypass completion checks.
  strictCommand(git, command, [{ operand: '-h' }, ['--git-completion-helper']]);
}
// The audited merge-base first pass sees the serialized -h and exits with help, as Git does.
strictCommand(git, 'merge-base', [{ operand: '-h' }, ['--git-completion-helper']]);
strictCommand(git, 'merge-base', [['--all'], ['--help']]);
strictCommand(git, 'patch-id', [['--stable'], ['--help']]);
strictCommand(git, 'stripspace', [['--strip-comments'], ['--help']]);
strictCommand(git, 'merge-base', [['--help-all'], ['--octopus'], ['--independent']]);
strictCommand(git, 'patch-id', [['--help-all'], ['--stable'], ['--unstable']]);
strictCommand(git, 'stripspace', [['--help-all'], ['--strip-comments'], ['--comment-lines']]);
strictCommand(git, 'merge-base', [['--octopus'], ['--octopus'], ['--help-all']]);
strictCommand(git, 'patch-id', [['--stable'], ['--stable'], ['--help-all']]);
strictCommand(git, 'stripspace', [['-s'], ['--strip-comments'], ['--help-all']]);
strictCommand(git, 'merge-base', [['--all'], ['--independent'], ['--help-all']]);
// @ts-expect-error Earlier distinct modes conflict before help.
strictCommand(git, 'merge-base', [['--octopus'], ['--independent'], ['--help-all']]);
// @ts-expect-error Earlier distinct modes conflict before help.
strictCommand(git, 'patch-id', [['--stable'], ['--unstable'], ['--help-all']]);
// @ts-expect-error Earlier distinct modes conflict before help.
strictCommand(git, 'stripspace', [['--strip-comments'], ['--comment-lines'], ['--help-all']]);
// @ts-expect-error Final restrictions remain active without help.
strictCommand(git, 'merge-base', [['--all'], ['--independent'], { operand: 'HEAD' }]);
// @ts-expect-error Help does not permit embedded NUL.
strictCommand(git, 'patch-id', [['--help-all'], { operand: '\0' }]);
// @ts-expect-error Help does not allow a value on a value-less flag.
strictCommand(git, 'patch-id', [['--help-all'], ['--stable', true]]);
