import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const numericWord: `${number}`;
declare const ambiguous: 'one' | '-h';
command(git, 'stash show', [['--color', 'bad'], ['-h']]);
command(git, 'stash show', [['--default', 'foo'], ['-h']]);
command(git, 'stash show', [['--'], ['--default', 'foo']]);
command(git, 'stash show', [['--'], ['-h'], { operand: '-unknown' }]);
command(git, 'stash show', [{ operand: '--end-of-options' }, { operand: '-h' }]);
command(git, 'stash show', [['--'], { operand: 'foo' }, { operand: dynamic }]);
command(git, 'stash show', [['--'], { operand: 'foo' }, { operand: numericWord }]);
command(git, 'stash', [{ operand: 'show' }, ['--color', 'bad'], ['-h']]);
// @ts-expect-error Both plain words become stash references, including after --.
command(git, 'stash show', [['--'], { operand: 'foo' }, { operand: 'one' }]);
// @ts-expect-error One union member adds a second stash reference.
command(git, 'stash show', [['--'], { operand: 'foo' }, { operand: ambiguous }]);
// Legacy parent help may exit before the modern own-table flag check.
command(git, 'stash show', [{ operand: '--include-untracked=1' }, ['-h']]);
// @ts-expect-error The plain word is removed before the detached option consumes its value.
command(git, 'stash show', [['--default', 'foo']]);
// @ts-expect-error There is no help exit before this invalid later callback.
command(git, 'stash show', [['--color', 'bad']]);
// @ts-expect-error Literal NUL cannot be hidden behind a dynamic partition.
command(git, 'stash show', [['--'], { operand: dynamic }, { operand: 'x\0y' }]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Assert<T extends true> = T;
export type ModernShowOwnFlag = Assert<[CheckedCommandArguments<'stash show', readonly [{ readonly operand: '--include-untracked=1' }, readonly ['-h']], { stashParent: 'modern' }>] extends [never] ? true : false>;

// @ts-expect-error Two explicit empty required values become two stash references before callbacks.
command(git, 'stash show', [['-G', ''], ['-S', '']]);
command(git, 'stash show', [['-G', ''], ['-S', ''], ['-h']]);
