// The audited mid-frequency commands accept --end-of-options. A later "--" is an operand word to
// most of them, the separator to grep and to format-patch's setup_revisions, and a revision word
// that never resolves to cherry-pick and revert (see
// test/fixtures/end-of-options-mid-frequency-corpus.json).
import type {
  CheckedCommandArguments,
  GitCommandArgument,
  GitCommandName,
} from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [
  CheckedCommandArguments<C, A>,
] extends [never]
  ? false
  : true;
type Refused<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> =
  Accepted<C, A> extends false ? true : false;
type E = ['--end-of-options'];
type W = { operand: '--' };

export type EndOfOptionsMidFrequencyCases = readonly [
  // Ordinary passes: the marker is consumed and "--" is an operand word.
  Check<Accepted<'rm', [E, { operand: 'a' }]>>,
  Check<Accepted<'rm', [E, { operand: '-x' }]>>,
  Check<Accepted<'rm', [E, W, { operand: 'a' }]>>,
  Check<Refused<'rm', [E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'rm', [E, ['-n']]>>,
  Check<Accepted<'rm', [['-h'], E, { operand: '-x' }]>>,
  Check<Accepted<'tag', [E, { operand: 't1' }]>>,
  Check<Refused<'tag', [['--contains'], E, { operand: 'main' }]>>,
  Check<Accepted<'worktree add', [E, { operand: 'p' }, { operand: 'main' }]>>,
  Check<Refused<'worktree add', [E, { operand: 'p' }, ['--'], { operand: 'main' }]>>,
  Check<Accepted<'remote add', [E, { operand: 'o' }, { operand: 'u' }]>>,
  Check<Accepted<'remote', [E]>>,
  Check<Refused<'remote', [E, { operand: 'show' }]>>,
  // Parsers without a native first pass: the same reading of "--".
  Check<Accepted<'am', [E, { operand: 'p.mbox' }]>>,
  Check<Accepted<'am', [E, W, { operand: 'p.mbox' }]>>,
  Check<Refused<'am', [E, ['--'], { operand: 'p.mbox' }]>>,
  Check<Refused<'am', [E, ['-q']]>>,
  Check<Accepted<'describe', [E, { operand: 'main' }]>>,
  Check<Refused<'describe', [E, ['--'], { operand: 'main' }]>>,
  Check<Accepted<'ls-files', [E, { operand: '-x' }]>>,
  Check<Refused<'ls-files', [E, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'config get', [E, { operand: 'a.b' }]>>,
  Check<Refused<'config get', [E, ['--'], { operand: 'a.b' }]>>,
  Check<Refused<'config get', [{ operand: 'a.b' }, E]>>,
  Check<Accepted<'notes add', [['-m', 'n'], E, { operand: 'main' }]>>,
  Check<Refused<'notes add', [['-m', 'n'], E, ['--'], { operand: 'main' }]>>,
  Check<Accepted<'ls-remote', [E, { operand: '.' }]>>,
  Check<Refused<'ls-remote', [{ operand: '.' }, E]>>,
  // A union element is refused when any member is refused.
  Check<Refused<'am', [E, readonly ['--'] | { readonly operand: 'a' }]>>,
  Check<Accepted<'am', [E, { readonly operand: 'a' } | { readonly operand: 'b' }]>>,
  // grep reads a later "--" as its revision/path boundary.
  Check<Accepted<'grep', [['-e', 'x'], E, { operand: 'main' }, ['--'], { operand: 'b' }]>>,
  Check<Refused<'grep', [['-e', 'x'], E, { operand: 'main' }, W, { operand: 'b' }]>>,
  Check<Refused<'grep', [['-e', 'x'], { operand: 'main' }, E]>>,
  // After a skipped ["--"] before the positional pattern, the next "--" is grep's separator.
  Check<Refused<'grep', [E, ['--'], { operand: 'x' }, W, { operand: 'other' }]>>,
  Check<Accepted<'grep', [E, ['--'], { operand: 'x' }, { operand: 'other' }]>>,
  Check<Accepted<'grep', [E, ['--'], W, { operand: 'b' }]>>,
  // With -e the typed ["--"] is the separator, so a later "--" is a path word.
  Check<Accepted<'grep', [['-e', 'y'], E, ['--'], { operand: 'a' }, W]>>,
  // With -f alone the first operand may be the pattern; both readings must refuse.
  Check<Accepted<'grep', [['-f', 'p'], E, ['--'], { operand: 'x' }, W, { operand: 'b' }]>>,
  // cherry-pick and revert: setup_revisions with assume_dashdash reads "--" as a revision word.
  Check<Accepted<'cherry-pick', [['-n'], E, { operand: 'other' }]>>,
  Check<Refused<'cherry-pick', [['-n'], E, ['--'], { operand: 'other' }]>>,
  Check<Refused<'revert', [E, { operand: 'v1' }, ['--']]>>,
  // format-patch: setup_revisions takes a later raw "--" as its path separator.
  Check<Accepted<'format-patch', [E, { operand: 'main..other' }, ['--'], { operand: 'b' }]>>,
  Check<Refused<'format-patch', [E, { operand: 'main..other' }, W, { operand: 'b' }]>>,
  // remote update forwards its words to fetch.
  Check<Accepted<'remote update', [E, { operand: 'o' }]>>,
  Check<Refused<'remote update', [E, { operand: '-q' }]>>,
  Check<Refused<'remote update', [E, ['--'], { operand: 'o' }]>>,
  // After a typed "--" a typed marker is a path word, and an option tuple after it is refused.
  Check<Accepted<'format-patch', [['--'], E]>>,
  Check<Refused<'format-patch', [['--'], E, ['-h']]>>,
  Check<Refused<'log', [['--'], E, ['-h']]>>,
  Check<Refused<'am', [['--'], E, ['-q']]>>,
  // A "--" word before the marker ends the option pass, so the typed marker is a word there.
  Check<Refused<'rm', [{ operand: '--' }, E]>>,
  Check<Refused<'status', [{ operand: '--' }, E]>>,
  // stash apply, drop, pop, branch, clear and save consume the marker; store and create do not.
  Check<Accepted<'stash drop', [['-q'], E, { operand: 'stash@{0}' }]>>,
  Check<Refused<'stash pop', [E, ['--'], { operand: 'stash@{0}' }]>>,
  Check<Accepted<'stash apply', [E, { operand: '-q' }]>>,
  Check<Accepted<'stash branch', [E, { operand: 'nb' }, { operand: 'stash@{0}' }]>>,
  Check<Accepted<'stash clear', [E]>>,
  Check<Accepted<'stash save', [E, { operand: '-q' }, W]>>,
  Check<Refused<'stash save', [E, ['--'], { operand: 'msg' }]>>,
  // @ts-expect-error -- stash store has no --end-of-options option.
  Check<Refused<'stash store', [E, { operand: 'other' }]>>,
  Check<Accepted<'stash', [{ operand: 'drop' }, E]>>,
  // The implicit push consumes the marker; paths after it still need a leading separator.
  Check<Accepted<'stash', [E]>>,
  Check<Accepted<'stash', [['-q'], E]>>,
  Check<Accepted<'stash', [['-m', 'msg'], E]>>,
  Check<Accepted<'stash', [E, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'stash', [['-p'], E, { operand: 'a' }]>>,
  Check<Refused<'stash', [E, { operand: 'a' }]>>,
  Check<Refused<'stash', [['-k'], E, { operand: 'a' }]>>,
  Check<Refused<'stash', [E, ['-q']]>>,
  Check<Refused<'stash', [E, { operand: '--' }]>>,
];
