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
  // A month name after "never" only sets the month, so the date stays in 1970 and is refused.
  Check<Refused<'commit', [['--date', 'never jan']]>>,
  Check<Refused<'commit', [['--date', 'never Jan. dec']]>>,
  // Another touching word after "never" can move the date, so the outcome is left to Git.
  Check<Accepted<'commit', [['--date', 'never jan yesterday']]>>,
  Check<Accepted<'commit', [['--date', 'never jan two days']]>>,
  Check<Accepted<'commit', [['--date', 'SEPT']]>>,
  Check<Accepted<'commit', [['--date', string]]>>,
  Check<Accepted<'commit', [['--date', `${string}x`]]>>,
  // --dry-run returns before the date is parsed.
  Check<Accepted<'commit', [['--dry-run'], ['--date', 'main']]>>,
  // The status formats return before the date is parsed too.
  Check<Accepted<'commit', [['--porcelain'], ['--date', 'main']]>>,
  Check<Accepted<'commit', [['--short'], ['--date', 'main']]>>,
  Check<Refused<'commit', [['--date', 'now' | 'main']]>>,
  Check<CommitDateLiteral<''> extends false ? true : false>,
  Check<CommitDateLiteral<'never'> extends false ? true : false>,
  Check<CommitDateLiteral<'NEVER'> extends false ? true : false>,
  Check<CommitDateLiteral<'monday'> extends false ? true : false>,
  Check<CommitDateLiteral<' '> extends false ? true : false>,
  // A non-ASCII byte separates words; a digit after "never" leaves the outcome to Git.
  Check<CommitDateLiteral<'énow'>>,
  Check<CommitDateLiteral<'Jan-'>>,
  Check<CommitDateLiteral<'never 1'>>,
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
  Check<Accepted<'branch', [['-d'], ['--sort', 'x'], { operand: 'topic' }]>>,
  Check<Refused<'branch', [['-a'], ['--sort', 'x']]>>,
  // tag parses its sort keys outside list mode too.
  Check<Refused<'tag', [['--sort', 'x'], { operand: 'v2' }]>>,
  Check<RefSortKeyLiteral<'HEAD'>>,
  Check<RefSortKeyLiteral<'refname:'>>,
  Check<RefSortKeyLiteral<'v:*objectsize'>>,
  Check<RefSortKeyLiteral<'-version:refname'>>,
  Check<RefSortKeyLiteral<''> extends false ? true : false>,
  Check<RefSortKeyLiteral<'-'> extends false ? true : false>,
  Check<RefSortKeyLiteral<'v:'> extends false ? true : false>,
  Check<RefSortKeyLiteral<'version:-refname'> extends false ? true : false>,
  Check<RefSortKeyLiteral<'**refname'> extends false ? true : false>,
  Check<RefSortKeyLiteral<'-v:version:refname'> extends false ? true : false>,
  Check<RefSortKeyLiteral<'Refname'> extends false ? true : false>,
  Check<RefSortKeyLiteral<'head'> extends false ? true : false>,
];
