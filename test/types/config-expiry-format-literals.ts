// Literal config keys, section names, typed values and comments, worktree --expire dates and
// branch/tag --format strings are checked in the types as at runtime (canonicalConfigKey,
// validConfigSectionName, validConfigSetValue, validExpiryDate, validRefFormat). Git 2.56.1
// refuses the refused values here, for example "error: key does not contain a section: x",
// "fatal: bad boolean config value 'maybe' for 'a.b'", "fatal: malformed expiration date 'x'"
// and "fatal: this command reject atom %(rest)".
import type {
  ConfigKeyLiteral,
  ConfigSectionNameLiteral,
} from '../../src/constraints/config-key-types.js';
import type { RefFormatLiteral } from '../../src/constraints/ref-format-types.js';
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

export type ConfigKeyCases = readonly [
  Check<Refused<'config get', [{ operand: 'x' }]>>,
  Check<Refused<'config get', [{ operand: 'a.1b' }]>>,
  Check<Refused<'config get', [{ operand: '.b' }]>>,
  Check<Refused<'config get', [{ operand: 'a b.c' }]>>,
  Check<Refused<'config get', [{ operand: 'a.' }]>>,
  Check<Refused<'config set', [{ operand: 'x' }, { operand: 'v' }]>>,
  Check<Refused<'config unset', [{ operand: 'x' }]>>,
  Check<Refused<'config', [{ operand: 'x' }]>>,
  Check<Accepted<'config get', [{ operand: 'a.b' }]>>,
  Check<Accepted<'config get', [{ operand: 'remote.origin.url' }]>>,
  Check<Accepted<'config get', [{ operand: 'a.Sub Section.b-1' }]>>,
  // "..b" is section "" with subsection "", which Git accepts.
  Check<Accepted<'config set', [{ operand: '..b' }, { operand: 'v' }]>>,
  Check<Accepted<'config unset', [{ operand: 'a.b' }]>>,
  Check<Accepted<'config get', [{ operand: '.sub.b' }]>>,
  Check<Accepted<'config get', [{ operand: 'a..b' }]>>,
  Check<Accepted<'config get', [{ operand: 'A.B9-x' }]>>,
  Check<Refused<'config get', [{ operand: 'a.-b' }]>>,
  Check<Refused<'config', [['--add'], { operand: 'x' }, { operand: 'v' }]>>,
  Check<Refused<'config', [['--get-all'], { operand: 'x' }]>>,
  // --regexp reads the operand as a pattern, not a key.
  Check<Accepted<'config get', [['--regexp'], { operand: 'x' }]>>,
  Check<Accepted<'config get', [{ operand: string }]>>,
  Check<Accepted<'config get', [{ operand: `${string}.x` }]>>,
  Check<Refused<'config get', [{ operand: 'a.b' | 'x' }]>>,
  Check<ConfigKeyLiteral<'a.b\nc.d'> extends false ? true : false>,
  Check<ConfigKeyLiteral<'a.sub\n.d'> extends false ? true : false>,
  Check<ConfigKeyLiteral<'.a'> extends false ? true : false>,
];

export type ConfigValueCases = readonly [
  Check<Refused<'config set', [['--type', 'bool'], { operand: 'a.b' }, { operand: 'maybe' }]>>,
  Check<Refused<'config set', [['--type', 'int'], { operand: 'a.b' }, { operand: 'abc' }]>>,
  Check<Refused<'config set', [['--comment', 'a\nb'], { operand: 'a.b' }, { operand: 'v' }]>>,
  Check<Accepted<'config set', [['--type', 'bool'], { operand: 'a.b' }, { operand: 'yes' }]>>,
  Check<Accepted<'config set', [['--type', 'bool'], { operand: 'a.b' }, { operand: '0x10' }]>>,
  Check<Accepted<'config set', [['--type', 'int'], { operand: 'a.b' }, { operand: '10k' }]>>,
  Check<Accepted<'config set', [['--type', 'int'], { operand: 'a.b' }, { operand: string }]>>,
  Check<Accepted<'config set', [['--comment', 'note'], { operand: 'a.b' }, { operand: 'v' }]>>,
  Check<
    Refused<'config set', [['--type', 'bool-or-int'], { operand: 'a.b' }, { operand: 'maybe' }]>
  >,
  Check<Refused<'config', [['--type', 'bool'], { operand: 'a.b' }, { operand: 'maybe' }]>>,
  Check<Accepted<'config set', [['--type', 'int'], { operand: 'a.b' }, { operand: '0b101' }]>>,
  // Without --type the value is stored as given.
  Check<Accepted<'config set', [{ operand: 'a.b' }, { operand: 'maybe' }]>>,
];

