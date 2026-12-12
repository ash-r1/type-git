import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'diff', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'diff', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff', [['--output-indicator-new', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'diff', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'diff', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff', [['--output-indicator-old', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'diff', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'diff', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff', [['--output-indicator-context', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'diff-files', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'diff-files', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-files', [['--output-indicator-new', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-files', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'diff-files', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'diff-files', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-files', [['--output-indicator-old', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-files', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'diff-files', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'diff-files', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-files', [['--output-indicator-context', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-files', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'diff-index', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'diff-index', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-index', [['--output-indicator-new', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-index', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'diff-index', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'diff-index', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-index', [['--output-indicator-old', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-index', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'diff-index', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'diff-index', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-index', [['--output-indicator-context', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-index', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'diff-tree', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'diff-tree', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-tree', [['--output-indicator-new', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-tree', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'diff-tree', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'diff-tree', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-tree', [['--output-indicator-old', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-tree', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'diff-tree', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'diff-tree', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-tree', [['--output-indicator-context', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'diff-tree', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'rev-list', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'rev-list', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'rev-list', [['--output-indicator-new', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'rev-list', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'rev-list', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'rev-list', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'rev-list', [['--output-indicator-old', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'rev-list', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'rev-list', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'rev-list', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'rev-list', [['--output-indicator-context', 'é'], ['-h']]);
// @ts-expect-error Continuing diff callbacks still run after short help.
command(git, 'rev-list', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'diff --no-index', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'diff --no-index', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff --no-index', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'diff --no-index', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'diff --no-index', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'diff --no-index', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff --no-index', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'diff --no-index', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'diff --no-index', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'diff --no-index', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff --no-index', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'diff --no-index', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'range-diff', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'range-diff', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'range-diff', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'range-diff', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'range-diff', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'range-diff', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'range-diff', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'range-diff', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'range-diff', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'range-diff', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'range-diff', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'range-diff', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'diff-pairs', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'diff-pairs', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-pairs', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'diff-pairs', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'diff-pairs', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'diff-pairs', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-pairs', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'diff-pairs', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'diff-pairs', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'diff-pairs', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'diff-pairs', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'diff-pairs', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'blame', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'blame', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'blame', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'blame', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'blame', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'blame', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'blame', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'blame', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'blame', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'blame', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'blame', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'blame', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'annotate', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'annotate', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'annotate', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'annotate', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'annotate', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'annotate', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'annotate', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'annotate', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'annotate', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'annotate', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'annotate', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'annotate', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'pickaxe', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'pickaxe', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'pickaxe', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'pickaxe', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'pickaxe', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'pickaxe', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'pickaxe', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'pickaxe', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'pickaxe', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'pickaxe', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'pickaxe', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'pickaxe', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'shortlog', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'shortlog', [['--output-indicator-new', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'shortlog', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'shortlog', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'shortlog', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'shortlog', [['--output-indicator-old', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'shortlog', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'shortlog', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'shortlog', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'shortlog', [['--output-indicator-context', dynamic], ['-h']]);
// @ts-expect-error A reached indicator accepts one UTF-8 byte, not one Unicode character.
command(git, 'shortlog', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'shortlog', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'log', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'log', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'log', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'log', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'log', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'log', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'log', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'log', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'log', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'log', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'log', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'log', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'show', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'show', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'show', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'show', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'show', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'show', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'show', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'show', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'show', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'show', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'show', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'show', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'reflog show', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'reflog show', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'reflog show', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'reflog show', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'reflog show', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'reflog show', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'reflog show', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'reflog show', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'reflog show', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'reflog show', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'reflog show', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'reflog show', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'stash show', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'stash show', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'stash show', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'stash show', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'stash show', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'stash show', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'stash show', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'stash show', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'stash show', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'stash show', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'stash show', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'stash show', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'cherry-pick', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'cherry-pick', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'cherry-pick', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'cherry-pick', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'cherry-pick', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'cherry-pick', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'cherry-pick', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'cherry-pick', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'cherry-pick', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'cherry-pick', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'cherry-pick', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'cherry-pick', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'revert', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'revert', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'revert', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'revert', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'revert', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'revert', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'revert', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'revert', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'revert', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'revert', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'revert', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'revert', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'backfill', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'backfill', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'backfill', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'backfill', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'backfill', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'backfill', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'backfill', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'backfill', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'backfill', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'backfill', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'backfill', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'backfill', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'last-modified', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'last-modified', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'last-modified', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'last-modified', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'last-modified', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'last-modified', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'last-modified', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'last-modified', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'last-modified', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'last-modified', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'last-modified', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'last-modified', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'replay', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'replay', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'replay', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'replay', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'replay', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'replay', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'replay', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'replay', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'replay', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'replay', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'replay', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'replay', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'format-patch', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'format-patch', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'format-patch', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'format-patch', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'format-patch', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'format-patch', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'format-patch', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'format-patch', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'format-patch', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'format-patch', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'format-patch', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'format-patch', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'whatchanged', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'whatchanged', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'whatchanged', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'whatchanged', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'whatchanged', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'whatchanged', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'whatchanged', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'whatchanged', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'whatchanged', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'whatchanged', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'whatchanged', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'whatchanged', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'fast-export', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'fast-export', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'fast-export', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'fast-export', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'fast-export', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'fast-export', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'fast-export', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'fast-export', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'fast-export', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'fast-export', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'fast-export', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'fast-export', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'difftool', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'difftool', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'difftool', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'difftool', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'difftool', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'difftool', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'difftool', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'difftool', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'difftool', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'difftool', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'difftool', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'difftool', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'reflog', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'reflog', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'reflog', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'reflog', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'reflog', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'reflog', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'reflog', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'reflog', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'reflog', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'reflog', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'reflog', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'reflog', [['-h'], ['--output-indicator-context', 'ab']]);
command(git, 'stash list', [['--output-indicator-new', '+'], ['-h']]);
command(git, 'stash list', [['--output-indicator-new', dynamic], ['-h']]);
command(git, 'stash list', [['--output-indicator-new', 'é'], ['-h']]);
command(git, 'stash list', [['-h'], ['--output-indicator-new', 'ab']]);
command(git, 'stash list', [['--output-indicator-old', '+'], ['-h']]);
command(git, 'stash list', [['--output-indicator-old', dynamic], ['-h']]);
command(git, 'stash list', [['--output-indicator-old', 'é'], ['-h']]);
command(git, 'stash list', [['-h'], ['--output-indicator-old', 'ab']]);
command(git, 'stash list', [['--output-indicator-context', '+'], ['-h']]);
command(git, 'stash list', [['--output-indicator-context', dynamic], ['-h']]);
command(git, 'stash list', [['--output-indicator-context', 'é'], ['-h']]);
command(git, 'stash list', [['-h'], ['--output-indicator-context', 'ab']]);
declare const mixed: '+' | 'é';
// @ts-expect-error Known invalid alternatives must survive union validation.
command(git, 'diff', [['--output-indicator-new', mixed]]);
command(git, 'diff', [['--output-indicator-new', '']]);
// @ts-expect-error A long concrete literal must not become a dynamic escape hatch.
command(git, 'diff', [['--output-indicator-new', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']]);
// @ts-expect-error A long concrete literal must not become a dynamic escape hatch.
command(git, 'diff', [['--output-indicator-old', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']]);
// @ts-expect-error A long concrete literal must not become a dynamic escape hatch.
command(git, 'diff', [['--output-indicator-context', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']]);
