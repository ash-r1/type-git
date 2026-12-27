// Literal --date values of commit and --sort keys of branch list mode are checked in the types
// as at runtime (validCommitDate, validRefSortKey). Git 2.56.1 refuses the refused values here:
// "fatal: invalid date format: main" and "fatal: unknown field name: x".
import type { CommitDateLiteral } from '../../src/constraints/commit-ident-types.js';
import type { RefSortKeyLiteral } from '../../src/constraints/ref-format-types.js';
import type {
  CheckedCommandArguments,
  GitCommandArgument,
  GitCommandName,
} from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly unknown[]> = [A] extends [
  readonly GitCommandArgument<C>[],
]
  ? [CheckedCommandArguments<C, A>] extends [never]
    ? false
    : true
  : false;
type Refused<C extends GitCommandName, A extends readonly unknown[]> =
  Accepted<C, A> extends false ? true : false;

export type CommitDateCases = readonly [
  Check<Refused<'commit', [['--date', 'main']]>>,
  Check<Refused<'commit', [['-m', 'x'], ['--date', 'HEAD']]>>,
  Check<Refused<'commit', [['--date', 'now never']]>>,
  Check<Refused<'commit', [['--date', 'ja']]>>,
  Check<Accepted<'commit', [['--date', 'now']]>>,
  Check<Accepted<'commit', [['--date', '2 days ago']]>>,
  Check<Accepted<'commit', [['--date', 'yesterday noon']]>>,
  // A touching word after "never" can move the date, so the outcome is left to Git, as at runtime.
  Check<Accepted<'commit', [['--date', 'never jan']]>>,
  Check<Accepted<'commit', [['--date', 'SEPT']]>>,
  Check<Accepted<'commit', [['--date', string]]>>,
  Check<Accepted<'commit', [['--date', `${string}x`]]>>,
  // --dry-run returns before the date is parsed.
  Check<Accepted<'commit', [['--dry-run'], ['--date', 'main']]>>,
  Check<CommitDateLiteral<''> extends false ? true : false>,
  Check<CommitDateLiteral<Date>>,
];

export type BranchSortCases = readonly [
  Check<Refused<'branch', [['--sort', 'x']]>>,
  Check<Refused<'branch', [['--sort', 'main'], ['-v']]>>,
  Check<Refused<'branch', [['--list'], ['--sort', '-v:bogus']]>>,
  Check<Refused<'branch', [['--sort', '*']]>>,
  Check<Accepted<'branch', [['--sort', 'refname']]>>,
  Check<Accepted<'branch', [['--sort', '-committerdate']]>>,
  Check<Accepted<'branch', [['--sort', 'version:refname']]>>,
  Check<Accepted<'branch', [['--sort', '-v:refname:short']]>>,
  Check<Accepted<'branch', [['--sort', '*objectsize']]>>,
  Check<Accepted<'branch', [['--sort', string]]>>,
  // Outside list mode the key is not parsed.
  Check<Accepted<'branch', [['--sort', 'x'], { operand: 'topic' }]>>,
  Check<RefSortKeyLiteral<'HEAD'>>,
  Check<RefSortKeyLiteral<'head'> extends false ? true : false>,
];
