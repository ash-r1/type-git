import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'p4', [{ operand: 'submit' }, ['--conflict', 'ask'], ['--update-shelve', 1]]);
command(git, 'p4 commit', [['--conflict', 'skip']]);
// @ts-expect-error Choice validation precedes help.
command(git, 'p4 submit', [['--conflict', 'invalid'], ['--help']]);
// @ts-expect-error Submit takes at most one branch.
command(git, 'p4 submit', [{ operand: 'one' }, { operand: 'two' }]);
// @ts-expect-error Unshelve needs one changelist.
command(git, 'p4 unshelve', []);
command(git, 'p4 unshelve', [{ operand: '123' }]);
// @ts-expect-error Clone needs at least one depot path.
command(git, 'p4 clone', []);
// @ts-expect-error A positional destination does not satisfy keep-path.
command(git, 'p4 clone', [['--keep-path'], { operand: '//depot' }, { operand: 'target' }]);
command(git, 'p4 clone', [['--keep-path'], ['--destination', 'target'], { operand: '//depot' }]);
command(git, 'p4 clone', [['--changes-block-size', -2], ['--max-changes', 'text'], ['--help']]);
command(git, 'p4 branches', [{ operand: 'ignored' }]);
command(git, 'p4 rebase', [{ operand: 'ignored' }]);
command(git, 'p4 sync', [['--branch', 'refs/remotes/p4/main']]);
command(git, 'p4 clone', [['--changes-block-size', '18446744073709551616'], ['--help']]);
command(git, 'p4 clone', [['--changes-block-size', 18446744073709551616n], ['--help']]);
command(git, 'p4 clone', [['--changes-block-size', '0x10'], ['--help']]);
