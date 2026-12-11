import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['pack-objects', 'gc'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [['--git-completion-helper']]);
  strictCommand(git, command, [['--git-completion-helper-all']]);
  strictCommand(git, command, [['--help-all'], ['--git-completion-helper']]);
  strictCommand(git, command, [['--help-all'], ['--'], { operand: '-h' }]);
  // @ts-expect-error A reached multiword completion helper is unknown to native Git.
  strictCommand(git, command, [['--git-completion-helper'], ['--help-all']]);
  // @ts-expect-error A tagged help-looking operand is not an internal exit.
  strictCommand(git, command, [{ operand: '-h' }, ['--git-completion-helper']]);
}
strictCommand(git, 'pack-objects', [['--stdout'], ['--help']]);
strictCommand(git, 'gc', [['--quiet'], ['--help']]);
strictCommand(git, 'pack-objects', [['--help-all'], ['--window', 'invalid']]);
strictCommand(git, 'pack-objects', [['--help-all'], ['--compression', 'invalid']]);
strictCommand(git, 'gc', [['--prune', 'not-a-date'], ['--help-all']]);
// @ts-expect-error An earlier integer callback still rejects malformed values.
strictCommand(git, 'pack-objects', [['--window', 'invalid'], ['--help-all']]);
// @ts-expect-error A help-looking required value does not bypass the next callback.
strictCommand(git, 'pack-objects', [['--index-version', '--help-all'], ['--window', 'invalid']]);
// @ts-expect-error Help cannot permit embedded NUL in a known argument.
strictCommand(git, 'gc', [['--help-all'], ['--prune', '\0']]);
// @ts-expect-error Help cannot permit a value on a value-less flag.
strictCommand(git, 'gc', [['--help-all'], ['--quiet', true]]);
