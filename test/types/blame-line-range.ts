import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const either: '0' | '1';
for (const command of ['blame', 'annotate', 'pickaxe'] as const) {
  strictCommand(git, command,[['-L','0'],['-h']]);
  strictCommand(git, command,[['-h'],['-L','0']]);
  strictCommand(git, command,[['-L','3,1'],{operand:'file'}]);
  strictCommand(git, command,[['-L',''],{operand:'file'}]);
  strictCommand(git, command,[['-L',dynamic],{operand:'file'}]);
  strictCommand(git, command,[['-L','/pattern/,0'],{operand:'file'}]);
  // @ts-expect-error A reached absolute numeric boundary must be positive.
  strictCommand(git, command,[['-L','0'],{operand:'file'}]);
  // @ts-expect-error Negative absolute starts are rejected by native Git.
  strictCommand(git, command,[['-L','-1'],{operand:'file'}]);
  // @ts-expect-error Relative lengths must be nonzero.
  strictCommand(git, command,[['-L','1,+0'],{operand:'file'}]);
  // @ts-expect-error Every range must be checked, not only the final one.
  strictCommand(git, command,[['-L','0'],['-L','1'],{operand:'file'}]);
  // @ts-expect-error Known invalid alternatives cannot be silently discarded.
  strictCommand(git, command,[['-L',either],{operand:'file'}]);
}
