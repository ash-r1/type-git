import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';

declare const git: GitContext;
declare const strategy: string;

// Git 2.56.1 resolves only the first -s that names a strategy outside the built-in table; a second
// one, even the same name again, is not found (cli.merge.custom-strategies).
command(git, 'merge', [['-s', 'custom'], { operand: 'b' }]);
command(git, 'merge', [['-s', 'custom'], ['-s', 'ours'], { operand: 'b' }]);
command(git, 'merge', [['-s', 'ours'], ['-s', 'ort'], { operand: 'b' }]);
// @ts-expect-error Two custom strategies.
command(git, 'merge', [['-s', 'custom'], ['-s', 'other'], { operand: 'b' }]);
// @ts-expect-error The same custom strategy twice.
command(git, 'merge', [['-s', 'custom'], ['-s', 'custom'], { operand: 'b' }]);
// @ts-expect-error Two custom strategies around a built-in one.
command(git, 'merge', [['-s', 'custom'], ['-s', 'ours'], ['--strategy', 'other'], { operand: 'b' }]);
// A broad string may name a built-in strategy, so the runtime check decides it.
command(git, 'merge', [['-s', 'custom'], ['-s', strategy], { operand: 'b' }]);

declare const builtinOrCustom: 'ours' | 'other';
declare const builtins: 'ours' | 'ort';
// @ts-expect-error The member 'other' would be a second custom strategy.
command(git, 'merge', [['-s', 'custom'], ['-s', builtinOrCustom], { operand: 'b' }]);
command(git, 'merge', [['-s', 'custom'], ['-s', builtins], { operand: 'b' }]);

// The -s callback resolves each name while options are parsed, so the second custom strategy is
// refused before a later help word, and a help word before it ends parsing first.
// @ts-expect-error Refused before -h is reached.
command(git, 'merge', [['-s', 'custom'], ['-s', 'other'], ['-h']]);
command(git, 'merge', [['-s', 'custom'], ['-h'], ['-s', 'other']]);
// @ts-expect-error --no-strategy does not forget the custom strategy already resolved.
command(git, 'merge', [['-s', 'custom'], ['--no-strategy'], ['-s', 'other'], { operand: 'b' }]);

// A union value is refused when any member would be a second custom strategy, in either order.
declare const customs: 'x' | 'y';
// @ts-expect-error Every member of the first value is custom.
command(git, 'merge', [['-s', customs], ['-s', 'other'], { operand: 'b' }]);
// @ts-expect-error Both values are custom.
command(git, 'merge', [['-s', customs], ['-s', customs], { operand: 'b' }]);
// @ts-expect-error The member 'other' would be the first custom strategy.
command(git, 'merge', [['-s', builtinOrCustom], ['-s', 'custom'], { operand: 'b' }]);
// @ts-expect-error Two literal custom strategies after a built-in union.
command(git, 'merge', [['-s', builtins], ['-s', 'custom'], ['-s', 'other'], { operand: 'b' }]);
// @ts-expect-error Two custom strategies before a built-in union.
command(git, 'merge', [['-s', 'custom'], ['-s', 'other'], ['-s', builtins], { operand: 'b' }]);
command(git, 'merge', [['-s', builtins], ['-s', 'custom'], { operand: 'b' }]);
command(git, 'merge', [['-s', builtinOrCustom], { operand: 'b' }]);
command(git, 'merge', [['-s', 'custom'], ['-s', builtins], ['-s', builtins], { operand: 'b' }]);
// A union with more members than the expansion takes is still read member by member here.
declare const nineCustoms: 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6' | 'c7' | 'c8' | 'c9';
// @ts-expect-error Every member is a second custom strategy.
command(git, 'merge', [['-s', 'custom'], ['-s', nineCustoms], { operand: 'b' }]);

// Many -s values of a union type still compile: each callback reads the earlier values only when
// its own value can be outside the built-in table, and then position by position.
declare const builtin: 'ort' | 'recursive' | 'resolve' | 'octopus' | 'ours' | 'subtree';
command(git, 'merge', [
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  { operand: 'b' },
]);
command(git, 'merge', [
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', 'custom'],
  { operand: 'b' },
]);
// @ts-expect-error Two custom strategies after five built-in unions.
command(git, 'merge', [
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', 'custom'],
  ['-s', 'other'],
  { operand: 'b' },
]);
