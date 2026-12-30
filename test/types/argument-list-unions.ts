// Unions of literal argument lists for the priority commands and stash push: lists at, under and
// over the length limit (64 words, 32 for the revision and diff option parsers) mixed in one union
// must neither stop at the compiler's instantiation depth limit nor hide a refused option in a
// short member. A list over the limit is left to the runtime check.
import type { CheckedCommandArguments, GitCommandName } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly unknown[]> = [A] extends [
  CheckedCommandArguments<C, A>,
]
  ? true
  : false;
type Refused<C extends GitCommandName, A extends readonly unknown[]> = Accepted<C, A> extends false
  ? true
  : false;
/** `Head`, then `W` repeated up to `N` words, then `Tail`. */
type List<
  W,
  N extends number,
  Head extends readonly unknown[] = [],
  Tail extends readonly unknown[] = [],
  T extends readonly unknown[] = [],
> = [...Head, ...T, ...Tail]['length'] extends N
  ? readonly [...Head, ...T, ...Tail]
  : List<W, N, Head, Tail, [...T, W]>;
/**
 * `Bad, W` puts an option after `--end-of-options`. Every word is known, so only the grammar walk
 * refuses it, and a list over the limit that holds it is accepted and left to the runtime check.
 */
type Bad = readonly ['--end-of-options'];
/** The types refuse `--end-of-options` for diff, so diff puts an option after `--` instead. */
type EndOfPaths = readonly ['--'];

