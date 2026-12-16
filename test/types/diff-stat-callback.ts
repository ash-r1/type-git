import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { CompoundDecimalLiteral } from '../../src/constraints/compound-decimal-types.js';
import type { GitCommandArgument } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
type Check<T extends true> = T;
type Equal<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
export type StatTupleCases = readonly [
  Check<Equal<CompoundDecimalLiteral<'0,999,999', 'diff-stat'>, true>>,
  Check<Equal<CompoundDecimalLiteral<',,', 'diff-stat'>, true>>,
  Check<Equal<CompoundDecimalLiteral<'1,2,3,', 'diff-stat'>, false>>,
  Check<Equal<CompoundDecimalLiteral<'1,0x10', 'diff-stat'>, false>>,
  Check<Equal<CompoundDecimalLiteral<'1,2' | '1,2 ', 'diff-stat'>, false>>,
  Check<Equal<CompoundDecimalLiteral<string, 'diff-stat'>, true>>,
];

// log: callback grammar plus the independently measured help phase.
command(git, 'log', [['--stat-width', '0x10'], ['-h']]);
command(git, 'log', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'log', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'log', [['--stat-count', '0x10'], ['-h']]);
command(git, 'log', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'log', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'log', [['--stat', '0,999,999'], ['-h']]);
command(git, 'log', [['--stat-width', '010'], ['-h']]);
command(git, 'log', [['--stat-width', dynamic], ['-h']]);

// show: callback grammar plus the independently measured help phase.
command(git, 'show', [['--stat-width', '0x10'], ['-h']]);
command(git, 'show', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'show', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'show', [['--stat-count', '0x10'], ['-h']]);
command(git, 'show', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'show', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'show', [['--stat', '0,999,999'], ['-h']]);
command(git, 'show', [['--stat-width', '010'], ['-h']]);
command(git, 'show', [['--stat-width', dynamic], ['-h']]);

// diff: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff', [['--stat-count', '0x10'], ['-h']]);
// @ts-expect-error Continuing diff callbacks also run after short help.
command(git, 'diff', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'diff', [['--stat', '0,999,999'], ['-h']]);
command(git, 'diff', [['--stat-width', '010'], ['-h']]);
command(git, 'diff', [['--stat-width', dynamic], ['-h']]);

// diff-files: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-files', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-files', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-files', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-files', [['--stat-count', '0x10'], ['-h']]);
// @ts-expect-error Continuing diff callbacks also run after short help.
command(git, 'diff-files', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'diff-files', [['--stat', '0,999,999'], ['-h']]);
command(git, 'diff-files', [['--stat-width', '010'], ['-h']]);
command(git, 'diff-files', [['--stat-width', dynamic], ['-h']]);

// diff-index: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-index', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-index', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-index', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-index', [['--stat-count', '0x10'], ['-h']]);
// @ts-expect-error Continuing diff callbacks also run after short help.
command(git, 'diff-index', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'diff-index', [['--stat', '0,999,999'], ['-h']]);
command(git, 'diff-index', [['--stat-width', '010'], ['-h']]);
command(git, 'diff-index', [['--stat-width', dynamic], ['-h']]);

// diff-tree: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-tree', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-tree', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-tree', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-tree', [['--stat-count', '0x10'], ['-h']]);
// @ts-expect-error Continuing diff callbacks also run after short help.
command(git, 'diff-tree', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'diff-tree', [['--stat', '0,999,999'], ['-h']]);
command(git, 'diff-tree', [['--stat-width', '010'], ['-h']]);
command(git, 'diff-tree', [['--stat-width', dynamic], ['-h']]);

// diff --no-index: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff --no-index', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff --no-index', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff --no-index', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff --no-index', [['--stat-count', '0x10'], ['-h']]);
command(git, 'diff --no-index', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'diff --no-index', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'diff --no-index', [['--stat', '0,999,999'], ['-h']]);
command(git, 'diff --no-index', [['--stat-width', '010'], ['-h']]);
command(git, 'diff --no-index', [['--stat-width', dynamic], ['-h']]);

