// stash list --end-of-options in the types (src/commands/stash-list-end-of-options-corpus.test.ts
// compares the builder with Git 2.56.1): list_stash keeps the marker for log, whose revision
// parser consumes it, reads a later dash word as a revision and a later raw "--" as its separator.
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
type E = readonly ['--end-of-options'];

export type StashListEndOfOptionsCases = readonly [
  Check<Accepted<'stash list', readonly [E]>>,
  Check<Accepted<'stash list', readonly [readonly ['--oneline'], E, { readonly operand: 'stash@{0}' }]>>,
  Check<Accepted<'stash list', readonly [E, { readonly operand: '-x' }]>>,
  Check<Accepted<'stash list', readonly [E, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Refused<'stash list', readonly [E, { readonly operand: '--' }]>>,
  Check<Refused<'stash list', readonly [E, readonly ['--oneline']]>>,
  Check<Refused<'stash list', readonly [E, E]>>,
];
