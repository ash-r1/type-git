// An operand object starting with a dash before ["--"] is refused in the types as at runtime
// ("Use an explicit ["--"] separator before an operand starting with a dash"): Git would read the
// word as an option. The types refuse only lists they read exactly; a help or parser exit anywhere
// in the list, or a flag they cannot read, leaves the decision to the runtime.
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

export type DashOperandCases = readonly [
  // The word is a valid option, so only the operand object's provenance refuses it.
  Check<Refused<'status', [{ operand: '-v' }]>>,
  Check<Refused<'commit', [{ operand: '--quiet' }]>>,
  Check<Refused<'diff', [{ operand: 'a' }, { operand: '-q' }]>>,
  Check<Refused<'fetch', [['--prune'], { operand: '-v' }]>>,
  Check<Refused<'rm', [{ operand: '-q' }]>>,
  Check<Refused<'clean', [{ operand: '-x' }]>>,
  Check<Refused<'grep', [{ operand: '-v' }]>>,
  Check<Refused<'ls-files', [{ operand: '-v' }]>>,
  Check<Refused<'remote', [{ operand: '-v' }]>>,
  // After ["--"], or a lone "-", the word is an operand.
  Check<Accepted<'status', [['--'], { operand: '-v' }]>>,
  Check<Accepted<'rm', [['--'], { operand: '-q' }]>>,
  Check<Accepted<'diff', [{ operand: 'a' }, ['--'], { operand: '-q' }]>>,
  Check<Accepted<'clean', [['-n'], ['--'], { operand: '-x' }]>>,
  Check<Accepted<'apply', [{ operand: '-' }]>>,
  // A stop-at-operand parser reads every word after its first operand as an operand.
  Check<Accepted<'grep', [{ operand: 'a' }, { operand: '-x' }]>>,
  Check<Accepted<'ls-remote', [{ operand: 'origin' }, { operand: '-v' }]>>,
  // A help exit in the list ends parsing before the word matters; the runtime decides.
  Check<Accepted<'format-patch', [{ operand: '-q' }, ['--git-completion-helper']]>>,
  Check<Accepted<'stash push', [{ operand: '-q' }, ['--help']]>>,
  // A short cluster with h exits with help; the runtime decides.
  Check<Accepted<'rm', [{ operand: '-nh' }]>>,
  Check<Accepted<'restore', [{ operand: '-SWh' }]>>,
  // With more than one dash operand, one may be an exit; the runtime decides.
  Check<Accepted<'log', [{ operand: '--unknown' }, { operand: '--git-completion-helper' }]>>,
  // An option value that starts with a dash may be read as another word; the runtime decides.
  Check<Accepted<'log', [['-n', '--decorate'], { operand: '-1' }]>>,
  // stash create reads every word as its message; the stash dispatcher is left to the runtime.
  Check<Accepted<'stash create', [{ operand: '-x' }]>>,
  Check<Accepted<'stash', [{ operand: 'list' }, { operand: '--unknown' }]>>,
  // The plainest lists the runtime always refuses.
  Check<Refused<'push', [['--dry-run'], { operand: '--all' }, { operand: 'origin' }]>>,
  Check<Refused<'branch', [{ operand: '--contains' }]>>,
  Check<Refused<'stash list', [{ operand: '--unknown' }]>>,
  Check<Refused<'clean', [{ operand: '-nq' }]>>,
  // A non-literal or union word is left to the runtime.
  Check<Accepted<'status', [{ operand: string }]>>,
  Check<Accepted<'status', [{ operand: '-v' | 'a' }]>>,
  Check<Accepted<'status', [{ operand: `-${string}` }]>>,
  Check<Accepted<'status', [{ operand: `--${string}` }, { operand: 'a' }]>>,
  Check<Accepted<'status', [{ operand: '-v' }] | [['--'], { operand: '-v' }]>>,
  // stash show sends its separate --default value to setup_revisions with the next dash word.
  Check<Accepted<'stash show', [['--default', 'x'], { operand: '-p' }]>>,
];
