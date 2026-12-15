import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'update-ref', [{ operand: 'refs/heads/test' }, { operand: 'HEAD' }]);
command(git, 'update-ref', [['-d'], { operand: 'refs/heads/test' }]);
command(git, 'update-ref', [['--stdin'], ['-z'], ['--batch-updates']]);
// @ts-expect-error Batch updates require stdin.
command(git, 'update-ref', [['--batch-updates'], { operand: 'refs/heads/test' }, { operand: 'HEAD' }]);
// @ts-expect-error Stdin cannot use delete mode.
command(git, 'update-ref', [['--stdin'], ['-d']]);
// @ts-expect-error The final reflog message cannot be empty.
command(git, 'update-ref', [['--stdin'], ['-m', '']]);
command(git, 'update-ref', [['--stdin'], ['-m', ''], ['-m', 'valid']]);
command(git, 'checkout-index', [['--stage', '1suffix']]);
command(git, 'checkout-index', [['--stage', 'all']]);
command(git, 'checkout-index', [['--all'], ['--prefix', 'out/']]);
// @ts-expect-error Callback validation occurs before later overwrite.
command(git, 'checkout-index', [['--stage', '4'], ['--stage', 'all']]);
// @ts-expect-error All stages cannot explicitly disable temporary output.
command(git, 'checkout-index', [['--stage', 'all'], ['--no-temp']]);
// @ts-expect-error All excludes explicit filenames.
command(git, 'checkout-index', [['--all'], { operand: 'tracked' }]);
command(git, 'read-tree', [['--dry-run'], ['--empty']]);
command(git, 'read-tree', [['--dry-run'], ['--trivial'], { operand: 'HEAD' }]);
command(git, 'read-tree', [['--dry-run'], ['-m'], ['-u'], ['--exclude-per-directory', '.gitignore'], { operand: 'HEAD' }]);
// Legacy Git accepts a later -u; the selected native family enforces its own ordering.
command(git, 'read-tree', [['--exclude-per-directory', '.gitignore'], ['-u'], ['-m'], { operand: 'HEAD' }]);
// @ts-expect-error Empty prefix still selects a mode incompatible with -m.
command(git, 'read-tree', [['-m'], ['--prefix', ''], { operand: 'HEAD' }]);
// @ts-expect-error Update needs a merge mode.
command(git, 'read-tree', [['-u'], { operand: 'HEAD' }]);
// @ts-expect-error Merge requires a tree.
command(git, 'read-tree', [['-m']]);
// @ts-expect-error Empty mode rejects trees.
command(git, 'read-tree', [['--empty'], { operand: 'HEAD' }]);
// @ts-expect-error Absolute prefixes are rejected.
command(git, 'read-tree', [['--prefix', '/absolute'], { operand: 'HEAD' }]);
const files = [{ operand: 'a' }, { operand: 'b' }, { operand: 'c' }] as const;
command(git, 'merge-file', [['--stdout'], ['--ours'], ['--theirs'], ['--diff3'], ['--zdiff3'], ...files]);
command(git, 'merge-file', [['--diff-algorithm', 'DeFaUlT'], ['-L', 'a'], ['-L', 'b'], ['-L', 'c'], ...files]);
// @ts-expect-error A fourth label is immediately invalid, even before help.
command(git, 'merge-file', [['-L', 'a'], ['-L', 'b'], ['-L', 'c'], ['-L', 'd'], ['-h']]);
// @ts-expect-error Algorithms are checked case-insensitively against the native set.
command(git, 'merge-file', [['--diff-algorithm', 'unknown'], ...files]);
command(git, 'merge-tree', [{ operand: 'HEAD' }, { operand: 'HEAD' }]);
command(git, 'merge-tree', [['--quiet'], ['--no-messages'], { operand: 'HEAD' }, { operand: 'HEAD' }]);
command(git, 'merge-tree', files);
command(git, 'merge-tree', [['--trivial-merge'], ...files]);
command(git, 'merge-tree', [['--stdin'], { operand: 'ignored' }]);
// @ts-expect-error Implicit trivial mode rejects even canceled options.
command(git, 'merge-tree', [['--messages'], ['--no-messages'], ...files]);
// @ts-expect-error An option separator is an extra original token in trivial mode.
command(git, 'merge-tree', [['--'], ...files]);
// @ts-expect-error Repeating the trivial flag leaves an extra original token.
command(git, 'merge-tree', [['--trivial-merge'], ['--trivial-merge'], ...files]);
// @ts-expect-error Quiet and stdin conflict.
command(git, 'merge-tree', [['--quiet'], ['--stdin']]);
// @ts-expect-error Stdin excludes a global merge base.
command(git, 'merge-tree', [['--stdin'], ['--merge-base', 'HEAD']]);
// @ts-expect-error Explicit real merging takes exactly two operands.
command(git, 'merge-tree', [['--write-tree'], ...files]);
