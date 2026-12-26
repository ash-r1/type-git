// A LASTARG_DEFAULT option takes the next word as its value whenever one follows (see
// test/fixtures/last-arg-default-corpus.json), so a bare tuple is accepted only as the last token.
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

export type LastArgDefaultCases = readonly [
  Check<Accepted<'branch', [['--contains']]>>,
  Check<Accepted<'branch', [['-a'], ['--merged']]>>,
  Check<Accepted<'branch', [['--contains', 'HEAD'], ['-a']]>>,
  Check<Accepted<'branch', [['--no-merged', 'main'], { operand: 'x*' }]>>,
  Check<Refused<'branch', [['--contains'], ['-a']]>>,
  Check<Refused<'branch', [['--contains'], { operand: 'x' }]>>,
  Check<Refused<'branch', [['--no-contains'], ['--'], { operand: 'x' }]>>,
  Check<Refused<'branch', [['--merged'], ['-r']]>>,
  Check<Refused<'branch', [['--no-merged'], ['--list']]>>,
  Check<Refused<'branch', [['--with'], ['-a']]>>,
  Check<Refused<'branch', [['--without'], ['-a']]>>,
  Check<Refused<'branch', [['--merged'], ['--merged']]>>,
  Check<Accepted<'branch', [['-h'], ['--contains'], ['-a']]>>,
];

// tag reads its LASTARG_DEFAULT options the same way, --points-at included.
export type TagLastArgDefaultCases = readonly [
  Check<Accepted<'tag', [['--contains']]>>,
  Check<Accepted<'tag', [['-l'], ['--points-at']]>>,
  Check<Accepted<'tag', [['--merged', 'v1'], ['-l']]>>,
  Check<Accepted<'tag', [['--points-at', 'HEAD'], { operand: 'v*' }]>>,
  Check<Refused<'tag', [['--contains'], ['-l']]>>,
  Check<Refused<'tag', [['--no-contains'], { operand: 'v*' }]>>,
  Check<Refused<'tag', [['--merged'], ['--'], { operand: 'v1' }]>>,
  Check<Refused<'tag', [['--no-merged'], ['-n']]>>,
  Check<Refused<'tag', [['--points-at'], ['--list']]>>,
  Check<Refused<'tag', [['--with'], ['-l']]>>,
  Check<Refused<'tag', [['--without'], ['-l']]>>,
  Check<Refused<'tag', [['--points-at', undefined], ['-l']]>>,
  Check<Refused<'tag', [readonly ['--contains', string | undefined], ['-l']]>>,
  Check<Accepted<'tag', [['--no-points-at'], ['-l']]>>,
  Check<Accepted<'tag', [['-h'], ['--contains'], ['-l']]>>,
];

// A tuple whose value may be undefined is emitted as the bare flag, so the same rule applies.
export type LastArgUndefinedCases = readonly [
  Check<Refused<'branch', [['--merged', undefined], { operand: 'x' }]>>,
  Check<Refused<'branch', [readonly ['--contains', string | undefined], ['-a']]>>,
  Check<Refused<'branch', [readonly ['--contains', string?], ['-a']]>>,
  Check<Accepted<'branch', [readonly ['--contains', string | undefined]]>>,
  Check<Accepted<'branch', [['--contains', 'main'], ['-a']]>>,
];
