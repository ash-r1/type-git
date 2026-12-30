// rev-list and rev-parse --end-of-options in the types (src/commands/rev-list-end-of-options-native.test.ts
// compares the builder with Git): setup_revisions consumes the marker, reads a later dash word as
// a revision and a later raw "--" as its separator.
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
type HEAD = { readonly operand: 'HEAD' };

export type RevListEndOfOptionsCases = readonly [
  Check<Accepted<'rev-list', readonly [E, HEAD]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--count'], E, HEAD]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--all'], E]>>,
  Check<Accepted<'rev-list', readonly [E, { readonly operand: '-x' }]>>,
  Check<Accepted<'rev-list', readonly [E, HEAD, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Refused<'rev-list', readonly [E, HEAD, { readonly operand: '--' }]>>,
  Check<Refused<'rev-list', readonly [E, HEAD, readonly ['--count']]>>,
  Check<Refused<'rev-list', readonly [E, E, HEAD]>>,
  Check<Refused<'rev-list', readonly [E, HEAD, { readonly operand: '-z' }]>>,
  Check<Refused<'rev-list', readonly [E, HEAD, { readonly operand: '--missing=print' }]>>,
  Check<Accepted<'rev-parse', readonly [E, HEAD]>>,
  Check<Accepted<'rev-parse', readonly [readonly ['--verify'], E, HEAD]>>,
  Check<Accepted<'rev-parse', readonly [E, HEAD, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Refused<'rev-parse', readonly [E, HEAD, { readonly operand: '--' }]>>,
  Check<Refused<'rev-parse', readonly [E, readonly ['--verify']]>>,
];

// rev-list reads revisions as log does: with "--" every earlier word is a revision, so a word
// that never resolves ("~1", a lone "^") is refused unless --ignore-missing came first.
type S = readonly ['--'];
export type RevListRevisionBaseCases = readonly [
  Check<Accepted<'rev-list', readonly [HEAD, S]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--ignore-missing'], { readonly operand: '~1' }, S]>>,
  Check<Refused<'rev-list', readonly [{ readonly operand: '~1' }, S]>>,
  Check<Refused<'rev-list', readonly [HEAD, { readonly operand: '^' }, S]>>,
  // With no revision, ref selector or --stdin, a --default that never resolves is refused.
  Check<Refused<'rev-list', readonly [readonly ['--default', '~1']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', '^']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', '^HEAD']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--default', '~1'], HEAD]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--all'], readonly ['--default', '~1']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', 'HEAD^!']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', 'HEAD^-']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', 'HEAD..HEAD']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', '..']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--default', 'HEAD^{/o..}']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--default', 'HEAD:a..b']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--default', 'HEAD:file^-0']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--default', ':/^-0']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--default', 'foo^!@{upstream}']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', ':']]>>,
  Check<Refused<'rev-list', readonly [readonly ['--default', '.x']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--merge'], readonly ['--default', '~1']]>>,
  Check<Accepted<'rev-list', readonly [readonly ['--stdin'], readonly ['--default', '~1']]>>,
  Check<
    Accepted<'rev-list', readonly [readonly ['--default', '~1'], readonly ['--default', 'HEAD']]>
  >,
  Check<
    Refused<'rev-list', readonly [readonly ['--default', 'HEAD'], readonly ['--default', '~1']]>
  >,
  Check<Refused<'rev-list', readonly [{ readonly operand: '~1' }, readonly ['--all']]>>,
  Check<Refused<'rev-list', readonly [{ readonly operand: '^' }, readonly ['--ignore-missing']]>>,
];

// Under --verify a ref selector after --default clears the default only when a ref matches, so
// whether Git succeeds depends on the repository; strict leaves it to Git.
export type RevParseSelectorAfterDefaultCases = readonly [
  Check<
    Accepted<
      'rev-parse',
      readonly [readonly ['--verify'], readonly ['--default', 'HEAD'], readonly ['--tags']]
    >
  >,
  Check<Refused<'rev-parse', readonly [readonly ['--verify'], readonly ['--all']]>>,
];
