import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['count-objects', 'update-server-info', 'pack-refs', 'fsck'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  // @ts-expect-error Reached multiword completion is an unknown native option.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
}
strictCommand(git, 'count-objects', [['--verbose'], ['--help']]);
strictCommand(git, 'update-server-info', [['--force'], ['--help']]);
strictCommand(git, 'pack-refs', [['--all'], ['--help']]);
strictCommand(git, 'fsck', [['--strict'], ['--help']]);
// @ts-expect-error A reached helper after an ordinary option is still multiword.
strictCommand(git, 'pack-refs', [['--all'], ['--git-completion-helper']]);
// @ts-expect-error Help cannot permit an embedded NUL in argv.
strictCommand(git, 'pack-refs', [['--help-all'], ['--include', '\0']]);
// @ts-expect-error Help flags never take a value, even after an earlier exit.
strictCommand(git, 'fsck', [['--help-all'], ['-h', true]]);