// reflog show: callback grammar plus the independently measured help phase.
command(git, 'reflog show', [['--stat-width', '0x10'], ['-h']]);
command(git, 'reflog show', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'reflog show', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'reflog show', [['--stat-count', '0x10'], ['-h']]);
command(git, 'reflog show', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'reflog show', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'reflog show', [['--stat', '0,999,999'], ['-h']]);
command(git, 'reflog show', [['--stat-width', '010'], ['-h']]);
command(git, 'reflog show', [['--stat-width', dynamic], ['-h']]);

// stash show: callback grammar plus the independently measured help phase.
command(git, 'stash show', [['--stat-width', '0x10'], ['-h']]);
command(git, 'stash show', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'stash show', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'stash show', [['--stat-count', '0x10'], ['-h']]);
command(git, 'stash show', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'stash show', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'stash show', [['--stat', '0,999,999'], ['-h']]);
command(git, 'stash show', [['--stat-width', '010'], ['-h']]);
command(git, 'stash show', [['--stat-width', dynamic], ['-h']]);

// cherry-pick: callback grammar plus the independently measured help phase.
command(git, 'cherry-pick', [['--stat-width', '0x10'], ['-h']]);
command(git, 'cherry-pick', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'cherry-pick', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'cherry-pick', [['--stat-count', '0x10'], ['-h']]);
command(git, 'cherry-pick', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'cherry-pick', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'cherry-pick', [['--stat', '0,999,999'], ['-h']]);
command(git, 'cherry-pick', [['--stat-width', '010'], ['-h']]);
command(git, 'cherry-pick', [['--stat-width', dynamic], ['-h']]);

// revert: callback grammar plus the independently measured help phase.
command(git, 'revert', [['--stat-width', '0x10'], ['-h']]);
command(git, 'revert', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'revert', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'revert', [['--stat-count', '0x10'], ['-h']]);
command(git, 'revert', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'revert', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'revert', [['--stat', '0,999,999'], ['-h']]);
command(git, 'revert', [['--stat-width', '010'], ['-h']]);
command(git, 'revert', [['--stat-width', dynamic], ['-h']]);

// rev-list: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'rev-list', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'rev-list', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'rev-list', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'rev-list', [['--stat-count', '0x10'], ['-h']]);
// @ts-expect-error Continuing diff callbacks also run after short help.
command(git, 'rev-list', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'rev-list', [['--stat', '0,999,999'], ['-h']]);
command(git, 'rev-list', [['--stat-width', '010'], ['-h']]);
command(git, 'rev-list', [['--stat-width', dynamic], ['-h']]);

// backfill: callback grammar plus the independently measured help phase.
command(git, 'backfill', [['--stat-width', '0x10'], ['-h']]);
command(git, 'backfill', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'backfill', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'backfill', [['--stat-count', '0x10'], ['-h']]);
command(git, 'backfill', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'backfill', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'backfill', [['--stat', '0,999,999'], ['-h']]);
command(git, 'backfill', [['--stat-width', '010'], ['-h']]);
command(git, 'backfill', [['--stat-width', dynamic], ['-h']]);

// last-modified: callback grammar plus the independently measured help phase.
command(git, 'last-modified', [['--stat-width', '0x10'], ['-h']]);
command(git, 'last-modified', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'last-modified', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'last-modified', [['--stat-count', '0x10'], ['-h']]);
command(git, 'last-modified', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'last-modified', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'last-modified', [['--stat', '0,999,999'], ['-h']]);
command(git, 'last-modified', [['--stat-width', '010'], ['-h']]);
command(git, 'last-modified', [['--stat-width', dynamic], ['-h']]);

// diff-pairs: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-pairs', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-pairs', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-pairs', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'diff-pairs', [['--stat-count', '0x10'], ['-h']]);
command(git, 'diff-pairs', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'diff-pairs', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'diff-pairs', [['--stat', '0,999,999'], ['-h']]);
command(git, 'diff-pairs', [['--stat-width', '010'], ['-h']]);
command(git, 'diff-pairs', [['--stat-width', dynamic], ['-h']]);

