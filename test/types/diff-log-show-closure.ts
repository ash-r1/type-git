import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const either: '1,2:a' | '1,2';
for (const command of ['log', 'show'] as const) {
  strictCommand(git, command, [['-L', '1,2:a']]);
  strictCommand(git, command, [['-L', ',:a']]);
  strictCommand(git, command, [['-L', ' 2,+3:a']]);
  strictCommand(git, command, [['-L', '2,-1:a']]);
  strictCommand(git, command, [['-L', '/b/,+2:a']]);
  strictCommand(git, command, [['-L', '^/b/,/c/:a']]);
  strictCommand(git, command, [['-L', '/[/,1:a']]);
  strictCommand(git, command, [['-L', '/\\//:a']]);
  strictCommand(git, command, [['-L', ':f:a']]);
  strictCommand(git, command, [['-L', '^:f:a']]);
  strictCommand(git, command, [['-L', ':\\::a']]);
  strictCommand(git, command, [['-L', '1:a:b']]);
  strictCommand(git, command, [['-L', '9999999999999999999999,+2:a']]);
  strictCommand(git, command, [['-L', dynamic]]);
  strictCommand(git, command, [['-L', `${1 as number},${2 as number}:${dynamic}`]]);
  strictCommand(git, command, [['-L', `${1 as number}:a`]]);
  strictCommand(git, command, [['-L', `${dynamic}:a`]]);
  strictCommand(git, command, [['-L', '1,2'], ['-h']]);
  // @ts-expect-error A space after the relative sign stops skip_range_arg's scan.
  strictCommand(git, command, [['-L', '1,+ 2:a']]);
  // @ts-expect-error A space after the relative sign stops the scan even for a zero length.
  strictCommand(git, command, [['-L', '1,+ 0:a']]);
  // @ts-expect-error A second sign after the relative sign stops the scan.
  strictCommand(git, command, [['-L', '1,+-2:a']]);
  // @ts-expect-error A range needs ':' and a file name.
  strictCommand(git, command, [['-L', '1,2']]);
  // @ts-expect-error The file name must not be empty.
  strictCommand(git, command, [['-L', '1,2:']]);
  // @ts-expect-error A range must scan completely before the file.
  strictCommand(git, command, [['-L', '1x:a']]);
  // @ts-expect-error An unterminated regex leaves the slash in front of the file.
  strictCommand(git, command, [['-L', '/b:a']]);
  // @ts-expect-error A function name must not be empty.
  strictCommand(git, command, [['-L', '::a']]);
  // @ts-expect-error A function name needs a file after it.
  strictCommand(git, command, [['-L', ':f']]);
  // @ts-expect-error Absolute line numbers start at 1.
  strictCommand(git, command, [['-L', '0,2:a']]);
  // @ts-expect-error A negative start is not a line number.
  strictCommand(git, command, [['-L', '-1:a']]);
  // @ts-expect-error An absolute end is a line number too.
  strictCommand(git, command, [['-L', '1, -1:a']]);
  // @ts-expect-error A relative length must not be zero.
  strictCommand(git, command, [['-L', '1,+00:a']]);
  // @ts-expect-error At LONG_MAX the end is read as an absolute line number.
  strictCommand(git, command, [['-L', '9999999999999999999999,-2:a']]);
  // @ts-expect-error Git reads past the argument after a final backslash in a regex scan.
  strictCommand(git, command, [['-L', '/b\\']]);
  // @ts-expect-error Every -L value is checked, not only the last one.
  strictCommand(git, command, [['-L', '1,2'], ['-L', '1,2:a']]);
  // @ts-expect-error Known invalid alternatives cannot be silently discarded.
  strictCommand(git, command, [['-L', either]]);
}
for (const command of ['log', 'show'] as const) {
  // A zero start below LONG_MAX keeps a relative end relative; the start is still refused.
  // @ts-expect-error Absolute line numbers start at 1.
  strictCommand(git, command, [['-L', '0,-2:a']]);
  strictCommand(git, command, [['-L', '9223372036854775806,-2:a']]);
  // @ts-expect-error LONG_MAX itself makes the end absolute.
  strictCommand(git, command, [['-L', '9223372036854775807,-2:a']]);
  // @ts-expect-error Leading zeros do not avoid saturation.
  strictCommand(git, command, [['-L', '0009223372036854775808,-2:a']]);
}
for (const command of ['log', 'show'] as const) {
  strictCommand(git, command, [['--max-count-oldest', 0]]);
  strictCommand(git, command, [['--max-count-oldest', 2]]);
  strictCommand(git, command, [['--max-count-oldest', -3], ['-n', 2]]);
  strictCommand(git, command, [['--max-count-oldest', -3], ['--max-count-oldest', 1]]);
  strictCommand(git, command, [['-n', -1]]);
  // @ts-expect-error A negative oldest-first count crashes the walk.
  strictCommand(git, command, [['--max-count-oldest', -1]]);
  // @ts-expect-error -n keeps oldest-first mode, so the final count is negative there.
  strictCommand(git, command, [['--max-count-oldest', 2], ['-n', -1]]);
}
strictCommand(git, 'diff', [['--since', '2020-01-01']]);
strictCommand(git, 'diff', [['--cached'], ['--since', '2020-01-01'], { operand: 'HEAD' }]);
strictCommand(git, 'diff', [['--cached'], ['--after', 'x'], ['--max-age', -1]]);
strictCommand(git, 'diff', [['--cached'], ['--before', 'x'], ['-h']]);
// @ts-expect-error The HEAD-by-hand index branch refuses a date filter.
strictCommand(git, 'diff', [['--cached'], ['--since', '2020-01-01']]);
// @ts-expect-error An empty date is a date filter too.
strictCommand(git, 'diff', [['--staged'], ['--until', '']]);
strictCommand(git, 'diff', [['--git-completion-helper']]);
strictCommand(git, 'diff', [['--git-completion-helper-all']]);
// @ts-expect-error The typed API accepts a completion word only as the sole argument.
strictCommand(git, 'diff', [['--stat'], ['--git-completion-helper']]);
