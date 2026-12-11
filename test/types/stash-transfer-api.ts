import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'stash import', [{ operand: 'one' }, { operand: 'two' }, ['-h']]);
command(git, 'stash import', [['--']]);
command(git, 'stash import', [{ operand: '--end-of-options' }, ['-h']]);
command(git, 'stash export', [['--print'], ['--to-ref', 'refs/exported'], ['-h']]);
command(git, 'stash export', [{ operand: '--pri' }, ['-h']]);
command(git, 'stash export', [['--print'], ['--'], ['--to-ref', 'literal']]);
command(git, 'stash', [{ operand: 'export' }, { operand: '--pri' }, ['-h']]);
// @ts-expect-error The retained separator and -h are two operands, not a help exit.
command(git, 'stash import', [['--'], ['-h']]);
// @ts-expect-error The retained separator is a second operand.
command(git, 'stash', [{ operand: 'import' }, { operand: 'file' }, ['--']]);
// Legacy parent help exits before the newer child command-mode flag check.
command(git, 'stash export', [{ operand: '--no-print' }, ['-h']]);
// @ts-expect-error Destination checks apply when no help exits.
command(git, 'stash export', [['--print'], ['--to-ref', 'refs/exported']]);
// @ts-expect-error Known NUL bytes are unrepresentable even after help.
command(git, 'stash export', [['-h'], ['--to-ref', 'x\0y']]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Assert<T extends true> = T;
export type ModernExportNoPrint = Assert<[CheckedCommandArguments<'stash export', readonly [{ readonly operand: '--no-print' }, readonly ['-h']], { stashParent: 'modern' }>] extends [never] ? true : false>;
