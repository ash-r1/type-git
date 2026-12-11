import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['check-ignore', 'check-mailmap', 'verify-pack', 'mktree', 'write-tree', 'prune-packed'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  // @ts-expect-error Reached multiword completion is an unknown native option.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
}
strictCommand(git, 'check-ignore', [['--quiet'], ['--verbose'], ['--help']]);
strictCommand(git, 'check-mailmap', [['--stdin'], ['--help']]);
strictCommand(git, 'verify-pack', [['--stat-only'], ['--help']]);
strictCommand(git, 'mktree', [['--batch'], ['--help']]);
strictCommand(git, 'write-tree', [['--missing-ok'], ['--help']]);
strictCommand(git, 'prune-packed', [['--dry-run'], ['--help']]);
// @ts-expect-error Final conflicting modes remain invalid without help.
strictCommand(git, 'check-ignore', [['--quiet'], ['--verbose'], {operand:'file'}]);
// @ts-expect-error Missing contacts remain invalid without help.
strictCommand(git, 'check-mailmap', []);
// @ts-expect-error Missing pack files remain invalid without help.
strictCommand(git, 'verify-pack', []);
// @ts-expect-error Help never permits an embedded NUL in argv.
strictCommand(git, 'write-tree', [['--help-all'], ['--prefix', '\0']]);
