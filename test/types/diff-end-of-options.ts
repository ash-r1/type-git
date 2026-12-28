// diff --end-of-options in the types: every token list with the marker in the Git 2.56.1 corpus
// (test/fixtures/diff-end-of-options-corpus.json) is accepted or refused as the builder decides
// (src/commands/diff-end-of-options-corpus.test.ts compares the builder with Git).
import type { CheckedCommandArguments } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<A extends readonly unknown[]> = [A] extends [CheckedCommandArguments<'diff', A>]
  ? true
  : false;
type Refused<A extends readonly unknown[]> = Accepted<A> extends false ? true : false;

export type DiffEndOfOptionsCases = readonly [
  Check<Accepted<readonly [readonly ['--end-of-options']]>>,
  Check<Accepted<readonly [readonly ['--stat'], readonly ['--end-of-options']]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], readonly ['--stat']]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], readonly ['--end-of-options']]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'a' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '--' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '--' }, { readonly operand: 'a' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: '-x' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '-x' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: '-' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: ':' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: ':' }, { readonly operand: '-x' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'a' }, { readonly operand: '-x' }]>>,
  Check<Accepted<readonly [readonly ['--cached'], readonly ['--end-of-options']]>>,
  Check<Accepted<readonly [readonly ['--cached'], readonly ['--end-of-options'], { readonly operand: 'HEAD' }]>>,
  Check<Accepted<readonly [readonly ['--cached'], readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], readonly ['--cached']]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: '--cached' }]>>,
  Check<Accepted<readonly [readonly ['--merge-base'], readonly ['--end-of-options'], { readonly operand: 'other' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: 'other' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 't1..other' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD...other' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: 'a' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: 'other' }, readonly ['--'], { readonly operand: 'c' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: '-x' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: '-x' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--stat']]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD^-1' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD:a' }, { readonly operand: 'other:c' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: '--no-index' }, { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, { readonly operand: '--no-index' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, { readonly operand: '--no-index' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '--no-index' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<readonly [readonly ['--stat'], readonly ['--end-of-options'], readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }, { readonly operand: 'a' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD' }, readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Refused<readonly [readonly ['--no-index'], readonly ['--end-of-options'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, readonly ['--'], { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<readonly [readonly ['--end-of-options'], { readonly operand: '-x' }, { readonly operand: '/outside/p' }, { readonly operand: '/outside/q' }]>>,
  Check<Accepted<readonly [readonly ['--cached'], readonly ['--end-of-options'], readonly ['--'], { readonly operand: 'a' }, { readonly operand: 'b' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD^-0' }, { readonly operand: '-x' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: '..' }, { readonly operand: '-x' }]>>,
  Check<Refused<readonly [readonly ['--end-of-options'], { readonly operand: 'HEAD^-0' }, { readonly operand: 'a' }, { readonly operand: '-x' }]>>,
];