export type ConfigSectionNameCases = readonly [
  Check<Refused<'config rename-section', [{ operand: 'a' }, { operand: '' }]>>,
  Check<Refused<'config rename-section', [{ operand: 'a' }, { operand: 'b c' }]>>,
  Check<Accepted<'config rename-section', [{ operand: 'a' }, { operand: 'b.sub x' }]>>,
  Check<Accepted<'config rename-section', [{ operand: 'a' }, { operand: string }]>>,
  Check<Accepted<'config rename-section', [{ operand: 'a' }, { operand: '.x' }]>>,
  Check<ConfigSectionNameLiteral<'-a1'>>,
  Check<ConfigSectionNameLiteral<'a_b'> extends false ? true : false>,
  // Long names stay within the recursion limit.
  Check<ConfigSectionNameLiteral<'abcdefghijklmnopqrstuvwxyz0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ'>>,
];

export type WorktreeExpireCases = readonly [
  Check<Refused<'worktree prune', [['--expire', 'x']]>>,
  Check<Refused<'worktree prune', [['--expire', 'main']]>>,
  Check<Refused<'worktree list', [['--expire', 'HEAD']]>>,
  Check<Accepted<'worktree prune', [['--expire', '2.weeks.ago']]>>,
  Check<Accepted<'worktree prune', [['--expire', 'now']]>>,
  Check<Accepted<'worktree list', [['--expire', 'never']]>>,
  Check<Accepted<'worktree prune', [['--expire', string]]>>,
  // Help exits before the value is parsed.
  Check<Accepted<'worktree prune', [['-h'], ['--expire', 'x']]>>,
];

export type RefFormatCases = readonly [
  Check<Refused<'branch', [['--format', '%(bogus)']]>>,
  Check<Refused<'branch', [['--format', '%(rest)']]>>,
  Check<Refused<'branch', [['--format', '%(refname']]>>,
  Check<Refused<'tag', [['--format', '%(bogus)'], ['-l']]>>,
  Check<Accepted<'branch', [['--format', '%(refname:short) %(upstream)']]>>,
  Check<Accepted<'branch', [['--format', '%%(bogus)']]>>,
  Check<Accepted<'branch', [['--format', 'plain text']]>>,
  Check<Accepted<'branch', [['--format', string]]>>,
  Check<Accepted<'tag', [['--format', '%(*objectname)']]>>,
  Check<Accepted<'branch', [['--format', '%(refname:)']]>>,
  Check<Accepted<'branch', [['--format', '%(refname))']]>>,
  Check<Accepted<'branch', [['--format', '%%%(refname)']]>>,
  Check<Refused<'branch', [['--format', '%(*rest)']]>>,
  Check<Refused<'branch', [['--format', '%()']]>>,
  Check<Refused<'branch', [['--contains', 'HEAD'], ['--format', '%(bogus)']]>>,
  Check<Refused<'for-each-ref', [['--format', '%(bogus)']]>>,
  Check<Refused<'tag', [['-v'], ['--format', '%(bogus)'], { operand: 'v1' }]>>,
  // Creating a branch does not parse the format.
  Check<Accepted<'branch', [['--format', '%(bogus)'], { operand: 'topic' }]>>,
  Check<RefFormatLiteral<'%(*)'> extends false ? true : false>,
  Check<RefFormatLiteral<'%(refname)%(objectname:short)'>>,
  Check<RefFormatLiteral<'100%'>>,
];