export type ArgumentListUnionCases = readonly [
  // status: 64 words are checked.
  Check<Accepted<'status', List<readonly ['-s'], 64, [], []>>>,
  Check<Refused<'status', List<readonly ['-s'], 64, [Bad, readonly ['-s']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'status', List<readonly ['-s'], 65, [Bad, readonly ['-s']], []>>>,
  Check<Accepted<'status', List<readonly ['-s'], 65, [], []> | List<readonly ['-s'], 3, [], []>>>,
  Check<Refused<'status', List<readonly ['-s'], 65, [], []> | List<readonly ['-s'], 3, [Bad, readonly ['-s']], []>>>,
  Check<Accepted<'status', List<readonly ['-s'], 65, [], []> | List<readonly ['-s'], 64, [], []> | List<readonly ['-s'], 63, [], []>>>,
  Check<Refused<'status', List<readonly ['-s'], 65, [], []> | List<readonly ['-s'], 64, [], []> | List<readonly ['-s'], 63, [Bad, readonly ['-s']], []>>>,
  // diff: 32 words are checked.
  Check<Accepted<'diff', List<readonly ['--stat'], 32, [], []>>>,
  Check<Refused<'diff', List<readonly ['--stat'], 32, [EndOfPaths, readonly ['--stat']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'diff', List<readonly ['--stat'], 33, [EndOfPaths, readonly ['--stat']], []>>>,
  Check<Accepted<'diff', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 3, [], []>>>,
  Check<Refused<'diff', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 3, [EndOfPaths, readonly ['--stat']], []>>>,
  Check<Accepted<'diff', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 32, [], []> | List<readonly ['--stat'], 31, [], []>>>,
  Check<Refused<'diff', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 32, [], []> | List<readonly ['--stat'], 31, [EndOfPaths, readonly ['--stat']], []>>>,
  // log: 32 words are checked.
  Check<Accepted<'log', List<readonly ['--stat'], 32, [], []>>>,
  Check<Refused<'log', List<readonly ['--stat'], 32, [Bad, readonly ['--stat']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'log', List<readonly ['--stat'], 33, [Bad, readonly ['--stat']], []>>>,
  Check<Accepted<'log', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 3, [], []>>>,
  Check<Refused<'log', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 3, [Bad, readonly ['--stat']], []>>>,
  Check<Accepted<'log', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 32, [], []> | List<readonly ['--stat'], 31, [], []>>>,
  Check<Refused<'log', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 32, [], []> | List<readonly ['--stat'], 31, [Bad, readonly ['--stat']], []>>>,
  // show: 32 words are checked.
  Check<Accepted<'show', List<readonly ['--stat'], 32, [], []>>>,
  Check<Refused<'show', List<readonly ['--stat'], 32, [Bad, readonly ['--stat']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'show', List<readonly ['--stat'], 33, [Bad, readonly ['--stat']], []>>>,
  Check<Accepted<'show', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 3, [], []>>>,
  Check<Refused<'show', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 3, [Bad, readonly ['--stat']], []>>>,
  Check<Accepted<'show', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 32, [], []> | List<readonly ['--stat'], 31, [], []>>>,
  Check<Refused<'show', List<readonly ['--stat'], 33, [], []> | List<readonly ['--stat'], 32, [], []> | List<readonly ['--stat'], 31, [Bad, readonly ['--stat']], []>>>,
  // add: 64 words are checked.
  Check<Accepted<'add', List<readonly ['-v'], 64, [], []>>>,
  Check<Refused<'add', List<readonly ['-v'], 64, [Bad, readonly ['-v']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'add', List<readonly ['-v'], 65, [Bad, readonly ['-v']], []>>>,
  Check<Accepted<'add', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 3, [], []>>>,
  Check<Refused<'add', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 3, [Bad, readonly ['-v']], []>>>,
  Check<Accepted<'add', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 64, [], []> | List<readonly ['-v'], 63, [], []>>>,
  Check<Refused<'add', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 64, [], []> | List<readonly ['-v'], 63, [Bad, readonly ['-v']], []>>>,
  // commit: 64 words are checked.
  Check<Accepted<'commit', List<readonly ['-q'], 64, [], []>>>,
  Check<Refused<'commit', List<readonly ['-q'], 64, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'commit', List<readonly ['-q'], 65, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'commit', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'commit', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'commit', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [], []>>>,
  Check<Refused<'commit', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], []>>>,
  // switch: 64 words are checked.
  Check<Accepted<'switch', List<readonly ['-q'], 64, [], [{ readonly operand: 'main' }]>>>,
  Check<Refused<'switch', List<readonly ['-q'], 64, [Bad, readonly ['-q']], [{ readonly operand: 'main' }]>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'switch', List<readonly ['-q'], 65, [Bad, readonly ['-q']], [{ readonly operand: 'main' }]>>>,
  Check<Accepted<'switch', List<readonly ['-q'], 65, [], [{ readonly operand: 'main' }]> | List<readonly ['-q'], 3, [], [{ readonly operand: 'main' }]>>>,
  Check<Refused<'switch', List<readonly ['-q'], 65, [], [{ readonly operand: 'main' }]> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], [{ readonly operand: 'main' }]>>>,
  Check<Accepted<'switch', List<readonly ['-q'], 65, [], [{ readonly operand: 'main' }]> | List<readonly ['-q'], 64, [], [{ readonly operand: 'main' }]> | List<readonly ['-q'], 63, [], [{ readonly operand: 'main' }]>>>,
  Check<Refused<'switch', List<readonly ['-q'], 65, [], [{ readonly operand: 'main' }]> | List<readonly ['-q'], 64, [], [{ readonly operand: 'main' }]> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], [{ readonly operand: 'main' }]>>>,
  // restore: 64 words are checked.
  Check<Accepted<'restore', List<readonly ['-q'], 64, [], [{ readonly operand: 'f.txt' }]>>>,
  Check<Refused<'restore', List<readonly ['-q'], 64, [Bad, readonly ['-q']], [{ readonly operand: 'f.txt' }]>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'restore', List<readonly ['-q'], 65, [Bad, readonly ['-q']], [{ readonly operand: 'f.txt' }]>>>,
  Check<Accepted<'restore', List<readonly ['-q'], 65, [], [{ readonly operand: 'f.txt' }]> | List<readonly ['-q'], 3, [], [{ readonly operand: 'f.txt' }]>>>,
  Check<Refused<'restore', List<readonly ['-q'], 65, [], [{ readonly operand: 'f.txt' }]> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], [{ readonly operand: 'f.txt' }]>>>,
  Check<Accepted<'restore', List<readonly ['-q'], 65, [], [{ readonly operand: 'f.txt' }]> | List<readonly ['-q'], 64, [], [{ readonly operand: 'f.txt' }]> | List<readonly ['-q'], 63, [], [{ readonly operand: 'f.txt' }]>>>,
  Check<Refused<'restore', List<readonly ['-q'], 65, [], [{ readonly operand: 'f.txt' }]> | List<readonly ['-q'], 64, [], [{ readonly operand: 'f.txt' }]> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], [{ readonly operand: 'f.txt' }]>>>,
  // branch: 64 words are checked.
  Check<Accepted<'branch', List<readonly ['-v'], 64, [], []>>>,
  Check<Refused<'branch', List<readonly ['-v'], 64, [Bad, readonly ['-v']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'branch', List<readonly ['-v'], 65, [Bad, readonly ['-v']], []>>>,
  Check<Accepted<'branch', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 3, [], []>>>,
  Check<Refused<'branch', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 3, [Bad, readonly ['-v']], []>>>,
  Check<Accepted<'branch', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 64, [], []> | List<readonly ['-v'], 63, [], []>>>,
  Check<Refused<'branch', List<readonly ['-v'], 65, [], []> | List<readonly ['-v'], 64, [], []> | List<readonly ['-v'], 63, [Bad, readonly ['-v']], []>>>,
  // clone: 64 words are checked.
  Check<Accepted<'clone', List<readonly ['-q'], 64, [], [{ readonly operand: '../o.git' }]>>>,
  Check<Refused<'clone', List<readonly ['-q'], 64, [Bad, readonly ['-q']], [{ readonly operand: '../o.git' }]>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'clone', List<readonly ['-q'], 65, [Bad, readonly ['-q']], [{ readonly operand: '../o.git' }]>>>,
  Check<Accepted<'clone', List<readonly ['-q'], 65, [], [{ readonly operand: '../o.git' }]> | List<readonly ['-q'], 3, [], [{ readonly operand: '../o.git' }]>>>,
  Check<Refused<'clone', List<readonly ['-q'], 65, [], [{ readonly operand: '../o.git' }]> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], [{ readonly operand: '../o.git' }]>>>,
  Check<Accepted<'clone', List<readonly ['-q'], 65, [], [{ readonly operand: '../o.git' }]> | List<readonly ['-q'], 64, [], [{ readonly operand: '../o.git' }]> | List<readonly ['-q'], 63, [], [{ readonly operand: '../o.git' }]>>>,
  Check<Refused<'clone', List<readonly ['-q'], 65, [], [{ readonly operand: '../o.git' }]> | List<readonly ['-q'], 64, [], [{ readonly operand: '../o.git' }]> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], [{ readonly operand: '../o.git' }]>>>,
  // fetch: 64 words are checked.
  Check<Accepted<'fetch', List<readonly ['-q'], 64, [], []>>>,
  Check<Refused<'fetch', List<readonly ['-q'], 64, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'fetch', List<readonly ['-q'], 65, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'fetch', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'fetch', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'fetch', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [], []>>>,
  Check<Refused<'fetch', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], []>>>,
  // pull: 64 words are checked.
  Check<Accepted<'pull', List<readonly ['-q'], 64, [], []>>>,
  Check<Refused<'pull', List<readonly ['-q'], 64, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'pull', List<readonly ['-q'], 65, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'pull', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'pull', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'pull', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [], []>>>,
  Check<Refused<'pull', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], []>>>,
  // push: 64 words are checked.
  Check<Accepted<'push', List<readonly ['-q'], 64, [], []>>>,
  Check<Refused<'push', List<readonly ['-q'], 64, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'push', List<readonly ['-q'], 65, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'push', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'push', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'push', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [], []>>>,
  Check<Refused<'push', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], []>>>,
  // merge: 64 words are checked.
  Check<Accepted<'merge', List<readonly ['-q'], 64, [], []>>>,
  Check<Refused<'merge', List<readonly ['-q'], 64, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'merge', List<readonly ['-q'], 65, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'merge', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'merge', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'merge', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [], []>>>,
  Check<Refused<'merge', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], []>>>,
  // rebase: 32 words are checked.
  Check<Accepted<'rebase', List<readonly ['-q'], 32, [], []>>>,
  Check<Refused<'rebase', List<readonly ['-q'], 32, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'rebase', List<readonly ['-q'], 33, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'rebase', List<readonly ['-q'], 33, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'rebase', List<readonly ['-q'], 33, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'rebase', List<readonly ['-q'], 33, [], []> | List<readonly ['-q'], 32, [], []> | List<readonly ['-q'], 31, [], []>>>,
  Check<Refused<'rebase', List<readonly ['-q'], 33, [], []> | List<readonly ['-q'], 32, [], []> | List<readonly ['-q'], 31, [Bad, readonly ['-q']], []>>>,
  // reset: 64 words are checked.
  Check<Accepted<'reset', List<readonly ['-q'], 64, [], []>>>,
  Check<Refused<'reset', List<readonly ['-q'], 64, [Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'reset', List<readonly ['-q'], 65, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'reset', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [], []>>>,
  Check<Refused<'reset', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 3, [Bad, readonly ['-q']], []>>>,
  Check<Accepted<'reset', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [], []>>>,
  Check<Refused<'reset', List<readonly ['-q'], 65, [], []> | List<readonly ['-q'], 64, [], []> | List<readonly ['-q'], 63, [Bad, readonly ['-q']], []>>>,
  // stash: 64 words are checked.
  Check<Accepted<'stash', List<readonly ['-q'], 64, [{ readonly operand: 'push' }], []>>>,
  Check<Refused<'stash', List<readonly ['-q'], 64, [{ readonly operand: 'push' }, Bad, readonly ['-q']], []>>>,
  // Over the limit the same list is left to the runtime check.
  Check<Accepted<'stash', List<readonly ['-q'], 65, [{ readonly operand: 'push' }, Bad, readonly ['-q']], []>>>,
  Check<Accepted<'stash', List<readonly ['-q'], 65, [{ readonly operand: 'push' }], []> | List<readonly ['-q'], 3, [{ readonly operand: 'push' }], []>>>,
  Check<Refused<'stash', List<readonly ['-q'], 65, [{ readonly operand: 'push' }], []> | List<readonly ['-q'], 3, [{ readonly operand: 'push' }, Bad, readonly ['-q']], []>>>,
  Check<Accepted<'stash', List<readonly ['-q'], 65, [{ readonly operand: 'push' }], []> | List<readonly ['-q'], 64, [{ readonly operand: 'push' }], []> | List<readonly ['-q'], 63, [{ readonly operand: 'push' }], []>>>,
  Check<Refused<'stash', List<readonly ['-q'], 65, [{ readonly operand: 'push' }], []> | List<readonly ['-q'], 64, [{ readonly operand: 'push' }], []> | List<readonly ['-q'], 63, [{ readonly operand: 'push' }, Bad, readonly ['-q']], []>>>,
  // stash show alone: checked at 20 words, left to the runtime check at 21.
  Check<Refused<'stash', List<readonly ['--stat'], 20, [{ readonly operand: 'show' }, Bad, readonly ['--stat']], []>>>,
  Check<Accepted<'stash', List<readonly ['--stat'], 21, [{ readonly operand: 'show' }, Bad, readonly ['--stat']], []>>>,
  // A stash show list limits the union to 20 words; the 21-word push list is still checked.
  Check<Accepted<'stash', List<readonly ['-q'], 21, [{ readonly operand: 'push' }]> | readonly [{ readonly operand: 'show' }]>>,
  Check<Refused<'stash', List<readonly ['-q'], 21, [{ readonly operand: 'push' }, Bad, readonly ['-q']]> | readonly [{ readonly operand: 'show' }]>>,
];
