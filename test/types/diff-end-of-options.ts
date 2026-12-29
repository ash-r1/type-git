// diff --end-of-options in the types: every token list with the marker in the Git 2.56.1 corpus
// (test/fixtures/diff-end-of-options-corpus.json) is accepted or refused as the builder decides
// (src/commands/diff-end-of-options-corpus.test.ts compares the builder with Git).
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

export type DiffEndOfOptionsCases = readonly [
  Check<Accepted<'diff', readonly [readonly ['--end-of-options']]>>,
  Check<Accepted<'diff', readonly [readonly ['--stat'], readonly ['--end-of-options']]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], readonly ['--stat']]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], readonly ['--end-of-options']]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'a' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '--' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '--' }, { readonly operand: 'a' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '-x' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '-x' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '-' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: ':' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: ':' }, { readonly operand: '-x' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'a' }, { readonly operand: '-x' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--cached'], readonly ['--end-of-options']]>>,
  Check<Accepted<'diff', readonly [readonly ['--cached'], readonly ['--end-of-options'], { readonly operand: 'HEAD' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--cached'], readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], readonly ['--cached']]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '--cached' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--merge-base'], readonly ['--end-of-options'], { readonly operand: 'other' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: 'other' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 't1..other' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD...other' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: 'other' }, readonly ['--'], { readonly operand: 'c' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: '-x' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: '-x' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--stat']]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD^-1' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD:a' }, { readonly operand: 'other:c' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '--no-index' }, { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, { readonly operand: '--no-index' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: '--no-index' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '--no-index' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--stat'], readonly ['--end-of-options'], readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }, { readonly operand: 'a' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Refused<'diff', readonly [readonly ['--no-index'], readonly ['--end-of-options'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<'diff', readonly [readonly ['--cached'], readonly ['--end-of-options'], readonly ['--'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD^-0' }, { readonly operand: '-x' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: '..' }, { readonly operand: '-x' }]>>,
  Check<Refused<'diff', readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD^-0' }, { readonly operand: 'a' }, { readonly operand: '-x' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, { readonly operand: 'b' }]>>,
  Check<Refused<'diff --no-index', readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '-x' }, { readonly operand: 'b' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: '--' }, { readonly operand: 'b' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: '--' }, { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--stat'], readonly ['--end-of-options'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Refused<'diff --no-index', readonly [readonly ['--end-of-options'], readonly ['--stat'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: '--stat' }, { readonly operand: 'a' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: '-' }, { readonly operand: 'b' }]>>,
  Check<Refused<'diff --no-index', readonly [readonly ['--end-of-options'], readonly ['--end-of-options'], { readonly operand: 'b' }]>>,
  Check<Accepted<'diff --no-index', readonly [readonly ['--end-of-options'], { readonly operand: '--end-of-options' }, { readonly operand: 'a' }]>>,
];
