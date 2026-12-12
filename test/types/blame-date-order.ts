import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
for (const command of ['blame', 'annotate', 'pickaxe'] as const) {
  strictCommand(git, command, [['--date', 'iso'], { operand: 'HEAD' }, ['--'], { operand: 'file' }]);
  strictCommand(git, command, [['-h'], ['--date', 'invalid'], ['--diff-algorithm', 'invalid']]);
  strictCommand(git, command, [['--date', 'iso'], ['--help'], ['--date', 'invalid']]);
  strictCommand(git, command, [{ operand: 'HEAD' }, ['--'], { operand: '--date=invalid' }]);
  // @ts-expect-error Reached date callback fails before help.
  strictCommand(git, command, [['--date', 'invalid'], ['-h']]);
  // @ts-expect-error Earlier invalid modes cannot be replaced by later valid ones.
  strictCommand(git, command, [['--date', 'invalid'], ['--date', 'iso'], ['-h']]);
  // @ts-expect-error Revision operands do not stop the streaming parser.
  strictCommand(git, command, [{ operand: 'HEAD' }, ['--date', 'invalid'], ['-h']]);
  // @ts-expect-error Earlier command-owned callbacks still execute before help.
  strictCommand(git, command, [['--diff-algorithm', 'invalid'], ['-h']]);
}
