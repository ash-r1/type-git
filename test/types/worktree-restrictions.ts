// Literal checks for the worktree type-git restrictions and argv-decided branch-name rules.
import type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [
  CheckedCommandArguments<C, A>,
] extends [never]
  ? false
  : true;

export type WorktreeRestrictionCases = readonly [
  Check<Accepted<'worktree add', [['-b', '-D'], { operand: '../p' }, { operand: 'other' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [['-b', 'a b'], { operand: '../p' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [['-B', ''], { operand: '../p' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [['-b', 'topic'], { operand: '../p' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [['-b', '@{-1}'], { operand: '../p' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [['--'], { operand: '../-D' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [{ operand: 'x/q/' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [{ operand: 'x/HEAD/' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [{ operand: '/new-worktree' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [{ operand: '/HEAD' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [{ operand: '../HEAD' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [{ operand: '../topic' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [['-d'], ['--'], { operand: '../-D' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [['--'], { operand: '' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [{ operand: '../x' }, { operand: 'main' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [['-b', 'n'], ['--'], { operand: '../p' }, { operand: '-D' }]> extends false ? true : false>,
  Check<Accepted<'worktree add', [['-b', 'n'], ['--'], { operand: '../p' }, { operand: '-' }]> extends true ? true : false>,
  Check<Accepted<'worktree add', [['-d'], ['--track'], { operand: '../p' }]> extends false ? true : false>,
  Check<Accepted<'worktree', []> extends false ? true : false>,
  Check<Accepted<'worktree', [{ operand: 'bogus' }]> extends false ? true : false>,
];
