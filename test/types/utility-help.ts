import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['column', 'fmt-merge-msg', 'update-ref'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  // @ts-expect-error A reached completion helper must be the sole parser word.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
}
strictCommand(git, 'column', [['--width', '1'], ['--help'], ['--width', 'invalid']]);
strictCommand(git, 'column', [['--padding', '-1'], ['-h']]);
strictCommand(git, 'fmt-merge-msg', [['--log', '1'], ['--help'], ['--log', 'invalid']]);
strictCommand(git, 'fmt-merge-msg', [['-F', 'missing-file'], ['--help-all']]);
strictCommand(git, 'update-ref', [['-m', ''], ['--help-all']]);
strictCommand(git, 'update-ref', [['--stdin'], ['-d'], ['-h']]);
// @ts-expect-error An earlier numeric callback still rejects.
strictCommand(git, 'column', [['--width', 'invalid'], ['--help-all']]);
// @ts-expect-error An earlier numeric callback still rejects.
strictCommand(git, 'fmt-merge-msg', [['--log', 'invalid'], ['--help-all']]);
// @ts-expect-error After the end marker, help is an operand and column allows none.
strictCommand(git, 'column', ['--', ['--help-all']]);
// @ts-expect-error After the end marker, help is an operand and fmt-merge-msg allows none.
strictCommand(git, 'fmt-merge-msg', ['--', ['--help-all']]);
// @ts-expect-error Empty final reflog message is still forbidden without help.
strictCommand(git, 'update-ref', [['-m', ''], ['--stdin']]);