// range-diff: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'range-diff', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'range-diff', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'range-diff', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'range-diff', [['--stat-count', '0x10'], ['-h']]);
command(git, 'range-diff', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'range-diff', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'range-diff', [['--stat', '0,999,999'], ['-h']]);
command(git, 'range-diff', [['--stat-width', '010'], ['-h']]);
command(git, 'range-diff', [['--stat-width', dynamic], ['-h']]);

// replay: callback grammar plus the independently measured help phase.
command(git, 'replay', [['--stat-width', '0x10'], ['-h']]);
command(git, 'replay', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'replay', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'replay', [['--stat-count', '0x10'], ['-h']]);
command(git, 'replay', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'replay', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'replay', [['--stat', '0,999,999'], ['-h']]);
command(git, 'replay', [['--stat-width', '010'], ['-h']]);
command(git, 'replay', [['--stat-width', dynamic], ['-h']]);

// blame: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'blame', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'blame', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'blame', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'blame', [['--stat-count', '0x10'], ['-h']]);
command(git, 'blame', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'blame', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'blame', [['--stat', '0,999,999'], ['-h']]);
command(git, 'blame', [['--stat-width', '010'], ['-h']]);
command(git, 'blame', [['--stat-width', dynamic], ['-h']]);

// annotate: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'annotate', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'annotate', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'annotate', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'annotate', [['--stat-count', '0x10'], ['-h']]);
command(git, 'annotate', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'annotate', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'annotate', [['--stat', '0,999,999'], ['-h']]);
command(git, 'annotate', [['--stat-width', '010'], ['-h']]);
command(git, 'annotate', [['--stat-width', dynamic], ['-h']]);

// format-patch: callback grammar plus the independently measured help phase.
command(git, 'format-patch', [['--stat-width', '0x10'], ['-h']]);
command(git, 'format-patch', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'format-patch', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'format-patch', [['--stat-count', '0x10'], ['-h']]);
command(git, 'format-patch', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'format-patch', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'format-patch', [['--stat', '0,999,999'], ['-h']]);
command(git, 'format-patch', [['--stat-width', '010'], ['-h']]);
command(git, 'format-patch', [['--stat-width', dynamic], ['-h']]);

// pickaxe: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'pickaxe', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'pickaxe', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'pickaxe', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'pickaxe', [['--stat-count', '0x10'], ['-h']]);
command(git, 'pickaxe', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'pickaxe', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'pickaxe', [['--stat', '0,999,999'], ['-h']]);
command(git, 'pickaxe', [['--stat-width', '010'], ['-h']]);
command(git, 'pickaxe', [['--stat-width', dynamic], ['-h']]);

// whatchanged: callback grammar plus the independently measured help phase.
command(git, 'whatchanged', [['--stat-width', '0x10'], ['-h']]);
command(git, 'whatchanged', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'whatchanged', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'whatchanged', [['--stat-count', '0x10'], ['-h']]);
command(git, 'whatchanged', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'whatchanged', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'whatchanged', [['--stat', '0,999,999'], ['-h']]);
command(git, 'whatchanged', [['--stat-width', '010'], ['-h']]);
command(git, 'whatchanged', [['--stat-width', dynamic], ['-h']]);

