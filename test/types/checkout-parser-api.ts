import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
// Ordinary parsers consume their end markers; following words remain literal.
command(git, 'switch', [{ operand: '--det' }, ['-h']]);
command(git, 'restore', [{ operand: '-SWh' }]);
command(git, 'restore', [['--'], ['-h']]);
command(git, 'restore', [{ operand: '--end-of-options' }, ['--'], ['-h']]);
// Checkout scans all retained words; reset recognizes a marker only at index 0 or 1.
command(git, 'checkout', [{ operand: '--end-of-options' }, { operand: 'HEAD' }, ['--'], ['-h']]);
command(git, 'reset', [{ operand: 'file' }, { operand: 'other' }, ['--'], ['-h']]);
command(git, 'reset', [['--'], ['--'], ['-h']]);
command(git, 'checkout', [['--'], ['--'], ['-h']]);
command(git, 'checkout', [{ operand: dynamic }, ['--'], ['-h']]);
// @ts-expect-error Only one reference may precede checkout's first retained separator.
command(git, 'checkout', [{ operand: 'file' }, { operand: 'other' }, ['--'], ['-h']]);
// @ts-expect-error Literal -h after the boundary cannot suppress final reset mode checks.
command(git, 'reset', [['--hard'], ['--'], ['-h']]);
// @ts-expect-error Literal -h after the boundary cannot suppress final checkout mode checks.
command(git, 'checkout', [['--detach'], ['--'], ['-h']]);
// @ts-expect-error Switch still accepts only one reference after --.
command(git, 'switch', [['--'], { operand: 'main' }, ['-h']]);
// Git 2.25 validates the conflict value after parsing, so help can preempt it.
command(git, 'restore', [['--conflict', 'bad'], ['-h']]);
// @ts-expect-error A reached integer callback fails before help.
command(git, 'reset', [['--unified', 'bad'], ['-h']]);

declare const resetBoundary: '--' | 'HEAD~1';
// @ts-expect-error The non-separator alternative adds a forbidden path under --hard.
command(git, 'reset', [['--hard'], { operand: 'HEAD' }, { operand: resetBoundary }]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Assert<T extends true> = T;
export type ModernRestoreConflict = Assert<[CheckedCommandArguments<'restore', readonly [readonly ['--conflict', 'bad'], readonly ['-h']], { conflictStyle: 'immediate'; integerProfile: 'bounded'; booleanSource: 'modern'; firstPassEmpty: true; decimalCallbacks: {} }>] extends [never] ? true : false>;
