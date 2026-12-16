import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'backfill', []);
command(git, 'backfill', [['--diff-filter', '']]);
command(git, 'backfill', [['--follow'], ['--no-follow']]);
// @ts-expect-error Backfill rejects even explicit disabling of merge diffs.
command(git, 'backfill', [['--no-diff-merges']]);
// @ts-expect-error Empty filters do not clear prior filters.
command(git, 'backfill', [['--diff-filter', 'A'], ['--diff-filter', '']]);
// @ts-expect-error Backfill rejects pickaxe traversal.
command(git, 'backfill', [['-S', 'pattern']]);
command(git, 'last-modified', [['-r'], ['-t'], ['-z']]);
command(git, 'last-modified', [['--combined-all-paths']]);
// @ts-expect-error Last-modified initializes boundary traversal.
command(git, 'last-modified', [['--maximal-only']]);
command(git, 'diff-pairs', [['-z']]);
// @ts-expect-error The protocol requires -z.
command(git, 'diff-pairs', []);
// @ts-expect-error Revision operands are unsupported.
command(git, 'diff-pairs', [['-z'], { operand: 'HEAD' }]);
// @ts-expect-error Native range-diff rejects simultaneous side selectors.
command(git, 'range-diff', [['--left-only'], ['--right-only'], { operand: 'HEAD...HEAD' }]);
command(git, 'range-diff', [{ operand: 'main' }, { operand: 'topic' }, { operand: 'other' }, { operand: 'path' }]);
// @ts-expect-error A revision specification is required before the separator.
command(git, 'range-diff', [['--'], { operand: 'path' }]);
command(git, 'replay', [['--onto', 'main'], ['--ref-action', 'print'], { operand: 'main..topic' }]);
command(git, 'replay', [['--onto', 'main'], ['--ref-action', 'bad'], ['--ref-action', 'print'], { operand: 'main..topic' }]);
// @ts-expect-error One target mode is required.
command(git, 'replay', [{ operand: 'main..topic' }]);
// @ts-expect-error Target modes conflict, even when a string is empty.
command(git, 'replay', [['--onto', ''], ['--advance', 'main'], { operand: 'main..topic' }]);
// @ts-expect-error Contained replay conflicts with a named output ref.
command(git, 'replay', [['--onto', 'main'], ['--contained'], ['--ref', 'refs/heads/out'], { operand: 'main..topic' }]);
// @ts-expect-error No implicit HEAD source exists for replay.
command(git, 'replay', [['--onto', 'main']]);

// The native field is size_t, not unsigned int: 64-bit Git accepts this value.
command(git, 'backfill', [['--min-batch-size', 4294967296]]);
command(git, 'backfill', [['--min-batch-size', 9007199254740991]]);
// @ts-expect-error Negative batch sizes are rejected immediately.
command(git, 'backfill', [['--min-batch-size', -1], ['--min-batch-size', 1]]);
declare const negativeOrValid: -1 | 1;
// @ts-expect-error Every union member must satisfy the unsigned domain.
command(git, 'backfill', [['--min-batch-size', negativeOrValid]]);

// @ts-expect-error Reflog objects alone do not populate replay's command-line revisions.
command(git, 'replay', [['--onto', 'main'], ['--ref-action', 'print'], ['--reflog']]);
// @ts-expect-error Index objects alone cannot supply replay commits.
command(git, 'replay', [['--onto', 'main'], ['--ref-action', 'print'], ['--indexed-objects']]);
command(git, 'replay', [['--onto', 'main'], ['--ref-action', 'print'], ['--reflog'], { operand: 'main..topic' }]);