// shortlog: callback grammar plus the independently measured help phase.
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'shortlog', [['--stat-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'shortlog', [['--stat-name-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'shortlog', [['--stat-graph-width', '0x10'], ['-h']]);
// @ts-expect-error A reached stat scalar consumes decimal text completely.
command(git, 'shortlog', [['--stat-count', '0x10'], ['-h']]);
command(git, 'shortlog', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'shortlog', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'shortlog', [['--stat', '0,999,999'], ['-h']]);
command(git, 'shortlog', [['--stat-width', '010'], ['-h']]);
command(git, 'shortlog', [['--stat-width', dynamic], ['-h']]);

// fast-export: callback grammar plus the independently measured help phase.
command(git, 'fast-export', [['--stat-width', '0x10'], ['-h']]);
command(git, 'fast-export', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'fast-export', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'fast-export', [['--stat-count', '0x10'], ['-h']]);
command(git, 'fast-export', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'fast-export', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'fast-export', [['--stat', '0,999,999'], ['-h']]);
command(git, 'fast-export', [['--stat-width', '010'], ['-h']]);
command(git, 'fast-export', [['--stat-width', dynamic], ['-h']]);

// difftool: callback grammar plus the independently measured help phase.
command(git, 'difftool', [['--stat-width', '0x10'], ['-h']]);
command(git, 'difftool', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'difftool', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'difftool', [['--stat-count', '0x10'], ['-h']]);
command(git, 'difftool', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'difftool', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'difftool', [['--stat', '0,999,999'], ['-h']]);
command(git, 'difftool', [['--stat-width', '010'], ['-h']]);
command(git, 'difftool', [['--stat-width', dynamic], ['-h']]);

// reflog: callback grammar plus the independently measured help phase.
command(git, 'reflog', [['--stat-width', '0x10'], ['-h']]);
command(git, 'reflog', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'reflog', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'reflog', [['--stat-count', '0x10'], ['-h']]);
command(git, 'reflog', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'reflog', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'reflog', [['--stat', '0,999,999'], ['-h']]);
command(git, 'reflog', [['--stat-width', '010'], ['-h']]);
command(git, 'reflog', [['--stat-width', dynamic], ['-h']]);

// stash list: callback grammar plus the independently measured help phase.
command(git, 'stash list', [['--stat-width', '0x10'], ['-h']]);
command(git, 'stash list', [['--stat-name-width', '0x10'], ['-h']]);
command(git, 'stash list', [['--stat-graph-width', '0x10'], ['-h']]);
command(git, 'stash list', [['--stat-count', '0x10'], ['-h']]);
command(git, 'stash list', [['-h'], ['--stat', '1,2,3,']]);
command(git, 'stash list', [['--help-all'], ['--stat-width', 'bad']]);
command(git, 'stash list', [['--stat', '0,999,999'], ['-h']]);
command(git, 'stash list', [['--stat-width', '010'], ['-h']]);
command(git, 'stash list', [['--stat-width', dynamic], ['-h']]);

const statTuple: GitCommandArgument<'diff'> = ['--stat', '1,,2'];
void statTuple;
// Argument aliases describe shape; preserve the literal when validating a call.
const invalidStatTuple = ['--stat', '1,2,3,'] as const satisfies GitCommandArgument<'diff'>;
// @ts-expect-error A preserved compound literal remains invalid at the command API.
command(git, 'diff', [invalidStatTuple, ['-h']]);
// @ts-expect-error Ignored help tails still reject NUL.
command(git, 'log', [['-h'], ['--stat-width', '\0']]);
// @ts-expect-error Flag unions cannot discard their rejecting stat alternative.
command(git, 'diff', [[null as unknown as '--stat-width' | '--src-prefix', 'bad'], ['-h']]);

// difftool returns after its final tool-help selection, before delegated callbacks.
command(git, 'difftool', [['--stat-width', 'bad'], ['--tool-help']]);
command(git, 'difftool', [['--tool-help'], ['--stat', '1,2,3,']]);
command(git, 'difftool', [['--no-tool-help'], ['--tool-help'], ['--stat-width', 'bad']]);
command(git, 'difftool', [['-S', ''], ['--tool-help'], { operand: 'HEAD' }]);
command(git, 'difftool', [['--tool-help'], ['--gui'], ['--tool', 'unused'], ['--diff-algorithm', 'unknown']]);
command(git, 'difftool', [['--no-index'], { operand: 'left' }, { operand: 'right' }, ['--'], { operand: '*.ts' }]);
// @ts-expect-error A final negation restores the retained callback.
command(git, 'difftool', [['--tool-help'], ['--no-tool-help'], ['--stat-width', 'bad']]);
declare const toolHelpSelector: '--tool-help' | '--no-tool-help';
// @ts-expect-error Every possible final selection must bypass the invalid callback.
command(git, 'difftool', [[toolHelpSelector], ['--stat-width', 'bad']]);
