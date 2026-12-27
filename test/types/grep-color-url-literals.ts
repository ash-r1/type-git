// The grep pattern expression and the empty words after the grep pattern, config --type=color values
// and the scheme and host of config URLs are checked in the types as at runtime
// (grepPatternExpressionProblem, grepOperandProblem, validGitColor, validConfigUrl). Git 2.56.1
// refuses the refused values here, for example "fatal: unmatched ( for expression group",
// "fatal: ambiguous argument ''", "fatal: cannot parse color 'red blue green'" and
// "fatal: invalid URL scheme name or missing '://' suffix".
import type { ConfigUrlLiteral } from '../../src/constraints/config-key-types.js';
import type { GitColorLiteral } from '../../src/constraints/git-color-types.js';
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

export type GrepExpressionCases = readonly [
  Check<Refused<'grep', [['('], ['-e', 'a']]>>,
  Check<Refused<'grep', [['-e', 'a'], [')']]>>,
  Check<Refused<'grep', [['-e', 'a'], ['--and']]>>,
  Check<Refused<'grep', [['--and'], ['-e', 'a']]>>,
  Check<Refused<'grep', [['-e', 'a'], ['--not']]>>,
  Check<Refused<'grep', [['--not'], [')']]>>,
  Check<Refused<'grep', [['-e', 'a'], ['-e', 'b'], [')']]>>,
  Check<Accepted<'grep', [['--not'], ['-e', 'a']]>>,
  Check<Accepted<'grep', [['('], ['-e', 'a'], [')'], ['--or'], ['-e', 'b']]>>,
  Check<Accepted<'grep', [['-e', 'a'], ['--and'], ['--not'], ['-e', 'b']]>>,
  Check<Accepted<'grep', [['-e', 'a'], ['('], ['-e', 'b'], [')']]>>,
  Check<Accepted<'grep', [['('], ['('], ['-e', 'a'], [')'], [')']]>>,
  // An empty group compiles to nothing, which Git accepts.
  Check<Accepted<'grep', [['('], [')']]>>,
  // A zero max count returns before the expression is compiled, and -f adds the file's lines.
  Check<Accepted<'grep', [['-m', '0'], ['(']]>>,
  Check<Accepted<'grep', [['-f', 'patterns'], ['--and']]>>,
  Check<Refused<'grep', [['-m', '2'], ['(']]>>,
  // Help exits before the expression is compiled.
  Check<Accepted<'grep', [['-e', 'a'], ['--help'], [')']]>>,
];

export type GrepOperandCases = readonly [
  Check<Refused<'grep', [['-e', 'a'], { operand: '' }]>>,
  Check<Refused<'grep', [{ operand: 'a' }, { operand: '' }]>>,
  Check<Refused<'grep', [['-f', 'patterns'], { operand: 'a' }, { operand: '' }]>>,
  Check<Refused<'grep', [['-f', 'patterns'], ['--not'], { operand: '' }]>>,
  // Without -e the first operand is the pattern, and an empty pattern matches every line.
  Check<Accepted<'grep', [{ operand: '' }, { operand: 'a.txt' }]>>,
  // With -f alone the first operand may be the pattern.
  Check<Accepted<'grep', [['-f', 'patterns'], { operand: '' }]>>,
  Check<Accepted<'grep', [['-e', 'a'], { operand: string }]>>,
  // A union token is accepted when a member is: each member is read at runtime.
  Check<Accepted<'grep', [['-e', 'a'], { operand: '' } | { operand: 'x' }]>>,
  Check<Accepted<'grep', [['--help-all'] | ['-e', 'x'], ['(']]>>,
  Check<Accepted<'grep', [['-m', '1'] | ['-m', '0'], ['(']]>>,
  Check<Accepted<'grep', [['-f', 'x'] | ['-e', 'x'], ['--and']]>>,
];

export type ConfigColorCases = readonly [
  Check<Refused<'config set', [['--type', 'color'], { operand: 'a.b' }, { operand: 'red blue green' }]>>,
  Check<Refused<'config', [['--type', 'color'], { operand: 'a.b' }, { operand: 'x' }]>>,
  Check<Accepted<'config set', [['--type', 'color'], { operand: 'a.b' }, { operand: '#ff0000 ul' }]>>,
  Check<Accepted<'config set', [['--type', 'color'], { operand: 'a.b' }, { operand: string }]>>,
  // A --default color is read only when the name has no value, which depends on the repository.
  Check<Accepted<'config get', [['--type', 'color'], ['--default', 'x'], { operand: 'a.b' }]>>,
  Check<GitColorLiteral<'Bright-Red'> extends false ? true : false>,
  Check<GitColorLiteral<'BRIGHTblue no-bold'>>,
  Check<GitColorLiteral<'reset 255 -1 nobold'>>,
  Check<GitColorLiteral<'256'> extends false ? true : false>,
  Check<GitColorLiteral<'-2'> extends false ? true : false>,
  Check<GitColorLiteral<'#12345g'> extends false ? true : false>,
  Check<GitColorLiteral<'#abc'>>,
  Check<GitColorLiteral<'BOLD'> extends false ? true : false>,
  Check<GitColorLiteral<''>>,
];

export type ConfigUrlCases = readonly [
  Check<Refused<'config get', [['--url', 'x'], { operand: 'a.b' }]>>,
  Check<Refused<'config get', [['--url', 'https://'], { operand: 'a.b' }]>>,
  Check<Refused<'config get', [['--url', 'https://user@'], { operand: 'a.b' }]>>,
  Check<Refused<'config get', [['--url', 'https://:80/'], { operand: 'a.b' }]>>,
  Check<Refused<'config', [['--get-urlmatch'], { operand: 'a.b' }, { operand: 'x' }]>>,
  Check<Accepted<'config get', [['--url', 'https://example.com/x'], { operand: 'a.b' }]>>,
  Check<Accepted<'config get', [['--url', 'file:///tmp'], { operand: 'a.b' }]>>,
  Check<Accepted<'config get', [['--url', string], { operand: 'a.b' }]>>,
  // Escapes, host characters, the port and the path are checked at runtime.
  Check<Accepted<'config get', [['--url', 'https://%zz@host'], { operand: 'a.b' }]>>,
  Check<ConfigUrlLiteral<'1x://host'> extends false ? true : false>,
  Check<ConfigUrlLiteral<'git+ssh://host/x'>>,
  Check<ConfigUrlLiteral<'FILE://'>>,
];

// A union of argument lists is checked one list at a time: each valid list keeps the union valid,
// and one refused list refuses it, as in the ordinary command shape checks.
type GrepListUnion<A extends readonly unknown[]> = [CheckedCommandArguments<'grep', A>] extends [
  never,
]
  ? false
  : true;
export type GrepArgumentListUnionCases = readonly [
  Check<
    GrepListUnion<
      | readonly [readonly ['-e', 'x'], { readonly operand: 'file.txt' }]
      | readonly [{ readonly operand: '' }]
    >
  >,
  Check<
    GrepListUnion<
      | readonly [readonly ['-e', 'x']]
      | readonly [readonly ['-e', 'x'], { readonly operand: '' }]
    > extends false
      ? true
      : false
  >,
  Check<
    GrepListUnion<readonly [readonly ['(']] | readonly [readonly ['-e', 'x']]> extends false
      ? true
      : false
  >,
];
